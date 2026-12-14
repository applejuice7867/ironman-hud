package com.aetherhud.vr;

import android.content.Context;
import android.graphics.SurfaceTexture;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraConstrainedHighSpeedCaptureSession;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Process;
import android.util.Log;
import android.util.Range;
import android.util.Size;
import android.view.Surface;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Ultra-low-latency (<50ms glass-to-glass) Camera2 controller for Google Cardboard.
 *
 * Key latency eliminations:
 *  1. Disables Electronic Video Stabilization (EIS) — eliminates 2-4 frames (33-66ms) of ISP buffering
 *  2. Disables Distortion Correction, Noise Reduction, Edge Enhancement, Face Detection, OIS
 *  3. Forces FAST Color/Tonemap/Shading ISP paths
 *  4. Attempts 120fps Constrained High-Speed Capture Session when supported, else locks fixed [60,60] FPS
 *  5. Selects compact low-bandwidth 480p/540p/720p SurfaceTexture size matching Cardboard half-screen width
 *  6. Reports exact SENSOR_INFO_TIMESTAMP_SOURCE clock domain for truthful latency telemetry
 */
public class Camera2LowLatencyController {

    private static final String TAG = "AetherCam2";

    public interface StatusCallback {
        void onCameraOpened(String cameraId, String label, int sensorOrientation, boolean isFront, boolean realtimeClock, int targetFps);
        void onCameraError(String message);
    }

    private final CameraManager cameraManager;
    private final StatusCallback statusCallback;
    private HandlerThread bgThread;
    private Handler bgHandler;
    private CameraDevice cameraDevice;
    private CameraCaptureSession captureSession;
    private SurfaceTexture activeSurfaceTexture;
    private String activeCameraId = "0";
    private volatile boolean preferUltraFastRes = true;

    public Camera2LowLatencyController(Context context, StatusCallback statusCallback) {
        this.cameraManager = (CameraManager) context.getSystemService(Context.CAMERA_SERVICE);
        this.statusCallback = statusCallback;
    }

    public String getActiveCameraId() {
        return activeCameraId;
    }

    public void setUltraFastResolution(boolean ultraFast) {
        this.preferUltraFastRes = ultraFast;
        if (activeSurfaceTexture != null && cameraDevice != null) {
            openCamera(activeCameraId, activeSurfaceTexture);
        }
    }

    public void startThread() {
        if (bgThread != null) return;
        bgThread = new HandlerThread("AetherCam2", Process.THREAD_PRIORITY_URGENT_DISPLAY);
        bgThread.start();
        bgHandler = new Handler(bgThread.getLooper());
    }

    public void stop() {
        try {
            if (captureSession != null) captureSession.close();
        } catch (Exception ignored) {}
        try {
            if (cameraDevice != null) cameraDevice.close();
        } catch (Exception ignored) {}
        captureSession = null;
        cameraDevice = null;
        if (bgThread != null) {
            bgThread.quitSafely();
            bgThread = null;
            bgHandler = null;
        }
    }

    public String listCamerasJson() {
        JSONArray arr = new JSONArray();
        try {
            Set<String> allIds = new LinkedHashSet<>();
            for (String id : cameraManager.getCameraIdList()) {
                allIds.add(id);
            }
            for (String id : allIds) {
                JSONObject obj = new JSONObject();
                obj.put("deviceId", id);
                obj.put("label", buildCameraLabel(id));
                arr.put(obj);
            }
        } catch (Exception e) {
            Log.w(TAG, "listCamerasJson failed", e);
        }
        return arr.toString();
    }

