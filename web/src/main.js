/**
 * AETHER HUD — Main Application Controller
 * Coordinates Desktop Studio Customizer, Mobile Cardboard VR Auto-Switch,
 * Text Copy/Paste Share Modal, Camera Selection, Battery API, Gyroscope,
 * Native Android Bridge, and Gesture Simulator.
 */

import { BUILTIN_PRESETS, HUD_STYLES, WIDGET_CATALOG } from './core/presets.js';
import { HudStore } from './core/store.js';
import { HudAiEngine } from './core/ai-engine.js';
import { VisionGestureEngine } from './core/vision-gestures.js';
import { PassthroughEngine } from './vr/passthrough.js';
import { HudWidgetRenderer } from './widgets/renderer.js';

const store = new HudStore();

// DOM references
const appRoot = document.getElementById('app-root');
const viewportStage = document.getElementById('viewport-stage');
const passthroughCanvas = document.getElementById('passthrough-canvas');
const visionOverlayCanvas = document.getElementById('vision-overlay-canvas');
const eyeLeftEl = document.getElementById('hud-eye-left');
const eyeRightEl = document.getElementById('hud-eye-right');
const gridGuidesEl = document.getElementById('stage-grid-guides');

const leftPanelBody = document.getElementById('left-panel-body');
const rightPanelBody = document.getElementById('right-panel-body');
const cameraSelectEl = document.getElementById('camera-select');
const vrCameraSelectEl = document.getElementById('vr-camera-select');
const latencyChipEl = document.getElementById('latency-chip');
const toastEl = document.getElementById('toast-el');

// Share Modal DOM
const shareModal = document.getElementById('share-modal');
const shareExportText = document.getElementById('share-export-text');
const shareImportText = document.getElementById('share-import-text');
const shareErrorEl = document.getElementById('share-import-error');

// Core Engines
const passthrough = new PassthroughEngine(store, passthroughCanvas);
const visionGesture = new VisionGestureEngine(
  store,
  () => passthrough.getActiveSourceElement(),
  visionOverlayCanvas
);
const aiEngine = new HudAiEngine(store, {
  switchNextCamera: () => passthrough.switchNextCamera()
});
const widgetRenderer = new HudWidgetRenderer(store, eyeLeftEl, eyeRightEl, aiEngine, visionGesture);

let leftTab = 'widgets'; // 'widgets' | 'layers'
let rightTab = 'widget'; // 'widget' | 'theme' | 'optics'

// ============================================================================
// REAL DEVICE SENSORS: BATTERY API, GYROSCOPE, CALL TIMER, NATIVE ANDROID HOOKS
// ============================================================================

async function initBatteryApi() {
  if (window.AetherNative?.getBatteryJson) {
    const syncNativeBat = () => {
      try {
        const b = JSON.parse(window.AetherNative.getBatteryJson());
        if (!store.state.battery.simulatedOverride) {
          store.state.battery.level = b.level;
          store.state.battery.charging = b.charging;
          store.state.battery.realApiAvailable = true;
          store.emit(['battery']);
        }
      } catch (_) {}
    };
    syncNativeBat();
    setInterval(syncNativeBat, 5000);
    return;
  }

  if (navigator.getBattery) {
    try {
      const bat = await navigator.getBattery();
      const sync = () => {
        if (store.state.battery.simulatedOverride) return;
        store.state.battery.level = Math.round(bat.level * 100);
        store.state.battery.charging = bat.charging;
        store.state.battery.dischargingTimeMin =
          Number.isFinite(bat.dischargingTime) && bat.dischargingTime > 0
            ? Math.round(bat.dischargingTime / 60)
            : Math.round(bat.level * 260);
        store.state.battery.realApiAvailable = true;
        store.emit(['battery']);
      };
      sync();
      bat.addEventListener('levelchange', sync);
      bat.addEventListener('chargingchange', sync);
    } catch (_) {}
  }
}

function initGyroscope() {
  window.addEventListener('deviceorientation', (e) => {
    if (e.alpha == null && e.beta == null) return;
    store.state.telemetry.gyro = {
      alpha: e.alpha || 0,
      beta: e.beta || 45,
      gamma: e.gamma || 0,
      active: true
    };
    widgetRenderer.render(['telemetry']);
  });
}

// Active call timer
setInterval(() => {
  if (store.state.call.status === 'active') {
    store.state.call.durationSec += 1;
    store.emit(['call']);
  }
}, 1000);

// Expose hooks for Native Android Kotlin app to push live notifications, battery & latency!
window.AetherHudReceive = {
  pushNotification(app, title, body) {
    store.pushNotification({ app, title, body, priority: 'high' });
  },
  updateNativeLatency(latencyMs, fps) {
    store.state.telemetry.passthroughLatencyMs = Math.round(latencyMs);
    store.state.telemetry.fps = Math.round(fps);
    store.state.telemetry.pipeline = 'Native Camera2 + GLES3 OES';
    store.emit(['telemetry']);
  },
  onNativeCamerasReady(activeId) {
    store.state.camera.active = true;
    store.state.camera.usingSynthetic = false;
    if (activeId) store.state.camera.selectedDeviceId = String(activeId);
    passthrough.refreshCameras();
  },
  onNativeCameraStatus(msg, isError) {
    if (msg) store.showToast(msg, isError ? 'error' : 'info');
  },
  importPresetCode(code) {
    try {
      store.importPresetText(code);
      return true;
    } catch (e) {
      store.showToast(e.message, 'error');
      return false;
    }
  }
};

