/**
 * AETHER HUD — Core Preset Definitions, Widget Catalog & Text Share Codec (AETHER1)
 * Deterministic, compact, versioned text-based serialization shared identically
 * between the Web Studio Customizer and the Native Android Cardboard App.
 */

export const HUD_STYLES = {
  ironman: {
    id: 'ironman',
    name: 'Iron Man (Mark LXXXV)',
    shortName: 'Iron Man',
    accent: '#38e8ff',
    secondary: '#ffb347',
    danger: '#ff4d4f',
    surface: 'rgba(6, 26, 40, 0.42)',
    text: '#e6fbff',
    font: "'Orbitron', 'Rajdhani', system-ui, sans-serif",
    aiPersona: 'J.A.R.V.I.S.',
    description: 'Holographic cyan & arc-gold radial telemetry with precision brackets'
  },
  halo: {
    id: 'halo',
    name: 'Halo (MJOLNIR Mk.VI)',
    shortName: 'Halo',
    accent: '#59c7ff',
    secondary: '#f5b841',
    danger: '#ff5a52',
    surface: 'rgba(10, 24, 38, 0.50)',
    text: '#d8f1ff',
    font: "'Rajdhani', 'Share Tech Mono', system-ui, sans-serif",
    aiPersona: 'WEAPON // AI',
    description: 'UNSC Spartan visor arcs, top shield battery bar, tactical motion radar'
  },
  modern: {
    id: 'modern',
    name: 'Modern (Aero Minimal)',
    shortName: 'Modern',
    accent: '#e2e8f0',
    secondary: '#34d399',
    danger: '#f87171',
    surface: 'rgba(15, 18, 24, 0.56)',
    text: '#f8fafc',
    font: "'Inter', system-ui, -apple-system, sans-serif",
    aiPersona: 'AETHER',
    description: 'High-contrast spatial cockpit minimalism engineered for real-world legibility'
  },
  liquidglass: {
    id: 'liquidglass',
    name: 'Liquid Glass (Spatial)',
    shortName: 'Liquid Glass',
    accent: '#ffffff',
    secondary: '#7dd3fc',
    danger: '#fb7185',
    surface: 'rgba(255, 255, 255, 0.14)',
    text: '#ffffff',
    font: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
    aiPersona: 'AETHER GLASS',
    description: 'Refractive translucent glass panels with specular top-rim lighting and soft depth'
  }
};

