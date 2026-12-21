// KAGE FLASH — GARUDA (Electric Eagle Air-Lift + Ground Slam)
// Lifts target 3.5m with electric claws, slams down with shockwave + crater cracks.

import * as THREE from 'three';
import { bus } from '../core/eventBus.js';
import { particleBursts } from '../fx/particleBursts.js';

const GARUDA_ENERGY = 20;
const GARUDA_DAMAGE = 70;
const GARUDA_LIFT = 3.5;
const GARUDA_SLAM_RADIUS = 3.0;

export default {
  id: 'garuda',
  kind: 'animals',
  order: 3,
  name: 'Garuda',
  title: 'Electric Eagle Dive',
  energyCost: GARUDA_ENERGY,
  damage: GARUDA_DAMAGE,
  cooldown: 5.0,

  _scene: null,
  _dives: [],
  _bound: false,
  _cd: 0,

  init(ctx) {
    this._scene = ctx?.scene || null;
    if (!this._bound) {
      this._bound = true;
      bus.on('loop:tick', ({ dt }) => this.update(dt));
    }
    bus.on('animal:summon', (d) => {
      if (d?.id === 'garuda') this.execute(d.ctx || ctx);
    });
  },

  execute(ctx) {
    if (this._cd > 0) return false;
    const target = ctx?.target || ctx?.getTarget?.();
    if (!target || target.alive === false) return false;
    if (!this._scene) this._scene = ctx?.scene || null;

    this._cd = this.cooldown;
    const pos = new THREE.Vector3(target.position.x, 0, target.position.z || 0);

    // Electric Eagle silhouette / wings
    const group = new THREE.Group();
    group.position.set(pos.x, 4.2, pos.z);

    const wingMat = new THREE.MeshBasicMaterial({
      color: 0x00f5d4,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });

    const body = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.35, 6), coreMat);
    body.rotation.x = Math.PI;
    group.add(body);

    for (const side of [-1, 1]) {
      const wingGeo = new THREE.PlaneGeometry(2.0, 0.9);
      const wing = new THREE.Mesh(wingGeo, wingMat);
      wing.position.set(side * 1.05, 0.15, -0.1);
      wing.rotation.z = side * 0.55;
      wing.rotation.y = side * 0.25;
      group.add(wing);
    }

    const ringGeo = new THREE.TorusGeometry(0.65, 0.06, 6, 22);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x00f5d4,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.6;
    group.add(ring);

    this._scene.add(group);
    this._dives.push({
      group,
      wings: group.children.slice(1, 3),
      ring,
      ringMat,
      pos,
      target,
      ctxRef: ctx,
      age: 0,
      life: 1.05,
      lifted: false,
      slammed: false
    });

    bus.emit('sfx:play', { id: 'garuda_screech' });
    bus.emit('camera:shake_request', { amount: 0.3 });
    bus.emit('banner:show', { title: 'GARUDA — EAGLE DIVE', sub: 'AIR LIFT + SLAM', ms: 1000 });
    return true;
  },

  update(dt) {
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);

    for (let i = this._dives.length - 1; i >= 0; i--) {
      const d = this._dives[i];
      d.age += dt;
      const k = d.age / d.life;

      if (k >= 1) {
        this._scene?.remove(d.group);
        d.ringMat.dispose();
        this._dives.splice(i, 1);
        continue;
      }

      // Phase 1: Eagle dives down & grabs target (0 -> 0.35)
      if (k < 0.35) {
        const dk = k / 0.35;
        d.group.position.y = THREE.MathUtils.lerp(4.2, 1.4, dk);
        d.group.rotation.y += dt * 4;
        if (d.target && d.target.position) {
          d.group.position.x = THREE.MathUtils.lerp(d.group.position.x, d.target.position.x, 0.2);
          d.group.position.z = THREE.MathUtils.lerp(d.group.position.z, d.target.position.z || 0, 0.2);
        }
        // Wing flap
        d.wings[0].rotation.z = -0.55 - Math.sin(d.age * 22) * 0.35;
        d.wings[1].rotation.z = 0.55 + Math.sin(d.age * 22) * 0.35;
      } else if (k < 0.72) {
        // Phase 2: Lift target up into sky
        const lk = (k - 0.35) / 0.37;
        const liftY = THREE.MathUtils.lerp(0, GARUDA_LIFT, Math.min(1, lk * 1.5));
        d.group.position.y = 1.4 + liftY;
        if (d.target) {
          d.target._garudaLifted = liftY;
          d.target.position.y = liftY;
          if (!d.lifted) {
            d.lifted = true;
            d.target.hitStun = Math.max(d.target.hitStun || 0, 1.1);
            d.target._freezeTimer = Math.max(d.target._freezeTimer || 0, 0.9);
            bus.emit('enemy:damage', {
              enemy: d.target,
              amount: GARUDA_DAMAGE * 0.45 * (d.ctxRef?.getFormStats?.()?.damageMul || 1),
              heavy: true,
              element: 'tejas',
              knockback: { x: 0, z: 0 }
            });
          }
        }
      } else {
        // Phase 3: Slam down with electric crash
        const sk = (k - 0.72) / 0.28;
        d.group.position.y = THREE.MathUtils.lerp(1.4 + GARUDA_LIFT, 0.4, sk);
        if (d.target) {
          d.target.position.y = THREE.MathUtils.lerp(GARUDA_LIFT, 0, sk);
        }

        if (!d.slammed) {
          d.slammed = true;
          const enemies = d.ctxRef?.enemies || [d.target];
          for (const e of enemies) {
            if (!e || e.alive === false) continue;
            const dist = Math.hypot(e.position.x - d.pos.x, (e.position.z || 0) - d.pos.z);
            if (dist <= GARUDA_SLAM_RADIUS + 0.6) {
              bus.emit('enemy:damage', {
                enemy: e,
                amount: GARUDA_DAMAGE * 0.65 * (d.ctxRef?.getFormStats?.()?.damageMul || 1),
                heavy: true,
                crit: e === d.target,
                element: 'tejas',
                knockback: { x: 0, z: 0 }
              });
              e.hitStun = Math.max(e.hitStun || 0, 0.85);
            }
          }
          bus.emit('great:step', { pos: d.pos.clone(), elementColor: 0x00f5d4 });
          bus.emit('camera:shake_request', { amount: 0.65 });
          bus.emit('hitstop:request', { duration: 0.16, scale: 0.1 });
          bus.emit('sfx:play', { id: 'garuda_slam' });

          if (particleBursts.scene) {
            particleBursts.spawn({
              position: d.pos.clone().setY(0.5),
              color: 0x00f5d4,
              color2: 0xffe066,
              count: 24,
              speed: 8,
              spread: 1.3,
              gravity: -6,
              life: 0.55
            });
          }
        }
      }

      if (d.ring) {
        d.ring.scale.setScalar(1 + Math.sin(d.age * 14) * 0.18);
        d.ringMat.opacity = 0.65 + Math.sin(d.age * 20) * 0.25;
      }
    }
  },

  dispose() {
    for (const d of this._dives) {
      this._scene?.remove(d.group);
      d.ringMat.dispose();
    }
    this._dives.length = 0;
  }
};