// ============================================================================
// UI RENDERING: LEFT SIDEBAR, RIGHT INSPECTOR, TOPBAR, CAMERA DROPDOWN
// ============================================================================

const ICONS = {
  battery: '⚡',
  crosshair: '◎',
  sparkles: '✦',
  scan: '⌖',
  play: '▶',
  bell: '🔔',
  message: '💬',
  phone: '📞',
  hand: '✋',
  activity: '◈',
  type: 'T'
};

function renderLeftPanel() {
  if (leftTab === 'widgets') {
    const categories = ['Intelligence', 'Media', 'Comms', 'Spatial', 'System', 'Custom'];
    leftPanelBody.innerHTML = categories
      .map((cat) => {
        const items = WIDGET_CATALOG.filter((w) => w.category === cat);
        if (!items.length) return '';
        return `
          <div>
            <div class="section-label"><span>${cat}</span><span>${items.length}</span></div>
            <div class="catalog-grid">
              ${items.map((w) => `
                <button type="button" class="catalog-item" data-add-widget="${w.type}">
                  <div class="catalog-icon">${ICONS[w.icon] || '+'}</div>
                  <div class="catalog-meta">
                    <strong>${w.name}</strong>
                    <span>${w.description}</span>
                  </div>
                  <span class="catalog-plus">+</span>
                </button>
              `).join('')}
            </div>
          </div>
        `;
      })
      .join('');

    leftPanelBody.querySelectorAll('[data-add-widget]').forEach((btn) => {
      btn.addEventListener('click', () => store.addWidget(btn.dataset.addWidget));
    });
  } else {
    const widgets = store.state.preset.widgets;
    leftPanelBody.innerHTML = `
      <div class="section-label">
        <span>Active HUD Objects</span>
        <span>${widgets.length}</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:5px">
        ${widgets.map((w) => `
          <div class="layer-item ${w.id === store.state.selectedWidgetId ? 'selected' : ''}" data-select-layer="${w.id}">
            <div style="min-width:0;flex:1">
              <div class="layer-name">${w.title}</div>
              <div class="layer-type">${w.type} · ${Math.round(w.x)}%, ${Math.round(w.y)}% · Z:${w.z}</div>
            </div>
            <div class="layer-actions">
              <button type="button" class="mini-icon-btn" data-layer-vis="${w.id}" title="Toggle Visibility">${w.visible ? '👁' : '🚫'}</button>
              <button type="button" class="mini-icon-btn" data-layer-lock="${w.id}" title="Lock">${w.locked ? '🔒' : '🔓'}</button>
              <button type="button" class="mini-icon-btn danger" data-layer-del="${w.id}" title="Remove">✕</button>
            </div>
          </div>
        `).join('')}
      </div>
    `;

    leftPanelBody.querySelectorAll('[data-select-layer]').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        store.selectWidget(row.dataset.selectLayer);
      });
    });
    leftPanelBody.querySelectorAll('[data-layer-vis]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cur = store.state.preset.widgets.find((x) => x.id === btn.dataset.layerVis);
        if (cur) store.updateWidget(cur.id, { visible: !cur.visible }, true);
      });
    });
    leftPanelBody.querySelectorAll('[data-layer-lock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cur = store.state.preset.widgets.find((x) => x.id === btn.dataset.layerLock);
        if (cur) store.updateWidget(cur.id, { locked: !cur.locked }, true);
      });
    });
    leftPanelBody.querySelectorAll('[data-layer-del]').forEach((btn) => {
      btn.addEventListener('click', () => store.removeWidget(btn.dataset.layerDel));
    });
  }
}

