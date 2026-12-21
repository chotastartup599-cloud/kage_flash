// KAGE FLASH — VAYU (Wind Element)
// Signature: Suction Air Vortex — Tornado pulls & lifts all enemies in 5m radius
// Infusion: Air combo boost (attacks launch enemies upward slightly + faster swing speed)

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';

const VORTEX_RADIUS = 5.2;
const VORTEX_CENTER_OFFSET = 2.2;

export default {
  id: 'vayu',
  kind: 'powers',
  order: 2,
  name: 'Vayu',
  title: 'Wind',
  color: 0xa8dadc,
  color2: 0xffffff,
  energyCost: 20,
  cooldown: 4.5,

  _cd: 0,
  _scene: null,
  _vortexGroup: null,
  _vortexActive: null,

  init(ctx) {
    this._scene = ctx?.scene || null;
    this._cd = 0;
    this._vortexActive = null;

    bus.on('enemy:damage', (d) => {
      if (d?.element === 'vayu' && d.enemy) {
        d.enemy.hitStun = Math.max(d.enemy.hitStun || 0, 0.25);
      }
    });
    bus.on(CONST.EVENTS.ROUND_START, () => {
      this._cd = 0;
      this._clearVortex();
    });
  },

  cast(ctx) {
    if (!ctx?.player || this._cd > 0 || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    const player = ctx.player;
    const facing = player.facing || 1;
    const target = ctx.target || ctx.getTarget?.();

    const center = target?.position
      ? new THREE.Vector3(target.position.x, 0.05, target.position.z || 0)
      : new THREE.Vector3(player.position.x + facing * VORTEX_CENTER_OFFSET, 0.05, 0);

    this._cd = this.cooldown;
    this._clearVortex();

    // Build tornado visual: stacked rings
    let group = null;
    const rings = [];
    if (this._scene) {
      group = new THREE.Group();
      group.position.copy(center);

      const color = 0xa8dadc;
      for (let i = 0; i < 6; i++) {
        const r = 0.55 + i * 0.42;
        const ringGeo = new THREE.TorusGeometry(r, 0.06, 6, 28);
        ringGeo.rotateX(Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.y = 0.25 + i * 0.55;
        group.add(ring);
        rings.push({ mesh: ring, mat: ringMat, baseR: r, offset: i * 0.7 });
      }

      this._scene.add(group);
    }

    this._vortexActive = {
      group,
      rings,
      center: center.clone(),
      duration: 1.5,
      age: 0,
      radius: VORTEX_RADIUS,
      pullTargets: [],
      damageDealt: false,
      ctxRef: { enemies: ctx.enemies || [], formMul: ctx.getFormStats?.()?.damageMul || 1 },
      dir: new THREE.Vector3(facing, 0, 0)
    };

    // Collect enemies in radius
    for (const e of ctx.enemies || []) {
      if (!e || e.alive === false) continue;
      const dx = e.position.x - center.x;
      const dz = (e.position.z || 0) - center.z;
      if (Math.hypot(dx, dz) <= VORTEX_RADIUS) {
        this._vortexActive.pullTargets.push(e);
      }
    }

    bus.emit('camera:shake_request', { amount: 0.32 });
    bus.emit('hitstop:request', { duration: 0.12, scale: 0.14 });
    bus.emit('silhouette:pulse', { seconds: 2.6 });
    bus.emit('sfx:play', { id: 'vayu_vortex' });
    bus.emit('banner:show', { title: 'VAYU — AIR VORTEX', sub: 'SUCTION TORNADO', ms: 1200 });
  },

  _clearVortex() {
    if (this._vortexActive?.group && this._scene) {
      this._scene.remove(this._vortexActive.group);
    }
    this._vortexActive = null;
  },

  update(dt) {
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);
    this.cooldownRemaining = this._cd;

    const v = this._vortexActive;
    if (!v) return;
    v.age += dt;

    // Ring spin + height wave
    for (const r of v.rings) {
      r.mesh.rotation.y += dt * (3.2 + r.baseR * 2.0);
      r.mesh.position.y = 0.25 + (r.baseR - 0.55) * 1.3 + Math.sin(v.age * 5 + r.offset) * 0.15;
      r.mat.opacity = Math.max(0, 0.75 * (1 - v.age / v.duration));
    }

    // Pull enemies toward center & lift slightly
    for (const e of v.pullTargets) {
      if (!e || e.alive === false) continue;
      const dx = v.center.x - e.position.x;
      const dz = v.center.z - (e.position.z || 0);
      const d = Math.hypot(dx, dz);
      if (d > 0.6) {
        const pullSpeed = 6.5;
        e.position.x += (dx / d) * pullSpeed * dt;
        e.position.z = (e.position.z || 0) + (dz / d) * pullSpeed * dt;
      }
      // Slight lift
      e.hitStun = Math.max(e.hitStun || 0, 0.2);
    }

    // Single AoE damage pulse mid-vortex
    if (!v.damageDealt && v.age >= 0.7) {
      v.damageDealt = true;
      for (const e of v.pullTargets) {
        if (!e || e.alive === false) continue;
        const dmg = 95 * v.ctxRef.formMul;
        bus.emit('enemy:damage', {
          enemy: e,
          amount: dmg,
          heavy: true,
          element: 'vayu',
          knockback: { x: v.dir.x * 2.5, z: 0 }
        });
      }
    }

    if (v.age >= v.duration) {
      this._clearVortex();
    }
  },

  dispose() {
    this._clearVortex();
  }
};