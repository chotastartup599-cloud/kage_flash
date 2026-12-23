// src/powers/jal.js
// KAGE FLASH — JAL (Hydro Water Dragon Laser — 1.65s Slow-Mo Anime Sequence)
// 0.00s: 'magic_beam' pose + blue chakra ring + 0.45x slow-mo.
// 0.30s: High-pressure spiraling cyan-blue laser + 5 rotating advancing water rings.
// 0.68s: Heavy hydro splash shockwave + glowing water crack + slow/steam debuff + knockdown.

import * as THREE from 'three';
import { gsap } from 'gsap';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { particleBursts } from '../fx/particleBursts.js';
import { knockdown } from '../moves/meleeCombos.js';

const BEAM_RANGE = 10.0;

export default {
  id: 'jal',
  kind: 'powers',
  order: 3,
  name: 'Jal',
  title: 'Water Dragon Laser',
  color: 0x00b4d8,
  color2: 0x90e0ef,
  energyCost: 15,
  cooldown: 4.0,

  _cd: 0,
  _scene: null,
  _activeTl: null,
  _beamObjs: [],
  _slowList: [],

  init(ctx) {
    this._scene = ctx?.scene || null;
    this._cd = 0;
    this._beamObjs = [];
    this._slowList = [];

    bus.on('enemy:damage', (d) => {
      if (d?.element === 'jal' && d.enemy) {
        this._applySlow(d.enemy, 2.5, 0.6);
      }
    });
    bus.on(CONST.EVENTS.ROUND_START, () => this._reset());
  },

  _reset() {
    this._cd = 0;
    this._activeTl?.kill();
    this._activeTl = null;
    this._clearBeams();
    this._slowList.length = 0;
  },

  _clearBeams() {
    for (const o of this._beamObjs) {
      this._scene?.remove(o);
      o.geometry?.dispose?.();
      o.material?.dispose?.();
    }
    this._beamObjs.length = 0;
  },

  cast(ctx) {
    if (!ctx?.player || this._cd > 0 || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    if (!this._scene) this._scene = ctx?.scene || null;

    const player = ctx.player;
    const facing = player.facing || 1;
    const origin = player.position.clone().setY(1.32).add(new THREE.Vector3(facing * 0.45, 0, 0));
    const dir = new THREE.Vector3(facing, 0, 0).normalize();

    this._cd = this.cooldown;
    this._activeTl?.kill();
    this._clearBeams();

    const tl = gsap.timeline({
      onComplete: () => {
        this._clearBeams();
        this._activeTl = null;
      }
    });
    this._activeTl = tl;

    // 0.00s: Summon pose + slow-mo + focus camera
    tl.call(() => {
      player.anim?.play?.('magic_beam', { force: true, lock: true, timeScale: 2.0 });
      bus.emit('time:slowmo_request', { scale: 0.45, duration: 0.85 });
      bus.emit('silhouette:pulse', { seconds: 2.1 });
      bus.emit('camera:finisher', { duration: 1.45, tiltDeg: 8, focusPos: player.position.clone().setY(1.3) });
      bus.emit('banner:show', { title: 'JAL — WATER DRAGON BEAM', sub: 'HYDRO PRESSURE LASER', ms: 1250 });
      bus.emit('sfx:play', { id: 'jal_beam' });
    }, null, 0.00);

    // 0.30s: Spiraling cyan-blue pressurized laser + 5 rotating water rings
    tl.call(() => {
      if (this._scene) {
        const coreGeo = new THREE.CylinderGeometry(0.16, 0.22, BEAM_RANGE, 12, 1, true);
        const coreMat = new THREE.MeshBasicMaterial({
          color: 0xdff8ff,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide
        });
        const core = new THREE.Mesh(coreGeo, coreMat);
        core.position.copy(origin).addScaledVector(dir, BEAM_RANGE * 0.5);
        core.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        this._scene.add(core);
        this._beamObjs.push(core);

        const outerGeo = new THREE.CylinderGeometry(0.38, 0.54, BEAM_RANGE, 14, 1, true);
        const outerMat = new THREE.MeshBasicMaterial({
          color: 0x00b4d8,
          transparent: true,
          opacity: 0.68,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide
        });
        const outer = new THREE.Mesh(outerGeo, outerMat);
        outer.position.copy(origin).addScaledVector(dir, BEAM_RANGE * 0.5);
        outer.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        this._scene.add(outer);
        this._beamObjs.push(outer);

        for (let i = 0; i < 5; i++) {
          const rGeo = new THREE.TorusGeometry(0.55 + (i % 2) * 0.14, 0.045, 8, 28);
          const rMat = new THREE.MeshBasicMaterial({
            color: i % 2 === 0 ? 0x90e0ef : 0x00e5ff,
            transparent: true,
            opacity: 0.9,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          });
          const ring = new THREE.Mesh(rGeo, rMat);
          ring.position.copy(origin).addScaledVector(dir, 0.8 + i * 0.5);
          ring.rotation.y = Math.PI / 2;
          this._scene.add(ring);
          this._beamObjs.push(ring);

          gsap.to(ring.position, {
            x: origin.x + dir.x * (BEAM_RANGE * (0.4 + i * 0.14)),
            duration: 0.55 + i * 0.08,
            ease: 'power2.out'
          });
          gsap.to(ring.scale, { x: 1.85, y: 1.85, z: 1.85, duration: 0.65 });
          gsap.to(rMat, { opacity: 0, duration: 0.75, delay: 0.35 });
        }

        gsap.to([coreMat, outerMat], { opacity: 0, duration: 0.72, delay: 0.55, ease: 'power2.in' });
      }
      bus.emit('fx:wind', { power: 0.55, dir: facing });
      bus.emit('camera:shake_request', { amount: 0.38, dirX: facing });
    }, null, 0.30);

    // 0.68s: Hydro splash shockwave + damage + knockdown + slow status
    tl.call(() => {
      if (stateMachine.is(STATES.DOJO) && (2.4 - origin.x) * facing >= 0) {
        bus.emit('dojo:bag_hit', { force: 6.4, direction: facing });
      }

      const splashPos = origin.clone().addScaledVector(dir, 4.2);
      bus.emit('arena:crater', { position: splashPos.clone().setY(0.02), radius: 1.9, color: 0x00b4d8 });
      if (particleBursts.scene) {
        particleBursts.spawn({
          position: splashPos,
          color: 0x00b4d8,
          color2: 0xffffff,
          count: 28,
          speed: 7.2,
          spread: 1.4,
          gravity: -6,
          life: 0.62
        });
      }

      const enemies = ctx.enemies || [];
      const dmg = 110 * (ctx.getFormStats?.()?.damageMul || 1);
      for (const e of enemies) {
        if (!e || e.alive === false) continue;
        const t = (e.position.x - origin.x) * facing;
        if (t < -0.3 || t > BEAM_RANGE) continue;
        bus.emit('enemy:damage', {
          enemy: e,
          attacker: player,
          amount: dmg,
          heavy: true,
          crit: true,
          element: 'jal',
          knockback: { x: facing * 4.2, z: 0 }
        });
        if (e.alive !== false && e.hp > 0) knockdown(e, facing);
        this._applySlow(e, 3.5, 0.55);
      }

      bus.emit('camera:shake_request', { amount: 0.48, dirX: facing });
    }, null, 0.68);
  },

  _applySlow(enemy, duration, mul) {
    enemy._slowTimer = Math.max(enemy._slowTimer || 0, duration);
    enemy._slowMul = Math.min(enemy._slowMul ?? 1, mul);
    let entry = this._slowList.find((s) => s.enemy === enemy);
    if (!entry) this._slowList.push({ enemy, timeLeft: duration });
    else entry.timeLeft = Math.max(entry.timeLeft, duration);
  },

  update(dt) {
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);
    this.cooldownRemaining = this._cd;

    for (let i = this._slowList.length - 1; i >= 0; i--) {
      const s = this._slowList[i];
      if (!s.enemy || s.enemy.alive === false) {
        this._slowList.splice(i, 1);
        continue;
      }
      s.timeLeft -= dt;
      if (s.timeLeft <= 0) {
        s.enemy._slowTimer = 0;
        s.enemy._slowMul = 1;
        this._slowList.splice(i, 1);
      }
    }
  },

  dispose() {
    this._reset();
  }
};