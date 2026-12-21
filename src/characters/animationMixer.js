// KAGE FLASH — Procedural + Mixamo-Ready Animation Mixer
// Zero external assets needed: procedural martial arts poses with smooth cross-blending.
// Agar public/animations/ me Mixamo .glb/.fbx mil jayein toh automatically use ho jayenge.

import * as THREE from 'three';
import { bus } from '../core/eventBus.js';

const CLIP_FILES = {
  idle: 'idle.glb',
  run: 'run.glb',
  slash1: 'slash1.glb',
  slash2: 'slash2.glb',
  kick: 'kick.glb',
  uppercut: 'uppercut.glb',
  dive_slam: 'dive_slam.glb',
  hit_react: 'hit_react.glb',
  block: 'block.glb'
};

// Procedural pose library (Euler rotations per body part)
const BASE_POSE = () => ({
  pelvisY: 0.92,
  torsoX: 0,
  torsoY: 0,
  torsoZ: 0,
  headX: 0,
  headY: 0,
  lArmX: 0.15,
  lArmZ: -0.18,
  lElbowX: -0.45,
  rArmX: 0.15,
  rArmZ: 0.18,
  rElbowX: -0.45,
  lHipX: 0,
  lKneeX: 0.15,
  rHipX: 0,
  rKneeX: 0.15,
  weaponX: -0.3
});

