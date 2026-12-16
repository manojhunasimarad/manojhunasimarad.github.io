package io.github.manojhunasimarad.dinachari;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Random;

/**
 * The alarm screen, over the lock screen. Modes:
 *   ring   whatever RingService is doing now (wake-up and its task, the check, lights out, a timer, the briefing)
 *   guide  a reminder's steps (today's cleaning, from a notification or from Dinachari), read out one at a time
 */
public class RingActivity extends Activity {
    static volatile RingActivity live;
    private static final int SCAN = 31;
    private static final int BG = 0xFF10131F, CARD = 0xFF1B2033, TEXT = 0xFFF2F4FA, MUTED = 0xFFA8B0C8, ACCENT = 0xFFF0B43A, GOOD = 0xFF5CC48A;

    private final Handler h = new Handler(Looper.getMainLooper());
    private final Random rnd = new Random();
    private LinearLayout root;
    private TextView clockView;
    private String mode = "ring";
    private Plan.Item guideItem;
    private int guideStep = -1;
    private Voice voice;

    // the sums
    private boolean doingMath;
    private int mathNeed = 3, mathDone, answer;
    private String problem = "";
    private long taskStarted;
    private String shownBriefing = "";
    private String lastKey = "";

    static void refresh() {
        RingActivity a = live;
        if (a != null) a.runOnUiThread(a::render);
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        live = this;
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        ScrollView sv = new ScrollView(this);
        sv.setBackgroundColor(BG);
        sv.setFillViewport(true);
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(24), dp(40), dp(24), dp(32));
        sv.addView(root, new ScrollView.LayoutParams(ScrollView.LayoutParams.MATCH_PARENT, ScrollView.LayoutParams.WRAP_CONTENT));
        setContentView(sv);
        take(getIntent());
        render();
        h.post(clockTick);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        take(intent);
        render();
    }

    private void take(Intent i) {
        mode = i != null && "guide".equals(i.getStringExtra("mode")) ? "guide" : "ring";
        if ("guide".equals(mode)) {
            try { guideItem = Plan.Item.fromJson(new JSONObject(i.getStringExtra("item"))); } catch (Exception e) { guideItem = null; }
            guideStep = -1;
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        live = this;
        render();
    }

    @Override
    protected void onDestroy() {
        if (live == this) live = null;
        h.removeCallbacksAndMessages(null);
        if (voice != null) voice.shutdown();
        super.onDestroy();
    }

    private final Runnable clockTick = new Runnable() {
        @Override
        public void run() {
            if (clockView != null) clockView.setText(RingService.clock(System.currentTimeMillis()));
            h.postDelayed(this, 1000);
        }
    };

    /* ---------------------------------------------------------------- input: keep the alarm honest */
    @Override
    public boolean dispatchTouchEvent(MotionEvent ev) {
        RingService s = RingService.current;
        if (s != null) s.touch();
        return super.dispatchTouchEvent(ev);
    }

    private boolean strict() {
        RingService s = RingService.current;
        if (!"ring".equals(mode) || s == null || s.item == null) return false;
        String k = s.item.kind;
        return ("wake".equals(k) || "check".equals(k) || "bed".equals(k)) && ("ring".equals(s.phase) || "task".equals(s.phase));
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        RingService s = RingService.current;
        if (s != null) s.touch();
        if (strict() && (keyCode == KeyEvent.KEYCODE_VOLUME_UP || keyCode == KeyEvent.KEYCODE_VOLUME_DOWN || keyCode == KeyEvent.KEYCODE_VOLUME_MUTE)) return true;
        return super.onKeyDown(keyCode, event);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (strict()) return;
        super.onBackPressed();
    }

    /* ---------------------------------------------------------------- drawing */
    void render() {
        if (root == null) return;
        if ("guide".equals(mode)) { renderGuide(); return; }
        RingService s = RingService.current;
        Plan.Item it = s == null ? null : s.item;
        if (it == null) {
            if (!shownBriefing.isEmpty()) { renderBriefing(shownBriefing); return; }
            finish();
            return;
        }
        String key = it.id + "|" + s.phase + "|" + s.escalated + "|" + s.charging;
        boolean changed = !key.equals(lastKey);
        lastKey = key;
        if (!changed && doingMath) return;    // don't wipe what is being typed
        if (changed && !"task".equals(s.phase)) doingMath = false;
        brightness("bed".equals(it.kind) ? 0.3f : ("wake".equals(it.kind) || "check".equals(it.kind)) ? 1f : -1f);

        if ("briefing".equals(s.phase)) { shownBriefing = s.briefing; renderBriefing(s.briefing); return; }
        start();
        switch (it.kind) {
            case "wake": renderWake(s, it); break;
            case "check": renderCheck(s); break;
            case "bed": renderBed(s, it); break;
            case "timer":
                title(it.title.isEmpty() ? "Timer" : it.title);
                text(it.say, MUTED, 18);
                gap(24);
                button("Stop", true, v -> s.stopCurrent());
                break;
            default:
                title(it.title.isEmpty() ? "Dinachari" : it.title);
                text(it.say, MUTED, 18);
                stepsList(it.steps, -1);
                gap(24);
                button("OK", true, v -> { s.stopCurrent(); finish(); });
        }
    }

    private void renderWake(RingService s, Plan.Item it) {
        if ("task".equals(s.phase) && doingMath) { renderMath(s); return; }
        if ("task".equals(s.phase)) {
            title("Find the code");
            text("Scan the code you saved (" + Store.barcodeLabel(this) + "). The alarm stays quiet while you look, and comes back if you stop.", MUTED, 17);
            gap(20);
            button("Open the scanner", true, v -> scan(s));
            if (System.currentTimeMillis() - taskStarted > 45000) {
                gap(10);
                button("Can't scan it: do 5 sums instead", false, v -> beginMath(s, 5));
            }
            return;
        }
        title("Good morning" + (Store.name(this).isEmpty() ? "" : ", " + Store.name(this)));
        boolean code = s.useBarcode();
        text(code ? "Get up and scan the code you saved (" + Store.barcodeLabel(this) + ") to stop the alarm. Lights on, bathroom, done."
                  : "Sit up and solve 3 quick sums to stop the alarm.", MUTED, 18);
        gap(28);
        button(code ? "Start: scan the code" : "Start: 3 sums", true, v -> { if (code) scan(s); else beginMath(s, 3); });
        int left = s.snoozesLeft();
        if (left > 0) {
            gap(12);
            button("Snooze 5 minutes (" + left + " left)", false, v -> s.snooze());
        }
    }

    private void renderCheck(RingService s) {
        if ("done".equals(s.phase)) { title("Good. Have a good day."); h.postDelayed(this::finish, 3000); return; }
        if (s.escalated) {
            if (doingMath) { renderMath(s); return; }
            title("You went back to sleep");
            text("Three sums to stop it.", MUTED, 18);
            gap(24);
            button("Start: 3 sums", true, v -> beginMath(s, 3));
            return;
        }
        title("Still up?");
        text("Tap within a minute, or the alarm comes back.", MUTED, 18);
        gap(28);
        Button b = button("I'm up", true, v -> s.imUp());
        b.setTextSize(28);
        b.setMinHeight(dp(96));
    }

    private void renderBed(RingService s, Plan.Item it) {
        if ("done".equals(s.phase)) { title("Good night"); h.postDelayed(this::finish, 4000); return; }
        title("Lights out");
        if (!it.say.isEmpty()) text(it.say, MUTED, 17);
        gap(8);
        boolean charge = s.chargeToStop();
        if (charge && !s.charging) text("Put the phone on charge, away from the bed. It stops when the charger goes in.", TEXT, 19);
        if (!charge || s.charging) {
            gap(16);
            button("Going to sleep", true, v -> s.goingToSleep());
        }
        int left = s.postponesLeft();
        if (left > 0) {
            gap(12);
            button("15 more minutes (" + left + " left)", false, v -> s.notYet());
        }
    }

    private void renderBriefing(String text) {
        start();
        brightness(-1f);
        title("You're up");
        text(text, TEXT, 18);
        gap(24);
        button("Read it again", false, v -> speak(text));
        gap(10);
        button("Open Dinachari", true, v -> {
            RingService s = RingService.current;
            if (s != null) s.stopCurrent();
            startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            finish();
        });
        gap(10);
        button("Close", false, v -> {
            RingService s = RingService.current;
            if (s != null) s.stopCurrent();
            finish();
        });
    }

    private void renderGuide() {
        start();
        brightness(-1f);
        if (guideItem == null) { finish(); return; }
        title(guideItem.title.isEmpty() ? "Dinachari" : guideItem.title);
        text(guideItem.say, MUTED, 17);
        JSONArray st = guideItem.steps;
        int n = st == null ? 0 : st.length();
        stepsList(st, guideStep);
        gap(20);
        if (n > 0) {
            String label = guideStep < 0 ? "Read step 1 aloud" : guideStep + 1 < n ? "Next: step " + (guideStep + 2) : "Read step " + n + " again";
            button(label, true, v -> {
                if (guideStep + 1 < n) guideStep++;
                speak("Step " + (guideStep + 1) + ". " + st.optString(guideStep));
                render();
            });
            gap(10);
            button("Read all the steps", false, v -> {
                StringBuilder b = new StringBuilder();
                for (int i = 0; i < n; i++) b.append("Step ").append(i + 1).append(". ").append(st.optString(i)).append(" ");
                speak(b.toString());
            });
            gap(10);
        } else if (!guideItem.say.isEmpty()) {
            button("Read it aloud", false, v -> speak(guideItem.say));
            gap(10);
        }
        button("Done", false, v -> { if (voice != null) voice.stop(); finish(); });
    }

    /* ---------------------------------------------------------------- the tasks */
    private void scan(RingService s) {
        s.beginTask(true);
        taskStarted = taskStarted == 0 ? System.currentTimeMillis() : taskStarted;
        Intent i = new Intent(this, ScanActivity.class).putExtra("mode", "verify");
        startActivityForResult(i, SCAN);
        h.postDelayed(this::render, 46000);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != SCAN) return;
        RingService s = RingService.current;
        if (s == null) { render(); return; }
        if (resultCode == RESULT_OK) { s.solved("barcode"); return; }
        if (data != null && data.getBooleanExtra("fallback", false)) { beginMath(s, 5); return; }
        render();
    }

    private void beginMath(RingService s, int need) {
        mathNeed = need;
        mathDone = 0;
        doingMath = true;
        newProblem();
        lastKey = "";
        s.beginTask(false);   // redraws: the phase is now "task", so the sums show
        if (lastKey.isEmpty()) render();
    }

    private void newProblem() {
        int type = rnd.nextInt(3);
        int a, b;
        if (type == 0) { a = 12 + rnd.nextInt(38); b = 3 + rnd.nextInt(7); problem = a + " × " + b; answer = a * b; }
        else if (type == 1) { a = 100 + rnd.nextInt(400); b = 100 + rnd.nextInt(400); problem = a + " + " + b; answer = a + b; }
        else { a = 50 + rnd.nextInt(50); b = 11 + rnd.nextInt(39); problem = a + " − " + b; answer = a - b; }
    }

    private void renderMath(RingService s) {
        start();
        text("Sum " + (mathDone + 1) + " of " + mathNeed, MUTED, 16);
        gap(8);
        TextView p = text(problem + " = ?", TEXT, 44);
        p.setTypeface(Typeface.DEFAULT_BOLD);
        gap(16);
        EditText in = new EditText(this);
        in.setInputType(InputType.TYPE_CLASS_NUMBER);
        in.setTextSize(32);
        in.setTextColor(TEXT);
        in.setHintTextColor(MUTED);
        in.setHint("Answer");
        in.setGravity(Gravity.CENTER);
        in.setImeOptions(EditorInfo.IME_ACTION_DONE);
        in.setSingleLine(true);
        root.addView(in, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        TextView note = text("", ACCENT, 16);
        gap(12);
        Runnable check = () -> {
            int got;
            try { got = Integer.parseInt(in.getText().toString().trim()); } catch (NumberFormatException e) { got = Integer.MIN_VALUE; }
            s.touch();
            if (got == answer) {
                mathDone++;
                if (mathDone >= mathNeed) { doingMath = false; s.solved("math"); return; }
                newProblem();
                renderMath(s);
            } else {
                newProblem();
                renderMath(s);
                Toastish("Not quite. Try this one.");
            }
        };
        button("Check", true, v -> check.run());
        in.setOnEditorActionListener((v, actionId, ev) -> { check.run(); return true; });
        in.requestFocus();
        h.postDelayed(() -> {
            InputMethodManager imm = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
            if (imm != null) imm.showSoftInput(in, InputMethodManager.SHOW_IMPLICIT);
        }, 200);
        note.setVisibility(View.GONE);
    }

    private void Toastish(String msg) {
        TextView t = text(msg, ACCENT, 16);
        t.setGravity(Gravity.CENTER);
    }

    /* ---------------------------------------------------------------- small helpers */
    private void speak(String text) {
        if (voice == null) voice = new Voice(this);
        voice.say(text, AudioAttributes.USAGE_ASSISTANT, null);
    }

    private void brightness(float b) {
        WindowManager.LayoutParams lp = getWindow().getAttributes();
        if (lp.screenBrightness != b) {
            lp.screenBrightness = b;
            getWindow().setAttributes(lp);
        }
    }

    private void start() {
        root.removeAllViews();
        clockView = text(RingService.clock(System.currentTimeMillis()), TEXT, 56);
        clockView.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
        gap(12);
    }

    private void stepsList(JSONArray st, int current) {
        if (st == null || st.length() == 0) return;
        gap(16);
        for (int i = 0; i < st.length(); i++) {
            TextView t = text((i + 1) + ".  " + st.optString(i), i == current ? ACCENT : TEXT, 17);
            t.setPadding(dp(14), dp(10), dp(14), dp(10));
            GradientDrawable bg = new GradientDrawable();
            bg.setColor(i == current ? 0xFF2A2F45 : CARD);
            bg.setCornerRadius(dp(12));
            t.setBackground(bg);
            ((LinearLayout.LayoutParams) t.getLayoutParams()).bottomMargin = dp(8);
        }
    }

    private TextView title(String s) {
        TextView t = text(s, TEXT, 30);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        gap(8);
        return t;
    }

    private TextView text(String s, int color, int sp) {
        TextView t = new TextView(this);
        t.setText(s == null ? "" : s);
        t.setTextColor(color);
        t.setTextSize(sp);
        t.setLineSpacing(0, 1.15f);
        root.addView(t, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        return t;
    }

    private Button button(String label, boolean primary, View.OnClickListener l) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextSize(19);
        b.setTextColor(primary ? 0xFF1A1300 : TEXT);
        b.setMinHeight(dp(60));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(primary ? ACCENT : CARD);
        bg.setCornerRadius(dp(16));
        b.setBackground(bg);
        b.setOnClickListener(l);
        root.addView(b, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        return b;
    }

    private void gap(int dps) {
        View v = new View(this);
        root.addView(v, new LinearLayout.LayoutParams(1, dp(dps)));
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    @SuppressWarnings("unused")
    private static int unused() { return Color.TRANSPARENT + GOOD; }
}
