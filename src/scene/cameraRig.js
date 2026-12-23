// src/scene/cameraRig.js
// KAGE FLASH — Pro-Max Gimbal Camera Rig + 8vh Cinema Letterbox Bars + Zero-Bounce Spline Recovery
// Separates _basePos from cameraShake.offset so shake never accumulates jitter,
// resets whipTimer/comboZoom/_basePos in endSpline(), keeps steady 4.8m-6.4m (FOV 40°) duel framing,
// punches in ONLY on 3rd combo finishers & K.O. hits (0.5s @ 0.30x), and renders 8vh letterbox bars.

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
    this.finisherPhase = 'charge';
    this.finisherTiltTarget = 0;
    this.finisherTarget = new THREE.Vector3();
    this.hasFinisherTarget = false;
    this.clashTimer = 0;

    this.EYE_HEIGHT = 1.48;
    this.LOOK_HEIGHT = 1.32;
    this.DUEL_DIST_MIN = 4.8;
    this.DUEL_DIST_MAX = 6.4;
    this.DUEL_FOV = 40;

    this.lookAt = new THREE.Vector3(0, this.LOOK_HEIGHT, 0);
    this.currentDist = 5.4;
    this.currentFov = this.DUEL_FOV;
    this.currentTilt = 0;
    this.comboZoom = 0;

    this.whipTimer = 0;
    this.whipDuration = 0.14;

    this.sealPitchTimer = 0;
    this.sealPitchDuration = 1.1;
    this.sealPitchDeg = 14;

    this.splineCurve = null;
    this.splineProgress = 0;
    this.splineRoll = 0;
    this.splineFov = this.DUEL_FOV;
    this.splineLookAt = new THREE.Vector3();

    this.speedLines = null;
    this._basePos = null;
    this._barsEl = null;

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
    this._basePos = this.camera.position.clone();
    this.camera.lookAt(0, this.LOOK_HEIGHT, 0);
    this.camera.updateProjectionMatrix();

    this._buildSpeedLines();
    this._buildLetterboxBars();

    const E = CONST.EVENTS;

    // Punch-in zoom ONLY on 3rd combo finishers / crits (not every light kick/punch)
    bus.on(E.HIT_LANDED, (d) => {
      if (d?.crit || (d?.combo && d.combo >= 3) || d?.isFinisher) {
        this.comboZoom = Math.min(0.85, this.comboZoom + 0.55);
      }
    });
    bus.on('combo:finisher', () => {
      this.comboZoom = Math.min(0.95, this.comboZoom + 0.65);
    });
    bus.on(E.GREAT_STEP, (d) => {
      this.comboZoom = Math.min(0.95, this.comboZoom + (d?.heavy ? 0.50 : 0.28));
    });

    // Dramatic K.O. hit punch-in + 0.5s @ 0.30x slow-mo
    const onKOHit = () => {
      this.comboZoom = Math.min(1.0, this.comboZoom + 0.75);
      bus.emit('time:slowmo_request', { scale: 0.30, duration: 0.50 });
    };
    bus.on('player:ko', onKOHit);
    bus.on('enemy:ko', onKOHit);

    const triggerWhip = () => this.triggerTeleportWhipPan();
    bus.on(E.TELEPORT_FLASH, triggerWhip);
    bus.on('camera:teleport_flash', triggerWhip);

    bus.on('camera:seal_pitch', (d) => {
      this.sealPitchDuration = d?.duration || 1.15;
      this.sealPitchTimer = this.sealPitchDuration;
      this.sealPitchDeg = d?.pitchDeg ?? 14;
    });

    bus.on('cinema:bars', ({ show } = {}) => this.setCinemaBars(!!show));
    bus.on('animal:summon', (d) => this.triggerSummon(1.25, d?.ctx?.player?.position));
    bus.on('camera:summon', (d) => this.triggerSummon(d?.duration || 1.25, d?.focusPos));
    bus.on('camera:speedlines', ({ visible } = {}) => this.setSpeedLines(!!visible));

    bus.on('camera:finisher', (d) => {
      if (this.mode !== 'spline') {
        this.triggerFinisher(d?.duration || 1.3, d?.tiltDeg ?? 24, d?.focusPos, d?.phase || 'charge');
      }
    });

    bus.on(E.GREAT_START, () => {
      this.setCinemaBars(true);
      if (this.mode !== 'spline') this.triggerFinisher(1.6, 22, null, 'charge');
    });

    bus.on(E.GREAT_END, () => {
      this.setCinemaBars(false);
      if (this.mode !== 'spline') this.endFinisher();
    });

    bus.on(E.CLASH_START, (d) => this.triggerClash(d?.pos, 2.4));
    bus.on(E.CLASH_END, () => {
      if (this.mode !== 'spline') this.endFinisher();
    });

    bus.on('finisher:impact', (d) => {
      if (this.mode === 'spline') return;
      if (this.mode === 'finisher') {
        this.finisherPhase = 'impact';
        if (d?.pos) {
          this.finisherTarget.copy(d.pos);
          this.hasFinisherTarget = true;
        }
        return;
      }
      this.triggerFinisher(1.15, 28, d?.pos, 'impact');
    });

    bus.on(E.FORM_EVOLVE, () => {
      if (this.mode !== 'spline') this.triggerFinisher(1.1, 18, null, 'charge');
    });

    bus.on(E.ROUND_START, () => {
      this.setCinemaBars(false);
      this.comboZoom = 0;
      this.whipTimer = 0;
      this._basePos = null;
    });

    bus.on(E.STATE_CHANGE, ({ state }) => {
      if (state === STATES.TITLE) {
        this.mode = 'title';
        this.setCinemaBars(false);
      } else if (state === STATES.PLAYING || state === STATES.DOJO) {
        if (this.mode !== 'spline') this.mode = 'duel';
      }
      this.setSpeedLines(false);
    });
  }

  _buildLetterboxBars() {
    if (this._barsEl) return;
    const style = document.createElement('style');
    style.id = 'kf-cinema-bars-style';
    style.textContent = `
      .kf-cinema-bar {
        position: fixed; left: 0; right: 0; height: 8vh;
        background: #020305; z-index: 52; pointer-events: none;
        transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .kf-cinema-bar.top { top: 0; transform: translateY(-100%); border-bottom: 1px solid rgba(255,209,102,0.22); }
      .kf-cinema-bar.bottom { bottom: 0; transform: translateY(100%); border-top: 1px solid rgba(255,209,102,0.22); }
      .kf-cinema-bars-on .kf-cinema-bar.top,
      .kf-cinema-bars-on .kf-cinema-bar.bottom { transform: translateY(0); }
    `;
    document.head.appendChild(style);

    const wrap = document.createElement('div');
    wrap.id = 'kf-cinema-bars';
    wrap.innerHTML = `<div class="kf-cinema-bar top"></div><div class="kf-cinema-bar bottom"></div>`;
    document.body.appendChild(wrap);
    this._barsEl = wrap;
  }

  setCinemaBars(show) {
    if (!this._barsEl) return;
    this._barsEl.classList.toggle('kf-cinema-bars-on', !!show);
  }

  _buildSpeedLines() {
    if (!this.camera || this.speedLines) return;
    const count = 44;
    const positions = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
      const rIn = 1.45 + Math.random() * 0.45;
      const rOut = 3.2;
      positions[i * 6] = Math.cos(a) * rIn;
      positions[i * 6 + 1] = Math.sin(a) * rIn;
      positions[i * 6 + 2] = -3.0;
      positions[i * 6 + 3] = Math.cos(a) * rOut;
      positions[i * 6 + 4] = Math.sin(a) * rOut;
      positions[i * 6 + 5] = -3.0;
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
    if (this.camera) this._basePos = this.camera.position.clone();
    if (lookTarget) this.splineLookAt.copy(lookTarget);
  }

  endSpline() {
    this.splineCurve = null;
    this.splineRoll = 0;
    this.splineFov = this.DUEL_FOV;
    this.currentFov = this.DUEL_FOV;
    this.whipTimer = 0;
    this.comboZoom = 0;
    this._basePos = null;
    if (this.camera) {
      this.camera.fov = this.DUEL_FOV;
      this.camera.updateProjectionMatrix();
    }
    this.setSpeedLines(false);
    this.setCinemaBars(false);
    this.mode = stateMachine.is(STATES.PLAYING, STATES.DOJO) ? 'duel' : 'title';
  }

  setEntities(playerRef, enemiesRef) {
    this.playerRef = playerRef;
    this.enemiesRef = enemiesRef;
  }

  triggerTeleportWhipPan() {
    this.whipDuration = 0.14;
    this.whipTimer = 0.14;
    this.comboZoom = Math.min(0.65, this.comboZoom + 0.25);
  }

  triggerSummon(duration = 1.25, focusPos = null) {
    if (this.mode === 'spline') return;
    this.mode = 'summon';
    this.modeDuration = duration;
    this.modeTimer = duration;
    if (focusPos) {
      this.finisherTarget.copy(focusPos);
      this.hasFinisherTarget = true;
    } else if (this.playerRef) {
      this.finisherTarget.copy(this.playerRef.position);
      this.hasFinisherTarget = true;
    }
  }

  triggerFinisher(duration = 1.4, tiltDeg = 28, focusPos = null, phase = 'charge') {
    if (this.mode === 'spline') return;
    this.mode = 'finisher';
    this.finisherTimer = duration;
    this.finisherDuration = duration;
    this.finisherPhase = phase;
    this.finisherTiltTarget = THREE.MathUtils.degToRad(tiltDeg);
    if (focusPos) {
      this.finisherTarget.copy(focusPos);
      this.hasFinisherTarget = true;
    } else if (this.playerRef) {
      this.finisherTarget.copy(this.playerRef.position);
      this.hasFinisherTarget = true;
    } else {
      this.hasFinisherTarget = false;
    }
  }

  endFinisher() {
    if (this.mode === 'spline') return;
    this.finisherTimer = 0;
    this.modeTimer = 0;
    this.hasFinisherTarget = false;
    this.finisherPhase = 'charge';
    this.setSpeedLines(false);
    this.mode = stateMachine.is(STATES.PLAYING, STATES.DOJO) ? 'duel' : 'title';
  }

  triggerClash(pos, duration = 2.4) {
    if (this.mode === 'spline') return;
    this.mode = 'clash';
    this.clashTimer = duration;
    this.finisherTarget.copy(pos || new THREE.Vector3(CONST.ARENA?.CLASH_CENTER_X || 0, 1.32, 0));
    this.hasFinisherTarget = true;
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
      return 3.0;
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
    const lookY = this.LOOK_HEIGHT + Math.min(0.58, maxY * 0.22);

    outLook.set(midX, lookY, avgZ * 0.3);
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

    let sealBlend = 0;
    if (this.sealPitchTimer > 0) {
      this.sealPitchTimer = Math.max(0, this.sealPitchTimer - rawDt);
      const u = 1 - this.sealPitchTimer / this.sealPitchDuration;
      sealBlend = Math.sin(Math.min(1, u) * Math.PI);
    }

    const cam = this.camera;

    if (this.mode === 'spline' && this.splineCurve) {
      const pt = this.splineCurve.getPoint(THREE.MathUtils.clamp(this.splineProgress, 0, 1));
      this._basePos ??= pt.clone();
      this._basePos.copy(pt);
      this._basePos.y += sealBlend * 0.72;
      cam.position.copy(this._basePos).add(cameraShake.offset);

      this._tmpLook.copy(this.splineLookAt);
      this._tmpLook.y -= sealBlend * 0.52;
      this.lookAt.lerp(this._tmpLook, Math.min(1, rawDt * 18));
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
    let glideSpeed = 10.5;

    let whipFovBoost = 0;
    if (this.whipTimer > 0) {
      this.whipTimer = Math.max(0, this.whipTimer - rawDt);
      const u = 1 - this.whipTimer / this.whipDuration;
      whipFovBoost = 5 + Math.sin(u * Math.PI) * 8;
      glideSpeed = 26.0;
    }

    if (this.mode === 'title' || stateMachine.is(STATES.TITLE, STATES.VS_LOADOUT, STATES.MATCH_END)) {
      const t = performance.now() * 0.00022;
      this._tmpLook.set(Math.sin(t) * 1.4, this.LOOK_HEIGHT + 0.1, -2.5);
      this._tmpPos.set(Math.sin(t) * 3.2, this.EYE_HEIGHT + 0.12, 8.6 + Math.cos(t) * 0.5);
      targetFov = 40;
    } else if (this.mode === 'summon') {
      this.modeTimer -= rawDt;
      if (this.modeTimer <= 0 && this.mode === 'summon') this.endFinisher();
      this._getDuelFocus(this._tmpTarget, this._tmpLook);
      this._tmpLook.y = 1.62;
      const yaw = THREE.MathUtils.degToRad(14);
      const dist = 5.4;
      this._tmpPos.set(
        this._tmpLook.x + Math.sin(yaw) * dist,
        this.EYE_HEIGHT - 0.18,
        this._tmpLook.z + Math.cos(yaw) * dist - 1.2
      );
      targetFov = 42;
      targetTilt = -0.04;
      glideSpeed = 12.0;
    } else if (this.mode === 'clash') {
      this.clashTimer -= rawDt;
      if (this.clashTimer <= 0 && this.mode === 'clash') this.endFinisher();
      const p = this.finisherTarget;
      this._tmpLook.set(p.x, 1.32, p.z);
      this._tmpPos.set(p.x, 1.48, p.z + 5.2);
      targetDist = 5.2;
      targetFov = 44;
      targetTilt = THREE.MathUtils.degToRad(8);
    } else if (this.mode === 'finisher') {
      this.finisherTimer -= rawDt;
      if (this.finisherTimer <= 0 && this.mode === 'finisher') this.endFinisher();
      const k = Math.max(0, this.finisherTimer / (this.finisherDuration || 1.4));
      this._getDuelFocus(this._tmpTarget, this._tmpLook);
      if (this.hasFinisherTarget) this._tmpLook.lerp(this.finisherTarget, 0.72);
      this._tmpLook.y = 1.32;

      const phaseDist = this.finisherPhase === 'impact' ? 4.5 : 5.1;
      const orbitAngle = THREE.MathUtils.degToRad(26) * (0.35 + 0.65 * (1 - k));
      const dist = phaseDist + k * 0.65;
      this._tmpPos.set(
        this._tmpLook.x + Math.sin(orbitAngle) * dist,
        this.EYE_HEIGHT - 0.04,
        this._tmpLook.z + Math.cos(orbitAngle) * dist
      );
      targetFov = (this.finisherPhase === 'impact' ? 42 : 44) + k * 2.5;
      targetTilt = (this.finisherTiltTarget || THREE.MathUtils.degToRad(18)) * (0.42 + 0.58 * (1 - k * 0.35));
      targetDist = dist;
      glideSpeed = 13.0;
    } else {
      const spanX = this._getDuelFocus(this._tmpTarget, this._tmpLook);
      const aliveCount = (this.enemiesRef || []).filter((e) => e && e.alive !== false).length;
      const crowdPad = aliveCount > 1 ? 0.75 : 0;

      const spanNorm = THREE.MathUtils.clamp((spanX - 2.0) / 8.5, 0, 1);
      const baseDist = THREE.MathUtils.lerp(this.DUEL_DIST_MIN, this.DUEL_DIST_MAX, spanNorm) + crowdPad;

      const aspect = Math.max(0.55, cam.aspect || 1.78);
      const aspectFactor = THREE.MathUtils.clamp(1.78 / aspect, 0.96, 1.24);
      targetDist = THREE.MathUtils.clamp(baseDist * aspectFactor - this.comboZoom * 0.5, 4.6, 7.6);

      const eyeY = this.EYE_HEIGHT + (this._tmpLook.y - this.LOOK_HEIGHT) * 0.72;
      this._tmpPos.set(
        this._tmpLook.x,
        eyeY + sealBlend * 0.9,
        this._tmpLook.z + targetDist
      );
      this._tmpLook.y -= sealBlend * 0.65;
      targetFov = this.DUEL_FOV - this.comboZoom * 1.4 + whipFovBoost;
      targetTilt = 0;
    }

    const posK = 1 - Math.exp(-rawDt * glideSpeed);
    const distK = 1 - Math.exp(-rawDt * 8.0);
    this.currentDist += (targetDist - this.currentDist) * distK;
    this.currentFov += (targetFov - this.currentFov) * Math.min(1, rawDt * 12.0);
    this.currentTilt += (targetTilt - this.currentTilt) * Math.min(1, rawDt * 9.0);

    // Base Position + Shake Separation (zero jitter accumulation!)
    this._basePos ??= cam.position.clone();
    this._basePos.lerp(this._tmpPos, posK);
    this.lookAt.lerp(this._tmpLook, posK);

    cam.position.copy(this._basePos).add(cameraShake.offset);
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
