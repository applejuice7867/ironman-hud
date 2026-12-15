/**
 * AETHER HUD — Main Application Controller
 * Coordinates:
 *  - Elevated Desktop Website Studio (Modules, Layers, 3D Inspector, Custom Theme Builder, IPD & Optics)
 *  - Simplified Phone Home Screen (Hero VR Launch, Themes + Custom Theme Creator, 1-Tap Module Toggles, IPD & FOV)
 *  - Streamlined Auto-Dimming Cardboard VR Overlay
 *  - Live Device Sensors (Battery, Gyroscope, Geolocation) & Dynamic HUD Simulation Tick
 *  - Native Android Bridge & AETHER1 Text Copy/Paste Sync
 */

import {
  BUILTIN_PRESETS,
  CUSTOM_THEME_PALETTES,
  FONT_OPTIONS,
  FRAME_STYLES,
  HUD_STYLES,
  WIDGET_CATALOG
} from './core/presets.js';
import { HudStore } from './core/store.js';
import { AI_PROVIDER_DEFAULTS, HudAiEngine } from './core/ai-engine.js';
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
const fovGuidesEl = document.getElementById('stage-fov-guides');
const fovRingLeft = document.getElementById('fov-ring-left');
const fovRingRight = document.getElementById('fov-ring-right');

const leftPanelBody = document.getElementById('left-panel-body');
const rightPanelBody = document.getElementById('right-panel-body');
const phoneHomeBody = document.getElementById('phone-home-body');
const cameraSelectEl = document.getElementById('camera-select');
const latencyChipEl = document.getElementById('latency-chip');
const studioIpdChipEl = document.getElementById('studio-ipd-chip');
const vrFloatingEl = document.getElementById('vr-floating-controls');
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
  switchNextCamera: () => passthrough.switchNextCamera(),
  captureSnapshot: () => visionGesture.captureSnapshotDataUrl()
});
const widgetRenderer = new HudWidgetRenderer(store, eyeLeftEl, eyeRightEl, aiEngine, visionGesture, viewportStage);

let leftTab = 'widgets'; // 'widgets' | 'layers'
let rightTab = 'widget'; // 'widget' | 'theme' | 'optics'
let moduleSearchQuery = '';
let homeCustomBuilderOpen = false;
let homeAiSetupOpen = false;
let vrIdleTimer = null;
let lastWeatherFetchMs = 0;

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ============================================================================
// CRISP MONOCHROME SVG ICONS FOR STUDIO MODULE CATALOG
// ============================================================================

const SVG_ICONS = {
  map: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>',
  compass: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>',
  crosshair: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><line x1="22" y1="12" x2="18" y2="12"/><line x1="6" y1="12" x2="2" y2="12"/><line x1="12" y1="6" x2="12" y2="2"/><line x1="12" y1="22" x2="12" y2="18"/></svg>',
  heart: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
  cloud: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>',
  clock: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  music: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
  battery: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="16" height="10" rx="2"/><line x1="22" y1="11" x2="22" y2="13"/></svg>',
  sparkles: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>',
  scan: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="3"/></svg>',
  play: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
  bell: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
  message: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  phone: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2A19.79 19.79 0 0 1 11.19 19a19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.37 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.33 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
  radar: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="5"/><line x1="12" y1="12" x2="18" y2="6"/></svg>',
  activity: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 14l3-4 4 4 3-5"/></svg>',
  type: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/></svg>'
};

// ============================================================================
// REAL DEVICE SENSORS, LIVE OPEN-METEO WEATHER & DYNAMIC HEARTBEAT
// ============================================================================

const WMO_CODES = {
  0: 'Clear Sky', 1: 'Mainly Clear', 2: 'Partly Cloudy', 3: 'Overcast',
  45: 'Fog', 48: 'Rime Fog', 51: 'Light Drizzle', 53: 'Drizzle', 55: 'Heavy Drizzle',
  61: 'Light Rain', 63: 'Rain', 65: 'Heavy Rain', 71: 'Light Snow', 73: 'Snow',
  80: 'Rain Showers', 81: 'Heavy Showers', 95: 'Thunderstorm'
};

function degToWindCardinal(deg) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round((((deg || 0) % 360) + 360) % 360 / 45) % 8];
}

