package io.github.manojhunasimarad.dinachari;

import android.app.Notification;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Rings, talks and waits for the task. One reminder at a time; others wait in a queue (louder ones first).
 *
 * Wake-up: the tune starts quiet and grows over 45 seconds, the voice says the time and what to do, the phone
 * vibrates after 25 seconds. The task (scan the code in the bathroom, or three sums) turns it down while you
 * work on it, and back up if you stop for 30 seconds. Done: the briefing is read out, and 5 minutes later a
 * check asks "Still up?" — no answer in a minute and it rings again, with sums.
 * Lights out: a low, slow tune that stops when the phone goes on charge (or "15 more minutes", twice).
 * Cooking timer: rings and says which dish, until Stop.
 * Gentle reminders: a short chime and the words, spoken only when the phone is not on silent or in a call.
 */
public class RingService extends Service {
    static final String ACT_RING = "io.github.manojhunasimarad.dinachari.RING";
    static final String ACT_STOP = "io.github.manojhunasimarad.dinachari.STOP";
    static volatile RingService current;

    private final Handler h = new Handler(Looper.getMainLooper());
    private final List<Plan.Item> queue = new ArrayList<>();
    private Melody melody;
    private Voice voice;
    private Vibrator vib;
    private PowerManager.WakeLock lock;
    private BroadcastReceiver power;
    private long started, lastTouch, lastSay, quietUntil;
    private boolean vibrating;
    private int savedVol = -1;

    Plan.Item item;
    String phase = "";          // ring | task | briefing | gentle | done
    String briefing = "";
    boolean escalated, charging;

    static void start(Context c, List<Plan.Item> items) {
        JSONArray a = new JSONArray();
        for (Plan.Item it : items) a.put(it.toJson());
        Intent i = new Intent(c, RingService.class).setAction(ACT_RING).putExtra("items", a.toString());
        try {
            c.startForegroundService(i);
        } catch (Exception e) {
            // The system refused to start it (rare): at least show each one, with the alarm screen for loud ones.
            for (Plan.Item it : items) {
                if (it.loud()) Notifier.note(c, it.title.isEmpty() ? "Dinachari" : it.title, it.say, it);
                else Notifier.reminder(c, it);
            }
        }
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        current = this;
        Notifier.channels(this);
        voice = new Voice(this);
        vib = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
    }

    private void goForeground(Notification n) {
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(Notifier.ONGOING, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(Notifier.ONGOING, n);
        } catch (Exception ignored) { }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        goForeground(item != null && item.loud() && !"briefing".equals(phase) ? Notifier.ringing(this, item) : Notifier.working(this));
        String act = intent == null ? null : intent.getAction();
        if (ACT_STOP.equals(act)) {
            stopCurrent();
            return START_NOT_STICKY;
        }
        if (intent != null && intent.hasExtra("items")) {
            try {
                JSONArray a = new JSONArray(intent.getStringExtra("items"));
                for (int i = 0; i < a.length(); i++) queue.add(Plan.Item.fromJson(a.getJSONObject(i)));
            } catch (Exception ignored) { }
            Collections.sort(queue, (x, y) -> Integer.compare(x.priority(), y.priority()));
        }
        if (item == null) next();
        else if (!queue.isEmpty() && queue.get(0).loud() && !item.loud()) next();   // an alarm interrupts a reminder
        else RingActivity.refresh();
        return START_NOT_STICKY;
    }

    /* ---------------------------------------------------------------- the queue */
    private void next() {
        stopSound();
        h.removeCallbacksAndMessages(null);
        voice.stop();
        item = queue.isEmpty() ? null : queue.remove(0);
        escalated = false;
        charging = false;
        briefing = "";
        if (item == null) { stopAll(); return; }
        started = lastTouch = System.currentTimeMillis();
        lastSay = 0;
        quietUntil = 0;
        if (item.loud()) ring(); else gentle();
        RingActivity.refresh();
    }

