// src/animals/vyaghra.js
// KAGE FLASH — VYAGHRA: RAGNAROK TIGER FANG (2.6s Slow-Mo Thunder Shadow Tiger Ultimate)
// 0.0-0.9s: Crouch pose + giant cyan-white lightning tiger spirit manifests behind caster.
// 0.9-1.9s: 3 rapid Z-shaped lightning slashes with hit-stop & camera shake on each slash.
// 1.9-2.6s: Final giant tiger pounce explosion + electric ground cracks + knockdown!

import * as THREE from 'three';
import { gsap } from 'gsap';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { particleBursts } from '../fx/particleBursts.js';
import { lightningBolts } from '../fx/lightningBolts.js';
import { knockdown } from '../moves/meleeCombos.js';

const VYAGHRA_ENERGY = 20;
const VYAGHRA_DAMAGE = 96;

export default {
  id: 'vyaghra',
  kind: 'animals',
  order: 4,
  name: 'Vyaghra',
  title: 'Ragnarok Tiger Fang',
  energyCost: VYAGHRA_ENERGY,
  damage: VYAGHRA_DAMAGE,
  cooldown: 5.2,

  _scene: null,
  _activeTl: null,
  _objs: [],
  _cd: 0,
  _bound: false,

  init(ctx) {
    this._scene = ctx?.scene || null;
    if (this._scene) lightningBolts.init(this._scene);
    if (!this._bound) {
      this._bound = true;
      bus.on('loop:tick', ({ dt }) => {
        if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);
      });
    }
    bus.on('animal:summon', (d) => {
      if (d?.id === 'vyaghra') this.execute(d.ctx || ctx);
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

  _buildGiantTiger() {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshBasicMaterial({
      color: 0xe8ffff,
      transparent: true,
      opacity: 0.80,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const stripeMat = new THREE.MeshBasicMaterial({
      color: 0x00f5d4,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(1.0, 0), bodyMat);
    head.scale.set(1.25, 1.0, 1.35);
    g.add(head);

    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.55, 4), stripeMat);
      ear.position.set(s * 0.72, 0.85, 0.15);
      g.add(ear);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), new THREE.MeshBasicMaterial({ color: 0x00e5ff }));
      eye.position.set(s * 0.42, 0.18, 1.05);
      g.add(eye);
    }

    for (let i = 0; i < 4; i++) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.12, 0.2), stripeMat);
      stripe.position.set(0, -0.35 + i * 0.28, -0.25);
      g.add(stripe);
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

    const facing = player.facing || 1;
    const casterPos = player.position.clone();
    const targetPos = target?.position ? target.position.clone() : casterPos.clone().add(new THREE.Vector3(facing * 3.5, 0, 0));

    const tiger = this._buildGiantTiger();
    tiger.position.set(casterPos.x - facing * 0.55, 1.9, -0.9);
    tiger.scale.setScalar(0.18);
    this._scene.add(tiger);
    this._objs.push(tiger);

    const tl = gsap.timeline({
      onComplete: () => {
        bus.emit('cinema:bars', { show: false });
        this._clearObjs();
        this._activeTl = null;
      }
    });
    this._activeTl = tl;

    // Stage 1 (0.0 - 0.9s): Crouch attack stance + giant cyan-white lightning tiger behind caster
    tl.call(() => {
      player.anim?.play?.('crouch', { force: true, lock: true, duration: 0.9 });
      bus.emit('time:slowmo_request', { scale: 0.35, duration: 1.45 });
      bus.emit('silhouette:pulse', { seconds: 2.7 });
      bus.emit('cinema:bars', { show: true });
      bus.emit('camera:summon', { duration: 2.3, focusPos: casterPos.clone().setY(1.6) });
      bus.emit('banner:show', { title: 'VYAGHRA — RAGNAROK FANG', sub: 'THUNDER SHADOW TIGER', ms: 1650 });
      bus.emit('sfx:play', { id: 'vyaghra_snarl' });
    }, null, 0.00);

    tl.to(tiger.scale, { x: 1.35, y: 1.35, z: 1.35, duration: 0.58, ease: 'back.out(1.3)' }, 0.35);

    // Stage 2 (0.95s, 1.30s, 1.65s): 3 rapid Z-shaped lightning slashes
    const tilts = [0.65, -0.65, 0.15];
    const times = [0.95, 1.30, 1.65];
    const enemies = ctx?.enemies || (target ? [target] : []);
    const perHit = (VYAGHRA_DAMAGE * 0.65 / 3) * (ctx?.getFormStats?.()?.damageMul || 1);

    times.forEach((t, idx) => {
      tl.call(() => {
        player.anim?.play?.(idx % 2 === 0 ? 'slash' : 'kick_high', { force: true, lock: true, timeScale: 2.0 });
        bus.emit('hitstop:request', { duration: 0.08, scale: 0.12 });
        bus.emit('camera:shake_request', { amount: 0.34, dirX: idx % 2 === 0 ? facing : -facing });
        bus.emit('sfx:play', { id: 'tiger_slash' });

        bus.emit('slash:spawn', {
          position: targetPos.clone().setY(1.25),
          facing: idx % 2 === 0 ? facing : -facing,
          tiltZ: tilts[idx],
          color: idx === 2 ? 0xffffff : 0x00f5d4,
          scale: 1.65,
          life: 0.32,
          spin: 5.5
        });

        for (const e of enemies) {
          if (!e || e.alive === false) continue;
          if (Math.abs(e.position.x - targetPos.x) <= 5.5) {
            bus.emit('enemy:damage', {
              enemy: e,
              attacker: player,
              amount: perHit,
              heavy: true,
              element: 'vayu',
              knockback: { x: facing * 1.4, z: 0 }
            });
          }
        }
      }, null, t);
    });

    // Stage 3 (2.05s): Giant Tiger Pounce Explosion + electric cracks + knockdown!
    tl.call(() => {
      gsap.to(tiger.position, { x: targetPos.x, y: 1.15, z: 0, duration: 0.16, ease: 'power3.in' });
    }, null, 1.88);

    tl.call(() => {
      lightningBolts.strike({ position: new THREE.Vector3(targetPos.x, 0, 0), color: 0x00f5d4, skyHeight: 11, duration: 0.35 });
      bus.emit('arena:crater', { position: targetPos.clone().setY(0.02), radius: 2.6, color: 0x00f5d4 });
      bus.emit('fx:wind', { power: 0.9, dir: facing });
      bus.emit('camera:shake_request', { amount: 0.72, dirX: facing });

      if (stateMachine.is(STATES.DOJO) && Math.abs(targetPos.x - 2.4) <= 3.8) {
        bus.emit('dojo:bag_hit', { force: 8.5, direction: facing });
      }

      const finDmg = VYAGHRA_DAMAGE * 0.45 * (ctx?.getFormStats?.()?.damageMul || 1);
      for (const e of enemies) {
        if (!e || e.alive === false) continue;
        if (Math.abs(e.position.x - targetPos.x) <= 5.2) {
          bus.emit('enemy:damage', {
            enemy: e,
            attacker: player,
            amount: finDmg,
            heavy: true,
            crit: true,
            element: 'vayu',
            knockback: { x: facing * 4.5, z: 0 }
          });
          if (e.alive !== false && e.hp > 0) knockdown(e, facing);
        }
      }

      if (particleBursts.scene) {
        particleBursts.spawn({
          position: targetPos.clone().setY(1.1),
          color: 0x00f5d4,
          color2: 0xffffff,
          count: 34,
          speed: 9.0,
          spread: 1.5,
          gravity: -5,
          life: 0.7
        });
      }
      gsap.to(tiger.scale, { x: 2.1, y: 2.1, z: 2.1, duration: 0.38 });
    }, null, 2.06);
  },

  update() {},

  dispose() {
    this._activeTl?.kill();
    this._activeTl = null;
    this._clearObjs();
  }
};