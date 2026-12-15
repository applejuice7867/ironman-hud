/**
 * AETHER HUD — Real Multi-Provider AI Assistant & Multimodal Vision Engine
 *
 * Supports user API keys directly out of the box:
 *  - Google Gemini (gemini-2.5-flash / gemini-2.0-flash) with live camera Vision!
 *  - OpenAI (gpt-4o-mini / gpt-4o) with live camera Vision!
 *  - OpenRouter / Custom OpenAI-Compatible endpoints (Groq, Together, DeepSeek, etc.)
 *  - Local Ollama (http://localhost:11434 or LAN IP)
 *  - Instant Built-in Local HUD Agent for zero-latency HUD commands (Switch theme, Set IPD, Add map, Navigate, etc.)
 */

import { HUD_STYLES } from './presets.js';

export const AI_PROVIDER_DEFAULTS = {
  local: { label: 'Local HUD Agent (No Key)', model: '', endpoint: '' },
  gemini: {
    label: 'Google Gemini API',
    model: 'gemini-2.5-flash',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent'
  },
  openai: {
    label: 'OpenAI API',
    model: 'gpt-4o-mini',
    endpoint: 'https://api.openai.com/v1/chat/completions'
  },
  openrouter: {
    label: 'OpenRouter / Custom OpenAI API',
    model: 'openai/gpt-4o-mini',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions'
  },
  ollama: {
    label: 'Local Ollama',
    model: 'llama3.2',
    endpoint: 'http://localhost:11434/v1/chat/completions'
  }
};

export class HudAiEngine {
  constructor(store, actions) {
    this.store = store;
    this.actions = actions; // { switchNextCamera, captureSnapshot }
    this.recognition = null;
  }

  startVoiceListening(onResult) {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      this.store.showToast('Voice dictation requires Chrome/Edge/Safari Web Speech API', 'error');
      return false;
    }

    if (this.recognition) {
      try { this.recognition.stop(); } catch (_) {}
    }

    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    this.store.state.ai.listening = true;
    this.store.emit(['ai']);

