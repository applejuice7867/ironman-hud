/**
 * AETHER HUD — Reactive State Store
 * Manages presets, widgets, undo/redo, live comms/battery/vision/AI state,
 * device auto-detection (Desktop -> Customizer Studio, Mobile -> Cardboard VR),
 * and Native Android Bridge synchronization.
 */

import {
  BUILTIN_PRESETS,
  HUD_STYLES,
  WIDGET_CATALOG,
  clonePreset,
  decodePresetFromText,
  encodePresetToText
} from './presets.js';

const STORAGE_KEY = 'aether_hud_state_v1';
const API_KEY_STORAGE = 'aether_hud_ai_key_v1';

export function detectIsMobileDevice() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('mode') === 'vr' || params.get('native') === '1') return true;
  if (params.get('mode') === 'studio') return false;
  if (window.AetherNative) return true;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile|Cardboard|VR/i.test(navigator.userAgent);
  const narrowTouch = navigator.maxTouchPoints > 0 && Math.min(window.innerWidth, window.innerHeight) < 768;
  return uaMobile || narrowTouch;
}

export class HudStore {
  constructor() {
    this.listeners = new Set();
    this.history = [];
    this.future = [];

    const isMobile = detectIsMobileDevice();
    let initialPreset = clonePreset('ironman');
    let importedFromHash = false;

    // 1. Check URL hash (#hud=AETHER1:...)
    if (window.location.hash && window.location.hash.includes('AETHER1:')) {
      try {
        initialPreset = decodePresetFromText(decodeURIComponent(window.location.hash));
        importedFromHash = true;
      } catch (err) {
        console.warn('[AETHER] Failed to decode URL hash preset:', err);
      }
    }

    // 2. Check Native Android injected preset
    if (!importedFromHash && window.AetherNative?.getSavedPreset) {
      try {
        const nativeCode = window.AetherNative.getSavedPreset();
        if (nativeCode && nativeCode.startsWith('AETHER1:')) {
          initialPreset = decodePresetFromText(nativeCode);
        }
      } catch (err) {
        console.warn('[AETHER] Native preset decode failed:', err);
      }
    }

    // 3. Fallback to localStorage
    if (!importedFromHash) {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && Array.isArray(parsed.widgets)) {
            initialPreset = parsed;
          }
        }
      } catch (_) {}
    }

    this.state = {
      // App mode: 'studio' (Desktop Customizer) or 'vr' (Mobile Google Cardboard Passthrough)
      mode: isMobile ? 'vr' : 'studio',
      isMobileDevice: isMobile,
      isNativeAndroid: Boolean(window.AetherNative),

      // Studio preview mode: 'single' | 'cardboard'
      studioPreview: 'single',
      snapToGrid: true,
      showGridGuides: false,
      hudHiddenByGesture: false,
      selectedWidgetId: initialPreset.widgets[0]?.id || null,
      focusedWidgetIndex: 0,

      // Active customizable HUD preset
      preset: initialPreset,

      // Camera & passthrough runtime state
      camera: {
        active: false,
        usingSynthetic: true,
        devices: [],
        selectedDeviceId: '',
        facingMode: 'environment',
        label: 'Synthetic AR Room (Click Enable Camera)',
        error: null,
        width: 1280,
        height: 720
      },

      // Measured latency & frame performance
      telemetry: {
        fps: 60,
        renderMs: 2.4,
        passthroughLatencyMs: isMobile && window.AetherNative ? 22 : 48,
        captureDeltaMs: 16.6,
        pipeline: window.AetherNative ? 'Native Camera2 + OES GLES3' : 'WebGL2 RVFC Desynchronized',
        gyro: { alpha: 0, beta: 0, gamma: 0, active: false }
      },

      // Live battery state
      battery: {
        level: 86,
        charging: false,
        dischargingTimeMin: 214,
        realApiAvailable: false,
        simulatedOverride: false
      },

      // Live notifications
      notifications: [
        { id: 'n1', app: 'MESSAGES', title: 'Alex Chen', body: 'Meet at the lab in 10? Bring the Cardboard rig.', time: 'Now', priority: 'high' },
        { id: 'n2', app: 'CALENDAR', title: 'Optics Sync', body: 'Stereo calibration review · 4:00 PM', time: '4m', priority: 'normal' },
        { id: 'n3', app: 'SYSTEM', title: 'AETHER Link', body: 'Preset codec AETHER1 ready for paste-sync.', time: '12m', priority: 'low' }
      ],

      // Live texting threads
      messages: {
        threads: {
          alex: {
            id: 'alex',
            name: 'Alex Chen',
            status: 'Online',
            items: [
              { from: 'them', text: 'Did you get passthrough under 50ms?', time: '15:02' },
              { from: 'me', text: 'WebGL2 RVFC hits ~46ms; Native Android Camera2 OES is ~22ms!', time: '15:04' },
              { from: 'them', text: 'Send me your Iron Man HUD preset code!', time: '15:08' }
            ]
          },
          maya: {
            id: 'maya',
            name: 'Maya Patel',
            status: 'Active 3m ago',
            items: [
              { from: 'them', text: 'The Liquid Glass widgets look crisp over camera feed.', time: '14:40' },
              { from: 'me', text: 'Pasting the updated Halo visor layout now.', time: '14:44' }
            ]
          }
        },
        activeThreadId: 'alex'
      },

      // Live phone call state
      call: {
        status: 'incoming', // 'idle' | 'incoming' | 'active' | 'ended'
        caller: 'Pepper // Command',
        number: '+1 (415) 555-0194',
        durationSec: 0,
        muted: false,
        speaker: true
      },

      // Live image recognition detections
      vision: {
        scanning: true,
        engineLoaded: 'Local Edge-CV (<3ms)',
        neuralReady: false,
        neuralLoading: false,
        detections: [
          { id: 'd1', label: 'WORKSTATION', confidence: 0.94, x: 0.22, y: 0.34, w: 0.26, h: 0.28, distM: 1.4, color: '#38e8ff' },
          { id: 'd2', label: 'COFFEE MUG', confidence: 0.87, x: 0.62, y: 0.56, w: 0.14, h: 0.18, distM: 0.8, color: '#ffb347' }
        ],
        lockedTarget: null,
        sceneSummary: 'Indoor workspace · Balanced daylight · 2 salient targets'
      },

      // Live AI assistant state
      ai: {
        thinking: false,
        listening: false,
        apiKey: localStorage.getItem(API_KEY_STORAGE) || '',
        messages: [
          {
            role: 'assistant',
            text: 'All HUD subsystems online. Try saying "Switch to Halo", "What do you see?", "Read battery", or "Switch style to Liquid Glass".',
            time: 'Now'
          }
        ]
      },

      // Live gesture state
      gesture: {
        enabled: true,
        lastGesture: 'READY',
        lastGestureTime: 0,
        confidence: 0,
        handPresent: false,
        handX: 0.5,
        handY: 0.5,
        motionEnergy: 0,
        mode: 'optical-flow' // 'optical-flow' | 'mediapipe'
      },

      // Toast feedback
      toast: null
    };
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(changedKeys = ['*']) {
    for (const fn of this.listeners) {
      fn(this.state, changedKeys);
    }
  }

  persistPreset() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state.preset));
      if (window.AetherNative?.savePreset) {
        window.AetherNative.savePreset(encodePresetToText(this.state.preset));
      }
    } catch (_) {}
  }

  pushHistory() {
    this.history.push(JSON.stringify(this.state.preset));
    if (this.history.length > 40) this.history.shift();
    this.future = [];
  }

  undo() {
    if (!this.history.length) return;
    this.future.push(JSON.stringify(this.state.preset));
    this.state.preset = JSON.parse(this.history.pop());
    this.persistPreset();
    this.showToast('Undid last HUD change');
    this.emit(['preset']);
  }

  redo() {
    if (!this.future.length) return;
    this.history.push(JSON.stringify(this.state.preset));
    this.state.preset = JSON.parse(this.future.pop());
    this.persistPreset();
    this.showToast('Redid HUD change');
    this.emit(['preset']);
  }

  setMode(mode) {
    this.state.mode = mode;
    this.emit(['mode']);
  }

  setStudioPreview(preview) {
    this.state.studioPreview = preview;
    this.emit(['studioPreview']);
  }

  selectWidget(id) {
    this.state.selectedWidgetId = id;
    const idx = this.state.preset.widgets.findIndex((w) => w.id === id);
    if (idx >= 0) this.state.focusedWidgetIndex = idx;
    this.emit(['selection']);
  }

  loadBuiltinPreset(key) {
    if (!BUILTIN_PRESETS[key]) return;
    this.pushHistory();
    this.state.preset = clonePreset(key);
    this.state.selectedWidgetId = this.state.preset.widgets[0]?.id || null;
    this.persistPreset();
    this.showToast(`Loaded preset: ${this.state.preset.name}`);
    this.emit(['preset', 'selection']);
  }

  importPresetText(codeText) {
    const decoded = decodePresetFromText(codeText);
    this.pushHistory();
    this.state.preset = decoded;
    this.state.selectedWidgetId = decoded.widgets[0]?.id || null;
    this.persistPreset();
    this.showToast(`Imported "${decoded.name}" (${decoded.widgets.length} widgets)`);
    this.emit(['preset', 'selection']);
    return decoded;
  }

  exportPresetText() {
    return encodePresetToText(this.state.preset);
  }

  updatePresetMeta(patch) {
    this.pushHistory();
    Object.assign(this.state.preset, patch);
    if (patch.theme && HUD_STYLES[patch.theme] && !patch.keepColors) {
      this.state.preset.accent = HUD_STYLES[patch.theme].accent;
      this.state.preset.secondary = HUD_STYLES[patch.theme].secondary;
    }
    this.persistPreset();
    this.emit(['preset']);
  }

  updateOptics(patch) {
    Object.assign(this.state.preset.optics, patch);
    if (window.AetherNative?.updateOptics) {
      const o = this.state.preset.optics;
      try {
        window.AetherNative.updateOptics(o.k1, o.k2, o.ipdOffset, o.fovZoom, o.vignette);
      } catch (_) {}
    }
    this.persistPreset();
    this.emit(['optics']);
  }

  addWidget(type) {
    const def = WIDGET_CATALOG.find((c) => c.type === type);
    if (!def) return null;
    this.pushHistory();
    const offset = (this.state.preset.widgets.length % 5) * 3;
    const widget = {
      id: `w-${type}-${Math.random().toString(36).slice(2, 7)}`,
      type: def.type,
      title: def.name,
      x: Math.min(68, 34 + offset),
      y: Math.min(68, 28 + offset),
      w: def.defaultW,
      h: def.defaultH,
      z: 6,
      opacity: 0.95,
      scale: 1,
      style: 'inherit',
      accentColor: '',
      visible: true,
      locked: false,
      config: JSON.parse(JSON.stringify(def.defaultConfig))
    };
    this.state.preset.widgets.push(widget);
    this.state.selectedWidgetId = widget.id;
    this.persistPreset();
    this.showToast(`Added ${def.name}`);
    this.emit(['preset', 'selection']);
    return widget;
  }

  duplicateWidget(id) {
    const orig = this.state.preset.widgets.find((w) => w.id === id);
    if (!orig) return;
    this.pushHistory();
    const copy = JSON.parse(JSON.stringify(orig));
    copy.id = `w-${copy.type}-${Math.random().toString(36).slice(2, 7)}`;
    copy.x = Math.min(82, copy.x + 4);
    copy.y = Math.min(82, copy.y + 4);
    this.state.preset.widgets.push(copy);
    this.state.selectedWidgetId = copy.id;
    this.persistPreset();
    this.showToast(`Duplicated ${copy.title}`);
    this.emit(['preset', 'selection']);
  }

  removeWidget(id) {
    const idx = this.state.preset.widgets.findIndex((w) => w.id === id);
    if (idx === -1) return;
    this.pushHistory();
    const [removed] = this.state.preset.widgets.splice(idx, 1);
    if (this.state.selectedWidgetId === id) {
      this.state.selectedWidgetId = this.state.preset.widgets[0]?.id || null;
    }
    this.persistPreset();
    this.showToast(`Removed ${removed.title}`);
    this.emit(['preset', 'selection']);
  }

  updateWidget(id, patch, recordHistory = false) {
    const w = this.state.preset.widgets.find((item) => item.id === id);
    if (!w) return;
    if (recordHistory) this.pushHistory();
    if (patch.config) {
      w.config = { ...w.config, ...patch.config };
      const rest = { ...patch };
      delete rest.config;
      Object.assign(w, rest);
    } else {
      Object.assign(w, patch);
    }
    this.persistPreset();
    this.emit(['preset']);
  }

  setApiKey(key) {
    this.state.ai.apiKey = key.trim();
    try {
      if (key.trim()) localStorage.setItem(API_KEY_STORAGE, key.trim());
      else localStorage.removeItem(API_KEY_STORAGE);
    } catch (_) {}
    this.emit(['ai']);
  }

  pushNotification(notif) {
    const item = {
      id: `n-${Date.now()}`,
      app: notif.app || 'SYSTEM',
      title: notif.title || 'Alert',
      body: notif.body || '',
      time: 'Now',
      priority: notif.priority || 'normal'
    };
    this.state.notifications.unshift(item);
    if (this.state.notifications.length > 10) this.state.notifications.pop();
    this.emit(['notifications']);
  }

  dismissNotification(id) {
    if (id) {
      this.state.notifications = this.state.notifications.filter((n) => n.id !== id);
    } else {
      this.state.notifications.shift();
    }
    this.emit(['notifications']);
  }

  sendMessage(threadId, text, from = 'me') {
    const t = this.state.messages.threads[threadId];
    if (!t || !text.trim()) return;
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    t.items.push({ from, text: text.trim(), time: `${hh}:${mm}` });
    if (window.AetherNative?.sendSms && from === 'me') {
      try {
        window.AetherNative.sendSms(t.name, text.trim());
      } catch (_) {}
    }
    this.emit(['messages']);
  }

  updateCall(patch) {
    Object.assign(this.state.call, patch);
    this.emit(['call']);
  }

  showToast(message, tone = 'info') {
    clearTimeout(this._toastTimer);
    this.state.toast = { message, tone, ts: Date.now() };
    this.emit(['toast']);
    this._toastTimer = setTimeout(() => {
      this.state.toast = null;
      this.emit(['toast']);
    }, 3200);
  }
}
