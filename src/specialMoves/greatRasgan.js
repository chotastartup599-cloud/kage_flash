// src/specialMoves/greatRasgan.js
// KAGE FLASH — 2.20s Director-Cut Great Rasgan (Complete Final Version)
// Single particleBursts update (no 2x speed), 2-frame anime impact silhouette flash,
// weapon hide/restore, attackLock=0 reset, 0.00-1.15s escape window, and 0.10s pre-blast silence cue.

import * as THREE from 'three';
import { gsap } from 'gsap';
import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { gameLoop } from '../core/gameLoop.js';
import { rasenganFX, makeSpiral } from '../fx/shaderRasengan.js';
import { particleBursts } from '../fx/particleBursts.js';
import { cameraRig } from '../scene/cameraRig.js';
import { healthSystem } from '../stats/healthSystem.js';
import { knockdown } from '../moves/meleeCombos.js';

const RASGAN_ENERGY = 40;
const GREAT_DAMAGE = 190;
const SMALL_DAMAGE = 105;

const DARK_BALL_VERT = /* glsl */ `
  varying vec3 N, V;
  varying vec2 U;
  void main() {
    U = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    N = normalize(normalMatrix * normal);
    V = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const DARK_BALL_FRAG = /* glsl */ `
  varying vec3 N, V;
  varying vec2 U;
  uniform float time;
  void main() {
    float f = pow(1.0 - max(dot(normalize(N), normalize(V)), 0.0), 2.0);
    float swirl = sin(U.x * 55.0 + U.y * 35.0 + time * 5.5);
    vec3 c = mix(vec3(0.35, 0.05, 0.65), vec3(0.95, 0.12, 0.32), f + swirl * 0.08);
    gl_FragColor = vec4(c * (1.7 + f * 0.5), 0.94);
  }
