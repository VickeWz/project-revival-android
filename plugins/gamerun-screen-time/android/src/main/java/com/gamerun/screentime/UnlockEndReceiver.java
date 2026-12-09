package com.gamerun.screentime;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.widget.Toast;

/**
 * "Avsluta och lås" on the lock screen: ends the running unlock at once, without unlocking the phone
 * or opening GameRun (ending early only takes time away). The apps lock now; the unused minutes go
 * back to the balance as soon as GameRun hears of it ("unlockEnded", or endedSessionId on the next start).
 */
public class UnlockEndReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !UnlockLive.ACTION_END.equals(intent.getAction())) return;
        String id = intent.getStringExtra(UnlockLive.EXTRA_SESSION);
        ScreenTimeState state = new ScreenTimeState(context);
        long now = System.currentTimeMillis();
        boolean ended = false;
        if (ScreenTimeState.isUuid(id) && id.equals(state.sessionId()) && state.unlocked(now)) {
            state.endWindow(now);
            GameRunBlockerService.refresh();
            ended = true;
        }
        UnlockLive.cancel(context);
        if (ended) {
            GameRunScreenTimePlugin.unlockEnded(id);
            Toast.makeText(context, "Skärmtiden är avslutad. Apparna är låsta.", Toast.LENGTH_LONG).show();
        }
    }
}
