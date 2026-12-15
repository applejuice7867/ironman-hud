package com.aetherhud.vr;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.SurfaceTexture;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.hardware.display.DisplayManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.media.AudioManager;
import android.net.Uri;
import android.opengl.GLSurfaceView;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.Display;
import android.view.KeyEvent;
import android.view.Surface;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.GeolocationPermissions;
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
 * Streams REAL phone data into the 3D HUD overlay:
 *  - Camera2 -> GLES2 OES low-latency passthrough + ~3Hz 192x108 FBO live Vision/AI frame tap
 *  - LocationManager GPS / Network coordinates, altitude, speed & bearing
 *  - SensorManager 3D Rotation Vector (compass azimuth, pitch, roll) & hardware Step Counter
 *  - NotificationListenerService active + live notifications, 2-way dismissal, media & incoming calls
 *  - AudioManager hardware media playback control (Play/Pause/Next/Prev)
 *  - Google Maps navigation intent, SMS & Phone Dialer integration, persistent AI API config
 */
public class MainActivity extends Activity implements SensorEventListener, LocationListener {

    private static final int REQ_PERMS = 1001;

    private GLSurfaceView glView;
    private WebView hudWebView;
    private CardboardGLRenderer glRenderer;
    private Camera2LowLatencyController cameraController;
    private DisplayManager displayManager;
    private DisplayManager.DisplayListener displayListener;
    private SensorManager sensorManager;
    private LocationManager locationManager;
    private SurfaceTexture pendingSurfaceTexture;
    private SharedPreferences prefs;
    private boolean pageLoaded = false;

