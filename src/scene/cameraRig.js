// KAGE FLASH — Protected Spline Camera Rig + 14° Downward Seal Mandala Pitch Tilt
// Fixes: GREAT_END and modeTimer NEVER cancel an active 'spline' camera,
// and Ground Chakra Seal ignition smoothly tilts camera 14° downward to frame the floor runes!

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

    this.mode = 'title'; // 'title' | 'duel' | 'spline' | 'summon' | 'finisher' | 'clash'
    this.modeTimer = 0;
    this.modeDuration = 1.0;

    this.finisherTimer = 0;
    this.finisherDuration = 1.4;
    this.finisherTiltTarget = 0;
    this.finisherTarget = new THREE.Vector3();
    this.clashTimer = 0;

    this.EYE_HEIGHT = 1.65;
    this.LOOK_HEIGHT = 1.52;
    this.DUEL_DIST_MIN = 7.4;
    this.DUEL_DIST_MAX = 11.8;
    this.DUEL_FOV = 42;

    this.lookAt = new THREE.Vector3(0, this.LOOK_HEIGHT, 0);
    this.currentDist = 9.0;
    this.currentFov = this.DUEL_FOV;
    this.currentTilt = 0;
    this.comboZoom = 0;

    this.whipTimer = 0;
    this.whipDuration = 0.14;

    // 14° downward pitch tilt when Ground Chakra Seal ignites
    this.sealPitchTimer = 0;
    this.sealPitchDuration = 1.1;
    this.sealPitchDeg = 14;

    // Spline camera state
    this.splineCurve = null;
    this.splineProgress = 0;
    this.splineRoll = 0;
    this.splineFov = 50;
    this.splineLookAt = new THREE.Vector3();

    this.speedLines = null;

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

    this._buildSpeedLines();

    const E = CONST.EVENTS;
    bus.on(E.HIT_LANDED, (d) => {
      this.comboZoom = Math.min(1.15, this.comboZoom + (d?.heavy ? 0.65 : 0.35));
    });
    bus.on(E.GREAT_STEP, (d) => {
      this.comboZoom = Math.min(1.35, this.comboZoom + (d?.heavy ? 0.75 : 0.4));
    });

    const triggerWhip = () => this.triggerTeleportWhipPan();
    bus.on(E.TELEPORT_FLASH, triggerWhip);
    bus.on('camera:teleport_flash', triggerWhip);

    bus.on('camera:seal_pitch', (d) => {
      this.sealPitchDuration = d?.duration || 1.15;
      this.sealPitchTimer = this.sealPitchDuration;
      this.sealPitchDeg = d?.pitchDeg ?? 14;
    });

    bus.on('animal:summon', (d) => this.triggerSummon(1.05, d?.ctx?.player?.position));
    bus.on('camera:summon', (d) => this.triggerSummon(d?.duration || 1.05, d?.focusPos));
    bus.on('camera:speedlines', ({ visible } = {}) => this.setSpeedLines(!!visible));
    bus.on('camera:finisher', (d) => {
      if (this.mode !== 'spline') {
        this.triggerFinisher(d?.duration || 1.3, d?.tiltDeg ?? 35, d?.focusPos);
      }
    });

    bus.on(E.GREAT_START, () => {
      if (this.mode !== 'spline') this.triggerFinisher(1.6, 24);
    });

    // CRITICAL FIX: Never let GREAT_END cancel an active 'spline' camera!
    bus.on(E.GREAT_END, () => {
      if (this.mode !== 'spline') this.endFinisher();
    });

    bus.on(E.CLASH_START, (d) => this.triggerClash(d?.pos, 2.4));
    bus.on(E.CLASH_END, () => {
      if (this.mode !== 'spline') this.endFinisher();
    });
    bus.on('finisher:impact', (d) => {
      if (this.mode !== 'spline') this.triggerFinisher(1.25, 35, d?.pos);
    });
    bus.on(E.FORM_EVOLVE, () => {
      if (this.mode !== 'spline') this.triggerFinisher(1.2, 20);
    });
    bus.on(E.STATE_CHANGE, ({ state }) => {
      if (state === STATES.TITLE) this.mode = 'title';
      else if (state === STATES.PLAYING || state === STATES.DOJO) {
        if (this.mode !== 'spline') this.mode = 'duel';
      }
      this.setSpeedLines(false);
    });
  }

  _buildSpeedLines() {
    if (!this.camera || this.speedLines) return;
    const count = 44;
    const positions = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
      const rIn = 1.55 + Math.random() * 0.45;
      const rOut = 3.4;
      positions[i * 6] = Math.cos(a) * rIn;
      positions[i * 6 + 1] = Math.sin(a) * rIn;
      positions[i * 6 + 2] = -3.2;
      positions[i * 6 + 3] = Math.cos(a) * rOut;
      positions[i * 6 + 4] = Math.sin(a) * rOut;
      positions[i * 6 + 5] = -3.2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0x99ecff,
      transparent: true,
      opacity: 0.58,
      depthTest: false
    });
    this.speedLines = new THREE.LineSegments(geo, mat);
    this.speedLines.visible = false;
    this.camera.add(this.speedLines);
  }

  setSpeedLines(v) {
    if (this.speedLines) this.speedLines.visible = !!v;
  }

  beginSpline(curve, lookTarget) {
    this.mode = 'spline';
    this.modeTimer = 0;
    this.finisherTimer = 0;
    this.splineCurve = curve;
    this.splineProgress = 0;
    this.splineRoll = 0;
    this.splineFov = this.currentFov;
    if (lookTarget) this.splineLookAt.copy(lookTarget);
  }

  endSpline() {
    this.splineCurve = null;
    this.setSpeedLines(false);
    this.mode = stateMachine.is(STATES.PLAYING, STATES.DOJO) ? 'duel' : 'title';
  }

  setEntities(playerRef, enemiesRef) {
    this.playerRef = playerRef;
    this.enemiesRef = enemiesRef;
  }

  triggerTeleportWhipPan() {
    this.whipDuration = 0.14;
    this.whipTimer = 0.14;
    this.comboZoom = Math.min(1.0, this.comboZoom + 0.35);
  }

  triggerSummon(duration = 1.05, focusPos = null) {
    if (this.mode === 'spline') return;
    this.mode = 'summon';
    this.modeDuration = duration;
    this.modeTimer = duration;
    if (focusPos) this.finisherTarget.copy(focusPos);
    else if (this.playerRef) this.finisherTarget.copy(this.playerRef.position);
  }

  triggerFinisher(duration = 1.4, tiltDeg = 35, focusPos = null) {
    if (this.mode === 'spline') return;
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
    if (this.mode === 'spline') return;
    this.finisherTimer = 0;
    this.modeTimer = 0;
    this.setSpeedLines(false);
    this.mode = stateMachine.is(STATES.PLAYING, STATES.DOJO) ? 'duel' : 'title';
  }

  triggerClash(pos, duration = 2.4) {
    if (this.mode === 'spline') return;
    this.mode = 'clash';
    this.clashTimer = duration;
    this.finisherTarget.copy(pos || new THREE.Vector3(CONST.ARENA?.CLASH_CENTER_X || 0, 1.35, 0));
  }

  _getDuelFocus(outPos, outLook) {
    const startX = CONST.ARENA?.PLAYER_START_X ?? -3.5;
    const pPos = this.playerRef?.position || new THREE.Vector3(startX, 0, 0);
    const aliveEnemies = (this.enemiesRef || []).filter((e) => e && e.alive !== false);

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

    if (this.speedLines && this.speedLines.visible) {
      this.speedLines.rotation.z += rawDt * 8.0;
    }

    if (this.comboZoom > 0) {
      this.comboZoom = Math.max(0, this.comboZoom - rawDt * 1.45);
    }

    // Smooth 14° downward pitch envelope when Ground Chakra Seal ignites
    let sealBlend = 0;
    if (this.sealPitchTimer > 0) {
      this.sealPitchTimer = Math.max(0, this.sealPitchTimer - rawDt);
      const u = 1 - this.sealPitchTimer / this.sealPitchDuration;
      sealBlend = Math.sin(Math.min(1, u) * Math.PI);
    }

    const cam = this.camera;
    const C = CONST.CAMERA || {};

    // Protected Spline Camera Mode
    if (this.mode === 'spline' && this.splineCurve) {
      const pt = this.splineCurve.getPoint(THREE.MathUtils.clamp(this.splineProgress, 0, 1));
      cam.position.copy(pt);
      // Slight elevation lift during seal ignition so floor mandala reads richly
      cam.position.y += sealBlend * 0.95;
      cam.position.x += cameraShake.offset.x;
      cam.position.y += cameraShake.offset.y;
      cam.position.z += cameraShake.offset.z;

      this._tmpLook.copy(this.splineLookAt);
      this._tmpLook.y -= sealBlend * 0.65;
      this.lookAt.lerp(this._tmpLook, Math.min(1, rawDt * 16));
      cam.lookAt(this.lookAt);

      const totalRoll = cameraShake.offset.roll + this.splineRoll;
      if (Math.abs(totalRoll) > 0.0004) cam.rotateZ(totalRoll);
      if (Math.abs(cam.fov - this.splineFov) > 0.02) {
        cam.fov = this.splineFov;
        this.currentFov = this.splineFov;
        cam.updateProjectionMatrix();
      }
      return;
    }

    let targetDist = this.DUEL_DIST_MIN;
    let targetFov = this.DUEL_FOV;
    let targetTilt = 0;
    let glideSpeed = 9.0;

    let whipFovBoost = 0;
    if (this.whipTimer > 0) {
      this.whipTimer = Math.max(0, this.whipTimer - rawDt);
      const u = 1 - this.whipTimer / this.whipDuration;
      whipFovBoost = 8 + Math.sin(u * Math.PI) * 12;
      glideSpeed = 26.0;
    }

    if (this.mode === 'title' || stateMachine.is(STATES.TITLE, STATES.VS_LOADOUT, STATES.MATCH_END)) {
      const t = performance.now() * 0.00022;
      this._tmpLook.set(Math.sin(t) * 1.6, this.LOOK_HEIGHT + 0.15, -2.5);
      this._tmpPos.set(Math.sin(t) * 3.8, this.EYE_HEIGHT + 0.1, 10.6 + Math.cos(t) * 0.7);
      targetFov = 42;
    } else if (this.mode === 'summon') {
      this.modeTimer -= rawDt;
      if (this.modeTimer <= 0 && this.mode === 'summon') this.endFinisher();
      this._getDuelFocus(this._tmpTarget, this._tmpLook);
      this._tmpLook.y = 1.95;
      const yaw = THREE.MathUtils.degToRad(12);
      const dist = 6.4;
      this._tmpPos.set(
        this._tmpLook.x + Math.sin(yaw) * dist,
        this.EYE_HEIGHT - 0.35,
        this._tmpLook.z + Math.cos(yaw) * dist - 2.0
      );
      targetFov = 48;
      targetTilt = -0.05;
      glideSpeed = 11.0;
    } else if (this.mode === 'clash') {
      this.clashTimer -= rawDt;
      if (this.clashTimer <= 0 && this.mode === 'clash') this.endFinisher();
      const p = this.finisherTarget;
      this._tmpLook.set(p.x, 1.42, p.z);
      this._tmpPos.set(p.x, 1.62, p.z + 6.4);
      targetDist = 6.4;
      targetFov = C.FOV_FINISHER || 48;
      targetTilt = THREE.MathUtils.degToRad(10);
    } else if (this.mode === 'finisher') {
      this.finisherTimer -= rawDt;
      if (this.finisherTimer <= 0 && this.mode === 'finisher') this.endFinisher();
      const k = Math.max(0, this.finisherTimer / (this.finisherDuration || 1.4));
      const p = this.finisherTarget;
      this._getDuelFocus(this._tmpTarget, this._tmpLook);
      if (p.lengthSq() > 0.01) this._tmpLook.lerp(p, 0.72);
      this._tmpLook.y = 1.48;

      const orbitAngle = THREE.MathUtils.degToRad(35) * (0.4 + 0.6 * (1 - k));
      const dist = (C.DIST_ZOOM_MIN || 5.4) + k * 0.75;
      this._tmpPos.set(
        this._tmpLook.x + Math.sin(orbitAngle) * dist,
        this.EYE_HEIGHT - 0.05,
        this._tmpLook.z + Math.cos(orbitAngle) * dist
      );
      targetFov = (C.FOV_FINISHER || 48) + k * 4.0;
      targetTilt = (this.finisherTiltTarget || THREE.MathUtils.degToRad(35)) * (0.42 + 0.58 * (1 - k * 0.35));
      targetDist = dist;
      glideSpeed = 12.0;
    } else {
      const spanX = this._getDuelFocus(this._tmpTarget, this._tmpLook);
      const aliveCount = (this.enemiesRef || []).filter((e) => e && e.alive !== false).length;
      const crowdPad = aliveCount > 1 ? 1.25 : 0;

      const spanNorm = THREE.MathUtils.clamp((spanX - 2.2) / 9.5, 0, 1);
      const baseDist = THREE.MathUtils.lerp(this.DUEL_DIST_MIN, this.DUEL_DIST_MAX, spanNorm) + crowdPad;
      targetDist = Math.max(5.9, baseDist - this.comboZoom);

      const eyeY = this.EYE_HEIGHT + (this._tmpLook.y - this.LOOK_HEIGHT) * 0.75;
      this._tmpPos.set(
        this._tmpLook.x,
        eyeY + sealBlend * 1.15,
        this._tmpLook.z + targetDist
      );
      this._tmpLook.y -= sealBlend * 0.85;
      targetFov = this.DUEL_FOV - this.comboZoom * 2.0 + whipFovBoost;
      targetTilt = 0;
    }

    const posK = 1 - Math.exp(-rawDt * glideSpeed);
    const distK = 1 - Math.exp(-rawDt * 7.0);
    this.currentDist += (targetDist - this.currentDist) * distK;
    this.currentFov += (targetFov - this.currentFov) * Math.min(1, rawDt * 12.0);
    this.currentTilt += (targetTilt - this.currentTilt) * Math.min(1, rawDt * 8.5);

    cam.position.lerp(this._tmpPos, posK);
    this.lookAt.lerp(this._tmpLook, posK);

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