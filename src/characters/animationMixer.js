// src/characters/animationMixer.js
// KAGE FLASH — Anti-Jitter Animation Mixer (Excludes crouch/jump/block reset, Non-Loop sprint_dash,
// Remaps spin_kick->kick_high & dive_slam/sword_combo->slash, Duration-Synced Lock + warp=false)

import * as THREE from 'three';
import { CLIP_SPEEDS } from './fighterRig.js';

const FBX_ALIAS_MAP = {
  idle: 'idle',
  crouch: 'block',
  block: 'block',
  jump: 'jump',

  walk_forward: 'walk_forward',
  walk_back: 'walk_back',
  run: 'walk_forward',

  punch: 'punch',
  punch1: 'punch',
  punch2: 'punch_cross',
  punch_cross: 'punch_cross',
  punch3: 'slash',
  punch4: 'slash',
  uppercut: 'uppercut',

  slash: 'slash',
  slash1: 'slash',
  slash2: 'slash',
  sword_combo: 'slash',
  dive_slam: 'slash',

  sprint_dash: 'sprint_dash',
  teleport: 'sprint_dash',
  backflip: 'backflip',

  magic_agni: 'magic_agni',
  magic_summon: 'magic_summon',
  magic_area: 'magic_area',
  magic_beam: 'magic_beam',
  cast: 'magic_summon',

  kick: 'kick_high',
  kick_high: 'kick_high',
  kick_low: 'kick_low',
  flying_kick: 'flying_kick',
  air_kick: 'flying_kick',
  spin_kick: 'kick_high',
  back_kick: 'kick_high',
  tornado_kick: 'kick_high',
  sweep: 'kick_low',
  low_sweep: 'kick_low',

  hit: 'hit',
  hit_react: 'hit',
  punch_hit: 'punch_hit',
  kick_hit: 'kick_hit',
  hit_combo: 'hit_combo',
  hit_heavy: 'hit_heavy',

  get_up: 'get_up',
  ko: 'ko_fall',
  ko_fall: 'ko_fall',
  victory: 'victory_pose',
  victory_pose: 'victory_pose'
};

// Block, sprint_dash, crouch, and jump do NOT loop
const LOOP_REPEAT_CLIPS = new Set(['idle', 'walk_forward', 'walk_back']);

const CLIP_FALLBACKS = {
  walk_forward: 'idle',
  walk_back: 'idle',
  jump: 'idle',
  flying_kick: 'kick_high',
  uppercut: 'punch',
  punch_cross: 'punch',
  backflip: 'sprint_dash',
  punch_hit: 'hit',
  kick_hit: 'hit',
  hit_combo: 'hit_heavy',
  get_up: 'idle',
  victory_pose: 'idle'
};

const ACTION_CONFIG = {
  idle:         { duration: 0.0,  lock: false, priority: 0 },
  walk_forward: { duration: 0.0,  lock: false, priority: 0 },
  walk_back:    { duration: 0.0,  lock: false, priority: 0 },
  run:          { duration: 0.0,  lock: false, priority: 0 },
  crouch:       { duration: 0.0,  lock: false, priority: 0 },
  block:        { duration: 0.0,  lock: false, priority: 0 },
  jump:         { duration: 0.55, lock: false, priority: 0 },

  punch:        { duration: 0.39, lock: true,  priority: 1 },
  punch1:       { duration: 0.39, lock: true,  priority: 1 },
  punch2:       { duration: 0.28, lock: true,  priority: 1 },
  punch_cross:  { duration: 0.28, lock: true,  priority: 1 },
  punch3:       { duration: 0.45, lock: true,  priority: 1 },
  uppercut:     { duration: 0.44, lock: true,  priority: 1 },
  slash:        { duration: 0.45, lock: true,  priority: 1 },
  slash1:       { duration: 0.45, lock: true,  priority: 1 },
  slash2:       { duration: 0.45, lock: true,  priority: 1 },
  sword_combo:  { duration: 0.45, lock: true,  priority: 1 },
  dive_slam:    { duration: 0.45, lock: true,  priority: 1 },
  kick:         { duration: 0.60, lock: true,  priority: 1 },
  kick_high:    { duration: 0.60, lock: true,  priority: 1 },
  kick_low:     { duration: 0.45, lock: true,  priority: 1 },
  flying_kick:  { duration: 0.68, lock: true,  priority: 1 },
  air_kick:     { duration: 0.68, lock: true,  priority: 1 },
  spin_kick:    { duration: 0.60, lock: true,  priority: 1 },
  sweep:        { duration: 0.45, lock: true,  priority: 1 },
  teleport:     { duration: 0.25, lock: true,  priority: 2 },

  backflip:     { duration: 0.64, lock: true,  priority: 2 },
  sprint_dash:  { duration: 0.28, lock: true,  priority: 2 },
  magic_summon: { duration: 0.75, lock: true,  priority: 2 },
  magic_area:   { duration: 0.95, lock: true,  priority: 2 },
  magic_beam:   { duration: 0.80, lock: true,  priority: 2 },
  cast:         { duration: 0.75, lock: true,  priority: 2 },
  hit:          { duration: 0.40, lock: true,  priority: 2 },
  hit_react:    { duration: 0.40, lock: true,  priority: 2 },
  punch_hit:    { duration: 0.41, lock: true,  priority: 2 },
  kick_hit:     { duration: 0.45, lock: true,  priority: 2 },
  hit_combo:    { duration: 0.90, lock: true,  priority: 2 },
  hit_heavy:    { duration: 0.50, lock: true,  priority: 2 },
  get_up:       { duration: 0.95, lock: true,  priority: 2 },

  magic_agni:   { duration: 0.70, lock: true,  priority: 3 },
  ko:           { duration: 99.0, lock: true,  priority: 3 },
  ko_fall:      { duration: 99.0, lock: true,  priority: 3 },
  victory:      { duration: 99.0, lock: true,  priority: 3 },
  victory_pose: { duration: 99.0, lock: true,  priority: 3 }
};

