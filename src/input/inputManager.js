// KAGE FLASH — Unified Input Manager (PC Keyboard + Virtual Touch Feed)
// Gameplay modules sirf actions poochte hain: isDown / wasPressed / wasReleased / getMoveVector

import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';

export class InputManager {
  constructor() {
    this.keys = new Set();
    this.virtual = new Map();       // action -> bool
    this.pressedSet = new Set();
    this.releasedSet = new Set();
    this.pressBuffer = new Map();   // action -> expiry timestamp (ms)
    this.lastPressTime = new Map(); // for double-tap detection
    this.doubleTapSet = new Set();

    this.moveTouch = { x: 0, y: 0 };
    this.enabled = true;
    this.touchMode = false;
    this._initialized = false;
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;

    this.touchMode =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 820);

    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (this._isTyping()) return;
      const action = CONST.KEYS_PC[e.code];
      if (!action) return;
      if (['up', 'down', 'left', 'right', 'punch', 'kick', 'teleport', 'great'].includes(action)) {
        e.preventDefault();
      }
      const wasDown = this.keys.has(e.code);
      this.keys.add(e.code);
      if (!wasDown && !e.repeat) {
        this._triggerPress(action);
      }
    }, { passive: false });

    window.addEventListener('keyup', (e) => {
      const action = CONST.KEYS_PC[e.code];
      if (!action) return;
      this.keys.delete(e.code);
      if (!this._isActionHeldByOther(action)) {
        this._triggerRelease(action);
      }
    });

    window.addEventListener('blur', () => this.releaseAll());
  }

  _isTyping() {
    const el = document.activeElement;
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
  }

  _codesForAction(action) {
    const out = [];
    for (const [code, act] of Object.entries(CONST.KEYS_PC)) {
      if (act === action) out.push(code);
    }
    return out;
  }

  _isActionHeldByOther(action) {
    const codes = this._codesForAction(action);
    for (const c of codes) {
      if (this.keys.has(c)) return true;
    }
    return false;
  }

  _triggerPress(action) {
    if (!action) return;
    this.pressedSet.add(action);
    this.pressBuffer.set(action, performance.now() + 220);

    // Double-tap detection (for Kawarimi / special triggers)
    const now = performance.now();
    const prev = this.lastPressTime.get(action) || 0;
    if (now - prev <= 280) {
      this.doubleTapSet.add(action);
    }
    this.lastPressTime.set(action, now);
  }

  _triggerRelease(action) {
    if (!action) return;
    this.releasedSet.add(action);
  }

  // ---------- Touch / Virtual feed ----------

  setVirtual(action, down) {
    const prev = !!this.virtual.get(action);
    this.virtual.set(action, !!down);
    if (down && !prev) this._triggerPress(action);
    if (!down && prev) this._triggerRelease(action);
  }

  setTouchMove(x, y) {
    this.moveTouch.x = Math.max(-1, Math.min(1, x));
    this.moveTouch.y = Math.max(-1, Math.min(1, y));
  }

  // ---------- Queries ----------

  isDown(action) {
    if (!this.enabled) return false;
    if (this.virtual.get(action)) return true;
    return this._isActionHeldByOther(action);
  }

  wasPressed(action) {
    if (!this.enabled) return false;
    if (this.pressedSet.has(action)) return true;
    const exp = this.pressBuffer.get(action);
    if (exp && performance.now() <= exp) {
      this.pressBuffer.delete(action);
      return true;
    }
    return false;
  }

  consumePress(action) {
    if (!this.enabled) return false;
    const hit = this.pressedSet.has(action) || (this.pressBuffer.get(action) || 0) >= performance.now();
    this.pressedSet.delete(action);
    this.pressBuffer.delete(action);
    return hit;
  }

  wasReleased(action) {
    return this.enabled && this.releasedSet.has(action);
  }

  wasDoubleTapped(action) {
    if (!this.enabled) return false;
    if (this.doubleTapSet.has(action)) {
      this.doubleTapSet.delete(action);
      return true;
    }
    return false;
  }

  getMoveVector() {
    if (!this.enabled) return { x: 0, y: 0 };
    let x = 0;
    let y = 0;
    if (this.isDown(CONST.ACTIONS.MOVE_LEFT)) x -= 1;
    if (this.isDown(CONST.ACTIONS.MOVE_RIGHT)) x += 1;
    if (this.isDown(CONST.ACTIONS.MOVE_UP)) y += 1;
    if (this.isDown(CONST.ACTIONS.MOVE_DOWN)) y -= 1;

    x += this.moveTouch.x;
    y += this.moveTouch.y;

    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  getAxisX() {
    return this.getMoveVector().x;
  }

  endFrame() {
    this.pressedSet.clear();
    this.releasedSet.clear();
    this.doubleTapSet.clear();
  }

  releaseAll() {
    this.keys.clear();
    for (const [k] of this.virtual) this.virtual.set(k, false);
    this.moveTouch.x = 0;
    this.moveTouch.y = 0;
    this.pressedSet.clear();
    this.releasedSet.clear();
    this.pressBuffer.clear();
  }

  setEnabled(v) {
    this.enabled = !!v;
    if (!this.enabled) this.releaseAll();
  }
}

export const inputManager = new InputManager();