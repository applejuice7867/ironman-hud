/**
 * AETHER HUD — Reactive State Store
 * Manages presets, custom themes, widgets, undo/redo, live comms/nav/vitals/weather/media/vision/AI state,
 * device auto-detection (Desktop -> Studio, Phone/Android -> Simplified Home Screen -> Cardboard VR),
 * and Native Android Bridge synchronization.
 */

import {
  BUILTIN_PRESETS,
  HUD_STYLES,
  WIDGET_CATALOG,
  clonePreset,
  decodePresetFromText,
  encodePresetToText,
  ipdMmToOffset,
  ipdOffsetToMm,
  normalizePresetObject
} from './presets.js';

const STORAGE_KEY = 'aether_hud_state_v2';
const CUSTOM_THEMES_KEY = 'aether_hud_custom_themes_v1';
const API_KEY_STORAGE = 'aether_hud_ai_key_v1';
const AI_CONFIG_STORAGE = 'aether_hud_ai_cfg_v1';

export function detectIsMobileDevice() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('mode') === 'vr' || params.get('mode') === 'home' || params.get('native') === '1') return true;
  if (params.get('mode') === 'studio') return false;
  if (window.AetherNative) return true;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile|Cardboard|VR/i.test(navigator.userAgent);
  const narrowTouch = navigator.maxTouchPoints > 0 && Math.min(window.innerWidth, window.innerHeight) < 768;
  return uaMobile || narrowTouch;
}

export function detectInitialMode(isMobile) {
  const params = new URLSearchParams(window.location.search);
  const explicit = params.get('mode');
  if (explicit === 'vr' || explicit === 'home' || explicit === 'studio') return explicit;
  return isMobile ? 'home' : 'studio';
}

