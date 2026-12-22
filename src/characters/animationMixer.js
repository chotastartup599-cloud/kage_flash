// KAGE FLASH — Mixamo FBX + Procedural Martial Arts Animation Mixer
// Snappy 1.75x playback for kick_high / kick_low, 1.65x for punch / slash,
// and 0.06s snappy crossFadeTo for hit reactions.

import * as THREE from 'three';

const FBX_ALIAS_MAP = {
  idle: 'idle',
  crouch: 'block',
  jump: 'run',
  run: 'run',
  block: 'block',
  punch: 'punch',
  punch1: 'punch',
  punch2: 'punch',
  punch3: 'slash',
  punch4: 'slash',
  slash: 'slash',
  slash1: 'slash',
  slash2: 'slash',
  cast: 'slash',
  teleport: 'run',
  kick: 'kick_high',
  kick_high: 'kick_high',
  air_kick: 'kick_high',
  uppercut: 'punch',
  kick_low: 'kick_low',
  sweep: 'kick_low',
  low_sweep: 'kick_low',
  hit: 'hit',
  hit_react: 'hit',
  ko: 'hit'
};

const LOOP_REPEAT_CLIPS = new Set(['idle', 'run', 'block']);

const DEFAULT_SPEED_MAP = {
  kick_high: 1.75,
  kick_low: 1.75,
  punch: 1.65,
  slash: 1.65
};

const ZERO_POSE = {
  pelvisY: 0.91,
  pelvisRotX: 0,
  pelvisRotY: 0,
  pelvisRotZ: 0,
  torsoRotX: 0,
  torsoRotY: 0,
  torsoRotZ: 0,
  headRotX: 0,
  headRotY: 0,
  lArm: [0, 0, 0],
  lElbow: 0,
  rArm: [0, 0, 0],
  rElbow: 0,
  lLeg: [0, 0, 0],
  lKnee: 0,
  rLeg: [0, 0, 0],
  rKnee: 0
};

const ACTION_CONFIG = {
  punch:     { duration: 0.22, speed: 30, lock: true },
  punch1:    { duration: 0.22, speed: 30, lock: true },
  punch2:    { duration: 0.22, speed: 30, lock: true },
  punch3:    { duration: 0.26, speed: 28, lock: true },
  slash:     { duration: 0.25, speed: 28, lock: true },
  slash1:    { duration: 0.25, speed: 28, lock: true },
  slash2:    { duration: 0.26, speed: 28, lock: true },
  kick:      { duration: 0.28, speed: 30, lock: true },
  kick_high: { duration: 0.28, speed: 30, lock: true },
  kick_low:  { duration: 0.26, speed: 30, lock: true },
  air_kick:  { duration: 0.28, speed: 30, lock: true },
  uppercut:  { duration: 0.24, speed: 28, lock: true },
  sweep:     { duration: 0.26, speed: 30, lock: true },
  teleport:  { duration: 0.18, speed: 32, lock: true },
  cast:      { duration: 0.34, speed: 22, lock: true },
  hit:       { duration: 0.26, speed: 28, lock: true },
  hit_react: { duration: 0.26, speed: 28, lock: true },
  ko:        { duration: 99.0, speed: 10, lock: true }
};

