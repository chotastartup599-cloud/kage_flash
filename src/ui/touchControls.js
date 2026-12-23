// src/ui/touchControls.js
// KAGE FLASH — Left Floating 8-Sector Joystick + Toggle ELM Wheel + Secondary CAST Trigger
// Single Tap ELM opens/locks the Spinning 5-Element Chakra Wheel;
// Double-Tap ELM or tapping the compact secondary ⚡CAST orb unleashes active Element / Fusion jutsu!

import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { inputManager } from '../input/inputManager.js';
import { elementManager } from '../powers/elementManager.js';

export function toggleMobileFullscreen() {
  try {
    if (!document.fullscreenElement) {
      const req = document.documentElement.requestFullscreen?.();
      Promise.resolve(req)
        .then(() => window.screen?.orientation?.lock?.('landscape').catch(() => {}))
        .catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  } catch (_) {}
}

export class TouchControls {
  constructor() {
    this.root = null;
    this.joyBase = null;
    this.joyKnob = null;
    this.joyId = null;
    this.joyOrigin = { x: 0, y: 0 };
    this._joyRadius = 48;
    this.buttons = new Map();
    this.castOrb = null;
    this.formBtn = null;
    this.utilBar = null;
    this.visible = false;
    this._initialized = false;
    this._stylesInjected = false;
    this._unsubs = [];
  }

  init(parentEl = document.body) {
    if (this._initialized) return;
    this._initialized = true;

    this._injectStyles();

    this.root = document.createElement('div');
    this.root.id = 'kf-touch-root';
    this.root.className = 'kf-touch-root kf-hidden';

    this.zoneMove = document.createElement('div');
    this.zoneMove.className = 'kf-zone-move';
    this.joyBase = document.createElement('div');
    this.joyBase.className = 'kf-joy-base kf-hidden';
    this.joyBase.innerHTML = `
      <span class="kf-joy-sector" style="transform:translate(-50%,-50%) rotate(0deg)"></span>
      <span class="kf-joy-sector" style="transform:translate(-50%,-50%) rotate(45deg)"></span>
      <span class="kf-joy-sector" style="transform:translate(-50%,-50%) rotate(90deg)"></span>
      <span class="kf-joy-sector" style="transform:translate(-50%,-50%) rotate(135deg)"></span>
    `;
    this.joyKnob = document.createElement('div');
    this.joyKnob.className = 'kf-joy-knob';
    this.joyBase.appendChild(this.joyKnob);
    this.zoneMove.appendChild(this.joyBase);

    this.zoneActions = document.createElement('div');
    this.zoneActions.className = 'kf-zone-actions';

    const defs = [
      { action: CONST.ACTIONS.PUNCH,    label: 'ATK',   sub: 'Punch', pc: 'J',   cls: 'kf-btn-punch' },
      { action: CONST.ACTIONS.KICK,     label: 'KICK',  sub: 'Block', pc: 'K',   cls: 'kf-btn-kick'  },
      { action: CONST.ACTIONS.TELEPORT, label: 'TP',    sub: 'Flash', pc: 'L/E', cls: 'kf-btn-tp'    },
      { action: CONST.ACTIONS.ELEMENT,  label: 'ELM',   sub: 'Wheel', pc: 'U/Q', cls: 'kf-btn-elem'  },
      { action: CONST.ACTIONS.CLONE,    label: 'SHD',   sub: 'Clone', pc: 'I/C', cls: 'kf-btn-clone' },
      { action: CONST.ACTIONS.GREAT,    label: 'GREAT', sub: 'Combo', pc: 'O/R', cls: 'kf-btn-great' }
    ];

    for (const def of defs) {
      const btn = document.createElement('div');
      btn.className = `kf-touch-btn ${def.cls}`;
      btn.innerHTML = `<span class="kf-pc-key">[${def.pc}]</span><b>${def.label}</b><small>${def.sub}</small>`;

      if (def.action === CONST.ACTIONS.ELEMENT) {
        // Single Tap ELM toggles & locks Spinning Wheel; Double-Tap casts!
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          btn.classList.add('kf-down');
          elementManager.handleElmTap();
        });
        const onUp = () => btn.classList.remove('kf-down');
        btn.addEventListener('pointerup', onUp);
        btn.addEventListener('pointercancel', onUp);
      } else {
        const onDown = (e) => {
          e.preventDefault();
          try { btn.setPointerCapture(e.pointerId); } catch (_) {}
          btn.classList.add('kf-down');
          inputManager.setVirtual(def.action, true);
          bus.emit(CONST.EVENTS.UI_CLICK, def.action);
        };
        const onUp = () => {
          btn.classList.remove('kf-down');
          inputManager.setVirtual(def.action, false);
        };
        btn.addEventListener('pointerdown', onDown);
        btn.addEventListener('pointerup', onUp);
        btn.addEventListener('pointercancel', onUp);
        btn.addEventListener('lostpointercapture', onUp);
      }

      btn.addEventListener('contextmenu', (e) => e.preventDefault());
      this.zoneActions.appendChild(btn);
      this.buttons.set(def.action, btn);
    }

    // Secondary compact CAST orb above ELM when wheel is closed
    this.castOrb = document.createElement('button');
    this.castOrb.type = 'button';
    this.castOrb.className = 'kf-elem-cast-orb';
    this.castOrb.innerHTML = `⚡<span>CAST</span>`;
    this.castOrb.title = 'Cast Active Element / Fusion (Double-Tap ELM)';
    this.castOrb.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      elementManager.castSignature();
    });
    this.zoneActions.appendChild(this.castOrb);

    this.formBtn = document.createElement('button');
    this.formBtn.className = 'kf-form-btn kf-hidden';
    this.formBtn.innerHTML = `<span>EVOLVE</span><span class="kf-pc-key inline">[G]</span>`;
    this.formBtn.addEventListener('click', (e) => {
      e.preventDefault();
      bus.emit('ui:form_evolve_click');
    });

    this.utilBar = document.createElement('div');
    this.utilBar.className = 'kf-hud-util';
    this.utilBar.innerHTML = `
      <button type="button" class="kf-util-btn" data-hud-controls>? CONTROLS</button>
      <button type="button" class="kf-util-btn" data-hud-fs>⛶ FULLSCREEN</button>
    `;
    this.utilBar.querySelector('[data-hud-controls]')?.addEventListener('click', (e) => {
      e.preventDefault();
      bus.emit('ui:open_controls');
    });
    this.utilBar.querySelector('[data-hud-fs]')?.addEventListener('click', (e) => {
      e.preventDefault();
      toggleMobileFullscreen();
    });

    this.root.appendChild(this.zoneMove);
    this.root.appendChild(this.zoneActions);
    this.root.appendChild(this.formBtn);
    this.root.appendChild(this.utilBar);
    parentEl.appendChild(this.root);

    this._bindJoystick();
    this._bindVisibilityEvents();
  }

  _injectStyles() {
    if (this._stylesInjected) return;
    this._stylesInjected = true;
    const style = document.createElement('style');
    style.id = 'kf-touch-styles';
    style.textContent = `
      .kf-hidden { display: none !important; }
      .kf-touch-root {
        position: fixed; inset: 0; z-index: 40; pointer-events: none;
        touch-action: none; font-family: 'Rajdhani', sans-serif;
      }
      .kf-zone-move {
        position: absolute; left: 0; top: 0; bottom: 0;
        width: 44vw;
        pointer-events: auto; touch-action: none;
      }
      .kf-zone-actions {
        position: absolute; right: 0; bottom: 0;
        width: clamp(210px, 46vw, 340px);
        height: clamp(160px, 46vh, 250px);
        pointer-events: none;
      }
      .kf-joy-base {
        position: fixed;
        width: clamp(104px, 16vw, 134px);
        height: clamp(104px, 16vw, 134px);
        border-radius: 50%;
        transform: translate(-50%, -50%);
        pointer-events: none;
        border: 2px solid rgba(255, 209, 102, 0.78);
        background:
          radial-gradient(circle, rgba(255,209,102,0.14), rgba(6,10,18,0.82)),
          repeating-conic-gradient(from -22.5deg, transparent 0deg 43deg, rgba(255,209,102,0.22) 44deg 45deg);
        box-shadow: 0 0 22px rgba(255, 209, 102, 0.35), inset 0 0 16px rgba(255, 209, 102, 0.20);
        overflow: hidden;
      }
      .kf-joy-sector {
        position: absolute; left: 50%; top: 50%;
        width: 100%; height: 1px;
        background: rgba(255, 209, 102, 0.34);
        pointer-events: none;
      }
      .kf-joy-knob {
        position: absolute; left: 50%; top: 50%; z-index: 2;
        width: 38%; height: 38%;
        border-radius: 50%; transform: translate(-50%, -50%);
        background: radial-gradient(circle, #fff3c4 0%, #ffd166 55%, #ff6b35 100%);
        box-shadow: 0 0 16px rgba(255, 166, 48, 0.9);
        pointer-events: none;
      }
      .kf-touch-btn {
        position: absolute; border-radius: 50%; pointer-events: auto;
        touch-action: none; display: flex; flex-direction: column;
        align-items: center; justify-content: center;
        width: clamp(46px, 8.2vw, 62px); height: clamp(46px, 8.2vw, 62px);
        border: 2px solid rgba(255,255,255,0.28);
        background: rgba(8, 14, 20, 0.76);
        color: #fff; user-select: none; overflow: visible;
        box-shadow: 0 0 14px rgba(0,0,0,0.6), inset 0 0 12px rgba(255,255,255,0.06);
        transition: transform 0.06s ease, filter 0.06s ease;
      }
      .kf-touch-btn b { font-size: clamp(9px, 2.2vh, 13px); letter-spacing: 0.7px; font-weight: 800; line-height: 1; }
      .kf-touch-btn small { font-size: clamp(7px, 1.5vh, 9px); opacity: 0.82; letter-spacing: 0.3px; margin-top: 2px; }
      .kf-touch-btn.kf-down { transform: scale(0.91); filter: brightness(1.45); }

      .kf-elem-cast-orb {
        position: absolute;
        right: calc(92px + env(safe-area-inset-right));
        bottom: calc(144px + env(safe-area-inset-bottom));
        pointer-events: auto; touch-action: none;
        display: inline-flex; align-items: center; gap: 3px;
        padding: 4px 10px; border-radius: 14px; cursor: pointer;
        background: rgba(8, 28, 42, 0.9); color: #90e0ef;
        border: 1.5px solid #00e5ff; font-family: inherit;
        font-size: 10px; font-weight: 900; letter-spacing: 0.8px;
        box-shadow: 0 0 12px rgba(0, 229, 255, 0.45);
      }
      .kf-elem-cast-orb:active { transform: scale(0.92); filter: brightness(1.4); }

      .kf-pc-key {
        display: none;
        position: absolute; top: -6px; right: -6px;
        padding: 1px 5px; border-radius: 5px;
        font-size: 9px; font-weight: 900; letter-spacing: 0.5px;
        background: #070b10; color: #ffd166;
        border: 1px solid rgba(255, 209, 102, 0.85);
        box-shadow: 0 0 8px rgba(255, 209, 102, 0.55);
        pointer-events: none;
      }
      .kf-pc-key.inline { position: static; margin-left: 6px; background: rgba(5,7,10,0.85); }
      @media (pointer: fine) {
        .kf-pc-key { display: inline-block; }
        .kf-zone-move { width: 32vw; }
      }

      .kf-btn-punch {
        right: calc(18px + env(safe-area-inset-right));
        bottom: calc(18px + env(safe-area-inset-bottom));
        border-color: #ff6b35; background: rgba(70, 24, 10, 0.86); color: #ffe0cc;
      }
      .kf-btn-kick {
        right: calc(84px + env(safe-area-inset-right));
        bottom: calc(14px + env(safe-area-inset-bottom));
        border-color: #00e5ff; background: rgba(8, 42, 52, 0.86); color: #ccf7ff;
      }
      .kf-btn-clone {
        right: calc(148px + env(safe-area-inset-right));
        bottom: calc(20px + env(safe-area-inset-bottom));
        border-color: #9b5de5; background: rgba(34, 14, 58, 0.86); color: #e5d4ff;
      }
      .kf-btn-tp {
        right: calc(18px + env(safe-area-inset-right));
        bottom: calc(84px + env(safe-area-inset-bottom));
        border-color: #ffd166; background: rgba(56, 42, 8, 0.86); color: #fff0b8;
      }
      .kf-btn-elem {
        right: calc(82px + env(safe-area-inset-right));
        bottom: calc(78px + env(safe-area-inset-bottom));
        border-color: #4cc9f0; background: rgba(12, 32, 48, 0.86); color: #d0f0ff;
      }
      .kf-btn-great {
        right: calc(146px + env(safe-area-inset-right));
        bottom: calc(84px + env(safe-area-inset-bottom));
        border-color: #ffe066;
        background: radial-gradient(circle, rgba(155, 93, 229, 0.78), rgba(40, 12, 66, 0.92));
        color: #fff; box-shadow: 0 0 18px rgba(199, 125, 255, 0.55);
      }
      .kf-btn-great b { color: #ffe066; }

      .kf-form-btn {
        position: absolute; top: 64px; left: 50%; transform: translateX(-50%);
        pointer-events: auto; display: inline-flex; align-items: center;
        padding: clamp(5px, 1.4vh, 8px) clamp(12px, 2.5vw, 18px);
        border-radius: 8px; cursor: pointer;
        font-family: 'Cinzel', serif; font-weight: 800;
        font-size: clamp(10px, 2.4vh, 13px); letter-spacing: 2px;
        color: #05070a; background: linear-gradient(90deg, #ffd166, #ff8c42);
        border: none; box-shadow: 0 0 18px rgba(255, 209, 102, 0.78);
        animation: kfPulse 1.25s infinite ease-in-out;
      }
      @keyframes kfPulse {
        0%, 100% { transform: translateX(-50%) scale(1); }
        50% { transform: translateX(-50%) scale(1.07); }
      }

      .kf-hud-util {
        position: fixed;
        top: 56px;
        right: max(14px, env(safe-area-inset-right));
        display: flex; gap: 6px; pointer-events: auto; z-index: 45;
      }
      .kf-util-btn {
        font-family: 'Rajdhani', sans-serif; font-size: 10px; font-weight: 800;
        letter-spacing: 1px; padding: 4px 10px; border-radius: 14px; cursor: pointer;
        background: rgba(7, 12, 18, 0.82); color: #ffd166;
        border: 1px solid rgba(255, 209, 102, 0.5);
      }
      .kf-util-btn:hover { background: rgba(255, 209, 102, 0.22); }
    `;
    document.head.appendChild(style);
  }

  _bindJoystick() {
    const z = this.zoneMove;
    z.addEventListener('pointerdown', (e) => {
      if (this.joyId !== null) return;
      e.preventDefault();
      this.joyId = e.pointerId;
      try { z.setPointerCapture(e.pointerId); } catch (_) {}
      this._joyRadius = Math.max(40, Math.min(54, window.innerWidth * 0.065));
      this.joyOrigin.x = e.clientX;
      this.joyOrigin.y = e.clientY;
      this.joyBase.style.left = `${e.clientX}px`;
      this.joyBase.style.top = `${e.clientY}px`;
      this.joyBase.classList.remove('kf-hidden');
      this._updateJoy(e);
    });
    z.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.joyId) this._updateJoy(e);
    });
    const end = (e) => {
      if (e.pointerId !== this.joyId) return;
      this._resetJoy();
    };
    z.addEventListener('pointerup', end);
    z.addEventListener('pointercancel', end);
    z.addEventListener('lostpointercapture', end);
  }

  _updateJoy(e) {
    const R = this._joyRadius || 48;
    let dx = e.clientX - this.joyOrigin.x;
    let dy = e.clientY - this.joyOrigin.y;
    const len = Math.hypot(dx, dy);
    if (len > R) {
      dx *= R / len;
      dy *= R / len;
    }
    this.joyKnob.style.transform = `translate(-50%, -50%) translate(${dx}px, ${dy}px)`;
    let nx = dx / R;
    let ny = -dy / R;
    if (Math.hypot(nx, ny) < 0.15) {
      nx = 0;
      ny = 0;
    }
    inputManager.setTouchMove(nx, ny);
  }

  _resetJoy() {
    this.joyId = null;
    this.joyBase?.classList.add('kf-hidden');
    if (this.joyKnob) this.joyKnob.style.transform = 'translate(-50%, -50%)';
    inputManager.setTouchMove(0, 0);
  }

  _bindVisibilityEvents() {
    const update = (state) => {
      const show = ['playing', 'clash', 'dojo'].includes(state);
      this.setVisible(show);
    };
    this._unsubs.push(bus.on(CONST.EVENTS.STATE_CHANGE, (d) => update(d.state)));
    this._unsubs.push(bus.on('element:wheel_state', ({ open } = {}) => {
      this.castOrb?.classList.toggle('kf-hidden', !!open);
    }));
  }

  setVisible(v) {
    this.visible = !!v;
    this.root?.classList.toggle('kf-hidden', !this.visible);
    if (!this.visible) {
      this._resetJoy();
      for (const btn of this.buttons.values()) btn.classList.remove('kf-down');
      for (const [action] of this.buttons) inputManager.setVirtual(action, false);
    }
  }

  setFormEvolveVisible(v) {
    this.formBtn?.classList.toggle('kf-hidden', !v);
  }

  dispose() {
    for (const u of this._unsubs) u();
    this.root?.remove();
  }
}

export const touchControls = new TouchControls();