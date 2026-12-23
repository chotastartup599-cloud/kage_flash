// src/powers/prithvi.js
// KAGE FLASH — PRITHVI: TITAN — EARTHQUAKE FIST (Grounded 7-Step Heavyweight Earth Ultimate — 1.85s)
// 1. Gorilla crouching stance (Y=0) with glowing brown-gold earth aura.
// 2. Ground smash -> deep glowing crack + dust + flying stones + shake.
// 3. Jagged rock mountain trail erupts sequentially toward opponent.
// 4. Giant muscular Stone Gorilla Arm & Fist locks together directly in front of opponent.
// 5. Devastating forward punch (0.15x impact freeze + golden knuckle shockwave + glowing cracks + knockdown).
// 6-7. Fist crumbles back into falling rubble chunks!

import * as THREE from 'three';
import { gsap } from 'gsap';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { particleBursts } from '../fx/particleBursts.js';
import { knockdown } from '../moves/meleeCombos.js';

export default {
  id: 'prithvi',
  kind: 'powers',
  order: 4,
  name: 'Prithvi',
  title: 'Titan Earthquake Fist',
  color: 0xc28e5c,
  color2: 0xffb703,
  energyCost: 20,
  cooldown: 4.8,

  _cd: 0,
  _scene: null,
  _activeTl: null,
  _groups: [],

  init(ctx) {
    this._scene = ctx?.scene || null;
    this._cd = 0;
    this._groups = [];

    bus.on('enemy:damage', (d) => {
      if (d?.element === 'prithvi' && d.enemy) {
        d.enemy.hitStun = Math.max(d.enemy.hitStun || 0, 0.35);
      }
    });
    bus.on(CONST.EVENTS.ROUND_START, () => this._reset());
  },

  _reset() {
    this._cd = 0;
    this._activeTl?.kill();
    this._activeTl = null;
    this._clearGroups();
  },

  _clearGroups() {
    for (const g of this._groups) {
      this._scene?.remove(g);
      g.traverse((o) => {
        if (o.isMesh) {
          o.geometry?.dispose?.();
          o.material?.dispose?.();
        }
      });
    }
    this._groups.length = 0;
  },

  _buildGiantStoneFist(facing = 1) {
    const fist = new THREE.Group();
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x4b3d32,
      emissive: 0xc28e5c,
      emissiveIntensity: 0.42,
      roughness: 0.92,
      flatShading: true
    });
    const crackMat = new THREE.MeshBasicMaterial({
      color: 0xffa614,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending
    });

    // Muscular stone forearm
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.95, 1.05), rockMat);
    arm.position.set(-facing * 0.85, 0.1, 0);
    fist.add(arm);

    // Massive knuckle block
    const palm = new THREE.Mesh(new THREE.DodecahedronGeometry(0.88, 0), rockMat);
    palm.scale.set(1.18, 1.05, 1.15);
    palm.position.set(facing * 0.15, 0.15, 0);
    fist.add(palm);

    // 4 giant stone knuckle plates
    for (let i = 0; i < 4; i++) {
      const k = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.36, 0.34), rockMat);
      k.position.set(facing * 0.72, -0.25 + i * 0.28, (i % 2 === 0 ? 0.24 : -0.24));
      fist.add(k);
    }

    // Glowing magma-gold fissure band between forearm & knuckles
    const vein = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.055, 6, 16), crackMat);
    vein.rotation.y = Math.PI / 2;
    vein.position.set(-facing * 0.18, 0.15, 0);
    fist.add(vein);

    return fist;
  },

  cast(ctx) {
    if (!ctx?.player || this._cd > 0 || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    if (!this._scene) this._scene = ctx?.scene || null;

    const player = ctx.player;
    const facing = player.facing || 1;
    const target = ctx.target || ctx.getTarget?.();
    const startX = player.position.x;
    const targetX = target?.position
      ? THREE.MathUtils.clamp(target.position.x, -CONST.ARENA.BOUNDARY_X + 1.0, CONST.ARENA.BOUNDARY_X - 1.0)
      : THREE.MathUtils.clamp(startX + facing * 4.2, -CONST.ARENA.BOUNDARY_X + 1.0, CONST.ARENA.BOUNDARY_X - 1.0);

    this._cd = this.cooldown;
    this._activeTl?.kill();
    this._clearGroups();

    const tl = gsap.timeline({
      onComplete: () => {
        this._clearGroups();
        this._activeTl = null;
      }
    });
    this._activeTl = tl;

    const rockTrailMat = new THREE.MeshStandardMaterial({
      color: 0x524234,
      emissive: 0xff8c1a,
      emissiveIntensity: 0.28,
      roughness: 0.9,
      flatShading: true
    });

    // STEP 1 (0.00s - 0.35s): Grounded gorilla crouch stance + brown-gold aura
    tl.call(() => {
      player.position.y = 0;
      player.anim?.play?.('crouch', { force: true, lock: true, duration: 1.1 });
      bus.emit('time:slowmo_request', { scale: 0.40, duration: 0.95 });
      bus.emit('silhouette:pulse', { seconds: 2.3 });
      bus.emit('camera:finisher', { duration: 1.75, tiltDeg: 10, focusPos: new THREE.Vector3((startX + targetX) * 0.5, 1.1, 0) });
      bus.emit('banner:show', { title: 'TITAN — EARTHQUAKE FIST', sub: 'GORILLA EARTH SMASH', ms: 1450 });
      bus.emit('sfx:play', { id: 'stone_clap' });
      if (particleBursts.scene) {
        particleBursts.spawn({
          position: player.position.clone().setY(0.5),
          color: 0xc28e5c,
          color2: 0xffb703,
          count: 18,
          speed: 4.5,
          spread: 1.1,
          gravity: -6,
          life: 0.5
        });
      }
    }, null, 0.00);

    // STEP 2 (0.35s): Violent Ground Smash
    tl.call(() => {
      player.anim?.play?.('magic_area', { force: true, lock: true, timeScale: 2.4 });
      const smashPos = new THREE.Vector3(startX + facing * 0.7, 0.02, 0);
      bus.emit('arena:crater', { position: smashPos, radius: 1.8, color: 0xff9f1c });
      bus.emit('camera:shake_request', { amount: 0.55, dirY: -1 });
      bus.emit('fx:wind', { power: 0.6, dir: facing });
      if (particleBursts.scene) {
        particleBursts.spawn({
          position: smashPos.clone().setY(0.25),
          color: 0x8d6e4a,
          color2: 0xffb703,
          count: 26,
          speed: 7.5,
          spread: 1.4,
          gravity: -12,
          life: 0.65
        });
      }
    }, null, 0.35);

    // STEP 3 (0.42s - 0.90s): Jagged Rock Mountain Trail erupts sequentially toward opponent
    const spireCount = 5;
    for (let i = 0; i < spireCount; i++) {
      const t = 0.42 + i * 0.09;
      tl.call(() => {
        if (!this._scene) return;
        const frac = (i + 1) / (spireCount + 1);
        const rx = THREE.MathUtils.lerp(startX + facing * 0.8, targetX - facing * 1.1, frac);
        const spireGeo = new THREE.ConeGeometry(0.45 + i * 0.08, 1.35 + i * 0.25, 6);
        const spire = new THREE.Mesh(spireGeo, rockTrailMat.clone());
        spire.position.set(rx, -0.8, 0);
        spire.rotation.z = -facing * 0.22;
        this._scene.add(spire);
        this._groups.push(spire);

        gsap.to(spire.position, { y: 0.55 + i * 0.08, duration: 0.16, ease: 'power3.out' });
        gsap.to(spire.position, { y: -0.9, duration: 0.32, delay: 0.95, ease: 'power2.in' });
        bus.emit('camera:shake_request', { amount: 0.18, dirY: 1 });
      }, null, t);
    }

    // STEP 4 (0.90s): Giant Muscular Stone Gorilla Arm & Fist emerges in front of opponent
    let fistGroup = null;
    tl.call(() => {
      if (!this._scene) return;
      fistGroup = this._buildGiantStoneFist(facing);
      fistGroup.position.set(targetX - facing * 2.2, -1.2, 0);
      fistGroup.scale.setScalar(0.35);
      this._scene.add(fistGroup);
      this._groups.push(fistGroup);

      gsap.to(fistGroup.position, { y: 1.15, duration: 0.24, ease: 'back.out(1.4)' });
      gsap.to(fistGroup.scale, { x: 1.25, y: 1.25, z: 1.25, duration: 0.24, ease: 'back.out(1.4)' });
    }, null, 0.90);

    // STEP 5 (1.18s): Devastating Forward Knuckle Punch + 0.15x 3-frame hit-stop + golden shockwave!
    tl.call(() => {
      if (fistGroup) {
        gsap.to(fistGroup.position, { x: targetX - facing * 0.3, duration: 0.11, ease: 'power4.in' });
      }
      const impactPos = new THREE.Vector3(targetX, 1.15, 0);
      bus.emit('hitstop:request', { duration: 0.12, scale: 0.15 });
      bus.emit('camera:shake_request', { amount: 0.78, dirX: facing });
      bus.emit('fx:wind', { power: 0.95, dir: facing });
      bus.emit('arena:crater', { position: new THREE.Vector3(targetX, 0.02, 0), radius: 2.5, color: 0xffa614 });
      bus.emit('sfx:play', { id: 'prithvi_clap' });

      if (this._scene) {
        const ringGeo = new THREE.TorusGeometry(0.65, 0.08, 8, 32);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xffd166,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.copy(impactPos);
        ring.rotation.y = Math.PI / 2;
        this._scene.add(ring);
        this._groups.push(ring);
        gsap.to(ring.scale, { x: 3.8, y: 3.8, z: 3.8, duration: 0.38, ease: 'power2.out' });
        gsap.to(ringMat, { opacity: 0, duration: 0.40 });
      }

      if (particleBursts.scene) {
        particleBursts.spawn({
          position: impactPos,
          color: 0xffb703,
          color2: 0x6b5a48,
          count: 34,
          speed: 9.0,
          spread: 1.5,
          gravity: -10,
          life: 0.72
        });
      }

      if (stateMachine.is(STATES.DOJO) && Math.abs(targetX - 2.4) <= 3.8) {
        bus.emit('dojo:bag_hit', { force: 8.5, direction: facing });
      }

      const enemies = ctx.enemies || [];
      const dmg = 140 * (ctx.getFormStats?.()?.damageMul || 1);
      for (const e of enemies) {
        if (!e || e.alive === false) continue;
        if (Math.abs(e.position.x - targetX) <= 3.8) {
          bus.emit('enemy:damage', {
            enemy: e,
            attacker: player,
            amount: dmg,
            heavy: true,
            crit: true,
            element: 'prithvi',
            knockback: { x: facing * 5.0, z: 0 }
          });
          if (e.alive !== false && e.hp > 0) knockdown(e, facing);
        }
      }
    }, null, 1.18);

    // STEP 6-7 (1.35s - 1.85s): Stone Fist crumbles downward back into rubble
    tl.call(() => {
      if (fistGroup) {
        gsap.to(fistGroup.position, { y: -1.4, duration: 0.45, ease: 'power2.in' });
        gsap.to(fistGroup.rotation, { z: -facing * 0.4, duration: 0.45 });
      }
    }, null, 1.38);
  },

  update(dt) {
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);
    this.cooldownRemaining = this._cd;
  },

  dispose() {
    this._reset();
  }
};