// KAGE FLASH — Main Loop + Hit-Stop & Slow-Mo Time Controller
// Gameplay modules scaled dt paate hain; camera/UI rawDt se smooth rehte hain.

import { bus } from './eventBus.js';
import { CONST } from './constants.js';

export class GameLoop {
  constructor() {
    this.running = false;
    this.rafId = null;
    this.lastTime = 0;

    this.elapsedReal = 0;      // kabhi nahi rukta
    this.elapsedGame = 0;      // pause/slow-mo se affect hota hai
    this.rawDt = 0;
    this.dt = 0;
    this.timeScale = 1.0;

    // Hit-stop & slow-mo queues
    this._hitStop = { t: 0, scale: 0.05 };
    this._slowMo = { t: 0, scale: 0.25 };

    // Registered updaters
    this._updaters = [];
    this._nextPriority = 0;

    // FPS tracking
    this.fps = 60;
    this._fpsAcc = 0;
    this._fpsFrames = 0;
    this.maxDeltaCap = 0.05;   // 20 FPS minimum simulation step

    this._boundTick = this._tick.bind(this);
  }

  /**
   * Update callback register karo.
   * priority chhota = pehle chalega (default 50).
   * useRaw=true => rawDt (unscaled) milega.
   */
  addUpdater(fn, priority = 50, useRaw = false) {
    const entry = { fn, priority, useRaw, id: this._nextPriority++ };
    this._updaters.push(entry);
    this._updaters.sort((a, b) => a.priority - b.priority || a.id - b.id);
    return () => this.removeUpdater(fn);
  }

  removeUpdater(fn) {
    const idx = this._updaters.findIndex((u) => u.fn === fn);
    if (idx >= 0) this._updaters.splice(idx, 1);
  }

  hitStop(duration = 0.05, scale = 0.05) {
    if (duration > this._hitStop.t) {
      this._hitStop.t = duration;
      this._hitStop.scale = scale;
    }
  }

  slowMo(scale = 0.2, duration = 0.4) {
    this._slowMo.t = Math.max(this._slowMo.t, duration);
    this._slowMo.scale = Math.min(this._slowMo.scale, scale);
  }

  clearTimeEffects() {
    this._hitStop.t = 0;
    this._slowMo.t = 0;
    this.timeScale = 1;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this._boundTick);
  }

  stop() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  _tick(now) {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this._boundTick);

    const deltaMs = now - this.lastTime;
    this.lastTime = now;

    const rawDt = Math.min(Math.max(deltaMs / 1000, 0), this.maxDeltaCap);
    this.rawDt = rawDt;
    this.elapsedReal += rawDt;

    // FPS calc
    this._fpsAcc += deltaMs;
    this._fpsFrames++;
    if (this._fpsAcc >= 500) {
      this.fps = Math.round((this._fpsFrames * 1000) / this._fpsAcc);
      this._fpsAcc = 0;
      this._fpsFrames = 0;
    }

    // Compute effective time scale
    let scale = 1.0;
    if (this._hitStop.t > 0) {
      this._hitStop.t = Math.max(0, this._hitStop.t - rawDt);
      scale = Math.min(scale, this._hitStop.scale);
    }
    if (this._slowMo.t > 0) {
      this._slowMo.t = Math.max(0, this._slowMo.t - rawDt);
      scale = Math.min(scale, this._slowMo.scale);
    }
    if (this._hitStop.t <= 0 && this._slowMo.t <= 0) {
      this._slowMo.scale = 0.25;
    }

    this.timeScale = scale;
    const dt = rawDt * scale;
    this.dt = dt;
    this.elapsedGame += dt;

    // Run updaters safely
    for (let i = 0; i < this._updaters.length; i++) {
      const u = this._updaters[i];
      try {
        if (u.useRaw) u.fn(rawDt, this);
        else u.fn(dt, rawDt, this);
      } catch (err) {
        console.error('[GameLoop] Updater error:', err);
      }
    }

    bus.emit('loop:tick', { dt, rawDt, timeScale: this.timeScale, fps: this.fps });
  }
}

export const gameLoop = new GameLoop();