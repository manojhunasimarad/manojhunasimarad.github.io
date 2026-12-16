package io.github.manojhunasimarad.dinachari;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

/** What the phone keeps for itself: the plan the page sent, alarms added here (snooze, the wake-up check,
 *  "15 more minutes", tests), what happened (for the page to log), and the barcode for the wake-up task. */
final class Store {
    private Store() { }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("dinachari", Context.MODE_PRIVATE);
    }

    static JSONObject plan(Context c) {
        try { return new JSONObject(prefs(c).getString("plan", "{}")); } catch (Exception e) { return new JSONObject(); }
    }

    static void setPlan(Context c, String json) {
        prefs(c).edit().putString("plan", json).putLong("planAt", System.currentTimeMillis()).apply();
    }

    static JSONObject opts(Context c) {
        JSONObject o = plan(c).optJSONObject("opts");
        return o == null ? new JSONObject() : o;
    }

    static String name(Context c) {
        return plan(c).optString("name", "");
    }

    /* ---------------------------------------------------------------- alarms added on the phone */
    static JSONArray extra(Context c) {
        try { return new JSONArray(prefs(c).getString("extra", "[]")); } catch (Exception e) { return new JSONArray(); }
    }

    static void addExtra(Context c, JSONObject item) {
        JSONArray a = extra(c), out = new JSONArray();
        long now = System.currentTimeMillis();
        String id = item.optString("id");
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o != null && o.optLong("at") > now - 3600000L && !o.optString("id").equals(id)) out.put(o);
        }
        out.put(item);
        prefs(c).edit().putString("extra", out.toString()).apply();
    }

    static void removeExtra(Context c, String idPrefix) {
        JSONArray a = extra(c), out = new JSONArray();
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o != null && !o.optString("id").startsWith(idPrefix)) out.put(o);
        }
        prefs(c).edit().putString("extra", out.toString()).apply();
    }

    /* ---------------------------------------------------------------- what happened */
    static synchronized void addEvent(Context c, JSONObject ev) {
        JSONArray a;
        try { a = new JSONArray(prefs(c).getString("events", "[]")); } catch (Exception e) { a = new JSONArray(); }
        JSONArray out = new JSONArray();
        for (int i = Math.max(0, a.length() - 60); i < a.length(); i++) out.put(a.opt(i));
        out.put(ev);
        prefs(c).edit().putString("events", out.toString()).apply();
    }

    static synchronized String takeEvents(Context c) {
        String s = prefs(c).getString("events", "[]");
        prefs(c).edit().putString("events", "[]").apply();
        return s;
    }

    /* ---------------------------------------------------------------- bookkeeping */
    static long handledUntil(Context c) { return prefs(c).getLong("handledUntil", 0L); }

    static void setHandledUntil(Context c, long t) { prefs(c).edit().putLong("handledUntil", t).apply(); }

    static String barcode(Context c) { return prefs(c).getString("barcode", ""); }

    static String barcodeFormat(Context c) { return prefs(c).getString("barcodeFormat", ""); }

    static void setBarcode(Context c, String text, String format) {
        prefs(c).edit().putString("barcode", text == null ? "" : text).putString("barcodeFormat", format == null ? "" : format).apply();
    }

    /** "…4417" style label for a saved code, so the screen can say which one to find. */
    static String barcodeLabel(Context c) {
        String b = barcode(c);
        if (b.isEmpty()) return "";
        return b.length() <= 4 ? b : "…" + b.substring(b.length() - 4);
    }
}