    rec.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript || '';
      this.store.state.ai.listening = false;
      this.store.emit(['ai']);
      if (transcript) {
        if (onResult) onResult(transcript);
        else this.ask(transcript);
      }
    };

    rec.onerror = () => {
      this.store.state.ai.listening = false;
      this.store.emit(['ai']);
    };

    rec.onend = () => {
      this.store.state.ai.listening = false;
      this.store.emit(['ai']);
    };

    this.recognition = rec;
    try {
      rec.start();
      return true;
    } catch (_) {
      this.store.state.ai.listening = false;
      this.store.emit(['ai']);
      return false;
    }
  }

  speak(text) {
    if (!('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.05;
      utter.pitch = this.store.state.preset.theme === 'ironman' ? 0.94 : 1.0;
      window.speechSynthesis.speak(utter);
    } catch (_) {}
  }

  _resolveEffectiveConfig(widgetConfig = {}) {
    const g = this.store.state.ai;
    const provider = (g.provider && g.provider !== 'local')
      ? g.provider
      : (widgetConfig.provider && widgetConfig.provider !== 'local' ? widgetConfig.provider : 'local');
    const apiKey = (g.apiKey || '').trim();
    const defaults = AI_PROVIDER_DEFAULTS[provider] || AI_PROVIDER_DEFAULTS.local;
    const model = (g.model || widgetConfig.model || defaults.model || '').trim();
    const apiEndpoint = (g.apiEndpoint || widgetConfig.apiEndpoint || '').trim();
    const autoSpeak = Boolean(g.autoSpeak || widgetConfig.autoSpeak);
    return { provider, apiKey, model, apiEndpoint, autoSpeak };
  }

  async testConnection() {
    const cfg = this._resolveEffectiveConfig();
    if (cfg.provider === 'local') {
      this.store.showToast('Select Gemini, OpenAI, OpenRouter, or Ollama to test an API key');
      return { ok: true, message: 'Local HUD Agent active' };
    }
    if (cfg.provider !== 'ollama' && !cfg.apiKey) {
      this.store.showToast(`Enter your ${cfg.provider.toUpperCase()} API key first`, 'error');
      return { ok: false, message: 'Missing API key' };
    }
    this.store.state.ai.statusText = `Testing ${cfg.provider.toUpperCase()}...`;
    this.store.emit(['ai']);
    try {
      const reply = await this._callExternalLlm('Reply with "Online" in 3 words or less.', cfg, null);
      this.store.state.ai.statusText = `✓ ${cfg.provider.toUpperCase()} · ${cfg.model}`;
      this.store.showToast(`AI Connected (${cfg.provider.toUpperCase()}): ${reply.slice(0, 48)}`);
      this.store.emit(['ai']);
      return { ok: true, message: reply };
    } catch (err) {
      this.store.state.ai.statusText = `✕ ${err.message.slice(0, 32)}`;
      this.store.showToast(`API Test Failed: ${err.message}`, 'error');
      this.store.emit(['ai']);
      return { ok: false, message: err.message };
    }
  }

  async ask(promptText, widgetConfig = {}) {
    const query = (promptText || '').trim();
    if (!query) return;

    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    this.store.state.ai.messages.push({ role: 'user', text: query, time: ts });
    this.store.state.ai.thinking = true;
    this.store.emit(['ai']);

    const cfg = this._resolveEffectiveConfig(widgetConfig);
    const hasCloudLlm = cfg.provider !== 'local' && (Boolean(cfg.apiKey) || cfg.provider === 'ollama');

    // 1. Always execute direct HUD control commands immediately (switch theme, set IPD, add module, navigate, etc.)
    const directCommandReply = this._tryDirectHudCommand(query);
    if (directCommandReply) {
      await new Promise((r) => setTimeout(r, 120));
      this._finishReply(directCommandReply, cfg);
      return;
    }

    // 2. If user has configured a real API key / Ollama, route conversational & visual queries directly to their LLM!
    if (hasCloudLlm) {
      const wantsVision = /\b(see|seeing|look|looking|identify|camera|front of me|holding|read this|what is this)\b/i.test(query);
      let snapshotDataUrl = null;
      if (wantsVision) {
        if (window.AetherNative?.requestVisionSnapshot) {
          try { window.AetherNative.requestVisionSnapshot(); } catch (_) {}
        }
        snapshotDataUrl = this.actions?.captureSnapshot?.() || null;
      }
      try {
        const reply = await this._callExternalLlm(query, cfg, snapshotDataUrl);
        this.store.state.ai.statusText = `✓ ${cfg.provider.toUpperCase()} · ${cfg.model}`;
        this._finishReply(reply, cfg);
        return;
      } catch (err) {
        this.store.state.ai.statusText = `✕ ${err.message.slice(0, 32)}`;
        this._finishReply(
          `${cfg.provider.toUpperCase()} error: ${err.message}. Check your API key/model in AI settings.`,
          cfg
        );
        return;
      }
    }

    // 3. Offline local HUD fallback answers (telemetry, vision summary, weather, battery, notifications)
    await new Promise((r) => setTimeout(r, 180));
    this._finishReply(this._localOfflineAnswer(query), cfg);
  }

  _finishReply(text, cfg) {
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    this.store.state.ai.thinking = false;
    this.store.state.ai.messages.push({ role: 'assistant', text, time: ts });
    if (this.store.state.ai.messages.length > 24) {
      this.store.state.ai.messages = this.store.state.ai.messages.slice(-24);
    }
    this.store.emit(['ai']);
    if (cfg.autoSpeak) {
      this.speak(text);
    }
  }

  _tryDirectHudCommand(raw) {
    const q = raw.toLowerCase();
    const persona = this.store.state.preset.aiPersona || HUD_STYLES[this.store.state.preset.theme]?.aiPersona || 'AETHER';

    // Explicit theme switches
    if (/\b(switch|change|load|mode)\b.*\b(halo|spartan|mjolnir)\b/.test(q) || q === 'halo') {
      this.store.loadBuiltinPreset('halo');
      return `WEAPON // UNSC: MJOLNIR Mk.VI visor engaged.`;
    }
    if (/\b(switch|change|load|mode)\b.*\b(iron man|jarvis|mark)\b/.test(q) || q === 'iron man') {
      this.store.loadBuiltinPreset('ironman');
      return `J.A.R.V.I.S.: Mark LXXXV holographic projection online.`;
    }
    if (/\b(switch|change|load|mode)\b.*\b(liquid glass)\b/.test(q) || q === 'liquid glass') {
      this.store.loadBuiltinPreset('liquidglass');
      return `${persona}: Switched to Liquid Glass spatial interface.`;
    }
    if (/\b(switch|change|load|mode)\b.*\b(modern|minimal)\b/.test(q) || q === 'modern') {
      this.store.loadBuiltinPreset('modern');
      return `${persona}: Loaded Modern Aero Minimal HUD.`;
    }

    // IPD calibration
    const ipdMatch = q.match(/(?:set\s+)?ipd\s*(?:to\s*)?(\d{2}(?:\.\d)?)/);
    if (ipdMatch) {
      const mm = Math.max(54, Math.min(76, Number(ipdMatch[1])));
      this.store.updateOptics({ ipdMm: mm });
      return `${persona}: Calibrated Cardboard IPD to ${mm}mm across camera & 3D HUD.`;
    }

    // Google Maps navigation command
    const navMatch = raw.match(/^(?:navigate|directions|route|go)\s+to\s+(.+)$/i);
    if (navMatch) {
      const dest = navMatch[1].trim();
      this.store.state.nav.destination = dest;
      this.store.openGoogleMaps(dest);
      return `${persona}: Launching Google Maps navigation to "${dest}".`;
    }

    // Add widgets
    if (q.startsWith('add ')) {
      const mapAdd = [
        [['map', 'nav'], 'map', 'Tactical Mini-Map'],
        [['compass', 'heading'], 'compass', 'Horizon Compass Ribbon'],
        [['vital', 'heart', 'bio', 'ecg'], 'vitals', 'Biometrics & ECG'],
        [['weather', 'temp', 'wind'], 'weather', 'Weather & Atmo'],
        [['clock', 'timer', 'chrono', 'stopwatch'], 'clock', 'Chrono & Timer'],
        [['music', 'media', 'audio'], 'media', 'Spatial Audio Deck'],
        [['youtube', 'video'], 'youtube', 'YouTube Player'],
        [['battery', 'shield'], 'battery', 'Battery & Shield'],
        [['text', 'message', 'sms'], 'texting', 'Texting / SMS'],
        [['call', 'phone'], 'calls', 'Phone Calls'],
        [['notif'], 'notifications', 'Notifications Feed'],
        [['vision', 'scan', 'recognition'], 'vision', 'Image Recognition']
      ];
      for (const [keys, type, label] of mapAdd) {
        if (keys.some((k) => q.includes(k))) {
          this.store.addWidget(type);
          return `${persona}: Added ${label} to your visor.`;
        }
      }
    }

    if (q.includes('switch camera') || q.includes('next camera')) {
      this.actions?.switchNextCamera?.();
      return `${persona}: Cycling to next camera lens.`;
    }

    if (q.includes('answer') && q.includes('call')) {
      this.store.updateCall({ status: 'active', durationSec: 0 });
      return `${persona}: Call with ${this.store.state.call.caller} connected.`;
    }
    if ((q.includes('end') || q.includes('hang') || q.includes('decline')) && q.includes('call')) {
      this.store.updateCall({ status: 'ended' });
      return `${persona}: Voice channel closed.`;
    }

    const textMatch = raw.match(/^(?:text|message|reply)\s+([a-z]+)\s+(.+)$/i);
    if (textMatch) {
      const targetName = textMatch[1].toLowerCase();
      const body = textMatch[2];
      const threadId = Object.keys(this.store.state.messages.threads).find((k) =>
        k.includes(targetName) || this.store.state.messages.threads[k].name.toLowerCase().includes(targetName)
      ) || this.store.state.messages.activeThreadId;
      this.store.sendMessage(threadId, body, 'me');
      return `${persona}: Sent "${body}" to ${this.store.state.messages.threads[threadId].name}.`;
    }

    if (q.includes('export preset') || q.includes('share code') || q.includes('preset code')) {
      const code = this.store.exportPresetText();
      navigator.clipboard?.writeText(code).catch(() => {});
      return `${persona}: Copied your AETHER1 preset code (${code.length} chars) to clipboard.`;
    }

    return null;
  }

  _localOfflineAnswer(query) {
    const persona = this.store.state.preset.aiPersona || HUD_STYLES[this.store.state.preset.theme]?.aiPersona || 'AETHER';
    const q = query.toLowerCase();

    if (q.includes('battery') || q.includes('power') || q.includes('charge')) {
      const b = this.store.state.battery;
      return `${persona}: Power cell at ${b.level}% (${b.charging ? 'Charging' : `~${b.dischargingTimeMin}m remaining`}).`;
    }
    if (q.includes('see') || q.includes('look') || q.includes('scan') || q.includes('object')) {
      const v = this.store.state.vision;
      const top = v.detections.map((d) => `${d.label} (${Math.round(d.confidence * 100)}%, ~${d.distM}m)`).join('; ');
      return top
        ? `${persona}: Visual scan (${v.engineLoaded}): ${top}. Add a Gemini/OpenAI key for full AI Vision descriptions.`
        : `${persona}: ${v.sceneSummary}. Add a Gemini/OpenAI API key for full AI Vision.`;
    }
    if (q.includes('weather') || q.includes('temperature')) {
      const w = this.store.state.weather;
      return `${persona}: ${w.condition}, ${w.tempC}°C, wind ${w.windKmh} km/h ${w.windDir}, humidity ${w.humidity}%.`;
    }
    if (q.includes('notif') || q.includes('alert')) {
      const notifs = this.store.state.notifications;
      if (!notifs.length) return `${persona}: No active phone notifications.`;
      return `${persona}: ${notifs.length} alert(s). Latest from ${notifs[0].app} (${notifs[0].title}): "${notifs[0].body}"`;
    }
    if (q.includes('time') || q.includes('date')) {
      return `${persona}: Local time is ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`;
    }
    if (q.includes('where') || q.includes('gps') || q.includes('location')) {
      const n = this.store.state.nav;
      return `${persona}: GPS ${n.gpsActive ? 'LOCKED' : 'STANDBY'} at ${n.lat.toFixed(4)}, ${n.lon.toFixed(4)} · Heading ${Math.round(n.heading)}°.`;
    }
    return `${persona}: Local agent active. Enter your Gemini, OpenAI, OpenRouter, or Ollama API key in Phone Home → AI Setup (or Studio AI Inspector) to ask open-ended & camera vision questions!`;
  }

  _buildSystemPrompt() {
    const s = this.store.state;
    const persona = s.preset.aiPersona || HUD_STYLES[s.preset.theme]?.aiPersona || 'AETHER';
    const topNotifs = s.notifications.slice(0, 3).map((n) => `${n.app}/${n.title}: ${n.body}`).join(' | ');
    const detections = s.vision.detections.map((d) => `${d.label}(${Math.round(d.confidence * 100)}%)`).join(', ');
    return [
      `You are ${persona}, a concise AR Cardboard HUD assistant. Keep answers brief (1-3 sentences) for clear reading inside a VR visor.`,
      `Live HUD context: Battery ${s.battery.level}%${s.battery.charging ? ' charging' : ''};`,
      `GPS ${s.nav.gpsActive ? `${s.nav.lat.toFixed(4)},${s.nav.lon.toFixed(4)}` : 'uncalibrated'}, Heading ${Math.round(s.nav.heading)}°;`,
      `Weather ${s.weather.tempC}°C ${s.weather.condition};`,
      `Detected objects: ${detections || 'none'};`,
      `Recent notifications: ${topNotifs || 'none'}.`
    ].join(' ');
  }

  async _callExternalLlm(query, cfg, snapshotDataUrl = null) {
    const sysPrompt = this._buildSystemPrompt();

    // 1. GOOGLE GEMINI REST API (supports live camera image via inline_data!)
    if (cfg.provider === 'gemini') {
      const model = cfg.model || 'gemini-2.5-flash';
      const base = cfg.apiEndpoint
        ? cfg.apiEndpoint.replace('{model}', encodeURIComponent(model))
        : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const sep = base.includes('?') ? '&' : '?';
      const url = `${base}${sep}key=${encodeURIComponent(cfg.apiKey)}`;

      const parts = [{ text: query }];
      if (snapshotDataUrl && snapshotDataUrl.includes(',')) {
        const b64 = snapshotDataUrl.split(',')[1];
        parts.push({ inline_data: { mime_type: 'image/jpeg', data: b64 } });
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sysPrompt }] },
          contents: [{ role: 'user', parts }],
          generationConfig: { maxOutputTokens: 160, temperature: 0.7 }
        })
      });
      if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        try {
          const errJson = await res.json();
          if (errJson?.error?.message) detail = errJson.error.message;
        } catch (_) {}
        throw new Error(detail);
      }
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
      return text || 'No response from Gemini.';
    }

    // 2. OPENAI / OPENROUTER / CUSTOM OPENAI-COMPATIBLE / OLLAMA
    const defaultEp = AI_PROVIDER_DEFAULTS[cfg.provider]?.endpoint || AI_PROVIDER_DEFAULTS.openai.endpoint;
    const endpoint = cfg.apiEndpoint || defaultEp;
    const model = cfg.model || AI_PROVIDER_DEFAULTS[cfg.provider]?.model || 'gpt-4o-mini';

    const headers = { 'Content-Type': 'application/json' };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
    if (cfg.provider === 'openrouter') {
      headers['HTTP-Referer'] = window.location.origin || 'https://applejuice7867.github.io/ironman-hud/';
      headers['X-Title'] = 'AETHER HUD';
    }

    const userContent = snapshotDataUrl
      ? [
          { type: 'text', text: query },
          { type: 'image_url', image_url: { url: snapshotDataUrl } }
        ]
      : query;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        max_tokens: 160,
        messages: [
          { role: 'system', content: sysPrompt },
          { role: 'user', content: userContent }
        ]
      })
    });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const errJson = await res.json();
        if (errJson?.error?.message) detail = errJson.error.message;
      } catch (_) {}
      throw new Error(detail);
    }
    const data = await res.json();
    return data.choices?.[0]?.message?.content?.trim() || 'No response received.';
  }
}
