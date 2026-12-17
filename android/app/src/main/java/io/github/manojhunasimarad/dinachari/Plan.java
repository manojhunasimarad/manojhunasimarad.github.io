package io.github.manojhunasimarad.dinachari;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/**
 * The plan the page sends (DinachariNative.sync), and the moments it describes.
 *
 * {
 *   "v": 1, "name": "Manoj",
 *   "rules": [{"id":"wake","kind":"wake","time":"06:00","days":[0,1,2,3,4,5,6],"title":"Wake up","say":"…","mission":"wake"}],
 *   "once":  [{"id":"timer:x","kind":"timer","at":1734400000000,"title":"Dal","say":"Dal is done."}],
 *   "days":  {"2026-12-17": {"brief":"…", "clean": {"say":"…","steps":["…"]}, "leave": {"skip":true}}},
 *   "opts":  {"wakeTask":"barcode","snooze":1,"check":true,"voice":true}
 * }
 *
 * Rules repeat on their own, so alarms keep ringing even if the app is not opened for weeks; "days" only adds
 * that day's words (the morning briefing, today's cleaning steps) and is refreshed whenever Dinachari is open.
 */
final class Plan {
    private Plan() { }

    static final class Item {
        String id = "", kind = "", title = "", say = "", mission = "", date = "", track = "";
        long at, planned;
        int mins;
        JSONArray steps;
        int snoozed;

        boolean loud() {
            return "wake".equals(kind) || "check".equals(kind) || "bed".equals(kind) || "timer".equals(kind);
        }

        int priority() {
            switch (kind) {
                case "wake": return 0;
                case "check": return 1;
                case "bed": return 2;
                case "timer": return 3;
                default: return 5;
            }
        }

        JSONObject toJson() {
            JSONObject o = new JSONObject();
            try {
                o.put("id", id).put("kind", kind).put("title", title).put("say", say).put("mission", mission)
                    .put("date", date).put("at", at).put("snoozed", snoozed).put("planned", planned).put("track", track).put("mins", mins);
                if (steps != null) o.put("steps", steps);
            } catch (Exception ignored) { }
            return o;
        }

        static Item fromJson(JSONObject o) {
            Item it = new Item();
            it.id = o.optString("id", "");
            it.kind = o.optString("kind", "note");
            it.title = o.optString("title", "");
            it.say = o.optString("say", "");
            it.mission = o.optString("mission", "");
            it.date = o.optString("date", "");
            it.at = o.optLong("at", 0L);
            it.steps = o.optJSONArray("steps");
            it.snoozed = o.optInt("snoozed", 0);
            it.track = o.optString("track", "");
            it.mins = o.optInt("mins", 0);
            it.planned = o.optLong("planned", 0L);
            if (it.planned <= 0) it.planned = it.at;
            if (it.date.isEmpty() && it.at > 0) {
                Calendar k = Calendar.getInstance();
                k.setTimeInMillis(it.at);
                it.date = ymd(k);
            }
            return it;
        }
    }

