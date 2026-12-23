// src/powers/agni.js
// KAGE FLASH — AGNI (Dragon Fire Breath Beam — 1.6s Slow-Mo Anime Sequence)
// 0.00s: 'magic_agni' pose + mouth charge orb + 0.45x slow-mo + dark domain.
// 0.32s: Roaring layered fire cone/beam erupts from mouth across arena + fx:wind.
// 0.70s: Scorching explosion + glowing cracks + knockdown + 4.0s Burn DOT.

import * as THREE from 'three';
import { gsap } from 'gsap';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { fireConeFX } from '../fx/fireCone.js';
import { particleBursts } from '../fx/particleBursts.js';
import { knockdown } from '../moves/meleeCombos.js';

const FIRE_RANGE = 6.2;
const BURN_DURATION = 4.0;
const BURN_DPS = 10;

export default {
  id: 'agni',
  kind: 'powers',
  order: 1,
  name: 'Agni',
  title: 'Dragon Fire Breath',
  color: 0xff6b35,
  color2: 0xffd166,
  energyCost: 15,
  cooldown: 3.6,

  _cd: 0,
  _scene: null,
  _burnList: [],
  _activeTl: null,
  _meshes: [],

  init(ctx) {
    this._scene = ctx?.scene || null;
    this._cd = 0;
    this._burnList = [];
    if (this._scene) fireConeFX.init(this._scene);

    bus.on('enemy:damage', (d) => {
      if (d?.element === 'agni' && d.enemy) {
        this._applyBurn(d.enemy, 3.0, BURN_DPS * 0.5);
      }
    });
    bus.on(CONST.EVENTS.ROUND_START, () => this._reset());
  },

  _reset() {
    this._cd = 0;
    this._burnList.length = 0;
    this._activeTl?.kill();
    this._activeTl = null;
    this._clearMeshes();
  },

  _clearMeshes() {
    for (const m of this._meshes) {
      this._scene?.remove(m);
      m.geometry?.dispose?.();
      m.material?.dispose?.();
    }
    this._meshes.length = 0;
  },

  cast(ctx) {
    if (!ctx?.player || this._cd > 0 || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    if (!this._scene) this._scene = ctx?.scene || null;
    if (this._scene) fireConeFX.init(this._scene);

    const player = ctx.player;
    const facing = player.facing || 1;
    const mouthPos = player.position.clone().setY(1.48).add(new THREE.Vector3(facing * 0.35, 0, 0));
    const dir = new THREE.Vector3(facing, 0, 0).normalize();

    this._cd = this.cooldown;
    this._activeTl?.kill();
    this._clearMeshes();

    const tl = gsap.timeline({
      onComplete: () => {
        this._clearMeshes();
        this._activeTl = null;
      }
    });
    this._activeTl = tl;

    // 0.00s: Charge pose + dark pulse + mouth orb
    let chargeOrb = null;
    tl.call(() => {
      player.anim?.play?.('magic_agni', { force: true, lock: true, timeScale: 2.0 });
      bus.emit('time:slowmo_request', { scale: 0.45, duration: 0.90 });
      bus.emit('silhouette:pulse', { seconds: 2.0 });
      bus.emit('camera:finisher', { duration: 1.45, tiltDeg: 10, focusPos: player.position.clone().setY(1.35) });
      bus.emit('banner:show', { title: 'AGNI — DRAGON BREATH', sub: 'FIRE BEAM IGNITION', ms: 1200 });
      bus.emit('sfx:play', { id: 'agni_mouth_fire' });

      if (this._scene) {
        const orbGeo = new THREE.SphereGeometry(0.18, 16, 12);
        const orbMat = new THREE.MeshBasicMaterial({
          color: 0xffd166,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        chargeOrb = new THREE.Mesh(orbGeo, orbMat);
        chargeOrb.position.copy(mouthPos);
        this._scene.add(chargeOrb);
        this._meshes.push(chargeOrb);
        gsap.to(chargeOrb.scale, { x: 2.4, y: 2.4, z: 2.4, duration: 0.30, ease: 'power2.out' });
      }
    }, null, 0.00);

    // 0.32s: Roaring mouth fire cone + beam erupts across arena
    tl.call(() => {
      if (chargeOrb) chargeOrb.visible = false;
      fireConeFX.spawn({
        origin: mouthPos.clone(),
        dir,
        range: FIRE_RANGE,
        color: 0xff5a1f,
        color2: 0xffd166,
        duration: 1.15
      });

      if (this._scene) {
        const beamGeo = new THREE.CylinderGeometry(0.28, 0.95, FIRE_RANGE, 14, 1, true);
        const beamMat = new THREE.MeshBasicMaterial({
          color: 0xff6b35,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide
        });
        const beam = new THREE.Mesh(beamGeo, beamMat);
        beam.position.copy(mouthPos).addScaledVector(dir, FIRE_RANGE * 0.5);
        beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        this._scene.add(beam);
        this._meshes.push(beam);
        gsap.to(beamMat, { opacity: 0, duration: 0.95, ease: 'power2.in' });
      }

      bus.emit('fx:wind', { power: 0.65, dir: facing });
      bus.emit('camera:shake_request', { amount: 0.36, dirX: facing });
    }, null, 0.32);

    // 0.70s: Impact explosion + scorched glowing floor cracks + knockdown + burn DOT
    tl.call(() => {
      const impactPos = mouthPos.clone().addScaledVector(dir, 3.6);
      const groundPos = impactPos.clone().setY(0.02);

      bus.emit('arena:crater', { position: groundPos, radius: 2.0, color: 0xff5a1f });
      bus.emit('decal:spawn', { position: groundPos, type: 'scorch', radius: 2.2 });
      bus.emit('camera:shake_request', { amount: 0.52, dirX: facing });

      if (particleBursts.scene) {
        particleBursts.spawn({
          position: impactPos,
          color: 0xff5a1f,
          color2: 0xffd166,
          count: 28,
          speed: 7.5,
          spread: 1.4,
          gravity: -4,
          life: 0.65
        });
      }

      if (stateMachine.is(STATES.DOJO) && Math.abs(2.4 - mouthPos.x) <= FIRE_RANGE) {
        bus.emit('dojo:bag_hit', { force: 6.2, direction: facing });
      }

      const enemies = ctx.enemies || [];
      const dmg = 105 * (ctx.getFormStats?.()?.damageMul || 1);
      for (const e of enemies) {
        if (!e || e.alive === false) continue;
        const dx = (e.position.x - mouthPos.x) * facing;
        if (dx >= -0.4 && dx <= FIRE_RANGE + 1.2) {
          bus.emit('enemy:damage', {
            enemy: e,
            attacker: player,
            amount: dmg,
            heavy: true,
            crit: true,
            element: 'agni',
            knockback: { x: facing * 4.0, z: 0 }
          });
          if (e.alive !== false && e.hp > 0) {
            knockdown(e, facing);
          }
          this._applyBurn(e, BURN_DURATION, BURN_DPS);
        }
      }
    }, null, 0.70);
  },

  _applyBurn(enemy, duration, dps) {
    let entry = this._burnList.find((b) => b.enemy === enemy);
    if (entry) {
      entry.timeLeft = Math.max(entry.timeLeft, duration);
      entry.dps = Math.max(entry.dps, dps);
    } else {
      this._burnList.push({ enemy, timeLeft: duration, dps, tickAcc: 0 });
    }
  },

  update(dt) {
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);
    this.cooldownRemaining = this._cd;
    fireConeFX.update?.(dt);

    for (let i = this._burnList.length - 1; i >= 0; i--) {
      const b = this._burnList[i];
      if (!b.enemy || b.enemy.alive === false) {
        this._burnList.splice(i, 1);
        continue;
      }
      b.timeLeft -= dt;
      b.tickAcc += dt;
      if (b.tickAcc >= 0.5) {
        b.tickAcc = 0;
        bus.emit('enemy:damage', {
          enemy: b.enemy,
          amount: b.dps * 0.5,
          isChip: true,
          element: 'agni'
        });
      }
      if (b.timeLeft <= 0) this._burnList.splice(i, 1);
    }
  },

  dispose() {
    this._reset();
  }
};