function renderRightPanel() {
  const preset = store.state.preset;
  const sel = preset.widgets.find((w) => w.id === store.state.selectedWidgetId);

  if (rightTab === 'widget') {
    if (!sel) {
      rightPanelBody.innerHTML = `<div class="inspector-card"><p style="color:var(--studio-muted)">Click any HUD widget on the canvas to customize its geometry, stereo depth, material style, and behavior.</p></div>`;
      return;
    }

    rightPanelBody.innerHTML = `
      <div class="inspector-card">
        <div class="section-label"><span>Selected Object</span><span>${sel.type.toUpperCase()}</span></div>
        <div class="field-row">
          <label class="field-label">Title</label>
          <input class="input" id="insp-title" value="${sel.title.replace(/"/g, '&quot;')}" />
        </div>
        <div class="grid-2">
          <div class="field-row">
            <label class="field-label">Material Style</label>
            <select class="select" id="insp-style">
              <option value="inherit" ${sel.style === 'inherit' ? 'selected' : ''}>Inherit Preset</option>
              <option value="ironman" ${sel.style === 'ironman' ? 'selected' : ''}>Iron Man</option>
              <option value="halo" ${sel.style === 'halo' ? 'selected' : ''}>Halo Visor</option>
              <option value="modern" ${sel.style === 'modern' ? 'selected' : ''}>Modern Minimal</option>
              <option value="liquidglass" ${sel.style === 'liquidglass' ? 'selected' : ''}>Liquid Glass</option>
            </select>
          </div>
          <div class="field-row">
            <label class="field-label">Accent Override</label>
            <div style="display:flex;gap:5px;align-items:center">
              <input type="color" id="insp-accent" value="${sel.accentColor || preset.accent}" />
              <button type="button" class="btn btn-sm" id="insp-accent-reset">Reset</button>
            </div>
          </div>
        </div>
      </div>

      <div class="inspector-card">
        <div class="section-label"><span>Spatial Transform</span><span>3D STEREO</span></div>
        <div class="grid-4">
          <div class="field-row"><label class="field-label">X%</label><input class="input" type="number" id="insp-x" value="${Math.round(sel.x)}" min="0" max="92" /></div>
          <div class="field-row"><label class="field-label">Y%</label><input class="input" type="number" id="insp-y" value="${Math.round(sel.y)}" min="0" max="92" /></div>
          <div class="field-row"><label class="field-label">W%</label><input class="input" type="number" id="insp-w" value="${Math.round(sel.w)}" min="10" max="90" /></div>
          <div class="field-row"><label class="field-label">H%</label><input class="input" type="number" id="insp-h" value="${Math.round(sel.h)}" min="8" max="90" /></div>
        </div>
        <div class="field-row">
          <label class="field-label"><span>Stereo Depth (Z Parallax)</span><code id="val-z">${sel.z}px</code></label>
          <input type="range" id="insp-z" min="-10" max="20" step="1" value="${sel.z}" />
        </div>
        <div class="field-row">
          <label class="field-label"><span>Opacity</span><code id="val-op">${Math.round(sel.opacity * 100)}%</code></label>
          <input type="range" id="insp-op" min="0.2" max="1" step="0.02" value="${sel.opacity}" />
        </div>
        <div class="field-row">
          <label class="field-label"><span>Scale</span><code id="val-sc">${sel.scale}x</code></label>
          <input type="range" id="insp-sc" min="0.6" max="1.4" step="0.05" value="${sel.scale}" />
        </div>
        <div class="grid-2">
          <button type="button" class="btn btn-sm" id="insp-dup">Duplicate</button>
          <button type="button" class="btn btn-sm btn-danger" id="insp-del">Remove Object</button>
        </div>
      </div>

      ${renderWidgetSpecificInspector(sel)}
    `;

    bindWidgetInspectorEvents(sel);
  } else if (rightTab === 'theme') {
    rightPanelBody.innerHTML = `
      <div class="inspector-card">
        <div class="section-label"><span>HUD Preset Identity</span></div>
        <div class="field-row">
          <label class="field-label">Preset Name</label>
          <input class="input" id="meta-name" value="${preset.name.replace(/"/g, '&quot;')}" />
        </div>
        <div class="field-row">
          <label class="field-label">Global Style Engine</label>
          <select class="select" id="meta-theme">
            ${Object.values(HUD_STYLES).map((s) => `<option value="${s.id}" ${preset.theme === s.id ? 'selected' : ''}>${s.name}</option>`).join('')}
          </select>
        </div>
        <div class="grid-2">
          <div class="field-row">
            <label class="field-label">Primary Accent</label>
            <input type="color" id="meta-accent" value="${preset.accent}" />
          </div>
          <div class="field-row">
            <label class="field-label">Secondary Accent</label>
            <input type="color" id="meta-sec" value="${preset.secondary}" />
          </div>
        </div>
        <div class="field-row">
          <label class="field-label"><span>Master Opacity</span><code>${Math.round(preset.globalOpacity * 100)}%</code></label>
          <input type="range" id="meta-opacity" min="0.3" max="1" step="0.02" value="${preset.globalOpacity}" />
        </div>
      </div>

      <div class="inspector-card">
        <div class="section-label"><span>Quick Test Triggers</span></div>
        <button type="button" class="btn btn-sm" id="test-notif-btn">+ Send Test Notification</button>
        <button type="button" class="btn btn-sm" id="test-call-btn">📞 Simulate Incoming Call</button>
        <div class="field-row">
          <label class="field-label"><span>Simulate Battery Level</span><code>${store.state.battery.level}%</code></label>
          <input type="range" id="sim-battery" min="5" max="100" value="${store.state.battery.level}" />
        </div>
      </div>

      <div class="inspector-card">
        <div class="section-label"><span>Share / Sync Preset Text</span></div>
        <p style="font-size:11px;color:var(--studio-muted)">Copy your compact <code>AETHER1:...</code> text preset to share with friends or paste directly into the Mobile Web VR or Native Android Cardboard App.</p>
        <div class="grid-2">
          <button type="button" class="btn btn-primary btn-sm" id="quick-copy-code">Copy Share Code</button>
          <button type="button" class="btn btn-sm" id="open-share-modal-btn">Paste / Import</button>
        </div>
      </div>
    `;

    document.getElementById('meta-name')?.addEventListener('change', (e) => store.updatePresetMeta({ name: e.target.value }));
    document.getElementById('meta-theme')?.addEventListener('change', (e) => store.updatePresetMeta({ theme: e.target.value }));
    document.getElementById('meta-accent')?.addEventListener('input', (e) => store.updatePresetMeta({ accent: e.target.value, keepColors: true }));
    document.getElementById('meta-sec')?.addEventListener('input', (e) => store.updatePresetMeta({ secondary: e.target.value, keepColors: true }));
    document.getElementById('meta-opacity')?.addEventListener('input', (e) => store.updatePresetMeta({ globalOpacity: Number(e.target.value) }));

    document.getElementById('test-notif-btn')?.addEventListener('click', () => {
      const samples = [
        { app: 'DISCORD', title: 'HUD Builders', body: 'Just pasted your Iron Man preset — works great in Cardboard!' },
        { app: 'MAPS', title: 'Navigation', body: 'Turn right in 120m onto Harbor View Rd' },
        { app: 'SYSTEM', title: 'Thermal Check', body: 'GPU passthrough shader steady at 60 FPS' }
      ];
      store.pushNotification(samples[Math.floor(Math.random() * samples.length)]);
    });
    document.getElementById('test-call-btn')?.addEventListener('click', () => {
      store.updateCall({ status: 'incoming', caller: 'Tony // Lab Line', durationSec: 0 });
    });
    document.getElementById('sim-battery')?.addEventListener('input', (e) => {
      store.state.battery.simulatedOverride = true;
      store.state.battery.level = Number(e.target.value);
      store.emit(['battery']);
      renderRightPanel();
    });
    document.getElementById('quick-copy-code')?.addEventListener('click', copyShareCodeToClipboard);
    document.getElementById('open-share-modal-btn')?.addEventListener('click', openShareModal);
  } else {
    const opt = preset.optics;
    const lat = store.state.telemetry.passthroughLatencyMs;
    const ipdMm = Math.round(64 + (opt.ipdOffset || 0) * 0.35);
    rightPanelBody.innerHTML = `
      <div class="inspector-card">
        <div class="section-label"><span>Google Cardboard Pupil Distance (IPD)</span><code>${ipdMm}mm</code></div>
        <div class="grid-2">
          <button type="button" class="btn btn-sm" data-cb-preset="0">CB v1 (60mm)</button>
          <button type="button" class="btn btn-sm" data-cb-preset="1">CB v2 (64mm)</button>
          <button type="button" class="btn btn-sm" data-cb-preset="2">Wide (68mm)</button>
          <button type="button" class="btn btn-sm" data-cb-preset="3">XL Headset (72mm)</button>
        </div>
        <div class="field-row">
          <label class="field-label"><span>Fine IPD Shift</span><code>${opt.ipdOffset}px (${ipdMm}mm)</code></label>
          <input type="range" id="opt-ipd" min="-40" max="40" step="1" value="${opt.ipdOffset}" />
        </div>
      </div>

      <div class="inspector-card">
        <div class="section-label"><span>Cardboard Optics & Distortion</span></div>
        <div class="field-row">
          <label class="field-label"><span>Barrel Distortion (k1)</span><code>${opt.k1}</code></label>
          <input type="range" id="opt-k1" min="0" max="0.55" step="0.01" value="${opt.k1}" />
        </div>
        <div class="field-row">
          <label class="field-label"><span>Secondary Warp (k2)</span><code>${opt.k2}</code></label>
          <input type="range" id="opt-k2" min="0" max="0.30" step="0.01" value="${opt.k2}" />
        </div>
        <div class="field-row">
          <label class="field-label"><span>Camera FOV Zoom</span><code>${opt.fovZoom}x</code></label>
          <input type="range" id="opt-zoom" min="0.75" max="1.45" step="0.02" value="${opt.fovZoom}" />
        </div>
        <div class="field-row">
          <label class="field-label"><span>HUD Lens Safe Scale</span><code>${Math.round(opt.hudScale * 100)}%</code></label>
          <input type="range" id="opt-hudscale" min="0.65" max="1.10" step="0.01" value="${opt.hudScale}" />
        </div>
        <div class="field-row">
          <label class="field-label"><span>Stereo Depth Multiplier</span><code>${opt.stereoDepth}x</code></label>
          <input type="range" id="opt-depth" min="0" max="2" step="0.1" value="${opt.stereoDepth}" />
        </div>
      </div>

      <div class="inspector-card">
        <div class="section-label"><span>Camera & Minimal Latency</span></div>
        <div class="grid-2">
          <div class="field-row">
            <label class="field-label">Resolution</label>
            <select class="select" id="opt-res">
              <option value="480p" ${opt.resolution === '480p' ? 'selected' : ''}>480p (Fastest)</option>
              <option value="720p" ${opt.resolution === '720p' ? 'selected' : ''}>720p (Balanced)</option>
              <option value="1080p" ${opt.resolution === '1080p' ? 'selected' : ''}>1080p (Sharp)</option>
            </select>
          </div>
          <div class="field-row">
            <label class="field-label">Target FPS</label>
            <select class="select" id="opt-fps">
              <option value="60" ${opt.targetFps === 60 ? 'selected' : ''}>60 FPS</option>
              <option value="120" ${opt.targetFps === 120 ? 'selected' : ''}>120 FPS</option>
            </select>
          </div>
        </div>
        <div class="latency-box">
          <div class="field-row-inline">
            <strong>Measured Pipeline</strong>
            <span style="color:${lat <= 50 ? '#34d399' : '#f59e0b'};font-family:var(--font-mono)">~${lat}ms (${store.state.telemetry.fps} FPS)</span>
          </div>
          <div class="latency-meter"><div class="latency-meter-fill" style="width:${Math.min(100, lat)}%"></div></div>
          <div><strong>Web Engine:</strong> WebGL2 <code>desynchronized</code> + RVFC (~45–75ms on mobile browsers).</div>
          <div><strong>Sub-50ms Native App:</strong> Camera2 EIS/Distortion OFF + 120/60fps lock + event-driven <code>WHEN_DIRTY</code> GLES2 OES (~20–40ms).</div>
        </div>
      </div>
    `;

    rightPanelBody.querySelectorAll('[data-cb-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyCardboardIpdPreset(Number(btn.dataset.cbPreset));
        renderRightPanel();
      });
    });

    const bindOpt = (id, key, isNum = true, restartCam = false) => {
      document.getElementById(id)?.addEventListener('input', (e) => {
        store.updateOptics({ [key]: isNum ? Number(e.target.value) : e.target.value });
        renderRightPanel();
        if (restartCam) {
          if (window.AetherNative?.setUltraFastMode) {
            window.AetherNative.setUltraFastMode(store.state.preset.optics.resolution === '480p');
          } else if (store.state.camera.active) {
            passthrough.startCamera(store.state.camera.selectedDeviceId);
          }
        }
      });
    };
    bindOpt('opt-k1', 'k1');
    bindOpt('opt-k2', 'k2');
    bindOpt('opt-ipd', 'ipdOffset');
    bindOpt('opt-zoom', 'fovZoom');
    bindOpt('opt-hudscale', 'hudScale');
    bindOpt('opt-depth', 'stereoDepth');
    bindOpt('opt-res', 'resolution', false, true);
    bindOpt('opt-fps', 'targetFps', true, true);
  }
}

