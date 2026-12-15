package com.aetherhud.vr;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.SurfaceTexture;
import android.hardware.display.DisplayManager;
import android.net.Uri;
import android.opengl.GLSurfaceView;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Display;
import android.view.Surface;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.util.Locale;
import org.json.JSONObject;

/**
 * AETHER HUD Native Android Cardboard VR Host Activity.
 *
 * Layer 0 (Bottom): GLSurfaceView rendering Camera2 -> SurfaceTexture -> GL_TEXTURE_EXTERNAL_OES
 *                   with automatic display-rotation compensation and Brown-Conrady stereo warp.
 * Layer 1 (Top):    Transparent hardware-accelerated WebView rendering customizable HUD widgets.
 */
public class MainActivity extends Activity {

    private static final int REQ_PERMS = 1001;

    private GLSurfaceView glView;
    private WebView hudWebView;
    private CardboardGLRenderer glRenderer;
    private Camera2LowLatencyController cameraController;
    private DisplayManager displayManager;
    private DisplayManager.DisplayListener displayListener;
    private SurfaceTexture pendingSurfaceTexture;
    private SharedPreferences prefs;
    private boolean pageLoaded = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        try {
            getWindow().setSustainedPerformanceMode(true);
        } catch (Exception ignored) {}
        requestHighestRefreshRate();

        prefs = getSharedPreferences("aether_hud_prefs", Context.MODE_PRIVATE);
        cameraController = new Camera2LowLatencyController(this, new Camera2LowLatencyController.StatusCallback() {
            @Override
            public void onCameraOpened(String cameraId, String label, int sensorOrientation, boolean isFront, boolean realtimeClock, int targetFps) {
                if (glRenderer != null) {
                    glRenderer.sensorOrientationDeg = sensorOrientation;
                    glRenderer.isFrontCamera = isFront;
                    glRenderer.realtimeTimestampClock = realtimeClock;
                }
                runOnUiThread(() -> {
                    syncDisplayRotation();
                    if (glView != null) glView.requestRender();
                    notifyHudCamerasReady(cameraId);
                    notifyHudStatus("Camera live: " + label, false);
                });
            }

            @Override
            public void onCameraError(String message) {
                runOnUiThread(() -> notifyHudStatus(message, true));
            }
        });

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        // Layer 0: Native OpenGL ES 2.0 Low-Latency Stereo Camera Passthrough (event-driven WHEN_DIRTY)
        glView = new GLSurfaceView(this);
        glView.setEGLContextClientVersion(2);
        glView.setEGLConfigChooser(8, 8, 8, 8, 0, 0);
        glRenderer = new CardboardGLRenderer(
            st -> {
                pendingSurfaceTexture = st;
                runOnUiThread(this::tryOpenCamera);
            },
            (latencyMs, fps) -> runOnUiThread(() -> {
                if (hudWebView != null && pageLoaded) {
                    String js = String.format(
                        Locale.US,
                        "window.AetherHudReceive && window.AetherHudReceive.updateNativeLatency(%.1f, %.1f);",
                        latencyMs,
                        fps
                    );
                    hudWebView.evaluateJavascript(js, null);
                }
            })
        );
        glRenderer.manualRotationOffsetDeg = prefs.getInt("camera_rot_offset_deg", 0);
        glRenderer.setOnFrameAvailableNotify(() -> {
            if (glView != null) glView.requestRender();
        });
        syncDisplayRotation();

        glView.setRenderer(glRenderer);
        // CRITICAL for <50ms latency: draw immediately on camera frame arrival instead of waiting on continuous vsync polling!
        glView.setRenderMode(GLSurfaceView.RENDERMODE_WHEN_DIRTY);
        root.addView(
            glView,
            new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        );

