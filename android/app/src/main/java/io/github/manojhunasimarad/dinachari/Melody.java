package io.github.manojhunasimarad.dinachari;

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;

/**
 * The alarm sound, made on the phone (no audio files): a soft, bell-like pentatonic tune.
 * Melodic alarms are linked with less morning grogginess than harsh "beep beep" tones (McFarlane et al.,
 * PLOS ONE 2020), so the wake-up starts quiet and melodic and only gets louder if you stay in bed.
 */
final class Melody {
    private static final int RATE = 22050;
    private AudioTrack track;

    /** style: "wake" (bright, loops), "bed" (an octave lower and slower, loops), "chime" (three notes, once). */
    Melody(String style, int usage) {
        short[] pcm = "chime".equals(style) ? chime() : phrase("bed".equals(style));
        try {
            AudioAttributes aa = new AudioAttributes.Builder().setUsage(usage)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
            AudioFormat af = new AudioFormat.Builder().setSampleRate(RATE)
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build();
            track = new AudioTrack(aa, af, pcm.length * 2, AudioTrack.MODE_STATIC, AudioManager.AUDIO_SESSION_ID_GENERATE);
            track.write(pcm, 0, pcm.length);
            if (!"chime".equals(style)) track.setLoopPoints(0, pcm.length, -1);
            track.setVolume(0f);
        } catch (Exception e) {
            track = null;
        }
    }

    void play() {
        if (track == null) return;
        try { track.play(); } catch (Exception ignored) { }
    }

    void setVolume(float v) {
        if (track == null) return;
        try { track.setVolume(Math.max(0f, Math.min(1f, v))); } catch (Exception ignored) { }
    }

    void release() {
        if (track == null) return;
        try { track.stop(); } catch (Exception ignored) { }
        try { track.release(); } catch (Exception ignored) { }
        track = null;
    }

    private static final double C5 = 523.25, D5 = 587.33, E5 = 659.26, G5 = 783.99, A5 = 880.0, C6 = 1046.5;

    private static short[] phrase(boolean low) {
        double[] notes = { E5, G5, A5, G5, E5, D5, C5, 0, E5, G5, C6, A5, G5, 0, 0, 0 };
        double step = low ? 0.42 : 0.26, scale = low ? 0.5 : 1.0;
        return render(notes, step, scale, step * notes.length + 0.2);
    }

    private static short[] chime() {
        return render(new double[] { E5, G5, C6 }, 0.18, 1.0, 1.4);
    }

    private static short[] render(double[] notes, double step, double scale, double seconds) {
        int n = (int) (seconds * RATE);
        double[] buf = new double[n];
        for (int i = 0; i < notes.length; i++) {
            if (notes[i] <= 0) continue;
            double f = notes[i] * scale;
            int start = (int) (i * step * RATE), len = Math.min(n - start, (int) (1.4 * RATE));
            for (int s = 0; s < len; s++) {
                double t = (double) s / RATE;
                double env = (1 - Math.exp(-t / 0.004)) * Math.exp(-t / 0.38);
                double v = Math.sin(2 * Math.PI * f * t)
                    + 0.35 * Math.sin(4 * Math.PI * f * t) * Math.exp(-t / 0.15)
                    + 0.12 * Math.sin(6 * Math.PI * f * t) * Math.exp(-t / 0.07);
                buf[start + s] += env * v;
            }
        }
        double peak = 1e-9;
        for (double v : buf) peak = Math.max(peak, Math.abs(v));
        short[] out = new short[n];
        for (int i = 0; i < n; i++) {
            double fade = i > n - 400 ? (n - i) / 400.0 : 1.0;   // no click where the loop restarts
            out[i] = (short) Math.round(buf[i] / peak * 0.8 * 32767 * fade);
        }
        return out;
    }
}
