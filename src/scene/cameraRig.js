// KAGE FLASH — 2.5D Side-Lock Duel Camera (Hybrid Cinematic)
// Normal duel me side angle + auto zoom; Finisher/Clash me 35° tilt + FOV punch.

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

    this.mode = 'title';         // 'title' | 'duel' | 'finisher' | 'clash'
    this.finisherTimer = 0;
    this.finisherTarget = new THREE.Vector3();
    this.clashTimer = 0;

    this.lookAt = new THREE.Vector3(0, CONST.CAMERA.LOOK_AT_Y, 0);
    this.currentDist = CONST.CAMERA.DIST_BASE;
    this.currentFov = CONST.CAMERA.FOV_BASE;
    this.currentTilt = 0;

    this._tmpPos = new THREE.Vector3();
    this._tmpTarget = new THREE.Vector3();
    this._tmpLook = new THREE.Vector3();
    this._initialized = false;
  }

  init(camera) {
    if (this._initialized) return;
    this._initialized = true;
    this.camera = camera;

    const E = CONST.EVENTS;
    bus.on(E.GREAT_START, () => this.triggerFinisher(1.6, 22));
    bus.on(E.GREAT_END, () => this.endFinisher());
    bus.on(E.CLASH_START, (d) => this.triggerClash(d?.pos, 2.4));
    bus.on(E.CLASH_END, () => this.endFinisher());
    bus.on('finisher:impact', (d) => this.triggerFinisher(1.1, 35, d?.pos));
    bus.on(E.FORM_EVOLVE, () => this.triggerFinisher(1.2, 18));
    bus.on(CONST.EVENTS.STATE_CHANGE, ({ state }) => {
      if (state === STATES.TITLE) this.mode = 'title';
      else if (state === STATES.PLAYING) this.mode = 'duel';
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
    if (focusPos) this.finisherTarget.copy(focusPos);
  }

  endFinisher() {
    this.finisherTimer = 0;
    this.mode = stateMachine.is(STATES.PLAYING) ? 'duel' : 'title';
  }

  triggerClash(pos, duration = 2.4) {
    this.mode = 'clash';
    this.clashTimer = duration;
    this.finisherTarget.copy(pos || new THREE.Vector3(CONST.ARENA.CLASH_CENTER_X, 1.2, 0));
  }

  _getDuelFocus(outPos, outLook) {
    const pPos = this.playerRef?.position || new THREE.Vector3(CONST.ARENA.PLAYER_START_X, 0, 0);
    const aliveEnemies = (this.enemiesRef || []).filter((e) => e && e.alive !== false);

    if (aliveEnemies.length === 0) {
      outLook.set(pPos.x, CONST.CAMERA.LOOK_AT_Y, 0);
      outPos.copy(outLook);
      return 5;
    }

    if (aliveEnemies.length === 1) {
      const ePos = aliveEnemies[0].position;
      const midX = (pPos.x + ePos.x) * 0.5;
      const midZ = ((pPos.z || 0) + (ePos.z || 0)) * 0.5;
      outLook.set(midX, CONST.CAMERA.LOOK_AT_Y, midZ);
      outPos.copy(outLook);
      return Math.abs(ePos.x - pPos.x);
    }

    // 1v2: frame player + closest enemy + keep second in view
    let minX = pPos.x, maxX = pPos.x, sumZ = pPos.z || 0;
    for (const e of aliveEnemies) {
      minX = Math.min(minX, e.position.x);
      maxX = Math.max(maxX, e.position.x);
      sumZ += e.position.z || 0;
    }
    const avgZ = sumZ / (1 + aliveEnemies.length);
    const midX = (minX + maxX) * 0.5;
    outLook.set(midX, CONST.CAMERA.LOOK_AT_Y, avgZ * 0.5);
    outPos.copy(outLook);
    return maxX - minX;
  }

  update(rawDt) {
    if (!this.camera) return;
    cameraShake.update(rawDt);

    const cam = this.camera;
    const C = CONST.CAMERA;
    let targetDist = C.DIST_BASE;
    let targetFov = C.FOV_BASE;
    let targetTilt = 0;

    if (this.mode === 'title' || stateMachine.is(STATES.TITLE, STATES.VS_LOADOUT, STATES.MATCH_END)) {
      // Slow cinematic orbit behind dojo
      const t = performance.now() * 0.00025;
      this._tmpPos.set(Math.sin(t) * 7.5, 3.8 + Math.sin(t * 1.4) * 0.4, 12.5 + Math.cos(t) * 1.2);
      this._tmpLook.set(0, 1.8, -1.5);
      targetFov = 46;
    } else if (this.mode === 'clash') {
      this.clashTimer -= rawDt;
      if (this.clashTimer <= 0) this.endFinisher();
      const p = this.finisherTarget;
      this._tmpLook.set(p.x, 1.4, p.z);
      this._tmpPos.set(p.x, 2.2, p.z + 7.2);
      targetDist = 7.2;
      targetFov = C.FOV_FINISHER;
      targetTilt = THREE.MathUtils.degToRad(8);
    } else if (this.mode === 'finisher') {
      this.finisherTimer -= rawDt;
      if (this.finisherTimer <= 0) this.endFinisher();
      const k = Math.max(0, this.finisherTimer / (this.finisherDuration || 1.4));
      const p = this.finisherTarget;
      this._getDuelFocus(this._tmpTarget, this._tmpLook);
      if (p.lengthSq() > 0.01) this._tmpLook.lerp(p, 0.65);
      this._tmpLook.y = 1.45;
      const sideAngle = 0.55 * (1 - k * 0.35);
      const dist = C.DIST_ZOOM_MIN + k * 1.2;
      this._tmpPos.set(
        this._tmpLook.x + Math.sin(sideAngle) * dist * 0.65,
        C.HEIGHT * 0.85,
        this._tmpLook.z + Math.cos(sideAngle) * dist
      );
      targetFov = C.FOV_FINISHER + k * 4;
      targetTilt = (this.finisherTiltTarget || THREE.MathUtils.degToRad(35)) * (0.45 + 0.55 * (1 - k * 0.4));
      targetDist = dist;
    } else {
      // Standard 2.5D side-lock duel view
      const spanX = this._getDuelFocus(this._tmpTarget, this._tmpLook);
      const zoomFactor = THREE.MathUtils.clamp((spanX - 3) / 10, 0, 1);
      targetDist = THREE.MathUtils.lerp(C.DIST_ZOOM_MIN + 1.2, C.DIST_BASE + 2.5, zoomFactor);

      // Side-biased angle so both fighters & depth are clearly visible
      const sideZ = Math.cos(0.38) * targetDist;
      const sideX = Math.sin(0.38) * targetDist * 0.35;
      this._tmpPos.set(
        this._tmpLook.x + sideX,
        C.HEIGHT,
        this._tmpLook.z + sideZ + C.SIDE_OFFSET_Z
      );
      targetFov = C.FOV_BASE;
      targetTilt = 0;
    }

    // Smooth interpolation
    const posK = 1 - Math.exp(-rawDt * 8.5);
    const distK = 1 - Math.exp(-rawDt * 6.0);
    this.currentDist += (targetDist - this.currentDist) * distK;
    this.currentFov += (targetFov - this.currentFov) * Math.min(1, rawDt * 8);
    this.currentTilt += (targetTilt - this.currentTilt) * Math.min(1, rawDt * 7);

    cam.position.lerp(this._tmpPos, posK);
    this.lookAt.lerp(this._tmpLook, posK);

    // Apply shake offset (non-destructive per frame)
    cam.position.x += cameraShake.offset.x;
    cam.position.y += cameraShake.offset.y;
    cam.position.z += cameraShake.offset.z;

    cam.lookAt(this.lookAt);
    if (Math.abs(cameraShake.offset.roll + this.currentTilt) > 0.0005) {
      cam.rotateZ(cameraShake.offset.roll + this.currentTilt);
    }

    if (Math.abs(cam.fov - this.currentFov) > 0.02) {
      cam.fov = this.currentFov;
      cam.updateProjectionMatrix();
    }
  }
}

export const cameraRig = new CameraRig();