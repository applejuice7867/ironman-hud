/**
 * AETHER HUD — 3D Curved Visor Stereo Widget Renderer & Drag/Resize Controller
 *
 * Features:
 *  - True CSS 3D curved helmet-visor projection (automatic cylindrical rotateY/rotateX + translateZ)
 *  - Exact IPD millimeter synchronization matching WebGL2 & Android GLES2 shader lens centers
 *  - Cardboard FOV safe-zone framing so modules stay inside the clear binocular sweet spot
 *  - Smooth 60fps spring-damped head-motion (gyro) & Studio 3D pointer tilt inertia
 *  - Theme-authentic non-blocky visuals & 17 interactive HUD modules (including Map, Compass, Vitals, Weather, Clock, Media)
 */

import { HUD_STYLES, resolveFontFamily } from '../core/presets.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function hexToRgb(hex) {
  const clean = String(hex || '#081520').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(num)) return '8, 21, 32';
  return `${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}`;
}

export function extractYouTubeId(input) {
  const s = (input || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const match = s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
  return match ? match[1] : 'jfKfPfyJRdk';
}

function formatCompassCardinal(deg) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

export class HudWidgetRenderer {
  constructor(store, eyeLeftEl, eyeRightEl, aiEngine, visionEngine, stageEl = null) {
    this.store = store;
    this.stageEl = stageEl || document.getElementById('viewport-stage');
    this.eyes = [
      { id: 'L', el: eyeLeftEl, wrap: eyeLeftEl?.parentElement, sign: 1 },
      { id: 'R', el: eyeRightEl, wrap: eyeRightEl?.parentElement, sign: -1 }
    ];
    this.aiEngine = aiEngine;
    this.visionEngine = visionEngine;
    this.dragState = null;

    // Smooth 3D spring-damped tilt state (driven by gyro on mobile or pointer hover in Studio)
    this.tilt = { curX: 0, curY: 0, targetX: 0, targetY: 0 };
    this._bindGlobalPointerHandlers();
    this._bind3DTiltHover();
    this._startInertiaLoop();
  }

  _bind3DTiltHover() {
    if (!this.stageEl) return;
    this.stageEl.addEventListener('pointermove', (e) => {
      if (this.dragState || this.store.state.mode !== 'studio' || !this.store.state.tiltPreview) {
        this.tilt.targetX = 0;
        this.tilt.targetY = 0;
        return;
      }
      const rect = this.stageEl.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1; // -1..1
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      this.tilt.targetX = Math.max(-1, Math.min(1, nx));
      this.tilt.targetY = Math.max(-1, Math.min(1, ny));
    });
    this.stageEl.addEventListener('pointerleave', () => {
      this.tilt.targetX = 0;
      this.tilt.targetY = 0;
    });
  }

  _startInertiaLoop() {
    const step = (now) => {
      const state = this.store.state;
      const optics = state.preset.optics || {};
      const gyro = state.telemetry.gyro;
      const parallaxStrength = optics.gyroParallax ?? 0.65;

      // Combine gyro (on mobile) or Studio pointer tilt + subtle ambient breathing
      let desiredX = this.tilt.targetX;
      let desiredY = this.tilt.targetY;

      if (gyro?.active) {
        desiredX = Math.max(-1, Math.min(1, (gyro.gamma || 0) / 35));
        desiredY = Math.max(-1, Math.min(1, ((gyro.beta || 45) - 45) / 35));
      } else if (state.mode === 'studio' && !this.dragState && state.tiltPreview && Math.abs(desiredX) < 0.01 && Math.abs(desiredY) < 0.01) {
        // Ultra-subtle ambient 3D hover float so the curved visor immediately feels alive
        desiredX = Math.sin(now * 0.00055) * 0.12;
        desiredY = Math.cos(now * 0.00042) * 0.08;
      }

      if (this.dragState) {
        desiredX = 0;
        desiredY = 0;
      }

      this.tilt.curX += (desiredX - this.tilt.curX) * 0.1;
      this.tilt.curY += (desiredY - this.tilt.curY) * 0.1;

      this._applyEyeTransforms(parallaxStrength);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  _applyEyeTransforms(parallaxStrength) {
    const state = this.store.state;
    const optics = state.preset.optics || {};
    const isCardboard = state.mode === 'vr' || state.studioPreview === 'cardboard';
    const ipdOffset = optics.ipdOffset ?? 0;

    // Smooth head/pointer inertia shifts
    const tx = -this.tilt.curX * 12 * parallaxStrength;
    const ty = -this.tilt.curY * 8 * parallaxStrength;
    const rotY = this.tilt.curX * 4.5 * parallaxStrength;
    const rotX = -this.tilt.curY * 3.2 * parallaxStrength;

    // Auto-scale gently if IPD is extreme so HUD never clips nose bridge or bezel
    const ipdSafety = isCardboard ? Math.max(0.9, 1 - Math.abs(ipdOffset) * 0.0018) : 1;
    const hudScale = isCardboard
      ? (optics.hudScale ?? 0.88) * (optics.fovInset ?? 0.84) * ipdSafety
      : 1;

    for (const eye of this.eyes) {
      if (!eye.el || !eye.wrap) continue;
      if (eye.id === 'R' && !isCardboard) continue;

      const eyeW = eye.wrap.clientWidth || 400;
      // Exact optical center IPD shift matching WebGL2 & Android GLES2 shader (u_ipd = ipdOffset * 0.0025):
      // Positive ipdOffset (wider IPD > 64mm) shifts Left eye LEFT (-px) and Right eye RIGHT (+px)
      const ipdShiftPx = isCardboard ? -eye.sign * (ipdOffset * 0.0025 * (eyeW * 0.5)) : 0;
      const perspOriginX = isCardboard ? (50 + (-eye.sign * ipdOffset * 0.125)).toFixed(2) : '50';

      eye.wrap.style.perspectiveOrigin = `${perspOriginX}% 50%`;
      eye.el.style.transform =
        `translate3d(${(ipdShiftPx + tx).toFixed(1)}px, ${ty.toFixed(1)}px, 0px) ` +
        `rotateY(${rotY.toFixed(2)}deg) rotateX(${rotX.toFixed(2)}deg) ` +
        `scale(${hudScale.toFixed(3)})`;
    }
  }

  render(changedKeys = ['*']) {
    const state = this.store.state;
    const preset = state.preset;
    const isStudio = state.mode === 'studio';
    const isCardboard = state.mode === 'vr' || state.studioPreview === 'cardboard';

    // Update theme-level CSS custom properties on eye containers
    const fontVal = resolveFontFamily(preset.fontId, preset.theme);
    const tintRgb = hexToRgb(preset.surfaceTint || HUD_STYLES[preset.theme]?.surfaceTint || '#041d2e');
    const surfAlpha = preset.surfaceOpacity ?? HUD_STYLES[preset.theme]?.surfaceOpacity ?? 0.2;
    const glow = preset.glowIntensity ?? HUD_STYLES[preset.theme]?.glowIntensity ?? 0.6;
    const visorType = preset.visorOverlay ?? HUD_STYLES[preset.theme]?.visorOverlay ?? 'none';

    for (const eye of this.eyes) {
      if (!eye.el) continue;
      if (eye.id === 'R' && !isCardboard) {
        if (eye.el.childElementCount > 0) eye.el.innerHTML = '';
        continue;
      }

      eye.el.style.setProperty('--hud-accent', preset.accent || '#38f2ff');
      eye.el.style.setProperty('--hud-secondary', preset.secondary || '#ffaa2c');
      eye.el.style.setProperty('--hud-tint-rgb', tintRgb);
      eye.el.style.setProperty('--hud-surf-alpha', String(surfAlpha));
      eye.el.style.setProperty('--hud-glow', String(glow));
      eye.el.style.setProperty('--hud-font', fontVal);
      eye.el.dataset.visor = visorType;

      this._ensureVisorOverlay(eye.el, visorType, preset, isCardboard);
      this._syncEyeWidgets(eye, preset, state, isStudio, isCardboard, changedKeys);
    }

    this._applyEyeTransforms(preset.optics?.gyroParallax ?? 0.65);
  }

  _ensureVisorOverlay(eyeEl, visorType, preset, isCardboard) {
    let overlay = eyeEl.querySelector('.hud-visor-chrome');
    const key = `${visorType}:${preset.accent}:${preset.secondary}:${isCardboard ? 1 : 0}`;
    if (visorType === 'none') {
      if (overlay) overlay.remove();
      return;
    }
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = 'hud-visor-chrome';
      eyeEl.prepend(overlay);
    }
    if (overlay.dataset.key === key) return;
    overlay.dataset.key = key;

    const acc = preset.accent || '#38f2ff';
    const sec = preset.secondary || '#ffaa2c';

    if (visorType === 'ironman') {
      // Curved holographic peripheral optical arcs — unmistakably Iron Man Stark helmet HUD
      overlay.innerHTML = `
        <svg class="visor-svg visor-ironman" viewBox="0 0 1000 560" preserveAspectRatio="none">
          <defs>
            <linearGradient id="imArcGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${acc}" stop-opacity="0.0"/>
              <stop offset="28%" stop-color="${acc}" stop-opacity="0.55"/>
              <stop offset="50%" stop-color="${sec}" stop-opacity="0.45"/>
              <stop offset="72%" stop-color="${acc}" stop-opacity="0.55"/>
              <stop offset="100%" stop-color="${acc}" stop-opacity="0.0"/>
            </linearGradient>
          </defs>
          <!-- Left & right curved holographic brow arcs -->
          <path d="M 68 70 Q 18 280 68 490" fill="none" stroke="url(#imArcGrad)" stroke-width="1.6"/>
          <path d="M 932 70 Q 982 280 932 490" fill="none" stroke="url(#imArcGrad)" stroke-width="1.6"/>
          <path d="M 82 115 Q 42 280 82 445" fill="none" stroke="${acc}" stroke-opacity="0.22" stroke-width="1" stroke-dasharray="6 8"/>
          <path d="M 918 115 Q 958 280 918 445" fill="none" stroke="${acc}" stroke-opacity="0.22" stroke-width="1" stroke-dasharray="6 8"/>
          <!-- Top & bottom curved optical horizon trim -->
          <path d="M 220 18 Q 500 38 780 18" fill="none" stroke="${acc}" stroke-opacity="0.34" stroke-width="1.2"/>
          <path d="M 260 544 Q 500 526 740 544" fill="none" stroke="${sec}" stroke-opacity="0.28" stroke-width="1"/>
        </svg>
      `;
    } else if (visorType === 'halo') {
      // Authentic UNSC MJOLNIR Spartan helmet brow contour + gold hexagonal visor perimeter mesh
      overlay.innerHTML = `
        <div class="visor-halo-hex"></div>
        <svg class="visor-svg visor-halo" viewBox="0 0 1000 560" preserveAspectRatio="none">
          <!-- Spartan angular helmet top visor contour -->
          <path d="M 20 75 L 85 16 L 265 16 L 295 32 L 705 32 L 735 16 L 915 16 L 980 75" fill="none" stroke="${acc}" stroke-opacity="0.55" stroke-width="2"/>
          <!-- Lower chin guard contour -->
          <path d="M 24 480 L 92 544 L 315 544 L 345 528 L 655 528 L 685 544 L 908 544 L 976 480" fill="none" stroke="${acc}" stroke-opacity="0.38" stroke-width="1.6"/>
          <!-- Side UNSC tactical tick marks -->
          <line x1="22" y1="210" x2="36" y2="210" stroke="${sec}" stroke-opacity="0.55" stroke-width="2"/>
          <line x1="22" y1="280" x2="42" y2="280" stroke="${acc}" stroke-opacity="0.7" stroke-width="2.5"/>
          <line x1="22" y1="350" x2="36" y2="350" stroke="${sec}" stroke-opacity="0.55" stroke-width="2"/>
          <line x1="978" y1="210" x2="964" y2="210" stroke="${sec}" stroke-opacity="0.55" stroke-width="2"/>
          <line x1="978" y1="280" x2="958" y2="280" stroke="${acc}" stroke-opacity="0.7" stroke-width="2.5"/>
          <line x1="978" y1="350" x2="964" y2="350" stroke="${sec}" stroke-opacity="0.55" stroke-width="2"/>
        </svg>
      `;
    }
  }

  _syncEyeWidgets(eye, preset, state, isStudio, isCardboard, changedKeys) {
    const activeIds = new Set(preset.widgets.filter((w) => w.visible).map((w) => w.id));

    for (const child of Array.from(eye.el.children)) {
      if (child.classList.contains('hud-visor-chrome')) continue;
      const wid = child.dataset.widgetId;
      if (!activeIds.has(wid)) child.remove();
    }

    const optics = preset.optics || {};
    const curveDeg = optics.visorCurve ?? 22;
    const stereoMult = (optics.stereoDepth ?? 1.3) * ((optics.ipdMm ?? 64) / 64);
    const focusedWidget = preset.widgets.filter((w) => w.visible)[state.focusedWidgetIndex];

    for (const w of preset.widgets) {
      if (!w.visible) continue;

      let node = eye.el.querySelector(`[data-widget-id="${CSS.escape(w.id)}"]`);
      const resolvedStyle = w.style === 'inherit' || !HUD_STYLES[w.style] ? preset.theme : w.style;
      const resolvedFrame =
        w.frameStyle && w.frameStyle !== 'auto'
          ? w.frameStyle
          : (preset.frameStyle || HUD_STYLES[resolvedStyle]?.frameStyle || 'hologram');

      const wantsHeader = w.type !== 'reticle' && w.showHeader !== false;
      const needsShellRebuild =
        !node ||
        node.dataset.widgetType !== w.type ||
        node.dataset.hasHeader !== (wantsHeader ? '1' : '0');

      if (needsShellRebuild) {
        if (node) node.remove();
        node = this._createWidgetShell(w, eye, wantsHeader);
        eye.el.appendChild(node);
      }

      // Compute 3D cylindrical helmet-visor curvature based on widget position relative to FOV center
      const cx = (w.x + w.w * 0.5 - 50) / 50; // -1 (left) .. +1 (right)
      const cy = (w.y + w.h * 0.5 - 50) / 50; // -1 (top) .. +1 (bottom)
      const autoYaw = -cx * curveDeg;
      const autoPitch = cy * (curveDeg * 0.34);
      const totalYaw = autoYaw + (w.yaw || 0);
      const totalPitch = autoPitch + (w.pitch || 0);

      // Wrap outer widgets slightly closer in Z for true concave cylindrical cockpit feel
      const curveZ = (cx * cx * 0.85 + cy * cy * 0.35) * (curveDeg * 1.15);
      const depthZ = (w.z || 0) * 2.2 + curveZ;
      const zShift = isCardboard ? eye.sign * (w.z || 0) * stereoMult * 0.65 : 0;

      node.style.left = `${w.x}%`;
      node.style.top = `${w.y}%`;
      node.style.width = `${w.w}%`;
      node.style.height = `${w.h}%`;
      node.style.opacity = String(Number((w.opacity * (preset.globalOpacity ?? 1)).toFixed(2)));
      node.style.transformOrigin = 'center center';
      node.style.transform =
        `translate3d(${zShift.toFixed(1)}px, 0px, ${depthZ.toFixed(1)}px) ` +
        `rotateY(${totalYaw.toFixed(1)}deg) rotateX(${totalPitch.toFixed(1)}deg) ` +
        `scale(${w.scale ?? 1})`;

      const accent = w.accentColor || preset.accent || HUD_STYLES[resolvedStyle].accent;
      node.style.setProperty('--accent', accent);
      node.style.setProperty('--secondary', preset.secondary || HUD_STYLES[resolvedStyle].secondary);

      node.className = [
        'hud-widget',
        `style-${resolvedStyle}`,
        `frame-${resolvedFrame}`,
        `widget-type-${w.type}`,
        wantsHeader ? 'has-header' : 'no-header',
        isStudio && eye.id === 'L' ? 'studio-editable' : '',
        isStudio && state.selectedWidgetId === w.id ? 'studio-selected' : '',
        !isStudio && focusedWidget?.id === w.id ? 'gesture-focused' : '',
        w.locked ? 'is-locked' : ''
      ].filter(Boolean).join(' ');

      const titleEl = node.querySelector('.hud-widget-title-text');
      if (titleEl && titleEl.textContent !== w.title) {
        titleEl.textContent = w.title;
      }

      this._updateWidgetBody(node, w, eye, state, resolvedStyle, changedKeys);
    }
  }

  _createWidgetShell(w, eye, showHeader) {
    const el = document.createElement('section');
    el.dataset.widgetId = w.id;
    el.dataset.widgetType = w.type;
    el.dataset.hasHeader = showHeader ? '1' : '0';
    el.dataset.eye = eye.id;

    el.innerHTML = `
      ${showHeader ? `
        <div class="hud-widget-header">
          <span class="hud-header-dot"></span>
          <span class="hud-widget-title-text">${escapeHtml(w.title)}</span>
          <span class="header-badge" data-role="badge"></span>
        </div>
      ` : ''}
      <div class="hud-widget-body" data-role="body"></div>
      <div class="widget-quickbar" data-role="quickbar">
        <button type="button" data-action="dup" title="Duplicate">⧉</button>
        <button type="button" data-action="lock" title="Lock/Unlock">${w.locked ? '🔒' : '🔓'}</button>
        <button type="button" data-action="del" title="Remove">✕</button>
      </div>
      <div class="widget-resize-handle" data-role="resize"></div>
    `;

    el.addEventListener('pointerdown', (e) => {
      if (this.store.state.mode !== 'studio') return;
      const target = e.target;
      if (target.closest('button, input, textarea, select, iframe, .hud-chip-btn, .msg-tab, .vision-target-row')) {
        this.store.selectWidget(w.id);
        return;
      }

      const currentWidget = this.store.state.preset.widgets.find((x) => x.id === w.id);
      if (!currentWidget) return;
      this.store.selectWidget(w.id);
      if (currentWidget.locked) return;

      const isResize = Boolean(target.closest('[data-role="resize"]'));
      const parentRect = eye.wrap?.getBoundingClientRect() || eye.el.getBoundingClientRect();
      if (!parentRect.width || !parentRect.height) return;

      e.preventDefault();
      this.store.pushHistory();
      this.dragState = {
        widgetId: w.id,
        mode: isResize ? 'resize' : 'move',
        startX: e.clientX,
        startY: e.clientY,
        origX: currentWidget.x,
        origY: currentWidget.y,
        origW: currentWidget.w,
        origH: currentWidget.h,
        parentW: parentRect.width,
        parentH: parentRect.height
      };
    });

    el.querySelector('[data-role="quickbar"]')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      e.stopPropagation();
      const act = btn.dataset.action;
      if (act === 'dup') this.store.duplicateWidget(w.id);
      if (act === 'del') this.store.removeWidget(w.id);
      if (act === 'lock') {
        const cur = this.store.state.preset.widgets.find((x) => x.id === w.id);
        if (cur) this.store.updateWidget(w.id, { locked: !cur.locked }, true);
      }
    });

    return el;
  }

  _bindGlobalPointerHandlers() {
    window.addEventListener('pointermove', (e) => {
      if (!this.dragState) return;
      const ds = this.dragState;
      const dxPct = ((e.clientX - ds.startX) / ds.parentW) * 100;
      const dyPct = ((e.clientY - ds.startY) / ds.parentH) * 100;
      const snap = (v) => (this.store.state.snapToGrid ? Math.round(v) : Math.round(v * 10) / 10);

      if (ds.mode === 'move') {
        const nx = Math.max(0, Math.min(92, snap(ds.origX + dxPct)));
        const ny = Math.max(0, Math.min(92, snap(ds.origY + dyPct)));
        this.store.updateWidget(ds.widgetId, { x: nx, y: ny }, false);
      } else {
        const nw = Math.max(11, Math.min(90, snap(ds.origW + dxPct)));
        const nh = Math.max(6, Math.min(90, snap(ds.origH + dyPct)));
        this.store.updateWidget(ds.widgetId, { w: nw, h: nh }, false);
      }
    });

    window.addEventListener('pointerup', () => {
      if (this.dragState) {
        this.dragState = null;
        this.store.persistPreset();
      }
    });
  }

  _updateWidgetBody(node, w, eye, state, resolvedStyle, changedKeys) {
    const body = node.querySelector('[data-role="body"]');
    const badge = node.querySelector('[data-role="badge"]');
    if (!body) return;

    const all = changedKeys.includes('*') || changedKeys.includes('preset') || !body.dataset.initialized;
    const accent = w.accentColor || state.preset.accent || HUD_STYLES[resolvedStyle].accent;
    const sec = state.preset.secondary || HUD_STYLES[resolvedStyle].secondary;

    switch (w.type) {
      case 'battery': {
        if (!all && !changedKeys.includes('battery')) return;
        const b = state.battery;
        const isLow = b.level <= (w.config?.lowThreshold ?? 20);
        const variant = w.config?.styleVariant === 'auto'
          ? (resolvedStyle === 'ironman' ? 'arc' : resolvedStyle === 'halo' ? 'shield' : 'pill')
          : (w.config?.styleVariant || (resolvedStyle === 'ironman' ? 'arc' : resolvedStyle === 'halo' ? 'shield' : 'pill'));

        if (badge) badge.textContent = b.charging ? 'CHG' : `${b.level}%`;

        if (variant === 'arc') {
          // Iron Man Arc Reactor Circular Holographic Power Ring
          const r = 36;
          const circ = 2 * Math.PI * r;
          const dash = (circ * b.level) / 100;
          body.innerHTML = `
            <div class="arc-battery-wrap">
              <svg viewBox="0 0 100 100" class="arc-battery-svg">
                <circle cx="50" cy="50" r="44" fill="none" stroke="${accent}" stroke-opacity="0.22" stroke-width="1.5" stroke-dasharray="4 5"/>
                <circle cx="50" cy="50" r="${r}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="5"/>
                <circle cx="50" cy="50" r="${r}" fill="none" stroke="${isLow ? '#ff4757' : accent}" stroke-width="5"
                  stroke-linecap="round" stroke-dasharray="${dash.toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 50 50)"
                  style="filter:drop-shadow(0 0 6px ${isLow ? '#ff4757' : accent})"/>
                <circle cx="50" cy="50" r="24" fill="none" stroke="${sec}" stroke-opacity="0.48" stroke-width="1.2" stroke-dasharray="10 6"/>
                <text x="50" y="48" text-anchor="middle" fill="${accent}" font-size="18" font-weight="800" font-family="var(--font-mono)">${b.level}%</text>
                <text x="50" y="61" text-anchor="middle" fill="${sec}" font-size="7.5" letter-spacing="1.4" font-family="var(--font-mono)">${b.charging ? 'CHARGING' : 'ARC CELL'}</text>
              </svg>
            </div>
          `;
        } else if (variant === 'shield') {
          // Halo MJOLNIR Iconic Top-Brow Trapezoidal Energy Shield Arc
          const shieldFill = isLow ? '#ff5247' : '#64c8ff';
          body.innerHTML = `
            <div class="halo-shield-hud">
              <div class="halo-shield-top-row">
                <span>MJOLNIR SHIELD</span>
                <span class="halo-shield-pct">${b.level}% ${b.charging ? '⚡' : ''}</span>
                <span>${b.charging ? 'RECHARGING' : `${b.dischargingTimeMin}M`}</span>
              </div>
              <div class="halo-shield-bar-shell">
                <div class="halo-shield-wing left"></div>
                <div class="halo-shield-track">
                  <div class="halo-shield-fill ${isLow ? 'low' : ''}" style="width:${b.level}%;--shield-col:${shieldFill}"></div>
                  <div class="halo-shield-ticks"></div>
                </div>
                <div class="halo-shield-wing right"></div>
              </div>
            </div>
          `;
        } else {
          body.innerHTML = `
            <div class="battery-readout">
              <span class="battery-pct">${b.level}%</span>
              <span class="battery-eta">${b.charging ? 'Charging' : `${b.dischargingTimeMin}m left`}</span>
            </div>
            <div class="battery-bar-track">
              <div class="battery-bar-fill ${isLow ? 'low' : ''}" style="width:${b.level}%"></div>
            </div>
          `;
        }
        body.dataset.initialized = '1';
        break;
      }

      case 'compass': {
        if (!all && !changedKeys.includes('nav') && !changedKeys.includes('telemetry')) return;
        const nav = state.nav;
        const hdg = Math.round(((nav.heading % 360) + 360) % 360);
        const card = formatCompassCardinal(hdg);
        const wp = nav.waypoints[nav.activeWaypointIdx];
        const ticks = [];
        // Render -60° to +60° ribbon around current heading
        for (let off = -60; off <= 60; off += 15) {
          const deg = ((Math.round((hdg + off) / 15) * 15) % 360 + 360) % 360;
          const exactOff = deg - hdg;
          let wrapped = exactOff;
          if (wrapped > 180) wrapped -= 360;
          if (wrapped < -180) wrapped += 360;
          const pct = 50 + (wrapped / 65) * 46;
          if (pct < 4 || pct > 96) continue;
          const labels = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
          const label = labels[deg] || String(deg).padStart(3, '0');
          const isMajor = deg % 45 === 0;
          ticks.push(`
            <div class="compass-tick ${isMajor ? 'major' : ''}" style="left:${pct.toFixed(1)}%">
              <span>${label}</span>
              <i></i>
            </div>
          `);
        }

        let wpMarkerHtml = '';
        if (wp && w.config?.showWaypoint !== false) {
          let wpDiff = wp.bearing - hdg;
          if (wpDiff > 180) wpDiff -= 360;
          if (wpDiff < -180) wpDiff += 360;
          const wpPct = Math.max(5, Math.min(95, 50 + (wpDiff / 65) * 46));
          wpMarkerHtml = `<div class="compass-wp" style="left:${wpPct.toFixed(1)}%" title="${escapeHtml(wp.name)}">◆</div>`;
        }

        body.innerHTML = `
          <div class="compass-ribbon">
            <div class="compass-center-readout">
              <span>${String(hdg).padStart(3, '0')}°</span>
              <strong>${card}</strong>
              ${wp ? `<em class="compass-wp-dist">${escapeHtml(wp.name)} · ${wp.distM}m</em>` : ''}
            </div>
            <div class="compass-tape">
              <div class="compass-caret"></div>
              ${ticks.join('')}
              ${wpMarkerHtml}
            </div>
          </div>
        `;
        body.dataset.initialized = '1';
        break;
      }

      case 'map': {
        if (!all && !changedKeys.includes('nav') && !changedKeys.includes('telemetry')) return;
        const nav = state.nav;
        const zoomLvl = w.config?.tileZoom || (w.config?.zoom >= 1.4 ? 17 : w.config?.zoom <= 0.8 ? 14 : 16);
        const mapMode = w.config?.mapMode || 'live'; // 'live' (GPS tiles + HUD heading) | 'gmaps' (Google Maps embed)
        const lat = Number(nav.lat || 22.3193);
        const lon = Number(nav.lon || 114.1694);
        const hdg = Math.round(((nav.heading || 0) % 360 + 360) % 360);
        if (badge) badge.textContent = nav.gpsActive ? `GPS · Z${zoomLvl}` : `MAP · Z${zoomLvl}`;

        // Compute slippy-map tile coordinates for live GPS street map
        const n = Math.pow(2, zoomLvl);
        const xf = ((lon + 180) / 360) * n;
        const latRad = (lat * Math.PI) / 180;
        const yf = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
        const tx = Math.floor(xf);
        const ty = Math.floor(yf);
        const offX = (xf - tx) * 256;
        const offY = (yf - ty) * 256;

        const mapKey = `${mapMode}:${zoomLvl}:${tx}:${ty}:${resolvedStyle}:${nav.gpsActive ? 1 : 0}`;
        const canPatchHeadingOnly = body.dataset.mapKey === mapKey && mapMode === 'live';

        if (canPatchHeadingOnly) {
          const arrowEl = body.querySelector('[data-map-heading-arrow]');
          if (arrowEl) arrowEl.setAttribute('transform', `translate(100 75) rotate(${hdg})`);
          const coordEl = body.querySelector('[data-map-coords]');
          if (coordEl) coordEl.textContent = nav.gpsActive ? `${lat.toFixed(4)}, ${lon.toFixed(4)}` : `${hdg}° · Tap GPS`;
          break;
        }

        body.dataset.mapKey = mapKey;
        const tileImgs = [];
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const tileX = ((tx + dx) % n + n) % n;
            const tileY = Math.max(0, Math.min(n - 1, ty + dy));
            const leftPx = (dx + 1) * 256;
            const topPx = (dy + 1) * 256;
            const url = `https://a.basemaps.cartocdn.com/dark_all/${zoomLvl}/${tileX}/${tileY}.png`;
            tileImgs.push(`<img src="${url}" alt="" loading="lazy" decoding="async" style="left:${leftPx}px;top:${topPx}px" onerror="this.style.opacity='0'" />`);
          }
        }
        const gridShiftX = Math.round(-(256 + offX));
        const gridShiftY = Math.round(-(256 + offY));
        const gmapsEmbedUrl = `https://maps.google.com/maps?q=${lat.toFixed(6)},${lon.toFixed(6)}&z=${zoomLvl}&output=embed`;

        body.innerHTML = `
          <div class="hud-map-stage">
            <div class="hud-map-viewport map-theme-${resolvedStyle}">
              ${mapMode === 'gmaps' ? `
                <iframe
                  class="hud-gmaps-iframe"
                  src="${gmapsEmbedUrl}"
                  title="Google Maps HUD"
                  loading="lazy"
                  referrerpolicy="no-referrer-when-downgrade"
                ></iframe>
              ` : `
                <div class="hud-map-tiles-wrap" style="transform:translate(${gridShiftX}px, ${gridShiftY}px)">
                  ${tileImgs.join('')}
                </div>
                <svg viewBox="0 0 200 150" class="hud-map-overlay-svg">
                  <defs>
                    <radialGradient id="mapCone-${eye.id}-${w.id}" cx="50%" cy="100%" r="100%">
                      <stop offset="0%" stop-color="${accent}" stop-opacity="0.52"/>
                      <stop offset="100%" stop-color="${accent}" stop-opacity="0.0"/>
                    </radialGradient>
                  </defs>
                  <circle cx="100" cy="75" r="34" fill="none" stroke="${accent}" stroke-opacity="0.32" stroke-dasharray="3 4"/>
                  <circle cx="100" cy="75" r="64" fill="none" stroke="${accent}" stroke-opacity="0.16" stroke-dasharray="2 5"/>
                  <g data-map-heading-arrow="1" transform="translate(100 75) rotate(${hdg})">
                    <path d="M 0 0 L -18 -40 A 44 44 0 0 1 18 -40 Z" fill="url(#mapCone-${eye.id}-${w.id})"/>
                    <polygon points="0,-7 5,5 0,2 -5,5" fill="${accent}" stroke="#02060c" stroke-width="0.9"/>
                  </g>
                </svg>
              `}
            </div>
            <div class="hud-map-footer">
              <span class="map-wp-info" data-map-coords="1">${nav.gpsActive ? `${lat.toFixed(4)}, ${lon.toFixed(4)}` : `${hdg}° · Tap GPS`}</span>
              <div class="map-btns">
                <button type="button" class="hud-chip-btn" data-map-mode="1" title="Switch Live Tiles / Google Maps Embed">${mapMode === 'gmaps' ? 'Tiles' : 'GMaps'}</button>
                <button type="button" class="hud-chip-btn" data-map-zoom="1" title="Zoom">Z${zoomLvl}</button>
                <button type="button" class="hud-chip-btn" data-map-gps="1" title="Lock Live GPS">${nav.gpsActive ? 'GPS✓' : 'GPS'}</button>
                <button type="button" class="hud-chip-btn" data-map-nav="1" title="Open Google Maps Navigation">Nav</button>
              </div>
            </div>
          </div>
        `;

        body.querySelector('[data-map-mode]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.store.updateWidget(w.id, { config: { mapMode: mapMode === 'gmaps' ? 'live' : 'gmaps' } }, false);
        });
        body.querySelector('[data-map-zoom]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          const nextZ = zoomLvl >= 17 ? 14 : zoomLvl <= 14 ? 16 : 17;
          this.store.updateWidget(w.id, { config: { tileZoom: nextZ } }, false);
        });
        body.querySelector('[data-map-nav]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.store.openGoogleMaps(state.nav.destination || '');
        });
        body.querySelector('[data-map-gps]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          if (window.AetherNative?.requestLocationNow) {
            window.AetherNative.requestLocationNow();
            this.store.showToast('Requesting live Android GPS lock...');
            return;
          }
          if (!navigator.geolocation) {
            this.store.showToast('Geolocation unavailable in this browser', 'error');
            return;
          }
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              this.store.state.nav.lat = Number(pos.coords.latitude.toFixed(6));
              this.store.state.nav.lon = Number(pos.coords.longitude.toFixed(6));
              this.store.state.nav.altitudeM = Math.round(pos.coords.altitude || 42);
              this.store.state.nav.speedKmh = pos.coords.speed ? Number((pos.coords.speed * 3.6).toFixed(1)) : 0;
              this.store.state.nav.gpsActive = true;
              this.store.showToast(`GPS Locked: ${this.store.state.nav.lat.toFixed(4)}, ${this.store.state.nav.lon.toFixed(4)}`);
              this.store.emit(['nav']);
              window.AetherFetchLiveWeather?.(this.store.state.nav.lat, this.store.state.nav.lon);
            },
            () => this.store.showToast('Allow location permission to lock GPS', 'error'),
            { enableHighAccuracy: true, timeout: 8000 }
          );
        });
        body.dataset.initialized = '1';
        break;
      }

      case 'vitals': {
        if (!all && !changedKeys.includes('vitals')) return;
        const v = state.vitals;
        if (badge) badge.textContent = `${v.bpm} BPM`;
        body.innerHTML = `
          <div class="vitals-top">
            <div class="vitals-bpm">
              <strong>${v.bpm}</strong>
              <span>BPM</span>
            </div>
            <div class="vitals-subgrid">
              <div><span>SpO₂</span><b>${v.spo2}%</b></div>
              <div><span>SUIT</span><b>${v.suitIntegrity}%</b></div>
            </div>
          </div>
          <svg viewBox="0 0 180 34" class="vitals-ecg-svg">
            <path class="ecg-line" d="M 0 18 L 28 18 L 36 18 L 41 12 L 46 24 L 52 4 L 58 30 L 63 18 L 76 18 L 86 15 L 94 18 L 122 18 L 128 12 L 133 24 L 139 4 L 145 30 L 150 18 L 180 18"
              fill="none" stroke="${accent}" stroke-width="1.6" stroke-linejoin="round"/>
          </svg>
          <div class="vitals-meta-row">
            <span>TEMP ${v.coreTempC.toFixed(1)}°C</span>
            <span>${v.steps.toLocaleString()} STEPS</span>
          </div>
        `;
        body.dataset.initialized = '1';
        break;
      }

      case 'weather': {
        if (!all && !changedKeys.includes('weather')) return;
        const wx = state.weather;
        const useF = w.config?.unit === 'F';
        const tempVal = useF ? Math.round((wx.tempC * 9) / 5 + 32) : wx.tempC;
        if (badge) badge.textContent = wx.windDir;
        body.innerHTML = `
          <div class="weather-hero">
            <div class="weather-temp-group">
              <strong class="weather-temp">${tempVal}°${useF ? 'F' : 'C'}</strong>
              <span class="weather-cond">${escapeHtml(wx.condition)}</span>
            </div>
            <button type="button" class="hud-chip-btn" data-wx-unit="1">${useF ? '°C' : '°F'}</button>
          </div>
          <div class="weather-stats">
            <div><span>WIND</span><b>${wx.windKmh} km/h ${wx.windDir}</b></div>
            <div><span>HUM</span><b>${wx.humidity}%</b></div>
            <div><span>UV</span><b>${wx.uv}</b></div>
            <div><span>BARO</span><b>${wx.pressureHpa}</b></div>
          </div>
        `;
        body.querySelector('[data-wx-unit]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.store.updateWidget(w.id, { config: { unit: useF ? 'C' : 'F' } }, false);
        });
        body.dataset.initialized = '1';
        break;
      }

      case 'clock': {
        if (!all && !changedKeys.includes('chrono')) return;
        const now = new Date();
        const timeStr = now.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          hour12: w.config?.format24 === false
        });
        const dateStr = now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
        const ch = state.chrono;
        const mm = String(Math.floor(ch.elapsedSec / 60)).padStart(2, '0');
        const ss = String(ch.elapsedSec % 60).padStart(2, '0');
        if (badge) badge.textContent = ch.running ? 'RUN' : 'SYNC';
        body.innerHTML = `
          <div class="chrono-wrap">
            <div class="chrono-time-block">
              <strong class="chrono-time">${timeStr}</strong>
              <span class="chrono-date">${dateStr}</span>
            </div>
            ${w.config?.showTimer !== false ? `
              <div class="chrono-timer-block">
                <span class="chrono-elapsed">T+ ${mm}:${ss}</span>
                <div class="chrono-btns">
                  <button type="button" class="hud-chip-btn" data-chrono-toggle="1">${ch.running ? 'Pause' : 'Start'}</button>
                  <button type="button" class="hud-chip-btn" data-chrono-reset="1">↺</button>
                </div>
              </div>
            ` : ''}
          </div>
        `;
        body.querySelector('[data-chrono-toggle]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.store.toggleChrono();
        });
        body.querySelector('[data-chrono-reset]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.store.resetChrono();
        });
        body.dataset.initialized = '1';
        break;
      }

      case 'media': {
        if (!all && !changedKeys.includes('media')) return;
        const m = state.media;
        const tr = m.nativeTrack || m.playlist[m.trackIdx] || m.playlist[0];
        if (badge) badge.textContent = m.nativeTrack ? 'PHONE' : (m.playing ? 'PLAY' : 'PAUSE');
        body.innerHTML = `
          <div class="media-deck">
            <div class="media-spectrum ${m.playing ? 'active' : ''}">
              <span></span><span></span><span></span><span></span><span></span>
            </div>
            <div class="media-meta">
              <strong>${escapeHtml(tr.title)}</strong>
              <span>${escapeHtml(tr.artist)}</span>
            </div>
            <div class="media-controls">
              <button type="button" class="hud-chip-btn" data-med-prev="1">⏮</button>
              <button type="button" class="hud-chip-btn" data-med-play="1">${m.playing ? '❚❚' : '▶'}</button>
              <button type="button" class="hud-chip-btn" data-med-next="1">⏭</button>
            </div>
          </div>
          <div class="media-progress-bar"><div style="width:${Math.round(m.progress * 100)}%"></div></div>
        `;
        body.querySelector('[data-med-prev]')?.addEventListener('click', (e) => { e.stopPropagation(); this.store.nextTrack(-1); });
        body.querySelector('[data-med-play]')?.addEventListener('click', (e) => { e.stopPropagation(); this.store.toggleMediaPlay(); });
        body.querySelector('[data-med-next]')?.addEventListener('click', (e) => { e.stopPropagation(); this.store.nextTrack(1); });
        body.dataset.initialized = '1';
        break;
      }

      case 'reticle': {
        if (!all && !changedKeys.includes('telemetry') && !changedKeys.includes('nav')) return;
        const g = state.telemetry.gyro;
        const pitch = Math.round(g.beta ? (g.beta - 45) * 0.45 : 0);
        const mode = w.config?.reticleMode === 'auto' ? resolvedStyle : (w.config?.reticleMode || resolvedStyle);
        const nav = state.nav;

        body.style.padding = '0';
        body.style.alignItems = 'center';
        body.style.justifyContent = 'center';

        if (mode === 'halo') {
          // Authentic Halo UNSC Spartan Combat Reticle (distinct diamond/notched circle + rangefinder)
          body.innerHTML = `
            <svg viewBox="0 0 220 220" class="reticle-svg reticle-halo">
              <circle cx="110" cy="110" r="32" fill="none" stroke="${accent}" stroke-width="1.6" stroke-dasharray="18 14" opacity="0.88"/>
              <polygon points="110,98 122,110 110,122 98,110" fill="none" stroke="${sec}" stroke-width="1.3" opacity="0.85"/>
              <circle cx="110" cy="110" r="2.6" fill="${accent}"/>
              <!-- 4 sharp UNSC reticle ticks -->
              <line x1="60" y1="110" x2="76" y2="110" stroke="${accent}" stroke-width="2"/>
              <line x1="144" y1="110" x2="160" y2="110" stroke="${accent}" stroke-width="2"/>
              <line x1="110" y1="62" x2="110" y2="76" stroke="${accent}" stroke-width="2"/>
              <line x1="110" y1="144" x2="110" y2="158" stroke="${accent}" stroke-width="2"/>
              <text x="110" y="176" text-anchor="middle" fill="${sec}" font-size="9" font-family="var(--font-mono)" letter-spacing="1.4">RNG ${(nav.waypoints[nav.activeWaypointIdx]?.distM || 185)}M</text>
            </svg>
          `;
        } else if (mode === 'ironman') {
          // Iron Man Mark LXXXV Holographic Flight Pitch Ladder & Dual Concentric Arc Rings
          body.innerHTML = `
            <svg viewBox="0 0 240 240" class="reticle-svg reticle-ironman">
              <g class="reticle-spin-slow" style="transform-origin:120px 120px">
                <circle cx="120" cy="120" r="74" fill="none" stroke="${accent}" stroke-width="1" stroke-dasharray="34 14 8 14" opacity="0.62"/>
              </g>
              <g class="reticle-spin-rev" style="transform-origin:120px 120px">
                <circle cx="120" cy="120" r="46" fill="none" stroke="${sec}" stroke-width="1.3" stroke-dasharray="14 10 3 10" opacity="0.78"/>
              </g>
              <circle cx="120" cy="120" r="20" fill="none" stroke="${accent}" stroke-width="0.9" stroke-opacity="0.5"/>
              <circle cx="120" cy="120" r="2.8" fill="${accent}"/>
              <!-- Curved flight attitude side arcs -->
              <path d="M 38 78 A 88 88 0 0 0 38 162" fill="none" stroke="${accent}" stroke-width="1.6" opacity="0.72"/>
              <path d="M 202 78 A 88 88 0 0 1 202 162" fill="none" stroke="${accent}" stroke-width="1.6" opacity="0.72"/>
              <!-- Pitch horizon ladder -->
              <g transform="translate(0, ${Math.max(-20, Math.min(20, pitch))})">
                <line x1="68" y1="120" x2="96" y2="120" stroke="${sec}" stroke-width="1.2" opacity="0.82"/>
                <line x1="144" y1="120" x2="172" y2="120" stroke="${sec}" stroke-width="1.2" opacity="0.82"/>
                <line x1="86" y1="102" x2="98" y2="102" stroke="${accent}" stroke-width="1" opacity="0.48"/>
                <line x1="142" y1="102" x2="154" y2="102" stroke="${accent}" stroke-width="1" opacity="0.48"/>
                <line x1="86" y1="138" x2="98" y2="138" stroke="${accent}" stroke-width="1" opacity="0.48"/>
                <line x1="142" y1="138" x2="154" y2="138" stroke="${accent}" stroke-width="1" opacity="0.48"/>
              </g>
              <text x="28" y="123" text-anchor="end" fill="${accent}" font-size="8" font-family="var(--font-mono)" opacity="0.8">ALT ${nav.altitudeM}M</text>
              <text x="212" y="123" text-anchor="start" fill="${sec}" font-size="8" font-family="var(--font-mono)" opacity="0.8">SPD ${nav.speedKmh}</text>
            </svg>
          `;
        } else {
          // Ultra-minimal modern/glass center sight
          body.innerHTML = `
            <svg viewBox="0 0 200 200" class="reticle-svg">
              <circle cx="100" cy="100" r="2.4" fill="${accent}" opacity="0.8"/>
              <path d="M 78 100 L 88 100 M 112 100 L 122 100" stroke="${accent}" stroke-width="1.2" opacity="0.5"/>
            </svg>
          `;
        }
        body.dataset.initialized = '1';
        break;
      }

      case 'telemetry': {
        if (!all && !changedKeys.includes('telemetry') && !changedKeys.includes('camera') && !changedKeys.includes('optics')) return;
        const t = state.telemetry;
        const opt = state.preset.optics;
        const under50 = t.passthroughLatencyMs <= 50;
        if (badge) badge.textContent = `${opt.ipdMm || 64}MM`;
        body.innerHTML = `
          <div class="telemetry-grid">
            <div class="tel-cell"><span>Latency</span><strong style="color:${under50 ? '#34d399' : '#f59e0b'}">${t.passthroughLatencyMs}ms</strong></div>
            <div class="tel-cell"><span>Frame Rate</span><strong>${t.fps} FPS</strong></div>
            <div class="tel-cell"><span>IPD Sync</span><strong>${opt.ipdMm || 64}mm</strong></div>
            <div class="tel-cell"><span>Curve 3D</span><strong>${opt.visorCurve ?? 22}°</strong></div>
          </div>
        `;
        body.dataset.initialized = '1';
        break;
      }

      case 'notifications': {
        if (!all && !changedKeys.includes('notifications')) return;
        const items = state.notifications.slice(0, w.config?.maxItems || 3);
        const needsNativePerm = state.isNativeAndroid && !state.notifAccessEnabled;
        if (badge) badge.textContent = needsNativePerm ? 'SETUP' : (state.isNativeAndroid ? `LIVE · ${state.notifications.length}` : String(state.notifications.length));

        if (needsNativePerm) {
          body.innerHTML = `
            <div style="margin:auto;text-align:center;display:flex;flex-direction:column;gap:6px;align-items:center;padding:4px">
              <div style="font-size:9.5px;opacity:0.85">Grant Android Notification Access to stream real phone alerts</div>
              <button type="button" class="hud-chip-btn" data-open-notif-perm="1">Enable Phone Notifications</button>
            </div>
          `;
          body.querySelector('[data-open-notif-perm]')?.addEventListener('click', (e) => {
            e.stopPropagation();
            window.AetherNative?.openNotificationSettings?.();
          });
        } else {
          body.innerHTML = items.length
            ? `<div class="notif-list">
                ${items.map((n) => `
                  <div class="notif-card" data-nid="${escapeHtml(n.id)}">
                    <div class="notif-top">
                      <span>${escapeHtml(n.app)} · ${escapeHtml(n.title)}</span>
                      <span>${escapeHtml(n.time)}</span>
                    </div>
                    <div class="notif-body">${escapeHtml(n.body)}</div>
                    <button class="notif-dismiss" data-dismiss="${escapeHtml(n.id)}" title="Dismiss">✕</button>
                  </div>
                `).join('')}
              </div>`
            : `<div style="opacity:0.65;font-size:10px;margin:auto;text-align:center">${state.isNativeAndroid ? 'Phone linked · No active notifications' : 'All clear · No alerts'}</div>`;

          body.querySelectorAll('[data-dismiss]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              this.store.dismissNotification(btn.dataset.dismiss);
            });
          });
        }
        body.dataset.initialized = '1';
        break;
      }

      case 'texting': {
        if (!all && !changedKeys.includes('messages')) return;
        const threads = state.messages.threads;
        const activeId = state.messages.activeThreadId;
        const activeThread = threads[activeId] || Object.values(threads)[0];
        if (badge) badge.textContent = activeThread?.name.split(' ')[0] || 'SMS';

        body.innerHTML = `
          <div class="msg-tabs">
            ${Object.values(threads).map((t) => `
              <button type="button" class="msg-tab ${t.id === activeId ? 'active' : ''}" data-thread="${escapeHtml(t.id)}">${escapeHtml(t.name.split(' ')[0])}</button>
            `).join('')}
          </div>
          <div class="msg-log">
            ${(activeThread?.items || []).slice(-4).map((m) => `
              <div class="msg-bubble ${m.from}">${escapeHtml(m.text)}</div>
            `).join('')}
          </div>
          <div class="msg-quick-row">
            <button type="button" class="hud-chip-btn" data-quick="On my way">On my way</button>
            <button type="button" class="hud-chip-btn" data-quick="Copy that">Copy that</button>
            <button type="button" class="hud-chip-btn" data-voice-msg="1">Voice</button>
          </div>
          <form class="hud-inline-form" data-msg-form="1">
            <input class="hud-inline-input" type="text" placeholder="Reply to ${escapeHtml(activeThread?.name || '')}..." />
            <button type="submit" class="hud-chip-btn">Send</button>
          </form>
        `;

        body.querySelectorAll('[data-thread]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.store.state.messages.activeThreadId = btn.dataset.thread;
            this.store.emit(['messages']);
          });
        });
        body.querySelectorAll('[data-quick]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.store.sendMessage(activeId, btn.dataset.quick, 'me');
          });
        });
        body.querySelector('[data-voice-msg]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.aiEngine.startVoiceListening((transcript) => {
            this.store.sendMessage(activeId, transcript, 'me');
            this.store.showToast(`Dictated: "${transcript}"`);
          });
        });
        body.querySelector('[data-msg-form]')?.addEventListener('submit', (e) => {
          e.preventDefault();
          const input = e.target.querySelector('input');
          if (input?.value.trim()) this.store.sendMessage(activeId, input.value, 'me');
        });
        const log = body.querySelector('.msg-log');
        if (log) log.scrollTop = log.scrollHeight;
        body.dataset.initialized = '1';
        break;
      }

      case 'calls': {
        if (!all && !changedKeys.includes('call')) return;
        const c = state.call;
        if (badge) badge.textContent = c.status.toUpperCase();
        const mins = String(Math.floor(c.durationSec / 60)).padStart(2, '0');
        const secs = String(c.durationSec % 60).padStart(2, '0');

        body.innerHTML = `
          <div class="call-header">
            <div>
              <div class="call-caller">${escapeHtml(c.caller)}</div>
              <div class="call-sub">${c.status === 'active' ? `${mins}:${secs} · ENCRYPTED` : c.status === 'incoming' ? 'INCOMING · PINCH TO ANSWER' : c.number}</div>
            </div>
            ${c.status === 'active' || c.status === 'incoming' ? `
              <div class="call-wave"><span></span><span></span><span></span><span></span><span></span></div>
            ` : ''}
          </div>
          <div class="call-actions">
            ${c.status === 'incoming' ? `
              <button type="button" class="call-btn accept" data-call="accept">Answer</button>
              <button type="button" class="call-btn decline" data-call="decline">Decline</button>
            ` : c.status === 'active' ? `
              <button type="button" class="call-btn muted" data-call="mute">${c.muted ? 'Unmute' : 'Mute'}</button>
              <button type="button" class="call-btn decline" data-call="end">End Call</button>
            ` : `
              <button type="button" class="call-btn accept" data-call="dial">Dial</button>
              <button type="button" class="call-btn muted" data-call="sim">Test Ring</button>
            `}
          </div>
        `;

        body.querySelectorAll('[data-call]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const act = btn.dataset.call;
            if (act === 'accept') this.store.updateCall({ status: 'active', durationSec: 0 });
            if (act === 'dial') this.store.dialCurrentCall();
            if (act === 'decline' || act === 'end') this.store.updateCall({ status: 'ended' });
            if (act === 'mute') this.store.updateCall({ muted: !c.muted });
            if (act === 'sim') this.store.updateCall({ status: 'incoming', durationSec: 0 });
          });
        });
        body.dataset.initialized = '1';
        break;
      }

      case 'vision': {
        if (!all && !changedKeys.includes('vision')) return;
        const v = state.vision;
        if (badge) badge.textContent = v.neuralReady ? 'COCO-SSD' : 'EDGE-CV';
        body.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;font-size:9px;opacity:0.82">
            <span>${escapeHtml(v.engineLoaded)}</span>
            <button type="button" class="hud-chip-btn" data-vision-nn="1">${v.neuralReady ? 'Neural On' : v.neuralLoading ? 'Loading…' : 'Neural 80'}</button>
          </div>
          <div class="vision-list">
            ${v.detections.length
              ? v.detections.map((d) => `
                  <div class="vision-target-row ${v.lockedTarget?.id === d.id ? 'locked' : ''}" data-lock="${escapeHtml(d.id)}">
                    <span>${escapeHtml(d.label)}</span>
                    <span>${Math.round(d.confidence * 100)}% · ${d.distM}m</span>
                  </div>
                `).join('')
              : `<div style="opacity:0.65;font-size:9.5px;padding:4px 0">Scanning live camera...</div>`
            }
          </div>
          <div style="display:flex;gap:4px">
            <button type="button" class="hud-chip-btn" style="flex:1" data-vision-ask="1">AI Vision</button>
            <button type="button" class="hud-chip-btn" data-vision-toggle="1">${v.scanning ? 'Pause' : 'Scan'}</button>
          </div>
        `;

        body.querySelector('[data-vision-nn]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.visionEngine.enableNeuralModel();
        });
        body.querySelector('[data-vision-toggle]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.store.state.vision.scanning = !this.store.state.vision.scanning;
          if (window.AetherNative?.setVisionEnabled) {
            window.AetherNative.setVisionEnabled(this.store.state.vision.scanning);
          }
          this.store.emit(['vision']);
        });
        body.querySelector('[data-vision-ask]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.aiEngine.ask('What am I looking at right now?');
        });
        body.querySelectorAll('[data-lock]').forEach((row) => {
          row.addEventListener('click', (e) => {
            e.stopPropagation();
            const found = v.detections.find((d) => d.id === row.dataset.lock);
            this.store.state.vision.lockedTarget = found || null;
            this.store.emit(['vision']);
          });
        });
        body.dataset.initialized = '1';
        break;
      }

      case 'ai': {
        if (!all && !changedKeys.includes('ai')) return;
        const ai = state.ai;
        const aiStyle = w.config?.aiStyle && w.config.aiStyle !== 'inherit' ? w.config.aiStyle : resolvedStyle;
        const persona = state.preset.aiPersona || HUD_STYLES[aiStyle]?.aiPersona || 'AETHER AI';
        const activeProv = ai.provider && ai.provider !== 'local' ? ai.provider : (w.config?.provider || 'local');
        if (badge) badge.textContent = ai.listening ? 'LISTEN' : ai.thinking ? 'THINK' : activeProv.toUpperCase();

        // Distinct visual core SVG per theme!
        let coreVisual = '';
        if (aiStyle === 'ironman') {
          coreVisual = `
            <svg viewBox="0 0 44 44" class="ai-core-svg ${ai.thinking || ai.listening ? 'thinking' : ''}">
              <circle cx="22" cy="22" r="19" fill="none" stroke="${accent}" stroke-width="1.2" stroke-dasharray="10 6" class="reticle-spin-slow" style="transform-origin:22px 22px"/>
              <circle cx="22" cy="22" r="13" fill="none" stroke="${sec}" stroke-width="1.4" stroke-dasharray="5 4" class="reticle-spin-rev" style="transform-origin:22px 22px"/>
              <circle cx="22" cy="22" r="6" fill="${accent}" fill-opacity="0.75"/>
            </svg>
          `;
        } else if (aiStyle === 'halo') {
          coreVisual = `
            <svg viewBox="0 0 44 44" class="ai-core-svg ${ai.thinking || ai.listening ? 'thinking' : ''}">
              <polygon points="22,3 39,12.5 39,31.5 22,41 5,31.5 5,12.5" fill="none" stroke="${accent}" stroke-width="1.5"/>
              <polygon points="22,10 33,16 33,28 22,34 11,28 11,16" fill="${sec}" fill-opacity="0.22" stroke="${sec}" stroke-width="1.2"/>
              <rect x="19" y="19" width="6" height="6" fill="${accent}" transform="rotate(45 22 22)"/>
            </svg>
          `;
        } else {
          coreVisual = `<div class="ai-orb ai-style-${aiStyle} ${ai.thinking || ai.listening ? 'thinking' : ''}"></div>`;
        }

        body.innerHTML = `
          <div class="ai-core-row">
            ${coreVisual}
            <div style="min-width:0;flex:1">
              <div style="font-size:10.5px;font-weight:700;letter-spacing:0.06em">${escapeHtml(persona)}</div>
              <div style="font-size:8.5px;opacity:0.72;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${ai.listening ? 'Listening...' : escapeHtml(ai.statusText || 'Voice & HUD Agent')}</div>
            </div>
            <button type="button" class="hud-chip-btn" data-ai-voice="1" title="Voice Command">Mic</button>
          </div>
          <div class="ai-chat-log">
            ${ai.messages.slice(-3).map((m) => `
              <div class="ai-msg ${m.role}">${escapeHtml(m.text)}</div>
            `).join('')}
          </div>
          <form class="hud-inline-form" data-ai-form="1">
            <input class="hud-inline-input" type="text" placeholder="Ask ${escapeHtml(persona.split(' ')[0])}..." />
            <button type="submit" class="hud-chip-btn">Ask</button>
          </form>
        `;

        body.querySelector('[data-ai-voice]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.aiEngine.startVoiceListening((t) => this.aiEngine.ask(t, w.config));
        });
        body.querySelector('[data-ai-form]')?.addEventListener('submit', (e) => {
          e.preventDefault();
          const input = e.target.querySelector('input');
          if (input?.value.trim()) {
            const q = input.value;
            input.value = '';
            this.aiEngine.ask(q, w.config);
          }
        });
        const log = body.querySelector('.ai-chat-log');
        if (log) log.scrollTop = log.scrollHeight;
        body.dataset.initialized = '1';
        break;
      }

      case 'youtube': {
        const videoId = extractYouTubeId(w.config?.videoId);
        const muted = w.config?.muted !== false || eye.id === 'R';
        const key = `${videoId}:${muted ? 1 : 0}`;
        if (badge) badge.textContent = muted ? 'MUTED' : 'LIVE';

        if (body.dataset.ytKey === key) return;
        body.dataset.ytKey = key;
        const embedUrl = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=0&mute=${muted ? 1 : 0}&rel=0&modestbranding=1&playsinline=1`;

        body.innerHTML = `
          <div class="yt-frame-wrap">
            <div class="yt-fallback-bg">
              <div style="font-size:14px;color:var(--w-accent)">▶</div>
              <div style="font-size:9.5px;font-weight:600;opacity:0.9">${escapeHtml(w.config?.title || 'YouTube Stream')}</div>
              <div style="font-size:8px;opacity:0.65;font-family:var(--font-mono)">ID: ${escapeHtml(videoId)}</div>
            </div>
            <iframe
              style="position:relative;z-index:1;background:transparent"
              src="${embedUrl}"
              title="${escapeHtml(w.config?.title || 'YouTube HUD Player')}"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowfullscreen
            ></iframe>
          </div>
          <div class="yt-controls">
            <input class="hud-inline-input" data-yt-input="1" type="text" value="${escapeHtml(videoId)}" placeholder="YouTube URL or ID" />
            <button type="button" class="hud-chip-btn" data-yt-load="1">Load</button>
            <button type="button" class="hud-chip-btn" data-yt-mute="1">${w.config?.muted !== false ? 'Mute' : 'Live'}</button>
          </div>
        `;

        body.querySelector('[data-yt-load]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          const val = body.querySelector('[data-yt-input]')?.value || '';
          this.store.updateWidget(w.id, { config: { videoId: extractYouTubeId(val) } }, true);
        });
        body.querySelector('[data-yt-mute]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.store.updateWidget(w.id, { config: { muted: !(w.config?.muted !== false) } }, false);
        });
        body.dataset.initialized = '1';
        break;
      }

      case 'gestures': {
        if (!all && !changedKeys.includes('gesture')) return;
        const g = state.gesture;
        if (badge) badge.textContent = g.handPresent ? 'MOTION' : '25M';
        const bx = Math.round(g.handX * 100);
        const by = Math.round(g.handY * 100);
        const isHalo = resolvedStyle === 'halo';
        body.innerHTML = `
          <div class="radar-wrap ${isHalo ? 'radar-halo' : ''}">
            <div class="radar-circle">
              <div class="radar-ring-inner"></div>
              <div class="radar-sweep"></div>
              <div class="radar-player-chevron"></div>
              <div class="radar-blip" style="left:${bx}%;top:${by}%;opacity:${g.handPresent ? 1 : 0.65}"></div>
              ${isHalo ? '<div class="radar-blip friendly" style="left:68%;top:32%"></div><div class="radar-blip hostile" style="left:28%;top:38%"></div>' : ''}
            </div>
            <div class="radar-caption">
              ${isHalo ? '25M · ' : ''}${escapeHtml(g.lastGesture)}
            </div>
          </div>
        `;
        body.dataset.initialized = '1';
        break;
      }

      case 'note': {
        if (!all) return;
        if (badge) badge.textContent = 'PIN';
        body.innerHTML = `
          <div style="font-size:10.5px;font-weight:700;color:var(--w-accent);letter-spacing:0.05em">${escapeHtml(w.config?.heading || 'HUD NOTE')}</div>
          <div style="font-size:10px;opacity:0.9;line-height:1.35">${escapeHtml(w.config?.body || 'Edit text in inspector.')}</div>
        `;
        body.dataset.initialized = '1';
        break;
      }
    }
  }
}
