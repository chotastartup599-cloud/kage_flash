// KAGE FLASH — Generic 4-Beat Movie Great Rasgan (Player & AI Dark Great Rasgan + Beam Clash!)
// Supports execute({ attacker, target, isDark, isSmall, free }) for BOTH Player and AI.
// Deep Crimson-Violet shader for AI Dark Great Rasgan (vec3(0.95,0.12,0.32) + vec3(0.35,0.05,0.65)).
// Triggers mid-arena Beam Clash if Player & AI launch Rasgan simultaneously!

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
    gl_FragColor = vec4(c * min(1.0 + f * 0.28, 1.25), 1.0);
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
  _darkSpheres: [],
  _cd: 0,
  _bound: false,
  _ctxRef: null,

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
    }
    if (this._scene) {
      rasenganFX.init(this._scene);
      particleBursts.init(this._scene);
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
    }
    this._darkSpheres.length = 0;
  },

  cancel() {
    this._activeTl?.kill();
    this._activeTl = null;
    this._activeAttacker = null;
    this.gameClock.value = 1;
    this._clearDarkSpheres();
    cameraRig.endSpline?.();
  },

  _spawnDarkSphere(anchor, fallbackPos, scale = 0.85, duration = 1.15) {
    if (!this._scene) return null;
    const group = new THREE.Group();
    if (fallbackPos) group.position.copy(fallbackPos);

    const geo = new THREE.SphereGeometry(0.38, 32, 24);
    const mat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: DARK_BALL_VERT,
      fragmentShader: DARK_BALL_FRAG
    });
    group.add(new THREE.Mesh(geo, mat));

    const ringGeo = new THREE.TorusGeometry(0.46, 0.015, 8, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf21e52,
      transparent: true,
      opacity: 0.82,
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

    group.scale.setScalar(scale * 0.25);
    this._scene.add(group);
    const inst = { group, anchor, mat, ringMat, geo, ringGeo, rings, age: 0, duration, targetScale: scale };
    this._darkSpheres.push(inst);
    return inst;
  },

  _safeBehindTargetPos(target, fallbackPos, facing) {
    const maxBound = (CONST.ARENA?.BOUNDARY_X ?? 9.0) - 0.8;
    const tPos = target?.position || fallbackPos;
    let behindX = tPos.x + facing * 1.1;

    if (Math.abs(tPos.x) >= maxBound - 0.3 || behindX > maxBound || behindX < -maxBound) {
      const nudgedX = THREE.MathUtils.clamp(tPos.x - facing * 1.0, -maxBound + 1.25, maxBound - 1.25);
      if (target?.position) target.position.x = nudgedX;
      behindX = nudgedX + facing * 1.1;
    }

    return new THREE.Vector3(
      THREE.MathUtils.clamp(behindX, -maxBound, maxBound),
      (tPos.y || 0) + 1.2,
      tPos.z || 0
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

  // Backward-compatible cast wrapper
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

  // Generic 4-Beat Movie Executor for BOTH Player and AI
  execute(ctx = {}) {
    const scene = ctx.scene || this._scene || this._ctxRef?.scene;
    const attacker = ctx.attacker || this._ctxRef?.player;
    const target = ctx.target || this._ctxRef?.getTarget?.();
    if (!attacker || !scene) return false;

    const isDark = !!(ctx.isDark || attacker.isEnemy);
    const isSmall = !!ctx.isSmall;

    // Simultaneous Rasgan -> Mid-Arena Beam Clash!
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

    const facing = target?.position
      ? (target.position.x >= attacker.position.x ? 1 : -1)
      : (attacker.facing || (isDark ? -1 : 1));
    attacker.facing = facing;
    attacker.iFrames = Math.max(attacker.iFrames || 0, isSmall ? 1.1 : 2.1);
    if (!isDark) attacker.attackLock = Math.max(attacker.attackLock || 0, isSmall ? 0.92 : 2.0);
    else attacker.hitStun = 0;

    if (isSmall && !isDark) {
      return this._runSmallRasganSequence(ctx, attacker, target, facing);
    }
    return this._runFull4BeatSequence(ctx, attacker, target, facing, isDark);
  },

  _runSmallRasganSequence(ctx, attacker, target, facing) {
    const startPos = attacker.position.clone();
    const enemyPos = target?.position ? target.position.clone() : startPos.clone().add(new THREE.Vector3(facing * 3.2, 0, 0));
    const handAnchor = attacker.rig?._boneAnchors?.rightHandBone || attacker.rig?.parts?.rightArm?.hand || null;

    const camNow = cameraRig.camera ? cameraRig.camera.position.clone() : new THREE.Vector3(startPos.x, 1.65, 8.5);
    const pClose = new THREE.Vector3(startPos.x - facing * 1.4, 1.55, (startPos.z || 0) + 3.9);
    const pOrbit = new THREE.Vector3(enemyPos.x + facing * 2.0, 2.1, (enemyPos.z || 0) + 4.1);
    const pEnd = new THREE.Vector3((startPos.x + enemyPos.x) * 0.5, 1.65, 8.0);
    const curve = new THREE.CatmullRomCurve3([camNow, pClose, pOrbit, pEnd]);
    cameraRig.beginSpline(curve, startPos.clone().setY(1.25));

    const tl = gsap.timeline({
      onComplete: () => {
        this.gameClock.value = 1;
        attacker.position.y = 0;
        this._activeAttacker = null;
        this._activeTl = null;
        cameraRig.endSpline();
      }
    });
    this._activeTl = tl;

    tl.call(() => {
      attacker.rig?.playFBXClip?.('magic_agni', { timeScale: 1.8, fade: 0.06, lock: true });
      rasenganFX.spawnGroundSeal({ position: attacker.position.clone(), duration: 0.9, tiltCamera: false });
      rasenganFX.spawn({ position: attacker.position.clone().setY(1.3), anchor: handAnchor, scale: 0.42, duration: 0.65 });
      bus.emit('banner:show', { title: 'SMALL RASGAN', sub: 'MINI BACK-SLAM', ms: 850 });
      bus.emit('sfx:play', { id: 'rasgan_charge' });
    }, null, 0);

    tl.to(this.gameClock, { value: 0.55, duration: 0.12 }, 0);
    tl.to(cameraRig, { splineProgress: 0.35, splineFov: 45, splineRoll: THREE.MathUtils.degToRad(-8 * facing), duration: 0.22, ease: 'power2.out' }, 0);

    tl.call(() => {
      const arrival = this._safeBehindTargetPos(target, enemyPos, facing);
      attacker.rig?.dashGhost?.(0xffd166);
      bus.emit(CONST.EVENTS.TELEPORT_FLASH, { from: attacker.position.clone(), to: arrival.clone() });
      attacker.position.copy(arrival);
      attacker.facing = (target?.position?.x ?? enemyPos.x) >= attacker.position.x ? 1 : -1;
      attacker.rig?.playFBXClip?.('dive_slam', { timeScale: 1.7, fade: 0.05, lock: true });
      cameraRig.setSpeedLines(true);
      cameraRig.splineLookAt.copy(target?.position || enemyPos).setY(1.1);
      bus.emit('sfx:play', { id: 'yellow_flash' });
    }, null, 0.22);

    tl.to(this.gameClock, { value: 0.45, duration: 0.08 }, 0.22);
    tl.to(attacker.position, { y: 0, duration: 0.24, ease: 'power3.in' }, 0.22);
    tl.to(cameraRig, { splineProgress: 0.72, splineFov: 56, splineRoll: THREE.MathUtils.degToRad(22 * facing), duration: 0.24, ease: 'power2.out' }, 0.22);

    tl.call(() => {
      cameraRig.setSpeedLines(false);
      this._impact(ctx, attacker, target, facing, true, false);
    }, null, 0.46);
    tl.to(this.gameClock, { value: 0.25, duration: 0.05 }, 0.46);
    tl.to(cameraRig, { splineProgress: 0.88, splineFov: 48, splineRoll: THREE.MathUtils.degToRad(10 * facing), duration: 0.22 }, 0.46);

    tl.to(this.gameClock, { value: 1.0, duration: 0.22 }, 0.68);
    tl.to(cameraRig, { splineProgress: 1.0, splineFov: 42, splineRoll: 0, duration: 0.22, ease: 'power2.inOut' }, 0.68);
    return true;
  },

  _runFull4BeatSequence(ctx, attacker, target, facing, isDark) {
    const startPos = attacker.position.clone();
    const tStartPos = target?.position ? target.position.clone() : startPos.clone().add(new THREE.Vector3(facing * 3.5, 0, 0));
    const handAnchor = attacker.rig?._boneAnchors?.rightHandBone || attacker.rig?.parts?.rightArm?.hand || null;

    const camNow = cameraRig.camera ? cameraRig.camera.position.clone() : new THREE.Vector3(startPos.x, 1.65, 8.5);
    const pClose = new THREE.Vector3(startPos.x - facing * 1.35, 1.5, (startPos.z || 0) + 3.5);
    const pDash = new THREE.Vector3((startPos.x + tStartPos.x) * 0.5, 1.75, 4.7);
    const pBackSlam = new THREE.Vector3(tStartPos.x + facing * 2.25, 2.35, (tStartPos.z || 0) + 3.85);
    const pEnd = new THREE.Vector3((startPos.x + tStartPos.x) * 0.5, 1.65, 8.0);

    const curve = new THREE.CatmullRomCurve3([camNow, pClose, pDash, pBackSlam, pEnd]);
    cameraRig.beginSpline(curve, startPos.clone().setY(1.15));

    const tl = gsap.timeline({
      onComplete: () => {
        this.gameClock.value = 1;
        attacker.position.y = 0;
        this._activeAttacker = null;
        this._activeTl = null;
        cameraRig.endSpline();
      }
    });
    this._activeTl = tl;

    // BEAT 1 (0.00s - 0.45s @ 0.5x): Dark silhouette domain + Ground Chakra Seal (Y=0.07)
    tl.call(() => {
      bus.emit('silhouette:pulse', { seconds: 2.3 });
      bus.emit('banner:show', {
        title: isDark ? 'DARK GREAT RASGAN!' : 'GREAT RASGAN!',
        sub: isDark ? 'CRIMSON SOVEREIGN DOMAIN' : 'CHAKRA SEAL IGNITION',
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
        duration: 1.45,
        colorA: isDark ? 0xf21e52 : 0x00ccff,
        colorB: isDark ? 0x590da6 : 0xffa614,
        tiltCamera: true
      });
    }, null, 0);

    tl.to(this.gameClock, { value: 0.5, duration: 0.22, ease: 'power2.out' }, 0);
    tl.to(cameraRig, { splineProgress: 0.24, splineFov: 50, splineRoll: 0, duration: 0.45, ease: 'power2.inOut' }, 0);

    // BEAT 2 (0.45s - 0.90s @ 0.4x): magic_agni hand-up + FOV 43° spline close-up
    tl.call(() => {
      attacker.rig?.playFBXClip?.('magic_agni', { timeScale: 1.35, fade: 0.08, lock: true });
      if (isDark) {
        this._spawnDarkSphere(handAnchor, attacker.position.clone().setY(1.35), 0.85, 0.95);
      } else {
        rasenganFX.spawn({
          position: attacker.position.clone().setY(1.35),
          anchor: handAnchor,
          scale: 0.85,
          duration: 0.95
        });
      }
      cameraRig.splineLookAt.copy(attacker.position).setY(1.32);
    }, null, 0.45);

    tl.to(this.gameClock, { value: 0.4, duration: 0.18, ease: 'power2.out' }, 0.45);
    tl.to(cameraRig, { splineProgress: 0.46, splineFov: 43, splineRoll: THREE.MathUtils.degToRad(-12 * facing), duration: 0.45, ease: 'power2.out' }, 0.45);

    // BEAT 3 (0.90s - 1.24s @ 0.45x slow-mo): sprint_dash + Yellow/Crimson Flash behind (-1.1m, Y+1.2m) + dive_slam + 35° roll
    tl.call(() => {
      attacker.rig?.playFBXClip?.('sprint_dash', { timeScale: 1.85, fade: 0.05, lock: true });
      attacker.rig?.dashGhost?.(isDark ? 0xf21e52 : 0xffd166);
      cameraRig.setSpeedLines(true);
      bus.emit('sfx:play', { id: 'yellow_flash' });

      const arrival = this._safeBehindTargetPos(target, tStartPos, facing);
      attacker.position.copy(arrival);
      attacker.facing = (target?.position?.x ?? tStartPos.x) >= attacker.position.x ? 1 : -1;
      attacker.rig?.playFBXClip?.('dive_slam', { timeScale: 1.85, fade: 0.05, lock: true });
      cameraRig.splineLookAt.copy(target?.position || tStartPos).setY(1.1);
    }, null, 0.90);

    tl.to(this.gameClock, { value: 0.45, duration: 0.08 }, 0.90);
    tl.to(attacker.position, { y: 0, duration: 0.34, ease: 'power2.in' }, 0.90);
    tl.to(cameraRig, { splineProgress: 0.78, splineFov: 58, splineRoll: THREE.MathUtils.degToRad(35 * facing), duration: 0.34, ease: 'power2.out' }, 0.90);

    // BEAT 4 (1.24s - 1.60s @ 0.18x ultra slow-mo): Back-slam detonation + 4.5m shockwave + crater + bounce knockdown!
    tl.call(() => {
      cameraRig.setSpeedLines(false);
      this._impact(ctx, attacker, target, facing, false, isDark);
    }, null, 1.24);

    tl.to(this.gameClock, { value: 0.18, duration: 0.06 }, 1.24);
    tl.to(cameraRig, { splineProgress: 0.92, splineFov: 50, splineRoll: THREE.MathUtils.degToRad(16 * facing), duration: 0.36, ease: 'power2.out' }, 1.24);

    // Recovery (1.60s - 1.88s)
    tl.to(this.gameClock, { value: 1.0, duration: 0.28 }, 1.60);
    tl.to(cameraRig, { splineProgress: 1.0, splineFov: 42, splineRoll: 0, duration: 0.28, ease: 'power2.inOut' }, 1.60);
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

    rasenganFX.burstImpact({
      position: impactPos.clone(),
      color: ringColor,
      radius: blastRadius
    });

    const groundPos = impactPos.clone().setY(0.02);
    bus.emit('great:step', { pos: groundPos, elementColor: ringColor });
    bus.emit('decal:spawn', { position: groundPos, type: 'crack', radius: isSmall ? 1.4 : 2.3 });
    bus.emit('arena:crater', { position: groundPos, radius: isSmall ? 1.4 : 2.3 });

    bus.emit('camera:shake_request', { amount: isSmall ? 0.42 : 0.72 });
    bus.emit('sfx:play', { id: 'great_rasgan_impact' });

    if (particleBursts.scene) {
      particleBursts.spawn({
        position: impactPos.clone(),
        color: ringColor,
        color2: isDark ? 0x590da6 : 0xffd166,
        count: isSmall ? 20 : 32,
        speed: isSmall ? 7 : 10,
        spread: isSmall ? 1.1 : 1.6,
        gravity: -5,
        life: 0.55
      });
    }

    const targets = isDark
      ? (target ? [target] : [])
      : (ctx?.enemies?.length ? ctx.enemies : (target ? [target] : []));
    const slamDir = attacker.facing || facing || 1;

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
        t.hitStun = Math.max(t.hitStun || 0, isMain ? 1.0 : 0.55);

        if (t.alive !== false && t.hp > 0) {
          knockdown(t, slamDir);
          t.rig?.playFBXClip?.('hit_heavy', { timeScale: 1.15, fade: 0.05, lock: true });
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

    // Clear stacked hitstop so Beat 4 runs smoothly at pure gameClock
    bus.emit('hitstop:request', { duration: 0.01, scale: 1.0 });
  },

  update(rawDt) {
    const dt = Math.min(rawDt || 0.016, 0.05);
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);
    rasenganFX.update(dt * this.gameClock.value, dt);
    particleBursts.update?.(dt);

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
        this._darkSpheres.splice(i, 1);
        continue;
      }
      if (ds.anchor) {
        ds.anchor.getWorldPosition(tmp);
        ds.group.position.copy(tmp);
      }
      const grow = Math.min(1, ds.age / 0.24);
      ds.group.scale.setScalar(ds.targetScale * (0.25 + 0.75 * (1 - Math.pow(1 - grow, 3))));
      ds.mat.uniforms.time.value = ds.age * 4.5;
      ds.rings.forEach((r, idx) => { r.rotation.z += dt * (idx % 2 ? 15 : -15); });
    }
  },

  dispose() {
    this.cancel();
  }
};