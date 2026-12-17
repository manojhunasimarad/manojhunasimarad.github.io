package io.github.manojhunasimarad.dinachari;

import android.Manifest;
import android.location.Location;
import android.location.LocationManager;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Dinachari as an Android app: the live site (so every update reaches the phone without a new APK), plus what a
 * web page can't do on a phone — alarms that ring with the app closed, a voice, the wake-up task, the camera.
 *
 * The page sees two objects:
 *   window.KitchenAndroid   the helpers Dinachari already uses in Kitchen's app (save a file, share, keep awake)
 *   window.DinachariNative  alarms: sync(plan), status(), events(), fix(what), registerBarcode(), test(kind), guide(item), speak(text);
 *                           Kitchen's "Cook with me": listen(lang), stopListen(), wave(on), speakAs(text, lang, queue),
 *                           voices(), cookTimer(json), cancelCookTimers(). What was heard (and a wave) comes back as a
 *                           "dinachari-voice" event on window.
 */
public class MainActivity extends Activity {
    static final String HOME = "https://manojhunasimarad.github.io/";
    static final String HOST = "manojhunasimarad.github.io";
    static final int LIGHT_BG = 0xFFEEF1F6, DARK_BG = 0xFF10131F, LIGHT_BAR = 0xFFFBFCFE, DARK_BAR = 0xFF171B2B;
    private static final int PICK_FILE = 4021, ASK_NOTIF = 7, ASK_CAMERA = 8, ASK_LOCATION = 9, ASK_BG_LOCATION = 10, ASK_MIC = 11, SCAN_CODE = 4022;

    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private Voice voice;
    private boolean scanAfterPermission;
    private String rideAfterPermission;
    private Listener listener;
    private Wave wave;
    private boolean waveOn;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        boolean night = isNight();
        web = new WebView(this);
        web.setBackgroundColor(night ? DARK_BG : LIGHT_BG);
        setContentView(web);
        setBars(night);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportMultipleWindows(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUserAgentString(s.getUserAgentString() + " DinachariApp/1");

        web.addJavascriptInterface(new Helpers(), "KitchenAndroid");
        web.addJavascriptInterface(new Alarms(), "DinachariNative");
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), PICK_FILE);
                } catch (Exception e) {
                    fileCallback = null;
                    Toast.makeText(MainActivity.this, "No app found to pick a file", Toast.LENGTH_SHORT).show();
                    return false;
                }
                return true;
            }
        });
        web.setWebViewClient(new Client());

        Notifier.channels(this);
        Scheduler.reschedule(this);
        askNotificationsOnce();
        if (state != null && web.restoreState(state) != null) { openAsked(getIntent()); return; }
        String hash = getIntent() == null ? null : getIntent().getStringExtra("hash");
        web.loadUrl(hash == null ? HOME : HOME + "#" + hash);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == SCAN_CODE) {
            if (resultCode == RESULT_OK && data != null && data.getStringExtra("code") != null)
                web.evaluateJavascript("window.dinachariScanned && window.dinachariScanned(" + JSONObject.quote(data.getStringExtra("code")) + ")", null);
            return;
        }
        if (requestCode == PICK_FILE) {
            if (fileCallback != null) fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
            fileCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        openAsked(intent);
    }

    private void openAsked(Intent i) {
        String hash = i == null ? null : i.getStringExtra("hash");
        if (hash == null) return;
        i.removeExtra("hash");
        web.evaluateJavascript("location.hash = " + JSONObject.quote(hash), null);
    }

    private void askNotificationsOnce() {
        if (Build.VERSION.SDK_INT < 33) return;
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return;
        if (Store.prefs(this).getBoolean("askedNotif", false)) return;
        Store.prefs(this).edit().putBoolean("askedNotif", true).apply();
        requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, ASK_NOTIF);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == ASK_CAMERA && scanAfterPermission) {
            scanAfterPermission = false;
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) openScanner();
            else Toast.makeText(this, "The camera is needed to read the code", Toast.LENGTH_LONG).show();
        }
        if (requestCode == ASK_MIC) {
            boolean ok = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
            try { voiceEvent(new JSONObject().put("type", "permission").put("granted", ok)); } catch (Exception ignored) { }
        }
        if (requestCode == ASK_LOCATION && rideAfterPermission != null) {
            String dir = rideAfterPermission;
            rideAfterPermission = null;
            if (RideService.allowed(this)) RideService.arm(this, dir);
        }
        tellPage();
    }

    private void openScanner() {
        startActivity(new Intent(this, ScanActivity.class).putExtra("mode", "register"));
    }

    /** What the phone heard (or a wave over it), for Kitchen's "Cook with me". */
    void voiceEvent(JSONObject ev) {
        runOnUiThread(() -> {
            if (web != null) web.evaluateJavascript("window.dispatchEvent(new CustomEvent('dinachari-voice',{detail:" + ev.toString() + "}))", null);
        });
    }

    private Listener listener() {
        if (listener == null) listener = new Listener(this, this::voiceEvent);
        return listener;
    }

    /** Something changed on the phone side (a permission, the saved code, alarms that rang): the page re-reads it. */
    private void tellPage() {
        if (web != null) web.evaluateJavascript("window.dinachariNativeChanged && window.dinachariNativeChanged()", null);
    }

    private boolean isNight() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    @SuppressWarnings("deprecation")
    void setBars(boolean dark) {
        Window w = getWindow();
        w.setStatusBarColor(dark ? DARK_BG : LIGHT_BG);
        w.setNavigationBarColor(dark ? DARK_BAR : LIGHT_BAR);
        View d = w.getDecorView();
        int flags = d.getSystemUiVisibility();
        if (dark) flags &= ~(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        else flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        d.setSystemUiVisibility(flags);
    }

    /** The site stays in the app, and so does the GitHub sign-in that sync uses; other links open outside. */
    boolean stayInApp(Uri u) {
        String scheme = u.getScheme() == null ? "" : u.getScheme(), host = u.getHost() == null ? "" : u.getHost();
        String path = u.getPath() == null ? "" : u.getPath();
        if (!scheme.equals("https")) return false;
        if (HOST.equals(host)) return true;
        if (host.equals("github.com") && (path.startsWith("/login") || path.startsWith("/session") || path.startsWith("/sessions"))) return true;
        return host.endsWith(".workers.dev");
    }

    void openExternal(String url) {
        try {
            Intent i;
            if (url.startsWith("intent:")) {
                i = Intent.parseUri(url, Intent.URI_INTENT_SCHEME);
                i.setComponent(null);
                i.setSelector(null);
            } else {
                i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            }
            i.addCategory(Intent.CATEGORY_BROWSABLE);
            startActivity(i);
        } catch (Exception e) {
            Toast.makeText(this, "No app on this phone can open that link", Toast.LENGTH_SHORT).show();
        }
    }

    class Client extends WebViewClient {
        private boolean showingOffline;

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (stayInApp(u)) return false;
            openExternal(u.toString());
            return true;
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame() && !showingOffline && HOST.equals(request.getUrl().getHost())) {
                showingOffline = true;
                view.loadDataWithBaseURL(HOME, "<meta name=viewport content='width=device-width'><body style='font:17px sans-serif;padding:28px;background:#10131F;color:#F2F4FA'>"
                    + "<h2>Dinachari</h2><p>Connect to the internet once to load Dinachari. After that it works offline.</p>"
                    + "<p style='color:#A8B0C8'>Your alarms are saved on the phone and still ring.</p>"
                    + "<p><a style='color:#F0B43A' href='" + HOME + "'>Try again</a></p></body>", "text/html", "utf-8", null);
            }
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (url != null && url.startsWith(HOME)) showingOffline = false;
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            recreate();
            return true;
        }
    }

    /* ================================================================ window.KitchenAndroid */
    class Helpers {
        @JavascriptInterface
        public boolean copyText(String text) {
            ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
            if (cm == null) return false;
            cm.setPrimaryClip(ClipData.newPlainText("Dinachari", text));
            return true;
        }

        @JavascriptInterface
        public void shareText(String text) {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
                try { startActivity(Intent.createChooser(i, "Share")); } catch (Exception ignored) { }
            });
        }

        @JavascriptInterface
        public void openExternal(String url) {
            runOnUiThread(() -> MainActivity.this.openExternal(url));
        }

        /** Saves a backup (.json), a calendar file (.ics) or any text file to Downloads. */
        @JavascriptInterface
        public String saveFile(String name, String text) {
            String safe = name.replaceAll("[^A-Za-z0-9._-]", "_");
            String mime = safe.endsWith(".ics") ? "text/calendar" : safe.endsWith(".json") ? "application/json" : "text/plain";
            byte[] data = text.getBytes(StandardCharsets.UTF_8);
            try {
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, safe);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (uri == null) return "";
                    try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                        if (out == null) return "";
                        out.write(data);
                    }
                    return "Downloads/" + safe;
                }
                File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) return "";
                File f = new File(dir, safe);
                try (FileOutputStream out = new FileOutputStream(f)) { out.write(data); }
                return f.getAbsolutePath();
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public void setDark(boolean dark) {
            runOnUiThread(() -> { setBars(dark); web.setBackgroundColor(dark ? DARK_BG : LIGHT_BG); });
        }

        @JavascriptInterface
        public void keepAwake(boolean on) {
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }
    }

    /* ================================================================ window.DinachariNative */
    class Alarms {
        @JavascriptInterface
        public int version() { return 1; }

        /** Saves the plan the page made and sets the next alarms. Returns status(). */
        @JavascriptInterface
        public String sync(String json) {
            try { new JSONObject(json); } catch (Exception e) { return status(); }
            Store.setPlan(MainActivity.this, json);
            Scheduler.reschedule(MainActivity.this);
            return status();
        }

        /** What the phone allows and what is set: shown on Dinachari's Settings. */
        @JavascriptInterface
        public String status() {
            JSONObject o = new JSONObject();
            try {
                NotificationManager nm = getSystemService(NotificationManager.class);
                PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
                String app = "";
                try { app = getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception ignored) { }
                o.put("app", app);
                o.put("notif", nm != null && nm.areNotificationsEnabled());
                o.put("exact", Scheduler.canExact(MainActivity.this));
                o.put("fullScreen", Build.VERSION.SDK_INT < 34 || (nm != null && nm.canUseFullScreenIntent()));
                o.put("battery", pm != null && pm.isIgnoringBatteryOptimizations(getPackageName()));
                o.put("camera", checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED);
                o.put("barcode", Store.barcodeLabel(MainActivity.this));
                o.put("barcodeFormat", Store.barcodeFormat(MainActivity.this));
                o.put("maker", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER);
                o.put("sdk", Build.VERSION.SDK_INT);
                String n = Store.prefs(MainActivity.this).getString("next", ""), g = Store.prefs(MainActivity.this).getString("nextGentle", "");
                if (!n.isEmpty()) o.put("next", new JSONObject(n));
                if (!g.isEmpty()) o.put("nextGentle", new JSONObject(g));
                o.put("planAt", Store.prefs(MainActivity.this).getLong("planAt", 0L));
                o.put("location", RideService.allowed(MainActivity.this));
                o.put("bgLocation", RideService.background(MainActivity.this));
                o.put("usage", Usage.allowed(MainActivity.this));
                o.put("v2", true);
            } catch (Exception ignored) { }
            return o.toString();
        }

        /** Alarms that rang and how they ended, since the last call: the page logs wake-up and bedtime from these. */
        @JavascriptInterface
        public String events() { return Store.takeEvents(MainActivity.this); }

        /** Opens the right settings screen: notif, exact, fullscreen, battery, app. */
        @JavascriptInterface
        public void fix(String what) {
            runOnUiThread(() -> {
                Uri pkg = Uri.parse("package:" + getPackageName());
                Intent i;
                switch (what == null ? "" : what) {
                    case "notif":
                        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                                && !Store.prefs(MainActivity.this).getBoolean("askedNotif2", false)) {
                            Store.prefs(MainActivity.this).edit().putBoolean("askedNotif2", true).apply();
                            requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, ASK_NOTIF);
                            return;
                        }
                        i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                        break;
                    case "exact":
                        i = Build.VERSION.SDK_INT >= 31 ? new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg) : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg);
                        break;
                    case "fullscreen":
                        i = Build.VERSION.SDK_INT >= 34 ? new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg) : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg);
                        break;
                    case "battery":
                        i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg);
                        break;
                    case "usage":
                        i = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
                        break;
                    case "location":
                        requestPermissions(new String[] { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }, ASK_LOCATION);
                        return;
                    case "background":
                        if (!RideService.allowed(MainActivity.this)) {
                            requestPermissions(new String[] { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }, ASK_LOCATION);
                            return;
                        }
                        if (Build.VERSION.SDK_INT >= 29) { requestPermissions(new String[] { Manifest.permission.ACCESS_BACKGROUND_LOCATION }, ASK_BG_LOCATION); return; }
                        i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg);
                        break;
                    default:
                        i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg);
                }
                try { startActivity(i); }
                catch (Exception e) {
                    try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)); } catch (Exception ignored) { }
                }
            });
        }

        /** Opens the camera to save the code for the wake-up task. */
        @JavascriptInterface
        public void registerBarcode() {
            runOnUiThread(() -> {
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) openScanner();
                else { scanAfterPermission = true; requestPermissions(new String[] { Manifest.permission.CAMERA }, ASK_CAMERA); }
            });
        }

        /** Opens the camera to read the laptop's link code; the page gets it in window.dinachariScanned(text). */
        @JavascriptInterface
        public void scanCode() {
            runOnUiThread(() -> startActivityForResult(new Intent(MainActivity.this, ScanActivity.class).putExtra("mode", "code"), SCAN_CODE));
        }

        @JavascriptInterface
        public void forgetBarcode() { Store.setBarcode(MainActivity.this, "", ""); }

        /** A test in 10 seconds: wake (with the task), bed, timer or note. Lock the phone to see the real thing. */
        @JavascriptInterface
        public String test(String kind) {
            String k = kind == null ? "note" : kind;
            Plan.Item it = new Plan.Item();
            it.id = "test:" + k;
            it.kind = k;
            it.at = System.currentTimeMillis() + 10000L;
            it.date = Plan.ymd(java.util.Calendar.getInstance());
            switch (k) {
                case "wake": it.title = "Wake up (test)"; break;
                case "bed": it.title = "Lights out (test)"; it.say = "This is how lights out works."; break;
                case "timer": it.title = "Dal (test)"; it.say = "Dal is done."; break;
                default: it.kind = "note"; it.title = "Dinachari (test)"; it.say = "This is how a spoken reminder sounds.";
            }
            Store.addExtra(MainActivity.this, it.toJson());
            Scheduler.reschedule(MainActivity.this);
            return RingService.clock(it.at);
        }

        /** Opens a reminder's steps on the phone's screen, read out one at a time (e.g. today's cleaning). */
        @JavascriptInterface
        public void guide(String itemJson) {
            runOnUiThread(() -> {
                Intent i = new Intent(MainActivity.this, RingActivity.class).putExtra("mode", "guide").putExtra("item", itemJson);
                startActivity(i);
            });
        }

        /* ---------------- the face-down study timer */
        @JavascriptInterface
        public void focusStart(String json) {
            try {
                JSONObject o = new JSONObject(json);
                FocusService.start(MainActivity.this, o.optString("id", "web:" + System.currentTimeMillis()), o.optString("track", ""),
                    o.optString("title", "Study"), o.optInt("mins", 45));
            } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public void focusStop() {
            try { startService(new Intent(MainActivity.this, FocusService.class).setAction(FocusService.STOP)); } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public String focusStatus() { return FocusService.status(); }

        /* ---------------- screen time */
        @JavascriptInterface
        public String usage(String from, String to) {
            long f, t;
            try { f = Long.parseLong(from); t = Long.parseLong(to); } catch (Exception e) { return "{}"; }
            return Usage.json(MainActivity.this, f, t);
        }

        /* ---------------- the ride log */
        @JavascriptInterface
        public void rideStart(String dir) {
            runOnUiThread(() -> {
                String d = "home".equals(dir) ? "home" : "office";
                if (RideService.allowed(MainActivity.this)) RideService.arm(MainActivity.this, d);
                else { rideAfterPermission = d; requestPermissions(new String[] { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }, ASK_LOCATION); }
            });
        }

        @JavascriptInterface
        public void rideStop() {
            try { startService(new Intent(MainActivity.this, RideService.class).setAction(RideService.STOP)); } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public String rideStatus() { return RideService.status(); }

        @JavascriptInterface
        public String trips(String since) {
            long s;
            try { s = Long.parseLong(since); } catch (Exception e) { s = 0; }
            return RideService.trips(MainActivity.this, s);
        }

        @JavascriptInterface
        public boolean deleteTrip(String id) { return RideService.deleteTrip(MainActivity.this, id); }

        @JavascriptInterface
        public String places() {
            JSONObject o = new JSONObject();
            try {
                for (String n : new String[] { "home", "office" }) {
                    double[] p = RideService.place(MainActivity.this, n);
                    if (p != null) o.put(n, new JSONObject().put("lat", p[0]).put("lon", p[1]));
                }
            } catch (Exception ignored) { }
            return o.toString();
        }

        /** "I'm at home / at the office now": saves this spot, so rides end there. */
        @JavascriptInterface
        @SuppressWarnings("MissingPermission")
        public boolean setPlace(String name) {
            if (!RideService.allowed(MainActivity.this) || !("home".equals(name) || "office".equals(name))) return false;
            try {
                LocationManager lm = (LocationManager) getSystemService(LOCATION_SERVICE);
                Location best = null;
                for (String p : new String[] { LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER }) {
                    Location l = lm.getLastKnownLocation(p);
                    if (l != null && (best == null || l.getTime() > best.getTime())) best = l;
                }
                if (best == null) return false;
                Store.prefs(MainActivity.this).edit().remove("place:" + name).apply();
                RideService.learnPlace(MainActivity.this, name, best.getLatitude(), best.getLongitude());
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void speak(String text) {
            runOnUiThread(() -> {
                if (voice == null) voice = new Voice(MainActivity.this);
                voice.say(text, AudioAttributes.USAGE_ASSISTANT, null);
            });
        }

        @JavascriptInterface
        public void stopSpeaking() {
            runOnUiThread(() -> { if (voice != null) voice.stop(); });
        }

        /* ---------- Kitchen's "Cook with me" ---------- */

        /** Listen for one command: "en-IN", "kn-IN" or "mix". Returns ok, permission (asked; tap again) or none. */
        @JavascriptInterface
        public String listen(String lang) {
            if (!Listener.available(MainActivity.this)) return "none";
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                runOnUiThread(() -> requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, ASK_MIC));
                return "permission";
            }
            runOnUiThread(() -> {
                if (voice != null) voice.stop();
                listener().start(lang);
            });
            return "ok";
        }

        @JavascriptInterface
        public void stopListen() {
            runOnUiThread(() -> { if (listener != null) listener.stop(); });
        }

        /** A wave over the phone asks it to listen (while the app is open). Returns false without a proximity sensor. */
        @JavascriptInterface
        public boolean wave(boolean on) {
            runOnUiThread(() -> {
                if (wave == null) wave = new Wave(MainActivity.this, () -> {
                    try { voiceEvent(new JSONObject().put("type", "wave")); } catch (Exception ignored) { }
                });
                waveOn = on;
                wave.set(on);
            });
            return new Wave(MainActivity.this, () -> { }).available();
        }

        @JavascriptInterface
        public void speakAs(String text, String lang, boolean queue) {
            runOnUiThread(() -> {
                if (voice == null) voice = new Voice(MainActivity.this);
                voice.sayAs(text, lang, queue);
            });
        }

        /** Which voices the phone has: {"en": true, "kn": true|false}. Waits up to 2 s for the voice to start. */
        @JavascriptInterface
        public String voices() {
            runOnUiThread(() -> { if (voice == null) voice = new Voice(MainActivity.this); });
            for (int k = 0; k < 20; k++) {
                Voice v = voice;
                if (v != null && v.ready()) break;
                try { Thread.sleep(100); } catch (InterruptedException e) { break; }
            }
            Voice v = voice;
            try {
                return new JSONObject().put("en", true).put("kn", v != null && v.has("kn-IN")).toString();
            } catch (Exception e) {
                return "{\"en\":true,\"kn\":false}";
            }
        }

        /** A pot's timer, to ring with the app in the background: {"id":"cook:…","at":ms,"title":…,"say":…}. */
        @JavascriptInterface
        public void cookTimer(String json) {
            try {
                JSONObject o = new JSONObject(json);
                if (!o.optString("id").startsWith("cook:") || o.optLong("at") <= System.currentTimeMillis()) return;
                o.put("kind", "timer");
                Store.addExtra(MainActivity.this, o);
                Scheduler.reschedule(MainActivity.this);
            } catch (Exception ignored) { }
        }

        /** Back in the app: the page keeps the timers itself again. */
        @JavascriptInterface
        public void cancelCookTimers() {
            Store.removeExtra(MainActivity.this, "cook:");
            Scheduler.reschedule(MainActivity.this);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("(window.dinachariBack && window.dinachariBack()) ? 1 : 0", result -> {
            if ("1".equals(result)) return;
            if (web.canGoBack()) web.goBack();
            else moveTaskToBack(true);
        });
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() {
        if (wave != null) wave.set(false);
        if (listener != null) listener.stop();
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        if (wave != null && waveOn) wave.set(true);
        tellPage();
    }

    @Override
    protected void onDestroy() {
        if (voice != null) voice.shutdown();
        if (wave != null) wave.set(false);
        if (listener != null) listener.destroy();
        if (web != null) {
            web.removeJavascriptInterface("KitchenAndroid");
            web.removeJavascriptInterface("DinachariNative");
            web.destroy();
        }
        super.onDestroy();
    }
}
