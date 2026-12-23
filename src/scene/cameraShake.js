// src/scene/cameraShake.js
// KAGE FLASH — 2.5D Directional Trauma Camera Shake & Recoil Impulse
// Connects 'camera:shake_request' with directional horizontal/vertical recoil (dirX/dirY),
// keeps Z-axis jitter minimal (8%) in 2.5D, restricts roll to heavy/GREAT impacts (trauma > 0.35),
// and cleans up on round/title reset.

import * as THREE from 'three';
import { bus } from '../core/eventBus.js';
import { CONST } from '../core/constants.js';
import { stateMachine, STATES } from '../core/stateMachine.js';

export class CameraShake {
  constructor() {
    this.trauma = 0;
    this.decay = 2.15;
    this.maxOffset = 0.36;
    this.maxRoll = 0.042;
    this.impulseX = 0;
    this.impulseY = 0;
    this.offset = { x: 0, y: 0, z: 0, roll: 0 };
    this._t = 0;
    this._initialized = false;
    this._unsubs = [];
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;

    const E = CONST.EVENTS;
    this._unsubs.push(bus.on('camera:shake_request', (d = {}) => {
      const amt = THREE.MathUtils.clamp(d?.amount ?? d?.trauma ?? 0.2, 0, 1);
      this.addTrauma(amt, d?.dirX ?? 0, d?.dirY ?? 0);
    }));
    this._unsubs.push(bus.on(E.HIT_LANDED, (d) => {
      this.addTrauma(d?.heavy ? 0.26 : 0.11, d?.dirX ?? 0);
    }));
    this._unsubs.push(bus.on(E.PLAYER_DAMAGED, () => this.addTrauma(0.24)));
    this._unsubs.push(bus.on(E.TELEPORT_FLASH, () => this.addTrauma(0.10)));
    this._unsubs.push(bus.on(E.GREAT_STEP, (d) => {
      this.addTrauma(d?.heavy ? 0.34 : 0.16);
    }));
    this._unsubs.push(bus.on(E.CLASH_START, () => this.addTrauma(0.48)));
    this._unsubs.push(bus.on('form:evolve', () => this.addTrauma(0.40)));
    this._unsubs.push(bus.on(E.FINISHER_IMPACT || 'finisher:impact', () => this.addTrauma(0.58)));
    this._unsubs.push(bus.on(E.ROUND_START, () => this.reset()));
    this._unsubs.push(bus.on(E.STATE_CHANGE, ({ state }) => {
      if (state === STATES.TITLE) this.reset();
    }));
  }

  addTrauma(amount, dirX = 0, dirY = 0) {
    const clamped = THREE.MathUtils.clamp(amount || 0, 0, 1);
    this.trauma = Math.min(1.0, this.trauma + clamped);
    if (dirX !== 0) {
      this.impulseX = THREE.MathUtils.clamp(this.impulseX + Math.sign(dirX) * clamped * 0.22, -0.25, 0.25);
    }
    if (dirY !== 0) {
      this.impulseY = THREE.MathUtils.clamp(this.impulseY + Math.sign(dirY) * clamped * 0.14, -0.18, 0.18);
    }
  }

  update(rawDt) {
    const dt = Math.min(Math.max(rawDt || 0, 0), 0.05);
    this._t += dt * 30;

    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - this.decay * dt);
    }

    const impulseDecay = Math.exp(-16 * dt);
    this.impulseX *= impulseDecay;
    this.impulseY *= impulseDecay;

    const shake = this.trauma * this.trauma;
    const ox = Math.sin(this._t * 1.7) * Math.cos(this._t * 0.9) * this.maxOffset * shake + this.impulseX;
    const oy = Math.sin(this._t * 2.3 + 1.1) * this.maxOffset * 0.65 * shake + this.impulseY;
    const oz = Math.cos(this._t * 1.9 + 0.4) * (this.maxOffset * 0.08) * shake;
    const roll = this.trauma > 0.35
      ? Math.sin(this._t * 2.1 + 0.7) * this.maxRoll * shake
      : 0;

    this.offset.x = ox;
    this.offset.y = oy;
    this.offset.z = oz;
    this.offset.roll = roll;
  }

  reset() {
    this.trauma = 0;
    this.impulseX = 0;
    this.impulseY = 0;
    this.offset.x = this.offset.y = this.offset.z = this.offset.roll = 0;
  }

  dispose() {
    this.reset();
    for (const u of this._unsubs) u?.();
    this._unsubs.length = 0;
    this._initialized = false;
  }
}

export const cameraShake = new CameraShake();