const POSES = {
  idle: () => ({ ...BASE_POSE(), torsoX: 0.04, lArmX: 0.18, rArmX: 0.2 }),
  run: (t) => {
    const p = BASE_POSE();
    const s = Math.sin(t * 12);
    p.torsoX = 0.22;
    p.lHipX = s * 0.85;
    p.rHipX = -s * 0.85;
    p.lKneeX = Math.max(0, -Math.cos(t * 12)) * 1.1;
    p.rKneeX = Math.max(0, Math.cos(t * 12)) * 1.1;
    p.lArmX = -s * 0.9;
    p.rArmX = s * 0.9;
    p.lElbowX = -0.8;
    p.rElbowX = -0.8;
    return p;
  },
  jump: () => ({ ...BASE_POSE(), pelvisY: 1.02, torsoX: 0.12, lHipX: -0.6, rHipX: 0.35, lKneeX: 0.9, rKneeX: 0.4 }),
  crouch: () => ({ ...BASE_POSE(), pelvisY: 0.58, torsoX: 0.35, lHipX: -1.0, rHipX: -1.0, lKneeX: 1.5, rKneeX: 1.5, lArmX: 0.5, rArmX: 0.5 }),
  block: () => ({ ...BASE_POSE(), torsoX: 0.15, lArmX: 1.35, lArmZ: -0.45, lElbowX: -1.5, rArmX: 1.35, rArmZ: 0.45, rElbowX: -1.5, lHipX: -0.25, rHipX: 0.25 }),
  punch1: (k) => {
    const p = BASE_POSE();
    const ext = Math.sin(Math.min(1, k) * Math.PI);
    p.torsoY = -0.35 * ext;
    p.rArmX = 1.45 * ext;
    p.rElbowX = -0.15;
    p.lArmX = 0.45;
    p.lElbowX = -1.1;
    return p;
  },
  punch2: (k) => {
    const p = BASE_POSE();
    const ext = Math.sin(Math.min(1, k) * Math.PI);
    p.torsoY = 0.4 * ext;
    p.lArmX = 1.45 * ext;
    p.lElbowX = -0.15;
    p.rArmX = 0.45;
    p.rElbowX = -1.1;
    return p;
  },
  punch3: (k) => {
    const p = BASE_POSE();
    const ext = Math.sin(Math.min(1, k) * Math.PI);
    p.torsoX = 0.35 * ext;
    p.torsoY = 0.25 * ext;
    p.rArmX = 1.5 * ext;
    p.lArmX = 1.5 * ext;
    p.rElbowX = -0.05;
    p.lElbowX = -0.05;
    p.lHipX = -0.35;
    p.rHipX = 0.35;
    return p;
  },
  kick: (k) => {
    const p = BASE_POSE();
    const ext = Math.sin(Math.min(1, k) * Math.PI);
    p.torsoY = -0.6 * ext;
    p.torsoZ = -0.25 * ext;
    p.rHipX = -1.55 * ext;
    p.rKneeX = 0.1;
    p.lArmX = -0.6 * ext;
    p.rArmX = 0.9 * ext;
    return p;
  },
  uppercut: (k) => {
    const p = BASE_POSE();
    const ext = Math.sin(Math.min(1, k) * Math.PI);
    p.pelvisY = 0.92 + 0.22 * ext;
    p.torsoX = -0.25 * ext;
    p.rArmX = -1.6 * ext;
    p.rElbowX = -0.25;
    p.lHipX = 0.4 * ext;
    p.rHipX = -0.5 * ext;
    return p;
  },
  sweep: (k) => {
    const p = BASE_POSE();
    const ext = Math.sin(Math.min(1, k) * Math.PI);
    p.pelvisY = 0.52;
    p.torsoX = 0.55;
    p.rHipX = -1.25 * ext;
    p.rHipZ = 0.8 * ext;
    p.rKneeX = 0.15;
    p.lArmX = 0.9;
    p.rArmX = -0.4;
    return p;
  },
  air_kick: (t) => {
    const p = BASE_POSE();
    p.pelvisY = 1.0;
    p.torsoX = -0.3;
    p.lHipX = -0.9;
    p.rHipX = -1.2 + Math.sin(t * 18) * 0.45;
    p.lKneeX = 0.5;
    p.rKneeX = 0.25;
    return p;
  },
  slash1: (k) => {
    const p = BASE_POSE();
    const sweep = Math.sin(Math.min(1, k) * Math.PI);
    p.torsoY = -0.75 * sweep;
    p.torsoX = 0.2 * sweep;
    p.rArmX = 1.1 * sweep;
    p.rArmZ = 0.85 * sweep;
    p.rElbowX = -0.2;
    p.weaponX = -0.2 - 1.1 * sweep;
    return p;
  },
  slash2: (k) => {
    const p = BASE_POSE();
    const sweep = Math.sin(Math.min(1, k) * Math.PI);
    p.torsoY = 0.8 * sweep;
    p.torsoX = 0.25 * sweep;
    p.rArmX = 1.15 * sweep;
    p.rArmZ = -0.7 * sweep;
    p.rElbowX = -0.2;
    p.weaponX = -0.2 + 0.95 * sweep;
    return p;
  },
  teleport: () => ({ ...BASE_POSE(), pelvisY: 0.84, torsoX: 0.25, rArmX: 1.3, lArmX: 0.9, lHipX: -0.4, rHipX: 0.4 }),
  cast: (k) => {
    const p = BASE_POSE();
    const ext = Math.sin(Math.min(1, k) * Math.PI);
    p.torsoX = -0.2 * ext;
    p.rArmX = 1.4 * ext;
    p.rElbowX = -0.1;
    p.lArmX = 1.2 * ext;
    p.lElbowX = -0.15;
    return p;
  },
  rasgan_charge: (t) => {
    const p = BASE_POSE();
    p.pelvisY = 0.82;
    p.torsoX = 0.18;
    p.rArmX = 0.95;
    p.rArmZ = 0.35;
    p.rElbowX = -1.15;
    p.lArmX = 0.95;
    p.lArmZ = -0.35;
    p.lElbowX = -1.15;
    p.lHipX = -0.35;
    p.rHipX = 0.4;
    return p;
  },
  rasgan_release: (k) => {
    const p = BASE_POSE();
    const ext = Math.sin(Math.min(1, k) * Math.PI);
    p.torsoX = 0.42 * ext;
    p.torsoY = -0.35 * ext;
    p.rArmX = 1.55 * ext;
    p.rElbowX = -0.05;
    p.lHipX = -0.55;
    p.rHipX = 0.55;
    return p;
  },
  dive_slam: () => ({ ...BASE_POSE(), pelvisY: 1.15, torsoX: 0.45, rArmX: -2.4, lArmX: -2.2, lHipX: -0.8, rHipX: -0.6, lKneeX: 1.1, rKneeX: 1.1 }),
  hit_react: (k) => {
    const p = BASE_POSE();
    const push = Math.sin(Math.min(1, k) * Math.PI);
    p.torsoX = -0.55 * push;
    p.headX = -0.45 * push;
    p.lArmX = -0.5 * push;
    p.rArmX = -0.5 * push;
    return p;
  },
  ko: () => ({ ...BASE_POSE(), pelvisY: 0.35, torsoX: 1.15, headX: 0.35, lArmX: -0.8, rArmX: -0.8, lHipX: -0.7, rHipX: -0.6 }),
  victory: (t) => ({ ...BASE_POSE(), pelvisY: 0.94, torsoX: -0.05, rArmX: 2.4 + Math.sin(t * 4) * 0.08, rElbowX: -0.2, lArmX: 0.25 })
};

// Timed one-shot animations: duration (sec)
const ONE_SHOTS = {
  punch1: 0.34,
  punch2: 0.36,
  punch3: 0.44,
  kick: 0.48,
  uppercut: 0.46,
  sweep: 0.46,
  slash1: 0.38,
  slash2: 0.40,
  teleport: 0.22,
  cast: 0.42,
  rasgan_release: 0.55,
  dive_slam: 0.50,
  hit_react: 0.30
};

