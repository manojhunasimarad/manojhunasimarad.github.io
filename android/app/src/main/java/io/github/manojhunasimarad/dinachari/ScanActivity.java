package io.github.manojhunasimarad.dinachari;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.ImageFormat;
import android.graphics.SurfaceTexture;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.Image;
import android.media.ImageReader;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.util.Size;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.Surface;
import android.view.TextureView;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.MultiFormatReader;
import com.google.zxing.PlanarYUVLuminanceSource;
import com.google.zxing.Result;
import com.google.zxing.common.HybridBinarizer;

import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

/**
 * The camera, reading barcodes and QR codes.
 *   register  save the code for the wake-up task (any product barcode will do, e.g. the toothpaste in the bathroom)
 *   verify    during the wake-up: the saved code stops the alarm; after 45 seconds "Can't scan it" offers sums
 */
public class ScanActivity extends Activity {
    private static final int PERM = 51;
    private static final int TEXT = 0xFFF2F4FA, MUTED = 0xFFA8B0C8, ACCENT = 0xFFF0B43A, CARD = 0xFF1B2033;

    private boolean register, anyCode;
    private TextureView preview;
    private TextView status;
    private Button fallback;
    private HandlerThread thread;
    private Handler bg;
    private final Handler main = new Handler(Looper.getMainLooper());
    private CameraDevice camera;
    private CameraCaptureSession session;
    private CaptureRequest.Builder request;
    private ImageReader reader;
    private final MultiFormatReader zxing = new MultiFormatReader();
    private volatile boolean busy, done;
    private boolean torch;
    private int frame;
    private Size size = new Size(1280, 720);
    private final long opened = System.currentTimeMillis();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        register = "register".equals(getIntent().getStringExtra("mode"));
        anyCode = "code".equals(getIntent().getStringExtra("mode"));      // linking: read the laptop's QR code
        if (Build.VERSION.SDK_INT >= 27) setShowWhenLocked(true);
        else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        Map<DecodeHintType, Object> hints = new EnumMap<>(DecodeHintType.class);
        hints.put(DecodeHintType.POSSIBLE_FORMATS, Arrays.asList(BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A,
            BarcodeFormat.UPC_E, BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.ITF, BarcodeFormat.QR_CODE, BarcodeFormat.DATA_MATRIX));
        hints.put(DecodeHintType.TRY_HARDER, Boolean.TRUE);
        zxing.setHints(hints);

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setBackgroundColor(0xFF10131F);
        col.setPadding(dp(16), dp(28), dp(16), dp(16));

        TextView title = new TextView(this);
        title.setText(anyCode ? "Link with your laptop" : register ? "Save a code for the wake-up" : "Scan your code");
        title.setTextColor(TEXT);
        title.setTextSize(24);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        col.addView(title);

        status = new TextView(this);
        status.setTextColor(MUTED);
        status.setTextSize(16);
        status.setPadding(0, dp(6), 0, dp(12));
        status.setText(anyCode ? "On the laptop: Dinachari, Settings, Sync, “Link the phone app”. Point the camera at the QR code it shows."
            : register
            ? "Point at a barcode that stays in another room: the toothpaste or soap in the bathroom works well. Each morning you'll have to get up and scan it."
            : "The code you saved (" + Store.barcodeLabel(this) + "). Turn the light on if it's dark.");
        col.addView(status);

