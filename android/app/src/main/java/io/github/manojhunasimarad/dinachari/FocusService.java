package io.github.manojhunasimarad.dinachari;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;

import org.json.JSONObject;

/**
 * The study timer that only counts while the phone lies face down.
 *
 * A study block's reminder (or "Start" in Dinachari) arms it: put the phone face down and it starts counting;
 * pick it up and it pauses (after 3 seconds, so a nudge doesn't count) and the voice says so; put it back and it
 * carries on. Done: a chime, the voice, and the minutes go to Dinachari as study. Not face down within 20 minutes:
 * it gives up and tells Dinachari the block was missed.
 */
public class FocusService extends Service implements SensorEventListener {
    static final String START = "io.github.manojhunasimarad.dinachari.FOCUS_START";
    static final String STOP = "io.github.manojhunasimarad.dinachari.FOCUS_STOP";
    static volatile FocusService current;
    private static final int NOTE = 61;

    private final Handler h = new Handler(Looper.getMainLooper());
    private SensorManager sm;
    private Voice voice;
    private PowerManager.WakeLock lock;
    private String id = "", track = "", title = "Study";
    private long plannedMs, countedMs, armedAt, startedAt, downSince, upSince, lastTick, lastNote;
    private boolean down, running, nudged3, nudged8, pausedSaid;
    private int pickups;

    static void start(Context c, String id, String track, String title, int mins) {
        Intent i = new Intent(c, FocusService.class).setAction(START).putExtra("id", id).putExtra("track", track)
            .putExtra("title", title).putExtra("mins", mins);
        try { c.startForegroundService(i); } catch (Exception ignored) { }
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        current = this;
        Notifier.channels(this);
        voice = new Voice(this);
        sm = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
    }

    private void foreground(Notification n) {
        try {
            if (Build.VERSION.SDK_INT >= 34) startForeground(NOTE, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(NOTE, n);
        } catch (Exception e) {
            stopSelf();
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        foreground(note());
        String act = intent == null ? null : intent.getAction();
        if (STOP.equals(act)) { finish(false, true); return START_NOT_STICKY; }
        if (START.equals(act)) {
            if (running && countedMs >= 5 * 60000L) event("focus", (int) Math.round(countedMs / 60000.0));   // a new block replaces an unfinished one
            id = str(intent.getStringExtra("id"));
            track = str(intent.getStringExtra("track"));
            title = str(intent.getStringExtra("title"));
            if (title.isEmpty()) title = "Study";
            plannedMs = Math.max(5, intent.getIntExtra("mins", 45)) * 60000L;
            countedMs = 0; pickups = 0; down = false; running = true; nudged3 = nudged8 = pausedSaid = false;
            armedAt = System.currentTimeMillis(); startedAt = 0; downSince = 0; upSince = armedAt; lastTick = armedAt;
            try {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (lock == null) { lock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "dinachari:focus"); lock.setReferenceCounted(false); }
                lock.acquire(plannedMs + 40 * 60000L);
            } catch (Exception ignored) { }
            Sensor acc = sm == null ? null : sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
            if (acc != null) { sm.unregisterListener(this); sm.registerListener(this, acc, SensorManager.SENSOR_DELAY_NORMAL); }
            h.removeCallbacks(tick);
            h.post(tick);
            foreground(note());
        }
        return START_NOT_STICKY;
    }

    private static String str(String s) { return s == null ? "" : s; }

    /* ---------------------------------------------------------------- face down or not */
    @Override
    public void onSensorChanged(SensorEvent e) {
        float x = e.values[0], y = e.values[1], z = e.values[2];
        boolean faceDown = z < -7.0f && Math.abs(x) < 4.5f && Math.abs(y) < 4.5f;
        long now = System.currentTimeMillis();
        if (faceDown) {
            if (downSince == 0) downSince = now;
            upSince = 0;
        } else {
            downSince = 0;
            if (upSince == 0) upSince = now;
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) { }

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (!running) return;
            long now = System.currentTimeMillis(), dt = now - lastTick;
            lastTick = now;
            boolean isDown = downSince != 0 && now - downSince > 1500;
            boolean isUp = upSince != 0 && now - upSince > 3000;
            if (down) countedMs += Math.min(dt, 5000);
            if (!down && isDown) {
                down = true;
                pausedSaid = false;
                if (startedAt == 0) {
                    startedAt = now;
                    say("Started. " + mins(plannedMs) + " of " + title + ". I'll tell you when it's done.");
                } else say("Carrying on.");
            } else if (down && isUp) {
                down = false;
                pickups++;
                buzz(new long[] { 0, 120, 100, 120 });
                if (!pausedSaid) { say("Paused. Put the phone face down to keep going."); pausedSaid = true; }
            }
            if (startedAt == 0) {
                long waiting = now - armedAt;
                if (!nudged3 && waiting > 3 * 60000L) { nudged3 = true; say(title + " time. Phone face down to start."); }
                if (!nudged8 && waiting > 8 * 60000L) { nudged8 = true; say("Still waiting for your " + title + " block. Face down, and the timer starts."); }
                if (waiting > 20 * 60000L) { event("focus-missed", 0); stopAll(); return; }
            }
            if (countedMs >= plannedMs) { finish(true, false); return; }
            if (now - lastNote > 30000) { lastNote = now; notifyNote(); }
            h.postDelayed(this, 1000);
        }
    };