    /** next(), but only if the same reminder is still the current one (speech end and a safety timer both call it). */
    private void nextIf(Plan.Item expected) {
        if (item == expected && item != null) next();
    }

    private void stopAll() {
        stopSound();
        restoreVolume();
        voice.stop();
        h.removeCallbacksAndMessages(null);
        item = null;
        phase = "";
        if (lock != null && lock.isHeld()) lock.release();
        try { stopForeground(STOP_FOREGROUND_REMOVE); } catch (Exception ignored) { }
        stopSelf();
        RingActivity.refresh();
    }

    @Override
    public void onDestroy() {
        stopSound();
        restoreVolume();
        h.removeCallbacksAndMessages(null);
        if (voice != null) voice.shutdown();
        if (lock != null && lock.isHeld()) lock.release();
        if (current == this) current = null;
        super.onDestroy();
    }

    /* ---------------------------------------------------------------- ringing */
    private void ring() {
        phase = "ring";
        acquire(17 * 60000L);
        if ("wake".equals(item.kind) || "check".equals(item.kind)) raiseAlarmVolume(0.7);
        melody = new Melody("bed".equals(item.kind) ? "bed" : "wake", AudioAttributes.USAGE_ALARM);
        melody.play();
        goForeground(Notifier.ringing(this, item));
        if ("bed".equals(item.kind)) watchPower();
        openScreen();
        h.post(tick);
    }