function renderWidgetSpecificInspector(sel) {
  if (sel.type === 'ai') {
    const cfg = sel.config || {};
    return `
      <div class="inspector-card">
        <div class="section-label"><span>Built-in AI Settings</span></div>
        <div class="field-row">
          <label class="field-label">AI Visual Style</label>
          <select class="select" id="ai-style-sel">
            <option value="inherit" ${cfg.aiStyle === 'inherit' ? 'selected' : ''}>Match Widget Theme</option>
            <option value="ironman" ${cfg.aiStyle === 'ironman' ? 'selected' : ''}>Iron Man Arc Core</option>
            <option value="liquidglass" ${cfg.aiStyle === 'liquidglass' ? 'selected' : ''}>Liquid Glass Spatial Orb</option>
            <option value="halo" ${cfg.aiStyle === 'halo' ? 'selected' : ''}>Halo UNSC Construct</option>
            <option value="modern" ${cfg.aiStyle === 'modern' ? 'selected' : ''}>Modern Pulse</option>
          </select>
        </div>
        <div class="field-row">
          <label class="field-label">Intelligence Provider</label>
          <select class="select" id="ai-prov-sel">
            <option value="local" ${cfg.provider === 'local' ? 'selected' : ''}>Built-in Local HUD Agent (Zero API Key)</option>
            <option value="openai" ${cfg.provider === 'openai' ? 'selected' : ''}>OpenAI-Compatible API</option>
            <option value="ollama" ${cfg.provider === 'ollama' ? 'selected' : ''}>Local Ollama Endpoint</option>
          </select>
        </div>
        <div class="field-row">
          <label class="field-label">Optional API Key (stored locally only)</label>
          <input class="input" type="password" id="ai-apikey" placeholder="sk-... (optional)" value="${store.state.ai.apiKey.replace(/"/g, '&quot;')}" />
        </div>
        <label class="switch-row">
          <span>Speak Replies Aloud (TTS)</span>
          <input type="checkbox" id="ai-autospeak" ${cfg.autoSpeak ? 'checked' : ''} />
        </label>
      </div>
    `;
  }
  if (sel.type === 'youtube') {
    return `
      <div class="inspector-card">
        <div class="section-label"><span>YouTube Stream</span></div>
        <div class="field-row">
          <label class="field-label">YouTube URL or Video ID</label>
          <input class="input" id="yt-cfg-id" value="${(sel.config?.videoId || '').replace(/"/g, '&quot;')}" placeholder="https://youtu.be/... or ID" />
        </div>
      </div>
    `;
  }
  if (sel.type === 'note') {
    return `
      <div class="inspector-card">
        <div class="section-label"><span>Custom HUD Card Text</span></div>
        <div class="field-row">
          <label class="field-label">Heading</label>
          <input class="input" id="note-head" value="${(sel.config?.heading || '').replace(/"/g, '&quot;')}" />
        </div>
        <div class="field-row">
          <label class="field-label">Body</label>
          <textarea class="textarea" id="note-body" style="min-height:58px">${sel.config?.body || ''}</textarea>
        </div>
      </div>
    `;
  }
  return '';
}