async function fetchLiveWeather(lat, lon) {
  const now = Date.now();
  if (now - lastWeatherFetchMs < 120000) return; // throttle to once every 2 minutes
  lastWeatherFetchMs = now;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,surface_pressure`;
    const res = await fetch(url);
    if (!res.ok) return;
    const data = await res.json();
    const cur = data?.current;
    if (!cur) return;
    const wx = store.state.weather;
    wx.tempC = Math.round(cur.temperature_2m ?? wx.tempC);
    wx.humidity = Math.round(cur.relative_humidity_2m ?? wx.humidity);
    wx.windKmh = Math.round(cur.wind_speed_10m ?? wx.windKmh);
    wx.windDir = degToWindCardinal(cur.wind_direction_10m);
    wx.pressureHpa = Math.round(cur.surface_pressure ?? wx.pressureHpa);
    wx.condition = WMO_CODES[cur.weather_code] || 'Local Weather';
    wx.liveLoaded = true;
    store.emit(['weather']);
  } catch (_) {}
}
window.AetherFetchLiveWeather = fetchLiveWeather;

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
    const alpha = e.alpha || 0;
    store.state.telemetry.gyro = {
      alpha,
      beta: e.beta || 45,
      gamma: e.gamma || 0,
      active: true
    };
    store.state.nav.heading = e.webkitCompassHeading != null ? e.webkitCompassHeading : (360 - alpha) % 360;
    widgetRenderer.render(['telemetry', 'nav']);
  });
}

// Live 1Hz dynamic HUD heartbeat (chrono, calls, media progress, subtle nav/vitals life)
setInterval(() => {
  const s = store.state;
  const changed = [];

  if (s.call.status === 'active') {
    s.call.durationSec += 1;
    changed.push('call');
  }

  if (s.chrono.running) {
    s.chrono.elapsedSec += 1;
    changed.push('chrono');
  } else if (s.preset.widgets.some((w) => w.type === 'clock' && w.visible)) {
    changed.push('chrono');
  }

  if (s.media.playing) {
    s.media.progress = (s.media.progress + 0.008) % 1;
    changed.push('media');
  }

  // Gentle heading drift ONLY when neither phone compass nor native sensor is active
  if (!s.telemetry.gyro.active) {
    s.nav.heading = (s.nav.heading + 1.2) % 360;
    changed.push('nav');
  }

  const bpmDrift = Math.round(Math.sin(Date.now() * 0.0011) * 3);
  s.vitals.bpm = 72 + bpmDrift;
  changed.push('vitals');

  if (changed.length && s.mode !== 'home') {
    widgetRenderer.render(changed);
  }
}, 1000);

// Native Android Bridge Callbacks (Real Phone Notifications, GPS, Compass, Steps, Media, Calls & Live Camera Vision!)
window.AetherHudReceive = {
  syncNativeNotifications(enabled, items) {
    store.syncNativeNotifications(enabled, items);
  },
  pushNotification(app, title, body, key, time) {
    store.state.notifAccessEnabled = true;
    store.pushNotification({ id: key, app, title, body, time: time || 'Now', priority: 'high' });
  },
  removeNotification(key) {
    store.removeNotificationById(key);
  },
  updateNativeMedia(title, artist) {
    store.state.media.nativeTrack = { title: title || 'Playing', artist: artist || 'Phone Audio' };
    store.state.media.playing = true;
    store.emit(['media']);
  },
  onNativeIncomingCall(caller) {
    store.updateCall({ status: 'incoming', caller: caller || 'Incoming Call', durationSec: 0 });
  },
  updateNativeLocation(lat, lon, altM, speedKmh, bearing, acc) {
    const nav = store.state.nav;
    nav.lat = Number(lat);
    nav.lon = Number(lon);
    if (altM) nav.altitudeM = Math.round(altM);
    nav.speedKmh = Number((speedKmh || 0).toFixed(1));
    nav.accuracyM = Math.round(acc || 10);
    nav.gpsActive = true;
    nav.gpsStatus = `GPS ±${nav.accuracyM}m`;
    if (bearing >= 0 && !store.state.telemetry.gyro.active) {
      nav.heading = bearing;
    }
    store.emit(['nav']);
    fetchLiveWeather(nav.lat, nav.lon);
  },
  updateNativeSensors(azimuth, pitch, roll) {
    store.state.telemetry.gyro = {
      alpha: azimuth,
      beta: 45 + pitch,
      gamma: roll,
      active: true
    };
    store.state.nav.heading = azimuth;
    if (store.state.mode !== 'home') {
      widgetRenderer.render(['telemetry', 'nav']);
    }
  },
  updateNativeSteps(steps) {
    store.state.vitals.steps = Number(steps) || 0;
    store.state.vitals.stepsReal = true;
    store.emit(['vitals']);
  },
  onNativeVisionFrame(dataUrl) {
    visionGesture.ingestNativeFrame(dataUrl);
  },
  updateNativeLatency(latencyMs, fps) {
    store.state.telemetry.passthroughLatencyMs = Math.round(latencyMs);
    store.state.telemetry.fps = Math.round(fps);
    store.state.telemetry.pipeline = 'Native Camera2 + GLES2 OES';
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
// IPD PRESETS & HELPERS
// ============================================================================

const CARDBOARD_IPD_PRESETS = [
  { name: 'CB v1 (60mm)', mm: 60, k1: 0.34, k2: 0.14 },
  { name: 'CB v2 (64mm)', mm: 64, k1: 0.22, k2: 0.08 },
  { name: 'Wide (68mm)', mm: 68, k1: 0.22, k2: 0.08 },
  { name: 'XL (72mm)', mm: 72, k1: 0.18, k2: 0.06 }
];
let currentIpdPresetIdx = 1;

function applyCardboardIpdPreset(idx) {
  currentIpdPresetIdx = ((idx % CARDBOARD_IPD_PRESETS.length) + CARDBOARD_IPD_PRESETS.length) % CARDBOARD_IPD_PRESETS.length;
  const p = CARDBOARD_IPD_PRESETS[currentIpdPresetIdx];
  store.updateOptics({ ipdMm: p.mm, k1: p.k1, k2: p.k2 });
  store.showToast(`IPD Calibrated: ${p.name}`);
}

function updateIpdReadouts() {
  const opt = store.state.preset.optics;
  const mm = Number(opt.ipdMm ?? 64).toFixed(opt.ipdMm % 1 ? 1 : 0);
  const vrIpdBtn = document.getElementById('btn-vr-ipd');
  if (vrIpdBtn) vrIpdBtn.textContent = `${mm}mm`;
  if (studioIpdChipEl) {
    studioIpdChipEl.textContent = `IPD ${mm}mm · ${opt.visorCurve ?? 22}° 3D`;
  }
  // Shift Cardboard FOV guide rings identically to HUD IPD shift!
  const shiftPct = (opt.ipdOffset || 0) * 0.125;
  if (fovRingLeft) fovRingLeft.style.transform = `translateX(${(-shiftPct).toFixed(2)}%)`;
  if (fovRingRight) fovRingRight.style.transform = `translateX(${(shiftPct).toFixed(2)}%)`;
}

// ============================================================================
// SIMPLIFIED PHONE HOME SCREEN RENDERER
// ============================================================================

const HOME_QUICK_MODULES = [
  { type: 'map', label: 'Tactical Map' },
  { type: 'compass', label: 'Compass' },
  { type: 'reticle', label: 'Reticle' },
  { type: 'battery', label: 'Battery / Shield' },
  { type: 'ai', label: 'AI Core' },
  { type: 'vitals', label: 'Biometrics' },
  { type: 'weather', label: 'Weather' },
  { type: 'media', label: 'Audio Deck' },
  { type: 'clock', label: 'Chrono' },
  { type: 'vision', label: 'Vision Scan' },
  { type: 'notifications', label: 'Alerts' },
  { type: 'youtube', label: 'YouTube' },
  { type: 'texting', label: 'SMS' },
  { type: 'calls', label: 'Calls' },
  { type: 'gestures', label: 'Radar' }
];

function renderPhoneHome() {
  if (!phoneHomeBody) return;
  const s = store.state;
  const preset = s.preset;
  const opt = preset.optics;
  const visibleCount = preset.widgets.filter((w) => w.visible).length;
  const devs = s.camera.devices || [];

  const camOptions = s.isNativeAndroid
    ? (devs.length
        ? devs.map((d) => `<option value="${esc(d.deviceId)}" ${d.deviceId === s.camera.selectedDeviceId ? 'selected' : ''}>${esc(d.label)}</option>`).join('')
        : `<option value="0">Rear Primary Camera</option>`)
    : [
        `<option value="__rear__" ${s.camera.facingMode !== 'user' ? 'selected' : ''}>Rear Camera (Auto)</option>`,
        `<option value="__front__" ${s.camera.facingMode === 'user' ? 'selected' : ''}>Front Camera (Auto)</option>`,
        ...devs.map((d) => `<option value="${esc(d.deviceId)}" ${d.deviceId === s.camera.selectedDeviceId ? 'selected' : ''}>${esc(d.label)}</option>`)
      ].join('');

  phoneHomeBody.innerHTML = `
    <header class="home-header">
      <div class="brand-group">
        <div class="brand-mark" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polygon points="12 2 21 7 21 17 12 22 3 17 3 7"/>
            <circle cx="12" cy="12" r="3"/>
          </svg>
        </div>
        <div class="brand-title">
          <h1>AETHER HUD</h1>
          <span>Cardboard 3D Visor</span>
        </div>
      </div>
      <div class="home-header-actions">
        <button type="button" class="btn btn-sm" id="home-btn-paste">Sync Code</button>
        <button type="button" class="btn btn-sm" id="home-btn-studio">Editor</button>
      </div>
    </header>

    <div class="home-grid">
      <div class="home-col">
        <!-- HERO LAUNCH CARD -->
        <div class="home-card home-hero-card">
          <div class="home-hero-top">
            <div>
              <div class="home-hero-title">${esc(preset.name)}</div>
              <div class="home-hero-sub">${esc(preset.customThemeId ? `Custom Theme · ${FRAME_STYLES[preset.frameStyle]?.name || preset.frameStyle}` : (HUD_STYLES[preset.theme]?.tagline || 'Custom 3D Curved Visor'))}</div>
            </div>
            <span class="ipd-toolbar-chip" id="home-hero-ipd-badge">IPD ${opt.ipdMm}mm</span>
          </div>
          <div class="home-hero-stats">
            <span class="home-stat-pill">${visibleCount} Active Modules</span>
            <span class="home-stat-pill" id="home-hero-curve-badge">${opt.visorCurve ?? 22}° 3D Curve</span>
            <span class="home-stat-pill">${s.isNativeAndroid ? '<30ms Native Cam' : (s.camera.active ? 'Camera Live' : 'Ready for Cam')}</span>
          </div>
          <button type="button" class="home-launch-btn" id="btn-home-launch-vr">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M2 8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-4.5l-2-3h-3l-2 3H4a2 2 0 0 1-2-2Z"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="12" r="2"/></svg>
            Enter Cardboard VR
          </button>
        </div>

        <!-- THEMES & CUSTOM THEMES -->
        <div class="home-card">
          <div class="section-label">
            <span>Visor Themes</span>
            <button type="button" class="btn btn-sm" id="home-toggle-custom-btn">${homeCustomBuilderOpen ? 'Close' : '+ Custom Theme'}</button>
          </div>
          <div class="home-theme-grid">
            ${Object.values(HUD_STYLES).map((st) => `
              <button type="button" class="home-theme-card ${preset.theme === st.id && !preset.customThemeId ? 'active' : ''}"
                style="--card-accent:${st.accent}" data-home-preset="${st.id}">
                <div class="home-theme-head">
                  <strong>${esc(st.shortName)}</strong>
                  <div class="home-theme-swatches">
                    <i style="background:${st.accent}"></i>
                    <i style="background:${st.secondary}"></i>
                  </div>
                </div>
                <span>${esc(st.tagline)}</span>
              </button>
            `).join('')}
            ${s.customThemes.map((ct) => `
              <button type="button" class="home-theme-card ${preset.customThemeId === ct.id ? 'active' : ''}"
                style="--card-accent:${ct.accent}" data-home-custom="${esc(ct.id)}">
                <div class="home-theme-head">
                  <strong>${esc(ct.name)}</strong>
                  <div class="home-theme-swatches">
                    <i style="background:${ct.accent}"></i>
                    <i style="background:${ct.secondary}"></i>
                  </div>
                </div>
                <span>Custom · ${esc(FRAME_STYLES[ct.frameStyle]?.name || ct.frameStyle)}</span>
              </button>
            `).join('')}
          </div>

          ${homeCustomBuilderOpen ? `
            <div class="home-custom-builder">
              <div class="field-row">
                <label class="field-label">Theme Name</label>
                <input class="input" id="home-ct-name" placeholder="e.g. Night Recon" value="${esc(preset.name)}" />
              </div>
              <div class="grid-3">
                <div class="field-row">
                  <label class="field-label">Accent</label>
                  <input type="color" id="home-ct-accent" value="${preset.accent}" />
                </div>
                <div class="field-row">
                  <label class="field-label">Secondary</label>
                  <input type="color" id="home-ct-sec" value="${preset.secondary}" />
                </div>
                <div class="field-row">
                  <label class="field-label">Frame</label>
                  <select class="select" id="home-ct-frame">
                    ${Object.values(FRAME_STYLES).filter((f) => f.id !== 'auto').map((f) => `
                      <option value="${f.id}" ${preset.frameStyle === f.id ? 'selected' : ''}>${f.name.split(' ')[0]}</option>
                    `).join('')}
                  </select>
                </div>
              </div>
              <button type="button" class="btn btn-primary btn-sm" id="home-ct-save">Save &amp; Apply Custom Theme</button>
            </div>
          ` : ''}
        </div>
      </div>

      <div class="home-col">
        <!-- QUICK IPD & 3D FIT -->
        <div class="home-card">
          <div class="section-label"><span>Cardboard IPD &amp; 3D Visor Fit</span><code id="home-ipd-head-val">${opt.ipdMm}mm</code></div>
          <div class="home-ipd-presets">
            ${CARDBOARD_IPD_PRESETS.map((p, idx) => `
              <button type="button" class="btn btn-sm ${Math.abs(opt.ipdMm - p.mm) < 1.5 ? 'active-toggle' : ''}" data-home-ipd="${idx}">${p.mm}mm</button>
            `).join('')}
          </div>
          <div class="field-row">
            <label class="field-label"><span>Pupil Distance (IPD)</span><code id="home-ipd-val">${opt.ipdMm}mm</code></label>
            <input type="range" id="home-ipd-slider" min="54" max="76" step="0.5" value="${opt.ipdMm}" />
          </div>
          <div class="grid-2">
            <div class="field-row">
              <label class="field-label"><span>3D Visor Curve</span><code id="home-curve-val">${opt.visorCurve ?? 22}°</code></label>
              <input type="range" id="home-curve-slider" min="0" max="34" step="1" value="${opt.visorCurve ?? 22}" />
            </div>
            <div class="field-row">
              <label class="field-label"><span>FOV Fit</span><code id="home-fov-val">${Math.round((opt.fovInset ?? 0.84) * 100)}%</code></label>
              <input type="range" id="home-fov-slider" min="0.68" max="1" step="0.02" value="${opt.fovInset ?? 0.84}" />
            </div>
          </div>
          <div class="field-row-inline">
            <select id="home-cam-select" class="select" style="flex:1">${camOptions}</select>
            <button type="button" class="btn btn-sm" id="home-btn-rotate" title="Rotate Camera 90°">Rotate 90°</button>
          </div>
        </div>

        <!-- 1-TAP MODULE TOGGLES -->
        <div class="home-card">
          <div class="section-label"><span>Active HUD Modules</span><span>Tap to toggle</span></div>
          <div class="home-module-chips">
            ${HOME_QUICK_MODULES.map((m) => {
              const active = preset.widgets.some((w) => w.type === m.type && w.visible);
              return `<button type="button" class="home-mod-chip ${active ? 'active' : ''}" data-home-mod="${m.type}">${active ? '✓ ' : '+ '}${m.label}</button>`;
            }).join('')}
          </div>
        </div>

        <!-- LIVE PHONE SERVICES & AI API KEY -->
        <div class="home-card">
          <div class="section-label">
            <span>Live Phone Links &amp; AI Key</span>
            <button type="button" class="btn btn-sm" id="home-toggle-ai-btn">${homeAiSetupOpen ? 'Hide AI' : 'AI API Key'}</button>
          </div>
          <div class="grid-3">
            <button type="button" class="btn btn-sm ${s.notifAccessEnabled ? 'active-toggle' : ''}" id="home-btn-notifs" title="Stream real Android phone notifications">
              ${s.notifAccessEnabled ? '✓ Notifs' : 'Enable Notifs'}
            </button>
            <button type="button" class="btn btn-sm ${s.nav.gpsActive ? 'active-toggle' : ''}" id="home-btn-gps" title="Lock live GPS for Map & Weather">
              ${s.nav.gpsActive ? '✓ GPS Live' : 'Lock GPS'}
            </button>
            <button type="button" class="btn btn-sm ${s.vision.neuralReady ? 'active-toggle' : ''}" id="home-btn-neural" title="Load 80-class COCO-SSD Neural Object Detection">
              ${s.vision.neuralReady ? '✓ Neural 80' : s.vision.neuralLoading ? 'Loading…' : 'Neural CV'}
            </button>
          </div>
          <div style="font-size:11px;color:var(--studio-muted);display:flex;justify-content:space-between;align-items:center">
            <span>AI: <strong style="color:var(--studio-text)">${esc(s.ai.statusText)}</strong></span>
            ${s.ai.apiKey || s.ai.provider === 'ollama' ? '<button type="button" class="btn btn-sm" id="home-btn-test-ai">Test AI</button>' : ''}
          </div>
          ${homeAiSetupOpen ? `
            <div class="home-custom-builder">
              <div class="grid-2">
                <div class="field-row">
                  <label class="field-label">AI Provider</label>
                  <select class="select" id="home-ai-prov">
                    ${Object.entries(AI_PROVIDER_DEFAULTS).map(([k, v]) => `<option value="${k}" ${s.ai.provider === k ? 'selected' : ''}>${v.label}</option>`).join('')}
                  </select>
                </div>
                <div class="field-row">
                  <label class="field-label">Model</label>
                  <input class="input" id="home-ai-model" value="${esc(s.ai.model)}" placeholder="gemini-2.5-flash / gpt-4o-mini" />
                </div>
              </div>
              <div class="field-row">
                <label class="field-label">API Key (stored locally on phone)</label>
                <input class="input" type="password" id="home-ai-key" value="${esc(s.ai.apiKey)}" placeholder="AIza... (Gemini) or sk-... (OpenAI)" />
              </div>
              ${s.ai.provider === 'openrouter' || s.ai.provider === 'ollama' ? `
                <div class="field-row">
                  <label class="field-label">Endpoint URL</label>
                  <input class="input" id="home-ai-ep" value="${esc(s.ai.apiEndpoint)}" placeholder="${AI_PROVIDER_DEFAULTS[s.ai.provider]?.endpoint || ''}" />
                </div>
              ` : ''}
              <div class="grid-2">
                <button type="button" class="btn btn-primary btn-sm" id="home-ai-save">Save Key</button>
                <button type="button" class="btn btn-sm" id="home-ai-test-inline">Test Connection</button>
              </div>
            </div>
          ` : ''}
        </div>
      </div>
    </div>
  `;

  // Bind Phone Home Screen interactions
  document.getElementById('btn-home-launch-vr')?.addEventListener('click', enterCardboardVrMode);
  document.getElementById('home-btn-studio')?.addEventListener('click', () => store.setMode('studio'));
  document.getElementById('home-btn-paste')?.addEventListener('click', openShareModal);

  phoneHomeBody.querySelectorAll('[data-home-preset]').forEach((btn) => {
    btn.addEventListener('click', () => store.loadBuiltinPreset(btn.dataset.homePreset));
  });
  phoneHomeBody.querySelectorAll('[data-home-custom]').forEach((btn) => {
    btn.addEventListener('click', () => store.applyCustomTheme(btn.dataset.homeCustom));
  });
  document.getElementById('home-toggle-custom-btn')?.addEventListener('click', () => {
    homeCustomBuilderOpen = !homeCustomBuilderOpen;
    renderPhoneHome();
  });
  document.getElementById('home-ct-save')?.addEventListener('click', () => {
    const name = document.getElementById('home-ct-name')?.value || 'Custom Visor';
    const accent = document.getElementById('home-ct-accent')?.value || preset.accent;
    const secondary = document.getElementById('home-ct-sec')?.value || preset.secondary;
    const frameStyle = document.getElementById('home-ct-frame')?.value || 'hologram';
    store.saveCustomTheme({ name, accent, secondary, frameStyle });
    homeCustomBuilderOpen = false;
    renderPhoneHome();
  });

  phoneHomeBody.querySelectorAll('[data-home-ipd]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyCardboardIpdPreset(Number(btn.dataset.homeIpd));
      renderPhoneHome();
    });
  });
  document.getElementById('home-ipd-slider')?.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    store.updateOptics({ ipdMm: val });
    const hVal = document.getElementById('home-ipd-val');
    const hHead = document.getElementById('home-ipd-head-val');
    const hBadge = document.getElementById('home-hero-ipd-badge');
    if (hVal) hVal.textContent = `${val}mm`;
    if (hHead) hHead.textContent = `${val}mm`;
    if (hBadge) hBadge.textContent = `IPD ${val}mm`;
  });
  document.getElementById('home-curve-slider')?.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    store.updateOptics({ visorCurve: val });
    const el = document.getElementById('home-curve-val');
    const hb = document.getElementById('home-hero-curve-badge');
    if (el) el.textContent = `${val}°`;
    if (hb) hb.textContent = `${val}° 3D Curve`;
  });
  document.getElementById('home-fov-slider')?.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    store.updateOptics({ fovInset: val });
    const el = document.getElementById('home-fov-val');
    if (el) el.textContent = `${Math.round(val * 100)}%`;
  });
  document.getElementById('home-cam-select')?.addEventListener('change', (e) => handleCameraChange(e.target.value));
  document.getElementById('home-btn-rotate')?.addEventListener('click', handleRotateCamera);

  phoneHomeBody.querySelectorAll('[data-home-mod]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.toggleWidgetType(btn.dataset.homeMod);
      renderPhoneHome();
    });
  });

  // Live phone links & AI key setup bindings
  document.getElementById('home-btn-notifs')?.addEventListener('click', () => {
    if (window.AetherNative?.openNotificationSettings) {
      window.AetherNative.openNotificationSettings();
    } else {
      store.showToast('Install the Android APK to stream live phone notifications');
    }
  });
  document.getElementById('home-btn-gps')?.addEventListener('click', () => {
    if (window.AetherNative?.requestLocationNow) {
      window.AetherNative.requestLocationNow();
      store.showToast('Locking Android GPS for Map & Weather...');
      return;
    }
    if (!navigator.geolocation) {
      store.showToast('Geolocation unavailable in this browser', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        store.state.nav.lat = Number(pos.coords.latitude.toFixed(6));
        store.state.nav.lon = Number(pos.coords.longitude.toFixed(6));
        store.state.nav.altitudeM = Math.round(pos.coords.altitude || 42);
        store.state.nav.gpsActive = true;
        store.showToast(`GPS Locked (${store.state.nav.lat.toFixed(3)}, ${store.state.nav.lon.toFixed(3)})`);
        fetchLiveWeather(store.state.nav.lat, store.state.nav.lon);
        store.emit(['nav']);
        renderPhoneHome();
      },
      () => store.showToast('Location permission denied', 'error'),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  });
  document.getElementById('home-btn-neural')?.addEventListener('click', async () => {
    await visionGesture.enableNeuralModel();
    renderPhoneHome();
  });
  document.getElementById('home-toggle-ai-btn')?.addEventListener('click', () => {
    homeAiSetupOpen = !homeAiSetupOpen;
    renderPhoneHome();
  });
  document.getElementById('home-ai-prov')?.addEventListener('change', (e) => {
    const prov = e.target.value;
    store.updateAiConfig({ provider: prov, model: AI_PROVIDER_DEFAULTS[prov]?.model || '' });
    renderPhoneHome();
  });
  const saveHomeAi = () => {
    const provider = document.getElementById('home-ai-prov')?.value || store.state.ai.provider;
    const model = document.getElementById('home-ai-model')?.value || AI_PROVIDER_DEFAULTS[provider]?.model || '';
    const apiKey = document.getElementById('home-ai-key')?.value || '';
    const apiEndpoint = document.getElementById('home-ai-ep')?.value ?? store.state.ai.apiEndpoint;
    store.updateAiConfig({ provider, model, apiKey, apiEndpoint });
  };
  document.getElementById('home-ai-save')?.addEventListener('click', () => {
    saveHomeAi();
    store.showToast(`Saved ${store.state.ai.provider.toUpperCase()} AI configuration`);
    renderPhoneHome();
  });
  document.getElementById('home-ai-test-inline')?.addEventListener('click', async () => {
    saveHomeAi();
    await aiEngine.testConnection();
    renderPhoneHome();
  });
  document.getElementById('home-btn-test-ai')?.addEventListener('click', async () => {
    await aiEngine.testConnection();
    renderPhoneHome();
  });
}

// ============================================================================
// DESKTOP STUDIO LEFT PANEL (Modules Catalog & Layers)
// ============================================================================

function renderLeftPanel() {
  if (leftTab === 'widgets') {
    const categories = ['Navigation', 'Spatial', 'Telemetry', 'Environment', 'Intelligence', 'Media', 'Comms', 'System', 'Custom'];
    const q = moduleSearchQuery.trim().toLowerCase();

    const groupsHtml = categories
      .map((cat) => {
        const items = WIDGET_CATALOG.filter((w) =>
          w.category === cat && (!q || w.name.toLowerCase().includes(q) || w.description.toLowerCase().includes(q))
        );
        if (!items.length) return '';
        return `
          <div>
            <div class="section-label"><span>${cat}</span><span>${items.length}</span></div>
            <div class="catalog-grid">
              ${items.map((w) => `
                <button type="button" class="catalog-item" data-add-widget="${w.type}">
                  <div class="catalog-icon">${SVG_ICONS[w.icon] || '+'}</div>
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

    leftPanelBody.innerHTML = `
      <input type="search" class="search-box" id="module-search-input" placeholder="Search 17 HUD modules..." value="${esc(moduleSearchQuery)}" />
      ${groupsHtml || '<div style="color:var(--studio-muted);font-size:12px;padding:8px">No matching modules.</div>'}
    `;

    const searchInput = document.getElementById('module-search-input');
    searchInput?.addEventListener('input', (e) => {
      moduleSearchQuery = e.target.value;
      renderLeftPanel();
      const refreshed = document.getElementById('module-search-input');
      if (refreshed) {
        refreshed.focus();
        refreshed.setSelectionRange(moduleSearchQuery.length, moduleSearchQuery.length);
      }
    });

    leftPanelBody.querySelectorAll('[data-add-widget]').forEach((btn) => {
      btn.addEventListener('click', () => store.addWidget(btn.dataset.addWidget));
    });
  } else {
    const widgets = store.state.preset.widgets;
    leftPanelBody.innerHTML = `
      <div class="section-label">
        <span>Active Visor Layers</span>
        <span>${widgets.length}</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:5px">
        ${widgets.map((w) => `
          <div class="layer-item ${w.id === store.state.selectedWidgetId ? 'selected' : ''}" data-select-layer="${w.id}">
            <div style="min-width:0;flex:1">
              <div class="layer-name">${esc(w.title)}</div>
              <div class="layer-type">${w.type} · Z:${w.z} · ${w.frameStyle || 'auto'}</div>
            </div>
            <div class="layer-actions">
              <button type="button" class="mini-icon-btn" data-layer-vis="${w.id}" title="Toggle Visibility">${w.visible ? '●' : '○'}</button>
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

// ============================================================================
// DESKTOP STUDIO RIGHT INSPECTOR (Module / Themes & Custom Builder / Optics & IPD)
// ============================================================================

function renderRightPanel() {
  const preset = store.state.preset;
  const sel = preset.widgets.find((w) => w.id === store.state.selectedWidgetId);

  if (rightTab === 'widget') {
    if (!sel) {
      rightPanelBody.innerHTML = `<div class="inspector-card"><p style="color:var(--studio-muted)">Click any HUD module on the 3D visor stage to adjust its frame style, 3D curvature depth, opacity, and settings.</p></div>`;
      return;
    }

    rightPanelBody.innerHTML = `
      <div class="inspector-card">
        <div class="section-label"><span>Selected Module</span><code>${sel.type.toUpperCase()}</code></div>
        <div class="field-row">
          <label class="field-label">Label</label>
          <input class="input" id="insp-title" value="${esc(sel.title)}" />
        </div>
        <div class="grid-2">
          <div class="field-row">
            <label class="field-label">Frame Shape</label>
            <select class="select" id="insp-frame">
              ${Object.values(FRAME_STYLES).map((f) => `<option value="${f.id}" ${(sel.frameStyle || 'auto') === f.id ? 'selected' : ''}>${f.name}</option>`).join('')}
            </select>
          </div>
          <div class="field-row">
            <label class="field-label">Material Theme</label>
            <select class="select" id="insp-style">
              <option value="inherit" ${sel.style === 'inherit' ? 'selected' : ''}>Inherit Preset</option>
              <option value="ironman" ${sel.style === 'ironman' ? 'selected' : ''}>Iron Man</option>
              <option value="halo" ${sel.style === 'halo' ? 'selected' : ''}>Halo MJOLNIR</option>
              <option value="modern" ${sel.style === 'modern' ? 'selected' : ''}>Modern Minimal</option>
              <option value="liquidglass" ${sel.style === 'liquidglass' ? 'selected' : ''}>Liquid Glass</option>
            </select>
          </div>
        </div>
        <div class="grid-2" style="align-items:center">
          <div class="field-row">
            <label class="field-label">Accent Override</label>
            <div style="display:flex;gap:5px;align-items:center">
              <input type="color" id="insp-accent" value="${sel.accentColor || preset.accent}" />
              <button type="button" class="btn btn-sm" id="insp-accent-reset">Reset</button>
            </div>
          </div>
          <label class="switch-row" style="margin-top:12px">
            <span>Show Header</span>
            <input type="checkbox" id="insp-header" ${sel.showHeader !== false ? 'checked' : ''} />
          </label>
        </div>
      </div>

      <div class="inspector-card">
        <div class="section-label"><span>3D Visor Transform</span><code>STEREO</code></div>
        <div class="grid-4">
          <div class="field-row"><label class="field-label">X%</label><input class="input" type="number" id="insp-x" value="${Math.round(sel.x)}" min="0" max="92" /></div>
          <div class="field-row"><label class="field-label">Y%</label><input class="input" type="number" id="insp-y" value="${Math.round(sel.y)}" min="0" max="92" /></div>
          <div class="field-row"><label class="field-label">W%</label><input class="input" type="number" id="insp-w" value="${Math.round(sel.w)}" min="10" max="90" /></div>
          <div class="field-row"><label class="field-label">H%</label><input class="input" type="number" id="insp-h" value="${Math.round(sel.h)}" min="6" max="90" /></div>
        </div>
        <div class="field-row">
          <label class="field-label"><span>3D Depth (Z Pop)</span><code id="val-z">${sel.z}px</code></label>
          <input type="range" id="insp-z" min="-10" max="24" step="1" value="${sel.z}" />
        </div>
        <div class="grid-2">
          <div class="field-row">
            <label class="field-label"><span>Yaw Tilt</span><code id="val-yaw">${sel.yaw || 0}°</code></label>
            <input type="range" id="insp-yaw" min="-25" max="25" step="1" value="${sel.yaw || 0}" />
          </div>
          <div class="field-row">
            <label class="field-label"><span>Pitch Tilt</span><code id="val-pitch">${sel.pitch || 0}°</code></label>
            <input type="range" id="insp-pitch" min="-20" max="20" step="1" value="${sel.pitch || 0}" />
          </div>
        </div>
        <div class="grid-2">
          <div class="field-row">
            <label class="field-label"><span>Opacity</span><code id="val-op">${Math.round(sel.opacity * 100)}%</code></label>
            <input type="range" id="insp-op" min="0.2" max="1" step="0.02" value="${sel.opacity}" />
          </div>
          <div class="field-row">
            <label class="field-label"><span>Scale</span><code id="val-sc">${sel.scale}x</code></label>
            <input type="range" id="insp-sc" min="0.6" max="1.4" step="0.05" value="${sel.scale}" />
          </div>
        </div>
        <div class="grid-2">
          <button type="button" class="btn btn-sm" id="insp-dup">Duplicate</button>
          <button type="button" class="btn btn-sm btn-danger" id="insp-del">Remove</button>
        </div>
      </div>

      ${renderWidgetSpecificInspector(sel)}
    `;

    bindWidgetInspectorEvents(sel);
  } else if (rightTab === 'theme') {
    const customThemes = store.state.customThemes;
    rightPanelBody.innerHTML = `
      <div class="inspector-card">
        <div class="section-label"><span>Custom Theme Studio</span><code>LIVE</code></div>
        <div class="field-row">
          <label class="field-label">Theme / Preset Name</label>
          <input class="input" id="meta-name" value="${esc(preset.name)}" />
        </div>
        <div class="grid-2">
          <div class="field-row">
            <label class="field-label">Base Visual Style</label>
            <select class="select" id="meta-theme">
              ${Object.values(HUD_STYLES).map((s) => `<option value="${s.id}" ${preset.theme === s.id ? 'selected' : ''}>${s.shortName}</option>`).join('')}
            </select>
          </div>
          <div class="field-row">
            <label class="field-label">Global Frame</label>
            <select class="select" id="meta-frame">
              ${Object.values(FRAME_STYLES).filter((f) => f.id !== 'auto').map((f) => `<option value="${f.id}" ${preset.frameStyle === f.id ? 'selected' : ''}>${f.name}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="grid-3">
          <div class="field-row">
            <label class="field-label">Primary</label>
            <input type="color" id="meta-accent" value="${preset.accent}" />
          </div>
          <div class="field-row">
            <label class="field-label">Secondary</label>
            <input type="color" id="meta-sec" value="${preset.secondary}" />
          </div>
          <div class="field-row">
            <label class="field-label">Surface Tint</label>
            <input type="color" id="meta-tint" value="${preset.surfaceTint || '#041d2e'}" />
          </div>
        </div>
        <div class="field-row">
          <label class="field-label"><span>Panel Fill Opacity (0% = Pure Hologram)</span><code>${Math.round((preset.surfaceOpacity ?? 0.2) * 100)}%</code></label>
          <input type="range" id="meta-surf-op" min="0" max="0.75" step="0.02" value="${preset.surfaceOpacity ?? 0.2}" />
        </div>
        <div class="grid-2">
          <div class="field-row">
            <label class="field-label"><span>Glow</span><code>${Math.round((preset.glowIntensity ?? 0.6) * 100)}%</code></label>
            <input type="range" id="meta-glow" min="0" max="1.3" step="0.05" value="${preset.glowIntensity ?? 0.6}" />
          </div>
          <div class="field-row">
            <label class="field-label"><span>Master Alpha</span><code>${Math.round(preset.globalOpacity * 100)}%</code></label>
            <input type="range" id="meta-opacity" min="0.3" max="1" step="0.02" value="${preset.globalOpacity}" />
          </div>
        </div>
        <div class="grid-2">
          <div class="field-row">
            <label class="field-label">Typography</label>
            <select class="select" id="meta-font">
              ${FONT_OPTIONS.map((f) => `<option value="${f.id}" ${(preset.fontId || 'orbitron') === f.id ? 'selected' : ''}>${f.name}</option>`).join('')}
            </select>
          </div>
          <div class="field-row">
            <label class="field-label">Visor Chrome</label>
            <select class="select" id="meta-visor">
              <option value="ironman" ${preset.visorOverlay === 'ironman' ? 'selected' : ''}>Iron Man Arcs</option>
              <option value="halo" ${preset.visorOverlay === 'halo' ? 'selected' : ''}>Halo Hex Visor</option>
              <option value="none" ${preset.visorOverlay === 'none' ? 'selected' : ''}>None (Open)</option>
            </select>
          </div>
        </div>
        <div class="field-row">
          <label class="field-label">AI Persona Name</label>
          <input class="input" id="meta-persona" value="${esc(preset.aiPersona || HUD_STYLES[preset.theme]?.aiPersona || 'AETHER')}" />
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-save-custom-theme">Save as Custom Theme</button>
      </div>

      <div class="inspector-card">
        <div class="section-label"><span>Quick Custom Palettes</span></div>
        <div class="palette-grid">
          ${CUSTOM_THEME_PALETTES.map((p, i) => `
            <button type="button" class="palette-chip" data-palette-idx="${i}">
              <span class="swatch-dot" style="background:${p.accent}"></span>
              <span>${p.name}</span>
            </button>
          `).join('')}
        </div>
        ${customThemes.length ? `
          <div class="section-label" style="margin-top:4px"><span>Your Saved Themes</span><span>${customThemes.length}</span></div>
          <div style="display:flex;flex-direction:column;gap:5px">
            ${customThemes.map((ct) => `
              <div class="saved-theme-row">
                <span class="swatch-dot" style="background:${ct.accent}"></span>
                <span style="flex:1;font-size:11.5px;font-weight:500">${esc(ct.name)}</span>
                <button type="button" class="btn btn-sm" data-apply-ct="${esc(ct.id)}">Apply</button>
                <button type="button" class="mini-icon-btn danger" data-del-ct="${esc(ct.id)}" title="Delete">✕</button>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>

      <div class="inspector-card">
        <div class="section-label"><span>Live Event Triggers</span></div>
        <div class="grid-2">
          <button type="button" class="btn btn-sm" id="test-notif-btn">+ Test Alert</button>
          <button type="button" class="btn btn-sm" id="test-call-btn">Test Call</button>
        </div>
        <div class="field-row">
          <label class="field-label"><span>Simulate Battery / Shield</span><code>${store.state.battery.level}%</code></label>
          <input type="range" id="sim-battery" min="5" max="100" value="${store.state.battery.level}" />
        </div>
      </div>
    `;

    document.getElementById('meta-name')?.addEventListener('change', (e) => store.updatePresetMeta({ name: e.target.value }));
    document.getElementById('meta-theme')?.addEventListener('change', (e) => store.updatePresetMeta({ theme: e.target.value }));
    document.getElementById('meta-frame')?.addEventListener('change', (e) => store.updatePresetMeta({ frameStyle: e.target.value, keepColors: true }));
    document.getElementById('meta-accent')?.addEventListener('input', (e) => store.updatePresetMeta({ accent: e.target.value, keepColors: true }));
    document.getElementById('meta-sec')?.addEventListener('input', (e) => store.updatePresetMeta({ secondary: e.target.value, keepColors: true }));
    document.getElementById('meta-tint')?.addEventListener('input', (e) => store.updatePresetMeta({ surfaceTint: e.target.value, keepColors: true }));
    document.getElementById('meta-surf-op')?.addEventListener('input', (e) => {
      store.updatePresetMeta({ surfaceOpacity: Number(e.target.value), keepColors: true });
      renderRightPanel();
    });
    document.getElementById('meta-glow')?.addEventListener('input', (e) => {
      store.updatePresetMeta({ glowIntensity: Number(e.target.value), keepColors: true });
      renderRightPanel();
    });
    document.getElementById('meta-opacity')?.addEventListener('input', (e) => {
      store.updatePresetMeta({ globalOpacity: Number(e.target.value), keepColors: true });
      renderRightPanel();
    });
    document.getElementById('meta-font')?.addEventListener('change', (e) => store.updatePresetMeta({ fontId: e.target.value, keepColors: true }));
    document.getElementById('meta-visor')?.addEventListener('change', (e) => store.updatePresetMeta({ visorOverlay: e.target.value, keepColors: true }));
    document.getElementById('meta-persona')?.addEventListener('change', (e) => store.updatePresetMeta({ aiPersona: e.target.value, keepColors: true }));

    document.getElementById('btn-save-custom-theme')?.addEventListener('click', () => {
      store.saveCustomTheme({
        name: document.getElementById('meta-name')?.value || 'Custom HUD Theme',
        baseStyle: preset.theme,
        accent: preset.accent,
        secondary: preset.secondary,
        surfaceTint: preset.surfaceTint,
        surfaceOpacity: preset.surfaceOpacity,
        frameStyle: preset.frameStyle,
        fontId: preset.fontId,
        glowIntensity: preset.glowIntensity,
        visorOverlay: preset.visorOverlay,
        aiPersona: preset.aiPersona
      });
      renderRightPanel();
    });

    rightPanelBody.querySelectorAll('[data-palette-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.applyPaletteTemplate(CUSTOM_THEME_PALETTES[Number(btn.dataset.paletteIdx)]);
        renderRightPanel();
      });
    });
    rightPanelBody.querySelectorAll('[data-apply-ct]').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.applyCustomTheme(btn.dataset.applyCt);
        renderRightPanel();
      });
    });
    rightPanelBody.querySelectorAll('[data-del-ct]').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.deleteCustomTheme(btn.dataset.delCt);
        renderRightPanel();
      });
    });

    document.getElementById('test-notif-btn')?.addEventListener('click', () => {
      const samples = [
        { app: 'NAV', title: 'Waypoint Alert', body: 'Approaching ALPHA BASE in 180m' },
        { app: 'COMMS', title: 'Squad Sync', body: 'Custom ODST theme code synced to Cardboard' },
        { app: 'SYSTEM', title: 'Optics Lock', body: 'IPD stereo alignment verified at 60 FPS' }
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
  } else {
    const opt = preset.optics;
    const lat = store.state.telemetry.passthroughLatencyMs;
    const ipdMm = opt.ipdMm ?? 64;
    const pupilSpread = 16 + ((ipdMm - 54) / 22) * 20; // visual % from center (16%..36%)

    rightPanelBody.innerHTML = `
      <div class="inspector-card">
        <div class="section-label"><span>IPD · HUD + Cam Sync</span><code id="opt-ipd-head">${ipdMm}mm</code></div>
        <div class="ipd-visual-bar">
          <div class="ipd-nose-line"></div>
          <div class="ipd-pupil-ring" id="ipd-ring-l" style="left:${(50 - pupilSpread).toFixed(1)}%"></div>
          <div class="ipd-pupil-ring" id="ipd-ring-r" style="left:${(50 + pupilSpread).toFixed(1)}%"></div>
          <span class="ipd-visual-readout" id="ipd-vis-readout">${ipdMm}mm (${opt.ipdOffset > 0 ? '+' : ''}${opt.ipdOffset}px)</span>
        </div>
        <div class="grid-2">
          ${CARDBOARD_IPD_PRESETS.map((p, i) => `
            <button type="button" class="btn btn-sm ${Math.abs(ipdMm - p.mm) < 1.2 ? 'active-toggle' : ''}" data-cb-preset="${i}">${p.name}</button>
          `).join('')}
        </div>
        <div class="field-row">
          <label class="field-label"><span>Exact IPD (mm)</span><code id="val-ipd-mm">${ipdMm}mm</code></label>
          <input type="range" id="opt-ipd-mm" min="54" max="76" step="0.5" value="${ipdMm}" />
        </div>
      </div>

      <div class="inspector-card">
        <div class="section-label"><span>3D Curvature &amp; Field of View</span><code>3D VISOR</code></div>
        <div class="field-row">
          <label class="field-label"><span>3D Visor Wrap Curvature</span><code id="val-curve">${opt.visorCurve ?? 22}°</code></label>
          <input type="range" id="opt-curve" min="0" max="34" step="1" value="${opt.visorCurve ?? 22}" />
        </div>
        <div class="field-row">
          <label class="field-label"><span>FOV Sweet-Spot Inset</span><code id="val-fov-inset">${Math.round((opt.fovInset ?? 0.84) * 100)}%</code></label>
          <input type="range" id="opt-fov-inset" min="0.68" max="1.0" step="0.01" value="${opt.fovInset ?? 0.84}" />
        </div>
        <div class="field-row">
          <label class="field-label"><span>Stereo 3D Depth Multiplier</span><code id="val-depth">${opt.stereoDepth}x</code></label>
          <input type="range" id="opt-depth" min="0" max="2.4" step="0.1" value="${opt.stereoDepth}" />
        </div>
        <div class="field-row">
          <label class="field-label"><span>Head-Motion 3D Inertia</span><code id="val-parallax">${Math.round((opt.gyroParallax ?? 0.65) * 100)}%</code></label>
          <input type="range" id="opt-parallax" min="0" max="1.2" step="0.05" value="${opt.gyroParallax ?? 0.65}" />
        </div>
      </div>

      <div class="inspector-card">
        <div class="section-label"><span>Cardboard Lens &amp; Camera</span></div>
        <div class="grid-2">
          <div class="field-row">
            <label class="field-label"><span>Barrel k1</span><code id="val-k1">${opt.k1}</code></label>
            <input type="range" id="opt-k1" min="0" max="0.5" step="0.01" value="${opt.k1}" />
          </div>
          <div class="field-row">
            <label class="field-label"><span>Warp k2</span><code id="val-k2">${opt.k2}</code></label>
            <input type="range" id="opt-k2" min="0" max="0.28" step="0.01" value="${opt.k2}" />
          </div>
        </div>
        <div class="grid-2">
          <div class="field-row">
            <label class="field-label"><span>Cam Zoom</span><code id="val-zoom">${opt.fovZoom}x</code></label>
            <input type="range" id="opt-zoom" min="0.75" max="1.45" step="0.02" value="${opt.fovZoom}" />
          </div>
          <div class="field-row">
            <label class="field-label"><span>HUD Scale</span><code id="val-hudscale">${Math.round(opt.hudScale * 100)}%</code></label>
            <input type="range" id="opt-hudscale" min="0.68" max="1.10" step="0.01" value="${opt.hudScale}" />
          </div>
        </div>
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
            <strong>Passthrough Pipeline</strong>
            <span style="color:${lat <= 50 ? '#34d399' : '#f59e0b'};font-family:var(--font-mono)">~${lat}ms (${store.state.telemetry.fps} FPS)</span>
          </div>
          <div class="latency-meter"><div class="latency-meter-fill" style="width:${Math.min(100, lat)}%"></div></div>
          <div>IPD shifts camera warp, 3D HUD perspective centers &amp; vision target boxes together.</div>
        </div>
      </div>
    `;

    rightPanelBody.querySelectorAll('[data-cb-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyCardboardIpdPreset(Number(btn.dataset.cbPreset));
        renderRightPanel();
      });
    });

    const syncOptLabels = () => {
      const o = store.state.preset.optics;
      const curMm = o.ipdMm ?? 64;
      const sp = 16 + ((curMm - 54) / 22) * 20;
      const rl = document.getElementById('ipd-ring-l');
      const rr = document.getElementById('ipd-ring-r');
      const vr = document.getElementById('ipd-vis-readout');
      if (rl) rl.style.left = `${(50 - sp).toFixed(1)}%`;
      if (rr) rr.style.left = `${(50 + sp).toFixed(1)}%`;
      if (vr) vr.textContent = `${curMm}mm (${o.ipdOffset > 0 ? '+' : ''}${o.ipdOffset}px)`;
      const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
      setTxt('opt-ipd-head', `${curMm}mm`);
      setTxt('val-ipd-mm', `${curMm}mm`);
      setTxt('val-curve', `${o.visorCurve ?? 22}°`);
      setTxt('val-fov-inset', `${Math.round((o.fovInset ?? 0.84) * 100)}%`);
      setTxt('val-depth', `${o.stereoDepth}x`);
      setTxt('val-parallax', `${Math.round((o.gyroParallax ?? 0.65) * 100)}%`);
      setTxt('val-k1', String(o.k1));
      setTxt('val-k2', String(o.k2));
      setTxt('val-zoom', `${o.fovZoom}x`);
      setTxt('val-hudscale', `${Math.round(o.hudScale * 100)}%`);
    };

    const bindOpt = (id, key, isNum = true, restartCam = false) => {
      document.getElementById(id)?.addEventListener('input', (e) => {
        store.updateOptics({ [key]: isNum ? Number(e.target.value) : e.target.value });
        syncOptLabels();
        if (restartCam) {
          if (window.AetherNative?.setUltraFastMode) {
            window.AetherNative.setUltraFastMode(store.state.preset.optics.resolution === '480p');
          } else if (store.state.camera.active) {
            passthrough.startCamera(store.state.camera.selectedDeviceId);
          }
        }
      });
    };
    bindOpt('opt-ipd-mm', 'ipdMm');
    bindOpt('opt-curve', 'visorCurve');
    bindOpt('opt-fov-inset', 'fovInset');
    bindOpt('opt-depth', 'stereoDepth');
    bindOpt('opt-parallax', 'gyroParallax');
    bindOpt('opt-k1', 'k1');
    bindOpt('opt-k2', 'k2');
    bindOpt('opt-zoom', 'fovZoom');
    bindOpt('opt-hudscale', 'hudScale');
    bindOpt('opt-res', 'resolution', false, true);
    bindOpt('opt-fps', 'targetFps', true, true);
  }
}

