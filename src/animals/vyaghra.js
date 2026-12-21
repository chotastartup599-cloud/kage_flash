// KAGE FLASH — VYAGHRA (White-Lightning Tiger Rush)
// 3x Z-pattern chakra tiger slashes across all enemies in range (1v2 AOE). 20 Energy, 75 DMG.

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { particleBursts } from '../fx/particleBursts.js';

const VYAGHRA_ENERGY = 20;
const VYAGHRA_DAMAGE = 75;
const VYAGHRA_RANGE = 7.5;
const HIT_COUNT = 3;

export default {
  id: 'vyaghra',
  kind: 'animals',
  order: 4,
  name: 'Vyaghra',
  title: 'Lightning Tiger Rush',
  energyCost: VYAGHRA_ENERGY,
  damage: VYAGHRA_DAMAGE,
  cooldown: 5.0,

  _scene: null,
  _rushes: [],
  _cd: 0,
  _bound: false,

  init(ctx) {
    this._scene = ctx?.scene || null;
    if (!this._bound) {
      this._bound = true;
      bus.on('loop:tick', ({ dt }) => this.update(dt));
    }
    bus.on('animal:summon', (d) => {
      if (d?.id === 'vyaghra') this.execute(d.ctx || ctx);
    });
  },

  execute(ctx) {
    if (this._cd > 0) return false;
    if (!this._scene) this._scene = ctx?.scene || null;
    const enemies = (ctx?.enemies || []).filter((e) => e && e.alive !== false);
    if (!enemies.length) return false;

    const player = ctx?.player;
    const startPos = player?.position
      ? new THREE.Vector3(player.position.x, 1.05, player.position.z || 0)
      : new THREE.Vector3(enemies[0].position.x - 2, 1.05, enemies[0].position.z || 0);

    this._cd = this.cooldown;

    // Build glowing chakra tiger silhouette group
    const group = new THREE.Group();
    group.position.copy(startPos);

    const bodyMat = new THREE.MeshBasicMaterial({
      color: 0xe8ffff,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const stripeMat = new THREE.MeshBasicMaterial({
      color: 0x00f5d4,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    // Elongated tiger body + head + tail
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.26, 1.9, 8), bodyMat);
    torso.rotation.x = Math.PI / 2;
    torso.castShadow = false;
    group.add(torso);

    const head = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.55, 6), bodyMat);
    head.rotation.x = Math.PI / 2;
    head.position.z = 1.15;
    group.add(head);

    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 4), bodyMat);
      ear.position.set(side * 0.18, 0.26, 1.0);
      group.add(ear);
    }

    for (let i = 0; i < 4; i++) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 0.16), stripeMat);
      stripe.position.set(0, 0.16, -0.6 + i * 0.45);
      group.add(stripe);
    }

    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.03, 1.3, 6), stripeMat);
    tail.rotation.x = Math.PI * 0.42;
    tail.position.set(0, 0.28, -1.35);
    group.add(tail);

    // Electric aura ring
    const auraGeo = new THREE.TorusGeometry(1.05, 0.04, 6, 24);
    const auraMat = new THREE.MeshBasicMaterial({
      color: 0x00f5d4,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const aura = new THREE.Mesh(auraGeo, auraMat);
    aura.rotation.x = Math.PI / 2;
    group.add(aura);

    this._scene.add(group);

    // Build zig-zag target positions (up to 3 points across enemies)
    const points = [];
    const baseTarget = enemies[0].position;
    points.push(new THREE.Vector3(baseTarget.x, 1.05, baseTarget.z || 0));
    const second = enemies[1]?.position || baseTarget;
    points.push(new THREE.Vector3(second.x, 1.05, second.z || 0));
    points.push(new THREE.Vector3(baseTarget.x - (player?.facing || 1) * 1.2, 1.05, baseTarget.z || 0));

    this._rushes.push({
      group,
      head,
      torso,
      aura,
      auraMat,
      bodyMat,
      stripeMat,
      points,
      enemies,
      ctxRef: ctx,
      age: 0,
      life: 0.95,
      hitIndex: 0,
      startPos
    });

    bus.emit('sfx:play', { id: 'vyaghra_snarl' });
    bus.emit('camera:shake_request', { amount: 0.32 });
    bus.emit('banner:show', { title: 'VYAGHRA — TIGER RUSH', sub: '3x ZIG-ZAG SLASH', ms: 1100 });
    return true;
  },

  update(dt) {
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);

    for (let i = this._rushes.length - 1; i >= 0; i--) {
      const r = this._rushes[i];
      r.age += dt;
      const k = r.age / r.life;

      if (k >= 1) {
        this._scene?.remove(r.group);
        r.auraMat.dispose();
        r.bodyMat.dispose();
        r.stripeMat.dispose();
        this._rushes.splice(i, 1);
        continue;
      }

      // Move zig-zag across points
      const segCount = r.points.length - 1;
      const pIdx = Math.min(segCount - 1, Math.floor(k * segCount));
      const localK = (k * segCount) - pIdx;
      const pA = pIdx === 0 ? r.startPos : r.points[pIdx - 1];
      const pB = r.points[pIdx];
      r.group.position.lerpVectors(pA, pB, localK);
      r.group.lookAt(pB.x, 1.05, pB.z);
      r.group.rotation.y += Math.sin(r.age * 45) * 0.08;

      r.aura.rotation.z += dt * 14;
      r.auraMat.opacity = 0.65 + Math.sin(r.age * 30) * 0.25;

      // Trigger 3 AoE damage pulses
      const thresholds = [0.18, 0.52, 0.84];
      while (r.hitIndex < thresholds.length && k >= thresholds[r.hitIndex]) {
        r.hitIndex++;
        this._applyPulse(r);
      }
    }
  },

  _applyPulse(r) {
    const ctx = r.ctxRef || {};
    const formMul = ctx.getFormStats?.()?.damageMul || 1;
    const perHit = (VYAGHRA_DAMAGE / HIT_COUNT) * formMul;

    for (const e of r.enemies) {
      if (!e || e.alive === false) continue;
      const dist = Math.hypot(
        e.position.x - r.group.position.x,
        (e.position.z || 0) - r.group.position.z
      );
      if (dist > VYAGHRA_RANGE) continue;

      bus.emit('enemy:damage', {
        enemy: e,
        amount: perHit,
        heavy: true,
        element: 'vayu',
        knockback: { x: (e.position.x >= r.group.position.x ? 1 : -1) * 1.8, z: 0 }
      });
      e.hitStun = Math.max(e.hitStun || 0, 0.28);

      bus.emit('slash:spawn', {
        position: new THREE.Vector3(e.position.x, 1.2, e.position.z || 0),
        facing: 1,
        tiltZ: (Math.random() - 0.5) * 0.9,
        color: 0xe8ffff,
        scale: 1.15,
        life: 0.22,
        spin: (Math.random() < 0.5 ? 1 : -1) * 5.0
      });
    }

    if (particleBursts.scene) {
      particleBursts.spawn({
        position: r.group.position.clone(),
        color: 0x00f5d4,
        color2: 0xffffff,
        count: 8,
        speed: 5,
        spread: 0.9,
        gravity: -5,
        life: 0.35
      });
    }

    bus.emit('sfx:play', { id: 'tiger_slash' });
    bus.emit('camera:shake_request', { amount: 0.24 });
  },

  dispose() {
    for (const r of this._rushes) {
      this._scene?.remove(r.group);
      r.auraMat.dispose();
      r.bodyMat.dispose();
      r.stripeMat.dispose();
    }
    this._rushes.length = 0;
  }
};