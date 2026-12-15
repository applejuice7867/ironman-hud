/**
 * AETHER HUD — Core Preset Definitions, Custom Themes, Widget Catalog & AETHER1 Codec
 * Deterministic, compact, versioned text-based serialization shared identically
 * between the Web Studio Customizer, Mobile Home Screen, and Native Android App.
 */

export const FRAME_STYLES = {
  auto: { id: 'auto', name: 'Theme Default', desc: 'Inherits the active theme geometry' },
  hologram: { id: 'hologram', name: 'Hologram (Frameless)', desc: 'Open light projection with fine arc ticks & zero heavy box' },
  bracket: { id: 'bracket', name: 'Open Brackets', desc: 'Sleek side brackets [ ] with translucent mist' },
  floating: { id: 'floating', name: 'Floating Minimal', desc: 'Clean borderless spatial telemetry' },
  chamfer: { id: 'chamfer', name: 'Tactical Chamfer', desc: 'Angled 45° UNSC military bevels' },
  'curved-glass': { id: 'curved-glass', name: 'Curved Liquid Glass', desc: 'Refractive frosted glass with specular rim' }
};

export const FONT_OPTIONS = [
  { id: 'orbitron', name: 'Orbitron (Stark Tech)', value: "'Orbitron', 'Rajdhani', system-ui, sans-serif" },
  { id: 'chakra', name: 'Chakra Petch (UNSC)', value: "'Chakra Petch', 'Rajdhani', system-ui, sans-serif" },
  { id: 'rajdhani', name: 'Rajdhani (Tactical)', value: "'Rajdhani', system-ui, sans-serif" },
  { id: 'inter', name: 'Inter (Spatial Clean)', value: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" },
  { id: 'mono', name: 'JetBrains Mono (Data)', value: "'JetBrains Mono', ui-monospace, monospace" }
];

export const HUD_STYLES = {
  ironman: {
    id: 'ironman',
    name: 'Iron Man — Mark LXXXV',
    shortName: 'Iron Man',
    tagline: 'Frameless holographic arc telemetry',
    accent: '#38f2ff',
    secondary: '#ffaa2c',
    danger: '#ff4757',
    surfaceTint: '#041d2e',
    surfaceOpacity: 0.14,
    text: '#e8fcff',
    font: "'Orbitron', 'Rajdhani', system-ui, sans-serif",
    fontId: 'orbitron',
    frameStyle: 'hologram',
    glowIntensity: 0.85,
    visorOverlay: 'ironman',
    aiPersona: 'J.A.R.V.I.S.',
    description: 'Frameless Stark holographic light projection in ice-cyan & arc-gold with concentric reactor rings'
  },
  halo: {
    id: 'halo',
    name: 'Halo — MJOLNIR Mk.VI',
    shortName: 'Halo MJOLNIR',
    tagline: 'UNSC amber/sage visor & shield arc',
    accent: '#f4b938',
    secondary: '#7be088',
    danger: '#ff5247',
    surfaceTint: '#111a14',
    surfaceOpacity: 0.34,
    text: '#f5f0dc',
    font: "'Chakra Petch', 'Rajdhani', system-ui, sans-serif",
    fontId: 'chakra',
    frameStyle: 'chamfer',
    glowIntensity: 0.45,
    visorOverlay: 'halo',
    aiPersona: 'WEAPON // UNSC',
    description: 'Authentic Spartan visor with hex fringe, top energy shield bar, amber/olive tactical chrome & motion radar'
  },
  modern: {
    id: 'modern',
    name: 'Modern — Aero Minimal',
    shortName: 'Modern',
    tagline: 'Crisp matte-dark floating cockpit',
    accent: '#f1f5f9',
    secondary: '#34d399',
    danger: '#f87171',
    surfaceTint: '#0e131b',
    surfaceOpacity: 0.44,
    text: '#f8fafc',
    font: "'Inter', system-ui, -apple-system, sans-serif",
    fontId: 'inter',
    frameStyle: 'floating',
    glowIntensity: 0.18,
    visorOverlay: 'none',
    aiPersona: 'AETHER',
    description: 'Zero-clutter floating cockpit overlays tuned for crisp real-world passthrough legibility'
  },
  liquidglass: {
    id: 'liquidglass',
    name: 'Liquid Glass — Spatial OS',
    shortName: 'Liquid Glass',
    tagline: 'Refractive frosted glass & rim light',
    accent: '#ffffff',
    secondary: '#7dd3fc',
    danger: '#fb7185',
    surfaceTint: '#ffffff',
    surfaceOpacity: 0.16,
    text: '#ffffff',
    font: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
    fontId: 'inter',
    frameStyle: 'curved-glass',
    glowIntensity: 0.32,
    visorOverlay: 'none',
    aiPersona: 'AETHER GLASS',
    description: 'Refractive translucent curved glass panels with specular top-rim lighting and soft spatial depth'
  }
};

export const CUSTOM_THEME_PALETTES = [
  {
    name: 'Stealth Crimson',
    baseStyle: 'ironman',
    accent: '#ff4d5a',
    secondary: '#f59e0b',
    surfaceTint: '#1a070b',
    surfaceOpacity: 0.18,
    frameStyle: 'bracket',
    fontId: 'orbitron',
    glowIntensity: 0.78,
    visorOverlay: 'ironman',
    aiPersona: 'F.R.I.D.A.Y.'
  },
  {
    name: 'ODST Night Ops',
    baseStyle: 'halo',
    accent: '#6ee7b7',
    secondary: '#fbbf24',
    surfaceTint: '#071712',
    surfaceOpacity: 0.28,
    frameStyle: 'chamfer',
    fontId: 'chakra',
    glowIntensity: 0.55,
    visorOverlay: 'halo',
    aiPersona: 'SUPERINTENDENT'
  },
  {
    name: 'Arctic Hologram',
    baseStyle: 'liquidglass',
    accent: '#bae6fd',
    secondary: '#38bdf8',
    surfaceTint: '#e0f2fe',
    surfaceOpacity: 0.12,
    frameStyle: 'hologram',
    fontId: 'inter',
    glowIntensity: 0.65,
    visorOverlay: 'none',
    aiPersona: 'AETHER ICE'
  },
  {
    name: 'Solar Flight',
    baseStyle: 'modern',
    accent: '#fbbf24',
    secondary: '#38bdf8',
    surfaceTint: '#191307',
    surfaceOpacity: 0.24,
    frameStyle: 'floating',
    fontId: 'mono',
    glowIntensity: 0.4,
    visorOverlay: 'none',
    aiPersona: 'SOLARIS'
  }
];

export const WIDGET_CATALOG = [
  {
    type: 'map',
    name: 'Tactical Mini-Map',
    category: 'Navigation',
    icon: 'map',
    defaultW: 24,
    defaultH: 28,
    description: 'Live GPS / simulated tactical vector map with heading cone, waypoints & zoom',
    defaultConfig: { zoom: 1, mode: 'heading', showRoute: true, useGps: false }
  },
  {
    type: 'compass',
    name: 'Compass Ribbon',
    category: 'Navigation',
    icon: 'compass',
    defaultW: 40,
    defaultH: 9,
    description: 'Frameless floating 3D heading tape synced to gyro & map waypoints',
    defaultConfig: { showWaypoint: true, showDegrees: true }
  },
  {
    type: 'reticle',
    name: 'Visor Reticle & Gyro',
    category: 'Spatial',
    icon: 'crosshair',
    defaultW: 26,
    defaultH: 32,
    description: 'Center optical reticle with theme-authentic pitch ladder, arcs & rangefinder',
    defaultConfig: { showCompass: false, showHorizon: true, reticleMode: 'auto' }
  },
  {
    type: 'vitals',
    name: 'Biometrics & ECG',
    category: 'Telemetry',
    icon: 'heart',
    defaultW: 20,
    defaultH: 20,
    description: 'Live animated ECG waveform, BPM, pace/speed & suit thermal integrity',
    defaultConfig: { showEcg: true, showThermal: true }
  },
  {
    type: 'weather',
    name: 'Weather & Atmo',
    category: 'Environment',
    icon: 'cloud',
    defaultW: 20,
    defaultH: 18,
    description: 'Temperature, wind vector, humidity, UV index & barometric altitude',
    defaultConfig: { unit: 'C', showWind: true }
  },
  {
    type: 'clock',
    name: 'Chrono & Timer',
    category: 'System',
    icon: 'clock',
    defaultW: 22,
    defaultH: 13,
    description: 'Floating spatial digital clock, date & interactive mission stopwatch',
    defaultConfig: { format24: true, showTimer: true }
  },
  {
    type: 'media',
    name: 'Spatial Audio Deck',
    category: 'Media',
    icon: 'music',
    defaultW: 28,
    defaultH: 13,
    description: 'Compact floating now-playing controls with animated 3D spectrum bars',
    defaultConfig: { showSpectrum: true }
  },
  {
    type: 'battery',
    name: 'Battery & Shield',
    category: 'System',
    icon: 'battery',
    defaultW: 20,
    defaultH: 16,
    description: 'Arc Reactor ring, Spartan top shield bar, or minimal power readout',
    defaultConfig: { showEta: true, lowThreshold: 20, styleVariant: 'auto' }
  },
  {
    type: 'ai',
    name: 'Built-in AI Core',
    category: 'Intelligence',
    icon: 'sparkles',
    defaultW: 24,
    defaultH: 29,
    description: 'Voice & text AI assistant with holographic 3D core & local HUD control',
    defaultConfig: {
      aiStyle: 'inherit',
      voiceEnabled: true,
      autoSpeak: false,
      provider: 'local',
      apiEndpoint: '',
      model: 'gpt-4o-mini'
    }
  },
  {
    type: 'vision',
    name: 'Image Recognition',
    category: 'Intelligence',
    icon: 'scan',
    defaultW: 23,
    defaultH: 26,
    description: 'Real-time camera object detection, target lock & scene analysis',
    defaultConfig: {
      active: true,
      engine: 'hybrid',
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
    defaultW: 22,
    defaultH: 23,
    description: 'Live alerts with swipe-to-dismiss & native Android notification bridge',
    defaultConfig: { maxItems: 3, compact: false }
  },
  {
    type: 'texting',
    name: 'Texting / SMS',
    category: 'Comms',
    icon: 'message',
    defaultW: 23,
    defaultH: 27,
    description: 'Interactive messaging threads with quick replies and voice dictation',
    defaultConfig: { activeThread: 'alex', voiceReply: true }
  },
  {
    type: 'calls',
    name: 'Phone Calls',
    category: 'Comms',
    icon: 'phone',
    defaultW: 23,
    defaultH: 18,
    description: 'Hands-free incoming/active call HUD with gesture answer & decline',
    defaultConfig: { ringtoneVisual: true }
  },
  {
    type: 'gestures',
    name: 'Motion & Hand Radar',
    category: 'Spatial',
    icon: 'radar',
    defaultW: 20,
    defaultH: 26,
    description: 'Circular Halo-style motion tracker & optical-flow hand gesture radar',
    defaultConfig: { sensitivity: 0.65, showSkeleton: true }
  },
  {
    type: 'telemetry',
    name: 'Latency & Optics',
    category: 'Telemetry',
    icon: 'activity',
    defaultW: 20,
    defaultH: 16,
    description: 'Real-time passthrough latency (ms), FPS, IPD & stereo optics metrics',
    defaultConfig: { showBudget: true }
  },
  {
    type: 'note',
    name: 'Custom HUD Tag',
    category: 'Custom',
    icon: 'type',
    defaultW: 21,
    defaultH: 14,
    description: 'Floating custom objective, note, or status tag pinned in 3D space',
    defaultConfig: { heading: 'MISSION OBJECTIVE', body: 'Calibrate IPD & verify curved 3D visor FOV.' }
  }
];

export const DEFAULT_OPTICS = {
  ipdMm: 64,          // 54 to 76 mm physical interpupillary distance
  ipdOffset: 0,       // Synchronized shader offset: Math.round((ipdMm - 64) / 0.35)
  k1: 0.22,           // Brown-Conrady barrel distortion primary coefficient
  k2: 0.08,           // Secondary radial distortion coefficient
  fovZoom: 1.0,       // 0.75 to 1.45 camera zoom
  hudScale: 0.88,     // 0.65 to 1.12 HUD safe-area scaling inside lens circle
  fovInset: 0.84,     // 0.68 to 1.00 pulls peripheral HUD modules comfortably inside Cardboard FOV
  visorCurve: 22,     // 0 to 34 deg cylindrical 3D wrap around user's field of view
  stereoDepth: 1.3,   // Multiplier for per-widget Z parallax & stereo depth separation
  vignette: 0.32,     // Soft cardboard lens circular mask
  gyroParallax: 0.65, // Smooth 3D head-motion inertia parallax
  targetFps: 60,      // 60 or 120
  resolution: '720p'  // '480p' | '720p' | '1080p'
};

export function ipdMmToOffset(mm) {
  const clamped = Math.max(54, Math.min(76, Number(mm) || 64));
  return Math.round((clamped - 64) / 0.35);
}

export function ipdOffsetToMm(offset) {
  const mm = 64 + (Number(offset) || 0) * 0.35;
  return Math.max(54, Math.min(76, Math.round(mm * 10) / 10));
}

export const BUILTIN_PRESETS = {
  ironman: {
    name: 'Iron Man — Mark LXXXV',
    theme: 'ironman',
    accent: '#38f2ff',
    secondary: '#ffaa2c',
    surfaceTint: '#041d2e',
    surfaceOpacity: 0.14,
    frameStyle: 'hologram',
    fontId: 'orbitron',
    glowIntensity: 0.85,
    visorOverlay: 'ironman',
    aiPersona: 'J.A.R.V.I.S.',
    globalOpacity: 0.95,
    optics: { ...DEFAULT_OPTICS, visorCurve: 24, fovInset: 0.84, stereoDepth: 1.35 },
    widgets: [
      { id: 'im-compass', type: 'compass', title: 'HEADING', x: 29, y: 4, w: 42, h: 9, z: 3, yaw: 0, pitch: 8, opacity: 0.94, scale: 1, style: 'inherit', frameStyle: 'floating', showHeader: false, visible: true, locked: false, config: { showWaypoint: true, showDegrees: true } },
      { id: 'im-reticle', type: 'reticle', title: 'ARC OPTICS', x: 37, y: 28, w: 26, h: 36, z: 1, yaw: 0, pitch: 0, opacity: 0.92, scale: 1, style: 'inherit', frameStyle: 'floating', showHeader: false, visible: true, locked: false, config: { showCompass: false, showHorizon: true, reticleMode: 'ironman' } },
      { id: 'im-battery', type: 'battery', title: 'ARC CORE', x: 6, y: 7, w: 17, h: 20, z: 9, yaw: 0, pitch: 0, opacity: 0.96, scale: 1, style: 'inherit', frameStyle: 'hologram', showHeader: false, visible: true, locked: false, config: { showEta: true, lowThreshold: 20, styleVariant: 'arc' } },
      { id: 'im-vision', type: 'vision', title: 'TARGET SCAN', x: 6, y: 30, w: 22, h: 26, z: 10, yaw: 0, pitch: 0, opacity: 0.94, scale: 1, style: 'inherit', frameStyle: 'auto', showHeader: true, visible: true, locked: false, config: { active: true, engine: 'hybrid', minConfidence: 0.45, showBoxes: true, autoLock: true } },
      { id: 'im-map', type: 'map', title: 'HOLOMAP', x: 6, y: 59, w: 23, h: 31, z: 12, yaw: 0, pitch: 0, opacity: 0.95, scale: 1, style: 'inherit', frameStyle: 'auto', showHeader: true, visible: true, locked: false, config: { zoom: 1, mode: 'heading', showRoute: true, useGps: false } },
      { id: 'im-vitals', type: 'vitals', title: 'BIOMETRICS', x: 75, y: 7, w: 19, h: 20, z: 9, yaw: 0, pitch: 0, opacity: 0.95, scale: 1, style: 'inherit', frameStyle: 'auto', showHeader: true, visible: true, locked: false, config: { showEcg: true, showThermal: true } },
      { id: 'im-ai', type: 'ai', title: 'J.A.R.V.I.S.', x: 71, y: 30, w: 23, h: 31, z: 13, yaw: 0, pitch: 0, opacity: 0.96, scale: 1, style: 'ironman', frameStyle: 'auto', showHeader: true, visible: true, locked: false, config: { aiStyle: 'ironman', voiceEnabled: true, autoSpeak: false, provider: 'local', apiEndpoint: '', model: 'gpt-4o-mini' } },
      { id: 'im-notifications', type: 'notifications', title: 'ALERTS', x: 71, y: 64, w: 23, h: 26, z: 10, yaw: 0, pitch: 0, opacity: 0.94, scale: 1, style: 'inherit', frameStyle: 'auto', showHeader: true, visible: true, locked: false, config: { maxItems: 2, compact: true } },
      { id: 'im-media', type: 'media', title: 'AUDIO LINK', x: 35, y: 80, w: 30, h: 12, z: 11, yaw: 0, pitch: -8, opacity: 0.93, scale: 1, style: 'inherit', frameStyle: 'hologram', showHeader: false, visible: true, locked: false, config: { showSpectrum: true } }
    ]
  },

  halo: {
    name: 'Halo — MJOLNIR Mk.VI',
    theme: 'halo',
    accent: '#f4b938',
    secondary: '#7be088',
    surfaceTint: '#111a14',
    surfaceOpacity: 0.34,
    frameStyle: 'chamfer',
    fontId: 'chakra',
    glowIntensity: 0.45,
    visorOverlay: 'halo',
    aiPersona: 'WEAPON // UNSC',
    globalOpacity: 0.95,
    optics: { ...DEFAULT_OPTICS, visorCurve: 22, fovInset: 0.84, stereoDepth: 1.25 },
    widgets: [
      { id: 'h-battery', type: 'battery', title: 'MJOLNIR SHIELD', x: 28, y: 4, w: 44, h: 11, z: 7, yaw: 0, pitch: 10, opacity: 0.98, scale: 1, style: 'inherit', frameStyle: 'floating', showHeader: false, visible: true, locked: false, config: { showEta: true, lowThreshold: 25, styleVariant: 'shield' } },
      { id: 'h-compass', type: 'compass', title: 'UNSC COMPASS', x: 32, y: 16, w: 36, h: 8, z: 4, yaw: 0, pitch: 5, opacity: 0.92, scale: 1, style: 'inherit', frameStyle: 'floating', showHeader: false, visible: true, locked: false, config: { showWaypoint: true, showDegrees: true } },
      { id: 'h-reticle', type: 'reticle', title: 'VISOR RETICLE', x: 38, y: 35, w: 24, h: 28, z: 1, yaw: 0, pitch: 0, opacity: 0.9, scale: 1, style: 'inherit', frameStyle: 'floating', showHeader: false, visible: true, locked: false, config: { showCompass: false, showHorizon: false, reticleMode: 'halo' } },
      { id: 'h-map', type: 'map', title: 'TAC MAP', x: 6, y: 9, w: 22, h: 26, z: 9, yaw: 0, pitch: 0, opacity: 0.95, scale: 1, style: 'inherit', frameStyle: 'auto', showHeader: true, visible: true, locked: false, config: { zoom: 1, mode: 'heading', showRoute: true, useGps: false } },
      { id: 'h-notifications', type: 'notifications', title: 'TAC FEED', x: 6, y: 38, w: 22, h: 21, z: 8, yaw: 0, pitch: 0, opacity: 0.93, scale: 1, style: 'inherit', frameStyle: 'auto', showHeader: true, visible: true, locked: false, config: { maxItems: 2, compact: true } },
      { id: 'h-gestures', type: 'gestures', title: 'MOTION TRACKER', x: 6, y: 62, w: 20, h: 29, z: 12, yaw: 0, pitch: 0, opacity: 0.96, scale: 1, style: 'inherit', frameStyle: 'floating', showHeader: false, visible: true, locked: false, config: { sensitivity: 0.65, showSkeleton: true } },
      { id: 'h-telemetry', type: 'telemetry', title: 'OPTICS // HUD', x: 73, y: 9, w: 21, h: 18, z: 9, yaw: 0, pitch: 0, opacity: 0.94, scale: 1, style: 'inherit', frameStyle: 'auto', showHeader: true, visible: true, locked: false, config: { showBudget: true } },
      { id: 'h-ai', type: 'ai', title: 'WEAPON // AI', x: 71, y: 30, w: 23, h: 30, z: 11, yaw: 0, pitch: 0, opacity: 0.95, scale: 1, style: 'halo', frameStyle: 'auto', showHeader: true, visible: true, locked: false, config: { aiStyle: 'halo', voiceEnabled: true, autoSpeak: false, provider: 'local', apiEndpoint: '', model: 'gpt-4o-mini' } },
      { id: 'h-texting', type: 'texting', title: 'SQUAD COMMS', x: 71, y: 63, w: 23, h: 28, z: 10, yaw: 0, pitch: 0, opacity: 0.95, scale: 1, style: 'inherit', frameStyle: 'auto', showHeader: true, visible: true, locked: false, config: { activeThread: 'alex', voiceReply: true } },
      { id: 'h-clock', type: 'clock', title: 'OP CHRONO', x: 37, y: 80, w: 26, h: 12, z: 9, yaw: 0, pitch: -7, opacity: 0.94, scale: 1, style: 'inherit', frameStyle: 'chamfer', showHeader: false, visible: true, locked: false, config: { format24: true, showTimer: true } }
    ]
  },

  modern: {
    name: 'Modern — Aero Minimal',
    theme: 'modern',
    accent: '#f1f5f9',
    secondary: '#34d399',
    surfaceTint: '#0e131b',
    surfaceOpacity: 0.44,
    frameStyle: 'floating',
    fontId: 'inter',
    glowIntensity: 0.18,
    visorOverlay: 'none',
    aiPersona: 'AETHER',
    globalOpacity: 0.94,
    optics: { ...DEFAULT_OPTICS, visorCurve: 16, fovInset: 0.85, stereoDepth: 1.15 },
    widgets: [
      { id: 'm-compass', type: 'compass', title: 'Heading', x: 31, y: 5, w: 38, h: 8, z: 3, yaw: 0, pitch: 6, opacity: 0.92, scale: 1, style: 'inherit', frameStyle: 'floating', showHeader: false, visible: true, locked: false, config: { showWaypoint: true, showDegrees: true } },
      { id: 'm-clock', type: 'clock', title: 'Clock', x: 8, y: 8, w: 20, h: 14, z: 7, yaw: 0, pitch: 0, opacity: 0.95, scale: 1, style: 'inherit', frameStyle: 'auto', showHeader: false, visible: true, locked: false, config: { format24: true, showTimer: true } },
      { id: 'm-weather', type: 'weather', title: 'Weather', x: 8, y: 25, w: 20, h: 19, z: 8, yaw: 0, pitch: 0, opacity: 0.94, scale: 1, style: 'inherit', frameStyle: 'auto', showHeader: true, visible: true, locked: false, config: { unit: 'C', showWind: true } },
      { id: 'm-map', type: 'map', title: 'Navigation', x: 8, y: 47, w: 23, h: 31, z: 10, yaw: 0, pitch: 0, opacity: 0.96, scale: 1, style: 'inherit', frameStyle: 'auto', showHeader: true, visible: true, locked: false, config: { zoom: 1, mode: 'heading', showRoute: true, useGps: false } },
      { id: 'm-battery', type: 'battery', title: 'Power', x: 74, y: 8, w: 18, h: 12, z: 7, yaw: 0, pitch: 0, opacity: 0.95, scale: 1, style: 'inherit', frameStyle: 'auto', showHeader: false, visible: true, locked: false, config: { showEta: true, lowThreshold: 20, styleVariant: 'pill' } },
      { id: 'm-ai', type: 'ai', title: 'Aether AI', x: 70, y: 23, w: 22, h: 30, z: 11, yaw: 0, pitch: 0, opacity: 0.96, scale: 1, style: 'modern', frameStyle: 'auto', showHeader: true, visible: true, locked: false, config: { aiStyle: 'modern', voiceEnabled: true, autoSpeak: false, provider: 'local', apiEndpoint: '', model: 'gpt-4o-mini' } },
      { id: 'm-notifications', type: 'notifications', title: 'Notifications', x: 70, y: 56, w: 22, h: 25, z: 9, yaw: 0, pitch: 0, opacity: 0.94, scale: 1, style: 'inherit', frameStyle: 'auto', showHeader: true, visible: true, locked: false, config: { maxItems: 3, compact: false } },
      { id: 'm-media', type: 'media', title: 'Now Playing', x: 35, y: 80, w: 30, h: 12, z: 10, yaw: 0, pitch: -6, opacity: 0.95, scale: 1, style: 'inherit', frameStyle: 'auto', showHeader: false, visible: true, locked: false, config: { showSpectrum: true } }
    ]
  },

  liquidglass: {
    name: 'Liquid Glass — Spatial OS',
    theme: 'liquidglass',
    accent: '#ffffff',
    secondary: '#7dd3fc',
    surfaceTint: '#ffffff',
    surfaceOpacity: 0.16,
    frameStyle: 'curved-glass',
    fontId: 'inter',
    glowIntensity: 0.32,
    visorOverlay: 'none',
    aiPersona: 'AETHER GLASS',
    globalOpacity: 0.96,
    optics: { ...DEFAULT_OPTICS, visorCurve: 20, fovInset: 0.84, stereoDepth: 1.35 },
    widgets: [
      { id: 'lg-clock', type: 'clock', title: 'Time', x: 38, y: 5, w: 24, h: 12, z: 7, yaw: 0, pitch: 7, opacity: 0.97, scale: 1, style: 'liquidglass', frameStyle: 'curved-glass', showHeader: false, visible: true, locked: false, config: { format24: false, showTimer: true } },
      { id: 'lg-weather', type: 'weather', title: 'Atmosphere', x: 8, y: 10, w: 20, h: 19, z: 9, yaw: 0, pitch: 0, opacity: 0.96, scale: 1, style: 'liquidglass', frameStyle: 'curved-glass', showHeader: true, visible: true, locked: false, config: { unit: 'C', showWind: true } },
      { id: 'lg-map', type: 'map', title: 'Spatial Map', x: 8, y: 32, w: 23, h: 31, z: 11, yaw: 0, pitch: 0, opacity: 0.97, scale: 1, style: 'liquidglass', frameStyle: 'curved-glass', showHeader: true, visible: true, locked: false, config: { zoom: 1, mode: 'heading', showRoute: true, useGps: false } },
      { id: 'lg-battery', type: 'battery', title: 'Battery', x: 8, y: 66, w: 20, h: 14, z: 8, yaw: 0, pitch: 0, opacity: 0.96, scale: 1, style: 'liquidglass', frameStyle: 'curved-glass', showHeader: false, visible: true, locked: false, config: { showEta: true, lowThreshold: 20, styleVariant: 'glass' } },
      { id: 'lg-ai', type: 'ai', title: 'Liquid AI', x: 69, y: 12, w: 23, h: 31, z: 12, yaw: 0, pitch: 0, opacity: 0.98, scale: 1, style: 'liquidglass', frameStyle: 'curved-glass', showHeader: true, visible: true, locked: false, config: { aiStyle: 'liquidglass', voiceEnabled: true, autoSpeak: false, provider: 'local', apiEndpoint: '', model: 'gpt-4o-mini' } },
      { id: 'lg-notifications', type: 'notifications', title: 'Alerts', x: 69, y: 46, w: 23, h: 25, z: 10, yaw: 0, pitch: 0, opacity: 0.96, scale: 1, style: 'liquidglass', frameStyle: 'curved-glass', showHeader: true, visible: true, locked: false, config: { maxItems: 3, compact: false } },
      { id: 'lg-media', type: 'media', title: 'Spatial Audio', x: 35, y: 79, w: 30, h: 13, z: 12, yaw: 0, pitch: -7, opacity: 0.98, scale: 1, style: 'liquidglass', frameStyle: 'curved-glass', showHeader: false, visible: true, locked: false, config: { showSpectrum: true } }
    ]
  }
};

export function resolveFontFamily(fontId, fallbackTheme = 'ironman') {
  const found = FONT_OPTIONS.find((f) => f.id === fontId);
  if (found) return found.value;
  return HUD_STYLES[fallbackTheme]?.font || FONT_OPTIONS[0].value;
}

export function clonePreset(key) {
  const base = BUILTIN_PRESETS[key] || BUILTIN_PRESETS.ironman;
  return JSON.parse(JSON.stringify(base));
}

// ============================================================================
// DETERMINISTIC TEXT-BASED SHARE CODEC: AETHER1:<base64url>.<crc4>
// Backward-compatible with v1.0.x codes while preserving custom themes & 3D optics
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

export function encodePresetToText(preset) {
  const opt = preset.optics || DEFAULT_OPTICS;
  const ipdMm = opt.ipdMm ?? ipdOffsetToMm(opt.ipdOffset ?? 0);
  const compact = {
    v: 2,
    n: preset.name || 'Custom HUD',
    t: preset.theme || 'ironman',
    a: preset.accent || '#38f2ff',
    s: preset.secondary || '#ffaa2c',
    st: preset.surfaceTint || '#041d2e',
    so: Number((preset.surfaceOpacity ?? 0.2).toFixed(2)),
    fs: preset.frameStyle || 'hologram',
    fn: preset.fontId || 'orbitron',
    gl: Number((preset.glowIntensity ?? 0.6).toFixed(2)),
    vo: preset.visorOverlay || 'none',
    ap: preset.aiPersona || '',
    o: Number((preset.globalOpacity ?? 0.94).toFixed(2)),
    opt: {
      ipdMm,
      ipd: ipdMmToOffset(ipdMm),
      k1: opt.k1 ?? 0.22,
      k2: opt.k2 ?? 0.08,
      z: opt.fovZoom ?? 1,
      hs: opt.hudScale ?? 0.88,
      fi: opt.fovInset ?? 0.84,
      vc: opt.visorCurve ?? 22,
      sd: opt.stereoDepth ?? 1.3,
      vg: opt.vignette ?? 0.32,
      gp: opt.gyroParallax ?? 0.65,
      fps: opt.targetFps ?? 60,
      res: opt.resolution ?? '720p'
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
      z: w.z ?? 6,
      yw: w.yaw ?? 0,
      pt: w.pitch ?? 0,
      o: w.opacity ?? 0.95,
      sc: w.scale ?? 1,
      st: w.style || 'inherit',
      fs: w.frameStyle || 'auto',
      sh: w.showHeader === false ? 0 : 1,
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

  if (trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed);
    return normalizePresetObject(parsed);
  }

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

  const theme = HUD_STYLES[c.t] ? c.t : 'ironman';
  const styleDef = HUD_STYLES[theme];
  const ipdMm = c.opt?.ipdMm ?? ipdOffsetToMm(c.opt?.ipd ?? 0);

  return normalizePresetObject({
    name: c.n || 'Imported HUD',
    theme,
    accent: c.a || styleDef.accent,
    secondary: c.s || styleDef.secondary,
    surfaceTint: c.st || styleDef.surfaceTint,
    surfaceOpacity: typeof c.so === 'number' ? c.so : styleDef.surfaceOpacity,
    frameStyle: FRAME_STYLES[c.fs] ? c.fs : styleDef.frameStyle,
    fontId: c.fn || styleDef.fontId,
    glowIntensity: typeof c.gl === 'number' ? c.gl : styleDef.glowIntensity,
    visorOverlay: c.vo ?? styleDef.visorOverlay,
    aiPersona: c.ap || styleDef.aiPersona,
    globalOpacity: typeof c.o === 'number' ? c.o : 0.94,
    optics: {
      ...DEFAULT_OPTICS,
      ipdMm,
      ipdOffset: ipdMmToOffset(ipdMm),
      k1: c.opt?.k1 ?? 0.22,
      k2: c.opt?.k2 ?? 0.08,
      fovZoom: c.opt?.z ?? 1,
      hudScale: c.opt?.hs ?? 0.88,
      fovInset: c.opt?.fi ?? 0.84,
      visorCurve: c.opt?.vc ?? 22,
      stereoDepth: c.opt?.sd ?? 1.3,
      vignette: c.opt?.vg ?? 0.32,
      gyroParallax: c.opt?.gp ?? 0.65,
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
          z: w.z ?? 6,
          yaw: w.yw ?? 0,
          pitch: w.pt ?? 0,
          opacity: w.o ?? 0.95,
          scale: w.sc ?? 1,
          style: w.st || 'inherit',
          frameStyle: w.fs || 'auto',
          showHeader: w.sh !== 0,
          accentColor: w.ac || '',
          visible: w.v !== 0,
          locked: w.lk === 1,
          config: w.c || {}
        }))
      : []
  });
}

export function normalizePresetObject(obj) {
  if (!obj || typeof obj !== 'object') {
    throw new Error('Malformed preset object.');
  }
  const theme = HUD_STYLES[obj.theme] ? obj.theme : 'ironman';
  const styleDef = HUD_STYLES[theme];
  const rawOpt = obj.optics || {};
  const ipdMm = rawOpt.ipdMm != null ? Number(rawOpt.ipdMm) : ipdOffsetToMm(rawOpt.ipdOffset ?? 0);

  return {
    name: String(obj.name || 'Imported HUD').slice(0, 60),
    theme,
    customThemeId: obj.customThemeId || '',
    accent: obj.accent || styleDef.accent,
    secondary: obj.secondary || styleDef.secondary,
    surfaceTint: obj.surfaceTint || styleDef.surfaceTint,
    surfaceOpacity: Math.min(0.85, Math.max(0, Number(obj.surfaceOpacity ?? styleDef.surfaceOpacity))),
    frameStyle: FRAME_STYLES[obj.frameStyle] ? obj.frameStyle : styleDef.frameStyle,
    fontId: obj.fontId || styleDef.fontId,
    glowIntensity: Math.min(1.5, Math.max(0, Number(obj.glowIntensity ?? styleDef.glowIntensity))),
    visorOverlay: obj.visorOverlay ?? styleDef.visorOverlay,
    aiPersona: obj.aiPersona || styleDef.aiPersona,
    globalOpacity: Math.min(1, Math.max(0.2, Number(obj.globalOpacity ?? 0.94))),
    optics: {
      ...DEFAULT_OPTICS,
      ...rawOpt,
      ipdMm: Math.max(54, Math.min(76, ipdMm)),
      ipdOffset: ipdMmToOffset(ipdMm)
    },
    widgets: (Array.isArray(obj.widgets) ? obj.widgets : []).map((w, idx) => ({
      id: String(w.id || `imp-${idx}`),
      type: WIDGET_CATALOG.some((cat) => cat.type === w.type) ? w.type : 'note',
      title: String(w.title || 'Widget').slice(0, 40),
      x: Math.min(94, Math.max(0, Number(w.x ?? 10))),
      y: Math.min(94, Math.max(0, Number(w.y ?? 10))),
      w: Math.min(90, Math.max(10, Number(w.w ?? 22))),
      h: Math.min(90, Math.max(6, Number(w.h ?? 18))),
      z: Math.min(28, Math.max(-12, Number(w.z ?? 6))),
      yaw: Math.min(35, Math.max(-35, Number(w.yaw ?? 0))),
      pitch: Math.min(25, Math.max(-25, Number(w.pitch ?? 0))),
      opacity: Math.min(1, Math.max(0.15, Number(w.opacity ?? 0.95))),
      scale: Math.min(1.5, Math.max(0.55, Number(w.scale ?? 1))),
      style: w.style || 'inherit',
      frameStyle: FRAME_STYLES[w.frameStyle] ? w.frameStyle : 'auto',
      showHeader: w.showHeader !== false,
      accentColor: w.accentColor || '',
      visible: w.visible !== false,
      locked: Boolean(w.locked),
      config: { ...(w.config || {}) }
    }))
  };
}
