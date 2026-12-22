// KAGE FLASH — Responsive Touch Controls + Desktop PC Key Pills + HUD Controls/Fullscreen
// Glowing PC key pills ([J], [K], [L/E], [U/Q], [I/C], [O/R], [G]) shown on @media (pointer: fine),
// responsive clamp()/vw/vh/safe-area buttons, and [ ? CONTROLS ] + [ ⛶ FULLSCREEN ] HUD buttons.

import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { inputManager } from '../input/inputManager.js';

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
    this.buttons = new Map();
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

    // Left Zone: Floating Virtual Joystick
    this.zoneMove = document.createElement('div');
    this.zoneMove.className = 'kf-zone-move';
    this.joyBase = document.createElement('div');
    this.joyBase.className = 'kf-joy-base kf-hidden';
    this.joyKnob = document.createElement('div');
    this.joyKnob.className = 'kf-joy-knob';
    this.joyBase.appendChild(this.joyKnob);
    this.zoneMove.appendChild(this.joyBase);

    // Right Zone: 6 Ergonomic Arc Buttons + Glowing PC Key Pills
    this.zoneActions = document.createElement('div');
    this.zoneActions.className = 'kf-zone-actions';

    const defs = [
      { action: CONST.ACTIONS.PUNCH,    label: 'ATK',   sub: 'Punch', pc: 'J',   cls: 'kf-btn-punch' },
      { action: CONST.ACTIONS.KICK,     label: 'KICK',  sub: 'Block', pc: 'K',   cls: 'kf-btn-kick'  },
      { action: CONST.ACTIONS.TELEPORT, label: 'TP',    sub: 'Flash', pc: 'L/E', cls: 'kf-btn-tp'    },
      { action: CONST.ACTIONS.ELEMENT,  label: 'ELM',   sub: 'Swap',  pc: 'U/Q', cls: 'kf-btn-elem'  },
      { action: CONST.ACTIONS.CLONE,    label: 'SHD',   sub: 'Clone', pc: 'I/C', cls: 'kf-btn-clone' },
      { action: CONST.ACTIONS.GREAT,    label: 'GREAT', sub: 'Combo', pc: 'O/R', cls: 'kf-btn-great' }
    ];

    for (const def of defs) {
      const btn = document.createElement('div');
      btn.className = `kf-touch-btn ${def.cls}`;
      btn.innerHTML = `<span class="kf-pc-key">[${def.pc}]</span><b>${def.label}</b><small>${def.sub}</small>`;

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
      btn.addEventListener('contextmenu', (e) => e.preventDefault());

      this.zoneActions.appendChild(btn);
      this.buttons.set(def.action, btn);
    }

    // Form Evolve Button (centered below Round Timer, with [G] PC Key badge)
    this.formBtn = document.createElement('button');
    this.formBtn.className = 'kf-form-btn kf-hidden';
    this.formBtn.innerHTML = `<span>EVOLVE</span><span class="kf-pc-key inline">[G]</span>`;
    this.formBtn.addEventListener('click', (e) => {
      e.preventDefault();
      bus.emit('ui:form_evolve_click');
    });

    // Top-HUD compact utility bar: [ ? CONTROLS ] + [ ⛶ FULLSCREEN ]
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
        width: clamp(180px, 44vw, 420px);
        pointer-events: auto; touch-action: none;
      }
      .kf-zone-actions {
        position: absolute; right: 0; bottom: 0;
        width: clamp(220px, 50vw, 420px);
        height: clamp(160px, 48vh, 260px);
        pointer-events: none;
      }
      .kf-joy-base {
        position: absolute;
        width: clamp(88px, 24vh, 124px);
        height: clamp(88px, 24vh, 124px);
        border-radius: 50%;
        transform: translate(-50%, -50%);
        border: 2px solid rgba(255, 209, 102, 0.55);
        background: radial-gradient(circle, rgba(255,209,102,0.12), rgba(0,0,0,0.35));
        box-shadow: 0 0 18px rgba(255, 209, 102, 0.25);
        pointer-events: none;
      }
      .kf-joy-knob {
        position: absolute; left: 50%; top: 50%;
        width: clamp(34px, 9.5vh, 48px);
        height: clamp(34px, 9.5vh, 48px);
        border-radius: 50%; transform: translate(-50%, -50%);
        background: rgba(255, 209, 102, 0.78);
        box-shadow: 0 0 14px rgba(255, 107, 53, 0.85);
      }
      .kf-touch-btn {
        position: absolute; border-radius: 50%; pointer-events: auto;
        touch-action: none; display: flex; flex-direction: column;
        align-items: center; justify-content: center;
        border: 2px solid rgba(255,255,255,0.28);
        background: rgba(8, 14, 20, 0.74);
        color: #fff; user-select: none; overflow: visible;
        box-shadow: 0 0 14px rgba(0,0,0,0.6), inset 0 0 12px rgba(255,255,255,0.06);
        transition: transform 0.06s ease, filter 0.06s ease;
      }
      .kf-touch-btn b { font-size: clamp(10px, 2.8vh, 14px); letter-spacing: 0.8px; font-weight: 800; line-height: 1; }
      .kf-touch-btn small { font-size: clamp(7px, 1.9vh, 10px); opacity: 0.82; letter-spacing: 0.4px; margin-top: 2px; }
      .kf-touch-btn.kf-down { transform: scale(0.91); filter: brightness(1.45); }

      /* Glowing PC Key Pills (shown only on desktop pointer: fine devices) */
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
      .kf-pc-key.inline {
        position: static; margin-left: 6px; background: rgba(5,7,10,0.85);
      }
      @media (pointer: fine) {
        .kf-pc-key { display: inline-block; }
        .kf-zone-move { width: 32%; }
      }

      .kf-btn-punch {
        width: clamp(56px, 16.5vh, 82px); height: clamp(56px, 16.5vh, 82px);
        right: calc(clamp(12px, 3vw, 28px) + env(safe-area-inset-right));
        bottom: calc(clamp(12px, 3.8vh, 30px) + env(safe-area-inset-bottom));
        border-color: #ff6b35; background: rgba(70, 24, 10, 0.84); color: #ffe0cc;
      }
      .kf-btn-kick {
        width: clamp(50px, 14.8vh, 74px); height: clamp(50px, 14.8vh, 74px);
        right: calc(clamp(80px, 13.5vw, 130px) + env(safe-area-inset-right));
        bottom: calc(clamp(8px, 2.8vh, 22px) + env(safe-area-inset-bottom));
        border-color: #00e5ff; background: rgba(8, 42, 52, 0.84); color: #ccf7ff;
      }
      .kf-btn-clone {
        width: clamp(44px, 12.5vh, 62px); height: clamp(44px, 12.5vh, 62px);
        right: calc(clamp(140px, 23.5vw, 220px) + env(safe-area-inset-right));
        bottom: calc(clamp(14px, 4.2vh, 34px) + env(safe-area-inset-bottom));
        border-color: #9b5de5; background: rgba(34, 14, 58, 0.84); color: #e5d4ff;
      }
      .kf-btn-tp {
        width: clamp(46px, 13vh, 66px); height: clamp(46px, 13vh, 66px);
        right: calc(clamp(12px, 3vw, 26px) + env(safe-area-inset-right));
        bottom: calc(clamp(78px, 23vh, 128px) + env(safe-area-inset-bottom));
        border-color: #ffd166; background: rgba(56, 42, 8, 0.84); color: #fff0b8;
      }
      .kf-btn-elem {
        width: clamp(44px, 12.5vh, 62px); height: clamp(44px, 12.5vh, 62px);
        right: calc(clamp(74px, 12.8vw, 122px) + env(safe-area-inset-right));
        bottom: calc(clamp(70px, 21vh, 116px) + env(safe-area-inset-bottom));
        border-color: #4cc9f0; background: rgba(12, 32, 48, 0.84); color: #d0f0ff;
      }
      .kf-btn-great {
        width: clamp(50px, 14.5vh, 74px); height: clamp(50px, 14.5vh, 74px);
        right: calc(clamp(136px, 22.8vw, 214px) + env(safe-area-inset-right));
        bottom: calc(clamp(74px, 22vh, 122px) + env(safe-area-inset-bottom));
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
        position: absolute; top: 4px; left: 50%; transform: translateX(-50%);
        display: flex; gap: 8px; pointer-events: auto; z-index: 45;
      }
      .kf-util-btn {
        font-family: 'Rajdhani', sans-serif; font-size: 10px; font-weight: 800;
        letter-spacing: 1px; padding: 3px 9px; border-radius: 5px; cursor: pointer;
        background: rgba(7, 12, 18, 0.78); color: #ffd166;
        border: 1px solid rgba(255, 209, 102, 0.45);
      }
      .kf-util-btn:hover { background: rgba(255, 209, 102, 0.2); }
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
      const radius = Math.max(36, Math.min(54, window.innerHeight * 0.11));
      this._joyRadius = radius;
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
    const R = this._joyRadius || 46;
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
    const mag = Math.hypot(nx, ny);
    if (mag < 0.14) {
      nx = 0;
      ny = 0;
    }
    inputManager.setTouchMove(nx, ny);
  }

  _resetJoy() {
    this.joyId = null;
    this.joyBase.classList.add('kf-hidden');
    this.joyKnob.style.transform = 'translate(-50%, -50%)';
    inputManager.setTouchMove(0, 0);
  }

  _bindVisibilityEvents() {
    const update = (state) => {
      const show = ['playing', 'clash', 'dojo'].includes(state);
      this.setVisible(show);
    };
    this._unsubs.push(bus.on(CONST.EVENTS.STATE_CHANGE, (d) => update(d.state)));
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
