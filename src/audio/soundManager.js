// src/audio/soundManager.js
// KAGE FLASH — Procedural WebAudio SFX + 0.10s Pre-Blast Silence Drop + Priority Anime Voice Callouts
// Covers all beast SFX (garuda_screech/slam, naag_bind, vyaghra_snarl, tiger_slash, simha_roar),
// clone_poof, clash SFX, fusion_* dynamic fallback, and never interrupts high-priority finishers.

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
    this.voiceEnabled = true;
    this.lastPlay = new Map();
    this._selectedVoice = null;

    this._activeVoicePriority = 0;
    this._activeVoiceUntil = 0;
  }

  init() {
    if (this.initialized) return;
    this.initialized = true;

    const unlock = () => {
      this._ensure();
      this.ctx?.resume?.().catch(() => {});
      this._pickVoice();
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    bus.on('sfx:play', (d) => this.play(d?.id || 'hit'));
    bus.on('sfx', (d) => this.play(d?.id || 'hit'));
    bus.on('sfx:mute', ({ muted } = {}) => this.setMuted(!!muted));
    bus.on('sfx:silence_drop', ({ duration = 0.10 } = {}) => this.silenceDrop(duration));
    bus.on('sfx:callout', ({ phrase, pitch, rate, priority } = {}) => {
      if (phrase) this.speakCallout(phrase, pitch, rate, priority ?? 2);
    });

    bus.on('game:paused', ({ paused } = {}) => {
      try {
        if (paused) window.speechSynthesis?.pause?.();
        else window.speechSynthesis?.resume?.();
      } catch (_) {}
    });

    bus.on(CONST.EVENTS.STATE_CHANGE, ({ state }) => {
      if (state === STATES.PLAYING || state === STATES.CLASH) this._startDrone();
      else this._stopDrone();
    });

    bus.on(CONST.EVENTS.TELEPORT_FLASH, () => {
      this.speakCallout('YELLOW FLASH!', 0.76, 1.15, 1);
    });

    bus.on('special:rasgan_cast', (d) => {
      const isSmall = !!(d?.mini || d?.isSmall);
      this.speakCallout(isSmall ? 'RASGAN!' : 'GREAT RASGAN!', 0.68, 1.04, isSmall ? 2 : 3);
    });

    bus.on('animal:summon', ({ id } = {}) => {
      const map = {
        naag:    { phrase: 'NAAG — ABYSSAL DEVOUR!', sfx: 'naag_bind',     banner: 'SUMMON: NAAG!',    sub: 'ABYSSAL DEVOUR' },
        simha:   { phrase: 'SIMHA ROAR!',            sfx: 'simha_roar',    banner: 'SIMHA ROAR!',      sub: 'KING OF DESTRUCTION' },
        garuda:  { phrase: 'GARUDA — SKY DEVOURER!', sfx: 'garuda_screech',banner: 'GARUDA DIVE!',     sub: 'SKY DEVOURER' },
        vyaghra: { phrase: 'VYAGHRA FANG!',          sfx: 'vyaghra_snarl', banner: 'VYAGHRA RUSH!',    sub: 'RAGNAROK TIGER FANG' }
      };
      const entry = map[String(id || '').toLowerCase()];
      if (entry) {
        this.play(entry.sfx);
        this.speakCallout(entry.phrase, 0.66, 1.05, 2);
      }
    });

    bus.on(CONST.EVENTS.FORM_EVOLVE, (d) => {
      if (d?.stage >= 3) {
        this.speakCallout('ULTIMATE SOVEREIGN FORM!', 0.64, 0.96, 3);
      } else {
        this.speakCallout('AWAKENING — STAGE TWO!', 0.70, 1.02, 3);
      }
    });
  }

  // Brief anime silence dip right before a massive finisher detonation
  silenceDrop(duration = 0.10) {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(0.06, t, 0.015);
    this.master.gain.setTargetAtTime(0.62, t + duration, 0.025);
  }

  _pickVoice() {
    if (this._selectedVoice || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const voices = window.speechSynthesis.getVoices() || [];
      this._selectedVoice =
        voices.find((v) => /en/i.test(v.lang) && /(david|daniel|mark|george|google uk english male|alex)/i.test(v.name)) ||
        voices.find((v) => /en/i.test(v.lang)) ||
        voices[0] ||
        null;
    } catch (_) {}
  }

  setMuted(v) {
    this.muted = !!v;
    if (this.muted) {
      this._stopDrone();
      this._activeVoicePriority = 0;
      this._activeVoiceUntil = 0;
      try {
        window.speechSynthesis?.cancel?.();
      } catch (_) {}
    }
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.58, this.ctx.currentTime, 0.04);
    }
  }

  speakCallout(phrase, pitch = 0.70, rate = 1.06, priority = 2) {
    if (this.muted || !this.voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const now = performance.now();

    if (now < this._activeVoiceUntil && priority < this._activeVoicePriority) return;
    if (now < this._activeVoiceUntil - 350 && priority === this._activeVoicePriority && priority < 3) return;

    try {
      this._pickVoice();
      const synth = window.speechSynthesis;
      synth.cancel();

      const utter = new SpeechSynthesisUtterance(phrase);
      if (this._selectedVoice) utter.voice = this._selectedVoice;
      utter.pitch = Math.max(0.4, Math.min(1.6, pitch));
      utter.rate = Math.max(0.7, Math.min(1.6, rate));
      utter.volume = 0.88;

      const estMs = priority >= 3 ? 2100 : (priority === 2 ? 1350 : 900);
      this._activeVoicePriority = priority;
      this._activeVoiceUntil = now + estMs;

      utter.onend = () => {
        if (performance.now() >= this._activeVoiceUntil - estMs) {
          this._activeVoicePriority = 0;
          this._activeVoiceUntil = 0;
        }
      };
      utter.onerror = () => {
        this._activeVoicePriority = 0;
        this._activeVoiceUntil = 0;
      };

      synth.speak(utter);
    } catch (_) {}
  }

  _ensure() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.58;
      this.master.connect(this.ctx.destination);
    } catch (_) {
      this.ctx = null;
    }
  }

  _gate(id, gap = 0.028) {
    const now = performance.now() / 1000;
    const last = this.lastPlay.get(id) || 0;
    if (now - last < gap) return false;
    this.lastPlay.set(id, now);
    return true;
  }

  tone(freq, dur, type = 'sine', vol = 0.14, slide = 1, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(18, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.025);
  }

  noise(dur = 0.18, vol = 0.18, cutoff = 1200, filterType = 'lowpass', q = 1.0, endFreq = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    if (!this._nbuf) {
      this._nbuf = this.ctx.createBuffer(1, this.ctx.sampleRate * 1.5, this.ctx.sampleRate);
      const data = this._nbuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this._nbuf;
    const f = this.ctx.createBiquadFilter();
    f.type = filterType;
    f.Q.value = q;
    f.frequency.setValueAtTime(cutoff, t);
    if (endFreq !== null) {
      f.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur);
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.025);
  }

  play(id = 'hit') {
    this._ensure();
    if (!this.ctx || this.ctx.state === 'suspended' || this.muted) return;
    if (!this._gate(id, 0.025)) return;

    if (String(id).startsWith('fusion_')) {
      this.tone(140, 0.55, 'sawtooth', 0.24, 2.2);
      this.tone(420, 0.48, 'triangle', 0.18, 0.35, 0.06);
      this.noise(0.50, 0.28, 2200, 'lowpass', 1.4, 220);
      return;
    }

    switch (id) {
      case 'hit':
        this.tone(165, 0.11, 'triangle', 0.24, 0.30);
        this.tone(95, 0.13, 'sine', 0.22, 0.40);
        this.noise(0.06, 0.16, 1100, 'bandpass', 1.4);
        break;
      case 'heavy_hit':
        this.tone(145, 0.18, 'sawtooth', 0.24, 0.25);
        this.tone(85, 0.22, 'sine', 0.30, 0.32);
        this.noise(0.11, 0.22, 1600, 'lowpass', 1.2, 320);
        break;
      case 'player_hit':
      case 'player_damage':
        this.tone(115, 0.19, 'sawtooth', 0.24, 0.42);
        this.noise(0.13, 0.18, 720, 'lowpass');
        break;
      case 'blade_slash':
        this.noise(0.14, 0.20, 3200, 'bandpass', 2.4, 650);
        this.tone(1280, 0.12, 'triangle', 0.10, 0.45);
        this.tone(2420, 0.10, 'sine', 0.06, 0.72);
        break;
      case 'blade_heavy':
        this.noise(0.18, 0.24, 3600, 'bandpass', 2.2, 480);
        this.tone(1480, 0.22, 'triangle', 0.14, 0.42);
        this.tone(2880, 0.18, 'sine', 0.09, 0.65);
        this.tone(110, 0.16, 'sine', 0.20, 0.38);
        break;
      case 'parry':
        this.tone(1680, 0.22, 'triangle', 0.20, 0.92);
        this.tone(2540, 0.26, 'sine', 0.15, 0.96);
        this.tone(3620, 0.18, 'sine', 0.10, 0.95);
        this.noise(0.06, 0.18, 3400, 'highpass');
        break;
      case 'kunai_throw':
        this.noise(0.08, 0.12, 3400, 'bandpass', 3.0, 1400);
        this.tone(1350, 0.07, 'sine', 0.09, 0.48);
        break;
      case 'yellow_flash':
      case 'teleport':
        this.tone(620, 0.14, 'sawtooth', 0.14, 3.2);
        this.tone(2400, 0.16, 'sine', 0.14, 0.22);
        this.noise(0.11, 0.18, 3600, 'bandpass', 2.0, 900);
        break;
      case 'shadow_step':
      case 'air_dash':
        this.noise(0.12, 0.14, 1800, 'bandpass', 1.8, 550);
        this.tone(480, 0.11, 'triangle', 0.12, 1.9);
        break;
      case 'clone_spawn':
      case 'clone_poof':
      case 'kawarimi':
        this.noise(0.20, 0.22, 950, 'lowpass', 1.0, 220);
        this.tone(260, 0.18, 'triangle', 0.16, 0.42);
        break;
      case 'clash_start':
        this.tone(180, 0.45, 'sawtooth', 0.20, 1.8);
        this.noise(0.35, 0.22, 2200, 'bandpass', 2.0, 800);
        break;
      case 'clash_tap':
        this.tone(680, 0.06, 'triangle', 0.12, 1.35);
        break;
      case 'clash_win':
        this.tone(240, 0.55, 'sawtooth', 0.24, 2.5);
        this.tone(520, 0.45, 'sine', 0.18, 1.5, 0.08);
        break;
      case 'clash_lose':
        this.tone(160, 0.45, 'sawtooth', 0.22, 0.35);
        break;
      case 'form_evolve':
      case 'ultimate_awaken':
        this.tone(130, 0.55, 'sawtooth', 0.20, 2.8);
        this.tone(260, 0.50, 'triangle', 0.16, 2.2);
        this.tone(520, 0.45, 'sine', 0.12, 1.8, 0.08);
        this.noise(0.40, 0.22, 2400, 'bandpass', 1.2, 420);
        break;
      case 'great_combo_start':
        this.tone(175, 0.36, 'sawtooth', 0.18, 1.9);
        this.noise(0.22, 0.16, 1600, 'bandpass', 1.5);
        break;
      case 'rasgan_charge':
        this.tone(240, 0.65, 'sine', 0.18, 3.0);
        this.tone(248, 0.65, 'triangle', 0.14, 3.1);
        this.noise(0.60, 0.14, 2600, 'bandpass', 3.5, 4400);
        break;
      case 'great_rasgan_impact':
        this.tone(135, 0.72, 'sine', 0.38, 0.20);
        this.tone(190, 0.48, 'sawtooth', 0.24, 0.25);
        this.noise(0.65, 0.32, 2000, 'lowpass', 1.2, 160);
        this.tone(820, 0.32, 'triangle', 0.12, 0.4);
        break;
      case 'tejas_thunder':
        this.noise(0.08, 0.26, 3600, 'highpass', 1.0);
        this.noise(0.48, 0.26, 900, 'lowpass', 1.0, 140, 0.05);
        this.tone(160, 0.36, 'sawtooth', 0.22, 0.25);
        break;
      case 'naag_hiss':
      case 'naag_bind':
        this.noise(0.42, 0.24, 3800, 'bandpass', 3.2, 2000);
        this.tone(190, 0.26, 'triangle', 0.12, 0.55);
        break;
      case 'garuda_dive':
      case 'garuda_screech':
        this.tone(1850, 0.28, 'sawtooth', 0.16, 0.58);
        this.tone(1920, 0.24, 'triangle', 0.12, 0.62);
        this.noise(0.28, 0.18, 2200, 'bandpass', 1.6, 480);
        break;
      case 'garuda_slam':
        this.tone(110, 0.42, 'sine', 0.32, 0.24);
        this.noise(0.32, 0.28, 1200, 'lowpass', 1.2, 180);
        break;
      case 'vyaghra_rush':
      case 'vyaghra_snarl':
        this.tone(135, 0.32, 'sawtooth', 0.20, 0.55);
        this.noise(0.14, 0.20, 3200, 'bandpass', 2.4, 900);
        break;
      case 'tiger_slash':
        this.noise(0.12, 0.22, 3600, 'bandpass', 2.6, 700);
        this.tone(1520, 0.10, 'triangle', 0.12, 0.42);
        break;
      case 'agni_mouth_fire':
      case 'simha_roar':
        this.tone(118, 0.48, 'sawtooth', 0.24, 0.48);
        this.tone(124, 0.48, 'triangle', 0.18, 0.52);
        this.noise(0.50, 0.28, 750, 'lowpass', 1.3, 220);
        break;
      case 'jal_beam':
      case 'vayu_vortex':
        this.noise(0.42, 0.24, 2200, 'bandpass', 2.5, 620);
        this.tone(480, 0.32, 'sine', 0.14, 1.4);
        break;
      case 'prithvi_clap':
      case 'stone_clap':
        this.tone(82, 0.44, 'sawtooth', 0.30, 0.30);
        this.noise(0.34, 0.26, 520, 'lowpass', 1.0, 120);
        break;
      case 'ui_click':
      case 'ui_confirm':
        this.tone(720, 0.05, 'square', 0.08, 1.2);
        break;
      case 'qte_perfect':
        this.tone(1320, 0.18, 'triangle', 0.16, 1.5);
        this.tone(1980, 0.20, 'sine', 0.12, 1.2, 0.04);
        break;
      case 'round_start':
        this.tone(330, 0.22, 'square', 0.12, 1.4);
        break;
      case 'round_win':
        this.tone(523, 0.15, 'triangle', 0.16, 1.1);
        this.tone(784, 0.26, 'triangle', 0.16, 1.1, 0.12);
        break;
      case 'round_lose':
        this.tone(220, 0.32, 'sawtooth', 0.16, 0.58);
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
    g.gain.exponentialRampToValueAtTime(0.032, c.currentTime + 1.5);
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