// KAGE FLASH — Camera Shake & Impact Kick Controller
// Trauma-based shake + directional impulse. CameraRig isse offset leta hai.

import { bus } from '../core/eventBus.js';
import { CONST } from '../core/constants.js';

export class CameraShake {
  constructor() {
    this.trauma = 0;          // 0..1
    this.decay = 1.8;
    this.maxOffset = 0.45;
    this.maxRoll = 0.06;
    this.offset = { x: 0, y: 0, z: 0, roll: 0 };
    this._t = 0;
    this._initialized = false;
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;

    const E = CONST.EVENTS;
    bus.on(E.HIT_LANDED, (d) => this.addTrauma(d?.heavy ? 0.38 : 0.16));
    bus.on(E.PLAYER_DAMAGED, () => this.addTrauma(0.3));
    bus.on(E.TELEPORT_FLASH, () => this.addTrauma(0.14));
    bus.on(E.GREAT_STEP, (d) => this.addTrauma(d?.heavy ? 0.45 : 0.22));
    bus.on(E.CLASH_START, () => this.addTrauma(0.55));
    bus.on('form:evolve', () => this.addTrauma(0.5));
    bus.on(E.FINISHER_IMPACT || 'finisher:impact', () => this.addTrauma(0.6));
  }

  addTrauma(amount) {
    this.trauma = Math.min(1.0, this.trauma + amount);
  }

  // rawDt unscaled rakhna taaki hit-stop me bhi shake smooth rahe
  update(rawDt) {
    this._t += rawDt * 28;
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - this.decay * rawDt);
    }
    const shake = this.trauma * this.trauma; // quadratic falloff
    const ox = Math.sin(this._t * 1.7) * Math.cos(this._t * 0.9) * this.maxOffset * shake;
    const oy = Math.sin(this._t * 2.3 + 1.1) * this.maxOffset * 0.75 * shake;
    const oz = Math.cos(this._t * 1.9 + 0.4) * this.maxOffset * 0.6 * shake;
    const roll = Math.sin(this._t * 2.1 + 0.7) * this.maxRoll * shake;

    this.offset.x = ox;
    this.offset.y = oy;
    this.offset.z = oz;
    this.offset.roll = roll;
  }

  reset() {
    this.trauma = 0;
    this.offset.x = this.offset.y = this.offset.z = this.offset.roll = 0;
  }
}

export const cameraShake = new CameraShake();