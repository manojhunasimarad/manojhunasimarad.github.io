package io.github.manojhunasimarad.dinachari;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;

/**
 * One spoken command at a time for Kitchen's "Cook with me": the phone's speech recogniser, in Indian English,
 * Kannada, or both (on Android 14+ the recogniser can switch between them mid-session). Up to five guesses go back to
 * the page, which matches them against its commands. Used on the main thread only.
 */
final class Listener implements RecognitionListener {
    interface Out { void send(JSONObject event); }

    private final Context context;
    private final Out out;
    private SpeechRecognizer sr;

    Listener(Context context, Out out) {
        this.context = context;
        this.out = out;
    }

    static boolean available(Context c) {
        return SpeechRecognizer.isRecognitionAvailable(c);
    }

    void start(String lang) {
        if (sr == null) {
            sr = SpeechRecognizer.createSpeechRecognizer(context);
            sr.setRecognitionListener(this);
        } else {
            sr.cancel();
        }
        String l = "kn-IN".equals(lang) ? "kn-IN" : "en-IN";
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, l)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, l)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
            .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.getPackageName());
        if ("mix".equals(lang) && Build.VERSION.SDK_INT >= 34) {
            ArrayList<String> both = new ArrayList<>(Arrays.asList("en-IN", "kn-IN"));
            i.putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_DETECTION, true)
                .putStringArrayListExtra(RecognizerIntent.EXTRA_LANGUAGE_DETECTION_ALLOWED_LANGUAGES, both)
                .putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_SWITCH, RecognizerIntent.LANGUAGE_SWITCH_BALANCED)
                .putStringArrayListExtra(RecognizerIntent.EXTRA_LANGUAGE_SWITCH_ALLOWED_LANGUAGES, both);
        }
        try {
            sr.startListening(i);
        } catch (Exception e) {
            send("error", -1);
        }
    }

    void stop() {
        if (sr != null) {
            try { sr.cancel(); } catch (Exception ignored) { }
        }
    }

    void destroy() {
        if (sr != null) {
            try { sr.destroy(); } catch (Exception ignored) { }
            sr = null;
        }
    }

    private void send(String type, int code) {
        try {
            JSONObject o = new JSONObject().put("type", type);
            if (code != 0) o.put("code", code);
            out.send(o);
        } catch (Exception ignored) { }
    }

    @Override public void onReadyForSpeech(Bundle params) { send("ready", 0); }
    @Override public void onBeginningOfSpeech() { }
    @Override public void onRmsChanged(float rmsdB) { }
    @Override public void onBufferReceived(byte[] buffer) { }
    @Override public void onEndOfSpeech() { }
    @Override public void onError(int error) { send("error", error); }
    @Override public void onPartialResults(Bundle partialResults) { }
    @Override public void onEvent(int eventType, Bundle params) { }

    @Override
    public void onResults(Bundle results) {
        ArrayList<String> list = results == null ? null : results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (list == null || list.isEmpty()) { send("error", SpeechRecognizer.ERROR_NO_MATCH); return; }
        try {
            JSONArray alts = new JSONArray();
            for (int k = 1; k < list.size(); k++) alts.put(list.get(k));
            out.send(new JSONObject().put("type", "result").put("text", list.get(0)).put("alts", alts));
        } catch (Exception ignored) { }
    }
}
