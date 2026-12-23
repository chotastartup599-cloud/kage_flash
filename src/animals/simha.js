// src/animals/simha.js
// KAGE FLASH — SIMHA: KING OF DESTRUCTION (2.6s Slow-Mo Infernal Fire Lion Ultimate)
// 0.0-0.9s: Wide warrior stance (magic_beam) + dark domain + golden fire aura.
// 0.9-1.8s: Gigantic golden flaming lion face manifests behind caster & opens its blazing jaws.
// 1.8-2.6s: Fiery orange shockwave roar breaks enemy guard, scorches ground, fx:wind=1.0, heavy knockdown!

import * as THREE from 'three';
import { gsap } from 'gsap';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { particleBursts } from '../fx/particleBursts.js';
import { knockdown } from '../moves/meleeCombos.js';

const SIMHA_ENERGY = 20;
const SIMHA_DAMAGE = 90;
const SIMHA_RADIUS = 5.4;

export default {
  id: 'simha',
  kind: 'animals',
  order: 2,
  name: 'Simha',
  title: 'King of Destruction',
  energyCost: SIMHA_ENERGY,
  damage: SIMHA_DAMAGE,
  cooldown: 5.2,

  _scene: null,
  _activeTl: null,
  _objs: [],
  _bound: false,
  _cd: 0,

  init(ctx) {
    this._scene = ctx?.scene || null;
    if (!this._bound) {
      this._bound = true;
      bus.on('loop:tick', ({ dt }) => {
        if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);
      });
    }
    bus.on('animal:summon', (d) => {
      if (d?.id === 'simha') this.execute(d.ctx || ctx);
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

  _buildGiantLion() {
    const g = new THREE.Group();
    const maneMat = new THREE.MeshBasicMaterial({
      color: 0xff6b00,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const faceMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    const face = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, 1), faceMat);
    g.add(face);

    // Massive flaming mane halo
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.85, 4), maneMat);
      spike.position.set(Math.cos(a) * 1.9, Math.sin(a) * 1.9, -0.2);
      spike.rotation.z = a - Math.PI / 2;
      g.add(spike);
    }

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), eyeMat);
      eye.position.set(s * 0.48, 0.25, 1.15);
      g.add(eye);
    }

    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.72), maneMat);
    jaw.position.set(0, -0.68, 0.92);
    g.add(jaw);

    return { group: g, jaw };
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
    const { group: lion, jaw } = this._buildGiantLion();
    lion.position.set(casterPos.x - facing * 0.65, 2.1, -1.0);
    lion.rotation.y = facing > 0 ? 0.35 : -0.35;
    lion.scale.setScalar(0.15);
    this._scene.add(lion);
    this._objs.push(lion);

    const tl = gsap.timeline({
      onComplete: () => {
        bus.emit('cinema:bars', { show: false });
        this._clearObjs();
        this._activeTl = null;
      }
    });
    this._activeTl = tl;

    // Stage 1 (0.0 - 0.9s): Warrior power stance + dark domain
    tl.call(() => {
      player.anim?.play?.('magic_beam', { force: true, lock: true, timeScale: 2.0 });
      bus.emit('time:slowmo_request', { scale: 0.35, duration: 1.45 });
      bus.emit('silhouette:pulse', { seconds: 2.8 });
      bus.emit('cinema:bars', { show: true });
      bus.emit('camera:summon', { duration: 2.3, focusPos: casterPos.clone().setY(1.9) });
      bus.emit('banner:show', { title: 'SIMHA — KING OF DESTRUCTION', sub: 'INFERNAL FIRE LION ROAR', ms: 1650 });
    }, null, 0.00);

    // Stage 2 (0.85 - 1.8s): Giant Golden Flaming Lion manifests & opens jaw
    tl.to(lion.scale, { x: 1.15, y: 1.15, z: 1.15, duration: 0.6, ease: 'back.out(1.2)' }, 0.72);
    tl.to(jaw.position, { y: -1.15, duration: 0.45, ease: 'power2.out' }, 1.25);
    tl.call(() => {
      bus.emit('sfx:play', { id: 'simha_roar' });
      bus.emit('fx:wind', { power: 0.85, dir: facing });
    }, null, 1.30);

    // Stage 3 (1.80 - 2.6s): 3 Fiery Roar Shockwave Rings + Guard Break + Burning Ground!
    tl.call(() => {
      for (let i = 0; i < 3; i++) {
        const rGeo = new THREE.TorusGeometry(0.9 + i * 0.4, 0.12, 8, 32);
        const rMat = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xffd166 : 0xff5a00,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const ring = new THREE.Mesh(rGeo, rMat);
        ring.position.set(casterPos.x + facing * 0.6, 1.4, 0);
        ring.rotation.y = Math.PI / 2;
        this._scene.add(ring);
        this._objs.push(ring);

        gsap.to(ring.position, { x: casterPos.x + facing * (5.2 + i * 0.8), duration: 0.52, ease: 'power2.out' });
        gsap.to(ring.scale, { x: 2.8, y: 2.8, z: 2.8, duration: 0.52 });
        gsap.to(rMat, { opacity: 0, duration: 0.55, delay: 0.12 });
      }

      bus.emit('fx:wind', { power: 1.0, dir: facing });
      bus.emit('camera:shake_request', { amount: 0.72, dirX: facing });
      bus.emit('arena:crater', { position: casterPos.clone().add(new THREE.Vector3(facing * 2.8, 0.02, 0)), radius: 2.8, color: 0xff6b00 });

      if (stateMachine.is(STATES.DOJO) && Math.abs(casterPos.x - 2.4) <= 5.5) {
        bus.emit('dojo:bag_hit', { force: 8.5, direction: facing });
      }

      const dmg = SIMHA_DAMAGE * (ctx?.getFormStats?.()?.damageMul || 1);
      const enemies = ctx?.enemies || (target ? [target] : []);
      for (const e of enemies) {
        if (!e || e.alive === false) continue;
        if (Math.abs(e.position.x - casterPos.x) <= SIMHA_RADIUS + 0.8) {
          bus.emit('enemy:damage', {
            enemy: e,
            attacker: player,
            amount: dmg,
            heavy: true,
            crit: true,
            element: 'agni',
            knockback: { x: facing * 4.8, z: 0 }
          });
          e.blocking = false;
          e.guardBroken = true;
          e._burnTimer = Math.max(e._burnTimer || 0, 3.5);
          if (e.alive !== false && e.hp > 0) knockdown(e, facing);
        }
      }

      if (particleBursts.scene) {
        particleBursts.spawn({
          position: casterPos.clone().add(new THREE.Vector3(facing * 2.0, 1.4, 0)),
          color: 0xff5a00,
          color2: 0xffd166,
          count: 36,
          speed: 9.0,
          spread: 1.5,
          gravity: -4,
          life: 0.78
        });
      }
      gsap.to(lion.scale, { x: 1.55, y: 1.55, z: 1.55, duration: 0.45 });
    }, null, 1.80);
  },

  update() {},

  dispose() {
    this._activeTl?.kill();
    this._activeTl = null;
    this._clearObjs();
  }
};