function renderWidgetSpecificInspector(sel) {
  if (sel.type === 'ai') {
    const cfg = sel.config || {};
    const ai = store.state.ai;
    return `
      <div class="inspector-card">
        <div class="section-label"><span>AI API Key &amp; Provider</span><code>${esc(ai.provider.toUpperCase())}</code></div>
        <div class="field-row">
          <label class="field-label">AI Visual Core</label>
          <select class="select" id="ai-style-sel">
            <option value="inherit" ${cfg.aiStyle === 'inherit' ? 'selected' : ''}>Match Active Theme</option>
            <option value="ironman" ${cfg.aiStyle === 'ironman' ? 'selected' : ''}>Iron Man Arc Core</option>
            <option value="halo" ${cfg.aiStyle === 'halo' ? 'selected' : ''}>Halo UNSC Hex Construct</option>
            <option value="liquidglass" ${cfg.aiStyle === 'liquidglass' ? 'selected' : ''}>Liquid Glass Orb</option>
            <option value="modern" ${cfg.aiStyle === 'modern' ? 'selected' : ''}>Modern Pulse</option>
          </select>
        </div>
        <div class="field-row">
          <label class="field-label">Provider</label>
          <select class="select" id="ai-prov-sel">
            ${Object.entries(AI_PROVIDER_DEFAULTS).map(([k, v]) => `<option value="${k}" ${ai.provider === k ? 'selected' : ''}>${v.label}</option>`).join('')}
          </select>
        </div>
        <div class="field-row">
          <label class="field-label">API Key (auto-detects Gemini / OpenAI)</label>
          <input class="input" type="password" id="ai-apikey" placeholder="AIza... (Gemini) or sk-... (OpenAI)" value="${esc(ai.apiKey)}" />
        </div>
        <div class="grid-2">
          <div class="field-row">
            <label class="field-label">Model</label>
            <input class="input" id="ai-model" value="${esc(ai.model)}" placeholder="gemini-2.5-flash" />
          </div>
          <div class="field-row">
            <label class="field-label">Status</label>
            <button type="button" class="btn btn-primary btn-sm" id="ai-test-btn" style="width:100%">Test API Key</button>
          </div>
        </div>
        <div class="field-row">
          <label class="field-label">Custom Endpoint (optional)</label>
          <input class="input" id="ai-endpoint" value="${esc(ai.apiEndpoint)}" placeholder="${AI_PROVIDER_DEFAULTS[ai.provider]?.endpoint || 'Default provider URL'}" />
        </div>
        <label class="switch-row">
          <span>Speak Replies Aloud (TTS)</span>
          <input type="checkbox" id="ai-autospeak" ${ai.autoSpeak || cfg.autoSpeak ? 'checked' : ''} />
        </label>
      </div>
    `;
  }
  if (sel.type === 'battery') {
    const v = sel.config?.styleVariant || 'auto';
    return `
      <div class="inspector-card">
        <div class="section-label"><span>Battery / Shield Display</span></div>
        <div class="field-row">
          <label class="field-label">Visual Mode</label>
          <select class="select" id="bat-var-sel">
            <option value="auto" ${v === 'auto' ? 'selected' : ''}>Auto (Match Theme)</option>
            <option value="arc" ${v === 'arc' ? 'selected' : ''}>Iron Man Arc Reactor Ring</option>
            <option value="shield" ${v === 'shield' ? 'selected' : ''}>Halo MJOLNIR Shield Arc</option>
            <option value="pill" ${v === 'pill' ? 'selected' : ''}>Minimal Bar</option>
          </select>
        </div>
      </div>
    `;
  }
  if (sel.type === 'map') {
    const mMode = sel.config?.mapMode || 'live';
    return `
      <div class="inspector-card">
        <div class="section-label"><span>GPS &amp; Google Maps</span></div>
        <div class="field-row">
          <label class="field-label">Map Renderer</label>
          <select class="select" id="map-mode-sel">
            <option value="live" ${mMode === 'live' ? 'selected' : ''}>Live GPS Dark Street Tiles + Heading</option>
            <option value="gmaps" ${mMode === 'gmaps' ? 'selected' : ''}>Google Maps Live Embed</option>
          </select>
        </div>
        <div class="field-row">
          <label class="field-label">Google Maps Destination</label>
          <div style="display:flex;gap:5px">
            <input class="input" id="map-dest-input" value="${esc(store.state.nav.destination)}" placeholder="e.g. Coffee shop or address" />
            <button type="button" class="btn btn-primary btn-sm" id="map-nav-go">Go</button>
          </div>
        </div>
      </div>
    `;
  }
  if (sel.type === 'youtube') {
    return `
      <div class="inspector-card">
        <div class="section-label"><span>YouTube Stream</span></div>
        <div class="field-row">
          <label class="field-label">URL or Video ID</label>
          <input class="input" id="yt-cfg-id" value="${esc(sel.config?.videoId || '')}" placeholder="https://youtu.be/... or ID" />
        </div>
      </div>
    `;
  }
  if (sel.type === 'note') {
    return `
      <div class="inspector-card">
        <div class="section-label"><span>Custom HUD Tag</span></div>
        <div class="field-row">
          <label class="field-label">Heading</label>
          <input class="input" id="note-head" value="${esc(sel.config?.heading || '')}" />
        </div>
        <div class="field-row">
          <label class="field-label">Body</label>
          <textarea class="textarea" id="note-body" style="min-height:56px">${esc(sel.config?.body || '')}</textarea>
        </div>
      </div>
    `;
  }
  return '';
}

