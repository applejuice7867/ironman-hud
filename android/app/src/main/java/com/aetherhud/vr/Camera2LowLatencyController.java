package com.aetherhud.vr;

import android.content.Context;
import android.graphics.SurfaceTexture;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Range;
import android.view.Surface;
import java.util.Collections;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Low-latency Camera2 controller tuned for Google Cardboard AR passthrough:
 *  - Enumerates all rear/front/ultrawide/telephoto cameras
 *  - Selects highest 60/120fps AE target range
 *  - Disables multi-frame ISP noise reduction, edge enhancement, optical aberration, and OIS
 */
public class Camera2LowLatencyController {

    private final CameraManager cameraManager;
    private HandlerThread bgThread;
    private Handler bgHandler;
    private CameraDevice cameraDevice;
    private CameraCaptureSession captureSession;
    private SurfaceTexture activeSurfaceTexture;
    private String activeCameraId = "0";

    public Camera2LowLatencyController(Context context) {
        this.cameraManager = (CameraManager) context.getSystemService(Context.CAMERA_SERVICE);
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
            for (String id : cameraManager.getCameraIdList()) {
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
                JSONObject obj = new JSONObject();
                obj.put("deviceId", id);
                obj.put("label", facing + " " + lensHint + " (" + focalStr + " · #" + id + ")");
                arr.put(obj);
            }
        } catch (Exception ignored) {}
        return arr.toString();
    }

    public void openCamera(String requestedId, SurfaceTexture surfaceTexture) {
        startThread();
        activeSurfaceTexture = surfaceTexture;
        String chosenId = resolveCameraId(requestedId);
        if (chosenId == null) return;
        activeCameraId = chosenId;

        try {
            if (captureSession != null) captureSession.close();
        } catch (Exception ignored) {}
        try {
            if (cameraDevice != null) cameraDevice.close();
        } catch (Exception ignored) {}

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
                    camera.close();
                    cameraDevice = null;
                }
            }, bgHandler);
        } catch (SecurityException | CameraAccessException ignored) {}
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
            for (String id : ids) {
                if (id.equals(requestedId)) return id;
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

    @SuppressWarnings("deprecation")
    private void createLowLatencyPreviewSession(
        CameraDevice camera,
        String cameraId,
        SurfaceTexture surfaceTexture
    ) {
        try {
            surfaceTexture.setDefaultBufferSize(1280, 720);
            Surface surface = new Surface(surfaceTexture);

            CameraCharacteristics chars = cameraManager.getCameraCharacteristics(cameraId);
            Range<Integer>[] fpsRanges = chars.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES);
            Range<Integer> bestRange = new Range<>(30, 60);
            if (fpsRanges != null) {
                int bestScore = -1;
                for (Range<Integer> r : fpsRanges) {
                    if (r.getUpper() >= 60 && r.getLower() >= 30) {
                        int score = r.getUpper() * 1000 + r.getLower();
                        if (score > bestScore) {
                            bestScore = score;
                            bestRange = r;
                        }
                    }
                }
            }

            CaptureRequest.Builder reqBuilder = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
            reqBuilder.addTarget(surface);
            reqBuilder.set(CaptureRequest.CONTROL_MODE, CaptureRequest.CONTROL_MODE_AUTO);
            reqBuilder.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, bestRange);
            reqBuilder.set(CaptureRequest.NOISE_REDUCTION_MODE, CaptureRequest.NOISE_REDUCTION_MODE_OFF);
            reqBuilder.set(CaptureRequest.EDGE_MODE, CaptureRequest.EDGE_MODE_OFF);
            reqBuilder.set(CaptureRequest.COLOR_CORRECTION_ABERRATION_MODE, CaptureRequest.COLOR_CORRECTION_ABERRATION_MODE_OFF);
            reqBuilder.set(CaptureRequest.HOT_PIXEL_MODE, CaptureRequest.HOT_PIXEL_MODE_OFF);
            reqBuilder.set(CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE, CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE_OFF);

            camera.createCaptureSession(Collections.singletonList(surface), new CameraCaptureSession.StateCallback() {
                @Override
                public void onConfigured(CameraCaptureSession session) {
                    captureSession = session;
                    try {
                        session.setRepeatingRequest(reqBuilder.build(), null, bgHandler);
                    } catch (Exception ignored) {}
                }

                @Override
                public void onConfigureFailed(CameraCaptureSession session) {}
            }, bgHandler);
        } catch (Exception ignored) {}
    }
}