        FrameLayout frameBox = new FrameLayout(this);
        preview = new TextureView(this);
        frameBox.addView(preview, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        col.addView(frameBox, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setPadding(0, dp(12), 0, 0);
        Button light = button("Torch", false);
        light.setOnClickListener(v -> { torch = !torch; light.setText(torch ? "Torch off" : "Torch"); applyRequest(); });
        row.addView(light, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
        Button close = button(register ? "Cancel" : "Back", false);
        close.setOnClickListener(v -> { setResult(RESULT_CANCELED); finish(); });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        lp.leftMargin = dp(10);
        row.addView(close, lp);
        col.addView(row);

        fallback = button("Can't scan it: do 5 sums instead", false);
        fallback.setOnClickListener(v -> { setResult(RESULT_CANCELED, new Intent().putExtra("fallback", true)); finish(); });
        fallback.setVisibility(android.view.View.GONE);
        LinearLayout.LayoutParams fl = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        fl.topMargin = dp(10);
        col.addView(fallback, fl);
        setContentView(col);

        if (!register && !anyCode) main.postDelayed(() -> fallback.setVisibility(android.view.View.VISIBLE), 45000);

        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.CAMERA }, PERM);
        }
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent ev) {
        RingService s = RingService.current;
        if (s != null) s.touch();
        return super.dispatchTouchEvent(ev);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode != PERM) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) startWhenReady();
        else {
            status.setText("Dinachari needs the camera to read the code. You can allow it in the app's settings.");
            if (!register && !anyCode) fallback.setVisibility(android.view.View.VISIBLE);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        thread = new HandlerThread("scan");
        thread.start();
        bg = new Handler(thread.getLooper());
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) startWhenReady();
    }

    @Override
    protected void onPause() {
        closeCamera();
        if (thread != null) { thread.quitSafely(); thread = null; bg = null; }
        super.onPause();
    }

    private void startWhenReady() {
        if (camera != null || bg == null) return;
        if (preview.isAvailable()) { openCamera(); return; }
        preview.setSurfaceTextureListener(new TextureView.SurfaceTextureListener() {
            @Override public void onSurfaceTextureAvailable(SurfaceTexture st, int w, int h) { openCamera(); }
            @Override public void onSurfaceTextureSizeChanged(SurfaceTexture st, int w, int h) { }
            @Override public boolean onSurfaceTextureDestroyed(SurfaceTexture st) { return true; }
            @Override public void onSurfaceTextureUpdated(SurfaceTexture st) { }
        });
    }

    private void openCamera() {
        if (camera != null || bg == null) return;
        CameraManager cm = (CameraManager) getSystemService(Context.CAMERA_SERVICE);
        try {
            String id = null;
            for (String c : cm.getCameraIdList()) {
                Integer facing = cm.getCameraCharacteristics(c).get(CameraCharacteristics.LENS_FACING);
                if (facing != null && facing == CameraCharacteristics.LENS_FACING_BACK) { id = c; break; }
            }
            if (id == null && cm.getCameraIdList().length > 0) id = cm.getCameraIdList()[0];
            if (id == null) { status.setText("No camera found on this phone."); return; }
            StreamConfigurationMap map = cm.getCameraCharacteristics(id).get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            if (map != null) size = pick(map.getOutputSizes(ImageFormat.YUV_420_888));
            reader = ImageReader.newInstance(size.getWidth(), size.getHeight(), ImageFormat.YUV_420_888, 2);
            reader.setOnImageAvailableListener(this::onFrame, bg);
            cm.openCamera(id, new CameraDevice.StateCallback() {
                @Override public void onOpened(CameraDevice d) { camera = d; startPreview(); }
                @Override public void onDisconnected(CameraDevice d) { d.close(); camera = null; }
                @Override public void onError(CameraDevice d, int error) { d.close(); camera = null; main.post(() -> status.setText("The camera is busy. Close other camera apps and try again.")); }
            }, bg);
        } catch (SecurityException | CameraAccessException e) {
            status.setText("Couldn't open the camera.");
        }
    }

    /** About 1280×720: sharp enough for small barcodes, light enough to read many times a second. */
    private static Size pick(Size[] sizes) {
        if (sizes == null || sizes.length == 0) return new Size(1280, 720);
        Size best = sizes[0];
        long target = 1280L * 720L, bestDiff = Long.MAX_VALUE;
        for (Size s : sizes) {
            if (s.getWidth() > 1920) continue;
            long diff = Math.abs((long) s.getWidth() * s.getHeight() - target);
            if (diff < bestDiff) { bestDiff = diff; best = s; }
        }
        return best;
    }

    @SuppressWarnings("deprecation")
    private void startPreview() {
        try {
            SurfaceTexture st = preview.getSurfaceTexture();
            if (st == null || camera == null) return;
            st.setDefaultBufferSize(size.getWidth(), size.getHeight());
            Surface surface = new Surface(st);
            request = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
            request.addTarget(surface);
            request.addTarget(reader.getSurface());
            List<Surface> outs = new ArrayList<>();
            outs.add(surface);
            outs.add(reader.getSurface());
            camera.createCaptureSession(outs, new CameraCaptureSession.StateCallback() {
                @Override public void onConfigured(CameraCaptureSession s) { session = s; applyRequest(); }
                @Override public void onConfigureFailed(CameraCaptureSession s) { main.post(() -> status.setText("Couldn't start the camera.")); }
            }, bg);
        } catch (Exception e) {
            main.post(() -> status.setText("Couldn't start the camera."));
        }
    }

    private void applyRequest() {
        if (session == null || request == null) return;
        try {
            request.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
            request.set(CaptureRequest.FLASH_MODE, torch ? CaptureRequest.FLASH_MODE_TORCH : CaptureRequest.FLASH_MODE_OFF);
            session.setRepeatingRequest(request.build(), null, bg);
        } catch (Exception ignored) { }
    }

    private void closeCamera() {
        try { if (session != null) session.close(); } catch (Exception ignored) { }
        session = null;
        try { if (camera != null) camera.close(); } catch (Exception ignored) { }
        camera = null;
        try { if (reader != null) reader.close(); } catch (Exception ignored) { }
        reader = null;
    }

    /* ---------------------------------------------------------------- reading the code */
    private void onFrame(ImageReader r) {
        Image img = null;
        try {
            img = r.acquireLatestImage();
            if (img == null || busy || done) return;
            busy = true;
            int w = img.getWidth(), hgt = img.getHeight();
            Image.Plane p = img.getPlanes()[0];
            ByteBuffer buf = p.getBuffer();
            int rs = p.getRowStride();
            byte[] y = new byte[w * hgt];
            for (int row = 0; row < hgt; row++) {
                buf.position(row * rs);
                buf.get(y, row * w, w);
            }
            img.close();
            img = null;
            // Phones are held upright and the sensor lies sideways: try the picture as it is and turned a quarter.
            boolean turn = (frame++ % 2) == 1;
            Result res = decode(turn ? rotate(y, w, hgt) : y, turn ? hgt : w, turn ? w : hgt);
            if (res != null) found(res);
        } catch (Exception ignored) {
        } finally {
            if (img != null) img.close();
            busy = false;
        }
    }

    private Result decode(byte[] y, int w, int h) {
        try {
            PlanarYUVLuminanceSource src = new PlanarYUVLuminanceSource(y, w, h, 0, 0, w, h, false);
            return zxing.decodeWithState(new BinaryBitmap(new HybridBinarizer(src)));
        } catch (Exception e) {
            return null;
        } finally {
            zxing.reset();
        }
    }

    private static byte[] rotate(byte[] y, int w, int h) {
        byte[] out = new byte[y.length];
        for (int row = 0; row < h; row++) {
            for (int x = 0; x < w; x++) out[x * h + (h - 1 - row)] = y[row * w + x];
        }
        return out;
    }

    private void found(Result res) {
        String text = res.getText(), fmt = res.getBarcodeFormat().name();
        if (text == null || text.isEmpty()) return;
        if (anyCode) {
            if (!text.startsWith("DINACHARI-LINK:")) { main.post(() -> status.setText("That isn’t Dinachari’s link code. Use the one under Settings, Sync on the laptop.")); return; }
            done = true;
            main.post(() -> { setResult(RESULT_OK, new Intent().putExtra("code", text)); finish(); });
            return;
        }
        if (register) {
            done = true;
            Store.setBarcode(this, text, fmt);
            main.post(() -> {
                status.setText("Saved. Each wake-up, scan this one to stop the alarm.");
                setResult(RESULT_OK);
                main.postDelayed(this::finish, 1200);
            });
            return;
        }
        if (text.equals(Store.barcode(this))) {
            done = true;
            main.post(() -> {
                status.setText("That's the one. Good morning!");
                setResult(RESULT_OK);
                finish();
            });
        } else {
            main.post(() -> status.setText("That's a different code. Find the one you saved (" + Store.barcodeLabel(this) + ")."));
        }
    }

    private Button button(String label, boolean primary) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextSize(17);
        b.setTextColor(primary ? 0xFF1A1300 : TEXT);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(primary ? ACCENT : CARD);
        bg.setCornerRadius(dp(14));
        b.setBackground(bg);
        b.setGravity(Gravity.CENTER);
        return b;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