export const WIDGET_CATALOG = [
  {
    type: 'battery',
    name: 'Battery & Shield',
    category: 'System',
    icon: 'battery',
    defaultW: 22,
    defaultH: 11,
    description: 'Live device battery percentage, charging status & shield bar',
    defaultConfig: { showEta: true, lowThreshold: 20, styleVariant: 'auto' }
  },
  {
    type: 'reticle',
    name: 'Visor Reticle & Gyro',
    category: 'Spatial',
    icon: 'crosshair',
    defaultW: 24,
    defaultH: 26,
    description: 'Center optical reticle with live compass heading and pitch horizon',
    defaultConfig: { showCompass: true, showHorizon: true, reticleMode: 'auto' }
  },
  {
    type: 'ai',
    name: 'Built-in AI Core',
    category: 'Intelligence',
    icon: 'sparkles',
    defaultW: 28,
    defaultH: 24,
    description: 'Voice & text AI assistant with Iron Man, Halo, Modern & Liquid Glass styles',
    defaultConfig: {
      aiStyle: 'inherit',
      voiceEnabled: true,
      autoSpeak: false,
      provider: 'local', // 'local' | 'openai' | 'gemini' | 'ollama'
      apiEndpoint: '',
      model: 'gpt-4o-mini'
    }
  },
  {
    type: 'vision',
    name: 'Image Recognition',
    category: 'Intelligence',
    icon: 'scan',
    defaultW: 26,
    defaultH: 24,
    description: 'Real-time camera object detection, target lock & scene analysis',
    defaultConfig: {
      active: true,
      engine: 'hybrid', // 'hybrid' | 'coco-ssd'
      minConfidence: 0.45,
      showBoxes: true,
      autoLock: true
    }
  },
  {
    type: 'youtube',
    name: 'YouTube Player',
    category: 'Media',
    icon: 'play',
    defaultW: 28,
    defaultH: 26,
    description: 'Floating YouTube video/music player controllable via gestures',
    defaultConfig: {
      videoId: 'jfKfPfyJRdk',
      title: 'Lofi Hip Hop Radio — Beats to Focus',
      muted: true,
      compact: false
    }
  },
  {
    type: 'notifications',
    name: 'Notifications Feed',
    category: 'Comms',
    icon: 'bell',
    defaultW: 25,
    defaultH: 24,
    description: 'Live notification cards with gesture swipe-to-dismiss',
    defaultConfig: { maxItems: 3, compact: false }
  },
  {
    type: 'texting',
    name: 'Texting / SMS',
    category: 'Comms',
    icon: 'message',
    defaultW: 27,
    defaultH: 27,
    description: 'Interactive messaging threads with quick replies and voice dictation',
    defaultConfig: { activeThread: 'alex', voiceReply: true }
  },
  {
    type: 'calls',
    name: 'Phone Calls',
    category: 'Comms',
    icon: 'phone',
    defaultW: 24,
    defaultH: 18,
    description: 'Hands-free incoming/active call HUD with gesture answer & decline',
    defaultConfig: { ringtoneVisual: true }
  },
  {
    type: 'gestures',
    name: 'Gesture Radar',
    category: 'Spatial',
    icon: 'hand',
    defaultW: 20,
    defaultH: 22,
    description: 'Live hand-gesture tracker, motion radar & optical-flow indicator',
    defaultConfig: { sensitivity: 0.65, showSkeleton: true }
  },
  {
    type: 'telemetry',
    name: 'Latency & Optics',
    category: 'System',
    icon: 'activity',
    defaultW: 22,
    defaultH: 14,
    description: 'Real-time passthrough latency (ms), FPS, camera lens & stereo metrics',
    defaultConfig: { showBudget: true }
  },
  {
    type: 'note',
    name: 'Custom HUD Card',
    category: 'Custom',
    icon: 'type',
    defaultW: 22,
    defaultH: 14,
    description: 'Addable custom text, checklist, or status tag pinned in space',
    defaultConfig: { heading: 'MISSION OBJECTIVE', body: 'Align passthrough optics & test air-tap gesture.' }
  }
];

export const DEFAULT_OPTICS = {
  ipdOffset: 0,       // -40 to +40 px stereo horizontal convergence tweak
  k1: 0.22,           // Brown-Conrady barrel distortion primary coefficient (Cardboard v2 ~0.22-0.34)
  k2: 0.08,           // Secondary radial distortion coefficient
  fovZoom: 1.0,       // 0.75 to 1.45 camera zoom
  hudScale: 0.92,     // 0.65 to 1.15 HUD safe-area scaling inside lens circle
  stereoDepth: 1.0,   // Multiplier for per-widget Z parallax
  vignette: 0.35,     // Soft cardboard lens circular mask
  gyroParallax: 0.45, // Smooth head-motion micro parallax (0 = locked to head, 1 = damped floating)
  targetFps: 60,      // 60 or 120
  resolution: '720p'  // '480p' | '720p' | '1080p'
};

