package com.aetherhud.vr;

import android.graphics.Bitmap;
import android.graphics.SurfaceTexture;
import android.opengl.GLES11Ext;
import android.opengl.GLES20;
import android.opengl.GLSurfaceView;
import android.opengl.Matrix;
import android.os.SystemClock;
import android.util.Base64;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.microedition.khronos.egl.EGLConfig;
import javax.microedition.khronos.opengles.GL10;

/**
 * Universal zero-copy OpenGL ES 2.0 dual-eye Google Cardboard passthrough renderer
 * with an ultra-lightweight offscreen 192x108 FBO vision tap (~3Hz) so real
 * on-device object recognition (COCO-SSD / Edge-CV) and Multimodal AI Vision
 * analyze live Camera2 frames without slowing down the 60/120fps stereo pass.
 */
public class CardboardGLRenderer implements GLSurfaceView.Renderer {

    private static final String TAG = "AetherGL";
    private static final int VISION_W = 192;
    private static final int VISION_H = 108;

    public interface SurfaceReadyCallback {
        void onSurfaceReady(SurfaceTexture surfaceTexture);
    }

    public interface TelemetryCallback {
        void onTelemetry(double latencyMs, double fps);
    }

    public interface VisionFrameCallback {
        void onVisionFrameJpeg(String base64Jpeg);
    }

    public volatile float k1 = 0.22f;
    public volatile float k2 = 0.08f;
    public volatile float ipdOffset = 0.0f;
    public volatile float fovZoom = 1.0f;
    public volatile float vignette = 0.35f;

    public volatile int displayRotationDeg = 90;
    public volatile int sensorOrientationDeg = 90;
    public volatile boolean isFrontCamera = false;
    public volatile boolean realtimeTimestampClock = true;
    public volatile int manualRotationOffsetDeg = 0;

    public volatile boolean visionCaptureEnabled = true;
    public volatile boolean captureSingleSnapshotNow = false;

    private final SurfaceReadyCallback surfaceReadyCallback;
    private final TelemetryCallback telemetryCallback;
    private VisionFrameCallback visionFrameCallback = null;
    private Runnable onFrameAvailableNotify = null;

    public void setOnFrameAvailableNotify(Runnable r) {
        this.onFrameAvailableNotify = r;
    }

    public void setVisionFrameCallback(VisionFrameCallback cb) {
        this.visionFrameCallback = cb;
    }

    private int program = 0;
    private int visionProgram = 0;
    private int oesTextureId = 0;
    private int visionFboId = 0;
    private int visionTexId = 0;
    private int screenW = 1280;
    private int screenH = 720;

    private SurfaceTexture surfaceTexture = null;
    private final AtomicBoolean frameAvailable = new AtomicBoolean(false);
    private final AtomicBoolean visionEncodingBusy = new AtomicBoolean(false);
    private final float[] texMatrix = new float[16];
    private final ExecutorService visionExecutor = Executors.newSingleThreadExecutor();
    private final ByteBuffer visionPixelBuf = ByteBuffer.allocateDirect(VISION_W * VISION_H * 4).order(ByteOrder.nativeOrder());
    private long lastVisionCaptureMs = 0L;

    // Main stereo shader uniforms
    private int uCamTexLoc = -1;
    private int uTexMatrixLoc = -1;
    private int uK1Loc = -1;
    private int uK2Loc = -1;
    private int uIpdLoc = -1;
    private int uZoomLoc = -1;
    private int uVignetteLoc = -1;
    private int uCosRotLoc = -1;
    private int uSinRotLoc = -1;
    private int uMirrorXLoc = -1;
    private int aPosLoc = -1;

    // Vision FBO single-eye upright shader uniforms
    private int vCamTexLoc = -1;
    private int vTexMatrixLoc = -1;
    private int vCosRotLoc = -1;
    private int vSinRotLoc = -1;
    private int vMirrorXLoc = -1;
    private int vPosLoc = -1;

