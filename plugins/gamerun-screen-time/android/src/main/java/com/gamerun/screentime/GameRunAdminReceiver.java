package com.gamerun.screentime;

import android.app.admin.DeviceAdminReceiver;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;

/**
 * GameRun's uninstall protection: a device admin with no policies. While it is active, Android does not let
 * GameRun be uninstalled, from the home screen, Settings or Google Play. It is turned off on Settings' device
 * admin screen, which the lock keeps closed unless a parent opened Settings from GameRun with the parent code.
 */
public class GameRunAdminReceiver extends DeviceAdminReceiver {
    static ComponentName component(Context context) {
        return new ComponentName(context, GameRunAdminReceiver.class);
    }

    /** Whether the protection is on. */
    static boolean isActive(Context context) {
        DevicePolicyManager policies = (DevicePolicyManager) context.getSystemService(Context.DEVICE_POLICY_SERVICE);
        return policies != null && policies.isAdminActive(component(context));
    }

    /** Shown on Settings' screen before the protection is turned off. */
    @Override
    public CharSequence onDisableRequested(Context context, Intent intent) {
        return "Utan skyddet kan GameRun tas bort från telefonen. Stäng bara av det som förälder.";
    }
}