export const BUILTIN_PRESETS = {
  ironman: {
    name: 'Iron Man — Mark LXXXV',
    theme: 'ironman',
    accent: '#38e8ff',
    secondary: '#ffb347',
    globalOpacity: 0.94,
    optics: { ...DEFAULT_OPTICS },
    widgets: [
      { id: 'w-reticle', type: 'reticle', title: 'ARC OPTICS', x: 38, y: 34, w: 24, h: 30, z: 2, opacity: 0.92, scale: 1, style: 'inherit', visible: true, locked: false, config: { showCompass: true, showHorizon: true, reticleMode: 'ironman' } },
      { id: 'w-battery', type: 'battery', title: 'ARC POWER', x: 3, y: 3, w: 22, h: 14, z: 5, opacity: 0.95, scale: 1, style: 'inherit', visible: true, locked: false, config: { showEta: true, lowThreshold: 20, styleVariant: 'arc' } },
      { id: 'w-telemetry', type: 'telemetry', title: 'SUIT TELEMETRY', x: 75, y: 3, w: 22, h: 17, z: 4, opacity: 0.92, scale: 1, style: 'inherit', visible: true, locked: false, config: { showBudget: true } },
      { id: 'w-vision', type: 'vision', title: 'TARGET SCAN', x: 3, y: 19, w: 26, h: 28, z: 6, opacity: 0.95, scale: 1, style: 'inherit', visible: true, locked: false, config: { active: true, engine: 'hybrid', minConfidence: 0.45, showBoxes: true, autoLock: true } },
      { id: 'w-ai', type: 'ai', title: 'J.A.R.V.I.S.', x: 70, y: 22, w: 27, h: 29, z: 8, opacity: 0.96, scale: 1, style: 'ironman', visible: true, locked: false, config: { aiStyle: 'ironman', voiceEnabled: true, autoSpeak: false, provider: 'local', apiEndpoint: '', model: 'gpt-4o-mini' } },
      { id: 'w-calls', type: 'calls', title: 'COMMS LINK', x: 3, y: 49, w: 25, h: 23, z: 6, opacity: 0.94, scale: 1, style: 'inherit', visible: true, locked: false, config: { ringtoneVisual: true } },
      { id: 'w-notifications', type: 'notifications', title: 'ALERTS', x: 71, y: 53, w: 26, h: 25, z: 6, opacity: 0.94, scale: 1, style: 'inherit', visible: true, locked: false, config: { maxItems: 3, compact: false } },
      { id: 'w-youtube', type: 'youtube', title: 'MEDIA STREAM', x: 33, y: 69, w: 33, h: 28, z: 7, opacity: 0.95, scale: 1, style: 'inherit', visible: true, locked: false, config: { videoId: 'jfKfPfyJRdk', title: 'Workshop Synth & Lofi Stream', muted: true, compact: false } },
      { id: 'w-gestures', type: 'gestures', title: 'HAND TRACK', x: 3, y: 74, w: 20, h: 23, z: 4, opacity: 0.9, scale: 1, style: 'inherit', visible: true, locked: false, config: { sensitivity: 0.65, showSkeleton: true } }
    ]
  },

  halo: {
    name: 'Halo — MJOLNIR Mk.VI',
    theme: 'halo',
    accent: '#59c7ff',
    secondary: '#f5b841',
    globalOpacity: 0.93,
    optics: { ...DEFAULT_OPTICS },
    widgets: [
      { id: 'h-battery', type: 'battery', title: 'SHIELD / CELL', x: 32, y: 3, w: 36, h: 11, z: 5, opacity: 0.96, scale: 1, style: 'inherit', visible: true, locked: false, config: { showEta: true, lowThreshold: 25, styleVariant: 'shield' } },
      { id: 'h-reticle', type: 'reticle', title: 'VISOR RETICLE', x: 39, y: 36, w: 22, h: 26, z: 1, opacity: 0.88, scale: 1, style: 'inherit', visible: true, locked: false, config: { showCompass: true, showHorizon: false, reticleMode: 'halo' } },
      { id: 'h-gestures', type: 'gestures', title: 'MOTION TRACKER', x: 3, y: 71, w: 21, h: 25, z: 6, opacity: 0.95, scale: 1, style: 'inherit', visible: true, locked: false, config: { sensitivity: 0.65, showSkeleton: true } },
      { id: 'h-vision', type: 'vision', title: 'VISR SCANNER', x: 3, y: 17, w: 25, h: 27, z: 5, opacity: 0.94, scale: 1, style: 'inherit', visible: true, locked: false, config: { active: true, engine: 'hybrid', minConfidence: 0.45, showBoxes: true, autoLock: true } },
      { id: 'h-ai', type: 'ai', title: 'UNSC AI // WEAPON', x: 72, y: 17, w: 25, h: 28, z: 7, opacity: 0.95, scale: 1, style: 'halo', visible: true, locked: false, config: { aiStyle: 'halo', voiceEnabled: true, autoSpeak: false, provider: 'local', apiEndpoint: '', model: 'gpt-4o-mini' } },
      { id: 'h-texting', type: 'texting', title: 'SQUAD COMMS', x: 71, y: 49, w: 26, h: 28, z: 7, opacity: 0.95, scale: 1, style: 'inherit', visible: true, locked: false, config: { activeThread: 'alex', voiceReply: true } },
      { id: 'h-notifications', type: 'notifications', title: 'TAC FEED', x: 3, y: 46, w: 24, h: 22, z: 5, opacity: 0.92, scale: 1, style: 'inherit', visible: true, locked: false, config: { maxItems: 3, compact: true } },
      { id: 'h-telemetry', type: 'telemetry', title: 'OPTICS LINK', x: 75, y: 3, w: 22, h: 12, z: 4, opacity: 0.9, scale: 1, style: 'inherit', visible: true, locked: false, config: { showBudget: true } },
      { id: 'h-calls', type: 'calls', title: 'VOICE CHANNEL', x: 34, y: 76, w: 31, h: 19, z: 6, opacity: 0.94, scale: 1, style: 'inherit', visible: true, locked: false, config: { ringtoneVisual: true } }
    ]
  },

  modern: {
    name: 'Modern — Aero Minimal',
    theme: 'modern',
    accent: '#e2e8f0',
    secondary: '#34d399',
    globalOpacity: 0.92,
    optics: { ...DEFAULT_OPTICS },
    widgets: [
      { id: 'm-battery', type: 'battery', title: 'Power', x: 4, y: 4, w: 19, h: 10, z: 4, opacity: 0.94, scale: 1, style: 'inherit', visible: true, locked: false, config: { showEta: true, lowThreshold: 20, styleVariant: 'pill' } },
      { id: 'm-telemetry', type: 'telemetry', title: 'Optics', x: 77, y: 4, w: 19, h: 11, z: 4, opacity: 0.9, scale: 1, style: 'inherit', visible: true, locked: false, config: { showBudget: true } },
      { id: 'm-notifications', type: 'notifications', title: 'Notifications', x: 4, y: 17, w: 24, h: 25, z: 6, opacity: 0.95, scale: 1, style: 'inherit', visible: true, locked: false, config: { maxItems: 3, compact: false } },
      { id: 'm-youtube', type: 'youtube', title: 'YouTube', x: 4, y: 46, w: 26, h: 27, z: 7, opacity: 0.96, scale: 1, style: 'inherit', visible: true, locked: false, config: { videoId: 'jfKfPfyJRdk', title: 'Lofi Hip Hop Radio', muted: true, compact: false } },
      { id: 'm-ai', type: 'ai', title: 'Aether AI', x: 70, y: 18, w: 26, h: 29, z: 8, opacity: 0.96, scale: 1, style: 'modern', visible: true, locked: false, config: { aiStyle: 'modern', voiceEnabled: true, autoSpeak: false, provider: 'local', apiEndpoint: '', model: 'gpt-4o-mini' } },
      { id: 'm-texting', type: 'texting', title: 'Messages', x: 70, y: 51, w: 26, h: 29, z: 7, opacity: 0.95, scale: 1, style: 'inherit', visible: true, locked: false, config: { activeThread: 'alex', voiceReply: true } },
      { id: 'm-vision', type: 'vision', title: 'Vision AI', x: 35, y: 71, w: 30, h: 24, z: 5, opacity: 0.92, scale: 1, style: 'inherit', visible: true, locked: false, config: { active: true, engine: 'hybrid', minConfidence: 0.45, showBoxes: true, autoLock: true } }
    ]
  },

  liquidglass: {
    name: 'Liquid Glass — Spatial OS',
    theme: 'liquidglass',
    accent: '#ffffff',
    secondary: '#7dd3fc',
    globalOpacity: 0.96,
    optics: { ...DEFAULT_OPTICS },
    widgets: [
      { id: 'lg-battery', type: 'battery', title: 'Battery', x: 4, y: 4, w: 20, h: 10, z: 6, opacity: 0.96, scale: 1, style: 'liquidglass', visible: true, locked: false, config: { showEta: true, lowThreshold: 20, styleVariant: 'glass' } },
      { id: 'lg-calls', type: 'calls', title: 'Phone', x: 38, y: 4, w: 24, h: 16, z: 8, opacity: 0.96, scale: 1, style: 'liquidglass', visible: true, locked: false, config: { ringtoneVisual: true } },
      { id: 'lg-telemetry', type: 'telemetry', title: 'Passthrough', x: 76, y: 4, w: 20, h: 12, z: 5, opacity: 0.92, scale: 1, style: 'liquidglass', visible: true, locked: false, config: { showBudget: true } },
      { id: 'lg-youtube', type: 'youtube', title: 'YouTube Spatial', x: 4, y: 20, w: 29, h: 30, z: 10, opacity: 0.98, scale: 1, style: 'liquidglass', visible: true, locked: false, config: { videoId: 'jfKfPfyJRdk', title: 'Spatial Ambient Stream', muted: true, compact: false } },
      { id: 'lg-ai', type: 'ai', title: 'Liquid AI', x: 67, y: 20, w: 29, h: 31, z: 10, opacity: 0.98, scale: 1, style: 'liquidglass', visible: true, locked: false, config: { aiStyle: 'liquidglass', voiceEnabled: true, autoSpeak: false, provider: 'local', apiEndpoint: '', model: 'gpt-4o-mini' } },
      { id: 'lg-texting', type: 'texting', title: 'Messages', x: 4, y: 54, w: 28, h: 30, z: 8, opacity: 0.96, scale: 1, style: 'liquidglass', visible: true, locked: false, config: { activeThread: 'alex', voiceReply: true } },
      { id: 'lg-notifications', type: 'notifications', title: 'Alerts', x: 69, y: 55, w: 27, h: 27, z: 8, opacity: 0.96, scale: 1, style: 'liquidglass', visible: true, locked: false, config: { maxItems: 3, compact: false } },
      { id: 'lg-vision', type: 'vision', title: 'Visual Look Up', x: 36, y: 70, w: 28, h: 25, z: 7, opacity: 0.95, scale: 1, style: 'liquidglass', visible: true, locked: false, config: { active: true, engine: 'hybrid', minConfidence: 0.45, showBoxes: true, autoLock: true } }
    ]
  }
};

