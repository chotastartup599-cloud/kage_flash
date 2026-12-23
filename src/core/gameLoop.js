// KAGE FLASH — Single-Source 60-FPS Time Controller + Reliable Hit-Stop & Slow-Mo
// Syncs cinematicScale directly with bound gameClock (zero 1-frame lag, zero double slow-mo),
// supports hitstop:request ({ clear: true }), resets slowMo scale cleanly on expiry,
// tracks true un-capped elapsedReal, and iterates updater snapshots safely.

import { bus } from './eventBus.js';
import { CONST } from './constants.js';

export class GameLoop {
  constructor() {
    this.running = false;
    this.rafId = null;
    this.lastTime = 0;

    this.elapsedReal = 0;
    this.elapsedGame = 0;
    this.rawDt = 0;
    this.dt = 0;
    this.timeScale = 1.0;
    this.cinematicScale = 1.0;
    this._boundClock = null;

    this._hitStop = { t: 0, scale: 0.05 };
    this._slowMo = { t: 0, scale: 1.0 };

    this._updaters = [];
    this._nextPriority = 0;

    this.fps = 60;
    this._fpsAcc = 0;
    this._fpsFrames = 0;
    this.maxDeltaCap = 0.05;

    this._boundTick = this._tick.bind(this);

    bus.on('hitstop:request', (d = {}) => {
      if (d?.clear) {
        this._hitStop.t = 0;
        return;
      }
      const dur = d?.duration ?? 0.05;
      const scl = d?.scale ?? 0.08;
      if (dur <= 0.015 && scl >= 0.99) {
        this._hitStop.t = 0;
        return;
      }
      this.hitStop(dur, scl);
    });

    bus.on('time:slowmo_request', (d = {}) => {
      this.slowMo(d?.scale ?? 0.25, d?.duration ?? 0.4);
    });

    bus.on(CONST.EVENTS.ROUND_START, () => {
      this.clearTimeEffects();
    });
  }

  bindClock(clockObj) {
    this._boundClock = clockObj || null;
  }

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
    if (duration >= this._hitStop.t) {
      this._hitStop.t = duration;
      this._hitStop.scale = Math.max(0.01, Math.min(1.0, scale));
    }
  }

  slowMo(scale = 0.25, duration = 0.4) {
    if (duration > 0) {
      this._slowMo.scale = this._slowMo.t > 0 ? Math.min(this._slowMo.scale, scale) : scale;
      this._slowMo.t = Math.max(this._slowMo.t, duration);
    }
  }

  setCinematicScale(scale = 1.0) {
    this.cinematicScale = Math.max(0.05, Math.min(1.0, scale));
  }

  clearTimeEffects() {
    this._hitStop.t = 0;
    this._slowMo.t = 0;
    this._slowMo.scale = 1.0;
    this.cinematicScale = 1.0;
    this.timeScale = 1.0;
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

    const deltaMs = Math.max(0, now - this.lastTime);
    this.lastTime = now;

    // True elapsed real time (capped only for background tab switches > 1s)
    this.elapsedReal += Math.min(deltaMs / 1000, 1.0);

    const rawDt = Math.min(deltaMs / 1000, this.maxDeltaCap);
    this.rawDt = rawDt;

    this._fpsAcc += deltaMs;
    this._fpsFrames++;
    if (this._fpsAcc >= 500) {
      this.fps = Math.round((this._fpsFrames * 1000) / this._fpsAcc);
      this._fpsAcc = 0;
      this._fpsFrames = 0;
    }

    // Read bound cinematic clock (greatRasgan.gameClock) before scaling dt
    if (this._boundClock && typeof this._boundClock.value === 'number') {
      this.cinematicScale = Math.max(0.05, Math.min(1.0, this._boundClock.value));
    }

    let scale = Math.min(1.0, this.cinematicScale);
    if (this._hitStop.t > 0) {
      this._hitStop.t = Math.max(0, this._hitStop.t - rawDt);
      scale = Math.min(scale, this._hitStop.scale);
    }
    if (this._slowMo.t > 0) {
      this._slowMo.t = Math.max(0, this._slowMo.t - rawDt);
      scale = Math.min(scale, this._slowMo.scale);
      if (this._slowMo.t <= 0) {
        this._slowMo.scale = 1.0;
      }
    }

    this.timeScale = scale;
    const dt = rawDt * scale;
    this.dt = dt;
    this.elapsedGame += dt;

    const snapshot = this._updaters.slice();
    for (let i = 0; i < snapshot.length; i++) {
      const u = snapshot[i];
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