function bindWidgetInspectorEvents(sel) {
  document.getElementById('insp-title')?.addEventListener('input', (e) => store.updateWidget(sel.id, { title: e.target.value }));
  document.getElementById('insp-frame')?.addEventListener('change', (e) => store.updateWidget(sel.id, { frameStyle: e.target.value }, true));
  document.getElementById('insp-style')?.addEventListener('change', (e) => store.updateWidget(sel.id, { style: e.target.value }, true));
  document.getElementById('insp-accent')?.addEventListener('input', (e) => store.updateWidget(sel.id, { accentColor: e.target.value }));
  document.getElementById('insp-accent-reset')?.addEventListener('click', () => { store.updateWidget(sel.id, { accentColor: '' }, true); renderRightPanel(); });
  document.getElementById('insp-header')?.addEventListener('change', (e) => store.updateWidget(sel.id, { showHeader: e.target.checked }, true));

  for (const prop of ['x', 'y', 'w', 'h']) {
    document.getElementById(`insp-${prop}`)?.addEventListener('change', (e) => {
      store.updateWidget(sel.id, { [prop]: Number(e.target.value) }, true);
    });
  }
  document.getElementById('insp-z')?.addEventListener('input', (e) => {
    document.getElementById('val-z').textContent = `${e.target.value}px`;
    store.updateWidget(sel.id, { z: Number(e.target.value) });
  });
  document.getElementById('insp-yaw')?.addEventListener('input', (e) => {
    document.getElementById('val-yaw').textContent = `${e.target.value}°`;
    store.updateWidget(sel.id, { yaw: Number(e.target.value) });
  });
  document.getElementById('insp-pitch')?.addEventListener('input', (e) => {
    document.getElementById('val-pitch').textContent = `${e.target.value}°`;
    store.updateWidget(sel.id, { pitch: Number(e.target.value) });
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

  // Type-specific
  document.getElementById('ai-style-sel')?.addEventListener('change', (e) => store.updateWidget(sel.id, { config: { aiStyle: e.target.value } }, true));
  document.getElementById('ai-prov-sel')?.addEventListener('change', (e) => {
    const prov = e.target.value;
    store.updateAiConfig({ provider: prov, model: AI_PROVIDER_DEFAULTS[prov]?.model || '' });
    renderRightPanel();
  });
  document.getElementById('ai-apikey')?.addEventListener('change', (e) => {
    store.updateAiConfig({ apiKey: e.target.value });
    renderRightPanel();
  });
  document.getElementById('ai-model')?.addEventListener('change', (e) => store.updateAiConfig({ model: e.target.value }));
  document.getElementById('ai-endpoint')?.addEventListener('change', (e) => store.updateAiConfig({ apiEndpoint: e.target.value }));
  document.getElementById('ai-autospeak')?.addEventListener('change', (e) => store.updateAiConfig({ autoSpeak: e.target.checked }));
  document.getElementById('ai-test-btn')?.addEventListener('click', async () => {
    const keyEl = document.getElementById('ai-apikey');
    const modEl = document.getElementById('ai-model');
    const epEl = document.getElementById('ai-endpoint');
    if (keyEl) store.updateAiConfig({ apiKey: keyEl.value, model: modEl?.value || store.state.ai.model, apiEndpoint: epEl?.value || '' });
    await aiEngine.testConnection();
    renderRightPanel();
  });
  document.getElementById('bat-var-sel')?.addEventListener('change', (e) => store.updateWidget(sel.id, { config: { styleVariant: e.target.value } }, true));
  document.getElementById('map-mode-sel')?.addEventListener('change', (e) => store.updateWidget(sel.id, { config: { mapMode: e.target.value } }, true));
  document.getElementById('map-dest-input')?.addEventListener('change', (e) => { store.state.nav.destination = e.target.value; });
  document.getElementById('map-nav-go')?.addEventListener('click', () => {
    const val = document.getElementById('map-dest-input')?.value || '';
    store.state.nav.destination = val;
    store.openGoogleMaps(val);
  });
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
      ? devs.map((d) => `<option value="${esc(d.deviceId)}" ${d.deviceId === selId ? 'selected' : ''}>${esc(d.label)}</option>`).join('')
      : `<option value="0" selected>Rear Primary Camera</option>`;
  } else {
    optionsHtml = [
      `<option value="__sim__" ${!store.state.camera.active ? 'selected' : ''}>Synthetic AR Room</option>`,
      `<option value="__rear__" ${store.state.camera.active && !selId && store.state.camera.facingMode !== 'user' ? 'selected' : ''}>Rear Camera (Auto)</option>`,
      `<option value="__front__" ${store.state.camera.active && !selId && store.state.camera.facingMode === 'user' ? 'selected' : ''}>Front Camera (Auto)</option>`,
      ...devs.map((d) => `<option value="${esc(d.deviceId)}" ${d.deviceId === selId && store.state.camera.active ? 'selected' : ''}>${esc(d.label)}</option>`)
    ].join('');
  }
  if (cameraSelectEl) cameraSelectEl.innerHTML = optionsHtml;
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
    `${code.length} chars · ${store.state.preset.widgets.length} modules · CRC-16 verified`;
  shareModal.classList.add('open');
}

function closeShareModal() {
  shareModal.classList.remove('open');
}

async function copyShareCodeToClipboard() {
  const code = store.exportPresetText();
  try {
    await navigator.clipboard.writeText(code);
    store.showToast(`Copied AETHER1 code (${code.length} chars)`);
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
    store.showToast('Copied direct shareable URL');
  } catch (_) {
    store.showToast('Could not access clipboard', 'error');
  }
}

// ============================================================================
// CARDBOARD VR MODE LAUNCHER & AUTO-DIMMING PILL
// ============================================================================

let wakeLockSentinel = null;

function nudgeVrControls() {
  if (!vrFloatingEl) return;
  vrFloatingEl.classList.remove('idle-dim');
  clearTimeout(vrIdleTimer);
  if (store.state.mode === 'vr') {
    vrIdleTimer = setTimeout(() => {
      vrFloatingEl.classList.add('idle-dim');
    }, 3600);
  }
}

async function enterCardboardVrMode() {
  store.setMode('vr');
  nudgeVrControls();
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
  if (!store.state.camera.active && store.state.isMobileDevice && !store.state.isNativeAndroid) {
    passthrough.startCamera('__rear__');
  }
}

async function exitToHomeOrStudio() {
  clearTimeout(vrIdleTimer);
  store.setMode('home');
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

function handleCameraChange(val) {
  if (val === '__sim__') passthrough.stopCamera();
  else passthrough.startCamera(val);
}

function handleRotateCamera() {
  if (window.AetherNative?.rotateCamera90) {
    const deg = window.AetherNative.rotateCamera90();
    store.showToast(`Camera Rotation: +${deg}°`);
  } else {
    passthrough.switchNextCamera();
  }
}

// ============================================================================
// SHELL SYNC & EVENT BINDINGS
// ============================================================================

function syncShellState(changedKeys) {
  const s = store.state;
  const isNative = s.isNativeAndroid;
  document.documentElement.classList.toggle('native-android', isNative);
  appRoot.classList.toggle('native-android', isNative);
  appRoot.classList.toggle('mode-vr', s.mode === 'vr');
  appRoot.classList.toggle('mode-home', s.mode === 'home');

  const isCardboard = s.mode === 'vr' || s.studioPreview === 'cardboard';
  viewportStage.classList.toggle('cardboard-active', isCardboard);
  viewportStage.classList.toggle('hud-hidden-by-gesture', s.hudHiddenByGesture);
  if (gridGuidesEl) gridGuidesEl.style.display = s.showGridGuides && s.mode === 'studio' ? 'block' : 'none';
  if (fovGuidesEl) fovGuidesEl.style.display = s.showFovGuides && s.mode === 'studio' ? 'flex' : 'none';

  const camPrompt = document.getElementById('vr-cam-prompt');
  if (camPrompt) {
    camPrompt.classList.toggle('visible', s.mode === 'vr' && !isNative && !s.camera.active);
  }

  document.querySelectorAll('[data-load-preset]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.loadPreset === s.preset.theme && !s.preset.customThemeId);
  });

  document.getElementById('btn-preview-single')?.classList.toggle('active', s.studioPreview === 'single');
  document.getElementById('btn-preview-cardboard')?.classList.toggle('active', s.studioPreview === 'cardboard');
  document.getElementById('btn-toggle-tilt')?.classList.toggle('active-toggle', s.tiltPreview);
  document.getElementById('btn-toggle-fov')?.classList.toggle('active-toggle', s.showFovGuides);
  document.getElementById('btn-toggle-grid')?.classList.toggle('active-toggle', s.showGridGuides);

  if (latencyChipEl) {
    const ms = s.telemetry.passthroughLatencyMs;
    latencyChipEl.innerHTML = `<span class="status-dot ${ms > 50 ? 'warn' : ''}"></span> ${ms}ms · ${s.telemetry.fps} FPS`;
  }

  updateIpdReadouts();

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

  if (s.mode === 'home') {
    if (changedKeys.includes('*') || changedKeys.includes('mode') || changedKeys.includes('preset') || changedKeys.includes('camera') || changedKeys.includes('themes')) {
      renderPhoneHome();
    }
  } else {
    if (changedKeys.includes('*') || changedKeys.includes('mode') || changedKeys.includes('preset') || changedKeys.includes('selection') || changedKeys.includes('themes')) {
      renderLeftPanel();
      renderRightPanel();
    }
    widgetRenderer.render(changedKeys);
  }
}

store.subscribe((_, changedKeys) => syncShellState(changedKeys));

// Topbar theme pills
document.querySelectorAll('[data-load-preset]').forEach((btn) => {
  btn.addEventListener('click', () => store.loadBuiltinPreset(btn.dataset.loadPreset));
});

// Panel tabs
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

// Topbar & Stage actions
document.getElementById('btn-undo')?.addEventListener('click', () => store.undo());
document.getElementById('btn-redo')?.addEventListener('click', () => store.redo());
document.getElementById('btn-open-home')?.addEventListener('click', () => store.setMode('home'));
document.getElementById('btn-share')?.addEventListener('click', openShareModal);
document.getElementById('btn-launch-vr')?.addEventListener('click', enterCardboardVrMode);

document.getElementById('btn-preview-single')?.addEventListener('click', () => store.setStudioPreview('single'));
document.getElementById('btn-preview-cardboard')?.addEventListener('click', () => store.setStudioPreview('cardboard'));
document.getElementById('btn-toggle-tilt')?.addEventListener('click', () => {
  store.state.tiltPreview = !store.state.tiltPreview;
  store.emit(['*']);
});
document.getElementById('btn-toggle-fov')?.addEventListener('click', () => {
  store.state.showFovGuides = !store.state.showFovGuides;
  store.emit(['*']);
});
document.getElementById('btn-toggle-grid')?.addEventListener('click', () => {
  store.state.showGridGuides = !store.state.showGridGuides;
  store.emit(['*']);
});

// Streamlined VR Pill interactions
vrFloatingEl?.addEventListener('pointerdown', nudgeVrControls);
viewportStage?.addEventListener('pointerdown', () => {
  if (store.state.mode === 'vr') nudgeVrControls();
});

document.getElementById('btn-vr-home')?.addEventListener('click', exitToHomeOrStudio);
document.getElementById('btn-vr-share')?.addEventListener('click', openShareModal);
document.getElementById('btn-vr-rotate')?.addEventListener('click', handleRotateCamera);
document.getElementById('btn-vr-ipd')?.addEventListener('click', () => {
  applyCardboardIpdPreset(currentIpdPresetIdx + 1);
  nudgeVrControls();
});
document.getElementById('btn-vr-ipd-dec')?.addEventListener('click', () => {
  const cur = store.state.preset.optics.ipdMm ?? 64;
  store.updateOptics({ ipdMm: Math.max(54, cur - 1) });
  store.showToast(`IPD: ${store.state.preset.optics.ipdMm}mm`);
  nudgeVrControls();
});
document.getElementById('btn-vr-ipd-inc')?.addEventListener('click', () => {
  const cur = store.state.preset.optics.ipdMm ?? 64;
  store.updateOptics({ ipdMm: Math.min(76, cur + 1) });
  store.showToast(`IPD: ${store.state.preset.optics.ipdMm}mm`);
  nudgeVrControls();
});
document.getElementById('btn-vr-preset')?.addEventListener('click', () => {
  const keys = Object.keys(BUILTIN_PRESETS);
  const next = keys[(keys.indexOf(store.state.preset.theme) + 1) % keys.length];
  store.loadBuiltinPreset(next);
  nudgeVrControls();
});
document.getElementById('vr-cam-prompt')?.addEventListener('click', () => passthrough.startCamera('__rear__'));

// Camera dropdown & toggle
cameraSelectEl?.addEventListener('change', (e) => handleCameraChange(e.target.value));
document.getElementById('btn-enable-cam')?.addEventListener('click', () => {
  if (store.state.camera.active) passthrough.stopCamera();
  else passthrough.startCamera();
});

// Share modal
document.getElementById('btn-close-share')?.addEventListener('click', closeShareModal);
shareModal?.addEventListener('click', (e) => { if (e.target === shareModal) closeShareModal(); });
document.getElementById('btn-copy-preset-text')?.addEventListener('click', copyShareCodeToClipboard);
document.getElementById('btn-copy-preset-url')?.addEventListener('click', copyShareLinkToClipboard);
document.getElementById('btn-apply-import')?.addEventListener('click', () => {
  try {
    shareErrorEl.textContent = '';
    store.importPresetText(shareImportText.value);
    closeShareModal();
  } catch (err) {
    shareErrorEl.textContent = err.message;
  }
});

// Gesture simulation buttons
document.querySelectorAll('[data-sim-gesture]').forEach((btn) => {
  btn.addEventListener('click', () => {
    visionGesture.triggerGesture(btn.dataset.simGesture, 0.99, () => aiEngine.startVoiceListening());
  });
});

// Keyboard shortcuts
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
    exitToHomeOrStudio();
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
}
// Run Vision & Object Recognition + stereo target-lock overlay on BOTH Web and Native Android!
visionGesture.start();
if (store.state.isNativeAndroid && window.AetherNative?.setVisionEnabled) {
  try { window.AetherNative.setVisionEnabled(Boolean(store.state.vision.scanning)); } catch (_) {}
}
if (store.state.isNativeAndroid && window.AetherNative?.getActiveNotificationsJson) {
  try {
    const enabled = Boolean(window.AetherNative.isNotificationAccessEnabled?.());
    const list = enabled ? JSON.parse(window.AetherNative.getActiveNotificationsJson()) : [];
    store.syncNativeNotifications(enabled, list);
  } catch (_) {}
}
syncShellState(['*']);
store.syncNativeOptics();

if (store.state.mode === 'vr' && !store.state.isNativeAndroid) {
  passthrough.startCamera('__rear__');
  nudgeVrControls();
}
