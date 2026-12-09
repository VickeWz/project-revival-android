package com.gamerun.motion;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.location.LocationManager;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Live steps during a pass from the phone's step counter (Core Motion on iPhone). Sends
 * cumulative steps since the pass started as "motionUpdate"; rewards still come from Health Connect.
 * The step counter often reports only every few seconds, so the step detector (one event per step)
 * moves the number in between; each counter reading then sets it to the counter's total again.
 *
 * startDistance/distance/stopDistance measure the pass's distance with GPS (PassLocationService),
 * which the database uses to check that the steps were taken while moving.
 *
 * startLive/updateLive/endLive show the running pass on the lock screen (PassLive); "Avsluta pass"
 * there opens GameRun and sends "passEndRequested" to the pass screen.
 */
@CapacitorPlugin(
    name = "GameRunMotion",
    permissions = {
        @Permission(alias = GameRunMotionPlugin.ACTIVITY, strings = { Manifest.permission.ACTIVITY_RECOGNITION }),
        @Permission(
            alias = GameRunMotionPlugin.LOCATION,
            strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }
        )
    }
)
public class GameRunMotionPlugin extends Plugin implements SensorEventListener {
    static final String ACTIVITY = "activity";
    static final String LOCATION = "location";
    private static final String PREFS = "gamerun.motion";

    private SensorManager sensors;
    private String sessionId;
    private boolean listening;
    /** Steps since the pass started at the counter's last reading, or -1 before its first. */
    private long counted = -1;
    /** Step-detector events since the counter's last reading. */
    private long detected;
    /** The highest number sent, so the live count never goes backwards. */
    private long sent;

    @Override
    public void load() {
        sensors = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        // GameRun was closed and "Avsluta pass" started it: the request waits for the pass screen.
        if (getActivity() != null) endRequested(getActivity().getIntent());
    }

    @PluginMethod
    public void start(PluginCall call) {
        String id = call.getString("sessionId");
        if (id == null || id.isEmpty() || id.length() > 64) {
            call.reject("Okänt pass.");
            return;
        }
        // Step counting needs the "Physical activity" permission from Android 10.
        if (Build.VERSION.SDK_INT >= 29 && getPermissionState(ACTIVITY) != PermissionState.GRANTED) {
            requestPermissionForAlias(ACTIVITY, call, "activityPermission");
            return;
        }
        begin(call);
    }

    @PermissionCallback
    private void activityPermission(PluginCall call) {
        if (getPermissionState(ACTIVITY) == PermissionState.GRANTED) {
            begin(call);
        } else {
            call.reject("Tillåt Fysisk aktivitet för att räkna steg.");
        }
    }