        // Layer 1: Transparent Hardware-Accelerated Customizable HUD Overlay
        hudWebView = new WebView(this);
        hudWebView.setBackgroundColor(Color.TRANSPARENT);
        hudWebView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        hudWebView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                pageLoaded = true;
                notifyHudCamerasReady(cameraController.getActiveCameraId());
            }
        });
        hudWebView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> request.grant(request.getResources()));
            }
        });

        WebSettings settings = hudWebView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        hudWebView.addJavascriptInterface(new NativeHudBridge(), "AetherNative");
        hudWebView.loadUrl("file:///android_asset/hud/index.html?mode=home&native=1");

        root.addView(
            hudWebView,
            new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        );

        setContentView(root);
        enableImmersiveFullscreen();

        // Listen for ROTATION_90 <-> ROTATION_270 flips (inserting phone either way into Cardboard)
        displayManager = (DisplayManager) getSystemService(Context.DISPLAY_SERVICE);
        displayListener = new DisplayManager.DisplayListener() {
            @Override public void onDisplayAdded(int displayId) {}
            @Override public void onDisplayRemoved(int displayId) {}
            @Override public void onDisplayChanged(int displayId) {
                syncDisplayRotation();
            }
        };
        if (displayManager != null) {
            displayManager.registerDisplayListener(displayListener, null);
        }

        HudNotificationListener.callback = (app, title, body) -> runOnUiThread(() -> {
            if (hudWebView != null && pageLoaded) {
                String js = "window.AetherHudReceive && window.AetherHudReceive.pushNotification("
                    + JSONObject.quote(app) + ","
                    + JSONObject.quote(title) + ","
                    + JSONObject.quote(body) + ");";
                hudWebView.evaluateJavascript(js, null);
            }
        });

        if (!hasCameraPermission()) {
            requestPermissions(
                new String[]{Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO},
                REQ_PERMS
            );
        }
    }

    @SuppressWarnings("deprecation")
    private void syncDisplayRotation() {
        if (glRenderer == null) return;
        int rot = Surface.ROTATION_90;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Display d = getDisplay();
            if (d != null) rot = d.getRotation();
        } else {
            Display d = getWindowManager().getDefaultDisplay();
            if (d != null) rot = d.getRotation();
        }
        int deg = 90;
        switch (rot) {
            case Surface.ROTATION_0:   deg = 0;   break;
            case Surface.ROTATION_90:  deg = 90;  break;
            case Surface.ROTATION_180: deg = 180; break;
            case Surface.ROTATION_270: deg = 270; break;
        }
        glRenderer.displayRotationDeg = deg;
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        syncDisplayRotation();
        enableImmersiveFullscreen();
    }

    private void notifyHudCamerasReady(String activeId) {
        if (hudWebView != null && pageLoaded) {
            String js = "window.AetherHudReceive && window.AetherHudReceive.onNativeCamerasReady("
                + JSONObject.quote(activeId != null ? activeId : "0") + ");";
            hudWebView.evaluateJavascript(js, null);
        }
    }

    private void notifyHudStatus(String msg, boolean isError) {
        if (hudWebView != null && pageLoaded) {
            String js = "window.AetherHudReceive && window.AetherHudReceive.onNativeCameraStatus("
                + JSONObject.quote(msg) + "," + (isError ? "true" : "false") + ");";
            hudWebView.evaluateJavascript(js, null);
        }
    }

    private void requestHighestRefreshRate() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Display display = getDisplay();
            if (display == null) return;
            Display.Mode bestMode = null;
            for (Display.Mode m : display.getSupportedModes()) {
                if (bestMode == null || m.getRefreshRate() > bestMode.getRefreshRate()) {
                    bestMode = m;
                }
            }
            if (bestMode != null) {
                WindowManager.LayoutParams lp = getWindow().getAttributes();
                lp.preferredDisplayModeId = bestMode.getModeId();
                getWindow().setAttributes(lp);
            }
        }
    }

    @SuppressWarnings("deprecation")
    private void enableImmersiveFullscreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController ctrl = getWindow().getInsetsController();
            if (ctrl != null) {
                ctrl.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                ctrl.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            );
        }
    }

    private boolean hasCameraPermission() {
        return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }

    private void tryOpenCamera() {
        if (pendingSurfaceTexture == null || !hasCameraPermission()) return;
        String savedCam = prefs.getString("selected_camera_id", "");
        cameraController.openCamera(savedCam != null ? savedCam : "", pendingSurfaceTexture);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_PERMS && hasCameraPermission()) {
            tryOpenCamera();
        } else if (requestCode == REQ_PERMS) {
            notifyHudStatus("Camera permission denied — grant in Android Settings", true);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        syncDisplayRotation();
        if (glView != null) glView.onResume();
        enableImmersiveFullscreen();
        tryOpenCamera();
    }

    @Override
    protected void onPause() {
        cameraController.stop();
        if (glView != null) glView.onPause();
        super.onPause();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (hudWebView != null && pageLoaded) {
            hudWebView.evaluateJavascript(
                "(function(){var r=document.getElementById('app-root');if(r&&!r.classList.contains('mode-home')){var b=document.getElementById('btn-vr-home')||document.getElementById('btn-open-home');if(b){b.click();return '1';}}return '0';})();",
                val -> {
                    if (!"\"1\"".equals(val)) {
                        super.onBackPressed();
                    }
                }
            );
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        HudNotificationListener.callback = null;
        if (displayManager != null && displayListener != null) {
            displayManager.unregisterDisplayListener(displayListener);
        }
        super.onDestroy();
    }

    public class NativeHudBridge {

        @JavascriptInterface
        public String listCamerasJson() {
            return cameraController.listCamerasJson();
        }

        @JavascriptInterface
        public void selectCamera(String cameraId) {
            prefs.edit().putString("selected_camera_id", cameraId).apply();
            runOnUiThread(() -> cameraController.switchCamera(cameraId));
        }

        @JavascriptInterface
        public int rotateCamera90() {
            int next = (glRenderer.manualRotationOffsetDeg + 90) % 360;
            glRenderer.manualRotationOffsetDeg = next;
            prefs.edit().putInt("camera_rot_offset_deg", next).apply();
            if (glView != null) glView.requestRender();
            return next;
        }

        @JavascriptInterface
        public void updateOptics(float k1, float k2, float ipdOffset, float fovZoom, float vignette) {
            glRenderer.k1 = k1;
            glRenderer.k2 = k2;
            glRenderer.ipdOffset = ipdOffset;
            glRenderer.fovZoom = fovZoom;
            glRenderer.vignette = vignette;
            if (glView != null) glView.requestRender();
        }

        @JavascriptInterface
        public void setUltraFastMode(boolean ultraFast) {
            runOnUiThread(() -> cameraController.setUltraFastResolution(ultraFast));
        }

        @JavascriptInterface
        public String getBatteryJson() {
            try {
                BatteryManager bm = (BatteryManager) getSystemService(Context.BATTERY_SERVICE);
                int level = bm != null ? bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) : 85;
                boolean charging = bm != null && bm.isCharging();
                JSONObject obj = new JSONObject();
                obj.put("level", (level >= 0 && level <= 100) ? level : 85);
                obj.put("charging", charging);
                return obj.toString();
            } catch (Exception e) {
                return "{\"level\":85,\"charging\":false}";
            }
        }

        @JavascriptInterface
        public void savePreset(String code) {
            prefs.edit().putString("saved_preset_code", code).apply();
        }

        @JavascriptInterface
        public String getSavedPreset() {
            String s = prefs.getString("saved_preset_code", "");
            return s != null ? s : "";
        }

        @JavascriptInterface
        public void sendSms(String recipient, String message) {
            try {
                Intent intent = new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + Uri.encode(recipient)));
                intent.putExtra("sms_body", message);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void openNotificationSettings() {
            try {
                Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (Exception ignored) {}
        }
    }
}