    private String buildCameraLabel(String id) {
        try {
            CameraCharacteristics chars = cameraManager.getCameraCharacteristics(id);
            Integer facingObj = chars.get(CameraCharacteristics.LENS_FACING);
            String facing = "External";
            if (facingObj != null) {
                if (facingObj == CameraCharacteristics.LENS_FACING_BACK) facing = "Rear";
                else if (facingObj == CameraCharacteristics.LENS_FACING_FRONT) facing = "Front";
            }
            float[] focals = chars.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS);
            String focalStr = (focals != null && focals.length > 0)
                ? String.format(Locale.US, "%.1fmm", focals[0])
                : "";
            String lensHint = "Wide";
            if (focals != null && focals.length > 0) {
                if (focals[0] < 2.8f) lensHint = "Ultrawide";
                else if (focals[0] > 6.5f) lensHint = "Telephoto";
            }
            return facing + " " + lensHint + (focalStr.isEmpty() ? "" : " (" + focalStr + ")") + " #" + id;
        } catch (Exception e) {
            return "Camera #" + id;
        }
    }

    public void openCamera(String requestedId, SurfaceTexture surfaceTexture) {
        startThread();
        activeSurfaceTexture = surfaceTexture;
        String chosenId = resolveCameraId(requestedId);
        if (chosenId == null) {
            if (statusCallback != null) statusCallback.onCameraError("No camera found on device");
            return;
        }
        activeCameraId = chosenId;

        try {
            if (captureSession != null) captureSession.close();
        } catch (Exception ignored) {}
        try {
            if (cameraDevice != null) cameraDevice.close();
        } catch (Exception ignored) {}
        captureSession = null;
        cameraDevice = null;

        try {
            cameraManager.openCamera(chosenId, new CameraDevice.StateCallback() {
                @Override
                public void onOpened(CameraDevice camera) {
                    cameraDevice = camera;
                    createLowLatencySession(camera, chosenId, surfaceTexture);
                }

                @Override
                public void onDisconnected(CameraDevice camera) {
                    camera.close();
                    cameraDevice = null;
                }

                @Override
                public void onError(CameraDevice camera, int error) {
                    Log.e(TAG, "CameraDevice onError: " + error);
                    camera.close();
                    cameraDevice = null;
                    if (statusCallback != null) {
                        statusCallback.onCameraError("Camera error code " + error);
                    }
                }
            }, bgHandler);
        } catch (SecurityException e) {
            if (statusCallback != null) statusCallback.onCameraError("Camera permission required");
        } catch (CameraAccessException e) {
            Log.e(TAG, "openCamera failed", e);
            if (statusCallback != null) statusCallback.onCameraError("Camera access error: " + e.getMessage());
        }
    }

    public void switchCamera(String cameraId) {
        if (activeSurfaceTexture != null) {
            openCamera(cameraId, activeSurfaceTexture);
        }
    }

    private String resolveCameraId(String requestedId) {
        try {
            String[] ids = cameraManager.getCameraIdList();
            if (ids.length == 0) return null;
            if (requestedId != null && !requestedId.isEmpty()) {
                for (String id : ids) {
                    if (id.equals(requestedId)) return id;
                }
            }
            for (String id : ids) {
                Integer facing = cameraManager.getCameraCharacteristics(id).get(CameraCharacteristics.LENS_FACING);
                if (facing != null && facing == CameraCharacteristics.LENS_FACING_BACK) {
                    return id;
                }
            }
            return ids[0];
        } catch (Exception e) {
            return null;
        }
    }

    private boolean supportsCapability(CameraCharacteristics chars, int cap) {
        int[] caps = chars.get(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES);
        if (caps == null) return false;
        for (int c : caps) {
            if (c == cap) return true;
        }
        return false;
    }

    private boolean supportsIntMode(int[] modes, int target) {
        if (modes == null) return false;
        for (int m : modes) {
            if (m == target) return true;
        }
        return false;
    }

    private Size chooseLowLatencyPreviewSize(CameraCharacteristics chars) {
        StreamConfigurationMap map = chars.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
        if (map == null) return new Size(854, 480);
        Size[] sizes = map.getOutputSizes(SurfaceTexture.class);
        if (sizes == null || sizes.length == 0) return new Size(854, 480);

        // Target 854x480 / 960x540 in ultra-fast mode (cuts ISP readout & memory latency dramatically)
        // or 1280x720 in sharp mode.
        int targetW = preferUltraFastRes ? 854 : 1280;
        int targetH = preferUltraFastRes ? 480 : 720;

        Size best = sizes[0];
        int bestScore = Integer.MAX_VALUE;
        for (Size s : sizes) {
            if (s.getWidth() < 640 || s.getHeight() < 360 || s.getWidth() > 1440) continue;
            // Prefer ~16:9 landscape aspect
            float aspect = (float) s.getWidth() / Math.max(1, s.getHeight());
            int aspectPenalty = Math.round(Math.abs(aspect - 1.777f) * 400f);
            int diff = Math.abs(s.getWidth() - targetW) + Math.abs(s.getHeight() - targetH) * 2 + aspectPenalty;
            if (diff < bestScore) {
                bestScore = diff;
                best = s;
            }
        }
        return best;
    }

    private void applyZeroLatencyIspFlags(CaptureRequest.Builder reqBuilder, CameraCharacteristics chars) {
        reqBuilder.set(CaptureRequest.CONTROL_MODE, CaptureRequest.CONTROL_MODE_AUTO);
        reqBuilder.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_VIDEO);

        // CRITICAL: Disable Electronic Video Stabilization (EIS buffers 2-4 frames = 33-66ms!)
        if (supportsIntMode(chars.get(CameraCharacteristics.CONTROL_AVAILABLE_VIDEO_STABILIZATION_MODES),
                CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE_OFF)) {
            reqBuilder.set(CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE, CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE_OFF);
        }
        if (supportsIntMode(chars.get(CameraCharacteristics.LENS_INFO_AVAILABLE_OPTICAL_STABILIZATION),
                CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE_OFF)) {
            reqBuilder.set(CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE, CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE_OFF);
        }
        if (supportsIntMode(chars.get(CameraCharacteristics.STATISTICS_INFO_AVAILABLE_FACE_DETECT_MODES),
                CaptureRequest.STATISTICS_FACE_DETECT_MODE_OFF)) {
            reqBuilder.set(CaptureRequest.STATISTICS_FACE_DETECT_MODE, CaptureRequest.STATISTICS_FACE_DETECT_MODE_OFF);
        }
        if (supportsIntMode(chars.get(CameraCharacteristics.NOISE_REDUCTION_AVAILABLE_NOISE_REDUCTION_MODES),
                CaptureRequest.NOISE_REDUCTION_MODE_OFF)) {
            reqBuilder.set(CaptureRequest.NOISE_REDUCTION_MODE, CaptureRequest.NOISE_REDUCTION_MODE_OFF);
        }
        if (supportsIntMode(chars.get(CameraCharacteristics.EDGE_AVAILABLE_EDGE_MODES),
                CaptureRequest.EDGE_MODE_OFF)) {
            reqBuilder.set(CaptureRequest.EDGE_MODE, CaptureRequest.EDGE_MODE_OFF);
        }
        if (supportsIntMode(chars.get(CameraCharacteristics.HOT_PIXEL_AVAILABLE_HOT_PIXEL_MODES),
                CaptureRequest.HOT_PIXEL_MODE_OFF)) {
            reqBuilder.set(CaptureRequest.HOT_PIXEL_MODE, CaptureRequest.HOT_PIXEL_MODE_OFF);
        }
        if (supportsIntMode(chars.get(CameraCharacteristics.COLOR_CORRECTION_AVAILABLE_ABERRATION_MODES),
                CaptureRequest.COLOR_CORRECTION_ABERRATION_MODE_OFF)) {
            reqBuilder.set(CaptureRequest.COLOR_CORRECTION_ABERRATION_MODE, CaptureRequest.COLOR_CORRECTION_ABERRATION_MODE_OFF);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            if (supportsIntMode(chars.get(CameraCharacteristics.DISTORTION_CORRECTION_AVAILABLE_MODES),
                    CaptureRequest.DISTORTION_CORRECTION_MODE_OFF)) {
                reqBuilder.set(CaptureRequest.DISTORTION_CORRECTION_MODE, CaptureRequest.DISTORTION_CORRECTION_MODE_OFF);
            }
        }
        if (supportsIntMode(chars.get(CameraCharacteristics.SHADING_AVAILABLE_MODES),
                CaptureRequest.SHADING_MODE_FAST)) {
            reqBuilder.set(CaptureRequest.SHADING_MODE, CaptureRequest.SHADING_MODE_FAST);
        }
        if (supportsIntMode(chars.get(CameraCharacteristics.TONEMAP_AVAILABLE_TONE_MAP_MODES),
                CaptureRequest.TONEMAP_MODE_FAST)) {
            reqBuilder.set(CaptureRequest.TONEMAP_MODE, CaptureRequest.TONEMAP_MODE_FAST);
        }
        reqBuilder.set(CaptureRequest.COLOR_CORRECTION_MODE, CaptureRequest.COLOR_CORRECTION_MODE_FAST);
    }

    @SuppressWarnings("deprecation")
    private void createLowLatencySession(
        CameraDevice camera,
        String cameraId,
        SurfaceTexture surfaceTexture
    ) {
        try {
            CameraCharacteristics chars = cameraManager.getCameraCharacteristics(cameraId);
            Integer sensorOrientObj = chars.get(CameraCharacteristics.SENSOR_ORIENTATION);
            final int sensorOrientation = sensorOrientObj != null ? sensorOrientObj : 90;
            Integer facingObj = chars.get(CameraCharacteristics.LENS_FACING);
            final boolean isFront = facingObj != null && facingObj == CameraCharacteristics.LENS_FACING_FRONT;
            Integer tsSource = chars.get(CameraCharacteristics.SENSOR_INFO_TIMESTAMP_SOURCE);
            final boolean realtimeClock = tsSource != null
                && tsSource == CameraCharacteristics.SENSOR_INFO_TIMESTAMP_SOURCE_REALTIME;

            // 1. Try 120 FPS Constrained High-Speed Session first if supported on rear camera!
            if (preferUltraFastRes && !isFront && supportsCapability(chars,
                    CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES_CONSTRAINED_HIGH_SPEED_VIDEO)) {
                if (tryStartHighSpeed120Fps(camera, cameraId, chars, surfaceTexture, sensorOrientation, isFront, realtimeClock)) {
                    return;
                }
            }

            // 2. Standard Preview Session with locked 60 FPS range & all buffering ISP stages disabled
            startStandardLowLatencySession(camera, cameraId, chars, surfaceTexture, sensorOrientation, isFront, realtimeClock);
        } catch (Exception e) {
            Log.e(TAG, "createLowLatencySession failed", e);
            if (statusCallback != null) statusCallback.onCameraError("Camera setup error: " + e.getMessage());
        }
    }

    @SuppressWarnings("deprecation")
    private boolean tryStartHighSpeed120Fps(
        CameraDevice camera,
        String cameraId,
        CameraCharacteristics chars,
        SurfaceTexture surfaceTexture,
        int sensorOrientation,
        boolean isFront,
        boolean realtimeClock
    ) {
        try {
            StreamConfigurationMap map = chars.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            if (map == null) return false;
            Size[] hsSizes = map.getHighSpeedVideoSizes();
            if (hsSizes == null || hsSizes.length == 0) return false;

            Size chosenSize = null;
            Range<Integer> chosenRange = null;
            for (Size s : hsSizes) {
                if (s.getWidth() < 640 || s.getWidth() > 1280) continue;
                Range<Integer>[] ranges = map.getHighSpeedVideoFpsRangesFor(s);
                if (ranges == null) continue;
                for (Range<Integer> r : ranges) {
                    if (r.getUpper() == 120 && r.getLower() >= 60) {
                        if (chosenSize == null || Math.abs(s.getWidth() - 1280) < Math.abs(chosenSize.getWidth() - 1280)) {
                            chosenSize = s;
                            chosenRange = r;
                        }
                    }
                }
            }
            if (chosenSize == null || chosenRange == null) return false;

            surfaceTexture.setDefaultBufferSize(chosenSize.getWidth(), chosenSize.getHeight());
            Surface surface = new Surface(surfaceTexture);
            final Range<Integer> finalRange = chosenRange;
            final Size finalSize = chosenSize;

            camera.createConstrainedHighSpeedCaptureSession(
                Collections.singletonList(surface),
                new CameraCaptureSession.StateCallback() {
                    @Override
                    public void onConfigured(CameraCaptureSession session) {
                        captureSession = session;
                        try {
                            CameraConstrainedHighSpeedCaptureSession hsSession =
                                (CameraConstrainedHighSpeedCaptureSession) session;
                            CaptureRequest.Builder reqBuilder = camera.createCaptureRequest(CameraDevice.TEMPLATE_RECORD);
                            reqBuilder.addTarget(surface);
                            reqBuilder.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, finalRange);
                            applyZeroLatencyIspFlags(reqBuilder, chars);
                            List<CaptureRequest> burst = hsSession.createHighSpeedRequestList(reqBuilder.build());
                            hsSession.setRepeatingBurst(burst, null, bgHandler);
                            if (statusCallback != null) {
                                statusCallback.onCameraOpened(
                                    cameraId,
                                    buildCameraLabel(cameraId) + " · 120fps " + finalSize.getHeight() + "p",
                                    sensorOrientation,
                                    isFront,
                                    realtimeClock,
                                    120
                                );
                            }
                        } catch (Exception e) {
                            Log.w(TAG, "120fps burst failed, falling back to 60fps", e);
                            startStandardLowLatencySession(camera, cameraId, chars, surfaceTexture, sensorOrientation, isFront, realtimeClock);
                        }
                    }

                    @Override
                    public void onConfigureFailed(CameraCaptureSession session) {
                        startStandardLowLatencySession(camera, cameraId, chars, surfaceTexture, sensorOrientation, isFront, realtimeClock);
                    }
                },
                bgHandler
            );
            return true;
        } catch (Exception e) {
            Log.w(TAG, "High-speed 120fps unavailable", e);
            return false;
        }
    }

    @SuppressWarnings("deprecation")
    private void startStandardLowLatencySession(
        CameraDevice camera,
        String cameraId,
        CameraCharacteristics chars,
        SurfaceTexture surfaceTexture,
        int sensorOrientation,
        boolean isFront,
        boolean realtimeClock
    ) {
        try {
            Size previewSize = chooseLowLatencyPreviewSize(chars);
            surfaceTexture.setDefaultBufferSize(previewSize.getWidth(), previewSize.getHeight());
            Surface surface = new Surface(surfaceTexture);

            CaptureRequest.Builder reqBuilder = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
            reqBuilder.addTarget(surface);
            applyZeroLatencyIspFlags(reqBuilder, chars);

            // Prefer FIXED [60, 60] FPS (or [120, 120]) so auto-exposure never drops to 30fps indoors!
            Range<Integer>[] fpsRanges = chars.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES);
            Range<Integer> bestRange = null;
            int targetFps = 60;
            if (fpsRanges != null && fpsRanges.length > 0) {
                int bestScore = -1;
                for (Range<Integer> r : fpsRanges) {
                    if (r.getUpper() > 120) continue;
                    // Heavily reward fixed high-FPS ranges where lower == upper >= 60
                    int fixedBonus = (r.getLower().equals(r.getUpper()) && r.getUpper() >= 60) ? 50000 : 0;
                    int score = fixedBonus + r.getLower() * 200 + r.getUpper() * 100;
                    if (score > bestScore) {
                        bestScore = score;
                        bestRange = r;
                    }
                }
                if (bestRange != null) {
                    reqBuilder.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, bestRange);
                    targetFps = bestRange.getUpper();
                }
            }

            final int finalFps = targetFps;
            final Size finalSize = previewSize;
            camera.createCaptureSession(Collections.singletonList(surface), new CameraCaptureSession.StateCallback() {
                @Override
                public void onConfigured(CameraCaptureSession session) {
                    captureSession = session;
                    try {
                        session.setRepeatingRequest(reqBuilder.build(), null, bgHandler);
                        if (statusCallback != null) {
                            statusCallback.onCameraOpened(
                                cameraId,
                                buildCameraLabel(cameraId) + " · " + finalFps + "fps " + finalSize.getHeight() + "p",
                                sensorOrientation,
                                isFront,
                                realtimeClock,
                                finalFps
                            );
                        }
                    } catch (Exception e) {
                        Log.e(TAG, "setRepeatingRequest failed", e);
                        if (statusCallback != null) statusCallback.onCameraError("Preview failed: " + e.getMessage());
                    }
                }

                @Override
                public void onConfigureFailed(CameraCaptureSession session) {
                    Log.e(TAG, "CaptureSession configure failed");
                    if (statusCallback != null) statusCallback.onCameraError("Camera session config failed");
                }
            }, bgHandler);
        } catch (Exception e) {
            Log.e(TAG, "startStandardLowLatencySession failed", e);
            if (statusCallback != null) statusCallback.onCameraError("Camera setup error: " + e.getMessage());
        }
    }
}
