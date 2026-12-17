package io.github.manojhunasimarad.dinachari;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

import org.json.JSONArray;

/** Notification channels and the notifications for ringing, reminders and the background service. */
final class Notifier {
    private Notifier() { }

    static final String ALARMS = "alarms", REMINDERS = "reminders", STATUS = "status";
    static final int ONGOING = 41;

    static void channels(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel a = new NotificationChannel(ALARMS, "Alarms", NotificationManager.IMPORTANCE_HIGH);
        a.setDescription("Wake-up, lights out and cooking timers. Dinachari plays its own sound.");
        a.setSound(null, null);
        a.enableVibration(false);
        a.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        NotificationChannel r = new NotificationChannel(REMINDERS, "Reminders", NotificationManager.IMPORTANCE_HIGH);
        r.setDescription("Leave for the office, kitchen prep, cleaning, meal prep, review. Spoken when the phone isn't on silent.");
        r.setSound(null, null);
        r.enableVibration(true);
        NotificationChannel s = new NotificationChannel(STATUS, "While speaking", NotificationManager.IMPORTANCE_LOW);
        s.setDescription("Shown briefly while Dinachari rings or speaks.");
        s.setSound(null, null);
        nm.createNotificationChannel(a);
        nm.createNotificationChannel(r);
        nm.createNotificationChannel(s);
    }

    static PendingIntent ringScreen(Context c, String mode, Plan.Item it, int code) {
        Intent i = new Intent(c, RingActivity.class).putExtra("mode", mode)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
        if (it != null) i.putExtra("item", it.toJson().toString());
        return PendingIntent.getActivity(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent serviceAction(Context c, String action, int code) {
        Intent i = new Intent(c, RingService.class).setAction(action);
        return PendingIntent.getService(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent focusStop(Context c) {
        Intent i = new Intent(c, FocusService.class).setAction(FocusService.STOP);
        return PendingIntent.getService(c, 21, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent rideStop(Context c) {
        Intent i = new Intent(c, RideService.class).setAction(RideService.STOP);
        return PendingIntent.getService(c, 22, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** "Log the ride": a tap starts the ride log (allowed from a notification even without background location). */
    static PendingIntent rideArm(Context c, String dir) {
        Intent i = new Intent(c, RideService.class).setAction(RideService.ARM).putExtra("dir", dir);
        return PendingIntent.getForegroundService(c, "home".equals(dir) ? 24 : 23, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** The quiet notification a foreground service must show from its first moment. */
    static Notification working(Context c) {
        return new Notification.Builder(c, STATUS)
            .setSmallIcon(R.drawable.ic_stat_alarm)
            .setContentTitle("Dinachari")
            .setContentText("Getting your reminder ready")
            .setOngoing(true)
            .build();
    }

    /** Ringing: opens the alarm screen over the lock screen (full-screen intent). */
    static Notification ringing(Context c, Plan.Item it) {
        PendingIntent pi = ringScreen(c, "ring", null, 10);
        String text = it.say == null || it.say.isEmpty() ? "Tap to open" : it.say;
        Notification.Builder b = new Notification.Builder(c, ALARMS)
            .setSmallIcon(R.drawable.ic_stat_alarm)
            .setContentTitle(it.title == null || it.title.isEmpty() ? "Dinachari" : it.title)
            .setContentText(text)
            .setStyle(new Notification.BigTextStyle().bigText(text))
            .setCategory(Notification.CATEGORY_ALARM)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setContentIntent(pi)
            .setFullScreenIntent(pi, true);
        if ("timer".equals(it.kind)) b.addAction(new Notification.Action.Builder(null, "Stop", serviceAction(c, RingService.ACT_STOP, 11)).build());
        return b.build();
    }

    /** After the wake-up: the briefing while it is read out. */
    static Notification speaking(Context c, String title, String text) {
        return new Notification.Builder(c, STATUS)
            .setSmallIcon(R.drawable.ic_stat_alarm)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new Notification.BigTextStyle().bigText(text))
            .setContentIntent(ringScreen(c, "ring", null, 12))
            .addAction(new Notification.Action.Builder(null, "Quiet", serviceAction(c, RingService.ACT_STOP, 13)).build())
            .setOngoing(true)
            .build();
    }

    /** A gentle reminder: heads-up, stays in the shade; a tap opens the steps (cleaning) or the words. */
    static void reminder(Context c, Plan.Item it) { reminder(c, it, null); }

    static void reminder(Context c, Plan.Item it, String rideDir) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        StringBuilder text = new StringBuilder(it.say == null ? "" : it.say);
        JSONArray st = it.steps;
        if (st != null) for (int i = 0; i < st.length() && i < 8; i++) text.append("\n").append(i + 1).append(". ").append(st.optString(i));
        int code = 100 + Math.abs(it.id.hashCode() % 800);
        Notification.Builder b = new Notification.Builder(c, REMINDERS)
            .setSmallIcon(R.drawable.ic_stat_alarm)
            .setContentTitle(it.title == null || it.title.isEmpty() ? "Dinachari" : it.title)
            .setContentText(it.say)
            .setStyle(new Notification.BigTextStyle().bigText(text.toString()))
            .setCategory(Notification.CATEGORY_REMINDER)
            .setContentIntent(ringScreen(c, "guide", it, code))
            .setAutoCancel(true);
        if (rideDir != null) b.addAction(new Notification.Action.Builder(null, "Log the ride", rideArm(c, rideDir)).build());
        try { nm.notify(code, b.build()); } catch (SecurityException ignored) { }
    }

    /** A plain note, e.g. "Wake-up alarm missed" or a fallback when the alarm screen could not start. */
    static void note(Context c, String title, String text, Plan.Item open) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        Notification.Builder b = new Notification.Builder(c, open != null && open.loud() ? ALARMS : REMINDERS)
            .setSmallIcon(R.drawable.ic_stat_alarm)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new Notification.BigTextStyle().bigText(text))
            .setAutoCancel(true);
        if (open != null) {
            PendingIntent pi = ringScreen(c, open.loud() ? "ring" : "guide", open, 900);
            b.setContentIntent(pi);
            if (open.loud()) b.setFullScreenIntent(pi, true).setCategory(Notification.CATEGORY_ALARM);
        } else {
            Intent i = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            b.setContentIntent(PendingIntent.getActivity(c, 901, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        try { nm.notify(902 + Math.abs(title.hashCode() % 50), b.build()); } catch (SecurityException ignored) { }
    }
}
