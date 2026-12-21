// KAGE FLASH — SIMHA (Fire Lion Roar)
// Guard-break roar + golden fire lion head + 4m pushback shockwave.

import * as THREE from 'three';
import { bus } from '../core/eventBus.js';
import { particleBursts } from '../fx/particleBursts.js';

const SIMHA_ENERGY = 20;
const SIMHA_DAMAGE = 65;
const SIMHA_RADIUS = 5.0;
const SIMHA_PUSH = 4.0;

export default {
  id: 'simha',
  kind: 'animals',
  order: 2,
  name: 'Simha',
  title: 'Fire Lion Roar',
  energyCost: SIMHA_ENERGY,
  damage: SIMHA_DAMAGE,
  cooldown: 5.0,

  _scene: null,
  _roars: [],
  _bound: false,
  _cd: 0,

  init(ctx) {
    this._scene = ctx?.scene || null;
    if (!this._bound) {
      this._bound = true;
      bus.on('loop:tick', ({ dt }) => this.update(dt));
    }
    bus.on('animal:summon', (d) => {
      if (d?.id === 'simha') this.execute(d.ctx || ctx);
    });
  },

  execute(ctx) {
    if (this._cd > 0) return false;
    const target = ctx?.target || ctx?.getTarget?.();
    if (!target || target.alive === false) return false;
    if (!this._scene) this._scene = ctx?.scene || null;

    this._cd = this.cooldown;
    const pos = new THREE.Vector3(target.position.x, 0.1, target.position.z || 0);

    // Golden Fire Lion Head
    const group = new THREE.Group();
    group.position.set(pos.x, 2.3, pos.z);

    const maneMat = new THREE.MeshStandardMaterial({
      color: 0xff8c1a,
      emissive: 0xff5a00,
      emissiveIntensity: 1.6,
      roughness: 0.3,
      flatShading: true
    });
    const faceMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xffb700,
      emissiveIntensity: 1.2,
      roughness: 0.4
    });

    const face = new THREE.Mesh(new THREE.IcosahedronGeometry(0.65, 1), faceMat);
    group.add(face);

    // Spiky mane ring
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.72, 4), maneMat);
      spike.position.set(Math.cos(a) * 0.85, Math.sin(a) * 0.85, -0.1);
      spike.rotation.z = a - Math.PI / 2;
      group.add(spike);
    }

    // Glowing eyes & open jaw
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), eyeMat);
      eye.position.set(s * 0.22, 0.12, 0.58);
      group.add(eye);
    }
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 0.35), maneMat);
    jaw.position.set(0, -0.35, 0.48);
    jaw.rotation.x = 0.25;
    group.add(jaw);

    this._scene.add(group);

    // Roar shockwave rings
    const rings = [];
    for (let i = 0; i < 3; i++) {
      const rGeo = new THREE.TorusGeometry(0.8 + i * 0.35, 0.09, 8, 28);
      const rMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffd166 : 0xff6b35,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const ring = new THREE.Mesh(rGeo, rMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.copy(pos).setY(0.5 + i * 0.4);
      this._scene.add(ring);
      rings.push({ mesh: ring, mat: rMat });
    }

    this._roars.push({ group, rings, pos, age: 0, life: 0.95 });

    // Gameplay effect: Guard break + push + AoE damage
    const enemies = ctx?.enemies || [target];
    for (const e of enemies) {
      if (!e || e.alive === false) continue;
      const d = Math.hypot(e.position.x - pos.x, (e.position.z || 0) - pos.z);
      if (d <= SIMHA_RADIUS + 0.6) {
        const dmg = SIMHA_DAMAGE * (ctx?.getFormStats?.()?.damageMul || 1);
        bus.emit('enemy:damage', {
          enemy: e,
          amount: dmg,
          heavy: true,
          element: 'agni',
          knockback: { x: (e.position.x >= pos.x ? 1 : -1) * SIMHA_PUSH, z: 0 }
        });
        e.blocking = false;
        e.guardBroken = true;
        e.hitStun = Math.max(e.hitStun || 0, 0.9);
        e._burnTimer = Math.max(e._burnTimer || 0, 3.0);
      }
    }

    bus.emit('great:step', { pos: pos.clone(), elementColor: 0xff7b00 });
    bus.emit('camera:shake_request', { amount: 0.6 });
    bus.emit('hitstop:request', { duration: 0.14, scale: 0.12 });
    bus.emit('sfx:play', { id: 'simha_roar' });
    bus.emit('banner:show', { title: 'SIMHA — LION ROAR', sub: 'GUARD BREAK', ms: 1100 });

    if (particleBursts.scene) {
      particleBursts.spawn({
        position: pos.clone().setY(1.6),
        color: 0xff6b35,
        color2: 0xffd166,
        count: 22,
        speed: 7,
        spread: 1.2,
        gravity: -4,
        life: 0.55
      });
    }

    return true;
  },

  update(dt) {
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);

    for (let i = this._roars.length - 1; i >= 0; i--) {
      const r = this._roars[i];
      r.age += dt;
      const k = r.age / r.life;
      if (k >= 1) {
        this._scene?.remove(r.group);
        for (const ring of r.rings) {
          this._scene?.remove(ring.mesh);
          ring.mat.dispose();
        }
        this._roars.splice(i, 1);
        continue;
      }

      r.group.scale.setScalar(1 + k * 0.45);
      r.group.position.y = 2.3 + Math.sin(k * Math.PI) * 0.25;

      for (let j = 0; j < r.rings.length; j++) {
        const ring = r.rings[j];
        const rk = Math.min(1, k * (1.3 + j * 0.2));
        ring.mesh.scale.setScalar(1 + rk * SIMHA_RADIUS * 0.85);
        ring.mat.opacity = Math.max(0, 0.9 * (1 - k));
      }
    }
  },

  dispose() {
    for (const r of this._roars) {
      this._scene?.remove(r.group);
      for (const ring of r.rings) {
        this._scene?.remove(ring.mesh);
        ring.mat.dispose();
      }
    }
    this._roars.length = 0;
  }
};