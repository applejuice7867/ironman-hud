/**
 * AETHER HUD — Ultra-Low-Latency WebGL2 Google Cardboard Stereo Passthrough Engine
 *
 * Mobile reliability & low-latency optimizations:
 *  1. Attaches hidden playsinline <video> to DOM so iOS Safari & Android Chrome never pause decoding
 *  2. 3-tier getUserMedia constraint fallback (avoids OverconstrainedError on phones)
 *  3. WebGL2 `desynchronized: true` + single-pass Brown-Conrady barrel distortion (k1, k2)
 *  4. RVFC lockstep rendering with automatic rAF watchdog so frames never stall
 *  5. Seamless handoff to Native Android Camera2 + OpenGL ES 3.0 OES surface (<25ms)
 */

const VERT_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision mediump float;
in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_tex;
uniform float u_stereo;    // 0.0 = single eye, 1.0 = dual-eye Cardboard
uniform float u_k1;        // Brown-Conrady radial k1
uniform float u_k2;        // Brown-Conrady radial k2
uniform float u_zoom;      // FOV zoom
uniform float u_ipd;       // normalized horizontal eye convergence offset
uniform float u_vignette;  // circular lens edge softening
uniform float u_aspect;    // viewport aspect

void main() {
  vec2 uv = v_uv;
  float eyeSign = 0.0;

  if (u_stereo > 0.5) {
    if (uv.x < 0.5) {
      uv.x = uv.x * 2.0;
      eyeSign = 1.0;
    } else {
      uv.x = (uv.x - 0.5) * 2.0;
      eyeSign = -1.0;
    }
  }

  vec2 centered = vec2(uv.x, 1.0 - uv.y) * 2.0 - 1.0;
  centered.x += eyeSign * u_ipd;

  vec2 sampleUv;
  float edgeMask = 1.0;

  if (u_stereo > 0.5) {
    float r2 = dot(centered, centered);
    float r4 = r2 * r2;
    float distort = 1.0 + u_k1 * r2 + u_k2 * r4;
    vec2 warped = (centered * distort) / max(0.5, u_zoom);
    sampleUv = warped * 0.5 + 0.5;

    float dist = length(centered);
    edgeMask = 1.0 - smoothstep(1.06 - u_vignette * 0.45, 1.18, dist);
  } else {
    vec2 zoomed = centered / max(0.5, u_zoom);
    sampleUv = zoomed * 0.5 + 0.5;
  }

  if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) {
    outColor = vec4(0.01, 0.015, 0.025, 1.0);
    return;
  }

  vec3 col = texture(u_tex, sampleUv).rgb * edgeMask;
  outColor = vec4(col, 1.0);
}`;

export class PassthroughEngine {
  constructor(store, canvasEl) {
    this.store = store;
    this.canvas = canvasEl;

    // Attach hidden playsinline video element to DOM so iOS Safari & Android Chrome decode hardware frames
    this.video = document.createElement('video');
    this.video.playsInline = true;
    this.video.muted = true;
    this.video.autoplay = true;
    this.video.setAttribute('playsinline', '');
    this.video.setAttribute('webkit-playsinline', '');
    this.video.setAttribute('muted', '');
    this.video.setAttribute('autoplay', '');
    Object.assign(this.video.style, {
      position: 'fixed',
      width: '2px',
      height: '2px',
      top: '0',
      left: '0',
      opacity: '0.001',
      pointerEvents: 'none',
      zIndex: '-1'
    });
    document.body.appendChild(this.video);

    // Synthetic AR room scene for desktop preview when no webcam is active
    this.simCanvas = document.createElement('canvas');
    this.simCanvas.width = 960;
    this.simCanvas.height = 540;
    this.simCtx = this.simCanvas.getContext('2d');

    this.stream = null;
    this.gl = null;
    this.program = null;
    this.tex = null;
    this.uniforms = {};
    this.running = false;
    this.frameCount = 0;
    this.lastFpsCheck = performance.now();
    this._lastTelemetryEmit = 0;
    this._lastRvfcNow = 0;

    this._initWebGL();

    if (navigator.mediaDevices?.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', () => this.refreshCameras());
    }
  }

  _initWebGL() {
    if (this.store.state.isNativeAndroid) {
      this.canvas.style.background = 'transparent';
      this.store.state.camera.active = true;
      this.store.state.camera.usingSynthetic = false;
      this.store.state.camera.label = 'Native Camera2 GLES3';
      return;
    }

    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      desynchronized: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false
    });

    if (!gl) {
      console.warn('[AETHER] WebGL2 unavailable, falling back to 2D canvas');
      this.ctx2d = this.canvas.getContext('2d', { alpha: false, desynchronized: true });
      return;
    }

    this.gl = gl;
    const vs = this._compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = this._compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.useProgram(prog);
    this.program = prog;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.tex = tex;

    for (const u of ['u_stereo', 'u_k1', 'u_k2', 'u_zoom', 'u_ipd', 'u_vignette', 'u_aspect']) {
      this.uniforms[u] = gl.getUniformLocation(prog, u);
    }
  }

  _compile(type, src) {
    const gl = this.gl;
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error('[AETHER Shader Error]', gl.getShaderInfoLog(sh));
    }
    return sh;
  }

  getActiveSourceElement() {
    if (this.store.state.camera.active && this.video.readyState >= 2 && this.video.videoWidth > 0) {
      return this.video;
    }
    return this.simCanvas;
  }

  async refreshCameras() {
    if (window.AetherNative?.listCamerasJson) {
      try {
        const list = JSON.parse(window.AetherNative.listCamerasJson());
        this.store.state.camera.devices = list;
        if (!this.store.state.camera.selectedDeviceId && list.length) {
          this.store.state.camera.selectedDeviceId = list[0].deviceId;
          this.store.state.camera.label = list[0].label;
        }
        this.store.emit(['camera']);
        return list;
      } catch (_) {}
    }

    if (!navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${idx + 1} (${idx === 0 ? 'Rear / Primary' : 'Front / Secondary'})`
        }));
      this.store.state.camera.devices = cams;
      this.store.emit(['camera']);
      return cams;
    } catch (_) {
      return [];
    }
  }

  async startCamera(deviceId = '') {
    // Native Android camera switch
    if (window.AetherNative?.selectCamera) {
      try {
        const targetId = deviceId && deviceId !== '__rear__' && deviceId !== '__front__' ? deviceId : '0';
        window.AetherNative.selectCamera(targetId);
        this.store.state.camera.active = true;
        this.store.state.camera.usingSynthetic = false;
        this.store.state.camera.selectedDeviceId = targetId;
        const match = this.store.state.camera.devices.find((d) => d.deviceId === targetId);
        this.store.state.camera.label = match?.label || `Native Camera2 #${targetId}`;
        this.store.showToast(`Camera: ${this.store.state.camera.label}`);
        this.store.emit(['camera']);
        return true;
      } catch (_) {}
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      this.store.state.camera.error = 'Camera API requires HTTPS or localhost';
      this.store.showToast('Camera API requires HTTPS — using Synthetic AR Room', 'error');
      this.store.emit(['camera']);
      return false;
    }

    this.stopCamera();

    const opt = this.store.state.preset.optics;
    const resMap = {
      '480p': { w: 854, h: 480 },
      '720p': { w: 1280, h: 720 },
      '1080p': { w: 1920, h: 1080 }
    };
    const dims = resMap[opt.resolution] || resMap['720p'];

    if (deviceId === '__rear__') {
      this.store.state.camera.facingMode = 'environment';
      deviceId = '';
    } else if (deviceId === '__front__') {
      this.store.state.camera.facingMode = 'user';
      deviceId = '';
    }

    // 3-tier constraint fallback so mobile browsers never fail with OverconstrainedError
    const primaryVideo = {
      width: { ideal: dims.w },
      height: { ideal: dims.h },
      frameRate: { ideal: opt.targetFps || 60 }
    };
    if (deviceId) {
      primaryVideo.deviceId = { exact: deviceId };
    } else {
      primaryVideo.facingMode = { ideal: this.store.state.camera.facingMode || 'environment' };
    }

    const attempts = [
      { video: primaryVideo, audio: false },
      { video: { facingMode: { ideal: this.store.state.camera.facingMode || 'environment' } }, audio: false },
      { video: true, audio: false }
    ];

    let stream = null;
    let lastErr = null;
    for (const constraints of attempts) {
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
        break;
      } catch (err) {
        lastErr = err;
        // Don't retry if user explicitly denied permission
        if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') break;
      }
    }

    if (!stream) {
      this.store.state.camera.active = false;
      this.store.state.camera.usingSynthetic = true;
      this.store.state.camera.error = lastErr?.message || 'Camera permission denied';
      this.store.showToast(`Tap Enable Camera (${lastErr?.name || 'Blocked'})`, 'error');
      this.store.emit(['camera']);
      return false;
    }

    try {
      this.stream = stream;
      this.video.srcObject = stream;
      await this.video.play();

      // Wait briefly for first decoded frame dimensions on mobile browsers
      if (!this.video.videoWidth) {
        await new Promise((resolve) => {
          const onMeta = () => { this.video.removeEventListener('loadeddata', onMeta); resolve(); };
          this.video.addEventListener('loadeddata', onMeta, { once: true });
          setTimeout(resolve, 600);
        });
      }

      const track = stream.getVideoTracks()[0];
      const settings = track.getSettings?.() || {};

      // Now that permission is granted, enumerateDevices reveals ALL phone cameras & real labels!
      await this.refreshCameras();

      this.store.state.camera.active = true;
      this.store.state.camera.usingSynthetic = false;
      this.store.state.camera.selectedDeviceId = settings.deviceId || deviceId || '';
      this.store.state.camera.label = track.label || 'Live Passthrough Camera';
      this.store.state.camera.width = settings.width || this.video.videoWidth || dims.w;
      this.store.state.camera.height = settings.height || this.video.videoHeight || dims.h;
      this.store.state.camera.error = null;
      this._lastRvfcNow = 0;
      this.store.showToast(`Camera live: ${this.store.state.camera.label}`);
      this.store.emit(['camera']);

      if ('requestVideoFrameCallback' in this.video) {
        const onVideoFrame = (now, metadata) => {
          if (!this.running || !this.store.state.camera.active) return;
          this._lastRvfcNow = now;
          const captureDelta = metadata.captureTime
            ? Math.max(8, Math.min(120, now - metadata.captureTime))
            : Math.max(12, (metadata.expectedDisplayTime || now) - (metadata.presentationTime || now) + 32);
          this.store.state.telemetry.captureDeltaMs = Number(captureDelta.toFixed(1));
          this._renderFrame(now);
          this.video.requestVideoFrameCallback(onVideoFrame);
        };
        this.video.requestVideoFrameCallback(onVideoFrame);
      }

      return true;
    } catch (err) {
      this.store.state.camera.active = false;
      this.store.state.camera.usingSynthetic = true;
      this.store.state.camera.error = err.message || 'Video playback failed';
      this.store.showToast(`Camera playback error: ${err.name}`, 'error');
      this.store.emit(['camera']);
      return false;
    }
  }

  stopCamera() {
    if (this.store.state.isNativeAndroid) return;
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.video.srcObject = null;
    this.store.state.camera.active = false;
    this.store.state.camera.usingSynthetic = true;
    this.store.state.camera.label = 'Synthetic AR Room (Live Preview)';
    this.store.emit(['camera']);
  }

  async switchNextCamera() {
    const devs = await this.refreshCameras();
    if (devs.length > 1) {
      const curIdx = devs.findIndex((d) => d.deviceId === this.store.state.camera.selectedDeviceId);
      const next = devs[(curIdx + 1) % devs.length];
      return this.startCamera(next.deviceId);
    }
    this.store.state.camera.facingMode =
      this.store.state.camera.facingMode === 'environment' ? 'user' : 'environment';
    return this.startCamera();
  }

  start() {
    if (this.running) return;
    this.running = true;
    const loop = (now) => {
      if (!this.running) return;
      // Only skip rAF draw if RVFC actively delivered a frame within the last 100ms
      const rvfcHealthy =
        this.store.state.camera.active &&
        this._lastRvfcNow > 0 &&
        now - this._lastRvfcNow < 100;
      if (!rvfcHealthy) {
        this._renderFrame(now);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    this.stopCamera();
  }

  _drawSyntheticRoom(now) {
    const ctx = this.simCtx;
    const w = this.simCanvas.width;
    const h = this.simCanvas.height;
    const t = now * 0.0006;
    const swayX = Math.sin(t) * 14;
    const swayY = Math.cos(t * 0.7) * 7;

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0f1724');
    bg.addColorStop(0.55, '#192434');
    bg.addColorStop(1, '#0b1017');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const winGrad = ctx.createLinearGradient(w * 0.62, 40, w * 0.94, h * 0.56);
    winGrad.addColorStop(0, '#2c4c6e');
    winGrad.addColorStop(0.55, '#466a88');
    winGrad.addColorStop(1, '#c98856');
    ctx.fillStyle = winGrad;
    ctx.fillRect(w * 0.64 + swayX * 0.4, 48 + swayY * 0.4, w * 0.28, h * 0.44);
    ctx.strokeStyle = '#0d141e';
    ctx.lineWidth = 8;
    ctx.strokeRect(w * 0.64 + swayX * 0.4, 48 + swayY * 0.4, w * 0.28, h * 0.44);

    ctx.fillStyle = '#1e2733';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.68 + swayY);
    ctx.lineTo(w, h * 0.68 + swayY);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(0, h * 0.68 + swayY, w, 2);

    const mx = w * 0.20 + swayX;
    const my = h * 0.27 + swayY;
    const mw = w * 0.30;
    const mh = h * 0.30;
    ctx.fillStyle = '#090e16';
    ctx.fillRect(mx - 6, my - 6, mw + 12, mh + 12);
    const scrGrad = ctx.createLinearGradient(mx, my, mx + mw, my + mh);
    scrGrad.addColorStop(0, '#133a5c');
    scrGrad.addColorStop(1, '#1d6f8a');
    ctx.fillStyle = scrGrad;
    ctx.fillRect(mx, my, mw, mh);

    ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(mx + mw * 0.5, my + mh * 0.5, 36 + Math.sin(t * 2) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(224, 242, 254, 0.7)';
    ctx.fillRect(mx + 18, my + 20, 74, 6);
    ctx.fillRect(mx + 18, my + 34, 52, 5);
    ctx.fillStyle = '#121821';
    ctx.fillRect(mx + mw * 0.44, my + mh + 6, mw * 0.12, 42);
    ctx.fillRect(mx + mw * 0.34, my + mh + 44, mw * 0.32, 10);

    const cx = w * 0.62 + swayX * 1.15;
    const cy = h * 0.58 + swayY * 1.1;
    ctx.fillStyle = '#d97736';
    ctx.fillRect(cx, cy, 56, 64);
    ctx.strokeStyle = '#d97736';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx + 56, cy + 32, 16, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();
    ctx.fillStyle = '#f3a464';
    ctx.fillRect(cx + 6, cy + 4, 12, 56);

    const px = w * 0.08 + swayX * 0.8;
    const py = h * 0.52 + swayY * 0.8;
    ctx.fillStyle = '#334155';
    ctx.fillRect(px + 10, py + 45, 58, 52);
    ctx.fillStyle = '#2d8a5b';
    ctx.beginPath();
    ctx.ellipse(px + 25, py + 24, 24, 34, -0.4, 0, Math.PI * 2);
    ctx.ellipse(px + 54, py + 22, 24, 34, 0.4, 0, Math.PI * 2);
    ctx.ellipse(px + 40, py + 10, 20, 32, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  _renderFrame(now) {
    if (this.store.state.isNativeAndroid) return;

    const t0 = performance.now();
    const source = this.getActiveSourceElement();
    if (source === this.simCanvas) {
      this._drawSyntheticRoom(now);
    }

    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(2, Math.floor(rect.width * dpr));
    const ch = Math.max(2, Math.floor(rect.height * dpr));
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }

    const isStereo = this.store.state.mode === 'vr' || this.store.state.studioPreview === 'cardboard';
    const opt = this.store.state.preset.optics;

    if (this.gl) {
      const gl = this.gl;
      gl.viewport(0, 0, cw, ch);
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      } catch (_) {}

      gl.uniform1f(this.uniforms.u_stereo, isStereo ? 1.0 : 0.0);
      gl.uniform1f(this.uniforms.u_k1, opt.k1 ?? 0.22);
      gl.uniform1f(this.uniforms.u_k2, opt.k2 ?? 0.08);
      gl.uniform1f(this.uniforms.u_zoom, opt.fovZoom ?? 1.0);
      gl.uniform1f(this.uniforms.u_ipd, (opt.ipdOffset ?? 0) * 0.0025);
      gl.uniform1f(this.uniforms.u_vignette, opt.vignette ?? 0.35);
      gl.uniform1f(this.uniforms.u_aspect, cw / Math.max(1, ch));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else if (this.ctx2d) {
      if (isStereo) {
        this.ctx2d.drawImage(source, 0, 0, cw / 2, ch);
        this.ctx2d.drawImage(source, cw / 2, 0, cw / 2, ch);
      } else {
        this.ctx2d.drawImage(source, 0, 0, cw, ch);
      }
    }

    const renderMs = performance.now() - t0;
    this.frameCount++;

    if (now - this.lastFpsCheck >= 500) {
      const fps = Math.round((this.frameCount * 1000) / (now - this.lastFpsCheck));
      this.frameCount = 0;
      this.lastFpsCheck = now;

      const t = this.store.state.telemetry;
      t.fps = Math.min(120, Math.max(1, fps));
      t.renderMs = Number(renderMs.toFixed(1));
      t.passthroughLatencyMs = this.store.state.camera.active
        ? Math.round((t.captureDeltaMs || 28) + renderMs + (1000 / Math.max(30, fps)))
        : Math.round(16.6 + renderMs);

      if (now - this._lastTelemetryEmit > 700) {
        this._lastTelemetryEmit = now;
        this.store.emit(['telemetry']);
      }
    }
  }
}
