// KAGE FLASH — Procedural WebAudio SFX Manager (Zero external files)
// Listens to global 'sfx:play' / 'sfx' events + ambient drone during play.

import { bus } from '../core/eventBus.js';
import { CONST } from '../core/constants.js';
import { stateMachine, STATES } from '../core/stateMachine.js';

export class SoundManager {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.initialized = false;
    this.drone = null;
    this.muted = false;
    this.lastPlay = new Map();
  }

  init() {
    if (this.initialized) return;
    this.initialized = true;

    const unlock = () => {
      this._ensure();
      this.ctx?.resume?.().catch(() => {});
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    bus.on('sfx:play', (d) => this.play(d?.id || 'hit'));
    bus.on('sfx', (d) => this.play(d?.id || 'hit'));
    bus.on(CONST.EVENTS.STATE_CHANGE, ({ state }) => {
      if (state === STATES.PLAYING || state === STATES.CLASH) this._startDrone();
      else this._stopDrone();
    });
  }

  _ensure() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      this.master.connect(this.ctx.destination);
    } catch (_) {
      this.ctx = null;
    }
  }

  _gate(id, gap = 0.03) {
    const now = performance.now() / 1000;
    const last = this.lastPlay.get(id) || 0;
    if (now - last < gap) return false;
    this.lastPlay.set(id, now);
    return true;
  }

  tone(freq, dur, type = 'sine', vol = 0.14, slide = 1) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noise(dur = 0.18, vol = 0.18, cutoff = 1200) {
    if (!this.ctx || this.muted) return;
    if (!this._nbuf) {
      this._nbuf = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const data = this._nbuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._nbuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  play(id = 'hit') {
    this._ensure();
    if (!this.ctx || this.ctx.state === 'suspended' || this.muted) return;
    if (!this._gate(id, 0.025)) return;

    switch (id) {
      case 'hit':
      case 'heavy_hit':
        this.tone(id === 'heavy_hit' ? 140 : 220, 0.08, 'triangle', id === 'heavy_hit' ? 0.22 : 0.14, 0.55);
        this.noise(0.06, 0.12, 1400);
        break;
      case 'player_hit':
      case 'player_damage':
        this.tone(100, 0.18, 'sawtooth', 0.22, 0.5);
        this.noise(0.12, 0.16, 700);
        break;
      case 'blade_slash':
      case 'blade_heavy':
        this.tone(880, 0.12, 'sine', 0.12, 0.4);
        this.noise(0.10, 0.14, 2600);
        break;
      case 'kunai_throw':
        this.tone(1200, 0.08, 'square', 0.08, 0.45);
        break;
      case 'yellow_flash':
      case 'teleport':
        this.tone(960, 0.16, 'sine', 0.16, 0.3);
        this.noise(0.10, 0.12, 2800);
        break;
      case 'shadow_step':
      case 'air_dash':
        this.tone(520, 0.12, 'triangle', 0.12, 1.8);
        this.noise(0.08, 0.1, 1200);
        break;
      case 'clone_spawn':
      case 'kawarimi':
        this.tone(280, 0.22, 'triangle', 0.16, 0.45);
        this.noise(0.14, 0.1, 900);
        break;
      case 'parry':
        this.tone(1400, 0.10, 'triangle', 0.18, 0.8);
        this.noise(0.05, 0.14, 3200);
        break;
      case 'form_evolve':
      case 'ultimate_awaken':
        this.tone(220, 0.4, 'sawtooth', 0.16, 2.4);
        this.tone(440, 0.35, 'sine', 0.12, 1.6);
        break;
      case 'great_combo_start':
        this.tone(180, 0.35, 'sawtooth', 0.18, 1.8);
        break;
      case 'great_rasgan_impact':
        this.noise(0.5, 0.28, 800);
        this.tone(110, 0.55, 'sine', 0.25, 0.4);
        this.tone(660, 0.3, 'triangle', 0.14, 0.5);
        break;
      case 'tejas_thunder':
        this.noise(0.32, 0.26, 2200);
        this.tone(180, 0.28, 'sawtooth', 0.2, 0.3);
        break;
      case 'agni_mouth_fire':
      case 'simha_roar':
        this.noise(0.42, 0.24, 600);
        this.tone(140, 0.35, 'sawtooth', 0.18, 0.5);
        break;
      case 'jal_beam':
      case 'vayu_vortex':
        this.noise(0.32, 0.18, 1600);
        this.tone(520, 0.25, 'sine', 0.12, 1.3);
        break;
      case 'prithvi_clap':
      case 'stone_clap':
        this.tone(80, 0.35, 'sawtooth', 0.25, 0.4);
        this.noise(0.25, 0.2, 500);
        break;
      case 'ui_click':
      case 'ui_confirm':
        this.tone(720, 0.05, 'square', 0.08, 1.2);
        break;
      case 'qte_perfect':
        this.tone(1320, 0.18, 'triangle', 0.16, 1.5);
        break;
      case 'round_start':
        this.tone(330, 0.22, 'square', 0.12, 1.4);
        break;
      case 'round_win':
        this.tone(523, 0.15, 'triangle', 0.16, 1.1);
        setTimeout(() => this.tone(784, 0.25, 'triangle', 0.16, 1.1), 120);
        break;
      case 'round_lose':
        this.tone(220, 0.3, 'sawtooth', 0.16, 0.6);
        break;
      default:
        this.tone(320, 0.08, 'triangle', 0.1, 0.7);
    }
  }

  _startDrone() {
    if (!this.ctx || this.drone || this.muted) return;
    const c = this.ctx;
    const g = c.createGain();
    g.gain.value = 0.0001;
    g.gain.exponentialRampToValueAtTime(0.035, c.currentTime + 1.5);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 320;
    const oscs = [55, 55.5, 82.4].map((fr) => {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = fr;
      o.connect(f);
      o.start();
      return o;
    });
    f.connect(g).connect(this.master);
    this.drone = { g, f, oscs };
  }

  _stopDrone() {
    if (!this.drone || !this.ctx) return;
    const d = this.drone;
    d.g.gain.cancelScheduledValues(this.ctx.currentTime);
    d.g.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.25);
    setTimeout(() => d.oscs.forEach((o) => { try { o.stop(); } catch (_) {} }), 900);
    this.drone = null;
  }
}

export const soundManager = new SoundManager();