function bindWidgetInspectorEvents(sel) {
  document.getElementById('insp-title')?.addEventListener('input', (e) => store.updateWidget(sel.id, { title: e.target.value }));
  document.getElementById('insp-style')?.addEventListener('change', (e) => store.updateWidget(sel.id, { style: e.target.value }, true));
  document.getElementById('insp-accent')?.addEventListener('input', (e) => store.updateWidget(sel.id, { accentColor: e.target.value }));
  document.getElementById('insp-accent-reset')?.addEventListener('click', () => { store.updateWidget(sel.id, { accentColor: '' }, true); renderRightPanel(); });

  for (const prop of ['x', 'y', 'w', 'h']) {
    document.getElementById(`insp-${prop}`)?.addEventListener('change', (e) => {
      store.updateWidget(sel.id, { [prop]: Number(e.target.value) }, true);
    });
  }
  document.getElementById('insp-z')?.addEventListener('input', (e) => {
    document.getElementById('val-z').textContent = `${e.target.value}px`;
    store.updateWidget(sel.id, { z: Number(e.target.value) });
  });
  document.getElementById('insp-op')?.addEventListener('input', (e) => {
    document.getElementById('val-op').textContent = `${Math.round(Number(e.target.value) * 100)}%`;
    store.updateWidget(sel.id, { opacity: Number(e.target.value) });
  });
  document.getElementById('insp-sc')?.addEventListener('input', (e) => {
    document.getElementById('val-sc').textContent = `${e.target.value}x`;
    store.updateWidget(sel.id, { scale: Number(e.target.value) });
  });
  document.getElementById('insp-dup')?.addEventListener('click', () => store.duplicateWidget(sel.id));
  document.getElementById('insp-del')?.addEventListener('click', () => store.removeWidget(sel.id));

  // Type-specific bindings
  document.getElementById('ai-style-sel')?.addEventListener('change', (e) => store.updateWidget(sel.id, { config: { aiStyle: e.target.value } }, true));
  document.getElementById('ai-prov-sel')?.addEventListener('change', (e) => store.updateWidget(sel.id, { config: { provider: e.target.value } }, true));
  document.getElementById('ai-apikey')?.addEventListener('change', (e) => store.setApiKey(e.target.value));
  document.getElementById('ai-autospeak')?.addEventListener('change', (e) => store.updateWidget(sel.id, { config: { autoSpeak: e.target.checked } }));
  document.getElementById('yt-cfg-id')?.addEventListener('change', (e) => store.updateWidget(sel.id, { config: { videoId: e.target.value } }, true));
  document.getElementById('note-head')?.addEventListener('input', (e) => store.updateWidget(sel.id, { config: { heading: e.target.value } }));
  document.getElementById('note-body')?.addEventListener('input', (e) => store.updateWidget(sel.id, { config: { body: e.target.value } }));
}

