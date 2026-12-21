// KAGE FLASH — Unified Input Manager (Laptop Keyboard, Mouse & Virtual Touch)
// Features: intuitive WASD/Space + J/K/L/E/Q/C/R/F/G + Left/Right Mouse (canvas-only),
// 150ms input buffering for fluid combos, double-tap detection, and contextmenu block.

import { CONST } from '../core/constants.js';

const INPUT_BUFFER_MS = 150;
const DOUBLE_TAP_MS = 280;

const LAPTOP_KEY_MAP = {
  // Movement
  KeyA: CONST.ACTIONS.MOVE_LEFT,
  ArrowLeft: CONST.ACTIONS.MOVE_LEFT,
  KeyD: CONST.ACTIONS.MOVE_RIGHT,
  ArrowRight: CONST.ACTIONS.MOVE_RIGHT,
  KeyW: CONST.ACTIONS.MOVE_UP,
  ArrowUp: CONST.ACTIONS.MOVE_UP,
  Space: CONST.ACTIONS.MOVE_UP,
  KeyS: CONST.ACTIONS.MOVE_DOWN,
  ArrowDown: CONST.ACTIONS.MOVE_DOWN,

  // Combat
  KeyJ: CONST.ACTIONS.PUNCH,
  KeyK: CONST.ACTIONS.KICK,

  // Powers / Specials
  KeyL: CONST.ACTIONS.TELEPORT,
  KeyE: CONST.ACTIONS.TELEPORT,
  KeyU: CONST.ACTIONS.ELEMENT,
  KeyQ: CONST.ACTIONS.ELEMENT,
  KeyI: CONST.ACTIONS.CLONE,
  KeyC: CONST.ACTIONS.CLONE,
  KeyO: CONST.ACTIONS.GREAT,
  KeyR: CONST.ACTIONS.GREAT,
  KeyF: CONST.ACTIONS.GREAT,
  KeyG: 'evolve',
  Tab: CONST.ACTIONS.SWITCH_TARGET || 'switch_target'
};

export class InputManager {
  constructor() {
    this.keys = new Set();
    this.mouseButtons = new Set();  // 0 = LMB (punch), 2 = RMB (kick/block)
    this.virtual = new Map();       // action -> bool
    this.pressedSet = new Set();
    this.releasedSet = new Set();
    this.pressBuffer = new Map();   // action -> expiry timestamp (ms)
    this.lastPressTime = new Map(); // for double-tap detection
    this.doubleTapSet = new Set();

    this.moveTouch = { x: 0, y: 0 };
    this.enabled = true;
    this.touchMode = false;
    this._queriedThisFrame = false;
    this._keyMap = {};
    this._initialized = false;
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;

    // Merge CONST.KEYS_PC with responsive laptop bindings
    this._keyMap = { ...(CONST.KEYS_PC || {}), ...LAPTOP_KEY_MAP };

    this.touchMode =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 820);

    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (this._isTyping()) return;
      const action = this._resolveKeyAction(e.code);
      if (!action) return;

      if (
        ['up', 'down', 'left', 'right', 'punch', 'kick', 'teleport', 'great', 'switch_target'].includes(action) ||
        e.code === 'Space' ||
        e.code === 'Tab'
      ) {
        e.preventDefault();
      }

