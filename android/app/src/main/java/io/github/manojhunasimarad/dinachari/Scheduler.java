package io.github.manojhunasimarad.dinachari;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import java.util.List;

/**
 * Two system alarms at a time: the next loud one (wake-up, the wake-up check, lights out, a cooking timer) as an
 * alarm clock, which rings on time in any battery mode and shows in the status bar, and the next gentle one
 * (leave, prep, cleaning, review…) as an exact alarm that doesn't put an alarm icon on the screen.
 * When either goes off, everything due is handed to RingService and the next two are set.
 */
final class Scheduler {
    private Scheduler() { }

    static final String FIRE = "io.github.manojhunasimarad.dinachari.FIRE";
    private static final long DAY = 86400000L;

    static boolean canExact(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        return am != null && (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms());
    }

    private static PendingIntent fire(Context c, int code) {
        Intent i = new Intent(c, AlarmReceiver.class).setAction(FIRE);
        return PendingIntent.getBroadcast(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent showApp(Context c) {
        Intent i = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, 3, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static synchronized void reschedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        long now = System.currentTimeMillis(), from = Math.max(now, Store.handledUntil(c));
        List<Plan.Item> list = Plan.between(c, from, from + 9 * DAY);
        Plan.Item loud = null, gentle = null;
        for (Plan.Item it : list) {
            if (it.loud()) { if (loud == null) loud = it; }
            else if (gentle == null) gentle = it;
            if (loud != null && gentle != null) break;
        }
        PendingIntent pl = fire(c, 1), pg = fire(c, 2);
        am.cancel(pl);
        am.cancel(pg);
        boolean exact = canExact(c);
        try {
            if (loud != null) {
                if (exact) am.setAlarmClock(new AlarmManager.AlarmClockInfo(loud.at, showApp(c)), pl);
                else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, loud.at, pl);
            }
            if (gentle != null) {
                if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, gentle.at, pg);
                else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, gentle.at, pg);
            }
        } catch (SecurityException e) {
            if (loud != null) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, loud.at, pl);
            if (gentle != null) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, gentle.at, pg);
        }
        Store.prefs(c).edit()
            .putString("next", loud == null ? "" : loud.toJson().toString())
            .putString("nextGentle", gentle == null ? "" : gentle.toJson().toString())
            .apply();
    }

    /** An alarm went off: everything due now (up to 10 minutes late, e.g. after the phone restarted). */
    static synchronized List<Plan.Item> takeDue(Context c) {
        long now = System.currentTimeMillis();
        long from = Math.max(Store.handledUntil(c), now - 10 * 60000L), to = now + 30000L;
        List<Plan.Item> due = Plan.between(c, from, to);
        Store.setHandledUntil(c, to);
        return due;
    }
}