function updateCameraDropdowns() {
  const devs = store.state.camera.devices || [];
  const selId = store.state.camera.selectedDeviceId;
  const isNative = store.state.isNativeAndroid;

  let optionsHtml = '';
  if (isNative) {
    optionsHtml = devs.length
      ? devs.map((d) => `<option value="${d.deviceId}" ${d.deviceId === selId ? 'selected' : ''}>${d.label}</option>`).join('')
      : `<option value="0" selected>Rear Primary Camera</option>`;
  } else {
    optionsHtml = [
      `<option value="__sim__" ${!store.state.camera.active ? 'selected' : ''}>Synthetic AR Room</option>`,
      `<option value="__rear__" ${store.state.camera.active && !selId && store.state.camera.facingMode !== 'user' ? 'selected' : ''}>Rear Camera (Auto)</option>`,
      `<option value="__front__" ${store.state.camera.active && !selId && store.state.camera.facingMode === 'user' ? 'selected' : ''}>Front Camera (Auto)</option>`,
      ...devs.map((d) => `<option value="${d.deviceId}" ${d.deviceId === selId && store.state.camera.active ? 'selected' : ''}>${d.label}</option>`)
    ].join('');
  }
  if (cameraSelectEl) cameraSelectEl.innerHTML = optionsHtml;
  if (vrCameraSelectEl) vrCameraSelectEl.innerHTML = optionsHtml;
}

// ============================================================================
// TEXT-BASED COPY & PASTE PRESET SHARING MODAL
// ============================================================================

function openShareModal() {
  const code = store.exportPresetText();
  shareExportText.value = code;
  shareImportText.value = '';
  shareErrorEl.textContent = '';
  document.getElementById('share-code-stats').textContent =
    `${code.length} chars · ${store.state.preset.widgets.length} widgets · CRC-16 verified`;
  shareModal.classList.add('open');
}

function closeShareModal() {
  shareModal.classList.remove('open');
}

async function copyShareCodeToClipboard() {
  const code = store.exportPresetText();
  try {
    await navigator.clipboard.writeText(code);
    store.showToast(`Copied AETHER1 preset code (${code.length} chars)!`);
  } catch (_) {
    openShareModal();
    shareExportText.select();
    store.showToast('Press Ctrl+C to copy preset code');
  }
}

async function copyShareLinkToClipboard() {
  const code = store.exportPresetText();
  const url = `${window.location.origin}${window.location.pathname}#hud=${encodeURIComponent(code)}`;
  try {
    await navigator.clipboard.writeText(url);
    store.showToast('Copied direct shareable URL!');
  } catch (_) {
    store.showToast('Could not access clipboard', 'error');
  }
}

// ============================================================================
// CARDBOARD VR MODE LAUNCHER (FULLSCREEN + LANDSCAPE + WAKE LOCK)
// ============================================================================

let wakeLockSentinel = null;

