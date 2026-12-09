package com.gamerun.motion;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;

/**
 * Keeps the GPS on during a pass, also with the screen off or the phone in a pocket, as a
 * foreground service with a notification ("Pass pågår"). Android gives an app in the background
 * only a few locations an hour, so without this a pass would measure almost nothing. It only adds
 * up the distance (PassGps); no route or position is saved or sent. While the app shows the pass on
 * the lock screen (PassLive), that is this service's notification. It also reads the step counter, so
 * the lock screen's steps and minutes keep going when GameRun is closed during the pass (PassSteps
 * keeps the same first reading as the plugin, and PassLive keeps the higher count).
 */
public class PassLocationService extends Service implements LocationListener, SensorEventListener {
    private static final String CHANNEL = "gamerun.pass.gps";
    private static volatile boolean running;

    /** Whether the GPS service runs now (it may have outlived a closed GameRun). */
    static boolean isRunning() {
        return running;
    }
    private static final int NOTIFICATION_ID = PassLive.NOTIFICATION_ID;
    private LocationManager locations;
    private boolean listening;
    private SensorManager sensors;
    private boolean counting;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTIFICATION_ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            } else {
                startForeground(NOTIFICATION_ID, notification());
            }
        } catch (RuntimeException e) {
            // No location permission, or Android did not allow starting now: this pass has no GPS.
            PassGps.fail();
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!PassGps.active()) {
            stopSelf();
            return START_NOT_STICKY;
        }
        listen();
        countSteps();
        running = listening;
        return START_NOT_STICKY;
    }

    /** Without the "Physical activity" permission Android sends nothing, and the app's count is used. */
    private void countSteps() {
        if (counting) return;
        sensors = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        Sensor counter = sensors == null ? null : sensors.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (counter == null) return;
        try {
            counting = sensors.registerListener(this, counter, SensorManager.SENSOR_DELAY_NORMAL);
        } catch (RuntimeException e) {
            counting = false;
        }
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (event == null || event.values.length == 0 || event.sensor.getType() != Sensor.TYPE_STEP_COUNTER) return;
        String id = PassGps.session();
        if (id == null || !PassLive.active(id)) return;
        PassLive.sensorSteps(this, id, PassSteps.since(this, id, (long) event.values[0]));
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    private void listen() {
        if (listening) return;
        locations = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        try {
            if (locations == null) throw new IllegalStateException("No location service");
            locations.requestLocationUpdates(LocationManager.GPS_PROVIDER, 2000L, 0f, this, Looper.getMainLooper());
            listening = true;
        } catch (RuntimeException e) {
            PassGps.fail();
            stopSelf();
        }
    }

    private Notification notification() {
        if (PassLive.active()) return PassLive.current(this);
        // An app build that does not show the pass on the lock screen.
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, "Pass", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Visas medan GameRun mäter sträckan under ett pass.");
            manager.createNotificationChannel(channel);
        }
        Notification.Builder builder = new Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle("Pass pågår")
            .setContentText("GameRun mäter sträckan med GPS.")
            .setOngoing(true);
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (open != null) {
            builder.setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        }
        return builder.build();
    }

    @Override
    public void onLocationChanged(Location location) {
        if (location == null || !location.hasAccuracy()) return;
        PassGps.add(location.getLatitude(), location.getLongitude(), location.getAccuracy(), location.getTime());
        PassGps.save(this);
        PassLive.moved(this);
        // Nobody has ended it in 12 hours: stop measuring (what was measured is kept for the pass).
        if (PassGps.tooLong(System.currentTimeMillis())) {
            PassGps.stopAll();
            stopSelf();
        }
    }

    // Abstract before Android 11: without these an older phone stops the app on the first status change.
    @Override
    @SuppressWarnings("deprecation")
    public void onStatusChanged(String provider, int status, Bundle extras) {}

    @Override
    public void onProviderEnabled(String provider) {}

    @Override
    public void onProviderDisabled(String provider) {}

    /** GameRun was swiped away: the pass on screen is gone, so stop measuring. */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // GameRun was swiped away: the pass goes on (only "Avsluta pass" ends it), and so does its GPS.
        PassGps.save(this);
    }

    @Override
    public void onDestroy() {
        if (listening && locations != null) locations.removeUpdates(this);
        listening = false;
        if (counting && sensors != null) sensors.unregisterListener(this);
        counting = false;
        running = false;
        // The GPS stops when the pass ends, before it is saved: the lock screen pass stays until then.
        stopForeground(PassLive.active() ? STOP_FOREGROUND_DETACH : STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
}
