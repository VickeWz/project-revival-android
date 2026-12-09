package com.gamerun.screentime;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The home-screen apps' own icons as small images (data URLs), so the parent app can show each app's
 * real icon when a parent picks apps for an app limit. 64 × 64 pixels, WebP on Android 11+ and PNG
 * before; an icon that is still too large is left out and the parent app shows the first letter.
 */
final class AppIcons {
    static final int SIZE_PX = 64;
    /** The database accepts at most 16 000 characters per icon. */
    static final int MAX_CHARS = 16000;

    private AppIcons() {}

    /** Package name → data URL for every app on the home screen except GameRun. */
    static Map<String, String> all(Context context) {
        PackageManager pm = context.getPackageManager();
        Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        Map<String, String> icons = new LinkedHashMap<>();
        for (ResolveInfo info : pm.queryIntentActivities(launcher, 0)) {
            if (info.activityInfo == null) continue;
            String pkg = info.activityInfo.packageName;
            if (pkg.equals(context.getPackageName()) || icons.containsKey(pkg)) continue;
            try {
                String icon = dataUrl(info.loadIcon(pm));
                if (icon != null) icons.put(pkg, icon);
            } catch (RuntimeException ignored) {
                // An icon that cannot be drawn: the parent app shows the first letter.
            }
        }
        return icons;
    }

    /** The icon drawn at 64 × 64 (adaptive icons with their own background), or null. */
    static String dataUrl(Drawable drawable) {
        if (drawable == null) return null;
        Bitmap bitmap = Bitmap.createBitmap(SIZE_PX, SIZE_PX, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        drawable.setBounds(0, 0, SIZE_PX, SIZE_PX);
        drawable.draw(canvas);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        String mime;
        if (Build.VERSION.SDK_INT >= 30) {
            bitmap.compress(Bitmap.CompressFormat.WEBP_LOSSY, 82, out);
            mime = "image/webp";
        } else {
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, out);
            mime = "image/png";
        }
        bitmap.recycle();
        String url = "data:" + mime + ";base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        return url.length() <= MAX_CHARS ? url : null;
    }
}