export class HudStore {
  constructor() {
    this.listeners = new Set();
    this.history = [];
    this.future = [];

    const isMobile = detectIsMobileDevice();
    const initialMode = detectInitialMode(isMobile);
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
            initialPreset = normalizePresetObject(parsed);
          }
        }
      } catch (_) {}
    }

    // Load user custom themes
    let customThemes = [];
    try {
      const savedThemes = localStorage.getItem(CUSTOM_THEMES_KEY);
      if (savedThemes) {
        const parsed = JSON.parse(savedThemes);
        if (Array.isArray(parsed)) customThemes = parsed;
      }
    } catch (_) {}

    this.state = {
      // App mode: 'studio' (Desktop Studio) | 'home' (Simplified Phone Home) | 'vr' (Cardboard VR)
      mode: initialMode,
      isMobileDevice: isMobile,
      isNativeAndroid: Boolean(window.AetherNative),

      // Studio preview options
      studioPreview: 'single', // 'single' | 'cardboard'
      snapToGrid: true,
      showGridGuides: false,
      showFovGuides: false,
      tiltPreview: true,
      hudHiddenByGesture: false,
      selectedWidgetId: initialPreset.widgets[0]?.id || null,
      focusedWidgetIndex: 0,

      // Active customizable HUD preset + saved custom themes
      preset: initialPreset,
      customThemes,

      // Camera & passthrough runtime state
      camera: {
        active: false,
        usingSynthetic: true,
        devices: [],
        selectedDeviceId: '',
        facingMode: 'environment',
        label: 'Synthetic AR Room',
        error: null,
        width: 1280,
        height: 720
      },

      // Measured latency & frame performance
      telemetry: {
        fps: 60,
        renderMs: 2.1,
        passthroughLatencyMs: isMobile && window.AetherNative ? 22 : 46,
        captureDeltaMs: 16.6,
        pipeline: window.AetherNative ? 'Native Camera2 + GLES2 OES' : 'WebGL2 RVFC Desynchronized',
        gyro: { alpha: 38, beta: 45, gamma: 0, active: false }
      },

      // Live battery state
      battery: {
        level: 88,
        charging: false,
        dischargingTimeMin: 228,
        realApiAvailable: false,
        simulatedOverride: false
      },

      // Live Navigation & Tactical Map state
      nav: {
        heading: 38,
        speedKmh: 0,
        altitudeM: 42,
        lat: 22.3193,
        lon: 114.1694,
        accuracyM: 12,
        gpsActive: false,
        gpsStatus: 'Awaiting GPS',
        destination: '',
        posX: 0.48,
        posY: 0.56,
        activeWaypointIdx: 0,
        waypoints: [
          { id: 'wp1', name: 'ALPHA BASE', bearing: 42, distM: 185, x: 0.72, y: 0.24 },
          { id: 'wp2', name: 'LAB SECTOR', bearing: 128, distM: 340, x: 0.80, y: 0.74 },
          { id: 'wp3', name: 'DROP ZONE', bearing: 304, distM: 210, x: 0.22, y: 0.30 }
        ]
      },

      // Live Biometrics & Suit Vitals state
      vitals: {
        bpm: 72,
        spo2: 99,
        steps: 0,
        stepsReal: false,
        coreTempC: 36.7,
        suitIntegrity: 98,
        ecgOffset: 0
      },

      // Live Atmosphere & Weather state
      weather: {
        tempC: 23,
        condition: 'Clear Sky',
        icon: 'sun',
        windKmh: 11,
        windDir: 'NE',
        humidity: 54,
        uv: 4,
        pressureHpa: 1014,
        location: 'LOCAL SECTOR',
        liveLoaded: false
      },

      // Live Chrono & Mission Timer
      chrono: {
        running: false,
        elapsedSec: 0
      },

      // Live Spatial Audio Deck
      media: {
        playing: true,
        trackIdx: 0,
        progress: 0.38,
        volume: 74,
        nativeTrack: null, // { title, artist } pushed from Android Media Notification
        playlist: [
          { title: 'Arc Reactor Pulse', artist: 'Stark Workshop Synth', dur: 214 },
          { title: 'MJOLNIR Recon Mix', artist: 'UNSC Orbital Ambient', dur: 248 },
          { title: 'Night Horizon Drift', artist: 'Aether Spatial Audio', dur: 196 }
        ]
      },

      // Live notifications (on Native Android, replaced with real phone notifications once access granted)
      notifAccessEnabled: Boolean(window.AetherNative?.isNotificationAccessEnabled?.()),
      notifications: window.AetherNative
        ? []
        : [
            { id: 'n1', app: 'MESSAGES', title: 'Alex Chen', body: 'Meet at the lab in 10? Bring the Cardboard rig.', time: 'Now', priority: 'high' },
            { id: 'n2', app: 'CALENDAR', title: 'Optics Sync', body: 'Stereo IPD calibration review · 4:00 PM', time: '4m', priority: 'normal' },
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
              { from: 'them', text: 'Did you test the curved 3D HUD with IPD sync?', time: '15:02' },
              { from: 'me', text: 'Yes! Adjusting IPD shifts camera + HUD + vision boxes together.', time: '15:04' },
              { from: 'them', text: 'Send me your custom theme code!', time: '15:08' }
            ]
          },
          maya: {
            id: 'maya',
            name: 'Maya Patel',
            status: 'Active 3m ago',
            items: [
              { from: 'them', text: 'The new Halo MJOLNIR visor looks completely distinct now.', time: '14:40' },
              { from: 'me', text: 'Wait till you see the tactical mini-map and compass ribbon.', time: '14:44' }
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
        detections: [],
        lockedTarget: null,
        sceneSummary: 'Initializing live optical scanner...'
      },

      // Live AI assistant state (loaded from Android prefs / localStorage)
      ai: this._loadInitialAiState(),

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
        mode: 'optical-flow'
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

  persistCustomThemes() {
    try {
      localStorage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(this.state.customThemes));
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
    // Preserve user's calibrated IPD & camera preferences across preset switches!
    const prevIpdMm = this.state.preset.optics?.ipdMm ?? 64;
    const prevIpdOffset = ipdMmToOffset(prevIpdMm);
    const prevRes = this.state.preset.optics?.resolution ?? '720p';
    const prevFps = this.state.preset.optics?.targetFps ?? 60;

    const next = clonePreset(key);
    next.optics.ipdMm = prevIpdMm;
    next.optics.ipdOffset = prevIpdOffset;
    next.optics.resolution = prevRes;
    next.optics.targetFps = prevFps;

    this.state.preset = next;
    this.state.selectedWidgetId = next.widgets[0]?.id || null;
    this.persistPreset();
    this.showToast(`Loaded ${next.name}`);
    this.emit(['preset', 'selection', 'optics']);
  }

  saveCustomTheme(themeData) {
    const id = themeData.id || `ct-${Date.now().toString(36)}`;
    const entry = {
      id,
      name: String(themeData.name || 'My Custom Theme').trim().slice(0, 36),
      baseStyle: HUD_STYLES[themeData.baseStyle] ? themeData.baseStyle : this.state.preset.theme,
      accent: themeData.accent || this.state.preset.accent,
      secondary: themeData.secondary || this.state.preset.secondary,
      surfaceTint: themeData.surfaceTint || this.state.preset.surfaceTint || '#081520',
      surfaceOpacity: Number(themeData.surfaceOpacity ?? this.state.preset.surfaceOpacity ?? 0.2),
      frameStyle: themeData.frameStyle || this.state.preset.frameStyle || 'hologram',
      fontId: themeData.fontId || this.state.preset.fontId || 'orbitron',
      glowIntensity: Number(themeData.glowIntensity ?? this.state.preset.glowIntensity ?? 0.65),
      visorOverlay: themeData.visorOverlay ?? this.state.preset.visorOverlay ?? 'none',
      aiPersona: String(themeData.aiPersona || this.state.preset.aiPersona || 'AETHER').slice(0, 24)
    };

    const existingIdx = this.state.customThemes.findIndex((t) => t.id === id);
    if (existingIdx >= 0) this.state.customThemes[existingIdx] = entry;
    else this.state.customThemes.unshift(entry);

    this.persistCustomThemes();
    this.applyCustomTheme(entry.id);
    return entry;
  }

  applyCustomTheme(themeId) {
    const ct = this.state.customThemes.find((t) => t.id === themeId);
    if (!ct) return;
    this.pushHistory();
    Object.assign(this.state.preset, {
      name: ct.name,
      theme: ct.baseStyle,
      customThemeId: ct.id,
      accent: ct.accent,
      secondary: ct.secondary,
      surfaceTint: ct.surfaceTint,
      surfaceOpacity: ct.surfaceOpacity,
      frameStyle: ct.frameStyle,
      fontId: ct.fontId,
      glowIntensity: ct.glowIntensity,
      visorOverlay: ct.visorOverlay,
      aiPersona: ct.aiPersona
    });
    // Reset widget overrides to inherit so custom theme applies cleanly
    for (const w of this.state.preset.widgets) {
      w.style = 'inherit';
      w.frameStyle = w.type === 'reticle' || w.type === 'compass' ? 'floating' : 'auto';
      w.accentColor = '';
    }
    this.persistPreset();
    this.showToast(`Applied custom theme "${ct.name}"`);
    this.emit(['preset', 'themes']);
  }

  applyPaletteTemplate(tpl) {
    this.pushHistory();
    Object.assign(this.state.preset, {
      name: tpl.name,
      theme: tpl.baseStyle,
      customThemeId: '',
      accent: tpl.accent,
      secondary: tpl.secondary,
      surfaceTint: tpl.surfaceTint,
      surfaceOpacity: tpl.surfaceOpacity,
      frameStyle: tpl.frameStyle,
      fontId: tpl.fontId,
      glowIntensity: tpl.glowIntensity,
      visorOverlay: tpl.visorOverlay,
      aiPersona: tpl.aiPersona
    });
    for (const w of this.state.preset.widgets) {
      w.style = 'inherit';
      w.accentColor = '';
    }
    this.persistPreset();
    this.showToast(`Applied palette "${tpl.name}"`);
    this.emit(['preset']);
  }

  deleteCustomTheme(themeId) {
    this.state.customThemes = this.state.customThemes.filter((t) => t.id !== themeId);
    if (this.state.preset.customThemeId === themeId) {
      this.state.preset.customThemeId = '';
    }
    this.persistCustomThemes();
    this.showToast('Deleted custom theme');
    this.emit(['themes', 'preset']);
  }

  importPresetText(codeText) {
    const decoded = decodePresetFromText(codeText);
    this.pushHistory();
    this.state.preset = decoded;
    this.state.selectedWidgetId = decoded.widgets[0]?.id || null;
    this.persistPreset();
    this.syncNativeOptics();
    this.showToast(`Imported "${decoded.name}" (${decoded.widgets.length} modules)`);
    this.emit(['preset', 'selection', 'optics']);
    return decoded;
  }

  exportPresetText() {
    return encodePresetToText(this.state.preset);
  }

  updatePresetMeta(patch) {
    this.pushHistory();
    Object.assign(this.state.preset, patch);
    if (patch.theme && HUD_STYLES[patch.theme] && !patch.keepColors) {
      const def = HUD_STYLES[patch.theme];
      this.state.preset.accent = def.accent;
      this.state.preset.secondary = def.secondary;
      this.state.preset.surfaceTint = def.surfaceTint;
      this.state.preset.surfaceOpacity = def.surfaceOpacity;
      this.state.preset.frameStyle = def.frameStyle;
      this.state.preset.fontId = def.fontId;
      this.state.preset.glowIntensity = def.glowIntensity;
      this.state.preset.visorOverlay = def.visorOverlay;
      this.state.preset.aiPersona = def.aiPersona;
      this.state.preset.customThemeId = '';
    }
    this.persistPreset();
    this.emit(['preset']);
  }

  syncNativeOptics() {
    if (window.AetherNative?.updateOptics) {
      const o = this.state.preset.optics;
      try {
        window.AetherNative.updateOptics(o.k1, o.k2, o.ipdOffset, o.fovZoom, o.vignette);
      } catch (_) {}
    }
  }

  updateOptics(patch) {
    const opt = this.state.preset.optics;
    Object.assign(opt, patch);
    if (patch.ipdMm != null) {
      opt.ipdMm = Math.max(54, Math.min(76, Math.round(Number(patch.ipdMm) * 10) / 10));
      opt.ipdOffset = ipdMmToOffset(opt.ipdMm);
    } else if (patch.ipdOffset != null) {
      opt.ipdOffset = Math.max(-35, Math.min(35, Math.round(Number(patch.ipdOffset))));
      opt.ipdMm = ipdOffsetToMm(opt.ipdOffset);
    }
    this.syncNativeOptics();
    this.persistPreset();
    this.emit(['optics']);
  }

  addWidget(type) {
    const def = WIDGET_CATALOG.find((c) => c.type === type);
    if (!def) return null;
    this.pushHistory();
    const offset = (this.state.preset.widgets.length % 5) * 3;
    const framelessTypes = ['reticle', 'compass', 'media', 'clock'];
    const widget = {
      id: `w-${type}-${Math.random().toString(36).slice(2, 7)}`,
      type: def.type,
      title: def.name,
      x: type === 'compass' ? 28 : Math.min(68, 34 + offset),
      y: type === 'compass' ? 6 : Math.min(68, 24 + offset),
      w: def.defaultW,
      h: def.defaultH,
      z: type === 'reticle' ? 1 : 9,
      yaw: 0,
      pitch: 0,
      opacity: 0.95,
      scale: 1,
      style: 'inherit',
      frameStyle: framelessTypes.includes(type) ? 'floating' : 'auto',
      showHeader: !framelessTypes.includes(type),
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

  toggleWidgetType(type) {
    const existing = this.state.preset.widgets.find((w) => w.type === type);
    if (existing) {
      this.updateWidget(existing.id, { visible: !existing.visible }, true);
      this.showToast(`${existing.visible ? 'Enabled' : 'Hidden'} ${existing.title}`);
    } else {
      this.addWidget(type);
    }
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

  _loadInitialAiState() {
    let savedCfg = {};
    try {
      const nativeJson = window.AetherNative?.getAiConfig?.();
      if (nativeJson && nativeJson.startsWith('{')) savedCfg = JSON.parse(nativeJson);
      else {
        const ls = localStorage.getItem(AI_CONFIG_STORAGE);
        if (ls) savedCfg = JSON.parse(ls);
      }
    } catch (_) {}
    const legacyKey = (() => { try { return localStorage.getItem(API_KEY_STORAGE) || ''; } catch (_) { return ''; } })();
    const apiKey = savedCfg.apiKey || legacyKey || '';
    const provider = savedCfg.provider || (apiKey ? (apiKey.startsWith('AIza') ? 'gemini' : 'openai') : 'local');
    return {
      thinking: false,
      listening: false,
      provider,
      apiKey,
      model: savedCfg.model || (provider === 'gemini' ? 'gemini-2.5-flash' : provider === 'ollama' ? 'llama3.2' : 'gpt-4o-mini'),
      apiEndpoint: savedCfg.apiEndpoint || '',
      autoSpeak: Boolean(savedCfg.autoSpeak),
      statusText: apiKey ? `${provider.toUpperCase()} Key Saved` : 'Local Agent (Add API Key for Cloud LLM)',
      messages: [
        {
          role: 'assistant',
          text: apiKey
            ? `${provider.toUpperCase()} AI ready. Ask anything or say "What do you see?"`
            : 'Visor online. Add a Gemini/OpenAI API key or say "Switch to Halo".',
          time: 'Now'
        }
      ]
    };
  }

  updateAiConfig(patch) {
    const ai = this.state.ai;
    Object.assign(ai, patch);
    if (patch.apiKey !== undefined) {
      ai.apiKey = String(patch.apiKey).trim();
      // Auto-detect provider if user pastes a Gemini ("AIza...") or OpenAI ("sk-...") key while on 'local'
      if (ai.provider === 'local' && ai.apiKey) {
        if (ai.apiKey.startsWith('AIza')) {
          ai.provider = 'gemini';
          if (!ai.model || ai.model === 'gpt-4o-mini') ai.model = 'gemini-2.5-flash';
        } else if (ai.apiKey.startsWith('sk-or-')) {
          ai.provider = 'openrouter';
          if (!ai.model) ai.model = 'openai/gpt-4o-mini';
        } else if (ai.apiKey.startsWith('sk-')) {
          ai.provider = 'openai';
          if (!ai.model) ai.model = 'gpt-4o-mini';
        }
      }
    }
    const toPersist = {
      provider: ai.provider,
      apiKey: ai.apiKey,
      model: ai.model,
      apiEndpoint: ai.apiEndpoint,
      autoSpeak: ai.autoSpeak
    };
    try {
      localStorage.setItem(AI_CONFIG_STORAGE, JSON.stringify(toPersist));
      if (ai.apiKey) localStorage.setItem(API_KEY_STORAGE, ai.apiKey);
      else localStorage.removeItem(API_KEY_STORAGE);
      if (window.AetherNative?.saveAiConfig) {
        window.AetherNative.saveAiConfig(JSON.stringify(toPersist));
      }
    } catch (_) {}
    ai.statusText = ai.provider === 'local'
      ? 'Local HUD Agent'
      : (ai.apiKey || ai.provider === 'ollama' ? `${ai.provider.toUpperCase()} · ${ai.model}` : `${ai.provider.toUpperCase()} (Key Needed)`);
    this.emit(['ai']);
  }

  setApiKey(key) {
    this.updateAiConfig({ apiKey: key });
  }

  syncNativeNotifications(enabled, items = []) {
    this.state.notifAccessEnabled = Boolean(enabled);
    if (enabled && Array.isArray(items)) {
      this.state.notifications = items.slice(0, 12);
    }
    this.emit(['notifications']);
  }

  pushNotification(notif) {
    const id = notif.id || `n-${Date.now()}`;
    const item = {
      id,
      app: notif.app || 'SYSTEM',
      title: notif.title || 'Alert',
      body: notif.body || '',
      time: notif.time || 'Now',
      priority: notif.priority || 'normal'
    };
    // Deduplicate if notification with same Android key updates
    this.state.notifications = [item, ...this.state.notifications.filter((n) => n.id !== id)].slice(0, 12);
    this.emit(['notifications']);
  }

  removeNotificationById(id) {
    if (!id) return;
    this.state.notifications = this.state.notifications.filter((n) => n.id !== id);
    this.emit(['notifications']);
  }

  dismissNotification(id) {
    const targetId = id || this.state.notifications[0]?.id;
    if (!targetId) return;
    this.state.notifications = this.state.notifications.filter((n) => n.id !== targetId);
    if (window.AetherNative?.dismissNativeNotification) {
      try { window.AetherNative.dismissNativeNotification(targetId); } catch (_) {}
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

  dialCurrentCall() {
    if (window.AetherNative?.dialPhone) {
      try { window.AetherNative.dialPhone(this.state.call.number || ''); } catch (_) {}
    }
    this.updateCall({ status: 'active', durationSec: 0 });
  }

  cycleWaypoint() {
    const nav = this.state.nav;
    nav.activeWaypointIdx = (nav.activeWaypointIdx + 1) % nav.waypoints.length;
    this.emit(['nav']);
  }

  openGoogleMaps(query = '') {
    const nav = this.state.nav;
    const dest = query.trim() || nav.destination.trim() || `${nav.lat},${nav.lon}`;
    if (window.AetherNative?.openGoogleMaps) {
      try { window.AetherNative.openGoogleMaps(dest); return; } catch (_) {}
    }
    const url = query.trim() || nav.destination.trim()
      ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`
      : `https://www.google.com/maps/@${nav.lat},${nav.lon},16z`;
    window.open(url, '_blank', 'noopener');
  }

  toggleMediaPlay() {
    this.state.media.playing = !this.state.media.playing;
    if (window.AetherNative?.mediaControl) {
      try { window.AetherNative.mediaControl('play_pause'); } catch (_) {}
    }
    this.emit(['media']);
  }

  nextTrack(dir = 1) {
    if (window.AetherNative?.mediaControl) {
      try { window.AetherNative.mediaControl(dir >= 0 ? 'next' : 'prev'); } catch (_) {}
    }
    const m = this.state.media;
    m.trackIdx = (m.trackIdx + dir + m.playlist.length) % m.playlist.length;
    m.progress = 0;
    m.playing = true;
    this.emit(['media']);
  }

  toggleChrono() {
    this.state.chrono.running = !this.state.chrono.running;
    this.emit(['chrono']);
  }

  resetChrono() {
    this.state.chrono.running = false;
    this.state.chrono.elapsedSec = 0;
    this.emit(['chrono']);
  }

  showToast(message, tone = 'info') {
    clearTimeout(this._toastTimer);
    this.state.toast = { message, tone, ts: Date.now() };
    this.emit(['toast']);
    this._toastTimer = setTimeout(() => {
      this.state.toast = null;
      this.emit(['toast']);
    }, 3000);
  }
}
