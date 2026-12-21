// KAGE FLASH — Shadow Fight 2 Eye-Level 2.5D Duel Camera
// Eye-level horizontal framing (flat floor silhouette line), smooth midpoint tracking,
// dynamic distance & combo zoom, subtle impact shake, and 35° cinematic finisher/clash tilt.

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { cameraShake } from './cameraShake.js';
import { stateMachine, STATES } from '../core/stateMachine.js';

export class CameraRig {
  constructor() {
    this.camera = null;
    this.arenaRef = null;
    this.playerRef = null;
    this.enemiesRef = null;

    this.mode = 'title'; // 'title' | 'duel' | 'finisher' | 'clash'
    this.finisherTimer = 0;
    this.finisherDuration = 1.4;
    this.finisherTiltTarget = 0;
    this.finisherTarget = new THREE.Vector3();
    this.clashTimer = 0;

    // Shadow Fight 2 eye-level constants
    this.EYE_HEIGHT = 1.65;
    this.LOOK_HEIGHT = 1.52;
    this.DUEL_DIST_MIN = 7.4;
    this.DUEL_DIST_MAX = 11.8;
    this.DUEL_FOV = 42;

    this.lookAt = new THREE.Vector3(0, this.LOOK_HEIGHT, 0);
    this.currentDist = 9.0;
    this.currentFov = this.DUEL_FOV;
    this.currentTilt = 0;
    this.comboZoom = 0; // Dynamic punch-in on hits/combos

    this._tmpPos = new THREE.Vector3();
    this._tmpTarget = new THREE.Vector3();
    this._tmpLook = new THREE.Vector3();
    this._initialized = false;
  }

  init(camera) {
    if (this._initialized) return;
    this._initialized = true;
    this.camera = camera;
    this.camera.fov = this.DUEL_FOV;
    this.camera.position.set(0, this.EYE_HEIGHT, this.currentDist);
    this.camera.lookAt(0, this.LOOK_HEIGHT, 0);
    this.camera.updateProjectionMatrix();

    const E = CONST.EVENTS;
    bus.on(E.HIT_LANDED, (d) => {
      this.comboZoom = Math.min(1.15, this.comboZoom + (d?.heavy ? 0.65 : 0.35));
    });
    bus.on(E.GREAT_STEP, (d) => {
      this.comboZoom = Math.min(1.35, this.comboZoom + (d?.heavy ? 0.75 : 0.4));
    });
    bus.on(E.TELEPORT_FLASH, () => {
      this.comboZoom = Math.min(1.0, this.comboZoom + 0.35);
    });
    bus.on(E.GREAT_START, () => this.triggerFinisher(1.6, 22));
    bus.on(E.GREAT_END, () => this.endFinisher());
    bus.on(E.CLASH_START, (d) => this.triggerClash(d?.pos, 2.4));
    bus.on(E.CLASH_END, () => this.endFinisher());
    bus.on('finisher:impact', (d) => this.triggerFinisher(1.15, 35, d?.pos));
    bus.on(E.FORM_EVOLVE, () => this.triggerFinisher(1.2, 18));
    bus.on(E.STATE_CHANGE, ({ state }) => {
      if (state === STATES.TITLE) this.mode = 'title';
      else if (state === STATES.PLAYING || state === STATES.DOJO) this.mode = 'duel';
    });
  }

  setEntities(playerRef, enemiesRef) {
    this.playerRef = playerRef;
    this.enemiesRef = enemiesRef;
  }

  triggerFinisher(duration = 1.4, tiltDeg = 35, focusPos = null) {
    this.mode = 'finisher';
    this.finisherTimer = duration;
    this.finisherDuration = duration;
    this.finisherTiltTarget = THREE.MathUtils.degToRad(tiltDeg);
    if (focusPos) {
      this.finisherTarget.copy(focusPos);
    } else if (this.playerRef) {
      this.finisherTarget.copy(this.playerRef.position);
    }
  }

  endFinisher() {
    this.finisherTimer = 0;
    this.mode = stateMachine.is(STATES.PLAYING, STATES.DOJO) ? 'duel' : 'title';
  }

  triggerClash(pos, duration = 2.4) {
    this.mode = 'clash';
    this.clashTimer = duration;
    this.finisherTarget.copy(pos || new THREE.Vector3(CONST.ARENA?.CLASH_CENTER_X || 0, 1.35, 0));
  }

  _getDuelFocus(outPos, outLook) {
    const startX = CONST.ARENA?.PLAYER_START_X ?? -3.5;
    const pPos = this.playerRef?.position || new THREE.Vector3(startX, 0, 0);
    const aliveEnemies = (this.enemiesRef || []).filter((e) => e && e.alive !== false);

    // Slight vertical follow only when fighters jump high, keeping floor flat at bottom
    let maxY = pPos.y || 0;

    if (aliveEnemies.length === 0) {
      const lookY = this.LOOK_HEIGHT + Math.max(0, maxY * 0.25);
      outLook.set(pPos.x, lookY, 0);
      outPos.copy(outLook);
      return 3.5;
    }

    let minX = pPos.x;
    let maxX = pPos.x;
    let sumZ = pPos.z || 0;

    for (const e of aliveEnemies) {
      minX = Math.min(minX, e.position.x);
      maxX = Math.max(maxX, e.position.x);
      sumZ += e.position.z || 0;
      maxY = Math.max(maxY, e.position.y || 0);
    }

    const avgZ = sumZ / (1 + aliveEnemies.length);
    const midX = (minX + maxX) * 0.5;
    const lookY = this.LOOK_HEIGHT + Math.min(0.65, maxY * 0.22);

    outLook.set(midX, lookY, avgZ * 0.35);
    outPos.copy(outLook);
    return maxX - minX;
  }

