package io.github.manojhunasimarad.dinachari;

import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.os.Build;
import android.os.Process;

import org.json.JSONObject;

import java.util.HashMap;
import java.util.Map;

/**
 * Screen time from the phone's own usage records (Settings → Usage access → Dinachari): minutes in each app,
 * times the phone was unlocked, and screen-on time. Dinachari sorts the apps into reels and video, learning
 * (O'Reilly, Udemy and the like) and the rest.
 */
final class Usage {
    private Usage() { }

    @SuppressWarnings("deprecation")
    static boolean allowed(Context c) {
        AppOpsManager ops = (AppOpsManager) c.getSystemService(Context.APP_OPS_SERVICE);
        if (ops == null) return false;
        int mode = Build.VERSION.SDK_INT >= 29
            ? ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.getPackageName())
            : ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.getPackageName());
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    /** {allowed, apps: {package: ms}, unlocks, screen: ms} for [from, to). */
    static String json(Context c, long from, long to) {
        JSONObject o = new JSONObject();
        try {
            o.put("allowed", allowed(c));
            if (!allowed(c)) return o.toString();
            UsageStatsManager um = (UsageStatsManager) c.getSystemService(Context.USAGE_STATS_SERVICE);
            UsageEvents ev = um.queryEvents(from, to);
            UsageEvents.Event e = new UsageEvents.Event();
            Map<String, Long> open = new HashMap<>(), total = new HashMap<>();
            int unlocks = 0;
            long screenOn = -1, screen = 0;
            while (ev.hasNextEvent()) {
                ev.getNextEvent(e);
                String p = e.getPackageName();
                long t = e.getTimeStamp();
                switch (e.getEventType()) {
                    case UsageEvents.Event.ACTIVITY_RESUMED:
                        open.put(p, t);
                        break;
                    case UsageEvents.Event.ACTIVITY_PAUSED:
                        Long s = open.remove(p);
                        if (s != null && t > s) total.put(p, total.getOrDefault(p, 0L) + (t - s));
                        break;
                    case UsageEvents.Event.KEYGUARD_HIDDEN:
                        unlocks++;
                        break;
                    case UsageEvents.Event.SCREEN_INTERACTIVE:
                        screenOn = t;
                        break;
                    case UsageEvents.Event.SCREEN_NON_INTERACTIVE:
                        if (screenOn > 0 && t > screenOn) screen += t - screenOn;
                        screenOn = -1;
                        break;
                    default:
                        break;
                }
            }
            long end = Math.min(to, System.currentTimeMillis());
            for (Map.Entry<String, Long> en : open.entrySet()) if (end > en.getValue()) total.put(en.getKey(), total.getOrDefault(en.getKey(), 0L) + (end - en.getValue()));
            if (screenOn > 0 && end > screenOn) screen += end - screenOn;
            JSONObject apps = new JSONObject();
            for (Map.Entry<String, Long> en : total.entrySet()) if (en.getValue() >= 30000) apps.put(en.getKey(), en.getValue());
            o.put("apps", apps).put("unlocks", unlocks).put("screen", screen).put("from", from).put("to", to);
        } catch (Exception ignored) { }
        return o.toString();
    }
}