async function enterCardboardVrMode() {
  store.setMode('vr');
  try {
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    }
  } catch (_) {}
  try {
    if (screen.orientation?.lock) {
      await screen.orientation.lock('landscape');
    }
  } catch (_) {}
  try {
    if ('wakeLock' in navigator) {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
    }
  } catch (_) {}
  if (!store.state.camera.active && store.state.isMobileDevice) {
    passthrough.startCamera();
  }
}

async function exitCardboardVrMode() {
  store.setMode('studio');
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
  } catch (_) {}
  try {
    if (wakeLockSentinel) {
      await wakeLockSentinel.release();
      wakeLockSentinel = null;
    }
  } catch (_) {}
}

// ============================================================================
// WIRE EVENTS & STORE SUBSCRIPTIONS
// ============================================================================

function syncShellState(changedKeys) {
  const s = store.state;
  const isNative = s.isNativeAndroid;
  document.documentElement.classList.toggle('native-android', isNative);
  appRoot.classList.toggle('native-android', isNative);
  appRoot.classList.toggle('mode-vr', s.mode === 'vr');
  const isCardboard = s.mode === 'vr' || s.studioPreview === 'cardboard';
  viewportStage.classList.toggle('cardboard-active', isCardboard);
  viewportStage.classList.toggle('hud-hidden-by-gesture', s.hudHiddenByGesture);
  if (gridGuidesEl) gridGuidesEl.style.display = s.showGridGuides && s.mode === 'studio' ? 'block' : 'none';

  // Show tappable camera start banner in Web VR mode if camera is not yet streaming
  const camPrompt = document.getElementById('vr-cam-prompt');
  if (camPrompt) {
    camPrompt.classList.toggle('visible', s.mode === 'vr' && !isNative && !s.camera.active);
  }

  // Active preset pill highlight
  document.querySelectorAll('[data-load-preset]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.loadPreset === s.preset.theme);
  });

  // Preview mode toggle buttons
  document.getElementById('btn-preview-single')?.classList.toggle('active-toggle', s.studioPreview === 'single');
  document.getElementById('btn-preview-cardboard')?.classList.toggle('active-toggle', s.studioPreview === 'cardboard');
  document.getElementById('btn-toggle-grid')?.classList.toggle('active-toggle', s.showGridGuides);

  // Latency chip
  if (latencyChipEl) {
    const ms = s.telemetry.passthroughLatencyMs;
    latencyChipEl.innerHTML = `<span class="status-dot ${ms > 50 ? 'warn' : ''}"></span> ${ms}ms · ${s.telemetry.fps} FPS · ${s.camera.active ? 'LIVE CAM' : 'SIM SCENE'}`;
  }

  // Toast
  if (changedKeys.includes('toast')) {
    if (s.toast) {
      toastEl.textContent = s.toast.message;
      toastEl.className = `toast show ${s.toast.tone === 'error' ? 'error' : ''}`;
    } else {
      toastEl.classList.remove('show');
    }
  }

  if (changedKeys.includes('*') || changedKeys.includes('camera')) {
    updateCameraDropdowns();
  }

  if (changedKeys.includes('*') || changedKeys.includes('preset') || changedKeys.includes('selection')) {
    renderLeftPanel();
    renderRightPanel();
  }

  widgetRenderer.render(changedKeys);
}

store.subscribe((_, changedKeys) => syncShellState(changedKeys));

// Topbar preset pills
document.querySelectorAll('[data-load-preset]').forEach((btn) => {
  btn.addEventListener('click', () => store.loadBuiltinPreset(btn.dataset.loadPreset));
});

// Left & Right panel tabs
document.querySelectorAll('[data-left-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    leftTab = btn.dataset.leftTab;
    document.querySelectorAll('[data-left-tab]').forEach((b) => b.classList.toggle('active', b === btn));
    renderLeftPanel();
  });
});

document.querySelectorAll('[data-right-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    rightTab = btn.dataset.rightTab;
    document.querySelectorAll('[data-right-tab]').forEach((b) => b.classList.toggle('active', b === btn));
    renderRightPanel();
  });
});

const CARDBOARD_IPD_PRESETS = [
  { name: 'CB v1 (60mm)', mm: 60, ipdOffset: -12, k1: 0.34, k2: 0.14 },
  { name: 'CB v2 (64mm)', mm: 64, ipdOffset: 0, k1: 0.22, k2: 0.08 },
  { name: 'Wide (68mm)', mm: 68, ipdOffset: 12, k1: 0.22, k2: 0.08 },
  { name: 'XL Headset (72mm)', mm: 72, ipdOffset: 24, k1: 0.18, k2: 0.06 }
];
let currentIpdPresetIdx = 1;

function applyCardboardIpdPreset(idx) {
  currentIpdPresetIdx = ((idx % CARDBOARD_IPD_PRESETS.length) + CARDBOARD_IPD_PRESETS.length) % CARDBOARD_IPD_PRESETS.length;
  const p = CARDBOARD_IPD_PRESETS[currentIpdPresetIdx];
  store.updateOptics({ ipdOffset: p.ipdOffset, k1: p.k1, k2: p.k2 });
  store.showToast(`Pupil Distance: ${p.name}`);
}

function updateVrIpdLabel() {
  const btn = document.getElementById('btn-vr-ipd');
  if (!btn) return;
  const off = store.state.preset.optics.ipdOffset || 0;
  const mm = Math.round(64 + off * 0.35);
  btn.textContent = `IPD ${mm}mm`;
}