    private final float[] rotMatrix = new float[9];
    private final float[] orientAngles = new float[3];
    private long lastSensorPushMs = 0L;
    private int initialStepCount = -1;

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
        sensorManager = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);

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

        // Layer 0: Native OpenGL ES 2.0 Low-Latency Stereo Camera Passthrough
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
        glRenderer.setVisionFrameCallback(b64Jpeg -> runOnUiThread(() -> {
            if (hudWebView != null && pageLoaded && b64Jpeg != null) {
                String js = "window.AetherHudReceive && window.AetherHudReceive.onNativeVisionFrame("
                    + JSONObject.quote("data:image/jpeg;base64," + b64Jpeg) + ");";
                hudWebView.evaluateJavascript(js, null);
            }
        }));
        syncDisplayRotation();

        glView.setRenderer(glRenderer);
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
                syncActiveNotificationsToHud();
                pushLastKnownLocation();
            }
        });
        hudWebView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> request.grant(request.getResources()));
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                callback.invoke(origin, true, false);
            }
        });

        WebSettings settings = hudWebView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setGeolocationEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(true);
        settings.setAllowUniversalAccessFromFileURLs(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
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

        HudNotificationListener.callback = new HudNotificationListener.NotificationCallback() {
            @Override
            public void onNotification(String key, String app, String title, String body, String time) {
                runOnUiThread(() -> {
                    if (hudWebView != null && pageLoaded) {
                        String js = "window.AetherHudReceive && window.AetherHudReceive.pushNotification("
                            + JSONObject.quote(app) + ","
                            + JSONObject.quote(title) + ","
                            + JSONObject.quote(body) + ","
                            + JSONObject.quote(key) + ","
                            + JSONObject.quote(time) + ");";
                        hudWebView.evaluateJavascript(js, null);
                    }
                });
            }

            @Override
            public void onNotificationRemoved(String key) {
                runOnUiThread(() -> {
                    if (hudWebView != null && pageLoaded) {
                        String js = "window.AetherHudReceive && window.AetherHudReceive.removeNotification("
                            + JSONObject.quote(key) + ");";
                        hudWebView.evaluateJavascript(js, null);
                    }
                });
            }

            @Override
            public void onMediaMetadata(String title, String artist) {
                runOnUiThread(() -> {
                    if (hudWebView != null && pageLoaded) {
                        String js = "window.AetherHudReceive && window.AetherHudReceive.updateNativeMedia("
                            + JSONObject.quote(title) + ","
                            + JSONObject.quote(artist) + ");";
                        hudWebView.evaluateJavascript(js, null);
                    }
                });
            }

            @Override
            public void onIncomingCall(String caller) {
                runOnUiThread(() -> {
                    if (hudWebView != null && pageLoaded) {
                        String js = "window.AetherHudReceive && window.AetherHudReceive.onNativeIncomingCall("
                            + JSONObject.quote(caller) + ");";
                        hudWebView.evaluateJavascript(js, null);
                    }
                });
            }
        };

        requestRuntimePermissionsIfNeeded();
    }

    private void requestRuntimePermissionsIfNeeded() {
        java.util.ArrayList<String> needed = new java.util.ArrayList<>();
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.CAMERA);
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.RECORD_AUDIO);
        }
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.ACCESS_FINE_LOCATION);
            needed.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                && checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.ACTIVITY_RECOGNITION);
        }
        if (!needed.isEmpty()) {
            requestPermissions(needed.toArray(new String[0]), REQ_PERMS);
        }
    }

    private boolean hasLocationPermission() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void startRealSensorsAndGps() {
        if (sensorManager != null) {
            Sensor rot = sensorManager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
            if (rot != null) {
                sensorManager.registerListener(this, rot, SensorManager.SENSOR_DELAY_UI);
            }
            Sensor steps = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
            if (steps != null) {
                sensorManager.registerListener(this, steps, SensorManager.SENSOR_DELAY_NORMAL);
            }
        }

        if (locationManager != null && hasLocationPermission()) {
            try {
                if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                    locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1500L, 1.0f, this);
                }
            } catch (Exception ignored) {}
            try {
                if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                    locationManager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 3000L, 2.0f, this);
                }
            } catch (Exception ignored) {}
            pushLastKnownLocation();
        }
    }

    private void stopRealSensorsAndGps() {
        if (sensorManager != null) {
            sensorManager.unregisterListener(this);
        }
        if (locationManager != null) {
            try {
                locationManager.removeUpdates(this);
            } catch (Exception ignored) {}
        }
    }

    private void pushLastKnownLocation() {
        if (locationManager == null || !hasLocationPermission()) return;
        try {
            Location loc = locationManager.getLastKnownLocation(LocationManager.GPS_PROVIDER);
            if (loc == null) loc = locationManager.getLastKnownLocation(LocationManager.NETWORK_PROVIDER);
            if (loc != null) onLocationChanged(loc);
        } catch (Exception ignored) {}
    }

    @Override
    public void onLocationChanged(Location loc) {
        if (loc == null || hudWebView == null || !pageLoaded) return;
        final double lat = loc.getLatitude();
        final double lon = loc.getLongitude();
        final double alt = loc.hasAltitude() ? loc.getAltitude() : 0.0;
        final double speedKmh = loc.hasSpeed() ? loc.getSpeed() * 3.6 : 0.0;
        final double bearing = loc.hasBearing() ? loc.getBearing() : -1.0;
        final double acc = loc.hasAccuracy() ? loc.getAccuracy() : 10.0;
        runOnUiThread(() -> {
            if (hudWebView != null && pageLoaded) {
                String js = String.format(
                    Locale.US,
                    "window.AetherHudReceive && window.AetherHudReceive.updateNativeLocation(%.6f, %.6f, %.1f, %.1f, %.1f, %.1f);",
                    lat, lon, alt, speedKmh, bearing, acc
                );
                hudWebView.evaluateJavascript(js, null);
            }
        });
    }

    @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
    @Override public void onProviderEnabled(String provider) {}
    @Override public void onProviderDisabled(String provider) {}

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (event == null || event.sensor == null || hudWebView == null || !pageLoaded) return;
        int type = event.sensor.getType();
        if (type == Sensor.TYPE_ROTATION_VECTOR) {
            long now = SystemClock.elapsedRealtime();
            if (now - lastSensorPushMs < 45L) return; // ~22 Hz smooth compass & 3D parallax
            lastSensorPushMs = now;
            SensorManager.getRotationMatrixFromVector(rotMatrix, event.values);
            SensorManager.getOrientation(rotMatrix, orientAngles);
            float azimuth = (float) ((Math.toDegrees(orientAngles[0]) + 360.0) % 360.0);
            float pitch = (float) Math.toDegrees(orientAngles[1]);
            float roll = (float) Math.toDegrees(orientAngles[2]);
            String js = String.format(
                Locale.US,
                "window.AetherHudReceive && window.AetherHudReceive.updateNativeSensors(%.1f, %.1f, %.1f);",
                azimuth, pitch, roll
            );
            hudWebView.evaluateJavascript(js, null);
        } else if (type == Sensor.TYPE_STEP_COUNTER && event.values.length > 0) {
            int total = Math.round(event.values[0]);
            if (initialStepCount < 0) initialStepCount = total;
            int sessionSteps = Math.max(0, total - initialStepCount);
            String js = "window.AetherHudReceive && window.AetherHudReceive.updateNativeSteps(" + sessionSteps + ");";
            hudWebView.evaluateJavascript(js, null);
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    private void syncActiveNotificationsToHud() {
        if (hudWebView == null || !pageLoaded) return;
        boolean enabled = checkNotificationAccessEnabled();
        String activeJson = enabled ? HudNotificationListener.getActiveNotificationsJson() : "[]";
        String js = "window.AetherHudReceive && window.AetherHudReceive.syncNativeNotifications("
            + (enabled ? "true" : "false") + "," + activeJson + ");";
        hudWebView.evaluateJavascript(js, null);
    }

    private boolean checkNotificationAccessEnabled() {
        try {
            String flat = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
            if (flat == null || flat.isEmpty()) return false;
            ComponentName cn = new ComponentName(this, HudNotificationListener.class);
            return flat.contains(cn.flattenToString()) || flat.contains(getPackageName());
        } catch (Exception e) {
            return false;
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
        if (requestCode == REQ_PERMS) {
            if (hasCameraPermission()) {
                tryOpenCamera();
            } else {
                notifyHudStatus("Camera permission denied — grant in Android Settings", true);
            }
            startRealSensorsAndGps();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        syncDisplayRotation();
        if (glView != null) glView.onResume();
        enableImmersiveFullscreen();
        tryOpenCamera();
        startRealSensorsAndGps();
        syncActiveNotificationsToHud();
    }

    @Override
    protected void onPause() {
        stopRealSensorsAndGps();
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
        stopRealSensorsAndGps();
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
        public void setVisionEnabled(boolean enabled) {
            if (glRenderer != null) {
                glRenderer.visionCaptureEnabled = enabled;
            }
        }

        @JavascriptInterface
        public void requestVisionSnapshot() {
            if (glRenderer != null) {
                glRenderer.captureSingleSnapshotNow = true;
                if (glView != null) glView.requestRender();
            }
        }

        @JavascriptInterface
        public boolean isNotificationAccessEnabled() {
            return checkNotificationAccessEnabled();
        }

        @JavascriptInterface
        public String getActiveNotificationsJson() {
            return checkNotificationAccessEnabled() ? HudNotificationListener.getActiveNotificationsJson() : "[]";
        }

        @JavascriptInterface
        public void dismissNativeNotification(String key) {
            HudNotificationListener.dismissByKey(key);
        }

        @JavascriptInterface
        public boolean hasLocationPermissionJs() {
            return hasLocationPermission();
        }

        @JavascriptInterface
        public void requestLocationNow() {
            runOnUiThread(() -> {
                if (!hasLocationPermission()) {
                    requestRuntimePermissionsIfNeeded();
                } else {
                    startRealSensorsAndGps();
                }
            });
        }

        @JavascriptInterface
        public void openGoogleMaps(String destinationOrCoords) {
            runOnUiThread(() -> {
                try {
                    String q = destinationOrCoords != null ? destinationOrCoords.trim() : "";
                    Uri uri = q.isEmpty()
                        ? Uri.parse("geo:0,0?q=")
                        : Uri.parse("google.navigation:q=" + Uri.encode(q));
                    Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                    intent.setPackage("com.google.android.apps.maps");
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    if (intent.resolveActivity(getPackageManager()) != null) {
                        startActivity(intent);
                    } else {
                        Intent webIntent = new Intent(Intent.ACTION_VIEW,
                            Uri.parse("https://www.google.com/maps/search/?api=1&query=" + Uri.encode(q)));
                        webIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(webIntent);
                    }
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void mediaControl(String action) {
            try {
                AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                if (am == null) return;
                int keyCode = KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE;
                if ("next".equals(action)) keyCode = KeyEvent.KEYCODE_MEDIA_NEXT;
                else if ("prev".equals(action)) keyCode = KeyEvent.KEYCODE_MEDIA_PREVIOUS;
                long now = SystemClock.uptimeMillis();
                am.dispatchMediaKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_DOWN, keyCode, 0));
                am.dispatchMediaKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_UP, keyCode, 0));
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void dialPhone(String number) {
            try {
                Intent intent = new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(number != null ? number : "")));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (Exception ignored) {}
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
        public void saveAiConfig(String json) {
            prefs.edit().putString("saved_ai_config", json).apply();
        }

        @JavascriptInterface
        public String getAiConfig() {
            String s = prefs.getString("saved_ai_config", "");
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
