package io.github.manojhunasimarad.dinachari;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import java.util.List;

/** The system alarm went off, or the phone restarted, the app was updated, or the clock or time zone changed. */
public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent intent) {
        if (intent != null && Scheduler.FIRE.equals(intent.getAction())) {
            List<Plan.Item> due = Scheduler.takeDue(c);
            Scheduler.reschedule(c);
            if (!due.isEmpty()) RingService.start(c, due);
            return;
        }
        Scheduler.reschedule(c);
    }
}