    private void openScreen() {
        try {
            startActivity(new Intent(this, RingActivity.class).putExtra("mode", "ring")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION));
        } catch (Exception ignored) { }   // when not allowed, the full-screen notification opens it
    }

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (item == null || !("ring".equals(phase) || "task".equals(phase))) return;
            long now = System.currentTimeMillis(), t = now - started;
            float v;
            switch (item.kind) {
                case "wake": v = Math.min(1f, 0.12f + t / 45000f); break;
                case "check": v = escalated ? Math.min(1f, 0.5f + t / 20000f) : 0.35f; break;
                case "bed": v = Math.min(0.55f, 0.12f + t / 60000f); break;
                default: v = Math.min(1f, 0.45f + t / 20000f);
            }
            if ("task".equals(phase)) {
                boolean idle = now > quietUntil && now - lastTouch > 30000;
                v = idle ? Math.max(v, 0.9f) : Math.min(v, 0.1f);
            }
            if (voice.speaking()) v *= 0.25f;
            if (melody != null) melody.setVolume(v);

            boolean wakeLike = "wake".equals(item.kind) || ("check".equals(item.kind) && escalated);
            vibrate(("ring".equals(phase) && wakeLike && t > 25000) || "timer".equals(item.kind));

            long every = "wake".equals(item.kind) ? 40000 : "check".equals(item.kind) ? 20000 : "bed".equals(item.kind) ? 60000 : 25000;
            long first = "check".equals(item.kind) ? 1500 : 6000;
            if ("ring".equals(phase) && voiceOn() && (lastSay == 0 ? t > first : now - lastSay > every)) {
                lastSay = now;
                voice.say(prompt(), AudioAttributes.USAGE_ALARM, null);
            }
            if ("check".equals(item.kind) && !escalated && t > 60000) { escalate(); return; }
            if (t > 15 * 60000L) { timeout(); return; }
            h.postDelayed(this, 500);
        }
    };

    private String prompt() {
        String name = Store.name(this), hi = name.isEmpty() ? "" : ", " + name;
        String time = clock(System.currentTimeMillis());
        switch (item.kind) {
            case "wake":
                return "Good morning" + hi + ". It's " + time + ". Time to get up. "
                    + (useBarcode() ? "Go and scan the code in the bathroom." : "Sit up and solve three quick sums.");
            case "check":
                return escalated ? "You went back to sleep. Solve the sums to stop this." : "Still awake? Tap I'm up.";
            case "bed":
                return "It's " + time + ". Lights out. Put the phone on charge, away from the bed, to stop this.";
            default:
                return item.say.isEmpty() ? item.title : item.say;
        }
    }

    static String clock(long t) {
        return new SimpleDateFormat("h:mm a", Locale.US).format(new Date(t));
    }

    boolean voiceOn() { return Store.opts(this).optBoolean("voice", true); }

    /** The wake-up task: the saved barcode (the default once one is saved), or sums. */
    boolean useBarcode() {
        if (item == null || Store.barcode(this).isEmpty()) return false;
        if ("check".equals(item.kind) || "math".equals(item.mission)) return false;
        String t = Store.opts(this).optString("wakeTask", "barcode");
        if ("math".equals(t)) return false;
        if ("alternate".equals(t)) return Calendar.getInstance().get(Calendar.DAY_OF_YEAR) % 2 == 0;
        return true;
    }

    int snoozesLeft() {
        if (item == null || !"wake".equals(item.kind)) return 0;
        return Math.max(0, Store.opts(this).optInt("snooze", 1) - item.snoozed);
    }

    int postponesLeft() {
        return item != null && "bed".equals(item.kind) ? Math.max(0, 2 - item.snoozed) : 0;
    }

    boolean chargeToStop() { return Store.opts(this).optBoolean("bedCharge", true); }

    /* ---------------------------------------------------------------- what the alarm screen calls */
    void touch() { lastTouch = System.currentTimeMillis(); }

    void beginTask(boolean scanning) {
        if (item == null) return;
        long now = System.currentTimeMillis();
        phase = "task";
        lastTouch = now;
        quietUntil = scanning ? now + 90000 : 0;
        vibrate(false);
        voice.stop();
        RingActivity.refresh();
    }

    void snooze() {
        if (item == null || snoozesLeft() <= 0) return;
        Plan.Item s = Plan.Item.fromJson(item.toJson());
        s.id = "snooze:" + item.date;
        s.at = System.currentTimeMillis() + 5 * 60000L;
        s.snoozed = item.snoozed + 1;
        Store.addExtra(this, s.toJson());
        Scheduler.reschedule(this);
        event("snooze", null);
        restoreVolume();
        next();
    }

    void solved(String how) {
        if (item == null) return;
        long now = System.currentTimeMillis();
        stopSound();
        restoreVolume();
        h.removeCallbacksAndMessages(null);
        if ("check".equals(item.kind)) {
            event("check", how);
            phase = "done";
            RingActivity.refresh();
            final Plan.Item mine = item;
            voice.say(escalated ? "Good. Now stay up." : "Great. Have a good day.", AudioAttributes.USAGE_ALARM, () -> nextIf(mine));
            h.postDelayed(() -> nextIf(mine), 8000);
            return;
        }
        event("wake", how);
        String late = Late.wake(this, item.date, item.planned > 0 ? item.planned : item.at, now);
        if (Store.opts(this).optBoolean("check", true)) {
            Plan.Item ck = new Plan.Item();
            ck.id = "check:" + item.date;
            ck.kind = "check";
            ck.title = "Still up?";
            ck.say = "Still awake? Tap I'm up.";
            ck.date = item.date;
            ck.at = now + 5 * 60000L;
            Store.addExtra(this, ck.toJson());
            Scheduler.reschedule(this);
        }
        briefing = (late.isEmpty() ? "" : late + " ") + morningText();
        phase = "briefing";
        goForeground(Notifier.speaking(this, "Good morning", briefing));
        RingActivity.refresh();
        final Plan.Item mine = item;
        if (voiceOn()) voice.say(briefing, AudioAttributes.USAGE_ALARM, () -> nextIf(mine));
        else h.postDelayed(() -> nextIf(mine), 1500);
        h.postDelayed(() -> nextIf(mine), 120000);
    }

    void imUp() {
        if (item != null && "check".equals(item.kind) && !escalated) solved("tap");
    }

    void notYet() {
        if (item == null || postponesLeft() <= 0) return;
        Plan.Item b = Plan.Item.fromJson(item.toJson());
        b.id = "bed-again:" + item.date + ":" + (item.snoozed + 1);
        b.at = System.currentTimeMillis() + 15 * 60000L;
        b.snoozed = item.snoozed + 1;
        Store.addExtra(this, b.toJson());
        Scheduler.reschedule(this);
        next();
    }

    void goingToSleep() {
        if (item == null || !"bed".equals(item.kind) || "done".equals(phase)) return;
        event("bed", charging ? "charger" : "tap");
        stopSound();
        h.removeCallbacksAndMessages(null);
        phase = "done";
        RingActivity.refresh();
        String next = "";
        try {
            JSONObject n = new JSONObject(Store.prefs(this).getString("next", "{}"));
            if ("wake".equals(n.optString("kind"))) next = " Your alarm is at " + clock(n.optLong("at")) + ".";
        } catch (Exception ignored) { }
        final Plan.Item mine = item;
        voice.say("Good night." + next, AudioAttributes.USAGE_ALARM, () -> nextIf(mine));
        h.postDelayed(() -> nextIf(mine), 10000);
    }

    /** "Stop" on a timer or a reminder, "Quiet" on the briefing. Wake-up and lights out have their own ways. */
    void stopCurrent() {
        if (item == null) { stopAll(); return; }
        if ("timer".equals(item.kind) || "gentle".equals(phase) || "briefing".equals(phase) || "done".equals(phase)) next();
    }

    private void escalate() {
        escalated = true;
        started = System.currentTimeMillis();
        lastSay = 0;
        phase = "ring";
        raiseAlarmVolume(0.8);
        stopSound();
        melody = new Melody("wake", AudioAttributes.USAGE_ALARM);
        melody.play();
        goForeground(Notifier.ringing(this, item));
        openScreen();
        RingActivity.refresh();
        h.post(tick);
    }

    private void timeout() {
        String title = item.title.isEmpty() ? "Dinachari" : item.title;
        if ("wake".equals(item.kind) || "check".equals(item.kind)) {
            event("missed", null);
            Notifier.note(this, "Wake-up alarm missed", "It rang for 15 minutes at " + clock(started) + ".", null);
        } else if ("timer".equals(item.kind)) {
            Notifier.note(this, title + " is done", item.say, null);
        }
        restoreVolume();
        next();
    }

    private String morningText() {
        String name = Store.name(this);
        String when = new SimpleDateFormat("h:mm a 'on' EEEE, d MMMM", Locale.US).format(new Date());
        String b = Plan.brief(this, item.date.isEmpty() ? Plan.ymd(Calendar.getInstance()) : item.date);
        if (b.isEmpty()) b = "Open Dinachari to see today's plan.";
        return "Good morning" + (name.isEmpty() ? "" : ", " + name) + ". It's " + when + ". " + b;
    }

    private void event(String kind, String how) {
        try {
            JSONObject e = new JSONObject().put("k", kind).put("at", System.currentTimeMillis());
            if (item != null) e.put("date", item.date).put("snoozed", item.snoozed).put("rang", Math.max(0, (System.currentTimeMillis() - item.at) / 1000));
            if (how != null) e.put("how", how);
            Store.addEvent(this, e);
        } catch (Exception ignored) { }
    }

    /* ---------------------------------------------------------------- gentle reminders */
    private void gentle() {
        phase = "gentle";
        // A study block arms the face-down timer; leaving (for the office, or from it) arms the ride log.
        if ("study".equals(item.kind) && "focus".equals(item.mission)) FocusService.start(this, item.id, item.track, item.title.replace("Study: ", ""), item.mins > 0 ? item.mins : 45);
        String rideDir = "leave".equals(item.kind) ? "office" : "ridehome".equals(item.kind) ? "home" : null;
        boolean autoRide = rideDir != null && Store.opts(this).optBoolean("rideLog", true) && RideService.allowed(this) && RideService.background(this);
        if (autoRide) RideService.arm(this, rideDir);
        Notifier.reminder(this, item, rideDir != null && !autoRide && RideService.allowed(this) ? rideDir : null);
        final Plan.Item first = item;
        if (RideService.current != null && "ridehome".equals(item.kind)) { h.postDelayed(() -> nextIf(first), 500); return; }
        AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        boolean riding = RideService.status().contains("\"recording\":true");
        boolean sound = !riding && !"ridehome".equals(item.kind) && am != null && am.getRingerMode() == AudioManager.RINGER_MODE_NORMAL && am.getMode() == AudioManager.MODE_NORMAL;
        final Plan.Item mine = item;
        if (!sound || !voiceOn()) {
            if (sound) { melody = new Melody("chime", AudioAttributes.USAGE_ASSISTANT); melody.setVolume(0.6f); melody.play(); }
            h.postDelayed(() -> nextIf(mine), 2500);
            return;
        }
        acquire(3 * 60000L);
        goForeground(Notifier.speaking(this, item.title.isEmpty() ? "Dinachari" : item.title, item.say));
        melody = new Melody("chime", AudioAttributes.USAGE_ASSISTANT);
        melody.setVolume(0.6f);
        melody.play();
        String words = (item.title.isEmpty() ? "" : item.title + ". ") + item.say;
        h.postDelayed(() -> { if (item == mine) voice.say(words, AudioAttributes.USAGE_ASSISTANT, () -> nextIf(mine)); }, 1500);
        h.postDelayed(() -> nextIf(mine), 150000);
    }

    /* ---------------------------------------------------------------- lights out: the charger */
    private void watchPower() {
        BatteryManager bm = (BatteryManager) getSystemService(Context.BATTERY_SERVICE);
        charging = bm != null && bm.isCharging();
        power = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                if (Intent.ACTION_POWER_CONNECTED.equals(i.getAction())) {
                    charging = true;
                    if (item != null && "bed".equals(item.kind) && chargeToStop()) goingToSleep();
                } else if (Intent.ACTION_POWER_DISCONNECTED.equals(i.getAction())) {
                    charging = false;
                    RingActivity.refresh();
                }
            }
        };
        IntentFilter f = new IntentFilter();
        f.addAction(Intent.ACTION_POWER_CONNECTED);
        f.addAction(Intent.ACTION_POWER_DISCONNECTED);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(power, f, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(power, f);
    }

    /* ---------------------------------------------------------------- sound, vibration, volume, wake lock */
    private void stopSound() {
        if (melody != null) { melody.release(); melody = null; }
        vibrate(false);
        if (power != null) {
            try { unregisterReceiver(power); } catch (Exception ignored) { }
            power = null;
        }
    }

    private void vibrate(boolean on) {
        if (vib == null || on == vibrating) return;
        vibrating = on;
        try {
            if (on) {
                long[] pattern = item != null && "timer".equals(item.kind) ? new long[] { 0, 400, 300, 400, 900 } : new long[] { 0, 500, 700, 500, 1500 };
                AudioAttributes aa = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build();
                vib.vibrate(VibrationEffect.createWaveform(pattern, 0), aa);
            } else {
                vib.cancel();
            }
        } catch (Exception ignored) { }
    }

    private void raiseAlarmVolume(double share) {
        AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (am == null) return;
        int max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM), cur = am.getStreamVolume(AudioManager.STREAM_ALARM);
        int want = (int) Math.ceil(max * share);
        if (cur >= want) return;
        if (savedVol < 0) savedVol = cur;
        try { am.setStreamVolume(AudioManager.STREAM_ALARM, want, 0); } catch (Exception ignored) { }
    }

    private void restoreVolume() {
        if (savedVol < 0) return;
        AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        try { if (am != null) am.setStreamVolume(AudioManager.STREAM_ALARM, savedVol, 0); } catch (Exception ignored) { }
        savedVol = -1;
    }

    private void acquire(long ms) {
        try {
            if (lock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                lock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "dinachari:ring");
                lock.setReferenceCounted(false);
            }
            lock.acquire(ms);
        } catch (Exception ignored) { }
    }
}
