package io.github.manojhunasimarad.dinachari;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;

/**
 * Running late. The page sends, for each day, a few late versions of the morning ("late": woke 15, 30, 45, 60 or
 * 90 minutes late) and of the evening ("lateHome"), each with what to say and how the day's block reminders move
 * (block id → new time, or null: dropped). When the wake-up alarm stops, or a ride home ends, the right version is
 * applied: the reminders move, and the voice says what changed.
 */
final class Late {
    private Late() { }

    /** The moves applied for a date: {blockId: at (ms) or null}. */
    static JSONObject moves(Context c, String date) {
        try { return new JSONObject(Store.prefs(c).getString("late:" + date, "{}")); } catch (Exception e) { return new JSONObject(); }
    }

    /** The wake-up stopped at now; planned was the alarm's time. The task itself takes a few minutes. */
    static String wake(Context c, String date, long planned, long now) {
        int m = (int) ((now - planned) / 60000L) - 5;
        return apply(c, date, "late", m);
    }

    /** A ride home ended at arrivedAt: compare with the planned arrival and, if late, say what moved. */
    static void home(Context c, long arrivedAt) {
        Calendar k = Calendar.getInstance();
        k.setTimeInMillis(arrivedAt);
        String date = Plan.ymd(k);
        JSONObject days = Store.plan(c).optJSONObject("days");
        JSONObject day = days == null ? null : days.optJSONObject(date);
        if (day == null || !day.has("home")) return;
        int minute = k.get(Calendar.HOUR_OF_DAY) * 60 + k.get(Calendar.MINUTE);
        String say = apply(c, date, "lateHome", minute - day.optInt("home"));
        if (say.isEmpty()) return;
        Plan.Item it = new Plan.Item();
        it.id = "home-late:" + date;
        it.kind = "note";
        it.title = "Home late: the evening changed";
        it.say = say;
        it.date = date;
        it.at = System.currentTimeMillis();
        List<Plan.Item> one = new ArrayList<>();
        one.add(it);
        RingService.start(c, one);
    }

    static String apply(Context c, String date, String key, int late) {
        if (late < 12) return "";
        JSONObject days = Store.plan(c).optJSONObject("days");
        JSONObject day = days == null ? null : days.optJSONObject(date);
        JSONArray vs = day == null ? null : day.optJSONArray(key);
        if (vs == null) return "";
        JSONObject pick = null;
        for (int i = 0; i < vs.length(); i++) {
            JSONObject v = vs.optJSONObject(i);
            if (v != null && v.optInt("min", 999) <= late + 7 && (pick == null || v.optInt("min") > pick.optInt("min"))) pick = v;
        }
        if (pick == null) return "";
        try {
            JSONObject have = moves(c, date), mv = pick.optJSONObject("moves");
            if (mv != null) {
                JSONArray names = mv.names();
                if (names != null) for (int i = 0; i < names.length(); i++) {
                    String n = names.getString(i);
                    have.put(n, mv.isNull(n) ? JSONObject.NULL : mv.get(n));
                }
            }
            Store.prefs(c).edit().putString("late:" + date, have.toString()).apply();
            Store.addEvent(c, new JSONObject().put("k", "late").put("at", System.currentTimeMillis()).put("date", date).put("where", key).put("mins", late).put("variant", pick.optInt("min")));
        } catch (Exception ignored) { }
        Scheduler.reschedule(c);
        return pick.optString("say", "");
    }
}
