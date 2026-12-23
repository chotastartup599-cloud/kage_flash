// src/animals/garuda.js
// KAGE FLASH — GARUDA: SKY DEVOURER (2.6s Slow-Mo Half-Screen Electric Eagle Ultimate)
// 0.0-0.9s: magic_area summoning pose + dark domain + electric chakra ring + cinema bars.
// 0.9-1.8s: Gigantic electric eagle with wide spread wings & falling feathers manifests in sky.
// 1.8-2.6s: Lifts target 3.2m & slams into glowing electric ground crater + fx:wind + knockdown!

import * as THREE from 'three';
import { gsap } from 'gsap';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { particleBursts } from '../fx/particleBursts.js';
import { lightningBolts } from '../fx/lightningBolts.js';
import { knockdown } from '../moves/meleeCombos.js';

const GARUDA_ENERGY = 20;
const GARUDA_DAMAGE = 95;
const GARUDA_LIFT = 3.2;

export default {
  id: 'garuda',
  kind: 'animals',
  order: 3,
  name: 'Garuda',
  title: 'Sky Devourer',
  energyCost: GARUDA_ENERGY,
  damage: GARUDA_DAMAGE,
  cooldown: 5.5,

  _scene: null,
  _activeTl: null,
  _objs: [],
  _bound: false,
  _cd: 0,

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
      if (d?.id === 'garuda') this.execute(d.ctx || ctx);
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

  _buildGiantEagle() {
    const g = new THREE.Group();
    const wingMat = new THREE.MeshBasicMaterial({
      color: 0x00f5d4,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    // Body + sharp golden beak
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.65, 2.2, 6), coreMat);
    body.rotation.x = Math.PI;
    g.add(body);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), coreMat);
    head.position.set(0, 1.05, 0.25);
    g.add(head);

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.65, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    beak.position.set(0, 1.0, 0.72);
    beak.rotation.x = Math.PI / 2;
    g.add(beak);

    // Massive half-screen swept wings (span ~7.6m)
    const wings = [];
    for (const side of [-1, 1]) {
      const wPivot = new THREE.Group();
      wPivot.position.set(side * 0.45, 0.35, -0.15);

      const mainWing = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.55), wingMat);
      mainWing.position.set(side * 1.75, 0.25, 0);
      mainWing.rotation.z = side * 0.24;
      wPivot.add(mainWing);

      for (let f = 0; f < 4; f++) {
        const feather = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.45, 3), coreMat);
        feather.position.set(side * (1.2 + f * 0.68), -0.45, 0.05);
        feather.rotation.z = Math.PI + side * (0.25 + f * 0.14);
        wPivot.add(feather);
      }

      g.add(wPivot);
      wings.push(wPivot);
    }

    return { group: g, wings };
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

    const casterPos = player.position.clone();
    const targetPos = target?.position ? target.position.clone() : casterPos.clone().add(new THREE.Vector3((player.facing || 1) * 3.5, 0, 0));

    const { group: eagle, wings } = this._buildGiantEagle();
    eagle.position.set(casterPos.x, 4.8, -0.6);
    eagle.scale.setScalar(0.2);
    this._scene.add(eagle);
    this._objs.push(eagle);

    const tl = gsap.timeline({
      onComplete: () => {
        if (target && target.position) target.position.y = 0;
        bus.emit('cinema:bars', { show: false });
        this._clearObjs();
        this._activeTl = null;
      }
    });
    this._activeTl = tl;

    // Stage 1 (0.0 - 0.9s): Summoning pose + dark domain + electric ground seal
    tl.call(() => {
      player.anim?.play?.('magic_area', { force: true, lock: true, timeScale: 2.2 });
      bus.emit('time:slowmo_request', { scale: 0.35, duration: 1.5 });
      bus.emit('silhouette:pulse', { seconds: 2.8 });
      bus.emit('cinema:bars', { show: true });
      bus.emit('camera:summon', { duration: 2.4, focusPos: casterPos.clone().setY(1.8) });
      bus.emit('banner:show', { title: 'GARUDA — SKY DEVOURER', sub: 'DIVINE THUNDER EAGLE', ms: 1650 });
      bus.emit('sfx:play', { id: 'garuda_screech' });
      bus.emit('arena:crater', { position: casterPos.clone().setY(0.02), radius: 2.0, color: 0x00f5d4 });
    }, null, 0.00);

    // Stage 2 (0.9 - 1.8s): Giant electric eagle manifests behind/above & spreads wings
    tl.to(eagle.scale, { x: 1.15, y: 1.15, z: 1.15, duration: 0.55, ease: 'back.out(1.2)' }, 0.70);
    tl.to(eagle.position, { y: 3.1, duration: 0.55, ease: 'power2.out' }, 0.70);
    tl.call(() => {
      lightningBolts.strike({ position: new THREE.Vector3(targetPos.x, 0, 0), color: 0x00f5d4, skyHeight: 11, duration: 0.4 });
      if (wings[0]) gsap.to(wings[0].rotation, { z: -0.38, duration: 0.35, yoyo: true, repeat: 2 });
      if (wings[1]) gsap.to(wings[1].rotation, { z: 0.38, duration: 0.35, yoyo: true, repeat: 2 });
      bus.emit('fx:wind', { power: 0.75, dir: player.facing || 1 });
      if (particleBursts.scene) {
        particleBursts.spawn({
          position: eagle.position.clone(),
          color: 0x00f5d4,
          color2: 0xffe066,
          count: 26,
          speed: 6.5,
          spread: 1.8,
          gravity: -4,
          life: 0.85
        });
      }
    }, null, 0.95);

    // Stage 3 (1.8 - 2.6s): Grab, lift target, and electric crater slam!
    tl.to(eagle.position, { x: targetPos.x, y: 1.5, z: 0, duration: 0.32, ease: 'power2.in' }, 1.48);
    tl.call(() => {
      if (target && target.alive !== false) {
        target.hitStun = Math.max(target.hitStun || 0, 1.4);
        gsap.to(target.position, { y: GARUDA_LIFT, duration: 0.25, ease: 'power2.out' });
      }
      gsap.to(eagle.position, { y: 1.5 + GARUDA_LIFT, duration: 0.25, ease: 'power2.out' });
    }, null, 1.80);

    tl.call(() => {
      if (target && target.alive !== false) {
        gsap.to(target.position, { y: 0, duration: 0.14, ease: 'power4.in' });
      }
      gsap.to(eagle.position, { y: 0.65, duration: 0.14, ease: 'power4.in' });
    }, null, 2.08);

    tl.call(() => {
      const impactPos = new THREE.Vector3(targetPos.x, 0.1, 0);
      lightningBolts.strike({ position: impactPos, color: 0xffe066, skyHeight: 12, duration: 0.38 });
      bus.emit('arena:crater', { position: impactPos, radius: 2.6, color: 0x00f5d4 });
      bus.emit('fx:wind', { power: 0.95, dir: player.facing || 1 });
      bus.emit('camera:shake_request', { amount: 0.72, dirY: -1 });
      bus.emit('sfx:play', { id: 'garuda_slam' });

      if (stateMachine.is(STATES.DOJO) && Math.abs(targetPos.x - 2.4) <= 3.6) {
        bus.emit('dojo:bag_hit', { force: 8.0, direction: player.position.x <= 2.4 ? 1 : -1 });
      }

      const enemies = ctx?.enemies || (target ? [target] : []);
      const dmg = GARUDA_DAMAGE * (ctx?.getFormStats?.()?.damageMul || 1);
      for (const e of enemies) {
        if (!e || e.alive === false) continue;
        if (Math.abs(e.position.x - targetPos.x) <= 3.8) {
          bus.emit('enemy:damage', {
            enemy: e,
            attacker: player,
            amount: dmg,
            heavy: true,
            crit: e === target,
            element: 'tejas',
            knockback: { x: 0, z: 0 }
          });
          if (e.alive !== false && e.hp > 0) knockdown(e, player.facing || 1);
        }
      }

      if (particleBursts.scene) {
        particleBursts.spawn({
          position: impactPos.clone().setY(0.6),
          color: 0x00f5d4,
          color2: 0xffe066,
          count: 34,
          speed: 9.0,
          spread: 1.6,
          gravity: -6,
          life: 0.75
        });
      }
      gsap.to(eagle.scale, { x: 1.8, y: 1.8, z: 1.8, duration: 0.35, ease: 'power2.out' });
    }, null, 2.24);
  },

  update() {},

  dispose() {
    this._activeTl?.kill();
    this._activeTl = null;
    this._clearObjs();
  }
};