export function clonePreset(key) {
  const base = BUILTIN_PRESETS[key] || BUILTIN_PRESETS.ironman;
  return JSON.parse(JSON.stringify(base));
}

// ============================================================================
// DETERMINISTIC TEXT-BASED SHARE CODEC: AETHER1:<base64url>.<crc4>
// Shared identically with Android Kotlin NativeHudBridge.kt
// ============================================================================

function crc16(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i);
    for (let j = 0; j < 8; j++) {
      crc = (crc & 1) ? ((crc >>> 1) ^ 0x8408) : (crc >>> 1);
    }
  }
  return ((~crc) & 0xffff).toString(16).padStart(4, '0');
}

function utf8ToBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(b64) {
  const normalized = b64.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 ? '='.repeat(4 - (normalized.length % 4)) : '';
  const binary = atob(normalized + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/**
 * Compact schema mapping keeps shared text strings short & readable for copy/paste.
 */
export function encodePresetToText(preset) {
  const compact = {
    v: 1,
    n: preset.name || 'Custom HUD',
    t: preset.theme || 'ironman',
    a: preset.accent || '#38e8ff',
    s: preset.secondary || '#ffb347',
    o: Number((preset.globalOpacity ?? 0.94).toFixed(2)),
    opt: {
      ipd: preset.optics?.ipdOffset ?? 0,
      k1: preset.optics?.k1 ?? 0.22,
      k2: preset.optics?.k2 ?? 0.08,
      z: preset.optics?.fovZoom ?? 1,
      hs: preset.optics?.hudScale ?? 0.92,
      sd: preset.optics?.stereoDepth ?? 1,
      vg: preset.optics?.vignette ?? 0.35,
      gp: preset.optics?.gyroParallax ?? 0.45,
      fps: preset.optics?.targetFps ?? 60,
      res: preset.optics?.resolution ?? '720p'
    },
    w: (preset.widgets || []).map((w) => ({
      i: w.id,
      y: w.type,
      l: w.title,
      r: [
        Math.round(w.x * 10) / 10,
        Math.round(w.y * 10) / 10,
        Math.round(w.w * 10) / 10,
        Math.round(w.h * 10) / 10
      ],
      z: w.z ?? 5,
      o: w.opacity ?? 0.95,
      sc: w.scale ?? 1,
      st: w.style || 'inherit',
      ac: w.accentColor || '',
      v: w.visible === false ? 0 : 1,
      lk: w.locked ? 1 : 0,
      c: w.config || {}
    }))
  };

  const json = JSON.stringify(compact);
  const payload = utf8ToBase64Url(json);
  const checksum = crc16(payload);
  return `AETHER1:${payload}.${checksum}`;
}

export function decodePresetFromText(rawInput) {
  if (!rawInput || typeof rawInput !== 'string') {
    throw new Error('Preset code is empty.');
  }
  const trimmed = rawInput.trim();

  // Also allow raw JSON paste directly!
  if (trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed);
    return normalizePresetObject(parsed);
  }

  // Extract from URL if user pasted a full share URL containing #hud=AETHER1:...
  let code = trimmed;
  const hashMatch = trimmed.match(/AETHER1:[A-Za-z0-9_-]+\.[0-9a-fA-F]{4}/);
  if (hashMatch) {
    code = hashMatch[0];
  }

  if (!code.startsWith('AETHER1:')) {
    throw new Error('Invalid preset prefix. Expected "AETHER1:..." or JSON.');
  }

  const body = code.slice('AETHER1:'.length);
  const dotIdx = body.lastIndexOf('.');
  if (dotIdx === -1) {
    throw new Error('Missing checksum in preset code.');
  }

  const payload = body.slice(0, dotIdx);
  const providedCrc = body.slice(dotIdx + 1).toLowerCase();
  const expectedCrc = crc16(payload);
  if (providedCrc !== expectedCrc) {
    throw new Error(`Preset checksum mismatch (expected ${expectedCrc}, got ${providedCrc}). Check that the full text was copied.`);
  }

  const json = base64UrlToUtf8(payload);
  const c = JSON.parse(json);

  return normalizePresetObject({
    name: c.n || 'Imported HUD',
    theme: HUD_STYLES[c.t] ? c.t : 'ironman',
    accent: c.a || '#38e8ff',
    secondary: c.s || '#ffb347',
    globalOpacity: typeof c.o === 'number' ? c.o : 0.94,
    optics: {
      ...DEFAULT_OPTICS,
      ipdOffset: c.opt?.ipd ?? 0,
      k1: c.opt?.k1 ?? 0.22,
      k2: c.opt?.k2 ?? 0.08,
      fovZoom: c.opt?.z ?? 1,
      hudScale: c.opt?.hs ?? 0.92,
      stereoDepth: c.opt?.sd ?? 1,
      vignette: c.opt?.vg ?? 0.35,
      gyroParallax: c.opt?.gp ?? 0.45,
      targetFps: c.opt?.fps ?? 60,
      resolution: c.opt?.res ?? '720p'
    },
    widgets: Array.isArray(c.w)
      ? c.w.map((w, idx) => ({
          id: w.i || `w-${Date.now()}-${idx}`,
          type: w.y || 'note',
          title: w.l || 'Widget',
          x: w.r?.[0] ?? 10,
          y: w.r?.[1] ?? 10,
          w: w.r?.[2] ?? 24,
          h: w.r?.[3] ?? 20,
          z: w.z ?? 5,
          opacity: w.o ?? 0.95,
          scale: w.sc ?? 1,
          style: w.st || 'inherit',
          accentColor: w.ac || '',
          visible: w.v !== 0,
          locked: w.lk === 1,
          config: w.c || {}
        }))
      : []
  });
}

function normalizePresetObject(obj) {
  if (!obj || typeof obj !== 'object') {
    throw new Error('Malformed preset object.');
  }
  const theme = HUD_STYLES[obj.theme] ? obj.theme : 'ironman';
  return {
    name: String(obj.name || 'Imported HUD').slice(0, 60),
    theme,
    accent: obj.accent || HUD_STYLES[theme].accent,
    secondary: obj.secondary || HUD_STYLES[theme].secondary,
    globalOpacity: Math.min(1, Math.max(0.2, Number(obj.globalOpacity ?? 0.94))),
    optics: { ...DEFAULT_OPTICS, ...(obj.optics || {}) },
    widgets: (Array.isArray(obj.widgets) ? obj.widgets : []).map((w, idx) => ({
      id: String(w.id || `imp-${idx}`),
      type: WIDGET_CATALOG.some((cat) => cat.type === w.type) ? w.type : 'note',
      title: String(w.title || 'Widget').slice(0, 40),
      x: Math.min(95, Math.max(0, Number(w.x ?? 10))),
      y: Math.min(95, Math.max(0, Number(w.y ?? 10))),
      w: Math.min(90, Math.max(10, Number(w.w ?? 24))),
      h: Math.min(90, Math.max(8, Number(w.h ?? 20))),
      z: Math.min(24, Math.max(-12, Number(w.z ?? 5))),
      opacity: Math.min(1, Math.max(0.15, Number(w.opacity ?? 0.95))),
      scale: Math.min(1.6, Math.max(0.5, Number(w.scale ?? 1))),
      style: w.style || 'inherit',
      accentColor: w.accentColor || '',
      visible: w.visible !== false,
      locked: Boolean(w.locked),
      config: { ...(w.config || {}) }
    }))
  };
}
