package io.github.manojhunasimarad.dinachari;

import android.content.Context;
import android.media.AudioAttributes;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;

import java.util.Locale;

/** The phone's text-to-speech voice (Indian English when the phone has it). */
final class Voice implements TextToSpeech.OnInitListener {
    private final TextToSpeech tts;
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile boolean ready, failed, speaking;
    private String pending;
    private int pendingUsage;
    private final java.util.ArrayList<String[]> waiting = new java.util.ArrayList<>();   // sayAs before the engine is ready
    private Runnable done;

    Voice(Context c) {
        tts = new TextToSpeech(c.getApplicationContext(), this);
    }

    @Override
    public void onInit(int status) {
        if (status != TextToSpeech.SUCCESS) {
            failed = true;
            finish();
            return;
        }
        int r = tts.setLanguage(new Locale("en", "IN"));
        if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) tts.setLanguage(Locale.UK);
        tts.setSpeechRate(0.95f);
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { speaking = true; }
            @Override public void onDone(String id) { speaking = false; finish(); }
            @Override public void onError(String id) { speaking = false; finish(); }
        });
        ready = true;
        for (String[] w : waiting) speakLang(w[0], w[1], true);
        waiting.clear();
        if (pending != null) {
            String p = pending;
            pending = null;
            speakNow(p, pendingUsage);
        }
    }

    boolean speaking() { return speaking; }

    boolean ready() { return ready || failed; }

    /** Whether the phone can speak a language ("kn-IN"): needs the engine ready. */
    boolean has(String lang) {
        if (!ready) return false;
        try { return tts.isLanguageAvailable(Locale.forLanguageTag(lang)) >= TextToSpeech.LANG_AVAILABLE; } catch (Exception e) { return false; }
    }

    /** Says the text in a language ("kn-IN", "en-IN"; Indian English when the phone can't speak it). queue: after
        what is being said now, instead of interrupting it. For Kitchen's "Cook with me", which mixes English steps
        with Kannada replies. */
    void sayAs(String text, String lang, boolean queue) {
        if (text == null || text.trim().isEmpty() || failed) return;
        if (!ready) { if (!queue) waiting.clear(); waiting.add(new String[] { text, lang }); return; }
        speakLang(text, lang, queue);
    }

    private void speakLang(String text, String lang, boolean queue) {
        try {
            Locale loc = Locale.forLanguageTag(lang == null || lang.isEmpty() ? "en-IN" : lang);
            if (tts.isLanguageAvailable(loc) < TextToSpeech.LANG_AVAILABLE) loc = new Locale("en", "IN");
            if (tts.isLanguageAvailable(loc) < TextToSpeech.LANG_AVAILABLE) loc = Locale.UK;
            tts.setLanguage(loc);
            tts.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            speaking = true;
            tts.speak(text, queue ? TextToSpeech.QUEUE_ADD : TextToSpeech.QUEUE_FLUSH, new Bundle(), "c" + System.nanoTime());
        } catch (Exception e) {
            speaking = false;
        }
    }

    boolean works() { return !failed; }

    /** Says the text; then runs whenDone on the main thread (also if the phone has no voice). */
    void say(String text, int usage, Runnable whenDone) {
        done = whenDone;
        if (text == null || text.trim().isEmpty() || failed) { finish(); return; }
        if (!ready) { pending = text; pendingUsage = usage; return; }
        speakNow(text, usage);
    }

    private void speakNow(String text, int usage) {
        try {
            int lr = tts.setLanguage(new Locale("en", "IN"));
            if (lr == TextToSpeech.LANG_MISSING_DATA || lr == TextToSpeech.LANG_NOT_SUPPORTED) tts.setLanguage(Locale.UK);
            tts.setAudioAttributes(new AudioAttributes.Builder().setUsage(usage)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            speaking = true;
            int r = tts.speak(text, TextToSpeech.QUEUE_FLUSH, new Bundle(), "d" + System.nanoTime());
            if (r != TextToSpeech.SUCCESS) { speaking = false; finish(); }
        } catch (Exception e) {
            speaking = false;
            finish();
        }
    }

    private void finish() {
        final Runnable r = done;
        done = null;
        if (r != null) main.post(r);
    }

    void stop() {
        done = null;
        pending = null;
        speaking = false;
        try { tts.stop(); } catch (Exception ignored) { }
    }

    void shutdown() {
        stop();
        try { tts.shutdown(); } catch (Exception ignored) { }
    }
}