const CINEMATIC_HOLD_CLIPS = new Set(['ko', 'ko_fall', 'victory', 'victory_pose']);
const POSE_HOLD_STATES = new Set(['block', 'crouch', 'jump']);

export class AnimationMixer {
  constructor(rig) {
    this.rig = rig;
    this.current = 'idle';
    this.locked = false;
    this._lockTimer = 0;
    this._priority = 0;

    this._fbxActions = {};
    this._activeFBXAction = null;
    this._fbxBound = false;

    if (this.rig) {
      this.rig._animController = this;
      this.rig.onFBXReady?.(() => this._bindFBXActions());
    }
  }

  _bindFBXActions() {
    if (this._fbxBound || !this.rig?.fbxMixer || !this.rig?.fbxClips) return;
    this._fbxBound = true;

    const mixer = this.rig.fbxMixer;
    for (const [name, clip] of Object.entries(this.rig.fbxClips)) {
      const action = mixer.clipAction(clip);
      if (LOOP_REPEAT_CLIPS.has(name)) {
        action.setLoop(THREE.LoopRepeat, Infinity);
      } else {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this._fbxActions[name] = action;
    }

    // Prevent crouch, jump, block, KO, and victory poses from snapping back to idle on finish
    mixer.addEventListener('finished', (e) => {
      const active = this._activeFBXAction || this.rig?._activeClipAction;
      if (e.action !== active) return;
      if (
        CINEMATIC_HOLD_CLIPS.has(this.current) ||
        this.current === 'block' ||
        this.current === 'crouch' ||
        this.current === 'jump' ||
        this.rig?._cinematicLock
      ) {
        return;
      }
      this.locked = false;
      this._lockTimer = 0;
      this._priority = 0;
      this._playFBXClip('idle', 0.1, 1.0);
      this.current = 'idle';
    });

    const startClip = this._resolveFBXKey(this.current) || 'idle';
    this._playFBXClip(startClip, 0.05, 1.0);
  }

  _resolveFBXKey(clipOrAlias) {
    const mapped = FBX_ALIAS_MAP[clipOrAlias] ?? clipOrAlias;
    const candidates = Array.isArray(mapped) ? mapped : [mapped];

    for (const key of candidates) {
      if (this._fbxActions[key]) return key;
    }
    const firstKey = candidates[0];
    const fb = CLIP_FALLBACKS[firstKey];
    if (fb && this._fbxActions[fb]) return fb;
    if (this._fbxActions.slash) return 'slash';
    if (this._fbxActions.idle) return 'idle';
    return null;
  }

  _playFBXClip(clipName, fadeSec = 0.09, timeScale = 1.0) {
    const resolved = this._resolveFBXKey(clipName);
    if (!resolved) return false;

    const nextAction = this._fbxActions[resolved];
    const currentActive = this._activeFBXAction || this.rig?._activeClipAction;
    if (currentActive === nextAction && LOOP_REPEAT_CLIPS.has(resolved)) {
      nextAction.setEffectiveTimeScale(timeScale);
      return true;
    }

    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setEffectiveTimeScale(timeScale);
    nextAction.setEffectiveWeight(1);
    nextAction.play();

    if (currentActive && currentActive !== nextAction) {
      currentActive.crossFadeTo(nextAction, fadeSec, false);
    }
    this._activeFBXAction = nextAction;
    if (this.rig) this.rig._activeClipAction = nextAction;
    return true;
  }

  syncExternalPlay(name, lock = true, duration = null) {
    this.current = name;
    this.locked = !!lock;
    const cfg = ACTION_CONFIG[name];
    this._priority = cfg?.priority ?? (lock ? 2 : 0);
    if (this.locked) {
      const clipObj = this.rig?.fbxClips?.[this._resolveFBXKey(name)];
      const spd = clipObj?.targetSpeed ?? CLIP_SPEEDS[name] ?? 1.0;
      const computed = clipObj?.duration ? (clipObj.duration / Math.max(0.2, spd)) : (cfg?.duration || 0.45);
      this._lockTimer = duration ?? computed;
    } else {
      this._lockTimer = 0;
    }
    this._activeFBXAction = this.rig?._activeClipAction || this._activeFBXAction;
  }

  resetState() {
    this.locked = false;
    this._lockTimer = 0;
    this._priority = 0;
    this.current = 'idle';
    if (this._fbxBound) {
      this._playFBXClip('idle', 0.1, 1.0);
    }
  }

  play(name, opts = {}) {
    if (!name) return;
    if (this.rig?._cinematicLock && !opts.cinematic) return;

    const cfg = ACTION_CONFIG[name] || { duration: 0.35, lock: false, priority: 0 };
    const nextPriority = cfg.priority ?? 0;

    if (this.locked && !opts.force && nextPriority <= this._priority) return;
    if (this.current === 'backflip' && this.locked && (name === 'teleport' || name === 'sprint_dash')) return;
    if (this.current === name && !opts.force && !this.locked) return;

    this.current = name;
    this._priority = nextPriority;
    this.locked = opts.lock !== undefined ? !!opts.lock : !!(cfg.lock);

    const resolvedKey = this._resolveFBXKey(name);
    const clipObj = resolvedKey ? this.rig?.fbxClips?.[resolvedKey] : null;
    const scale = opts.timeScale ?? clipObj?.targetSpeed ?? CLIP_SPEEDS[resolvedKey || name] ?? 1.0;

    if (this.locked) {
      if (CINEMATIC_HOLD_CLIPS.has(name)) {
        this._lockTimer = 99.0;
      } else if (opts.duration !== undefined) {
        this._lockTimer = opts.duration;
      } else if (clipObj?.duration) {
        this._lockTimer = clipObj.duration / Math.max(0.2, scale);
      } else {
        this._lockTimer = (cfg.duration || 0.4) / Math.max(0.2, scale);
      }
    } else {
      this._lockTimer = 0;
    }

    if (this._fbxBound) {
      const isHit = resolvedKey === 'hit' || resolvedKey === 'hit_heavy' || resolvedKey === 'punch_hit' || resolvedKey === 'kick_hit';
      const defaultFade = isHit ? 0.05 : 0.09;
      const played = this._playFBXClip(name, opts.fade ?? defaultFade, scale);
      if (!played) {
        this.locked = false;
        this._lockTimer = 0;
        this._priority = 0;
      }
    }
  }

  update(dt) {
    if (
      this.locked &&
      this._lockTimer > 0 &&
      !CINEMATIC_HOLD_CLIPS.has(this.current) &&
      !POSE_HOLD_STATES.has(this.current) &&
      !this.rig?._cinematicLock
    ) {
      this._lockTimer -= dt;
      if (this._lockTimer <= 0) {
        this.locked = false;
        this._lockTimer = 0;
        this._priority = 0;
        if (this._fbxBound && !LOOP_REPEAT_CLIPS.has(this.current)) {
          this._playFBXClip('idle', 0.1, 1.0);
          this.current = 'idle';
        }
      }
    }

    if (this._fbxBound && this.rig?.fbxMixer) {
      this.rig.fbxMixer.update(dt);
    }
  }
}
