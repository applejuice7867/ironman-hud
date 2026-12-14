package com.aetherhud.vr

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.SurfaceTexture
import android.net.Uri
import android.opengl.GLSurfaceView
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * AETHER HUD Native Android Cardboard VR Host Activity.
 *
 * Architecture for <30ms Glass-to-Glass Passthrough Latency:
 *  Layer 0 (Bottom): GLSurfaceView rendering Camera2 -> SurfaceTexture -> GL_TEXTURE_EXTERNAL_OES
 *                    with Brown-Conrady Cardboard stereo barrel distortion (~18–28ms total latency).
 *  Layer 1 (Top):    Transparent hardware-accelerated WebView rendering the exact same
 *                    customizable AETHER HUD widgets & AETHER1:... text presets from the Web Studio!
 */
class MainActivity : AppCompatActivity() {

    private lateinit var glView: GLSurfaceView
    private lateinit var hudWebView: WebView
    private lateinit var glRenderer: CardboardGLRenderer
    private lateinit var cameraController: Camera2LowLatencyController
    private var pendingSurfaceTexture: SurfaceTexture? = null

    private val prefs by lazy { getSharedPreferences("aether_hud_prefs", Context.MODE_PRIVATE) }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        requestHighestRefreshRate()

        cameraController = Camera2LowLatencyController(this)

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
        }

        // Layer 0: Native OpenGL ES 3.0 Low-Latency Stereo Camera Passthrough
        glView = GLSurfaceView(this).apply {
            setEGLContextClientVersion(3)
            glRenderer = CardboardGLRenderer(
                onSurfaceReady = { st ->
                    pendingSurfaceTexture = st
                    runOnUiThread { tryOpenCamera() }
                },
                onTelemetry = { latencyMs, fps ->
                    runOnUiThread {
                        hudWebView.evaluateJavascript(
                            "window.AetherHudReceive && window.AetherHudReceive.updateNativeLatency(${"%.1f".format(latencyMs)}, ${"%.1f".format(fps)});",
                            null
                        )
                    }
                }
            )
            setRenderer(glRenderer)
            renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
        }
        root.addView(
            glView,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )

        // Layer 1: Transparent Hardware-Accelerated Customizable HUD Overlay
        hudWebView = WebView(this).apply {
            setBackgroundColor(Color.TRANSPARENT)
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            webChromeClient = WebChromeClient()
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                mediaPlaybackRequiresUserGesture = false
                allowFileAccess = true
                cacheMode = WebSettings.LOAD_DEFAULT
            }
            addJavascriptInterface(NativeHudBridge(), "AetherNative")
            loadUrl("file:///android_asset/hud/index.html?mode=vr&native=1")
        }
        root.addView(
            hudWebView,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )

        setContentView(root)
        enableImmersiveFullscreen()

        // Hook live Android notifications straight into the HUD
        HudNotificationListener.onNotificationPostedCallback = { app, title, body ->
            runOnUiThread {
                val jsApp = JSONObject.quote(app)
                val jsTitle = JSONObject.quote(title)
                val jsBody = JSONObject.quote(body)
                hudWebView.evaluateJavascript(
                    "window.AetherHudReceive && window.AetherHudReceive.pushNotification($jsApp, $jsTitle, $jsBody);",
                    null
                )
            }
        }

        if (!hasCameraPermission()) {
            ActivityCompat.requestPermissions(
                this,
                arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO),
                REQ_PERMS
            )
        }
    }

    private fun requestHighestRefreshRate() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val bestMode = display?.supportedModes?.maxByOrNull { it.refreshRate }
            if (bestMode != null) {
                val lp = window.attributes
                lp.preferredDisplayModeId = bestMode.modeId
                window.attributes = lp
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun enableImmersiveFullscreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.insetsController?.let { ctrl ->
                ctrl.hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                ctrl.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    or View.SYSTEM_UI_FLAG_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                )
        }
    }

    private fun hasCameraPermission(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED

    private fun tryOpenCamera() {
        val st = pendingSurfaceTexture ?: return
        if (!hasCameraPermission()) return
        val savedCam = prefs.getString("selected_camera_id", "0") ?: "0"
        cameraController.openCamera(savedCam, st)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_PERMS && hasCameraPermission()) {
            tryOpenCamera()
        }
    }

    override fun onResume() {
        super.onResume()
        glView.onResume()
        enableImmersiveFullscreen()
        tryOpenCamera()
    }

    override fun onPause() {
        cameraController.stop()
        glView.onPause()
        super.onPause()
    }

    /**
     * JS Bridge exposed as window.AetherNative inside the HUD overlay.
     */
    inner class NativeHudBridge {

        @JavascriptInterface
        fun listCamerasJson(): String = cameraController.listCamerasJson()

        @JavascriptInterface
        fun selectCamera(cameraId: String) {
            prefs.edit().putString("selected_camera_id", cameraId).apply()
            runOnUiThread { cameraController.switchCamera(cameraId) }
        }

        @JavascriptInterface
        fun updateOptics(k1: Float, k2: Float, ipdOffset: Float, fovZoom: Float, vignette: Float) {
            glRenderer.k1 = k1
            glRenderer.k2 = k2
            glRenderer.ipdOffset = ipdOffset
            glRenderer.fovZoom = fovZoom
            glRenderer.vignette = vignette
        }

        @JavascriptInterface
        fun getBatteryJson(): String {
            val bm = getSystemService(Context.BATTERY_SERVICE) as BatteryManager
            val level = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
            val charging = bm.isCharging
            return JSONObject().apply {
                put("level", if (level in 0..100) level else 85)
                put("charging", charging)
            }.toString()
        }

        @JavascriptInterface
        fun savePreset(code: String) {
            prefs.edit().putString("saved_preset_code", code).apply()
        }

        @JavascriptInterface
        fun getSavedPreset(): String = prefs.getString("saved_preset_code", "") ?: ""

        @JavascriptInterface
        fun sendSms(recipient: String, message: String) {
            val intent = Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:${Uri.encode(recipient)}")).apply {
                putExtra("sms_body", message)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            try { startActivity(intent) } catch (_: Exception) {}
        }
    }

    companion object {
        private const val REQ_PERMS = 1001
    }
}