    private synchronized void begin(PluginCall call) {
        Sensor counter = sensors == null ? null : sensors.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (counter == null) {
            call.reject("Telefonen saknar stegräknare.");
            return;
        }
        if (listening) sensors.unregisterListener(this);
        sessionId = call.getString("sessionId");
        counted = -1;
        detected = 0;
        sent = 0;
        // No batching: deliver readings as they happen rather than saving them up.
        listening = sensors.registerListener(this, counter, SensorManager.SENSOR_DELAY_FASTEST, 0);
        Sensor detector = sensors.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR);
        if (listening && detector != null) sensors.registerListener(this, detector, SensorManager.SENSOR_DELAY_FASTEST, 0);
        if (listening) call.resolve();
        else call.reject("Stegräknaren kunde inte startas.");
    }

    @PluginMethod
    public synchronized void stop(PluginCall call) {
        String id = call.getString("sessionId");
        if (listening && (id == null || id.equals(sessionId))) {
            sensors.unregisterListener(this);
            listening = false;
            if (sessionId != null) prefs().edit().remove(sessionId).apply();
            sessionId = null;
        }
        call.resolve();
    }

    /**
     * Starts measuring the pass's distance with GPS. Resolves { status }: "running", "denied" (no
     * precise location) or "off" (location is turned off on the phone). The pass runs either way.
     */
    @PluginMethod
    public void startDistance(PluginCall call) {
        String id = call.getString("sessionId");
        if (id == null || id.isEmpty() || id.length() > 64) {
            call.reject("Okänt pass.");
            return;
        }
        if (!preciseLocation()) {
            requestPermissionForAlias(LOCATION, call, "locationPermission");
            return;
        }
        beginDistance(call);
    }

    @PermissionCallback
    private void locationPermission(PluginCall call) {
        if (preciseLocation()) beginDistance(call);
        else resolveStatus(call, "denied");
    }

    /** "Approximate" location (Android 12+) is a few kilometers off: no use for a walk. */
    private boolean preciseLocation() {
        return getContext().checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void beginDistance(PluginCall call) {
        LocationManager manager = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
        if (manager == null || !manager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
            resolveStatus(call, "off");
            return;
        }
        String id = call.getString("sessionId");
        // The same pass again (GameRun was opened again): it goes on with the distance it had.
        if (!PassGps.start(getContext(), id) && PassLocationService.isRunning()) {
            resolveStatus(call, "running");
            return;
        }
        try {
            getContext().startForegroundService(new Intent(getContext(), PassLocationService.class));
        } catch (RuntimeException e) {
            // Android 12+ refuses when GameRun is not on screen.
            PassGps.stopAll();
            resolveStatus(call, "off");
            return;
        }
        resolveStatus(call, "running");
    }

    private void resolveStatus(PluginCall call, String status) {
        JSObject result = new JSObject();
        result.put("status", status);
        call.resolve(result);
    }

    /**
     * { meters (-1 without GPS), fixes, running, fast } for the pass; fast lists the stretches faster
     * than 25 km/h as start, end, … in ms.
     */
    @PluginMethod
    public void distance(PluginCall call) {
        call.resolve(reading(call.getString("sessionId")));
    }

    /** Stops the GPS and resolves the pass's final distance. */
    @PluginMethod
    public void stopDistance(PluginCall call) {
        String id = call.getString("sessionId");
        JSObject result = reading(id);
        if (PassGps.stop(getContext(), id)) getContext().stopService(new Intent(getContext(), PassLocationService.class));
        call.resolve(result);
    }

    /** Shows the running pass on the lock screen. Resolves { status: "shown" | "off" }. */
    @PluginMethod
    public void startLive(PluginCall call) {
        String id = call.getString("sessionId");
        Double started = call.getDouble("startedAt");
        if (id == null || id.isEmpty() || id.length() > 64 || started == null) {
            call.reject("Okänt pass.");
            return;
        }
        PassLive.start(
            getContext(),
            id,
            started.longValue(),
            call.getInt("balance", -1),
            call.getInt("stepsPerMinute", 200),
            call.getInt("minutesPerKm", 0)
        );
        // Android 13+ hides it when notifications are off for GameRun.
        NotificationManager manager = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        boolean allowed = manager != null && manager.areNotificationsEnabled();
        JSObject result = new JSObject();
        result.put("status", allowed ? "shown" : "off");
        call.resolve(result);
    }

    @PluginMethod
    public void updateLive(PluginCall call) {
        PassLive.fromApp(
            getContext(),
            call.getString("sessionId"),
            call.getInt("steps", -1),
            call.getInt("fastSteps", -1),
            call.getInt("balance", -1)
        );
        call.resolve();
    }

    /** With minutes: the pass is saved and the result shows for a while; without: it goes at once. */
    @PluginMethod
    public void endLive(PluginCall call) {
        String id = call.getString("sessionId");
        Integer minutes = call.getInt("minutes");
        if (minutes != null) PassLive.saved(getContext(), id, minutes, call.getInt("balance", -1));
        else PassLive.cancel(getContext(), id);
        call.resolve();
    }

    /** "Avsluta pass" on the lock screen opened GameRun. */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        endRequested(intent);
    }

    private void endRequested(Intent intent) {
        String id = intent == null ? null : intent.getStringExtra(PassLive.EXTRA_END);
        if (id == null) return;
        intent.removeExtra(PassLive.EXTRA_END);
        JSObject data = new JSObject();
        data.put("sessionId", id);
        notifyListeners("passEndRequested", data, true);
    }

    private JSObject reading(String id) {
        JSObject result = new JSObject();
        result.put("meters", PassGps.meters(id));
        result.put("fixes", PassGps.fixes(id));
        result.put("running", PassGps.running(id));
        JSArray fast = new JSArray();
        for (long millis : PassGps.fast(id)) fast.put(millis);
        result.put("fast", fast);
        return result;
    }

    @Override
    protected void handleOnDestroy() {
        if (listening && sensors != null) sensors.unregisterListener(this);
        listening = false;
        // A running pass goes on when GameRun is closed: its GPS, its notification and "Avsluta pass" stay,
        // and the pass screen continues it when GameRun opens again. Only "Avsluta pass" ends it.
        super.handleOnDestroy();
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        String id;
        long steps;
        synchronized (this) {
            id = sessionId;
            if (id == null || event.values.length == 0) return;
            if (event.sensor.getType() == Sensor.TYPE_STEP_DETECTOR) {
                detected += Math.max(1, (long) event.values[0]);
                steps = Math.max(0, counted) + detected;
            } else {
                long total = (long) event.values[0];
                counted = Math.max(0, total - baseline(id, total));
                detected = 0;
                steps = counted;
            }
            if (steps <= sent && sent > 0) return;
            sent = Math.max(sent, steps);
            steps = sent;
        }
        PassLive.sensorSteps(getContext(), id, steps);
        JSObject data = new JSObject();
        data.put("sessionId", id);
        data.put("steps", steps);
        notifyListeners("motionUpdate", data);
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /**
     * The counter only counts since the phone started, so the pass keeps its first reading. It is
     * saved per pass and boot, so a reloaded pass screen continues from the same number.
     */
    private long baseline(String id, long total) {
        int boot = Settings.Global.getInt(getContext().getContentResolver(), Settings.Global.BOOT_COUNT, -1);
        String saved = prefs().getString(id, null);
        if (saved != null) {
            String[] parts = saved.split(":");
            try {
                long value = Long.parseLong(parts[0]);
                int savedBoot = Integer.parseInt(parts[1]);
                if (savedBoot == boot && value <= total) return value;
            } catch (RuntimeException ignored) {
                // Unreadable: start over from this reading.
            }
        }
        prefs().edit().putString(id, total + ":" + boot).apply();
        return total;
    }
}
