// KAGE FLASH — 8-Direction Precision Input Manager (250ms Buffer + 0.70/0.50 Joy Threshold + Zero Double-Add)
// Fixes: removes duplicate up/down double-add in getMoveVector(), sets vertical jump/crouch thresholds to
// 0.70 (release 0.50), sets INPUT_BUFFER_MS=250, supports 8-sector get6SectorDirection, and horizontal flick double-tap.

import { CONST } from '../core/constants.js';

const INPUT_BUFFER_MS = 250;
const DOUBLE_TAP_MS = 280;
const DEADZONE = 0.15;

const CODE_KEY_MAP = {
  // Movement
  KeyW: CONST.ACTIONS.MOVE_UP,
  ArrowUp: CONST.ACTIONS.MOVE_UP,
  Space: CONST.ACTIONS.MOVE_UP,
  KeyS: CONST.ACTIONS.MOVE_DOWN,
  ArrowDown: CONST.ACTIONS.MOVE_DOWN,
  KeyA: CONST.ACTIONS.MOVE_LEFT,
  ArrowLeft: CONST.ACTIONS.MOVE_LEFT,
  KeyD: CONST.ACTIONS.MOVE_RIGHT,
  ArrowRight: CONST.ACTIONS.MOVE_RIGHT,

  // Combat
  KeyJ: CONST.ACTIONS.PUNCH,
  KeyK: CONST.ACTIONS.KICK,

  // Powers & System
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
  Escape: 'pause',
  KeyP: 'pause',
  Tab: CONST.ACTIONS.SWITCH_TARGET || 'switch_target'
};