// Topbar & Toolbar actions
document.getElementById('btn-undo')?.addEventListener('click', () => store.undo());
document.getElementById('btn-redo')?.addEventListener('click', () => store.redo());
document.getElementById('btn-share')?.addEventListener('click', openShareModal);
document.getElementById('btn-launch-vr')?.addEventListener('click', enterCardboardVrMode);
document.getElementById('btn-exit-vr')?.addEventListener('click', exitCardboardVrMode);
document.getElementById('btn-vr-share')?.addEventListener('click', openShareModal);
document.getElementById('btn-vr-rotate')?.addEventListener('click', () => {
  if (window.AetherNative?.rotateCamera90) {
    const deg = window.AetherNative.rotateCamera90();
    store.showToast(`Camera Rotation Offset: +${deg}°`);
  } else {
    passthrough.switchNextCamera();
  }
});
document.getElementById('btn-vr-ipd')?.addEventListener('click', () => {
  applyCardboardIpdPreset(currentIpdPresetIdx + 1);
  updateVrIpdLabel();
});
document.getElementById('btn-vr-ipd-dec')?.addEventListener('click', () => {
  const cur = store.state.preset.optics.ipdOffset || 0;
  const next = Math.max(-40, cur - 4);
  store.updateOptics({ ipdOffset: next });
  updateVrIpdLabel();
  store.showToast(`IPD: ${Math.round(64 + next * 0.35)}mm (${next}px)`);
});
document.getElementById('btn-vr-ipd-inc')?.addEventListener('click', () => {
  const cur = store.state.preset.optics.ipdOffset || 0;
  const next = Math.min(40, cur + 4);
  store.updateOptics({ ipdOffset: next });
  updateVrIpdLabel();
  store.showToast(`IPD: ${Math.round(64 + next * 0.35)}mm (${next > 0 ? '+' : ''}${next}px)`);
});
document.getElementById('vr-cam-prompt')?.addEventListener('click', () => {
  passthrough.startCamera();
});
document.getElementById('btn-vr-preset')?.addEventListener('click', () => {
  const keys = Object.keys(BUILTIN_PRESETS);
  const next = keys[(keys.indexOf(store.state.preset.theme) + 1) % keys.length];
  store.loadBuiltinPreset(next);
});

document.getElementById('btn-preview-single')?.addEventListener('click', () => store.setStudioPreview('single'));
document.getElementById('btn-preview-cardboard')?.addEventListener('click', () => store.setStudioPreview('cardboard'));
document.getElementById('btn-toggle-grid')?.addEventListener('click', () => {
  store.state.showGridGuides = !store.state.showGridGuides;
  store.emit(['*']);
});

// Camera selectors
function handleCameraChange(val) {
  if (val === '__sim__') passthrough.stopCamera();
  else passthrough.startCamera(val);
}
cameraSelectEl?.addEventListener('change', (e) => handleCameraChange(e.target.value));
vrCameraSelectEl?.addEventListener('change', (e) => handleCameraChange(e.target.value));
document.getElementById('btn-enable-cam')?.addEventListener('click', () => {
  if (store.state.camera.active) passthrough.stopCamera();
  else passthrough.startCamera();
});

// Share modal actions
document.getElementById('btn-close-share')?.addEventListener('click', closeShareModal);
shareModal?.addEventListener('click', (e) => { if (e.target === shareModal) closeShareModal(); });
document.getElementById('btn-copy-preset-text')?.addEventListener('click', copyShareCodeToClipboard);
document.getElementById('btn-copy-preset-url')?.addEventListener('click', copyShareLinkToClipboard);
document.getElementById('btn-apply-import')?.addEventListener('click', () => {
  try {
    shareErrorEl.textContent = '';
    store.importPresetText(shareImportText.value);
    updateVrIpdLabel();
    closeShareModal();
  } catch (err) {
    shareErrorEl.textContent = err.message;
  }
});

// Gesture simulation bar buttons & keyboard shortcuts
document.querySelectorAll('[data-sim-gesture]').forEach((btn) => {
  btn.addEventListener('click', () => {
    visionGesture.triggerGesture(btn.dataset.simGesture, 0.99, () => {
      aiEngine.startVoiceListening();
    });
  });
});

window.addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea, select')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) store.redo();
    else store.undo();
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    if (store.state.mode === 'studio' && store.state.selectedWidgetId) {
      store.removeWidget(store.state.selectedWidgetId);
    }
  } else if (e.key === 'Escape' && store.state.mode === 'vr') {
    exitCardboardVrMode();
  }
});

// ============================================================================
// BOOTSTRAP
// ============================================================================

initBatteryApi();
initGyroscope();
passthrough.refreshCameras();
if (!store.state.isNativeAndroid) {
  passthrough.start();
  visionGesture.start();
}
syncShellState(['*']);
updateVrIpdLabel();

if (store.state.isNativeAndroid && window.AetherNative?.updateOptics) {
  const o = store.state.preset.optics;
  try { window.AetherNative.updateOptics(o.k1, o.k2, o.ipdOffset, o.fovZoom, o.vignette); } catch (_) {}
}

// On mobile web auto-entry, automatically request rear camera passthrough
if (store.state.mode === 'vr' && !store.state.isNativeAndroid) {
  passthrough.startCamera('__rear__');
}
