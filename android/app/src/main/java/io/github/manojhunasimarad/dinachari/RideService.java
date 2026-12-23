package io.github.manojhunasimarad.dinachari;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;

/**
 * Logs scooter rides between home and the office, to learn which time and which road are quickest.
 *
 * Armed (by the leave reminder, the "leaving the office?" reminder, or Dinachari): it checks the location now and
 * then, and starts recording once you have moved 250 m or are going faster than walking. Recording: a GPS point
 * every few seconds, kept every 30 m. It stops by itself at the other place (home or office, learned from where
 * rides end), after 6 minutes without moving, or after 2.5 hours. Nothing leaves the phone except to Dinachari.
 */
public class RideService extends Service implements LocationListener {
    static final String ARM = "io.github.manojhunasimarad.dinachari.RIDE_ARM";
    static final String STOP = "io.github.manojhunasimarad.dinachari.RIDE_STOP";
    static volatile RideService current;
    private static final int NOTE = 71;

    private final Handler h = new Handler(Looper.getMainLooper());
    private LocationManager lm;
    private PowerManager.WakeLock lock;
    private String dir = "office";            // where to: office | home
    private boolean recording;
    private long armedAt, startAt, lastMoveAt;
    private Location armPoint, lastKept, lastMovePoint;
    private final List<double[]> pts = new ArrayList<>();
    private double dist;

    static boolean allowed(Context c) {
        return c.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    static boolean background(Context c) {
        return Build.VERSION.SDK_INT < 29 || c.checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    /** Arms a ride towards dir. From the background this needs "Allow all the time" location access. */
    static void arm(Context c, String dir) {
        if (!allowed(c)) return;
        Intent i = new Intent(c, RideService.class).setAction(ARM).putExtra("dir", dir);
        try { c.startForegroundService(i); } catch (Exception ignored) { }
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        current = this;
        Notifier.channels(this);
        lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
    }

    private boolean foreground() {
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE, note(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(NOTE, note());
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!allowed(this) || !foreground()) { stopSelf(); return START_NOT_STICKY; }
        String act = intent == null ? null : intent.getAction();
        if (STOP.equals(act)) { end(true); return START_NOT_STICKY; }
        if (ARM.equals(act) && !recording) {
            String d = intent.getStringExtra("dir");
            dir = "home".equals(d) ? "home" : "office";
            armedAt = System.currentTimeMillis();
            armPoint = null;
            listen(20000, 0);
            try {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (lock == null) { lock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "dinachari:ride"); lock.setReferenceCounted(false); }
                lock.acquire(4 * 3600000L);
            } catch (Exception ignored) { }
            h.removeCallbacks(check);
            h.postDelayed(check, 30000);
            foreground();
        }
        return START_NOT_STICKY;
    }

    @SuppressLint("MissingPermission")
    private void listen(long everyMs, float meters) {
        try {
            lm.removeUpdates(this);
            if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, everyMs, meters, this, Looper.getMainLooper());
            if (!recording && lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, everyMs, meters, this, Looper.getMainLooper());
        } catch (Exception ignored) { }
    }

    @Override
    public void onLocationChanged(Location l) {
        long now = System.currentTimeMillis();
        if (!recording) {
            if (armPoint == null) { armPoint = l; return; }
            boolean moved = l.distanceTo(armPoint) > 250 || (l.hasSpeed() && l.getSpeed() > 4f);
            if (moved) {
                recording = true;
                startAt = now;
                lastMoveAt = now;
                lastMovePoint = l;
                pts.clear();
                dist = 0;
                lastKept = null;
                keep(armPoint);
                keep(l);
                listen(4000, 5);
                foreground();
            }
            return;
        }
        if (l.hasAccuracy() && l.getAccuracy() > 35) return;
        if (lastMovePoint == null || l.distanceTo(lastMovePoint) > 60) { lastMovePoint = l; lastMoveAt = now; }
        if (lastKept == null || l.distanceTo(lastKept) >= 30) keep(l);
        double[] dest = place(dir);
        if (dest != null && now - startAt > 3 * 60000L) {
            float[] r = new float[1];
            Location.distanceBetween(l.getLatitude(), l.getLongitude(), dest[0], dest[1], r);
            if (r[0] < 150) end(false);
        }
    }

    private void keep(Location l) {
        if (lastKept != null) dist += l.distanceTo(lastKept);
        lastKept = l;
        pts.add(new double[] { round(l.getLatitude()), round(l.getLongitude()), l.getTime() > 0 ? l.getTime() : System.currentTimeMillis(), l.hasSpeed() ? Math.round(l.getSpeed() * 10) / 10.0 : -1 });
    }

    private static double round(double v) { return Math.round(v * 1e5) / 1e5; }

    @Override public void onStatusChanged(String p, int s, Bundle b) { }
    @Override public void onProviderEnabled(String p) { }
    @Override public void onProviderDisabled(String p) { }

    private final Runnable check = new Runnable() {
        @Override
        public void run() {
            long now = System.currentTimeMillis();
            if (!recording && now - armedAt > 90 * 60000L) { end(true); return; }              // never left
            if (recording && now - lastMoveAt > 6 * 60000L && dist > 1000) { end(false); return; }   // stopped for good
            if (recording && now - startAt > 150 * 60000L) { end(false); return; }
            foreground();
            h.postDelayed(this, 30000);
        }
    };

