package com.gamerun.screentime;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.Configuration;
import android.graphics.drawable.Drawable;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.CheckBox;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;
import java.text.Collator;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/** The app list a parent picks from (Android has no system picker like FamilyActivityPicker). */
final class AppPicker {
    interface Result {
        /** The chosen package names, or null when cancelled. */
        void done(Set<String> chosen);
    }

    private static final class App {
        final String pkg;
        final String label;
        final Drawable icon;

        App(String pkg, String label, Drawable icon) {
            this.pkg = pkg;
            this.label = label;
            this.icon = icon;
        }
    }

    private AppPicker() {}

    /** The phone's own dialog look, light or dark like the system. */
    static int dialogTheme(Activity activity) {
        boolean dark = (activity.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        return dark ? android.R.style.Theme_DeviceDefault_Dialog_Alert : android.R.style.Theme_DeviceDefault_Light_Dialog_Alert;
    }

    static void show(final Activity activity, final String title, final String note, final Set<String> initial, final Result result) {
        new Thread(() -> {
            final List<App> apps = load(activity);
            activity.runOnUiThread(() -> present(activity, title, note, apps, initial, result));
        }, "GameRunAppPicker").start();
    }

    /** Package name and name of every app on the home screen except GameRun, in the picker's order. */
    static List<String[]> names(Context context) {
        PackageManager pm = context.getPackageManager();
        Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        Map<String, String> byPackage = new LinkedHashMap<>();
        for (ResolveInfo info : pm.queryIntentActivities(launcher, 0)) {
            if (info.activityInfo == null) continue;
            String pkg = info.activityInfo.packageName;
            if (pkg.equals(context.getPackageName()) || byPackage.containsKey(pkg)) continue;
            byPackage.put(pkg, String.valueOf(info.loadLabel(pm)));
        }
        List<String[]> apps = new ArrayList<>();
        for (Map.Entry<String, String> entry : byPackage.entrySet()) apps.add(new String[] { entry.getKey(), entry.getValue() });
        final Collator collator = Collator.getInstance(new Locale("sv", "SE"));
        apps.sort((a, b) -> collator.compare(a[1], b[1]));
        return apps;
    }

    /** Every app with an icon on the home screen, except GameRun itself (it is never locked). */
    private static List<App> load(Context context) {
        PackageManager pm = context.getPackageManager();
        Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        Map<String, App> byPackage = new LinkedHashMap<>();
        for (ResolveInfo info : pm.queryIntentActivities(launcher, 0)) {
            if (info.activityInfo == null) continue;
            String pkg = info.activityInfo.packageName;
            if (pkg.equals(context.getPackageName()) || byPackage.containsKey(pkg)) continue;
            byPackage.put(pkg, new App(pkg, String.valueOf(info.loadLabel(pm)), info.loadIcon(pm)));
        }
        List<App> apps = new ArrayList<>(byPackage.values());
        final Collator collator = Collator.getInstance(new Locale("sv", "SE"));
        apps.sort((a, b) -> collator.compare(a.label, b.label));
        return apps;
    }

    private static void present(Activity activity, String title, String note, final List<App> apps, Set<String> initial, final Result result) {
        if (activity.isFinishing()) {
            result.done(null);
            return;
        }
        AlertDialog.Builder builder = new AlertDialog.Builder(activity, dialogTheme(activity));
        final Context context = builder.getContext();
        final float density = context.getResources().getDisplayMetrics().density;
        final Set<String> chosen = new HashSet<>(initial);

        LinearLayout content = new LinearLayout(context);
        content.setOrientation(LinearLayout.VERTICAL);
        TextView noteView = new TextView(context);
        noteView.setText(apps.isEmpty() ? "Inga appar hittades." : note);
        noteView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        noteView.setAlpha(0.75f);
        int pad = Math.round(24 * density);
        noteView.setPadding(pad, Math.round(4 * density), pad, Math.round(8 * density));
        content.addView(noteView);

        final ListView list = new ListView(context);
        int height = Math.round(context.getResources().getDisplayMetrics().heightPixels * 0.55f);
        list.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, height));
        final BaseAdapter adapter = new BaseAdapter() {
            @Override
            public int getCount() {
                return apps.size();
            }

            @Override
            public Object getItem(int position) {
                return apps.get(position);
            }

            @Override
            public long getItemId(int position) {
                return position;
            }

            @Override
            public View getView(int position, View convertView, ViewGroup parent) {
                Row row = convertView instanceof Row ? (Row) convertView : new Row(context, density);
                App app = apps.get(position);
                row.bind(app, chosen.contains(app.pkg));
                return row;
            }
        };
        list.setAdapter(adapter);
        list.setOnItemClickListener((parent, view, position, id) -> {
            String pkg = apps.get(position).pkg;
            if (!chosen.remove(pkg)) chosen.add(pkg);
            adapter.notifyDataSetChanged();
        });
        content.addView(list);

        builder.setTitle(title)
            .setView(content)
            .setCancelable(false)
            .setNegativeButton("Avbryt", (dialog, which) -> result.done(null))
            .setPositiveButton("Spara", (dialog, which) -> {
                // Drop apps that were uninstalled since they were chosen.
                Set<String> installed = new HashSet<>();
                for (App app : apps) installed.add(app.pkg);
                chosen.retainAll(installed);
                result.done(chosen);
            })
            .show();
    }

    /** One app: icon, name and a check box. */
    private static final class Row extends LinearLayout {
        private final ImageView icon;
        private final TextView label;
        private final CheckBox check;

        Row(Context context, float density) {
            super(context);
            setOrientation(HORIZONTAL);
            setGravity(Gravity.CENTER_VERTICAL);
            int pad = Math.round(20 * density);
            setPadding(pad, Math.round(8 * density), Math.round(12 * density), Math.round(8 * density));
            icon = new ImageView(context);
            int size = Math.round(40 * density);
            addView(icon, new LayoutParams(size, size));
            label = new TextView(context);
            label.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
            label.setPadding(Math.round(16 * density), 0, Math.round(8 * density), 0);
            addView(label, new LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            check = new CheckBox(context);
            // The row handles taps, so the box only shows the state.
            check.setClickable(false);
            check.setFocusable(false);
            addView(check, new LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        }

        void bind(App app, boolean selected) {
            icon.setImageDrawable(app.icon);
            label.setText(app.label);
            check.setChecked(selected);
            setContentDescription(app.label + (selected ? ", vald" : ""));
        }
    }
}
