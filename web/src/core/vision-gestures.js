/**
 * AETHER HUD — Real-Time Image Recognition & Low-Latency Optical-Flow Gesture Engine
 *
 * Runs at <3ms per analysis frame on downscaled video/scene frames so it never
 * blocks the WebGL2 passthrough render loop. Also supports optional live
 * TensorFlow.js COCO-SSD neural object detection when enabled by the user.
 */

export class VisionGestureEngine {
  constructor(store, getSourceElement, overlayCanvas) {
    this.store = store;
    this.getSource = getSourceElement;
    this.overlayCanvas = overlayCanvas;
    this.overlayCtx = overlayCanvas.getContext('2d');

    // Tiny offscreen analysis buffers for <3ms CPU overhead
    this.workCanvas = document.createElement('canvas');
    this.workCanvas.width = 96;
    this.workCanvas.height = 54;
    this.workCtx = this.workCanvas.getContext('2d', { willReadFrequently: true });

    // Live camera frame canvas fed by Native Android CardboardGLRenderer (~3Hz 192x108 FBO)
    this.nativeFrameCanvas = document.createElement('canvas');
    this.nativeFrameCanvas.width = 192;
    this.nativeFrameCanvas.height = 108;
    this.nativeFrameCtx = this.nativeFrameCanvas.getContext('2d');
    this.nativeFrameImg = new Image();
    this.hasNativeFrame = false;
    this.latestNativeDataUrl = null;
    this.nativeFrameImg.onload = () => {
      this.nativeFrameCtx.drawImage(this.nativeFrameImg, 0, 0, 192, 108);
      this.hasNativeFrame = true;
      this._processSourceFrame(this.nativeFrameCanvas, performance.now());
    };

    // Snapshot encoder canvas for Multimodal Vision AI (Gemini / OpenAI Vision)
    this.snapCanvas = document.createElement('canvas');
    this.snapCanvas.width = 384;
    this.snapCanvas.height = 216;
    this.snapCtx = this.snapCanvas.getContext('2d');

    this.prevGray = null;
    this.cocoModel = null;
    this.lastVisionTs = 0;
    this.lastGestureTs = 0;
    this.lastGestureFireTs = 0;
    this.palmHoldFrames = 0;
    this.fistHoldFrames = 0;
    this.running = false;
    this._raf = null;
    this._gestureBannerTimer = null;
  }

  ingestNativeFrame(dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string') return;
    this.latestNativeDataUrl = dataUrl;
    this.nativeFrameImg.src = dataUrl;
  }

  captureSnapshotDataUrl() {
    if (this.store.state.isNativeAndroid && this.latestNativeDataUrl) {
      return this.latestNativeDataUrl;
    }
    const src = this.getSource?.();
    if (!src) return null;
    try {
      if (src instanceof HTMLVideoElement && src.readyState >= 2 && src.videoWidth > 0) {
        this.snapCtx.drawImage(src, 0, 0, this.snapCanvas.width, this.snapCanvas.height);
        return this.snapCanvas.toDataURL('image/jpeg', 0.72);
      }
      if (src instanceof HTMLCanvasElement && src.width > 0) {
        this.snapCtx.drawImage(src, 0, 0, this.snapCanvas.width, this.snapCanvas.height);
        return this.snapCanvas.toDataURL('image/jpeg', 0.72);
      }
    } catch (_) {}
    return null;
  }