`;

export default {
  id: 'great_rasgan',
  kind: 'special',
  order: 20,
  energyCost: RASGAN_ENERGY,
  damage: GREAT_DAMAGE,
  cooldown: 6.0,

  gameClock: { value: 1 },
  _scene: null,
  _activeTl: null,
  _activeAttacker: null,
  _hiddenWeaponState: null,
  _darkSpheres: [],
  _cd: 0,
  _bound: false,
  _ctxRef: null,
  _flashEl: null,

  init(ctx) {
    this._ctxRef = ctx;
    this._scene = ctx?.scene || null;
    if (ctx?.player) rasenganFX.attachPlayer(ctx.player);

    if (!this._bound) {
      this._bound = true;
      bus.on('loop:tick', ({ dt, rawDt }) => this.update(rawDt ?? dt ?? 0.016));
      bus.on('special:rasgan_cast', (d) => this.cast(d?.ctx || this._ctxRef, d));
      bus.on('player:rasgan_request', (d) => this.cast(this._ctxRef, d));
      bus.on(CONST.EVENTS.ROUND_START, () => this.cancel());
      bus.on('game:to_menu', () => this.cancel());
    }
    if (this._scene) {
      rasenganFX.init(this._scene);
      particleBursts.init(this._scene);
    }
  },

  _triggerAnimeImpactFlash(isDark = false) {
    if (!this._flashEl) {
      const el = document.createElement('div');
      el.id = 'kf-white-flash';
      el.style.cssText = 'position:fixed;inset:0;z-index:75;background:#fff;opacity:0;pointer-events:none;mix-blend-mode:screen;';
      document.body.appendChild(el);
      this._flashEl = el;
    }
    gsap.killTweensOf(this._flashEl);
    this._flashEl.style.background = isDark ? '#ff1e42' : '#ffffff';
    this._flashEl.style.opacity = '0.94';
    gsap.to(this._flashEl, { opacity: 0, duration: 0.16, ease: 'power2.out' });
  },

  _hideAttackerWeapon(attacker) {
    const rig = attacker?.rig;
    if (!rig) return;
    this._hiddenWeaponState = {
      rig,
      w: rig.weaponGroup ? rig.weaponGroup.visible : null,
      tw: rig.twinBladeGroup ? rig.twinBladeGroup.visible : null,
      lk: rig.leftKunai ? rig.leftKunai.visible : null
    };
    if (rig.weaponGroup) rig.weaponGroup.visible = false;
    if (rig.twinBladeGroup) rig.twinBladeGroup.visible = false;
    if (rig.leftKunai) rig.leftKunai.visible = false;
  },

  _restoreAttackerState(attacker) {
    const st = this._hiddenWeaponState;
    if (st?.rig) {
      if (st.rig.weaponGroup && st.w !== null) st.rig.weaponGroup.visible = st.w;
      if (st.rig.twinBladeGroup && st.tw !== null) st.rig.twinBladeGroup.visible = st.tw;
      if (st.rig.leftKunai && st.lk !== null) st.rig.leftKunai.visible = st.lk;
    }
    this._hiddenWeaponState = null;

    if (attacker) {
      if (attacker.rig?.modelGroup) attacker.rig.modelGroup.visible = true;
      attacker.position.y = 0;
      attacker.attackLock = 0;
      attacker.anim?.resetState?.();
    }
  },

  isActive() {
    return !!this._activeTl;
  },

  isRunning(fighter = null) {
    if (!this._activeTl) return false;
    return fighter ? this._activeAttacker === fighter : true;
  },

  _clearDarkSpheres() {
    for (const ds of this._darkSpheres) {
      this._scene?.remove(ds.group);
      ds.mat?.dispose?.();
      ds.ringMat?.dispose?.();
      ds.geo?.dispose?.();
      ds.ringGeo?.dispose?.();
      ds.spiral?.material?.dispose?.();
    }
    this._darkSpheres.length = 0;
  },

  cancel() {
    const prevAttacker = this._activeAttacker;
    this._activeTl?.kill();
    this._activeTl = null;
    this._activeAttacker = null;
    gsap.killTweensOf(this.gameClock);
    this.gameClock.value = 1;
    gameLoop.clearTimeEffects();
    this._clearDarkSpheres();
    rasenganFX.removeSpheres?.();
    bus.emit('cinema:bars', { show: false });
    cameraRig.setSpeedLines(false);
    cameraRig.endSpline?.();
    this._restoreAttackerState(prevAttacker);
  },

  _spawnDarkSphere(anchor, fallbackPos, scale = 0.85, duration = 1.65) {
    if (!this._scene) return null;
    const group = new THREE.Group();
    if (fallbackPos) group.position.copy(fallbackPos);

    const geo = new THREE.SphereGeometry(0.36, 32, 24);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: { time: { value: 0 } },
      vertexShader: DARK_BALL_VERT,
      fragmentShader: DARK_BALL_FRAG
    });
    group.add(new THREE.Mesh(geo, mat));

    const ringGeo = new THREE.TorusGeometry(0.46, 0.015, 8, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf21e52,
      transparent: true,
      opacity: 0.88,
      depthWrite: false
    });
    const rings = [];
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(ringGeo, ringMat);
      r.scale.setScalar(1.0 + i * 0.14);
      r.rotation.set(i * 0.85, i * 0.65, 0);
      group.add(r);
      rings.push(r);
    }

    const spiral = makeSpiral(0xf21e52);
    spiral.scale.setScalar(0.8);
    group.add(spiral);

    group.scale.setScalar(scale * 0.22);
    this._scene.add(group);
    const inst = { group, anchor, mat, ringMat, geo, ringGeo, rings, spiral, age: 0, duration, targetScale: scale };
    this._darkSpheres.push(inst);
    return inst;
  },

  _safeBehindTargetPos(target, fallbackPos, facing) {
    const maxBound = (CONST.ARENA?.BOUNDARY_X ?? 9.0) - 0.8;
    const tPos = target?.position || fallbackPos;
    let behindX = tPos.x + facing * 1.1;

    if (behindX > maxBound || behindX < -maxBound) {
      behindX = THREE.MathUtils.clamp(tPos.x - facing * 1.1, -maxBound, maxBound);
    }

    return new THREE.Vector3(
      THREE.MathUtils.clamp(behindX, -maxBound, maxBound),
      (tPos.y || 0) + 1.2,
      0
    );
  },

  _triggerBeamClash(attacker, target) {
    const clashPos = new THREE.Vector3(CONST.ARENA?.CLASH_CENTER_X ?? 0, 1.35, 0);
    this.cancel();

    const player = attacker.isEnemy ? target : attacker;
    const enemy = attacker.isEnemy ? attacker : target;
    if (player?.position) { player.position.set(-2.2, 0, 0); player.facing = 1; }
    if (enemy?.position) { enemy.position.set(2.2, 0, 0); enemy.facing = -1; }

    bus.emit('banner:show', { title: 'BEAM CLASH!', sub: 'GREAT RASGAN COLLISION', ms: 1400 });
    bus.emit('sfx:play', { id: 'great_rasgan_impact' });
    bus.emit(CONST.EVENTS.CLASH_START, {
      pos: clashPos,
      enemy,
      playerColor: 0x35bfff,
      enemyColor: 0xf21e52,
      duration: 2.4
    });
  },

  cast(ctx, opts = {}) {
    return this.execute({
      scene: ctx?.scene || this._scene,
      attacker: opts?.attacker || ctx?.player,
      target: opts?.target || ctx?.target || ctx?.getTarget?.(),
      enemies: ctx?.enemies || [],
      isDark: !!(opts?.isDark || opts?.attacker?.isEnemy),
      isSmall: !!(opts?.mini || opts?.isSmall),
      free: !!opts?.free,
      getFormStats: ctx?.getFormStats
    });
  },

  execute(ctx = {}) {
    const scene = ctx.scene || this._scene || this._ctxRef?.scene;
    const attacker = ctx.attacker || this._ctxRef?.player;
    const target = ctx.target || this._ctxRef?.getTarget?.();
    if (!attacker || !scene) return false;

    const isDark = !!(ctx.isDark || attacker.isEnemy);
    const isSmall = !!ctx.isSmall;

    if (this._activeTl && this._activeAttacker && !!this._activeAttacker.isEnemy !== !!attacker.isEnemy) {
      this._triggerBeamClash(attacker, target || this._activeAttacker);
      return true;
    }

    if (!isDark && !ctx.free && this._cd > 0) return false;

    if (!isDark && !ctx.free) {
      let allowed = false;
      bus.emit('energy:spend_request', {
        amount: isSmall ? 35 : RASGAN_ENERGY,
        reason: isSmall ? 'small_rasgan' : 'great_rasgan',
        onResult: (ok) => { allowed = ok; }
      });
      if (!allowed) return false;
      this._cd = isSmall ? 2.5 : this.cooldown;
    } else if (!isDark) {
      this._cd = 1.0;
    }

    if (!this._scene) this._scene = scene;
    rasenganFX.init(scene);
    particleBursts.init(scene);

    this.cancel();
    this._activeAttacker = attacker;
    this._hideAttackerWeapon(attacker);

    const facing = target?.position
      ? (target.position.x >= attacker.position.x ? 1 : -1)
      : (attacker.facing || (isDark ? -1 : 1));
    attacker.facing = facing;
    attacker.iFrames = Math.max(attacker.iFrames || 0, isSmall ? 1.2 : 2.5);
    if (!isDark) attacker.attackLock = Math.max(attacker.attackLock || 0, isSmall ? 1.0 : 2.4);
    else attacker.hitStun = 0;

    if (isSmall && !isDark) {
      return this._runSmallRasganSequence(ctx, attacker, target, facing);
    }
    return this._runFullDirectorCut(ctx, attacker, target, facing, isDark);
  },

  _runSmallRasganSequence(ctx, attacker, target, facing) {
    const startPos = attacker.position.clone();
    const enemyPos = target?.position ? target.position.clone() : startPos.clone().add(new THREE.Vector3(facing * 3.0, 0, 0));
    const handAnchor = attacker.rig?._boneAnchors?.rightHandBone || attacker.rig?.parts?.rightArm?.hand || null;

    const camNow = cameraRig.camera ? cameraRig.camera.position.clone() : new THREE.Vector3(startPos.x, 1.48, 5.4);
    const pClose = new THREE.Vector3(startPos.x - facing * 1.1, 1.42, 3.0);
    const pOrbit = new THREE.Vector3(enemyPos.x + facing * 1.7, 1.85, 3.3);
    const pEnd = new THREE.Vector3((startPos.x + enemyPos.x) * 0.5, 1.48, 5.3);
    const curve = new THREE.CatmullRomCurve3([camNow, pClose, pOrbit, pEnd]);
    cameraRig.beginSpline(curve, startPos.clone().setY(1.25));

    const tl = gsap.timeline({
      onComplete: () => {
        this.gameClock.value = 1;
        gameLoop.clearTimeEffects();
        this._activeAttacker = null;
        this._activeTl = null;
        rasenganFX.removeSpheres();
        cameraRig.endSpline();
        this._restoreAttackerState(attacker);
      }
    });
    this._activeTl = tl;

    tl.call(() => {
      attacker.anim?.play?.('magic_agni', { force: true, lock: true, timeScale: 4.5, fade: 0.06 });
      rasenganFX.spawnGroundSeal({ position: attacker.position.clone(), duration: 0.9, tiltCamera: false });
      rasenganFX.spawn({ position: attacker.position.clone().setY(1.3), anchor: handAnchor, scale: 0.5, duration: 0.7 });
      bus.emit('banner:show', { title: 'SMALL RASGAN', sub: 'MINI BACK-SLAM', ms: 850 });
      bus.emit('sfx:play', { id: 'rasgan_charge' });
    }, null, 0);

    tl.set(this.gameClock, { value: 0.55 }, 0);
    tl.to(cameraRig, { splineProgress: 0.35, splineFov: 36, splineRoll: THREE.MathUtils.degToRad(-8 * facing), duration: 0.24, ease: 'sine.inOut' }, 0);

    tl.call(() => {
      attacker.anim?.play?.('sprint_dash', { force: true, lock: true, timeScale: 2.2, fade: 0.05 });
      attacker.rig?.dashGhost?.(0xffd166);
      cameraRig.setSpeedLines(true);
      bus.emit('sfx:play', { id: 'yellow_flash' });
    }, null, 0.24);

    tl.call(() => {
      const arrival = this._safeBehindTargetPos(target, enemyPos, facing);
      bus.emit(CONST.EVENTS.TELEPORT_FLASH, { from: attacker.position.clone(), to: arrival.clone() });
      attacker.position.copy(arrival);
      attacker.facing = (target?.position?.x ?? enemyPos.x) >= attacker.position.x ? 1 : -1;
      attacker.anim?.play?.('slash', { force: true, lock: true, timeScale: 4.0, fade: 0.05 });
      cameraRig.splineLookAt.copy(target?.position || enemyPos).setY(1.1);
    }, null, 0.36);

    tl.set(this.gameClock, { value: 0.35 }, 0.36);
    tl.to(attacker.position, { y: 0, duration: 0.22, ease: 'power3.in' }, 0.36);
    tl.to(cameraRig, { splineProgress: 0.74, splineFov: 44, splineRoll: THREE.MathUtils.degToRad(14 * facing), duration: 0.34, ease: 'sine.inOut' }, 0.24);

    tl.call(() => {
      cameraRig.setSpeedLines(false);
      this._triggerAnimeImpactFlash(false);
      this._impact(ctx, attacker, target, facing, true, false);
    }, null, 0.58);
    tl.set(this.gameClock, { value: 0.22 }, 0.58);
    tl.to(cameraRig, { splineProgress: 0.88, splineFov: 42, splineRoll: THREE.MathUtils.degToRad(6 * facing), duration: 0.22, ease: 'sine.inOut' }, 0.58);

    tl.set(this.gameClock, { value: 1.0 }, 0.82);
    tl.to(cameraRig, { splineProgress: 1.0, splineFov: 40, splineRoll: 0, duration: 0.24, ease: 'sine.inOut' }, 0.80);
    return true;
  },

  _runFullDirectorCut(ctx, attacker, target, facing, isDark) {
    const startPos = attacker.position.clone();
    const tStartPos = target?.position ? target.position.clone() : startPos.clone().add(new THREE.Vector3(facing * 3.5, 0, 0));
    const handAnchor = attacker.rig?._boneAnchors?.rightHandBone || attacker.rig?.parts?.rightArm?.hand || null;
    const fxColor = isDark ? 0xf21e52 : 0x35bfff;

    const camNow = cameraRig.camera ? cameraRig.camera.position.clone() : new THREE.Vector3(startPos.x, 1.48, 5.4);
    const pClose = new THREE.Vector3(startPos.x - facing * 0.95, 1.25, 2.55);
    const pDash = new THREE.Vector3((startPos.x + tStartPos.x) * 0.5, 1.65, 3.6);
    const pBehindShoulder = new THREE.Vector3(tStartPos.x + facing * 1.95, 2.15, 2.9);
    const pEnd = new THREE.Vector3((startPos.x + tStartPos.x) * 0.5, 1.48, 5.2);

    const curve = new THREE.CatmullRomCurve3([camNow, pClose, pDash, pBehindShoulder, pEnd]);
    cameraRig.beginSpline(curve, startPos.clone().setY(1.22));

    let ambushConnected = false;

    const tl = gsap.timeline({
      onComplete: () => {
        this.gameClock.value = 1;
        gameLoop.clearTimeEffects();
        this._clearDarkSpheres();
        rasenganFX.removeSpheres();
        this._activeAttacker = null;
        this._activeTl = null;
        bus.emit('cinema:bars', { show: false });
        cameraRig.endSpline();
        this._restoreAttackerState(attacker);
      }
    });
    this._activeTl = tl;

    [
      [0.00, 0.50],
      [0.30, 0.35],
      [1.00, 0.60],
      [1.15, 0.08],
      [1.60, 0.30],
      [1.85, 0.05],
      [1.93, 0.25],
      [2.20, 1.00]
    ].forEach(([t, v]) => tl.set(this.gameClock, { value: v }, t));

    tl.call(() => {
      gameLoop.clearTimeEffects();
      bus.emit('silhouette:pulse', { seconds: 2.6 });
      bus.emit('banner:show', {
        title: isDark ? 'DARK GREAT RASGAN!' : 'GREAT RASGAN!',
        sub: isDark ? 'COUNTER WITH TP / DODGE!' : 'CHAKRA SEAL IGNITION',
        ms: 1050
      });
      bus.emit('sfx:callout', {
        phrase: isDark ? 'DARK GREAT RASGAN!' : 'GREAT RASGAN!',
        pitch: isDark ? 0.58 : 0.68,
        rate: 1.02,
        priority: 3
      });
      bus.emit('sfx:play', { id: 'rasgan_charge' });
      rasenganFX.spawnGroundSeal({
        position: attacker.position.clone(),
        duration: 1.6,
        colorA: isDark ? 0xf21e52 : 0x00ccff,
        colorB: isDark ? 0x590da6 : 0xffa614,
        tiltCamera: true
      });
      rasenganFX.spawnBackMandala({
        attacker,
        position: attacker.position.clone(),
        scale: 3.2,
        duration: 1.82,
        color: fxColor
      });
    }, null, 0.00);

    tl.to(cameraRig, { splineProgress: 0.16, splineFov: 40, splineRoll: 0, duration: 0.30, ease: 'sine.inOut' }, 0.00);

    tl.call(() => {
      attacker.anim?.play?.('magic_agni', { force: true, lock: true, timeScale: 5.7, fade: 0.06 });
      if (isDark) {
        this._spawnDarkSphere(handAnchor, attacker.position.clone().setY(1.35), 0.90, 1.55);
      } else {
        rasenganFX.spawn({
          position: attacker.position.clone().setY(1.35),
          anchor: handAnchor,
          scale: 0.90,
          duration: 1.55,
          color: fxColor
        });
      }
      if (handAnchor) {
        const hp = new THREE.Vector3();
        handAnchor.getWorldPosition(hp);
        cameraRig.splineLookAt.copy(hp);
      } else {
        cameraRig.splineLookAt.copy(attacker.position).setY(1.35);
      }
    }, null, 0.30);

    tl.to(cameraRig, { splineProgress: 0.42, splineFov: 30, splineRoll: THREE.MathUtils.degToRad(-6 * facing), duration: 0.70, ease: 'sine.inOut' }, 0.30);

    tl.call(() => {
      attacker.anim?.play?.('sprint_dash', { force: true, lock: true, timeScale: 2.2, fade: 0.04 });
      if (attacker.rig?.modelGroup) attacker.rig.modelGroup.visible = false;
      for (let g = 0; g < 3; g++) {
        setTimeout(() => attacker.rig?.dashGhost?.(isDark ? 0xf21e52 : 0xffd166), g * 35);
      }
      cameraRig.setSpeedLines(true);
      bus.emit('sfx:play', { id: 'yellow_flash' });
    }, null, 1.00);

    tl.to(cameraRig, { splineProgress: 0.58, splineFov: 50, splineRoll: THREE.MathUtils.degToRad(8 * facing), duration: 0.15, ease: 'sine.inOut' }, 1.00);

    tl.call(() => {
      if (attacker.rig?.modelGroup) attacker.rig.modelGroup.visible = true;
      bus.emit('cinema:bars', { show: true });

      const currentTargetPos = target?.position ? target.position.clone() : tStartPos;
      const distFromOrigin = currentTargetPos.distanceTo(startPos);
      const dodged = target && (target.iFrames > 0.05 || distFromOrigin > 8.2);
      ambushConnected = !dodged;

      const arrival = this._safeBehindTargetPos(target, currentTargetPos, facing);
      attacker.position.copy(arrival);
      attacker.facing = currentTargetPos.x >= attacker.position.x ? 1 : -1;

      if (ambushConnected && target && target.alive !== false) {
        target._freezeTimer = Math.max(target._freezeTimer || 0, 1.0);
        target.hitStun = Math.max(target.hitStun || 0, 1.2);
      } else if (dodged) {
        bus.emit('banner:show', { title: 'EVADED!', sub: 'YELLOW FLASH ESCAPE!', ms: 900 });
      }

      const behindLook = currentTargetPos.clone().lerp(attacker.position, 0.38).setY(1.25);
      cameraRig.splineLookAt.copy(behindLook);
    }, null, 1.15);

    tl.to(cameraRig, { splineProgress: 0.72, splineFov: 34, splineRoll: THREE.MathUtils.degToRad(12 * facing), duration: 0.45, ease: 'sine.inOut' }, 1.15);

    tl.call(() => {
      cameraRig.setSpeedLines(false);
      attacker.anim?.play?.('slash', { force: true, lock: true, timeScale: 4.2, fade: 0.04 });
      if (ambushConnected) {
        bus.emit('camera:shake_request', { amount: 0.24, dirX: attacker.facing });
      }
    }, null, 1.60);

    tl.to(attacker.position, { y: 0, duration: 0.25, ease: 'power2.in' }, 1.60);
    tl.to(cameraRig, { splineProgress: 0.84, splineFov: 28, splineRoll: THREE.MathUtils.degToRad(15 * facing), duration: 0.25, ease: 'sine.inOut' }, 1.60);

    // 0.10s dramatic pre-blast audio silence drop (1.75s)
    tl.call(() => {
      bus.emit('sfx:silence_drop', { duration: 0.10 });
    }, null, 1.75);

    tl.call(() => {
      this._triggerAnimeImpactFlash(isDark);
      rasenganFX.removeSpheres();
      this._clearDarkSpheres();
      bus.emit('silhouette:pulse', { seconds: 1.4 });
      bus.emit('fx:wind', { power: 1.0, dir: attacker.facing || facing });

      if (ambushConnected) {
        this._impact(ctx, attacker, target, facing, false, isDark);
      } else {
        const missPos = attacker.position.clone().setY(0.15);
        rasenganFX.burstImpact({ position: missPos, color: fxColor, radius: 3.5 });
        bus.emit('camera:shake_request', { amount: 0.42, dirX: attacker.facing || 1 });
      }
    }, null, 1.85);

    tl.to(cameraRig, { splineProgress: 0.92, splineFov: 52, splineRoll: 0, duration: 0.14, ease: 'power2.out' }, 1.85);
    tl.to(cameraRig, { splineProgress: 1.0, splineFov: 40, splineRoll: 0, duration: 0.20, ease: 'sine.inOut' }, 2.00);
    return true;
  },

  _impact(ctx, attacker, target, facing, isSmall, isDark) {
    const impactPos = target?.position
      ? target.position.clone().setY(1.15)
      : attacker.position.clone().setY(1.15);

    const formMul = isDark ? 1.0 : (ctx?.getFormStats?.()?.damageMul || 1);
    const dmg = (isSmall ? SMALL_DAMAGE : (attacker.isBoss ? 145 : (isDark ? 115 : GREAT_DAMAGE))) * formMul;
    const blastRadius = isSmall ? 2.8 : 4.5;
    const ringColor = isDark ? 0xf21e52 : 0x35bfff;
    const slamDir = attacker.facing || facing || 1;

    gameLoop.clearTimeEffects();
    bus.emit('hitstop:request', { clear: true });

    rasenganFX.burstImpact({
      position: impactPos.clone(),
      color: ringColor,
      radius: blastRadius
    });

    const groundPos = impactPos.clone().setY(0.02);
    bus.emit('great:step', { pos: groundPos, elementColor: ringColor });
    bus.emit('decal:spawn', { position: groundPos, type: 'crack', radius: isSmall ? 1.4 : 2.3 });
    bus.emit('arena:crater', { position: groundPos, radius: isSmall ? 1.4 : 2.3, color: ringColor });

    bus.emit('camera:shake_request', { amount: isSmall ? 0.42 : 0.70, dirX: slamDir });
    bus.emit('sfx:play', { id: 'great_rasgan_impact' });

    if (particleBursts.scene) {
      particleBursts.spawn({
        position: impactPos.clone(),
        color: ringColor,
        color2: isDark ? 0x590da6 : 0xffd166,
        count: isSmall ? 20 : 34,
        speed: isSmall ? 7 : 10,
        spread: isSmall ? 1.1 : 1.6,
        gravity: -5,
        life: 0.55
      });
    }

    const targets = isDark
      ? (target ? [target] : [])
      : (ctx?.enemies?.length ? ctx.enemies : (target ? [target] : []));

    for (const t of targets) {
      if (!t || t.alive === false || t.isEnemy === attacker.isEnemy || t.id === attacker.id) continue;
      const d = target
        ? Math.hypot(t.position.x - target.position.x, (t.position.z || 0) - (target.position.z || 0))
        : Math.hypot(t.position.x - impactPos.x, (t.position.z || 0) - impactPos.z);

      const isMain = t === target;
      if (isMain || d <= blastRadius) {
        healthSystem.takeDamage(t, {
          attacker,
          amount: isMain ? dmg : dmg * 0.45,
          heavy: true,
          crit: isMain,
          element: isDark ? 'dark' : 'tejas',
          knockback: { x: slamDir * (isSmall ? 2.4 : 4.2), z: 0 }
        });
        t.hitStun = Math.max(t.hitStun || 0, isMain ? 1.6 : 0.85);

        if (t.alive !== false && t.hp > 0) {
          knockdown(t, slamDir);
        }

        t.blocking = false;
        t.guardBroken = true;
        if (isMain && !isSmall && !isDark) {
          bus.emit('enemy:guard_break', { enemy: t });
          bus.emit('enemy:energy_drain', { enemy: t, pct: COMBAT_BALANCE.GREAT_COMBO.OPPONENT_ENERGY_DRAIN_PCT });
          bus.emit('enemy:awaken_drain', { enemy: t, amount: COMBAT_BALANCE.GREAT_COMBO.OPPONENT_AWAKEN_DRAIN });
        }
      }
    }
  },

  update(rawDt) {
    const dt = Math.min(rawDt || 0.016, 0.05);
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);
    rasenganFX.update(dt * this.gameClock.value, dt);
    // Note: particleBursts updates itself via loop:tick — no duplicate update here!

    const tmp = new THREE.Vector3();
    for (let i = this._darkSpheres.length - 1; i >= 0; i--) {
      const ds = this._darkSpheres[i];
      ds.age += dt;
      const k = Math.min(1, ds.age / ds.duration);
      if (k >= 1) {
        this._scene?.remove(ds.group);
        ds.mat?.dispose?.();
        ds.ringMat?.dispose?.();
        ds.geo?.dispose?.();
        ds.ringGeo?.dispose?.();
        ds.spiral?.material?.dispose?.();
        this._darkSpheres.splice(i, 1);
        continue;
      }
      if (ds.anchor) {
        ds.anchor.getWorldPosition(tmp);
        ds.group.position.copy(tmp);
      }
      const grow = Math.min(1, ds.age / 0.28);
      ds.group.scale.setScalar(ds.targetScale * (0.22 + 0.78 * (1 - Math.pow(1 - grow, 3))));
      ds.mat.uniforms.time.value = ds.age * 4.8;
      ds.rings.forEach((r, idx) => { r.rotation.z += dt * (idx % 2 ? 15 : -15); });
    }
  },

  dispose() {
    this.cancel();
  }
};