    static String ymd(Calendar c) {
        return String.format(Locale.US, "%04d-%02d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }

    static int toMin(String hhmm) {
        if (hhmm == null) return -1;
        String[] p = hhmm.trim().split(":");
        if (p.length != 2) return -1;
        try {
            int h = Integer.parseInt(p[0]), m = Integer.parseInt(p[1]);
            if (h < 0 || h > 23 || m < 0 || m > 59) return -1;
            return h * 60 + m;
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    private static boolean has(JSONArray a, int v) {
        for (int i = 0; i < a.length(); i++) if (a.optInt(i, -1) == v) return true;
        return false;
    }

    /** Every moment in (from, to], soonest first; at the same minute the louder one first. */
    static List<Item> between(Context c, long from, long to) {
        JSONObject plan = Store.plan(c);
        JSONObject days = plan.optJSONObject("days");
        if (days == null) days = new JSONObject();
        List<Item> out = new ArrayList<>();

        JSONArray rules = plan.optJSONArray("rules");
        if (rules != null) {
            for (int i = 0; i < rules.length(); i++) {
                JSONObject r = rules.optJSONObject(i);
                if (r == null || !r.optBoolean("on", true)) continue;
                int minute = toMin(r.optString("time"));
                if (minute < 0) continue;
                JSONArray dl = r.optJSONArray("days");
                Calendar start = Calendar.getInstance();
                start.setTimeInMillis(from);
                start.set(Calendar.HOUR_OF_DAY, 0);
                start.set(Calendar.MINUTE, 0);
                start.set(Calendar.SECOND, 0);
                start.set(Calendar.MILLISECOND, 0);
                for (int d = 0; d < 10; d++) {
                    Calendar k = (Calendar) start.clone();
                    k.add(Calendar.DAY_OF_MONTH, d);
                    k.set(Calendar.HOUR_OF_DAY, minute / 60);
                    k.set(Calendar.MINUTE, minute % 60);
                    long at = k.getTimeInMillis();
                    if (at <= from) continue;
                    if (at > to) break;
                    if (dl != null && !has(dl, k.get(Calendar.DAY_OF_WEEK) - 1)) continue;
                    String date = ymd(k), rid = r.optString("id", "");
                    JSONObject day = days.optJSONObject(date);
                    JSONObject over = day == null ? null : day.optJSONObject(rid);
                    if (over != null && over.optBoolean("skip", false)) continue;
                    if (over != null && toMin(over.optString("time", "")) >= 0) {        // e.g. a day off: sleep in
                        int m2 = toMin(over.optString("time"));
                        k.set(Calendar.HOUR_OF_DAY, m2 / 60);
                        k.set(Calendar.MINUTE, m2 % 60);
                        at = k.getTimeInMillis();
                        if (at <= from || at > to) continue;
                    }
                    Item it = new Item();
                    it.id = rid + "@" + date;
                    it.kind = r.optString("kind", "note");
                    it.title = over != null && over.has("title") ? over.optString("title") : r.optString("title", "");
                    it.say = over != null && over.has("say") ? over.optString("say") : r.optString("say", "");
                    it.steps = over != null && over.has("steps") ? over.optJSONArray("steps") : r.optJSONArray("steps");
                    it.mission = r.optString("mission", "");
                    it.date = date;
                    it.at = at;
                    it.planned = at;
                    out.add(it);
                }
            }
        }
        addOnce(c, out, plan.optJSONArray("once"), from, to);
        addOnce(c, out, Store.extra(c), from, to);
        Collections.sort(out, (a, b) -> a.at != b.at ? Long.compare(a.at, b.at) : Integer.compare(a.priority(), b.priority()));
        return out;
    }

    /** One-off moments; a day plan's blocks ("block:date:id") follow the late version applied for that date. */
    private static void addOnce(Context c, List<Item> out, JSONArray a, long from, long to) {
        if (a == null) return;
        java.util.Map<String, JSONObject> late = new java.util.HashMap<>();
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null) continue;
            long at = o.optLong("at", 0L);
            String id = o.optString("id", "");
            if (id.startsWith("block:")) {
                String[] p = id.split(":");
                if (p.length == 3) {
                    JSONObject mv = late.get(p[1]);
                    if (mv == null) { mv = Late.moves(c, p[1]); late.put(p[1], mv); }
                    if (mv.has(p[2])) {
                        if (mv.isNull(p[2])) continue;
                        at = mv.optLong(p[2], at);
                    }
                }
            }
            if (at > from && at <= to) {
                Item it = Item.fromJson(o);
                it.at = at;
                out.add(it);
            }
        }
    }

    /** The morning words for a date, written by the page; empty if the page has not been opened lately. */
    static String brief(Context c, String date) {
        JSONObject days = Store.plan(c).optJSONObject("days");
        JSONObject day = days == null ? null : days.optJSONObject(date);
        return day == null ? "" : day.optString("brief", "");
    }
}