    private void finish(boolean complete, boolean byUser) {
        if (!running) { stopAll(); return; }
        running = false;
        int m = (int) Math.round(countedMs / 60000.0);
        if (m >= 5 || complete) event("focus", m);
        else if (byUser) event("focus-stopped", m);
        if (complete) {
            Melody chime = new Melody("chime", AudioAttributes.USAGE_ALARM);
            chime.setVolume(0.7f);
            chime.play();
            buzz(new long[] { 0, 300, 200, 300 });
            h.postDelayed(chime::release, 2500);
            say("Done. " + m + " minutes of " + title + (pickups == 0 ? ", without picking up the phone once." : ".") + " Stand up, drink some water, five minutes off.");
            h.postDelayed(this::stopAll, 12000);
        } else {
            stopAll();
        }
    }

    private void stopAll() {
        running = false;
        h.removeCallbacksAndMessages(null);
        if (sm != null) sm.unregisterListener(this);
        if (lock != null && lock.isHeld()) lock.release();
        try { stopForeground(STOP_FOREGROUND_REMOVE); } catch (Exception ignored) { }
        stopSelf();
    }

    @Override
    public void onDestroy() {
        h.removeCallbacksAndMessages(null);
        if (sm != null) sm.unregisterListener(this);
        if (voice != null) voice.shutdown();
        if (lock != null && lock.isHeld()) lock.release();
        if (current == this) current = null;
        super.onDestroy();
    }

    private void event(String k, int m) {
        try {
            JSONObject e = new JSONObject().put("k", k).put("at", System.currentTimeMillis()).put("id", id).put("track", track)
                .put("title", title).put("mins", m).put("planned", plannedMs / 60000).put("pickups", pickups).put("start", startedAt);
            Store.addEvent(this, e);
        } catch (Exception ignored) { }
    }

    private void say(String text) {
        if (!Store.opts(this).optBoolean("voice", true)) return;
        voice.say(text, AudioAttributes.USAGE_ASSISTANT, null);
    }

    private void buzz(long[] pattern) {
        try {
            Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (v != null) v.vibrate(VibrationEffect.createWaveform(pattern, -1));
        } catch (Exception ignored) { }
    }

    private static String mins(long ms) { return Math.round(ms / 60000.0) + " minutes"; }

    /** For Dinachari's screen. */
    static String status() {
        FocusService f = current;
        JSONObject o = new JSONObject();
        try {
            o.put("running", f != null && f.running);
            if (f != null && f.running) {
                o.put("id", f.id).put("track", f.track).put("title", f.title).put("planned", f.plannedMs / 60000)
                    .put("counted", f.countedMs / 1000).put("down", f.down).put("started", f.startedAt).put("pickups", f.pickups);
            }
        } catch (Exception ignored) { }
        return o.toString();
    }

    private Notification note() {
        String text;
        if (!running) text = "Getting the timer ready";
        else if (startedAt == 0) text = "Put the phone face down to start";
        else text = (countedMs / 60000) + " of " + (plannedMs / 60000) + " min" + (down ? " · face down" : " · paused: face down to continue");
        return new Notification.Builder(this, Notifier.STATUS)
            .setSmallIcon(R.drawable.ic_stat_alarm)
            .setContentTitle(title)
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .addAction(new Notification.Action.Builder(null, "Stop", Notifier.focusStop(this)).build())
            .build();
    }

    private void notifyNote() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        try { if (nm != null) nm.notify(NOTE, note()); } catch (Exception ignored) { }
    }
}
