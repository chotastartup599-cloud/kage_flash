// KAGE FLASH — Shadow Fight 2 Style Touch & Click Controls
// Left: Virtual Joystick | Right: 6 Ergonomic Arc Buttons + Form Evolve button

import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { inputManager } from '../input/inputManager.js';

export class TouchControls {
  constructor() {
    this.root = null;
    this.joyBase = null;
    this.joyKnob = null;
    this.joyId = null;
    this.joyOrigin = { x: 0, y: 0 };
    this.buttons = new Map();
    this.formBtn = null;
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

    // Left Zone: Floating Joystick
    this.zoneMove = document.createElement('div');
    this.zoneMove.className = 'kf-zone-move';
    this.joyBase = document.createElement('div');
    this.joyBase.className = 'kf-joy-base kf-hidden';
    this.joyKnob = document.createElement('div');
    this.joyKnob.className = 'kf-joy-knob';
    this.joyBase.appendChild(this.joyKnob);
    this.zoneMove.appendChild(this.joyBase);

    // Right Zone: Action Buttons
    this.zoneActions = document.createElement('div');
    this.zoneActions.className = 'kf-zone-actions';

    const defs = [
      { action: CONST.ACTIONS.PUNCH,    label: 'ATK',   sub: 'Punch',  cls: 'kf-btn-punch',    right: 28,  bottom: 34,  size: 82 },
      { action: CONST.ACTIONS.KICK,     label: 'KICK',  sub: 'Block',  cls: 'kf-btn-kick',     right: 124, bottom: 22,  size: 74 },
      { action: CONST.ACTIONS.TELEPORT, label: 'TP',    sub: 'Flash',  cls: 'kf-btn-tp',       right: 24,  bottom: 128, size: 66 },
      { action: CONST.ACTIONS.ELEMENT,  label: 'ELM',   sub: 'Swap',   cls: 'kf-btn-elem',     right: 118, bottom: 114, size: 62 },
      { action: CONST.ACTIONS.CLONE,    label: 'SHD',   sub: 'Clone',  cls: 'kf-btn-clone',    right: 206, bottom: 36,  size: 62 },
      { action: CONST.ACTIONS.GREAT,    label: 'GREAT', sub: 'Combo',  cls: 'kf-btn-great',    right: 208, bottom: 122, size: 76 }
    ];

    for (const def of defs) {
      const btn = document.createElement('div');
      btn.className = `kf-touch-btn ${def.cls}`;
      btn.style.width = `${def.size}px`;
      btn.style.height = `${def.size}px`;
      btn.style.right = `${def.right}px`;
      btn.style.bottom = `${def.bottom}px`;
      btn.innerHTML = `<b>${def.label}</b><small>${def.sub}</small>`;

      const onDown = (e) => {
        e.preventDefault();
        try { btn.setPointerCapture(e.pointerId); } catch (_) {}
        btn.classList.add('kf-down');
        inputManager.setVirtual(def.action, true);
        bus.emit(CONST.EVENTS.UI_CLICK, def.action);
      };
      const onUp = (e) => {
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

    // Form Evolve Button (top-right glowing)
    this.formBtn = document.createElement('button');
    this.formBtn.className = 'kf-form-btn kf-hidden';
    this.formBtn.innerHTML = `<span>EVOLVE</span>`;
    this.formBtn.addEventListener('click', (e) => {
      e.preventDefault();
      bus.emit('ui:form_evolve_click');
    });
    this.zoneActions.appendChild(this.formBtn);

    this.root.appendChild(this.zoneMove);
    this.root.appendChild(this.zoneActions);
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
        position: absolute; left: 0; top: 0; bottom: 0; width: 44%;
        pointer-events: auto; touch-action: none;
      }
      .kf-zone-actions {
        position: absolute; right: 0; top: 0; bottom: 0; width: 46%;
        pointer-events: none;
      }
      .kf-joy-base {
        position: absolute; width: 120px; height: 120px; border-radius: 50%;
        transform: translate(-50%, -50%);
        border: 2px solid rgba(255, 209, 102, 0.55);
        background: radial-gradient(circle, rgba(255,209,102,0.12), rgba(0,0,0,0.35));
        box-shadow: 0 0 18px rgba(255, 209, 102, 0.25);
        pointer-events: none;
      }
      .kf-joy-knob {
        position: absolute; left: 50%; top: 50%; width: 46px; height: 46px;
        border-radius: 50%; transform: translate(-50%, -50%);
        background: rgba(255, 209, 102, 0.75);
        box-shadow: 0 0 14px rgba(255, 107, 53, 0.8);
      }
      .kf-touch-btn {
        position: absolute; border-radius: 50%; pointer-events: auto;
        touch-action: none; display: flex; flex-direction: column;
        align-items: center; justify-content: center;
        border: 2px solid rgba(255,255,255,0.28);
        background: rgba(8, 14, 20, 0.72);
        color: #fff; user-select: none; overflow: hidden;
        box-shadow: 0 0 14px rgba(0,0,0,0.6), inset 0 0 12px rgba(255,255,255,0.06);
        transition: transform 0.06s ease, filter 0.06s ease;
      }
      .kf-touch-btn b { font-size: 14px; letter-spacing: 1px; font-weight: 800; line-height: 1; }
      .kf-touch-btn small { font-size: 9px; opacity: 0.8; letter-spacing: 0.5px; margin-top: 2px; }
      .kf-touch-btn.kf-down { transform: scale(0.92); filter: brightness(1.45); }

      .kf-btn-punch { border-color: #ff6b35; background: rgba(70, 24, 10, 0.82); color: #ffe0cc; }
      .kf-btn-kick  { border-color: #00e5ff; background: rgba(8, 42, 52, 0.82); color: #ccf7ff; }
      .kf-btn-tp    { border-color: #ffd166; background: rgba(56, 42, 8, 0.82); color: #fff0b8; }
      .kf-btn-elem  { border-color: #4cc9f0; background: rgba(12, 32, 48, 0.82); color: #d0f0ff; }
      .kf-btn-clone { border-color: #9b5de5; background: rgba(34, 14, 58, 0.82); color: #e5d4ff; }
      .kf-btn-great {
        border-color: #ffe066; background: radial-gradient(circle, rgba(155, 93, 229, 0.75), rgba(40, 12, 66, 0.9));
        color: #fff; box-shadow: 0 0 18px rgba(199, 125, 255, 0.55);
      }
      .kf-btn-great b { font-size: 13px; color: #ffe066; }

      .kf-form-btn {
        position: absolute; top: 16px; right: 16px; pointer-events: auto;
        padding: 8px 14px; border-radius: 8px; cursor: pointer;
        font-family: 'Cinzel', serif; font-weight: 800; font-size: 12px; letter-spacing: 2px;
        color: #05070a; background: linear-gradient(90deg, #ffd166, #ff8c42);
        border: none; box-shadow: 0 0 18px rgba(255, 209, 102, 0.75);
        animation: kfPulse 1.3s infinite ease-in-out;
      }
      @keyframes kfPulse {
        0%, 100% { transform: scale(1); }
        50% { transform: scale(1.06); }
      }
      @media (pointer: fine) {
        .kf-zone-move { width: 32%; }
      }
    `;
    document.head.appendChild(style);
  }

  _bindJoystick() {
    const R = 50;
    const z = this.zoneMove;

    z.addEventListener('pointerdown', (e) => {
      if (this.joyId !== null) return;
      e.preventDefault();
      this.joyId = e.pointerId;
      try { z.setPointerCapture(e.pointerId); } catch (_) {}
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

    this._joyRadius = R;
  }

  _updateJoy(e) {
    const R = this._joyRadius || 50;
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