// KAGE FLASH — 4-Beat Movie-Style Great Rasgan Back-Slam + Small Rasgan Fallback
// Renders at 60 FPS while GSAP timeline tweens gameClock.value & CatmullRomCurve3 spline camera:
//   Beat 1 (0.00s-0.45s @ 0.5x): Silhouette mode + Ground Chakra Seal (Y=0.02)
//   Beat 2 (0.45s-0.90s @ 0.4x): magic_agni hand-up pose + Fresnel Rasengan + FOV 43° close-up
//   Beat 3 (0.90s-1.18s @ 1.0x): sprint_dash + speedLines + Yellow Flash behind (-1.1m, Y+1.2m) dive_slam + 35° Dutch roll
//   Beat 4 (1.18s-1.53s @ 0.16x): Translucent 4.5m shockwave ring + knockdown + ground crater cracks

import * as THREE from 'three';
import { gsap } from 'gsap';
import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { rasenganFX } from '../fx/shaderRasengan.js';
import { particleBursts } from '../fx/particleBursts.js';
import { cameraRig } from '../scene/cameraRig.js';
import { healthSystem } from '../stats/healthSystem.js';
import { knockdown } from '../moves/meleeCombos.js';

const RASGAN_ENERGY = 40;
const GREAT_DAMAGE = 190;
const SMALL_DAMAGE = 105;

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
  _cd: 0,
  _bound: false,
  _ctxRef: null,

  init(ctx) {
    this._ctxRef = ctx;
    this._scene = ctx?.scene || null;
    if (!this._bound) {
      this._bound = true;
      bus.on('loop:tick', ({ rawDt }) => this.update(rawDt ?? 0.016));
      bus.on('special:rasgan_cast', (d) => this.cast(d?.ctx || this._ctxRef, d));
      bus.on('player:rasgan_request', (d) => this.cast(this._ctxRef, d));
      bus.on(CONST.EVENTS.ROUND_START, () => this.cancel());
    }
    if (this._scene) {
      rasenganFX.init(this._scene);
      particleBursts.init(this._scene);
    }
  },

  cancel() {
    this._activeTl?.kill();
    this._activeTl = null;
    this.gameClock.value = 1;
    cameraRig.endSpline?.();
  },

  cast(ctx, opts = {}) {
    const scene = ctx?.scene || this._scene;
    const player = ctx?.player;
    const target = opts?.target || ctx?.target || ctx?.getTarget?.();
    if (!player || !scene) return false;
    if (!opts.free && this._cd > 0) return false;

    const isMini = !!opts.mini;

    if (!opts.free) {
      let allowed = false;
      bus.emit('energy:spend_request', {
        amount: isMini ? 35 : RASGAN_ENERGY,
        reason: isMini ? 'small_rasgan' : 'great_rasgan',
        onResult: (ok) => { allowed = ok; }
      });
      if (!allowed) return false;
      this._cd = isMini ? 2.5 : this.cooldown;
    } else {
      this._cd = 1.0;
    }

    if (!this._scene) this._scene = scene;
    rasenganFX.init(scene);
    particleBursts.init(scene);

    this.cancel();

    const facing = target?.position
      ? (target.position.x >= player.position.x ? 1 : -1)
      : (player.facing || 1);
    player.facing = facing;
    player.iFrames = Math.max(player.iFrames || 0, 1.8);
    player.attackLock = Math.max(player.attackLock || 0, isMini ? 0.7 : 1.65);

    if (isMini) {
      return this._runSmallRasgan(ctx, player, target, facing);
    }
    return this._runGreatMovieSequence(ctx, player, target, facing);
  },

  _runSmallRasgan(ctx, player, target, facing) {
    // Fast Small Rasgan: 0.40m sphere, 0.22s charge, front dash slam, 105 HP dmg
    const handAnchor = player.rig?._boneAnchors?.rightHandBone || player.rig?.parts?.rightArm?.hand || null;
    player.rig?.playFBXClip?.('magic_agni', { timeScale: 1.75, fade: 0.06, lock: true });
    bus.emit('banner:show', { title: 'SMALL RASGAN', sub: 'MINI SPIRAL STRIKE', ms: 850 });
    bus.emit('sfx:play', { id: 'rasgan_charge' });

    rasenganFX.spawn({
      position: player.position.clone().setY(1.25),
      anchor: handAnchor,
      scale: 0.40,
      duration: 0.48
    });

    const startX = player.position.x;
    const tl = gsap.timeline({
      onComplete: () => {
        this.gameClock.value = 1;
        this._activeTl = null;
      }
    });
    this._activeTl = tl;

    tl.to(this.gameClock, { value: 0.65, duration: 0.22, ease: 'power2.out' }, 0);
    tl.call(() => {
      player.rig?.playFBXClip?.('sprint_dash', { timeScale: 1.9, fade: 0.05, lock: true });
    }, null, 0.22);

    const destX = target?.position
      ? THREE.MathUtils.clamp(target.position.x - facing * 1.2, -CONST.ARENA.BOUNDARY_X + 0.8, CONST.ARENA.BOUNDARY_X - 0.8)
      : THREE.MathUtils.clamp(startX + facing * 3.0, -CONST.ARENA.BOUNDARY_X + 0.8, CONST.ARENA.BOUNDARY_X - 0.8);

    tl.to(player.position, { x: destX, duration: 0.16, ease: 'expo.out' }, 0.22);
    tl.to(this.gameClock, { value: 0.2, duration: 0.12 }, 0.38);
    tl.call(() => this._impact(ctx, player, target, facing, true), null, 0.38);
    tl.to(this.gameClock, { value: 1, duration: 0.18 }, 0.50);
    return true;
  },

  _runGreatMovieSequence(ctx, player, target, facing) {
    const startPos = player.position.clone();
    const enemyPos = target?.position ? target.position.clone() : startPos.clone().add(new THREE.Vector3(facing * 3.5, 0, 0));
    const handAnchor = player.rig?._boneAnchors?.rightHandBone || player.rig?.parts?.rightArm?.hand || null;

    // Build CatmullRomCurve3 spline camera path
    const camNow = cameraRig.camera ? cameraRig.camera.position.clone() : new THREE.Vector3(startPos.x, 1.65, 8.5);
    const pClose = new THREE.Vector3(startPos.x - facing * 1.35, 1.45, (startPos.z || 0) + 3.4);
    const pDash = new THREE.Vector3((startPos.x + enemyPos.x) * 0.5, 1.75, 4.6);
    const pBackSlam = new THREE.Vector3(enemyPos.x + facing * 2.2, 2.35, (enemyPos.z || 0) + 3.8);
    const pEnd = new THREE.Vector3((startPos.x + enemyPos.x) * 0.5, 1.65, 7.8);

    const curve = new THREE.CatmullRomCurve3([camNow, pClose, pDash, pBackSlam, pEnd]);
    cameraRig.beginSpline(curve, startPos.clone().setY(1.3));

    const tl = gsap.timeline({
      onComplete: () => {
        this.gameClock.value = 1;
        player.position.y = 0;
        cameraRig.endSpline();
        this._activeTl = null;
      }
    });
    this._activeTl = tl;

    // =========================================================================
    // BEAT 1 (0.00s - 0.45s @ 0.5x): Silhouette Mode + Ground Chakra Seal (Y=0.02)
    // =========================================================================
    tl.call(() => {
      bus.emit('silhouette:pulse', { seconds: 2.2 });
      bus.emit('banner:show', { title: 'GREAT RASGAN', sub: 'CHAKRA SEAL IGNITION', ms: 900 });
      bus.emit('sfx:play', { id: 'rasgan_charge' });
      rasenganFX.spawnGroundSeal({ position: player.position.clone(), duration: 1.35 });
    }, null, 0);

    tl.to(this.gameClock, { value: 0.5, duration: 0.25, ease: 'power2.out' }, 0);
    tl.to(cameraRig, {
      splineProgress: 0.22,
      splineFov: 50,
      splineRoll: 0,
      duration: 0.45,
      ease: 'power2.inOut'
    }, 0);

    // =========================================================================
    // BEAT 2 (0.45s - 0.90s @ 0.4x): Hand-Up magic_agni + Fresnel Rasengan + FOV 43° Close-Up
    // =========================================================================
    tl.call(() => {
      player.rig?.playFBXClip?.('magic_agni', { timeScale: 1.15, fade: 0.08, lock: true });
      rasenganFX.spawn({
        position: player.position.clone().setY(1.35),
        anchor: handAnchor,
        scale: 0.85,
        duration: 0.95
      });
      cameraRig.splineLookAt.copy(player.position).setY(1.35);
    }, null, 0.45);

    tl.to(this.gameClock, { value: 0.4, duration: 0.2, ease: 'power2.out' }, 0.45);
    tl.to(cameraRig, {
      splineProgress: 0.45,
      splineFov: 43,
      splineRoll: THREE.MathUtils.degToRad(-12 * facing),
      duration: 0.45,
      ease: 'power2.out'
    }, 0.45);

    // =========================================================================
    // BEAT 3 (0.90s - 1.18s @ 1.0x): sprint_dash + SpeedLines + Yellow Flash Behind -> dive_slam + 35° Roll
    // =========================================================================
    tl.call(() => {
      player.rig?.playFBXClip?.('sprint_dash', { timeScale: 1.85, fade: 0.05, lock: true });
      cameraRig.setSpeedLines(true);
      bus.emit('sfx:play', { id: 'yellow_flash' });
      if (target?.position) cameraRig.splineLookAt.copy(target.position).setY(1.25);
    }, null, 0.90);

    tl.to(this.gameClock, { value: 1.0, duration: 0.12, ease: 'expo.out' }, 0.90);
    tl.to(cameraRig, {
      splineProgress: 0.72,
      splineFov: 62,
      splineRoll: THREE.MathUtils.degToRad(35 * facing),
      duration: 0.28,
      ease: 'power2.out'
    }, 0.90);

    const dashMidX = THREE.MathUtils.lerp(startPos.x, enemyPos.x, 0.65);
    tl.to(player.position, { x: dashMidX, duration: 0.15, ease: 'power2.in' }, 0.90);

    // Vanish in Yellow Flash & reappear mid-air behind enemy (-1.1m behind, Y + 1.2m) in dive_slam
    tl.call(() => {
      const liveTarget = (target && target.alive !== false) ? target : ctx?.getTarget?.();
      const tPos = liveTarget?.position || enemyPos;
      const behindX = THREE.MathUtils.clamp(
        tPos.x + facing * 1.1,
        -CONST.ARENA.BOUNDARY_X + 0.8,
        CONST.ARENA.BOUNDARY_X - 0.8
      );
      player.rig?.spawnAfterimage?.(0xffd166);
      bus.emit(CONST.EVENTS.TELEPORT_FLASH, { from: player.position.clone(), to: new THREE.Vector3(behindX, 1.2, tPos.z || 0) });
      player.position.set(behindX, (tPos.y || 0) + 1.2, tPos.z || 0);
      player.facing = tPos.x >= player.position.x ? 1 : -1;
      player.rig?.playFBXClip?.('dive_slam', { timeScale: 1.55, fade: 0.05, lock: true });
      cameraRig.splineLookAt.copy(tPos).setY(1.1);
    }, null, 1.05);

    tl.to(player.position, { y: 0, duration: 0.13, ease: 'power3.in' }, 1.05);

    // =========================================================================
    // BEAT 4 (1.18s - 1.53s @ 0.16x): Ultra Slow-Mo Impact, 4.5m Ring, Knockdown, Craters
    // =========================================================================
    tl.call(() => {
      cameraRig.setSpeedLines(false);
      this._impact(ctx, player, target, facing, false);
    }, null, 1.18);

    tl.to(this.gameClock, { value: 0.16, duration: 0.06 }, 1.18);
    tl.to(cameraRig, {
      splineProgress: 0.88,
      splineFov: 50,
      splineRoll: THREE.MathUtils.degToRad(18 * facing),
      duration: 0.35,
      ease: 'power2.out'
    }, 1.18);

    // Smooth recovery back to eye-level framing
    tl.to(this.gameClock, { value: 1.0, duration: 0.25 }, 1.53);
    tl.to(cameraRig, {
      splineProgress: 1.0,
      splineFov: 42,
      splineRoll: 0,
      duration: 0.25,
      ease: 'power2.inOut'
    }, 1.53);

    return true;
  },

  _impact(ctx, player, target, facing, isMini) {
    const liveTarget = (target && target.alive !== false) ? target : ctx?.getTarget?.();
    const impactPos = liveTarget?.position
      ? liveTarget.position.clone().setY(1.15)
      : player.position.clone().setY(1.15);

    const formMul = ctx?.getFormStats?.()?.damageMul || 1;
    const dmg = (isMini ? SMALL_DAMAGE : GREAT_DAMAGE) * formMul;
    const blastRadius = isMini ? 3.0 : 4.5;

    rasenganFX.burstImpact({
      position: impactPos.clone(),
      color: 0x35bfff,
      radius: blastRadius
    });

    const groundPos = impactPos.clone().setY(0.02);
    bus.emit('great:step', { pos: groundPos, elementColor: 0x35bfff });
    bus.emit('decal:spawn', { position: groundPos, type: 'crack', radius: isMini ? 1.4 : 2.3 });
    bus.emit('arena:crater', { position: groundPos, radius: isMini ? 1.4 : 2.3 });

    bus.emit('camera:shake_request', { amount: isMini ? 0.45 : 0.78 });
    bus.emit('sfx:play', { id: 'great_rasgan_impact' });
    bus.emit('banner:show', {
      title: isMini ? 'SMALL RASGAN!' : 'GREAT RASGAN!',
      sub: isMini ? 'SPIRAL IMPACT' : 'YELLOW FLASH BACK-SLAM',
      ms: isMini ? 950 : 1400
    });

    if (particleBursts.scene) {
      particleBursts.spawn({
        position: impactPos.clone(),
        color: 0x36caff,
        color2: 0xffd166,
        count: isMini ? 20 : 32,
        speed: isMini ? 7 : 10,
        spread: isMini ? 1.1 : 1.6,
        gravity: -5,
        life: 0.55
      });
    }

    const enemies = ctx?.enemies || (liveTarget ? [liveTarget] : []);
    const slamDir = player.facing || facing || 1;

    for (const e of enemies) {
      if (!e || e.alive === false || e.isEnemy === player.isEnemy || e.id === player.id) continue;
      const d = liveTarget
        ? Math.hypot(e.position.x - liveTarget.position.x, (e.position.z || 0) - (liveTarget.position.z || 0))
        : Math.hypot(e.position.x - impactPos.x, (e.position.z || 0) - impactPos.z);

      const isMain = e === liveTarget;
      if (isMain || d <= blastRadius) {
        healthSystem.takeDamage(e, {
          attacker: player,
          amount: isMain ? dmg : dmg * 0.45,
          heavy: true,
          crit: isMain,
          element: 'tejas',
          knockback: { x: slamDir * (isMini ? 2.4 : 4.2), z: 0 }
        });
        e.hitStun = Math.max(e.hitStun || 0, isMain ? 1.05 : 0.55);

        if (e.alive !== false && e.hp > 0) {
          knockdown(e, slamDir);
          e.rig?.playFBXClip?.('hit_heavy', { timeScale: 1.1, fade: 0.05, lock: true });
        }

        e.blocking = false;
        e.guardBroken = true;
        if (isMain && !isMini) {
          bus.emit('enemy:guard_break', { enemy: e });
          bus.emit('enemy:energy_drain', { enemy: e, pct: COMBAT_BALANCE.GREAT_COMBO.OPPONENT_ENERGY_DRAIN_PCT });
          bus.emit('enemy:awaken_drain', { enemy: e, amount: COMBAT_BALANCE.GREAT_COMBO.OPPONENT_AWAKEN_DRAIN });
        }
      }
    }
  },

  update(rawDt) {
    const dt = Math.min(rawDt || 0.016, 0.05);
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);
    rasenganFX.update(dt * this.gameClock.value);
    particleBursts.update?.(dt * this.gameClock.value);
  },

  dispose() {
    this.cancel();
  }
};