  update(rawDt) {
    if (!this.camera) return;
    cameraShake.update(rawDt);

    // Decay combo punch-in smoothly
    if (this.comboZoom > 0) {
      this.comboZoom = Math.max(0, this.comboZoom - rawDt * 1.45);
    }

    const cam = this.camera;
    const C = CONST.CAMERA || {};
    let targetDist = this.DUEL_DIST_MIN;
    let targetFov = this.DUEL_FOV;
    let targetTilt = 0;

    if (this.mode === 'title' || stateMachine.is(STATES.TITLE, STATES.VS_LOADOUT, STATES.MATCH_END)) {
      // Slow horizontal SF2 silhouette showcase pan across the dojo
      const t = performance.now() * 0.00022;
      this._tmpLook.set(Math.sin(t) * 1.6, this.LOOK_HEIGHT + 0.15, -2.5);
      this._tmpPos.set(Math.sin(t) * 3.8, this.EYE_HEIGHT + 0.1, 10.6 + Math.cos(t) * 0.7);
      targetFov = 42;
      targetTilt = 0;
    } else if (this.mode === 'clash') {
      this.clashTimer -= rawDt;
      if (this.clashTimer <= 0) this.endFinisher();
      const p = this.finisherTarget;
      this._tmpLook.set(p.x, 1.42, p.z);
      this._tmpPos.set(p.x, 1.62, p.z + 6.4);
      targetDist = 6.4;
      targetFov = C.FOV_FINISHER || 48;
      targetTilt = THREE.MathUtils.degToRad(10);
    } else if (this.mode === 'finisher') {
      this.finisherTimer -= rawDt;
      if (this.finisherTimer <= 0) this.endFinisher();
      const k = Math.max(0, this.finisherTimer / (this.finisherDuration || 1.4));
      const p = this.finisherTarget;
      this._getDuelFocus(this._tmpTarget, this._tmpLook);
      if (p.lengthSq() > 0.01) this._tmpLook.lerp(p, 0.72);
      this._tmpLook.y = 1.48;

      const sideAngle = 0.42 * (1 - k * 0.35);
      const dist = (C.DIST_ZOOM_MIN || 5.8) + k * 0.85;
      this._tmpPos.set(
        this._tmpLook.x + Math.sin(sideAngle) * dist * 0.45,
        this.EYE_HEIGHT - 0.08,
        this._tmpLook.z + Math.cos(sideAngle) * dist
      );
      targetFov = (C.FOV_FINISHER || 48) + k * 3.5;
      targetTilt = (this.finisherTiltTarget || THREE.MathUtils.degToRad(35)) * (0.5 + 0.5 * (1 - k * 0.35));
      targetDist = dist;
    } else {
      // TRUE SHADOW FIGHT 2 EYE-LEVEL 2.5D SIDE CAMERA
      const spanX = this._getDuelFocus(this._tmpTarget, this._tmpLook);
      const aliveCount = (this.enemiesRef || []).filter((e) => e && e.alive !== false).length;
      const crowdPad = aliveCount > 1 ? 1.25 : 0;

      const spanNorm = THREE.MathUtils.clamp((spanX - 2.2) / 9.5, 0, 1);
      const baseDist = THREE.MathUtils.lerp(this.DUEL_DIST_MIN, this.DUEL_DIST_MAX, spanNorm) + crowdPad;
      targetDist = Math.max(5.9, baseDist - this.comboZoom);

      // Keep camera & lookAt horizontally level so floor is a crisp flat silhouette line
      const eyeY = this.EYE_HEIGHT + (this._tmpLook.y - this.LOOK_HEIGHT) * 0.75;
      this._tmpPos.set(
        this._tmpLook.x,
        eyeY,
        this._tmpLook.z + targetDist
      );
      targetFov = this.DUEL_FOV - this.comboZoom * 2.0;
      targetTilt = 0;
    }

    // Smooth exponential damping
    const posK = 1 - Math.exp(-rawDt * 9.0);
    const distK = 1 - Math.exp(-rawDt * 6.5);
    this.currentDist += (targetDist - this.currentDist) * distK;
    this.currentFov += (targetFov - this.currentFov) * Math.min(1, rawDt * 8.5);
    this.currentTilt += (targetTilt - this.currentTilt) * Math.min(1, rawDt * 7.5);

    cam.position.lerp(this._tmpPos, posK);
    this.lookAt.lerp(this._tmpLook, posK);

    // Non-destructive trauma shake offset
    cam.position.x += cameraShake.offset.x;
    cam.position.y += cameraShake.offset.y;
    cam.position.z += cameraShake.offset.z;

    cam.lookAt(this.lookAt);

    const totalRoll = cameraShake.offset.roll + this.currentTilt;
    if (Math.abs(totalRoll) > 0.0004) {
      cam.rotateZ(totalRoll);
    }

    if (Math.abs(cam.fov - this.currentFov) > 0.02) {
      cam.fov = this.currentFov;
      cam.updateProjectionMatrix();
    }
  }
}

export const cameraRig = new CameraRig();