    private int frameCounter = 0;
    private long lastTelemetryNs = SystemClock.elapsedRealtimeNanos();
    private final FloatBuffer quadBuffer;

    private static final String VERTEX_SHADER =
        "attribute vec2 aPos;\n"
        + "varying vec2 vUv;\n"
        + "void main() {\n"
        + "    vUv = aPos * 0.5 + 0.5;\n"
        + "    gl_Position = vec4(aPos, 0.0, 1.0);\n"
        + "}\n";

    private static final String FRAGMENT_SHADER =
        "#extension GL_OES_EGL_image_external : require\n"
        + "precision mediump float;\n"
        + "varying vec2 vUv;\n"
        + "uniform samplerExternalOES uCamTex;\n"
        + "uniform mat4 uTexMatrix;\n"
        + "uniform float uK1;\n"
        + "uniform float uK2;\n"
        + "uniform float uIpd;\n"
        + "uniform float uZoom;\n"
        + "uniform float uVignette;\n"
        + "uniform float uCosRot;\n"
        + "uniform float uSinRot;\n"
        + "uniform float uMirrorX;\n"
        + "void main() {\n"
        + "    vec2 uv = vUv;\n"
        + "    float eyeSign = 1.0;\n"
        + "    if (uv.x < 0.5) {\n"
        + "        uv.x = uv.x * 2.0;\n"
        + "        eyeSign = 1.0;\n"
        + "    } else {\n"
        + "        uv.x = (uv.x - 0.5) * 2.0;\n"
        + "        eyeSign = -1.0;\n"
        + "    }\n"
        + "    vec2 centered = uv * 2.0 - 1.0;\n"
        + "    centered.x += eyeSign * uIpd;\n"
        + "    float r2 = dot(centered, centered);\n"
        + "    float r4 = r2 * r2;\n"
        + "    float distort = 1.0 + uK1 * r2 + uK2 * r4;\n"
        + "    vec2 warped = (centered * distort) / max(0.5, uZoom);\n"
        + "    if (uMirrorX > 0.5) {\n"
        + "        warped.x = -warped.x;\n"
        + "    }\n"
        + "    vec2 rotated = vec2(\n"
        + "        warped.x * uCosRot + warped.y * uSinRot,\n"
        + "       -warped.x * uSinRot + warped.y * uCosRot\n"
        + "    );\n"
        + "    vec2 sampleUv = rotated * 0.5 + 0.5;\n"
        + "    if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) {\n"
        + "        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);\n"
        + "        return;\n"
        + "    }\n"
        + "    vec2 transformedUv = (uTexMatrix * vec4(sampleUv, 0.0, 1.0)).xy;\n"
        + "    float dist = length(centered);\n"
        + "    float edgeMask = 1.0 - smoothstep(1.06 - uVignette * 0.45, 1.18, dist);\n"
        + "    vec3 color = texture2D(uCamTex, transformedUv).rgb * edgeMask;\n"
        + "    gl_FragColor = vec4(color, 1.0);\n"
        + "}\n";

    // Clean upright single-eye shader for lightweight 192x108 Vision & AI FBO capture
    private static final String VISION_FRAG_SHADER =
        "#extension GL_OES_EGL_image_external : require\n"
        + "precision mediump float;\n"
        + "varying vec2 vUv;\n"
        + "uniform samplerExternalOES uCamTex;\n"
        + "uniform mat4 uTexMatrix;\n"
        + "uniform float uCosRot;\n"
        + "uniform float uSinRot;\n"
        + "uniform float uMirrorX;\n"
        + "void main() {\n"
        + "    vec2 centered = vec2(vUv.x, 1.0 - vUv.y) * 2.0 - 1.0;\n"
        + "    if (uMirrorX > 0.5) centered.x = -centered.x;\n"
        + "    vec2 rotated = vec2(\n"
        + "        centered.x * uCosRot + centered.y * uSinRot,\n"
        + "       -centered.x * uSinRot + centered.y * uCosRot\n"
        + "    );\n"
        + "    vec2 sampleUv = clamp(rotated * 0.5 + 0.5, 0.0, 1.0);\n"
        + "    vec2 transformedUv = (uTexMatrix * vec4(sampleUv, 0.0, 1.0)).xy;\n"
        + "    gl_FragColor = vec4(texture2D(uCamTex, transformedUv).rgb, 1.0);\n"
        + "}\n";