      const wasDown = this.keys.has(e.code);
      this.keys.add(e.code);
      if (!wasDown && !e.repeat) {
        this._triggerPress(action);
      }
    }, { passive: false });

    window.addEventListener('keyup', (e) => {
      const action = this._resolveKeyAction(e.code);
      if (!action) return;
      this.keys.delete(e.code);
      if (!this._isActionHeld(action)) {
        this._triggerRelease(action);
      }
    });

    // Mouse combat on game canvas only (ignore UI buttons/panels)
    window.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (!this._isCanvasTarget(e.target)) return;
      const action = this._mouseButtonToAction(e.button);
      if (!action) return;
      e.preventDefault();

      const wasDown = this.mouseButtons.has(e.button);
      this.mouseButtons.add(e.button);
      if (!wasDown) {
        this._triggerPress(action);
      }
    });

    window.addEventListener('mouseup', (e) => {
      const action = this._mouseButtonToAction(e.button);
      if (!action) return;
      if (this.mouseButtons.has(e.button)) {
        this.mouseButtons.delete(e.button);
        if (!this._isActionHeld(action)) {
          this._triggerRelease(action);
        }
      }
    });

    // Prevent right-click context menu on the WebGL canvas
    window.addEventListener('contextmenu', (e) => {
      if (this._isCanvasTarget(e.target)) {
        e.preventDefault();
      }
    });

    window.addEventListener('blur', () => this.releaseAll());
  }

  _isTyping() {
    const el = document.activeElement;
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
  }

  _isCanvasTarget(target) {
    if (!target) return false;
    if (target.tagName === 'CANVAS') return true;
    return false;
  }

  _mouseButtonToAction(button) {
    if (button === 0) return CONST.ACTIONS.PUNCH;
    if (button === 2) return CONST.ACTIONS.KICK;
    return null;
  }

  _resolveKeyAction(code) {
    return this._keyMap[code] || CONST.KEYS_PC?.[code] || null;
  }

  _codesForAction(action) {
    const out = [];
    for (const [code, act] of Object.entries(this._keyMap)) {
      if (act === action) out.push(code);
    }
    return out;
  }

  _isActionHeld(action) {
    if (this.virtual.get(action)) return true;
    if (action === CONST.ACTIONS.PUNCH && this.mouseButtons.has(0)) return true;
    if (action === CONST.ACTIONS.KICK && this.mouseButtons.has(2)) return true;
    const codes = this._codesForAction(action);
    for (const c of codes) {
      if (this.keys.has(c)) return true;
    }
    return false;
  }

  _triggerPress(action) {
    if (!action) return;
    const now = performance.now();
    this.pressedSet.add(action);
    this.pressBuffer.set(action, now + INPUT_BUFFER_MS);

    const prev = this.lastPressTime.get(action) || 0;
    if (now - prev <= DOUBLE_TAP_MS) {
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
    this._queriedThisFrame = true;
    if (!this.enabled) return false;
    return this._isActionHeld(action);
  }

  wasPressed(action) {
    this._queriedThisFrame = true;
    if (!this.enabled) return false;
    const isAttackBufferAction = action === CONST.ACTIONS.PUNCH || action === CONST.ACTIONS.KICK;

    if (this.pressedSet.has(action)) {
      // Non-attackLock actions consume buffer immediately so they don't multi-fire next frame
      if (!isAttackBufferAction) this.pressBuffer.delete(action);
      return true;
    }

    const exp = this.pressBuffer.get(action);
    if (exp && performance.now() <= exp) {
      if (!isAttackBufferAction) this.pressBuffer.delete(action);
      return true;
    }
    return false;
  }

  consumePress(action) {
    this._queriedThisFrame = true;
    if (!this.enabled) return false;
    const hit = this.pressedSet.has(action) || (this.pressBuffer.get(action) || 0) >= performance.now();
    this.pressedSet.delete(action);
    this.pressBuffer.delete(action);
    return hit;
  }

  wasReleased(action) {
    this._queriedThisFrame = true;
    return this.enabled && this.releasedSet.has(action);
  }

  wasDoubleTapped(action) {
    this._queriedThisFrame = true;
    if (!this.enabled) return false;
    if (this.doubleTapSet.has(action)) {
      this.doubleTapSet.delete(action);
      return true;
    }
    return false;
  }

  getMoveVector() {
    this._queriedThisFrame = true;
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
    // Only clear per-frame edge sets if gameplay actually queried input this frame
    // (protects against pre-update endFrame calls in loop order).
    if (!this._queriedThisFrame) return;
    this._queriedThisFrame = false;
    this.pressedSet.clear();
    this.releasedSet.clear();
    this.doubleTapSet.clear();

    const now = performance.now();
    for (const [act, exp] of this.pressBuffer) {
      if (now > exp) this.pressBuffer.delete(act);
    }
  }

  releaseAll() {
    this.keys.clear();
    this.mouseButtons.clear();
    for (const [k] of this.virtual) this.virtual.set(k, false);
    this.moveTouch.x = 0;
    this.moveTouch.y = 0;
    this.pressedSet.clear();
    this.releasedSet.clear();
    this.doubleTapSet.clear();
    this.pressBuffer.clear();
  }

  setEnabled(v) {
    this.enabled = !!v;
    if (!this.enabled) this.releaseAll();
  }
}

export const inputManager = new InputManager();