export class AnimationMixer {
  constructor(rig) {
    this.rig = rig;
    this.current = 'idle';
    this.locked = false;

    this._fbxActions = {};
    this._activeFBXAction = null;
    this._fbxBound = false;

    this._elapsed = 0;
    this._clipElapsed = 0;
    this._clipDuration = 0;
    this._blendSpeed = 14;
    this._pose = { ...ZERO_POSE, lArm: [0,0,0], rArm: [0,0,0], lLeg: [0,0,0], rLeg: [0,0,0] };

    this.rig?.onFBXReady?.(() => this._bindFBXActions());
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
      if (e.action === this._activeFBXAction && this.current !== 'ko') {
        this.locked = false;
        this._playFBXClip('idle', 0.1, 1.0);
        this.current = 'idle';
      }
    });

    const startClip = FBX_ALIAS_MAP[this.current] || 'idle';
    this._playFBXClip(startClip, 0.05, 1.0);
  }

  _playFBXClip(clipName, fadeSec = 0.12, timeScale = 1.0) {
    const resolved = this._fbxActions[clipName] ? clipName : (this._fbxActions.idle ? 'idle' : null);
    if (!resolved) return false;

    const nextAction = this._fbxActions[resolved];
    if (this._activeFBXAction === nextAction && LOOP_REPEAT_CLIPS.has(resolved)) {
      nextAction.setEffectiveTimeScale(timeScale);
      return true;
    }

    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setEffectiveTimeScale(timeScale);
    nextAction.setEffectiveWeight(1);
    nextAction.play();

    if (this._activeFBXAction && this._activeFBXAction !== nextAction) {
      this._activeFBXAction.crossFadeTo(nextAction, fadeSec, true);
    }
    this._activeFBXAction = nextAction;
    return true;
  }

  play(name, opts = {}) {
    if (!name) return;
    if (this.locked && !opts.force) return;
    if (this.current === name && !opts.force) return;

    this.current = name;
    this._clipElapsed = 0;

    const cfg = ACTION_CONFIG[name];
    if (cfg) {
      this._clipDuration = opts.duration || cfg.duration;
      this._blendSpeed = cfg.speed;
      this.locked = opts.lock !== undefined ? !!opts.lock : !!cfg.lock;
    } else {
      this._clipDuration = 0;
      this._blendSpeed = 14;
      this.locked = !!opts.lock;
    }

    if (this._fbxBound) {
      const fbxKey = FBX_ALIAS_MAP[name] || 'idle';
      const defaultFade = fbxKey === 'hit' ? 0.06 : 0.09;
      const defaultScale = DEFAULT_SPEED_MAP[fbxKey] ?? 1.0;
      this._playFBXClip(fbxKey, opts.fade ?? defaultFade, opts.timeScale ?? defaultScale);
    }
  }

  _sampleProceduralTarget(t, clipT, dur) {
    const p = { ...ZERO_POSE, lArm: [0,0,0], rArm: [0,0,0], lLeg: [0,0,0], rLeg: [0,0,0] };
    const k = dur > 0 ? Math.min(1, clipT / dur) : 0;
    const snap = Math.sin(Math.min(1, k * 1.15) * Math.PI);

    switch (this.current) {
      case 'run': {
        const c = t * 13.5;
        const s = Math.sin(c);
        p.pelvisY = 0.84 + Math.abs(Math.cos(c)) * 0.05;
        p.torsoRotX = 0.45;
        p.lArm = [0.85 - s * 0.15, 0.15, -0.22];
        p.rArm = [0.92 + s * 0.15, -0.2, 0.26];
        p.lLeg = [s * 0.85 - 0.1, 0, -0.04];
        p.lKnee = Math.max(0.15, -s * 0.9 + 0.45);
        p.rLeg = [-s * 0.85 - 0.1, 0, 0.04];
        p.rKnee = Math.max(0.15, s * 0.9 + 0.45);
        break;
      }
      case 'block': {
        p.pelvisY = 0.82;
        p.torsoRotX = 0.18;
        p.lArm = [-1.25, 0.55, 0.25];
        p.lElbow = -1.45;
        p.rArm = [-1.15, -0.5, -0.2];
        p.rElbow = -1.35;
        p.lLeg = [-0.48, 0.1, -0.1];
        p.lKnee = 0.68;
        p.rLeg = [0.42, -0.1, 0.1];
        p.rKnee = 0.62;
        break;
      }
      case 'kick':
      case 'kick_high':
      case 'air_kick': {
        p.pelvisY = 0.88;
        p.pelvisRotY = -0.85 * snap;
        p.torsoRotX = -0.45 * snap;
        p.torsoRotZ = -0.4 * snap;
        p.lLeg = [-0.2, 0.1, -0.08];
        p.lKnee = 0.42;
        p.rLeg = [-1.85 * snap, -0.2, 0.45 * snap];
        p.rKnee = 0.12 + (1 - snap) * 0.8;
        break;
      }
      case 'sweep':
      case 'kick_low': {
        p.pelvisY = 0.54;
        p.pelvisRotY = -1.3 * snap;
        p.torsoRotX = -0.2 * snap + 0.25;
        p.lLeg = [-1.05, 0.1, -0.1];
        p.lKnee = 1.65;
        p.rLeg = [-1.38 * snap - 0.15, 0.4 * snap, 0.5 * snap];
        p.rKnee = 0.1;
        break;
      }
      case 'punch':
      case 'punch1':
      case 'punch2':
      case 'slash':
      case 'slash1':
      case 'slash2': {
        p.pelvisY = 0.85;
        p.torsoRotY = 0.4 - snap * 1.2;
        p.rArm = [0.2 - snap * 1.65, -0.3 + snap * 0.8, 0.2];
        p.rElbow = -0.9 + snap * 0.7;
        p.lLeg = [-0.5, 0.1, -0.08];
        p.lKnee = 0.62;
        p.rLeg = [0.45, -0.1, 0.08];
        p.rKnee = 0.48;
        break;
      }
      case 'hit':
      case 'hit_react': {
        p.pelvisY = 0.85;
        p.torsoRotX = -0.48 * snap;
        p.headRotX = -0.38 * snap;
        p.lLeg = [-0.38, 0, -0.06];
        p.lKnee = 0.54;
        p.rLeg = [0.45, 0, 0.06];
        p.rKnee = 0.48;
        break;
      }
      default: {
        const b = Math.sin(t * 2.6);
        p.pelvisY = 0.85 + b * 0.015;
        p.pelvisRotY = -0.36;
        p.torsoRotX = 0.14 + b * 0.02;
        p.torsoRotY = 0.26;
        p.lArm = [-0.88, 0.22, -0.18];
        p.lElbow = -1.15;
        p.rArm = [0.34, -0.22, 0.24];
        p.rElbow = -0.95;
        p.lLeg = [-0.44, 0.12, -0.08];
        p.lKnee = 0.60;
        p.rLeg = [0.38, -0.12, 0.08];
        p.rKnee = 0.54;
      }
    }
    return p;
  }

  update(dt) {
    if (!this.rig) return;

    if (this._fbxBound && this.rig.fbxMixer) {
      this.rig.fbxMixer.update(dt);
      return;
    }

    if (!this.rig.parts) return;
    this._elapsed += dt;
    this._clipElapsed += dt;

    if (this._clipDuration > 0 && this._clipElapsed >= this._clipDuration && this.current !== 'ko') {
      this.locked = false;
      this.current = 'idle';
      this._clipDuration = 0;
      this._blendSpeed = 12;
    }

    const target = this._sampleProceduralTarget(this._elapsed, this._clipElapsed, this._clipDuration);
    const alpha = 1 - Math.exp(-this._blendSpeed * dt);
    const lerp = THREE.MathUtils.lerp;

    const cur = this._pose;
    cur.pelvisY = lerp(cur.pelvisY, target.pelvisY, alpha);
    cur.pelvisRotX = lerp(cur.pelvisRotX, target.pelvisRotX, alpha);
    cur.pelvisRotY = lerp(cur.pelvisRotY, target.pelvisRotY, alpha);
    cur.pelvisRotZ = lerp(cur.pelvisRotZ, target.pelvisRotZ, alpha);
    cur.torsoRotX = lerp(cur.torsoRotX, target.torsoRotX, alpha);
    cur.torsoRotY = lerp(cur.torsoRotY, target.torsoRotY, alpha);
    cur.torsoRotZ = lerp(cur.torsoRotZ, target.torsoRotZ, alpha);
    cur.headRotX = lerp(cur.headRotX, target.headRotX, alpha);
    cur.headRotY = lerp(cur.headRotY, target.headRotY, alpha);

    for (let i = 0; i < 3; i++) {
      cur.lArm[i] = lerp(cur.lArm[i], target.lArm[i], alpha);
      cur.rArm[i] = lerp(cur.rArm[i], target.rArm[i], alpha);
      cur.lLeg[i] = lerp(cur.lLeg[i], target.lLeg[i], alpha);
      cur.rLeg[i] = lerp(cur.rLeg[i], target.rLeg[i], alpha);
    }
    cur.lElbow = lerp(cur.lElbow, target.lElbow, alpha);
    cur.rElbow = lerp(cur.rElbow, target.rElbow, alpha);
    cur.lKnee = lerp(cur.lKnee, target.lKnee, alpha);
    cur.rKnee = lerp(cur.rKnee, target.rKnee, alpha);

    const { pelvis, torso, head, leftArm, rightArm, leftLeg, rightLeg } = this.rig.parts;
    if (pelvis) {
      pelvis.position.y = cur.pelvisY;
      pelvis.rotation.set(cur.pelvisRotX, cur.pelvisRotY, cur.pelvisRotZ);
    }
    if (torso) torso.rotation.set(cur.torsoRotX, cur.torsoRotY, cur.torsoRotZ);
    if (head) head.rotation.set(cur.headRotX, cur.headRotY, 0);
    if (leftArm) {
      leftArm.shoulder.rotation.set(cur.lArm[0], cur.lArm[1], cur.lArm[2]);
      leftArm.elbow.rotation.x = cur.lElbow;
    }
    if (rightArm) {
      rightArm.shoulder.rotation.set(cur.rArm[0], cur.rArm[1], cur.rArm[2]);
      rightArm.elbow.rotation.x = cur.rElbow;
    }
    if (leftLeg) {
      leftLeg.hip.rotation.set(cur.lLeg[0], cur.lLeg[1], cur.lLeg[2]);
      leftLeg.knee.rotation.x = cur.lKnee;
    }
    if (rightLeg) {
      rightLeg.hip.rotation.set(cur.rLeg[0], cur.rLeg[1], cur.rLeg[2]);
      rightLeg.knee.rotation.x = cur.rKnee;
    }
  }
}