    public CardboardGLRenderer(SurfaceReadyCallback surfaceReadyCallback, TelemetryCallback telemetryCallback) {
        this.surfaceReadyCallback = surfaceReadyCallback;
        this.telemetryCallback = telemetryCallback;
        Matrix.setIdentityM(this.texMatrix, 0);
        this.quadBuffer = ByteBuffer.allocateDirect(8 * 4)
            .order(ByteOrder.nativeOrder())
            .asFloatBuffer();
        this.quadBuffer.put(new float[]{-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f});
        this.quadBuffer.position(0);
    }

    @Override
    public void onSurfaceCreated(GL10 gl, EGLConfig config) {
        GLES20.glClearColor(0f, 0f, 0f, 1f);
        GLES20.glDisable(GLES20.GL_DEPTH_TEST);
        GLES20.glDisable(GLES20.GL_CULL_FACE);

        int[] textures = new int[1];
        GLES20.glGenTextures(1, textures, 0);
        oesTextureId = textures[0];
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, oesTextureId);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE);

        program = buildProgram(VERTEX_SHADER, FRAGMENT_SHADER);
        uCamTexLoc = GLES20.glGetUniformLocation(program, "uCamTex");
        uTexMatrixLoc = GLES20.glGetUniformLocation(program, "uTexMatrix");
        uK1Loc = GLES20.glGetUniformLocation(program, "uK1");
        uK2Loc = GLES20.glGetUniformLocation(program, "uK2");
        uIpdLoc = GLES20.glGetUniformLocation(program, "uIpd");
        uZoomLoc = GLES20.glGetUniformLocation(program, "uZoom");
        uVignetteLoc = GLES20.glGetUniformLocation(program, "uVignette");
        uCosRotLoc = GLES20.glGetUniformLocation(program, "uCosRot");
        uSinRotLoc = GLES20.glGetUniformLocation(program, "uSinRot");
        uMirrorXLoc = GLES20.glGetUniformLocation(program, "uMirrorX");
        aPosLoc = GLES20.glGetAttribLocation(program, "aPos");

        // Setup lightweight 192x108 FBO for live Vision & AI camera frame analysis
        visionProgram = buildProgram(VERTEX_SHADER, VISION_FRAG_SHADER);
        vCamTexLoc = GLES20.glGetUniformLocation(visionProgram, "uCamTex");
        vTexMatrixLoc = GLES20.glGetUniformLocation(visionProgram, "uTexMatrix");
        vCosRotLoc = GLES20.glGetUniformLocation(visionProgram, "uCosRot");
        vSinRotLoc = GLES20.glGetUniformLocation(visionProgram, "uSinRot");
        vMirrorXLoc = GLES20.glGetUniformLocation(visionProgram, "uMirrorX");
        vPosLoc = GLES20.glGetAttribLocation(visionProgram, "aPos");

        int[] fboIds = new int[1];
        int[] fboTexIds = new int[1];
        GLES20.glGenFramebuffers(1, fboIds, 0);
        GLES20.glGenTextures(1, fboTexIds, 0);
        visionFboId = fboIds[0];
        visionTexId = fboTexIds[0];
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, visionTexId);
        GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, VISION_W, VISION_H, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null);
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR);
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR);
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, visionFboId);
        GLES20.glFramebufferTexture2D(GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0, GLES20.GL_TEXTURE_2D, visionTexId, 0);
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0);

        SurfaceTexture st = new SurfaceTexture(oesTextureId);
        st.setOnFrameAvailableListener(unused -> {
            frameAvailable.set(true);
            Runnable cb = onFrameAvailableNotify;
            if (cb != null) cb.run();
        });
        surfaceTexture = st;
        if (surfaceReadyCallback != null) {
            surfaceReadyCallback.onSurfaceReady(st);
        }
    }

    @Override
    public void onSurfaceChanged(GL10 gl, int width, int height) {
        screenW = Math.max(1, width);
        screenH = Math.max(1, height);
        GLES20.glViewport(0, 0, screenW, screenH);
    }

    @Override
    public void onDrawFrame(GL10 gl) {
        SurfaceTexture st = surfaceTexture;
        if (st == null || program == 0) return;

        if (frameAvailable.compareAndSet(true, false)) {
            try {
                st.updateTexImage();
                st.getTransformMatrix(texMatrix);
            } catch (Exception e) {
                Log.w(TAG, "updateTexImage failed", e);
            }
        }

        boolean halTransposed = Math.abs(texMatrix[1]) > Math.abs(texMatrix[0]);
        int autoRotDeg;
        if (halTransposed) {
            autoRotDeg = displayRotationDeg;
        } else {
            autoRotDeg = isFrontCamera
                ? (displayRotationDeg + sensorOrientationDeg) % 360
                : (displayRotationDeg - sensorOrientationDeg + 360) % 360;
        }
        int totalRotDeg = (autoRotDeg + manualRotationOffsetDeg + 360) % 360;
        double rad = Math.toRadians(totalRotDeg);
        float cosRot = (float) Math.cos(rad);
        float sinRot = (float) Math.sin(rad);

        // 1. Primary Stereo Cardboard Passthrough Draw (<1ms GPU)
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0);
        GLES20.glViewport(0, 0, screenW, screenH);
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT);
        GLES20.glUseProgram(program);

        GLES20.glActiveTexture(GLES20.GL_TEXTURE0);
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, oesTextureId);
        GLES20.glUniform1i(uCamTexLoc, 0);

        GLES20.glUniformMatrix4fv(uTexMatrixLoc, 1, false, texMatrix, 0);
        GLES20.glUniform1f(uK1Loc, k1);
        GLES20.glUniform1f(uK2Loc, k2);
        GLES20.glUniform1f(uIpdLoc, ipdOffset * 0.0025f);
        GLES20.glUniform1f(uZoomLoc, fovZoom);
        GLES20.glUniform1f(uVignetteLoc, vignette);
        GLES20.glUniform1f(uCosRotLoc, cosRot);
        GLES20.glUniform1f(uSinRotLoc, sinRot);
        GLES20.glUniform1f(uMirrorXLoc, isFrontCamera ? 1.0f : 0.0f);

        GLES20.glEnableVertexAttribArray(aPosLoc);
        GLES20.glVertexAttribPointer(aPosLoc, 2, GLES20.GL_FLOAT, false, 0, quadBuffer);
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4);

        // 2. Throttled ~3Hz lightweight 192x108 FBO readback for live Object Recognition & AI Vision
        long nowMs = SystemClock.elapsedRealtime();
        boolean shouldTapVision = visionFrameCallback != null
            && visionProgram != 0
            && visionFboId != 0
            && (captureSingleSnapshotNow || (visionCaptureEnabled && nowMs - lastVisionCaptureMs >= 330L))
            && visionEncodingBusy.compareAndSet(false, true);

        if (shouldTapVision) {
            captureSingleSnapshotNow = false;
            lastVisionCaptureMs = nowMs;
            captureVisionFrameOffscreen(cosRot, sinRot);
        }

        // 3. Latency & FPS telemetry
        frameCounter++;
        long nowNs = realtimeTimestampClock ? SystemClock.elapsedRealtimeNanos() : System.nanoTime();
        long elapsedNs = nowNs - lastTelemetryNs;
        if (elapsedNs >= 650_000_000L) {
            double fps = (frameCounter * 1_000_000_000.0) / elapsedNs;
            long sensorTs = st.getTimestamp();
            double latencyMs = (1000.0 / Math.max(30.0, fps)) + 8.0;
            if (sensorTs > 0L && nowNs > sensorTs) {
                double raw = (nowNs - sensorTs) / 1_000_000.0;
                if (raw > 2.0 && raw < 250.0) {
                    latencyMs = raw;
                }
            }
            frameCounter = 0;
            lastTelemetryNs = nowNs;
            if (telemetryCallback != null) {
                telemetryCallback.onTelemetry(latencyMs, fps);
            }
        }
    }

    private void captureVisionFrameOffscreen(float cosRot, float sinRot) {
        try {
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, visionFboId);
            GLES20.glViewport(0, 0, VISION_W, VISION_H);
            GLES20.glUseProgram(visionProgram);
            GLES20.glActiveTexture(GLES20.GL_TEXTURE0);
            GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, oesTextureId);
            GLES20.glUniform1i(vCamTexLoc, 0);
            GLES20.glUniformMatrix4fv(vTexMatrixLoc, 1, false, texMatrix, 0);
            GLES20.glUniform1f(vCosRotLoc, cosRot);
            GLES20.glUniform1f(vSinRotLoc, sinRot);
            GLES20.glUniform1f(vMirrorXLoc, isFrontCamera ? 1.0f : 0.0f);
            GLES20.glEnableVertexAttribArray(vPosLoc);
            GLES20.glVertexAttribPointer(vPosLoc, 2, GLES20.GL_FLOAT, false, 0, quadBuffer);
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4);

            visionPixelBuf.rewind();
            GLES20.glReadPixels(0, 0, VISION_W, VISION_H, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, visionPixelBuf);
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0);
            GLES20.glViewport(0, 0, screenW, screenH);

            final byte[] copy = new byte[VISION_W * VISION_H * 4];
            visionPixelBuf.rewind();
            visionPixelBuf.get(copy);

            visionExecutor.execute(() -> {
                try {
                    Bitmap bmp = Bitmap.createBitmap(VISION_W, VISION_H, Bitmap.Config.ARGB_8888);
                    bmp.copyPixelsFromBuffer(ByteBuffer.wrap(copy));
                    ByteArrayOutputStream baos = new ByteArrayOutputStream(6144);
                    bmp.compress(Bitmap.CompressFormat.JPEG, 62, baos);
                    bmp.recycle();
                    String b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
                    VisionFrameCallback cb = visionFrameCallback;
                    if (cb != null) cb.onVisionFrameJpeg(b64);
                } catch (Exception e) {
                    Log.w(TAG, "Vision JPEG encode error", e);
                } finally {
                    visionEncodingBusy.set(false);
                }
            });
        } catch (Exception e) {
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0);
            GLES20.glViewport(0, 0, screenW, screenH);
            visionEncodingBusy.set(false);
        }
    }

    private int buildProgram(String vsSrc, String fsSrc) {
        int vs = compileShader(GLES20.GL_VERTEX_SHADER, vsSrc);
        int fs = compileShader(GLES20.GL_FRAGMENT_SHADER, fsSrc);
        int prog = GLES20.glCreateProgram();
        GLES20.glAttachShader(prog, vs);
        GLES20.glAttachShader(prog, fs);
        GLES20.glLinkProgram(prog);
        int[] linkStatus = new int[1];
        GLES20.glGetProgramiv(prog, GLES20.GL_LINK_STATUS, linkStatus, 0);
        if (linkStatus[0] == 0) {
            Log.e(TAG, "Program link error: " + GLES20.glGetProgramInfoLog(prog));
            GLES20.glDeleteProgram(prog);
            return 0;
        }
        return prog;
    }

    private int compileShader(int type, String src) {
        int shader = GLES20.glCreateShader(type);
        GLES20.glShaderSource(shader, src);
        GLES20.glCompileShader(shader);
        int[] compiled = new int[1];
        GLES20.glGetShaderiv(shader, GLES20.GL_COMPILE_STATUS, compiled, 0);
        if (compiled[0] == 0) {
            Log.e(TAG, "Shader compile error: " + GLES20.glGetShaderInfoLog(shader));
        }
        return shader;
    }
}
