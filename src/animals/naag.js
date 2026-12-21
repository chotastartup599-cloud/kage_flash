// KAGE FLASH — NAAG (Snake Spirit Bind)
// Auto-registers as animal. Binds target for 1.2s (freeze) + poison DOT + green/purple shader.

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { particleBursts } from '../fx/particleBursts.js';

const NAAG_ENERGY = 15;
const NAAG_DAMAGE = 45;
const NAAG_FREEZE = 1.2;
const NAAG_POISON_DPS = 8;
const NAAG_POISON_DUR = 4.0;

export default {
  id: 'naag',
  kind: 'animals',
  order: 1,
  name: 'Naag',
  title: 'Snake Spirit Bind',
  energyCost: NAAG_ENERGY,
  damage: NAAG_DAMAGE,
  cooldown: 4.0,

  _scene: null,
  _vipers: [],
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

  execute(ctx) {
    if (this._cd > 0) return false;
    const target = ctx?.target || ctx?.getTarget?.();
    if (!target || target.alive === false) return false;
    if (!this._scene) this._scene = ctx?.scene || null;

    this._cd = this.cooldown;
    const pos = new THREE.Vector3(target.position.x, 0.05, target.position.z || 0);

    // Spawn 2 vipers rising from ground
    for (const side of [-1, 1]) {
      const group = new THREE.Group();
      group.position.set(pos.x + side * 0.85, 0.05, pos.z);

      const mat = new THREE.MeshStandardMaterial({
        color: 0x3a1d5c,
        emissive: 0x7a2cff,
        emissiveIntensity: 1.1,
        roughness: 0.4
      });
      const segments = [];
      for (let i = 0; i < 6; i++) {
        const segGeo = new THREE.SphereGeometry(0.2 - i * 0.015, 8, 8);
        const seg = new THREE.Mesh(segGeo, mat);
        seg.position.y = 0.15 + i * 0.28;
        seg.position.x = Math.sin(i * 0.9) * 0.15 * side;
        seg.castShadow = true;
        group.add(seg);
        segments.push(seg);
      }

      // Head
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 8), mat);
      head.position.y = 1.85;
      head.rotation.x = Math.PI * 0.5;
      group.add(head);

      // Glowing eyes
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0x9ae6ff });
      for (const es of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), eyeMat);
        eye.position.set(es * 0.12, 1.9, 0.18);
        group.add(eye);
      }

      this._scene.add(group);
      this._vipers.push({ group, segments, head, age: 0, life: 1.6, side });
    }

    // Apply freeze + initial damage
    if (typeof target.takeDamage === 'function' || true) {
      bus.emit('enemy:damage', {
        enemy: target,
        amount: NAAG_DAMAGE,
        heavy: true,
        element: 'prithvi',
        knockback: { x: 0, z: 0 }
      });
    }
    target._freezeTimer = Math.max(target._freezeTimer || 0, NAAG_FREEZE);
    target.hitStun = Math.max(target.hitStun || 0, NAAG_FREEZE);

    // Poison DOT
    this._poisons.push({
      enemy: target,
      timeLeft: NAAG_POISON_DUR,
      tickAcc: 0,
      dps: NAAG_POISON_DPS
    });

    // Ground seal + particles
    bus.emit('great:step', { pos: pos.clone(), elementColor: 0x7a2cff });
    bus.emit('camera:shake_request', { amount: 0.35 });
    bus.emit('sfx:play', { id: 'naag_bind' });
    bus.emit('banner:show', { title: 'NAAG — SNAKE BIND', sub: '1.2s FREEZE', ms: 1000 });

    if (particleBursts.scene) {
      particleBursts.spawn({
        position: pos.clone().setY(0.8),
        color: 0x7a2cff,
        color2: 0x9ae6ff,
        count: 14,
        speed: 4,
        spread: 0.8,
        gravity: -3,
        life: 0.6
      });
    }

    return true;
  },

  update(dt) {
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);

    for (let i = this._vipers.length - 1; i >= 0; i--) {
      const v = this._vipers[i];
      v.age += dt;
      const k = v.age / v.life;
      if (k >= 1) {
        this._scene?.remove(v.group);
        this._vipers.splice(i, 1);
        continue;
      }

      // Sinusoidal slither & constriction pulse
      for (let s = 0; s < v.segments.length; s++) {
        const seg = v.segments[s];
        const wave = Math.sin(v.age * 10 + s * 0.9);
        seg.position.x = wave * 0.18 * v.side;
        seg.position.z = Math.cos(v.age * 8 + s * 0.7) * 0.15;
        const tight = 0.85 + Math.sin(v.age * 12) * 0.12;
        seg.scale.set(tight, 1, tight);
      }
      v.head.position.x = Math.sin(v.age * 10 + 5.4) * 0.18;
    }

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
    for (const v of this._vipers) this._scene?.remove(v.group);
    this._vipers.length = 0;
    this._poisons.length = 0;
  }
};