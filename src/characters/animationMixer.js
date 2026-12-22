// KAGE FLASH — Mixamo 28-Clip Animation Mixer, Weighty Pacing & Cinematic Pose Hold
// Maps all 28 Mixamo FBX animations (including jump, flying_kick, spin_kick, uppercut,
// punch_hit, kick_hit, hit_combo, get_up, backflip, tornado_kick, victory_pose),
// preserves victory/KO/cinematic poses during round & match endings, and unlocks cleanly on round reset.

import * as THREE from 'three';

const FBX_ALIAS_MAP = {
  idle: 'idle',
  crouch: 'block',
  jump: 'jump',
  run: 'run',
  block: 'block',

  punch: 'punch',
  punch1: 'punch',
  punch2: 'punch',
  punch3: 'sword_combo',
  punch4: 'sword_combo',
  uppercut: 'uppercut',

  slash: 'slash',
  slash1: 'slash',
  slash2: 'sword_combo',
  sword_combo: 'sword_combo',
  dive_slam: 'dive_slam',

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
  spin_kick: 'spin_kick',
  back_kick: 'spin_kick',
  tornado_kick: 'tornado_kick',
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

const LOOP_REPEAT_CLIPS = new Set(['idle', 'run', 'block', 'sprint_dash']);

const CLIP_FALLBACKS = {
  jump: 'run',
  flying_kick: 'kick_high',
  spin_kick: 'kick_high',
  tornado_kick: 'kick_high',
  uppercut: 'punch',
  backflip: 'sprint_dash',
  punch_hit: 'hit',
  kick_hit: 'hit',
  hit_combo: 'hit_heavy',
  get_up: 'idle',
  victory_pose: 'idle'
};

const DEFAULT_SPEED_MAP = {
  punch: 1.20,
  sword_combo: 1.20,
  uppercut: 1.20,
  slash: 1.25,
  kick_high: 1.25,
  kick_low: 1.25,
  spin_kick: 1.25,
  tornado_kick: 1.25,
  flying_kick: 1.25,
  backflip: 1.30,
  jump: 1.10,
  hit: 1.35,
  punch_hit: 1.30,
  kick_hit: 1.30,
  hit_combo: 0.90,
  hit_heavy: 1.15,
  get_up: 1.15,
  victory_pose: 1.0
};

const ACTION_CONFIG = {
  jump:         { duration: 0.55, lock: false },
  punch:        { duration: 0.36, lock: true },
  punch1:       { duration: 0.36, lock: true },
  punch2:       { duration: 0.36, lock: true },
  punch3:       { duration: 0.42, lock: true },
  uppercut:     { duration: 0.40, lock: true },
  slash:        { duration: 0.36, lock: true },
  slash1:       { duration: 0.36, lock: true },
  slash2:       { duration: 0.42, lock: true },
  sword_combo:  { duration: 0.46, lock: true },
  dive_slam:    { duration: 0.48, lock: true },
  sprint_dash:  { duration: 0.24, lock: true },
  backflip:     { duration: 0.42, lock: true },
  magic_agni:   { duration: 0.48, lock: true },
  magic_summon: { duration: 0.52, lock: true },
  magic_area:   { duration: 0.48, lock: true },
  magic_beam:   { duration: 0.48, lock: true },
  kick:         { duration: 0.38, lock: true },
  kick_high:    { duration: 0.38, lock: true },
  kick_low:     { duration: 0.36, lock: true },
  flying_kick:  { duration: 0.42, lock: true },
  air_kick:     { duration: 0.42, lock: true },
  spin_kick:    { duration: 0.42, lock: true },
  tornado_kick: { duration: 0.46, lock: true },
  sweep:        { duration: 0.36, lock: true },
  teleport:     { duration: 0.20, lock: true },
  cast:         { duration: 0.42, lock: true },
  hit:          { duration: 0.28, lock: true },
  hit_react:    { duration: 0.28, lock: true },
  punch_hit:    { duration: 0.28, lock: true },
  kick_hit:     { duration: 0.32, lock: true },
  hit_combo:    { duration: 0.85, lock: true },
  hit_heavy:    { duration: 0.46, lock: true },
  get_up:       { duration: 0.65, lock: true },
  ko:           { duration: 99.0, lock: true },
  ko_fall:      { duration: 99.0, lock: true },
  victory:      { duration: 99.0, lock: true },
  victory_pose: { duration: 99.0, lock: true }
};

const CINEMATIC_HOLD_CLIPS = new Set(['ko', 'ko_fall', 'victory', 'victory_pose']);

export class AnimationMixer {
  constructor(rig) {
    this.rig = rig;
    this.current = 'idle';
    this.locked = false;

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

    mixer.addEventListener('finished', (e) => {
      const active = this._activeFBXAction || this.rig?._activeClipAction;
      if (e.action !== active) return;
      if (CINEMATIC_HOLD_CLIPS.has(this.current) || this.rig?._cinematicLock) {
        return;
      }
      this.locked = false;
      this._playFBXClip('idle', 0.1, 1.0);
      this.current = 'idle';
    });

    const startClip = FBX_ALIAS_MAP[this.current] || 'idle';
    this._playFBXClip(startClip, 0.05, 1.0);
  }

  _resolveFBXKey(clipName) {
    if (this._fbxActions[clipName]) return clipName;
    const fb = CLIP_FALLBACKS[clipName];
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
      currentActive.crossFadeTo(nextAction, fadeSec, true);
    }
    this._activeFBXAction = nextAction;
    if (this.rig) this.rig._activeClipAction = nextAction;
    return true;
  }

  syncExternalPlay(name, lock = true) {
    this.current = name;
    this.locked = !!lock;
    this._activeFBXAction = this.rig?._activeClipAction || this._activeFBXAction;
  }

  resetState() {
    this.locked = false;
    this.current = 'idle';
    if (this._fbxBound) {
      this._playFBXClip('idle', 0.1, 1.0);
    }
  }

  play(name, opts = {}) {
    if (!name) return;
    if (this.rig?._cinematicLock && !opts.cinematic) return;
    // Prevent generic teleport/dash call from interrupting an active backflip dodge
    if (this.current === 'backflip' && this.locked && (name === 'teleport' || name === 'sprint_dash')) return;
    if (this.locked && !opts.force) return;
    if (this.current === name && !opts.force) return;

    this.current = name;
    const cfg = ACTION_CONFIG[name];
    this.locked = opts.lock !== undefined ? !!opts.lock : !!(cfg?.lock);

    if (this._fbxBound) {
      const fbxKey = FBX_ALIAS_MAP[name] || 'idle';
      const isHit = fbxKey === 'hit' || fbxKey === 'hit_heavy' || fbxKey === 'punch_hit' || fbxKey === 'kick_hit';
      const defaultFade = isHit ? 0.05 : 0.09;
      const defaultScale = DEFAULT_SPEED_MAP[fbxKey] ?? 1.0;
      this._playFBXClip(fbxKey, opts.fade ?? defaultFade, opts.timeScale ?? defaultScale);
    }
  }

  update(dt) {
    if (this._fbxBound && this.rig?.fbxMixer) {
      this.rig.fbxMixer.update(dt);
    }
  }
}