  start() {
    if (this.running) return;
    this.running = true;
    const loop = (ts) => {
      if (!this.running) return;
      this.tick(ts);
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
  }

  async enableNeuralModel() {
    if (this.cocoModel) {
      this.store.state.vision.neuralReady = true;
      this.store.state.vision.engineLoaded = 'TFJS COCO-SSD (80 classes)';
      this.store.emit(['vision']);
      return true;
    }
    if (this.store.state.vision.neuralLoading) return false;
    this.store.state.vision.neuralLoading = true;
    this.store.state.vision.engineLoaded = 'Loading COCO-SSD Neural Net...';
    this.store.emit(['vision']);

    try {
      await this._loadScript('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js');
      await this._loadScript('https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js');
      if (window.cocoSsd) {
        this.cocoModel = await window.cocoSsd.load({ base: 'lite_mobilenet_v2' });
        this.store.state.vision.neuralReady = true;
        this.store.state.vision.neuralLoading = false;
        this.store.state.vision.engineLoaded = 'TFJS COCO-SSD (80 classes)';
        this.store.showToast('Neural Object Recognition (COCO-SSD 80 classes) active!');
        this.store.emit(['vision']);
        return true;
      }
      throw new Error('COCO-SSD unavailable');
    } catch (err) {
      console.warn('[AETHER Vision] Falling back to Local Edge-CV:', err);
      this.store.state.vision.neuralLoading = false;
      this.store.state.vision.engineLoaded = 'Local Edge-CV (<3ms offline)';
      this.store.showToast('Offline: using fast Local Edge-CV object scanner', 'info');
      this.store.emit(['vision']);
      return false;
    }
  }

  _loadScript(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) return resolve();
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  tick(ts) {
    if (this.store.state.isNativeAndroid) {
      // On Native Android, frame analysis triggers directly inside nativeFrameImg.onload;
      // keep stereo bounding box overlay crisp here!
      this._drawVisionOverlay();
      return;
    }
    const source = this.getSource();
    if (!source) return;
    this._processSourceFrame(source, ts);
  }

  _processSourceFrame(source, ts) {
    const w = this.workCanvas.width;
    const h = this.workCanvas.height;

    let drew = false;
    try {
      if (source instanceof HTMLVideoElement) {
        if (source.readyState >= 2 && source.videoWidth > 0) {
          this.workCtx.drawImage(source, 0, 0, w, h);
          drew = true;
        }
      } else if (source instanceof HTMLCanvasElement && source.width > 0) {
        this.workCtx.drawImage(source, 0, 0, w, h);
        drew = true;
      }
    } catch (_) {
      return;
    }

    if (!drew) return;
    const imgData = this.workCtx.getImageData(0, 0, w, h);

    // 1. Run low-latency Optical-Flow Gesture Tracking when live camera active
    if (this.store.state.gesture.enabled && ts - this.lastGestureTs > 50) {
      this.lastGestureTs = ts;
      this._analyzeGestures(imgData, w, h, ts);
    }

    // 2. Run Vision Recognition (COCO-SSD 80-class Neural Net OR <2ms Local Edge-CV)
    const visionInterval = this.cocoModel ? 280 : 160;
    if (this.store.state.vision.scanning && ts - this.lastVisionTs > visionInterval) {
      this.lastVisionTs = ts;
      const canRunNeural = this.cocoModel && (
        (source instanceof HTMLVideoElement && source.readyState >= 2) ||
        (source === this.nativeFrameCanvas && this.hasNativeFrame)
      );
      if (canRunNeural) {
        this._runNeuralVision(source);
      } else {
        this._runLocalEdgeVision(imgData, w, h);
      }
    }

    // 3. Render target-lock boxes onto overlay canvas
    this._drawVisionOverlay();
  }

  async _runNeuralVision(mediaEl) {
    if (this._neuralBusy) return;
    this._neuralBusy = true;
    try {
      const preds = await this.cocoModel.detect(mediaEl, 6, 0.42);
      const vw = mediaEl.videoWidth || mediaEl.width || 192;
      const vh = mediaEl.videoHeight || mediaEl.height || 108;
      const detections = preds.map((p, idx) => {
        const [bx, by, bw, bh] = p.bbox;
        const normH = bh / vh;
        const estDist = Math.max(0.4, Math.min(9.5, Number((0.65 / Math.max(0.08, normH)).toFixed(1))));
        return {
          id: `nn-${idx}`,
          label: p.class.toUpperCase(),
          confidence: Number(p.score.toFixed(2)),
          x: bx / vw,
          y: by / vh,
          w: bw / vw,
          h: bh / vh,
          distM: estDist,
          color: idx === 0 ? '#38f2ff' : '#ffaa2c'
        };
      });
      this.store.state.vision.detections = detections;
      this.store.state.vision.sceneSummary = detections.length
        ? `COCO-SSD locked ${detections.length} object(s): ${detections.map((d) => d.label).slice(0, 3).join(', ')}`
        : 'Scanning environment · No primary objects locked';
      this.store.emit(['vision']);
    } catch (_) {}
    this._neuralBusy = false;
  }

  /**
   * Real pixel-level salient region & color/edge classifier (<2ms CPU).
   * Works on both real camera feeds and the synthetic AR preview room.
   */
  _runLocalEdgeVision(imgData, w, h) {
    const data = imgData.data;
    const cols = 6;
    const rows = 4;
    const cellW = Math.floor(w / cols);
    const cellH = Math.floor(h / rows);
    const candidates = [];

    let totalLuma = 0;

    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        let edgeSum = 0;
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let skinPixels = 0;
        let count = 0;

        const x0 = gx * cellW;
        const y0 = gy * cellH;
        for (let y = y0 + 1; y < y0 + cellH - 1; y++) {
          for (let x = x0 + 1; x < x0 + cellW - 1; x++) {
            const i = (y * w + x) * 4;
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            const luma = 0.299 * r + 0.587 * g + 0.114 * b;
            totalLuma += luma;

            const iRight = (y * w + (x + 1)) * 4;
            const lRight = 0.299 * data[iRight] + 0.587 * data[iRight + 1] + 0.114 * data[iRight + 2];
            const iDown = ((y + 1) * w + x) * 4;
            const lDown = 0.299 * data[iDown] + 0.587 * data[iDown + 1] + 0.114 * data[iDown + 2];
            edgeSum += Math.abs(luma - lRight) + Math.abs(luma - lDown);

            rSum += r;
            gSum += g;
            bSum += b;
            if (r > 95 && g > 40 && b > 20 && r > g && r > b && Math.abs(r - g) > 15) {
              skinPixels++;
            }
            count++;
          }
        }

        if (!count) continue;
        const edgeScore = edgeSum / count;
        const avgR = rSum / count;
        const avgG = gSum / count;
        const avgB = bSum / count;
        const skinRatio = skinPixels / count;

        if (edgeScore > 14 || skinRatio > 0.22) {
          let label = 'OBJECT';
          let color = '#38e8ff';
          if (skinRatio > 0.26) {
            label = 'PERSON / HAND';
            color = '#34d399';
          } else if (avgB > avgR + 24 && avgB > 110) {
            label = 'DISPLAY / MONITOR';
            color = '#38e8ff';
          } else if (avgR > avgB + 32 && avgG > 90) {
            label = 'WARM OBJECT';
            color = '#ffb347';
          } else if (avgG > avgR + 18 && avgG > avgB + 12) {
            label = 'PLANT / FOLIAGE';
            color = '#4ade80';
          } else if (edgeScore > 34) {
            label = 'STRUCTURAL TARGET';
            color = '#38bdf8';
          } else {
            label = 'SURFACE OBJECT';
            color = '#94a3b8';
          }

          candidates.push({
            gx,
            gy,
            score: edgeScore + skinRatio * 60,
            label,
            color,
            confidence: Math.min(0.97, Math.max(0.52, Number((0.48 + edgeScore / 65).toFixed(2))))
          });
        }
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    const picked = [];
    for (const c of candidates) {
      // Non-maximum suppression between adjacent grid cells
      const overlaps = picked.some((p) => Math.abs(p.gx - c.gx) <= 1 && Math.abs(p.gy - c.gy) <= 1);
      if (!overlaps) picked.push(c);
      if (picked.length >= 3) break;
    }

    const detections = picked.map((c, idx) => ({
      id: `cv-${idx}`,
      label: c.label,
      confidence: c.confidence,
      x: Math.max(0.05, c.gx / cols - 0.02),
      y: Math.max(0.06, c.gy / rows - 0.02),
      w: Math.min(0.32, 1.25 / cols),
      h: Math.min(0.34, 1.2 / rows),
      distM: Number((0.9 + idx * 0.7 + (c.gy * 0.25)).toFixed(1)),
      color: c.color
    }));

    const avgSceneLuma = totalLuma / Math.max(1, w * h);
    const lighting = avgSceneLuma > 135 ? 'Bright' : avgSceneLuma > 70 ? 'Balanced' : 'Low-light';

    this.store.state.vision.detections = detections;
    this.store.state.vision.sceneSummary = detections.length
      ? `${lighting} scene · ${detections.length} locked target(s): ${detections.map((d) => d.label).join(', ')}`
      : `${lighting} environment · Scanning clear field of view`;
    this.store.emit(['vision']);
  }

  /**
   * Low-latency optical-flow + hand-centroid gesture classifier (<2ms).
   * Only auto-triggers gestures when a real physical camera is streaming so
   * the synthetic room animation does not fire false gestures.
   */
  _analyzeGestures(imgData, w, h, ts) {
    const data = imgData.data;
    const gray = new Uint8Array(w * h);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      gray[p] = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    }

    if (!this.prevGray || !this.store.state.camera.active) {
      this.prevGray = gray;
      return;
    }

    let leftMotion = 0;
    let rightMotion = 0;
    let totalMotion = 0;
    let cxSum = 0;
    let cySum = 0;
    let activePixels = 0;

    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        const idx = y * w + x;
        const diff = Math.abs(gray[idx] - this.prevGray[idx]);
        if (diff > 24) {
          totalMotion += diff;
          if (x < w / 2) leftMotion += diff;
          else rightMotion += diff;
          cxSum += x;
          cySum += y;
          activePixels++;
        }
      }
    }

    this.prevGray = gray;

    const motionRatio = activePixels / (w * h);
    const g = this.store.state.gesture;
    g.motionEnergy = Math.min(1, Number((motionRatio * 4.5).toFixed(2)));

    if (activePixels > 35) {
      const nx = cxSum / activePixels / w;
      const ny = cySum / activePixels / h;
      const dx = nx - g.handX;
      g.handPresent = true;
      g.handX = g.handX * 0.55 + nx * 0.45;
      g.handY = g.handY * 0.55 + ny * 0.45;

      const cooldownOk = ts - this.lastGestureFireTs > 1300;
      if (cooldownOk) {
        if (dx > 0.14 && motionRatio > 0.06) {
          this.triggerGesture('SWIPE_RIGHT', 0.89);
          this.lastGestureFireTs = ts;
        } else if (dx < -0.14 && motionRatio > 0.06) {
          this.triggerGesture('SWIPE_LEFT', 0.89);
          this.lastGestureFireTs = ts;
        } else if (motionRatio > 0.24 && ny < 0.45) {
          this.palmHoldFrames++;
          if (this.palmHoldFrames >= 5) {
            this.palmHoldFrames = 0;
            this.triggerGesture('OPEN_PALM', 0.84);
            this.lastGestureFireTs = ts;
          }
        } else {
          this.palmHoldFrames = Math.max(0, this.palmHoldFrames - 1);
        }
      }
    } else {
      g.handPresent = false;
      this.palmHoldFrames = 0;
    }

    this.store.emit(['gesture']);
  }

  /**
   * Executes a recognized (or simulated) gesture command across the HUD.
   */
  triggerGesture(gestureName, confidence = 0.96, onAiWake = null) {
    const g = this.store.state.gesture;
    g.lastGesture = gestureName;
    g.lastGestureTime = Date.now();
    g.confidence = confidence;

    let feedback = '';
    const widgets = this.store.state.preset.widgets.filter((w) => w.visible);

    switch (gestureName) {
      case 'PINCH_TAP': {
        if (this.store.state.call.status === 'incoming') {
          this.store.updateCall({ status: 'active', durationSec: 0 });
          feedback = 'PINCH AIR-TAP → Answered Incoming Call';
        } else if (this.store.state.vision.detections.length > 0) {
          const target = this.store.state.vision.detections[0];
          this.store.state.vision.lockedTarget = target;
          this.store.emit(['vision']);
          feedback = `PINCH AIR-TAP → Target Locked: ${target.label}`;
        } else {
          feedback = 'PINCH AIR-TAP → Primary Action';
        }
        break;
      }

      case 'SWIPE_RIGHT': {
        if (widgets.length) {
          this.store.state.focusedWidgetIndex = (this.store.state.focusedWidgetIndex + 1) % widgets.length;
          const focused = widgets[this.store.state.focusedWidgetIndex];
          this.store.selectWidget(focused.id);
          feedback = `SWIPE RIGHT → Focus: ${focused.title}`;
        }
        break;
      }

      case 'SWIPE_LEFT': {
        if (this.store.state.call.status === 'incoming') {
          this.store.updateCall({ status: 'ended' });
          feedback = 'SWIPE LEFT → Declined Call';
        } else if (this.store.state.notifications.length > 0) {
          const top = this.store.state.notifications[0];
          this.store.dismissNotification(top.id);
          feedback = `SWIPE LEFT → Dismissed "${top.title}"`;
        } else if (widgets.length) {
          this.store.state.focusedWidgetIndex = (this.store.state.focusedWidgetIndex - 1 + widgets.length) % widgets.length;
          const focused = widgets[this.store.state.focusedWidgetIndex];
          this.store.selectWidget(focused.id);
          feedback = `SWIPE LEFT → Focus: ${focused.title}`;
        }
        break;
      }

      case 'OPEN_PALM': {
        feedback = 'OPEN PALM HOLD → Waking Built-in AI Assistant';
        if (typeof onAiWake === 'function') onAiWake();
        break;
      }

      case 'FIST_HIDE': {
        this.store.state.hudHiddenByGesture = !this.store.state.hudHiddenByGesture;
        feedback = this.store.state.hudHiddenByGesture
          ? 'FIST GESTURE → Clean Passthrough (HUD Dimmed)'
          : 'FIST GESTURE → HUD Restored';
        this.store.emit(['hudHidden']);
        break;
      }

      case 'PEACE_SCAN': {
        this.store.state.vision.scanning = true;
        const summary = this.store.state.vision.sceneSummary;
        feedback = `PEACE SIGN → Vision Scan: ${summary}`;
        this.store.emit(['vision']);
        break;
      }

      default:
        feedback = `GESTURE → ${gestureName}`;
    }

    this._showGestureBanner(feedback);
    this.store.emit(['gesture']);
    return feedback;
  }

  _showGestureBanner(text) {
    const el = document.getElementById('gesture-banner');
    if (!el) return;
    el.textContent = text;
    el.classList.add('visible');
    clearTimeout(this._gestureBannerTimer);
    this._gestureBannerTimer = setTimeout(() => {
      el.classList.remove('visible');
    }, 2400);
  }

  _drawVisionOverlay() {
    const canvas = this.overlayCanvas;
    const ctx = this.overlayCtx;
    if (!canvas || !ctx) return;

    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(1, Math.floor(rect.width * dpr));
    const ch = Math.max(1, Math.floor(rect.height * dpr));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    ctx.clearRect(0, 0, cw, ch);

    const visionWidget = this.store.state.preset.widgets.find((w) => w.type === 'vision' && w.visible);
    if (!visionWidget || visionWidget.config?.showBoxes === false || this.store.state.hudHiddenByGesture) {
      return;
    }

    const detections = this.store.state.vision.detections || [];
    if (!detections.length) return;

    const isCardboard =
      this.store.state.mode === 'vr' || this.store.state.studioPreview === 'cardboard';
    const opt = this.store.state.preset.optics || {};
    const eyeW = isCardboard ? cw / 2 : cw;
    // Exact optical center IPD shift matching WebGL2 & Android GLES2 shader (u_ipd = ipdOffset * 0.0025)
    // Positive ipdOffset (wider IPD) shifts Left lens center LEFT (-px) and Right lens center RIGHT (+px)
    const ipdShiftPx = isCardboard ? (opt.ipdOffset || 0) * 0.0025 * (eyeW * 0.5) : 0;
    const stereoBase = 5 * (opt.stereoDepth ?? 1.2) * ((opt.ipdMm ?? 64) / 64) * dpr;

    const eyes = isCardboard
      ? [
          { ox: 0, w: eyeW, shift: -ipdShiftPx + stereoBase },
          { ox: eyeW, w: eyeW, shift: ipdShiftPx - stereoBase }
        ]
      : [{ ox: 0, w: cw, shift: 0 }];

    const theme = this.store.state.preset.theme;
    const accent = this.store.state.preset.accent || '#38f2ff';
    const secondary = this.store.state.preset.secondary || '#ffaa2c';

    for (const eye of eyes) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(eye.ox, 0, eye.w, ch);
      ctx.clip();

      for (const d of detections) {
        const bx = eye.ox + d.x * eye.w + eye.shift;
        const by = d.y * ch;
        const bw = d.w * eye.w;
        const bh = d.h * ch;
        const corner = Math.min(14 * dpr, bw * 0.25, bh * 0.25);
        const isLocked = this.store.state.vision.lockedTarget?.id === d.id;
        const stroke = isLocked ? secondary : (theme === 'liquidglass' ? 'rgba(255,255,255,0.85)' : accent);

        ctx.strokeStyle = stroke;
        ctx.lineWidth = (isLocked ? 2.2 : 1.4) * dpr;

        if (theme === 'halo') {
          // UNSC Spartan diamond-tick tactical target box
          const cx = bx + bw / 2;
          const cy = by + bh / 2;
          ctx.beginPath();
          ctx.moveTo(bx + corner, by); ctx.lineTo(bx, by + corner);
          ctx.moveTo(bx + bw - corner, by); ctx.lineTo(bx + bw, by + corner);
          ctx.moveTo(bx + bw, by + bh - corner); ctx.lineTo(bx + bw - corner, by + bh);
          ctx.moveTo(bx, by + bh - corner); ctx.lineTo(bx + corner, by + bh);
          ctx.stroke();
          // Center reticle diamond
          const dr = 5 * dpr;
          ctx.beginPath();
          ctx.moveTo(cx, cy - dr); ctx.lineTo(cx + dr, cy); ctx.lineTo(cx, cy + dr); ctx.lineTo(cx - dr, cy);
          ctx.closePath();
          ctx.stroke();
        } else {
          // Sleek holographic corner brackets
          ctx.beginPath();
          ctx.moveTo(bx, by + corner); ctx.lineTo(bx, by); ctx.lineTo(bx + corner, by);
          ctx.moveTo(bx + bw - corner, by); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw, by + corner);
          ctx.moveTo(bx + bw, by + bh - corner); ctx.lineTo(bx + bw, by + bh); ctx.lineTo(bx + bw - corner, by + bh);
          ctx.moveTo(bx + corner, by + bh); ctx.lineTo(bx, by + bh); ctx.lineTo(bx, by + bh - corner);
          ctx.stroke();
        }

        const labelText = `${d.label} ${Math.round(d.confidence * 100)}% · ${d.distM}m`;
        ctx.font = `600 ${Math.round(9.5 * dpr)}px "JetBrains Mono", monospace`;
        const tw = ctx.measureText(labelText).width;
        ctx.fillStyle = theme === 'halo' ? 'rgba(17, 26, 20, 0.78)' : 'rgba(4, 12, 20, 0.65)';
        ctx.fillRect(bx, Math.max(2, by - 17 * dpr), tw + 10 * dpr, 15 * dpr);
        ctx.fillStyle = stroke;
        ctx.fillText(labelText, bx + 5 * dpr, Math.max(12 * dpr, by - 6 * dpr));
      }

      ctx.restore();
    }
  }
}
