package io.github.manojhunasimarad.dinachari;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.SystemClock;

/**
 * A hand waved over the phone (the proximity sensor by the earpiece goes near, then far within a second and a half),
 * so you can ask "Cook with me" to listen without touching the screen with messy hands. Holding something over it
 * longer, or the phone lying face down, doesn't count.
 */
final class Wave implements SensorEventListener {
    private final SensorManager sm;
    private final Sensor prox;
    private final Runnable onWave;
    private boolean near, listening;
    private long nearAt, last;

    Wave(Context c, Runnable onWave) {
        sm = (SensorManager) c.getSystemService(Context.SENSOR_SERVICE);
        prox = sm == null ? null : sm.getDefaultSensor(Sensor.TYPE_PROXIMITY);
        this.onWave = onWave;
    }

    boolean available() { return prox != null; }

    void set(boolean on) {
        if (prox == null || on == listening) return;
        listening = on;
        near = false;
        if (on) sm.registerListener(this, prox, SensorManager.SENSOR_DELAY_UI);
        else sm.unregisterListener(this);
    }

    @Override
    public void onSensorChanged(SensorEvent e) {
        boolean n = e.values.length > 0 && e.values[0] < prox.getMaximumRange();
        long t = SystemClock.elapsedRealtime();
        if (n && !near) { near = true; nearAt = t; }
        else if (!n && near) {
            near = false;
            long held = t - nearAt;
            if (held >= 60 && held <= 1500 && t - last > 2000) { last = t; onWave.run(); }
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) { }
}