export class AnimationMixer {
  constructor(rig) {
    this.rig = rig;
    this.current = 'idle';
    this.loop = true;
    this.timer = 0;
    this.duration = 1;
    this.speed = 1;
    this.time = 0;
    this.locked = false;
    this.onComplete = null;

    this._currentPose = BASE_POSE();
    this._targetPose = BASE_POSE();

    // Optional Three.js AnimationMixer for future Mixamo clips
    this.threeMixer = null;
    this.threeClips = new Map();
    this.threeActions = new Map();
    this._usingThree = false;
  }

  // Optional: attach external Mixamo clips when models load later
  registerExternalClip(name, clip) {
    if (!clip || !this.rig?.modelGroup) return;
    if (!this.threeMixer) {
      this.threeMixer = new THREE.AnimationMixer(this.rig.modelGroup);
    }
    this.threeClips.set(name, clip);
    const action = this.threeMixer.clipAction(clip);
    action.enabled = true;
    this.threeActions.set(name, action);
  }

  play(name, opts = {}) {
    if (!POSES[name] && !this.threeClips.has(name)) return false;
    if (this.locked && !opts.force) return false;

    this.current = name;
    this.speed = opts.speed ?? 1;
    this.loop = opts.loop ?? !(name in ONE_SHOTS);
    this.duration = opts.duration ?? ONE_SHOTS[name] ?? 0.4;
    this.timer = 0;
    this.locked = !!opts.lock;
    this.onComplete = opts.onComplete || null;

    // External three clip crossfade if available
    const extAction = this.threeActions.get(name);
    if (extAction) {
      this._usingThree = true;
      for (const [n, act] of this.threeActions) {
        if (n !== name && act.isRunning()) act.fadeOut(0.10);
      }
      extAction.reset().fadeIn(0.10).play();
    } else {
      this._usingThree = false;
    }

    bus.emit('anim:change', { name, rig: this.rig });
    return true;
  }

  stop() {
    this.locked = false;
    this.onComplete = null;
  }

  isPlaying(name) {
    return this.current === name;
  }

  update(dt) {
    this.time += dt;
    this.timer += dt;

    if (this._usingThree && this.threeMixer) {
      this.threeMixer.update(dt * this.speed);
    }

    // One-shot completion
    if (!this.loop && this.timer >= this.duration) {
      const cb = this.onComplete;
      this.locked = false;
      this.onComplete = null;
      cb?.();
      if (!this.locked && this.current !== 'ko') {
        this.play('idle', { force: true });
      }
    }

    // Evaluate target pose
    const fn = POSES[this.current] || POSES.idle;
    let rawPose;
    if (this.current === 'idle' || this.current === 'run' || this.current === 'air_kick' || this.current === 'rasgan_charge' || this.current === 'victory') {
      rawPose = fn(this.time * this.speed);
    } else {
      const k = Math.min(1, this.timer / Math.max(0.01, this.duration));
      rawPose = fn(k);
    }

    // Blend into current pose
    const blend = 1 - Math.exp(-dt * 24 * this.speed);
    for (const key of Object.keys(this._currentPose)) {
      this._currentPose[key] += ((rawPose[key] ?? 0) - this._currentPose[key]) * blend;
    }

    this._applyPose(this._currentPose);
  }

  _applyPose(p) {
    const parts = this.rig?.parts;
    if (!parts) return;

    parts.pelvis.position.y = p.pelvisY;
    parts.torso.rotation.x = p.torsoX;
    parts.torso.rotation.y = p.torsoY;
    parts.torso.rotation.z = p.torsoZ;
    parts.head.rotation.x = p.headX;
    parts.head.rotation.y = p.headY;

    parts.leftArm.shoulder.rotation.x = p.lArmX;
    parts.leftArm.shoulder.rotation.z = p.lArmZ;
    parts.leftArm.elbow.rotation.x = p.lElbowX;

    parts.rightArm.shoulder.rotation.x = p.rArmX;
    parts.rightArm.shoulder.rotation.z = p.rArmZ;
    parts.rightArm.elbow.rotation.x = p.rElbowX;

    parts.leftLeg.hip.rotation.x = p.lHipX;
    parts.leftLeg.knee.rotation.x = p.lKneeX;

    parts.rightLeg.hip.rotation.x = p.rHipX;
    parts.rightLeg.knee.rotation.x = p.rKneeX;

    if (this.rig.weaponGroup) {
      this.rig.weaponGroup.rotation.x = p.weaponX;
    }
  }
}