export class InputManager {
  constructor() {
    this.keys = new Set();
    this.mouseButtons = new Set();
    this.virtual = new Map();
    this.pressedSet = new Set();
    this.releasedSet = new Set();
    this.pressBuffer = new Map();
    this.lastPressTime = new Map();
    this.doubleTapSet = new Set();

    this.moveTouch = { x: 0, y: 0 };
    this._joyUpHeld = false;
    this._joyDownHeld = false;
    this._joyLeftHeld = false;
    this._joyRightHeld = false;
    this.enabled = true;
    this.touchMode = false;
    this._queriedThisFrame = false;
    this._keyMap = {};
    this._initialized = false;
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;

    this._keyMap = { ...(CONST.KEYS_PC || {}), ...CODE_KEY_MAP };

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
    return !!target && target.tagName === 'CANVAS';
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

  _isKeyHeldForAction(action) {
    const codes = this._codesForAction(action);
    for (const c of codes) {
      if (this.keys.has(c)) return true;
    }
    return false;
  }

  _isActionHeld(action) {
    if (this.virtual.get(action)) return true;
    if (action === CONST.ACTIONS.MOVE_UP && this._joyUpHeld) return true;
    if (action === CONST.ACTIONS.MOVE_DOWN && this._joyDownHeld) return true;
    if (action === CONST.ACTIONS.MOVE_LEFT && this._joyLeftHeld) return true;
    if (action === CONST.ACTIONS.MOVE_RIGHT && this._joyRightHeld) return true;
    if (action === CONST.ACTIONS.PUNCH && this.mouseButtons.has(0)) return true;
    if (action === CONST.ACTIONS.KICK && this.mouseButtons.has(2)) return true;
    return this._isKeyHeldForAction(action);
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

  setVirtual(action, down) {
    const prev = !!this.virtual.get(action);
    this.virtual.set(action, !!down);
    if (down && !prev) this._triggerPress(action);
    if (!down && prev) this._triggerRelease(action);
  }

  setTouchMove(x, y) {
    const nx = Math.max(-1, Math.min(1, x));
    const ny = Math.max(-1, Math.min(1, y));
    this.moveTouch.x = nx;
    this.moveTouch.y = ny;

    // Vertical jump/crouch trigger at 0.70, release at 0.50 (prevents accidental jump on forward)
    if (ny >= 0.70) {
      if (!this._joyUpHeld) {
        this._joyUpHeld = true;
        this._triggerPress(CONST.ACTIONS.MOVE_UP);
      }
    } else if (ny <= 0.50 && this._joyUpHeld) {
      this._joyUpHeld = false;
      this._triggerRelease(CONST.ACTIONS.MOVE_UP);
    }

    if (ny <= -0.70) {
      if (!this._joyDownHeld) {
        this._joyDownHeld = true;
        this._triggerPress(CONST.ACTIONS.MOVE_DOWN);
      }
    } else if (ny >= -0.50 && this._joyDownHeld) {
      this._joyDownHeld = false;
      this._triggerRelease(CONST.ACTIONS.MOVE_DOWN);
    }

    // Horizontal flick double-tap support for touch dodge
    if (nx <= -0.70) {
      if (!this._joyLeftHeld) {
        this._joyLeftHeld = true;
        this._triggerPress(CONST.ACTIONS.MOVE_LEFT);
      }
    } else if (nx >= -0.50 && this._joyLeftHeld) {
      this._joyLeftHeld = false;
      this._triggerRelease(CONST.ACTIONS.MOVE_LEFT);
    }

    if (nx >= 0.70) {
      if (!this._joyRightHeld) {
        this._joyRightHeld = true;
        this._triggerPress(CONST.ACTIONS.MOVE_RIGHT);
      }
    } else if (nx <= 0.50 && this._joyRightHeld) {
      this._joyRightHeld = false;
      this._triggerRelease(CONST.ACTIONS.MOVE_RIGHT);
    }
  }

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

    // Read ONLY keyboard/virtual keys here so joystick moveTouch is NEVER double-added
    let x = 0;
    let y = 0;
    if (this._isKeyHeldForAction(CONST.ACTIONS.MOVE_LEFT) || this.virtual.get(CONST.ACTIONS.MOVE_LEFT)) x -= 1;
    if (this._isKeyHeldForAction(CONST.ACTIONS.MOVE_RIGHT) || this.virtual.get(CONST.ACTIONS.MOVE_RIGHT)) x += 1;
    if (this._isKeyHeldForAction(CONST.ACTIONS.MOVE_UP) || this.virtual.get(CONST.ACTIONS.MOVE_UP)) y += 1;
    if (this._isKeyHeldForAction(CONST.ACTIONS.MOVE_DOWN) || this.virtual.get(CONST.ACTIONS.MOVE_DOWN)) y -= 1;

    x += this.moveTouch.x;
    y += this.moveTouch.y;

    const len = Math.hypot(x, y);
    if (len < DEADZONE) return { x: 0, y: 0 };
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  // 8 directional sectors (45° each) relative to character facing (+1 / -1)
  get6SectorDirection(facing = 1) {
    const { x, y } = this.getMoveVector();
    if (Math.hypot(x, y) < 0.3) return 'neutral';
    const deg = (Math.atan2(y, x * (facing >= 0 ? 1 : -1)) * 180) / Math.PI;
    const dirs = ['forward', 'up_forward', 'up', 'up_back', 'back', 'down_back', 'down', 'down_forward'];
    return dirs[(Math.round(deg / 45) + 8) % 8];
  }

  getDirectionalInput(facing = 1, grounded = true) {
    const sector = this.get6SectorDirection(facing);
    if (!grounded && sector !== 'down' && sector !== 'down_back' && sector !== 'down_forward') return 'up';
    if (sector === 'up_forward' || sector === 'up_back') return 'up';
    if (sector === 'down_back') return 'back';
    if (sector === 'down_forward') return 'down';
    return sector;
  }

  getAxisX() {
    return this.getMoveVector().x;
  }

  endFrame() {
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
    this._joyUpHeld = false;
    this._joyDownHeld = false;
    this._joyLeftHeld = false;
    this._joyRightHeld = false;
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
