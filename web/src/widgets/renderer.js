/**
 * AETHER HUD — Stereo-Synchronized Widget Renderer & Drag/Resize Controller
 *
 * Uses incremental DOM patching keyed by (eye + widget.id) so YouTube iframes,
 * text inputs, and scroll positions never reset during 60fps telemetry ticks.
 */

import { HUD_STYLES } from '../core/presets.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function extractYouTubeId(input) {
  const s = (input || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const match = s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
  return match ? match[1] : 'jfKfPfyJRdk';
}

export class HudWidgetRenderer {
  constructor(store, eyeLeftEl, eyeRightEl, aiEngine, visionEngine) {
    this.store = store;
    this.eyes = [
      { id: 'L', el: eyeLeftEl, sign: 1 },
      { id: 'R', el: eyeRightEl, sign: -1 }
    ];
    this.aiEngine = aiEngine;
    this.visionEngine = visionEngine;
    this.dragState = null;

    this._bindGlobalPointerHandlers();
  }

  render(changedKeys = ['*']) {
    const state = this.store.state;
    const preset = state.preset;
    const isStudio = state.mode === 'studio';
    const isCardboard = state.mode === 'vr' || state.studioPreview === 'cardboard';

    // Apply global optics & gyro parallax to eye containers
    const optics = preset.optics;
    const gyro = state.telemetry.gyro;
    const gx = gyro.active ? Math.max(-18, Math.min(18, gyro.gamma * 0.35 * optics.gyroParallax)) : 0;
    const gy = gyro.active ? Math.max(-14, Math.min(14, (gyro.beta - 45) * 0.25 * optics.gyroParallax)) : 0;

    for (const eye of this.eyes) {
      if (eye.id === 'R' && !isCardboard) {
        // Clear right eye when in single-eye studio mode so duplicate YouTube iframes aren't active
        if (eye.el.childElementCount > 0) eye.el.innerHTML = '';
        continue;
      }

      const ipdShift = isCardboard ? eye.sign * (optics.ipdOffset * 0.5) : 0;
      const scale = isCardboard ? optics.hudScale : 1;
      eye.el.style.transform = `translate3d(${(ipdShift + gx).toFixed(1)}px, ${gy.toFixed(1)}px, 0) scale(${scale})`;

      this._syncEyeWidgets(eye, preset, state, isStudio, isCardboard, changedKeys);
    }
  }

  _syncEyeWidgets(eye, preset, state, isStudio, isCardboard, changedKeys) {
    const activeIds = new Set(preset.widgets.filter((w) => w.visible).map((w) => w.id));

    // Remove stale DOM nodes
    for (const child of Array.from(eye.el.children)) {
      const wid = child.dataset.widgetId;
      if (!activeIds.has(wid)) child.remove();
    }

    const focusedWidget = preset.widgets.filter((w) => w.visible)[state.focusedWidgetIndex];

    for (const w of preset.widgets) {
      if (!w.visible) continue;

      let node = eye.el.querySelector(`[data-widget-id="${CSS.escape(w.id)}"]`);
      const resolvedStyle = w.style === 'inherit' || !HUD_STYLES[w.style] ? preset.theme : w.style;

      if (!node || node.dataset.widgetType !== w.type) {
        if (node) node.remove();
        node = this._createWidgetShell(w, eye, resolvedStyle);
        eye.el.appendChild(node);
      }

      // Position, size, stereo parallax, and theme classes
      const zShift = isCardboard ? eye.sign * w.z * (preset.optics.stereoDepth ?? 1) * 0.55 : 0;
      node.style.left = `${w.x}%`;
      node.style.top = `${w.y}%`;
      node.style.width = `${w.w}%`;
      node.style.height = `${w.h}%`;
      node.style.opacity = String(Number((w.opacity * (preset.globalOpacity ?? 1)).toFixed(2)));
      node.style.transform = `translate3d(${zShift.toFixed(1)}px, 0, 0) scale(${w.scale ?? 1})`;
      node.style.transformOrigin = 'top left';

      const accent = w.accentColor || preset.accent || HUD_STYLES[resolvedStyle].accent;
      node.style.setProperty('--accent', accent);
      node.style.setProperty('--secondary', preset.secondary || HUD_STYLES[resolvedStyle].secondary);

      node.className = [
        'hud-widget',
        `style-${resolvedStyle}`,
        `widget-type-${w.type}`,
        isStudio && eye.id === 'L' ? 'studio-editable' : '',
        isStudio && state.selectedWidgetId === w.id ? 'studio-selected' : '',
        !isStudio && focusedWidget?.id === w.id ? 'gesture-focused' : '',
        w.locked ? 'is-locked' : ''
      ].filter(Boolean).join(' ');

      const titleEl = node.querySelector('.hud-widget-title-text');
      if (titleEl && titleEl.textContent !== w.title) {
        titleEl.textContent = w.title;
      }

      // Update live body contents incrementally
      this._updateWidgetBody(node, w, eye, state, resolvedStyle, changedKeys);
    }
  }

