package com.aetherhud.vr;

import android.content.Context;
import android.graphics.SurfaceTexture;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Log;
import android.util.Range;
import android.util.Size;
import android.view.Surface;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Capability-checked low-latency Camera2 controller for Google Cardboard AR passthrough.
 *
 * Queries real supported SurfaceTexture preview sizes, FPS ranges, and ISP modes
 * per-camera so every Android phone (Samsung, Pixel, OnePlus, Xiaomi, etc.) opens
 * reliably with minimal frame buffering.
 */
public class Camera2LowLatencyController {

    private static final String TAG = "AetherCam2";

    public interface StatusCallback {
        void onCameraOpened(String cameraId, String label);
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

    public Camera2LowLatencyController(Context context, StatusCallback statusCallback) {
        this.cameraManager = (CameraManager) context.getSystemService(Context.CAMERA_SERVICE);
        this.statusCallback = statusCallback;
    }

    public String getActiveCameraId() {
        return activeCameraId;
    }

    public void startThread() {
        if (bgThread != null) return;
        bgThread = new HandlerThread("AetherCam2");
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
                    createLowLatencyPreviewSession(camera, chosenId, surfaceTexture);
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

    private Size chooseBestPreviewSize(CameraCharacteristics chars) {
        StreamConfigurationMap map = chars.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
        if (map == null) return new Size(1280, 720);
        Size[] sizes = map.getOutputSizes(SurfaceTexture.class);
        if (sizes == null || sizes.length == 0) return new Size(1280, 720);

        Size best = sizes[0];
        int bestScore = Integer.MAX_VALUE;
        for (Size s : sizes) {
            if (s.getWidth() < 640 || s.getHeight() < 480 || s.getWidth() > 1920) continue;
            // Prefer 1280x720 (or closest 16:9 landscape size)
            int diff = Math.abs(s.getWidth() - 1280) + Math.abs(s.getHeight() - 720) * 2;
            if (diff < bestScore) {
                bestScore = diff;
                best = s;
            }
        }
        return best;
    }

    private boolean supportsIntMode(int[] modes, int target) {
        if (modes == null) return false;
        for (int m : modes) {
            if (m == target) return true;
        }
        return false;
    }

    @SuppressWarnings("deprecation")
    private void createLowLatencyPreviewSession(
        CameraDevice camera,
        String cameraId,
        SurfaceTexture surfaceTexture
    ) {
        try {
            CameraCharacteristics chars = cameraManager.getCameraCharacteristics(cameraId);
            Size previewSize = chooseBestPreviewSize(chars);
            surfaceTexture.setDefaultBufferSize(previewSize.getWidth(), previewSize.getHeight());
            Surface surface = new Surface(surfaceTexture);

            CaptureRequest.Builder reqBuilder = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
            reqBuilder.addTarget(surface);
            reqBuilder.set(CaptureRequest.CONTROL_MODE, CaptureRequest.CONTROL_MODE_AUTO);

            // Pick highest supported FPS range cleanly
            Range<Integer>[] fpsRanges = chars.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES);
            if (fpsRanges != null && fpsRanges.length > 0) {
                Range<Integer> bestRange = null;
                int bestScore = -1;
                for (Range<Integer> r : fpsRanges) {
                    if (r.getUpper() <= 120) {
                        int score = r.getUpper() * 100 + r.getLower();
                        if (score > bestScore) {
                            bestScore = score;
                            bestRange = r;
                        }
                    }
                }
                if (bestRange != null) {
                    reqBuilder.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, bestRange);
                }
            }

            // Only disable optional ISP stages that this camera explicitly supports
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
            if (supportsIntMode(chars.get(CameraCharacteristics.LENS_INFO_AVAILABLE_OPTICAL_STABILIZATION),
                    CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE_OFF)) {
                reqBuilder.set(CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE, CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE_OFF);
            }

            camera.createCaptureSession(Collections.singletonList(surface), new CameraCaptureSession.StateCallback() {
                @Override
                public void onConfigured(CameraCaptureSession session) {
                    captureSession = session;
                    try {
                        session.setRepeatingRequest(reqBuilder.build(), null, bgHandler);
                        if (statusCallback != null) {
                            statusCallback.onCameraOpened(cameraId, buildCameraLabel(cameraId));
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
            Log.e(TAG, "createLowLatencyPreviewSession failed", e);
            if (statusCallback != null) statusCallback.onCameraError("Camera setup error: " + e.getMessage());
        }
    }
}
