// src/animals/naag.js
// KAGE FLASH — NAAG: ABYSSAL DEVOUR (2.6s Slow-Mo Multi-Headed Shadow Serpent Demon)
// 0.0-0.9s: magic_summon ground-seal pose + glowing purple-green serpent mandala (Y=0.07).
// 0.9-1.8s: 3 spectral shadow serpent heads + glowing green poison flames coil around opponent.
// 1.8-2.6s: Coils bind (1.4s freeze) & detonate in poisonous purple-green shockwave + Poison DOT!

import * as THREE from 'three';
import { gsap } from 'gsap';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { particleBursts } from '../fx/particleBursts.js';
import { knockdown } from '../moves/meleeCombos.js';

const NAAG_ENERGY = 15;
const NAAG_DAMAGE = 75;
const NAAG_FREEZE = 1.4;
const NAAG_POISON_DPS = 10;
const NAAG_POISON_DUR = 4.0;

export default {
  id: 'naag',
  kind: 'animals',
  order: 1,
  name: 'Naag',
  title: 'Abyssal Devour',
  energyCost: NAAG_ENERGY,
  damage: NAAG_DAMAGE,
  cooldown: 4.5,

  _scene: null,
  _activeTl: null,
  _objs: [],
  _poisons: [],
  _bound: false,
  _cd: 0,

  init(ctx) {
    this._scene = ctx?.scene || null;
    if (!this._bound) {
      this._bound = true;
      bus.on('loop:tick', ({ dt }) => this.update(dt));
    }
    bus.on('animal:summon', (d) => {
      if (d?.id === 'naag') this.execute(d.ctx || ctx);
    });
  },

  _clearObjs() {
    for (const o of this._objs) {
      this._scene?.remove(o);
      o.traverse?.((c) => {
        if (c.isMesh) {
          c.geometry?.dispose?.();
          c.material?.dispose?.();
        }
      });
    }
    this._objs.length = 0;
  },

  _buildSerpentHead(colorHex = 0x9b5de5, eyeHex = 0x38f2b8) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: 0x220c3b,
      emissive: colorHex,
      emissiveIntensity: 1.35,
      roughness: 0.35
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: eyeHex });

    for (let s = 0; s < 6; s++) {
      const seg = new THREE.Mesh(new THREE.SphereGeometry(0.28 - s * 0.015, 8, 8), mat);
      seg.position.set(Math.sin(s * 0.8) * 0.25, s * 0.35, Math.cos(s * 0.8) * 0.2);
      g.add(seg);
    }

    const head = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.72, 6), mat);
    head.position.set(0, 2.2, 0.32);
    head.rotation.x = Math.PI * 0.5;
    g.add(head);

    for (const es of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 6), eyeMat);
      eye.position.set(es * 0.18, 2.3, 0.55);
      g.add(eye);
    }
    return g;
  },

  execute(ctx) {
    if (this._cd > 0) return false;
    const player = ctx?.player;
    const target = ctx?.target || ctx?.getTarget?.();
    if (!this._scene) this._scene = ctx?.scene || null;
    if (!this._scene || !player) return false;

    this._cd = this.cooldown;
    this._activeTl?.kill();
    this._clearObjs();

    const pos = target?.position
      ? new THREE.Vector3(target.position.x, 0.02, 0)
      : player.position.clone().add(new THREE.Vector3((player.facing || 1) * 3.0, 0.02, 0));

    const heads = [];
    const tl = gsap.timeline({
      onComplete: () => {
        bus.emit('cinema:bars', { show: false });
        this._clearObjs();
        this._activeTl = null;
      }
    });
    this._activeTl = tl;

    // Stage 1 (0.0 - 0.9s): Ground summoning seal pose + dark domain
    tl.call(() => {
      player.anim?.play?.('magic_summon', { force: true, lock: true, timeScale: 1.9 });
      bus.emit('time:slowmo_request', { scale: 0.35, duration: 1.4 });
      bus.emit('silhouette:pulse', { seconds: 2.7 });
      bus.emit('cinema:bars', { show: true });
      bus.emit('camera:summon', { duration: 2.3, focusPos: pos.clone().setY(1.3) });
      bus.emit('banner:show', { title: 'NAAG — ABYSSAL DEVOUR', sub: 'SERPENT DEMON BIND', ms: 1650 });
      bus.emit('sfx:play', { id: 'naag_bind' });
      bus.emit('arena:crater', { position: pos.clone(), radius: 2.3, color: 0x9b5de5 });
    }, null, 0.00);

    // Stage 2 (0.85 - 1.8s): 3 spectral shadow serpent heads erupt & coil around target
    tl.call(() => {
      const xOffsets = [-1.15, 0.0, 1.15];
      xOffsets.forEach((ox, idx) => {
        const serpent = this._buildSerpentHead(idx === 1 ? 0x38f2b8 : 0x9b5de5, idx === 1 ? 0xffd166 : 0x38f2b8);
        serpent.position.set(pos.x + ox, -1.6, idx === 1 ? -0.55 : 0.15);
        serpent.scale.setScalar(idx === 1 ? 1.45 : 1.05);
        this._scene.add(serpent);
        this._objs.push(serpent);
        heads.push(serpent);

        gsap.to(serpent.position, { y: 0.15, duration: 0.45, ease: 'back.out(1.4)', delay: idx * 0.12 });
      });

      if (target && target.alive !== false) {
        target._freezeTimer = Math.max(target._freezeTimer || 0, NAAG_FREEZE);
        target.hitStun = Math.max(target.hitStun || 0, NAAG_FREEZE);
      }

      if (particleBursts.scene) {
        particleBursts.spawn({
          position: pos.clone().setY(0.9),
          color: 0x9b5de5,
          color2: 0x38f2b8,
          count: 28,
          speed: 5.5,
          spread: 1.3,
          gravity: -2,
          life: 0.85
        });
      }
    }, null, 0.85);

    // Stage 3 (1.85 - 2.6s): Poisonous purple-green detonation + Poison DOT!
    tl.call(() => {
      for (const h of heads) {
        gsap.to(h.position, { x: pos.x, duration: 0.16, ease: 'power3.in' });
      }
      bus.emit('camera:shake_request', { amount: 0.60 });
      bus.emit('fx:wind', { power: 0.70, dir: player.facing || 1 });
      bus.emit('arena:crater', { position: pos.clone(), radius: 2.5, color: 0x38f2b8 });

      if (stateMachine.is(STATES.DOJO) && Math.abs(pos.x - 2.4) <= 3.6) {
        bus.emit('dojo:bag_hit', { force: 6.8, direction: player.position.x <= 2.4 ? 1 : -1 });
      }

      const dmg = NAAG_DAMAGE * (ctx?.getFormStats?.()?.damageMul || 1);
      const enemies = ctx?.enemies || (target ? [target] : []);
      for (const e of enemies) {
        if (!e || e.alive === false) continue;
        if (Math.abs(e.position.x - pos.x) <= 3.8) {
          bus.emit('enemy:damage', {
            enemy: e,
            attacker: player,
            amount: dmg,
            heavy: true,
            crit: e === target,
            element: 'prithvi',
            knockback: { x: 0, z: 0 }
          });
          if (e.alive !== false && e.hp > 0) knockdown(e, player.facing || 1);
          this._poisons.push({ enemy: e, timeLeft: NAAG_POISON_DUR, tickAcc: 0, dps: NAAG_POISON_DPS });
        }
      }

      if (particleBursts.scene) {
        particleBursts.spawn({
          position: pos.clone().setY(1.2),
          color: 0x38f2b8,
          color2: 0x9b5de5,
          count: 34,
          speed: 8.2,
          spread: 1.5,
          gravity: -4,
          life: 0.8
        });
      }
    }, null, 1.92);
  },

  update(dt) {
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);
    for (let i = this._poisons.length - 1; i >= 0; i--) {
      const p = this._poisons[i];
      if (!p.enemy || p.enemy.alive === false) {
        this._poisons.splice(i, 1);
        continue;
      }
      p.timeLeft -= dt;
      p.tickAcc += dt;
      if (p.tickAcc >= 0.5) {
        p.tickAcc = 0;
        bus.emit('enemy:damage', {
          enemy: p.enemy,
          amount: p.dps * 0.5,
          isChip: true,
          element: 'prithvi'
        });
      }
      if (p.timeLeft <= 0) this._poisons.splice(i, 1);
    }
  },

  dispose() {
    this._activeTl?.kill();
    this._activeTl = null;
    this._clearObjs();
    this._poisons.length = 0;
  }
};