  _createWidgetShell(w, eye, resolvedStyle) {
    const el = document.createElement('section');
    el.dataset.widgetId = w.id;
    el.dataset.widgetType = w.type;
    el.dataset.eye = eye.id;

    const showHeader = w.type !== 'reticle';
    el.innerHTML = `
      ${showHeader ? `
        <div class="hud-widget-header">
          <span class="hud-widget-title-text">${escapeHtml(w.title)}</span>
          <span class="header-badge" data-role="badge"></span>
        </div>
      ` : ''}
      <div class="hud-widget-body" data-role="body"></div>
      <div class="widget-quickbar" data-role="quickbar">
        <button type="button" data-action="dup" title="Duplicate">⧉</button>
        <button type="button" data-action="lock" title="Lock/Unlock">🔒</button>
        <button type="button" data-action="del" title="Remove">✕</button>
      </div>
      <div class="widget-resize-handle" data-role="resize"></div>
    `;

    // Drag & select pointer handling (Studio mode)
    el.addEventListener('pointerdown', (e) => {
      if (this.store.state.mode !== 'studio') return;
      const target = e.target;
      // Don't hijack typing/button clicks inside widget body
      if (target.closest('button, input, textarea, select, iframe, .hud-chip-btn, .msg-tab, .vision-target-row')) {
        this.store.selectWidget(w.id);
        return;
      }

      const currentWidget = this.store.state.preset.widgets.find((x) => x.id === w.id);
      if (!currentWidget) return;
      this.store.selectWidget(w.id);

      if (currentWidget.locked) return;

      const isResize = Boolean(target.closest('[data-role="resize"]'));
      const parentRect = eye.el.getBoundingClientRect();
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

    // Quickbar actions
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
      const snap = (v) => (this.store.state.snapToGrid ? Math.round(v / 1) * 1 : Math.round(v * 10) / 10);

      if (ds.mode === 'move') {
        const nx = Math.max(0, Math.min(92, snap(ds.origX + dxPct)));
        const ny = Math.max(0, Math.min(92, snap(ds.origY + dyPct)));
        this.store.updateWidget(ds.widgetId, { x: nx, y: ny }, false);
      } else {
        const nw = Math.max(12, Math.min(90, snap(ds.origW + dxPct)));
        const nh = Math.max(9, Math.min(90, snap(ds.origH + dyPct)));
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

    switch (w.type) {
      case 'battery': {
        if (!all && !changedKeys.includes('battery')) return;
        const b = state.battery;
        if (badge) badge.textContent = b.charging ? '⚡ CHG' : b.realApiAvailable ? 'LIVE' : 'SIM';
        const isLow = b.level <= (w.config?.lowThreshold ?? 20);
        body.innerHTML = `
          <div class="battery-readout">
            <span class="battery-pct">${b.level}%</span>
            <span style="font-size:10px;opacity:0.78;font-family:var(--font-mono)">
              ${b.charging ? 'CHARGING' : `~${b.dischargingTimeMin}m`}
            </span>
          </div>
          <div class="battery-bar-track">
            <div class="battery-bar-fill ${isLow ? 'low' : ''}" style="width:${b.level}%"></div>
          </div>
        `;
        body.dataset.initialized = '1';
        break;
      }

      case 'reticle': {
        if (!all && !changedKeys.includes('telemetry')) return;
        const g = state.telemetry.gyro;
        const heading = Math.round(((g.alpha || 42) % 360 + 360) % 360);
        const pitch = Math.round(g.beta ? (g.beta - 45) * 0.4 : 0);
        const mode = w.config?.reticleMode === 'auto' ? resolvedStyle : (w.config?.reticleMode || resolvedStyle);
        const accent = w.accentColor || state.preset.accent || '#38e8ff';
        const sec = state.preset.secondary || '#ffb347';

        body.style.padding = '0';
        body.style.alignItems = 'center';
        body.style.justifyContent = 'center';
        body.innerHTML = `
          <svg viewBox="0 0 200 200" style="width:100%;height:100%;max-width:210px;max-height:210px;overflow:visible">
            ${w.config?.showCompass ? `
              <text x="100" y="16" text-anchor="middle" fill="${accent}" font-size="10" font-family="monospace" letter-spacing="2">HDG ${String(heading).padStart(3, '0')}°</text>
              <line x1="55" y1="22" x2="145" y2="22" stroke="${accent}" stroke-opacity="0.45" stroke-width="1"/>
              <polygon points="100,24 96,29 104,29" fill="${sec}"/>
            ` : ''}
            ${mode === 'halo' ? `
              <circle cx="100" cy="100" r="34" fill="none" stroke="${accent}" stroke-width="1.5" stroke-dasharray="14 8" opacity="0.8"/>
              <circle cx="100" cy="100" r="3.5" fill="${accent}"/>
              <line x1="52" y1="100" x2="72" y2="100" stroke="${accent}" stroke-width="1.6"/>
              <line x1="128" y1="100" x2="148" y2="100" stroke="${accent}" stroke-width="1.6"/>
              <line x1="100" y1="54" x2="100" y2="70" stroke="${accent}" stroke-width="1.6"/>
              <line x1="100" y1="130" x2="100" y2="146" stroke="${accent}" stroke-width="1.6"/>
            ` : `
              <circle cx="100" cy="100" r="48" fill="none" stroke="${accent}" stroke-width="1" stroke-dasharray="28 10 6 10" opacity="0.65"/>
              <circle cx="100" cy="100" r="28" fill="none" stroke="${sec}" stroke-width="1.2" stroke-dasharray="4 6" opacity="0.78"/>
              <circle cx="100" cy="100" r="3" fill="${accent}"/>
              <path d="M 38 82 L 32 100 L 38 118" fill="none" stroke="${accent}" stroke-width="1.5" opacity="0.7"/>
              <path d="M 162 82 L 168 100 L 162 118" fill="none" stroke="${accent}" stroke-width="1.5" opacity="0.7"/>
            `}
            ${w.config?.showHorizon ? `
              <g transform="translate(0, ${Math.max(-18, Math.min(18, pitch))})">
                <line x1="62" y1="100" x2="82" y2="100" stroke="${sec}" stroke-width="1" opacity="0.75"/>
                <line x1="118" y1="100" x2="138" y2="100" stroke="${sec}" stroke-width="1" opacity="0.75"/>
              </g>
            ` : ''}
          </svg>
        `;
        body.dataset.initialized = '1';
        break;
      }

      case 'telemetry': {
        if (!all && !changedKeys.includes('telemetry') && !changedKeys.includes('camera')) return;
        const t = state.telemetry;
        const under50 = t.passthroughLatencyMs <= 50;
        if (badge) badge.textContent = under50 ? '<50ms' : `${t.passthroughLatencyMs}ms`;
        body.innerHTML = `
          <div class="telemetry-grid">
            <div class="tel-cell"><span>Latency</span><strong style="color:${under50 ? '#34d399' : '#f59e0b'}">${t.passthroughLatencyMs}ms</strong></div>
            <div class="tel-cell"><span>Frame Rate</span><strong>${t.fps} FPS</strong></div>
            <div class="tel-cell"><span>GPU Draw</span><strong>${t.renderMs}ms</strong></div>
            <div class="tel-cell"><span>Camera</span><strong>${state.camera.active ? state.preset.optics.resolution : 'SIM'}</strong></div>
          </div>
        `;
        body.dataset.initialized = '1';
        break;
      }

      case 'notifications': {
        if (!all && !changedKeys.includes('notifications')) return;
        const items = state.notifications.slice(0, w.config?.maxItems || 3);
        if (badge) badge.textContent = String(state.notifications.length);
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
          : `<div style="opacity:0.6;font-size:10.5px;margin:auto;text-align:center">All clear · No alerts</div>`;

        body.querySelectorAll('[data-dismiss]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.store.dismissNotification(btn.dataset.dismiss);
          });
        });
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
            ${(activeThread?.items || []).slice(-5).map((m) => `
              <div class="msg-bubble ${m.from}">${escapeHtml(m.text)}</div>
            `).join('')}
          </div>
          <div class="msg-quick-row">
            <button type="button" class="hud-chip-btn" data-quick="On my way">On my way</button>
            <button type="button" class="hud-chip-btn" data-quick="Sending preset code now">Send preset</button>
            <button type="button" class="hud-chip-btn" data-voice-msg="1">🎤 Voice</button>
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
            this.store.showToast(`Dictated reply: "${transcript}"`);
          });
        });

        body.querySelector('[data-msg-form]')?.addEventListener('submit', (e) => {
          e.preventDefault();
          const input = e.target.querySelector('input');
          if (input?.value.trim()) {
            this.store.sendMessage(activeId, input.value, 'me');
          }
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
              <button type="button" class="call-btn accept" data-call="dial">Redial</button>
              <button type="button" class="call-btn muted" data-call="sim">Test Ring</button>
            `}
          </div>
        `;

        body.querySelectorAll('[data-call]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const act = btn.dataset.call;
            if (act === 'accept' || act === 'dial') this.store.updateCall({ status: 'active', durationSec: 0 });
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
          <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;font-size:9.5px;opacity:0.82">
            <span>${escapeHtml(v.engineLoaded)}</span>
            <button type="button" class="hud-chip-btn" data-vision-nn="1">${v.neuralReady ? 'Neural On' : v.neuralLoading ? 'Loading...' : 'Load Neural'}</button>
          </div>
          <div class="vision-list">
            ${v.detections.length
              ? v.detections.map((d) => `
                  <div class="vision-target-row ${v.lockedTarget?.id === d.id ? 'locked' : ''}" data-lock="${escapeHtml(d.id)}">
                    <span>[${escapeHtml(d.label)}]</span>
                    <span>${Math.round(d.confidence * 100)}% · ${d.distM}m</span>
                  </div>
                `).join('')
              : `<div style="opacity:0.65;font-size:10px;padding:6px 0">Scanning camera frame...</div>`
            }
          </div>
          <div style="display:flex;gap:4px">
            <button type="button" class="hud-chip-btn" style="flex:1" data-vision-ask="1">Ask AI About Scene</button>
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
          this.store.emit(['vision']);
        });
        body.querySelector('[data-vision-ask]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.aiEngine.ask('What do you see right now?');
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
        const persona = HUD_STYLES[aiStyle]?.aiPersona || 'AETHER AI';
        if (badge) badge.textContent = ai.listening ? 'LISTENING' : ai.thinking ? 'THINKING' : (w.config?.provider || 'LOCAL').toUpperCase();

        body.innerHTML = `
          <div class="ai-core-row">
            <div class="ai-orb ai-style-${aiStyle} ${ai.thinking || ai.listening ? 'thinking' : ''}"></div>
            <div style="min-width:0;flex:1">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.06em">${escapeHtml(persona)}</div>
              <div style="font-size:9.5px;opacity:0.74">${ai.listening ? 'Speak command now...' : 'Style: ' + escapeHtml(HUD_STYLES[aiStyle]?.shortName || aiStyle)}</div>
            </div>
            <button type="button" class="hud-chip-btn" data-ai-voice="1" title="Voice Command">🎤</button>
          </div>
          <div class="ai-chat-log">
            ${ai.messages.slice(-4).map((m) => `
              <div class="ai-msg ${m.role}">${escapeHtml(m.text)}</div>
            `).join('')}
          </div>
          <form class="hud-inline-form" data-ai-form="1">
            <input class="hud-inline-input" type="text" placeholder="Ask ${escapeHtml(persona)}..." />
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

        // Only rebuild iframe if videoId or mute actually changed!
        if (body.dataset.ytKey === key) return;
        body.dataset.ytKey = key;
        const embedUrl = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=0&mute=${muted ? 1 : 0}&rel=0&modestbranding=1&playsinline=1`;

        body.innerHTML = `
          <div class="yt-frame-wrap" style="background:linear-gradient(135deg, rgba(15,23,42,0.92), rgba(14,116,144,0.35))">
            <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:6px;text-align:center;pointer-events:none;z-index:0">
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
            <button type="button" class="hud-chip-btn" data-yt-mute="1">${w.config?.muted !== false ? '🔇' : '🔊'}</button>
          </div>
        `;

        body.querySelector('[data-yt-load]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          const val = body.querySelector('[data-yt-input]')?.value || '';
          const newId = extractYouTubeId(val);
          this.store.updateWidget(w.id, { config: { videoId: newId } }, true);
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
        if (badge) badge.textContent = g.handPresent ? 'HAND' : 'IDLE';
        const bx = Math.round(g.handX * 100);
        const by = Math.round(g.handY * 100);
        body.innerHTML = `
          <div class="radar-circle">
            <div class="radar-sweep"></div>
            <div class="radar-blip" style="left:${bx}%;top:${by}%;opacity:${g.handPresent ? 1 : 0.45}"></div>
          </div>
          <div style="text-align:center;font-family:var(--font-mono);font-size:10px;color:var(--w-accent)">
            ${escapeHtml(g.lastGesture)}
          </div>
        `;
        body.dataset.initialized = '1';
        break;
      }

      case 'note': {
        if (!all) return;
        if (badge) badge.textContent = 'PIN';
        body.innerHTML = `
          <div style="font-size:11px;font-weight:700;color:var(--w-accent)">${escapeHtml(w.config?.heading || 'HUD NOTE')}</div>
          <div style="font-size:10.5px;opacity:0.9;line-height:1.35">${escapeHtml(w.config?.body || 'Edit text in right inspector.')}</div>
        `;
        body.dataset.initialized = '1';
        break;
      }
    }
  }
}