    /** Stops; saves the ride if it was one (over 1 km and 3 minutes). */
    private void end(boolean byUser) {
        h.removeCallbacksAndMessages(null);
        try { lm.removeUpdates(this); } catch (Exception ignored) { }
        if (recording && dist > 1000 && pts.size() > 3) {
            long endAt = lastMoveAt > startAt ? lastMoveAt : System.currentTimeMillis();
            if (endAt - startAt > 3 * 60000L) save(endAt);
        }
        recording = false;
        if (lock != null && lock.isHeld()) lock.release();
        try { stopForeground(STOP_FOREGROUND_REMOVE); } catch (Exception ignored) { }
        stopSelf();
    }

    private void save(long endAt) {
        try {
            JSONArray p = new JSONArray();
            for (double[] d : pts) p.put(new JSONArray().put(d[0]).put(d[1]).put((long) d[2]).put(d[3]));
            JSONObject t = new JSONObject().put("id", String.valueOf(startAt)).put("dir", dir).put("start", startAt).put("end", endAt)
                .put("dist", Math.round(dist)).put("pts", p);
            File dirF = new File(getFilesDir(), "trips");
            if (!dirF.exists() && !dirF.mkdirs()) return;
            try (FileOutputStream out = new FileOutputStream(new File(dirF, startAt + ".json"))) { out.write(t.toString().getBytes(StandardCharsets.UTF_8)); }
            double[] last = pts.get(pts.size() - 1);
            learnPlace(dir, last[0], last[1]);
            if (pts.size() > 0 && place("office".equals(dir) ? "home" : "office") == null) learnPlace("office".equals(dir) ? "home" : "office", pts.get(0)[0], pts.get(0)[1]);
            Store.addEvent(this, new JSONObject().put("k", "ride").put("at", endAt).put("id", String.valueOf(startAt)).put("dir", dir)
                .put("start", startAt).put("end", endAt).put("dist", Math.round(dist)));
            if ("home".equals(dir)) Late.home(this, endAt);
        } catch (Exception ignored) { }
    }

    /* ---------------------------------------------------------------- home and office, learned from where rides end */
    static double[] place(Context c, String name) {
        try {
            JSONObject o = new JSONObject(Store.prefs(c).getString("place:" + name, "{}"));
            if (!o.has("lat")) return null;
            return new double[] { o.getDouble("lat"), o.getDouble("lon") };
        } catch (Exception e) { return null; }
    }

    private double[] place(String name) { return place(this, name); }

    /** A running average of the last few arrivals, so one odd parking spot doesn't move "home". */
    static void learnPlace(Context c, String name, double lat, double lon) {
        try {
            JSONObject o = new JSONObject(Store.prefs(c).getString("place:" + name, "{}"));
            int n = Math.min(o.optInt("n", 0), 4);
            double la = o.has("lat") ? (o.getDouble("lat") * n + lat) / (n + 1) : lat, lo = o.has("lon") ? (o.getDouble("lon") * n + lon) / (n + 1) : lon;
            Store.prefs(c).edit().putString("place:" + name, new JSONObject().put("lat", round(la)).put("lon", round(lo)).put("n", n + 1).toString()).apply();
        } catch (Exception ignored) { }
    }

    private void learnPlace(String name, double lat, double lon) { learnPlace(this, name, lat, lon); }

    /** Rides since a time, for Dinachari to analyse. */
    static String trips(Context c, long since) {
        JSONArray out = new JSONArray();
        File d = new File(c.getFilesDir(), "trips");
        File[] files = d.listFiles();
        if (files == null) return "[]";
        for (File f : files) {
            try {
                long id = Long.parseLong(f.getName().replace(".json", ""));
                if (id < since) continue;
                out.put(new JSONObject(new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8)));
            } catch (Exception ignored) { }
        }
        return out.toString();
    }

    static boolean deleteTrip(Context c, String id) {
        File f = new File(new File(c.getFilesDir(), "trips"), id.replaceAll("[^0-9]", "") + ".json");
        return f.delete();
    }

    static String status() {
        RideService r = current;
        JSONObject o = new JSONObject();
        try {
            o.put("on", r != null && (r.recording || r.armedAt > 0));
            if (r != null) o.put("recording", r.recording).put("dir", r.dir).put("dist", Math.round(r.dist)).put("start", r.startAt);
        } catch (Exception ignored) { }
        return o.toString();
    }

    @Override
    public void onDestroy() {
        h.removeCallbacksAndMessages(null);
        try { lm.removeUpdates(this); } catch (Exception ignored) { }
        if (lock != null && lock.isHeld()) lock.release();
        if (current == this) current = null;
        super.onDestroy();
    }

    private Notification note() {
        String text = recording ? String.format(java.util.Locale.US, "Logging the ride to %s · %.1f km", dir, dist / 1000) : "Waiting for you to set off to " + dir;
        return new Notification.Builder(this, Notifier.STATUS)
            .setSmallIcon(R.drawable.ic_stat_alarm)
            .setContentTitle("Ride log")
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .addAction(new Notification.Action.Builder(null, "Stop", Notifier.rideStop(this)).build())
            .build();
    }
}
