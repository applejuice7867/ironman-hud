/**
 * AETHER HUD — Built-in Multi-Style AI Assistant (Local HUD Agent + Optional Cloud/Ollama LLM)
 *
 * Works immediately out of the box with zero API keys to control presets,
 * styles, widgets, calls, texts, camera, battery, and vision inspection.
 * Optionally connects to OpenAI / Gemini / OpenRouter / Local Ollama if user adds an API key.
 */

import { HUD_STYLES } from './presets.js';

export class HudAiEngine {
  constructor(store, actions) {
    this.store = store;
    this.actions = actions; // { switchCamera, triggerScan, captureFrameDataUrl }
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
      utter.rate = 1.06;
      utter.pitch = this.store.state.preset.theme === 'ironman' ? 0.94 : 1.0;
      window.speechSynthesis.speak(utter);
    } catch (_) {}
  }

  async ask(promptText, widgetConfig = {}) {
    const query = (promptText || '').trim();
    if (!query) return;

    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    this.store.state.ai.messages.push({ role: 'user', text: query, time: ts });
    this.store.state.ai.thinking = true;
    this.store.emit(['ai']);

    // 1. Check built-in local HUD command intents first (instant <5ms execution!)
    const localReply = this._tryLocalHudCommand(query);
    if (localReply) {
      await new Promise((r) => setTimeout(r, 180));
      this._finishReply(localReply, widgetConfig);
      return;
    }

    // 2. If user configured a real LLM API key / Ollama endpoint, call it!
    const apiKey = this.store.state.ai.apiKey;
    const provider = widgetConfig.provider || 'local';
    if ((provider === 'openai' || provider === 'ollama') && (apiKey || provider === 'ollama')) {
      try {
        const reply = await this._callExternalLlm(query, widgetConfig, apiKey);
        this._finishReply(reply, widgetConfig);
        return;
      } catch (err) {
        this._finishReply(
          `External LLM unreachable (${err.message}). Falling back to local HUD telemetry: ${this._localGeneralAnswer(query)}`,
          widgetConfig
        );
        return;
      }
    }

    // 3. Built-in context-aware HUD assistant answer
    await new Promise((r) => setTimeout(r, 260));
    this._finishReply(this._localGeneralAnswer(query), widgetConfig);
  }

  _finishReply(text, widgetConfig) {
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    this.store.state.ai.thinking = false;
    this.store.state.ai.messages.push({ role: 'assistant', text, time: ts });
    if (this.store.state.ai.messages.length > 24) {
      this.store.state.ai.messages = this.store.state.ai.messages.slice(-24);
    }
    this.store.emit(['ai']);
    if (widgetConfig.autoSpeak) {
      this.speak(text);
    }
  }

  _tryLocalHudCommand(raw) {
    const q = raw.toLowerCase();
    const persona = this.store.state.preset.aiPersona || HUD_STYLES[this.store.state.preset.theme]?.aiPersona || 'AETHER';

    // Preset / theme switches
    if (q.includes('halo') || q.includes('spartan') || q.includes('mjolnir')) {
      this.store.loadBuiltinPreset('halo');
      return `WEAPON // UNSC: MJOLNIR Mk.VI visor engaged. Shield arc, motion tracker & tac-map active.`;
    }
    if (q.includes('iron man') || q.includes('jarvis') || q.includes('mark')) {
      this.store.loadBuiltinPreset('ironman');
      return `J.A.R.V.I.S.: Mark LXXXV holographic projection online. Arc telemetry and biometrics active.`;
    }
    if (q.includes('liquid glass') || (q.includes('vision') && q.includes('style'))) {
      this.store.loadBuiltinPreset('liquidglass');
      return `${persona}: Switched to Liquid Glass refractive spatial interface.`;
    }
    if (q.includes('modern') || q.includes('minimal')) {
      this.store.loadBuiltinPreset('modern');
      return `${persona}: Loaded Modern Aero Minimal HUD layout.`;
    }

    // IPD command (e.g. "set ipd 68")
    const ipdMatch = q.match(/ipd\s*(?:to\s*)?(\d{2}(?:\.\d)?)/);
    if (ipdMatch) {
      const mm = Math.max(54, Math.min(76, Number(ipdMatch[1])));
      this.store.updateOptics({ ipdMm: mm });
      return `${persona}: Calibrated Cardboard pupil distance (IPD) to ${mm}mm across camera & 3D HUD.`;
    }

    // Add widgets
    if (q.startsWith('add ')) {
      if (q.includes('map') || q.includes('nav')) {
        this.store.addWidget('map');
        return `${persona}: Added Tactical Mini-Map to your visor.`;
      }
      if (q.includes('compass') || q.includes('heading')) {
        this.store.addWidget('compass');
        return `${persona}: Added Horizon Compass Ribbon.`;
      }
      if (q.includes('vital') || q.includes('heart') || q.includes('bio') || q.includes('ecg')) {
        this.store.addWidget('vitals');
        return `${persona}: Added Biometrics & ECG monitor.`;
      }
      if (q.includes('weather') || q.includes('temp') || q.includes('wind')) {
        this.store.addWidget('weather');
        return `${persona}: Added Atmosphere & Weather telemetry.`;
      }
      if (q.includes('clock') || q.includes('timer') || q.includes('chrono') || q.includes('stopwatch')) {
        this.store.addWidget('clock');
        return `${persona}: Added Spatial Chrono & Mission Timer.`;
      }
      if (q.includes('music') || q.includes('media') || q.includes('audio')) {
        this.store.addWidget('media');
        return `${persona}: Added Spatial Audio Deck.`;
      }
      if (q.includes('youtube') || q.includes('video')) {
        this.store.addWidget('youtube');
        return `${persona}: Added floating YouTube Player to your HUD.`;
      }
      if (q.includes('battery') || q.includes('shield')) {
        this.store.addWidget('battery');
        return `${persona}: Added Battery & Shield module.`;
      }
      if (q.includes('text') || q.includes('message') || q.includes('sms')) {
        this.store.addWidget('texting');
        return `${persona}: Added Texting / SMS widget.`;
      }
      if (q.includes('call') || q.includes('phone')) {
        this.store.addWidget('calls');
        return `${persona}: Added Phone Calls module.`;
      }
      if (q.includes('notif')) {
        this.store.addWidget('notifications');
        return `${persona}: Added Notifications feed.`;
      }
      if (q.includes('vision') || q.includes('scan') || q.includes('recognition')) {
        this.store.addWidget('vision');
        return `${persona}: Added Image Recognition scanner.`;
      }
    }

    // Weather / Navigation / Vitals readouts
    if (q.includes('weather') || q.includes('temperature')) {
      const w = this.store.state.weather;
      return `${persona}: ${w.condition}, ${w.tempC}°C, wind ${w.windKmh} km/h ${w.windDir}, humidity ${w.humidity}%.`;
    }
    if (q.includes('heart') || q.includes('vitals') || q.includes('bpm')) {
      const v = this.store.state.vitals;
      return `${persona}: Heart rate ${v.bpm} BPM, SpO₂ ${v.spo2}%, suit integrity ${v.suitIntegrity}%.`;
    }
    if (q.includes('waypoint') || q.includes('heading') || q.includes('where')) {
      const nav = this.store.state.nav;
      const wp = nav.waypoints[nav.activeWaypointIdx];
      return `${persona}: Heading ${Math.round(nav.heading)}°, altitude ${nav.altitudeM}m. Active waypoint: ${wp?.name || 'NONE'} (${wp?.distM || 0}m).`;
    }

    // Battery status
    if (q.includes('battery') || q.includes('power') || q.includes('charge')) {
      const b = this.store.state.battery;
      return `${persona}: Power cell is at ${b.level}% (${b.charging ? 'Charging' : `~${b.dischargingTimeMin} min remaining`}).`;
    }

    // Vision / what do you see
    if (q.includes('see') || q.includes('look') || q.includes('scan') || q.includes('target') || q.includes('object')) {
      const v = this.store.state.vision;
      const top = v.detections.map((d) => `${d.label} (${Math.round(d.confidence * 100)}%, ~${d.distM}m)`).join('; ');
      return top
        ? `${persona}: Visual scan active (${v.engineLoaded}). Locked targets: ${top}.`
        : `${persona}: ${v.sceneSummary}.`;
    }

    // Latency / camera
    if (q.includes('latency') || q.includes('fps') || q.includes('speed')) {
      const t = this.store.state.telemetry;
      return `${persona}: Passthrough running at ${t.fps} FPS, estimated ${t.passthroughLatencyMs}ms (${t.pipeline}).`;
    }

    if (q.includes('switch camera') || q.includes('next camera')) {
      this.actions?.switchNextCamera?.();
      return `${persona}: Cycling to next available camera lens.`;
    }

    // Calls
    if (q.includes('answer') && q.includes('call')) {
      this.store.updateCall({ status: 'active', durationSec: 0 });
      return `${persona}: Call with ${this.store.state.call.caller} connected on hands-free link.`;
    }
    if ((q.includes('end') || q.includes('hang') || q.includes('decline')) && q.includes('call')) {
      this.store.updateCall({ status: 'ended' });
      return `${persona}: Voice channel closed.`;
    }

    // Texting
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

    // Notifications
    if (q.includes('notif') || q.includes('alert')) {
      const notifs = this.store.state.notifications;
      if (!notifs.length) return `${persona}: No unread notifications.`;
      return `${persona}: ${notifs.length} alert(s). Latest from ${notifs[0].title}: "${notifs[0].body}"`;
    }

    // Share code
    if (q.includes('share') || q.includes('export') || q.includes('preset code')) {
      const code = this.store.exportPresetText();
      navigator.clipboard?.writeText(code).catch(() => {});
      return `${persona}: Copied your AETHER1 share code (${code.length} chars) to clipboard!`;
    }

    return null;
  }

  _localGeneralAnswer(query) {
    const persona = this.store.state.preset.aiPersona || HUD_STYLES[this.store.state.preset.theme]?.aiPersona || 'AETHER';
    const q = query.toLowerCase();
    if (q.includes('time') || q.includes('date')) {
      return `${persona}: Local time is ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`;
    }
    if (q.includes('help') || q.includes('what can you do')) {
      return `${persona}: Try "Switch to Halo", "Add map", "Add weather", "Add vitals", "Set IPD 68", "What do you see?", "Read battery", or connect an OpenAI/Ollama key in settings.`;
    }
    return `${persona}: Processed "${query}". Local HUD agent active — add an OpenAI or Ollama endpoint in AI settings for cloud LLM responses.`;
  }

  async _callExternalLlm(query, cfg, apiKey) {
    const endpoint = cfg.apiEndpoint?.trim() || (cfg.provider === 'ollama'
      ? 'http://localhost:11434/v1/chat/completions'
      : 'https://api.openai.com/v1/chat/completions');
    const model = cfg.model || (cfg.provider === 'ollama' ? 'llama3.2' : 'gpt-4o-mini');

    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const sysPrompt = `You are ${HUD_STYLES[this.store.state.preset.theme]?.aiPersona || 'AETHER'}, a concise AR headset HUD AI assistant. Keep answers under 2 sentences for easy reading inside Google Cardboard. Current HUD context: battery ${this.store.state.battery.level}%, vision sees: ${this.store.state.vision.sceneSummary}.`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        max_tokens: 120,
        messages: [
          { role: 'system', content: sysPrompt },
          { role: 'user', content: query }
        ]
      })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return data.choices?.[0]?.message?.content?.trim() || 'No response received.';
  }
}
