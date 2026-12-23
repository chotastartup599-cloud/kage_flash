// src/powers/vayu.js
// KAGE FLASH — VAYU (Tempest Wind Vortex — 1.75s Slow-Mo Advancing Tornado)
// Triggers fx:wind=0.9 (bending bamboo & swinging lanterns), sends a giant 8-ring cutting tornado
// forward into the opponent, pulling/lifting them with 2 wind slash damage pulses!

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { particleBursts } from '../fx/particleBursts.js';

const VORTEX_RADIUS = 5.4;

export default {
  id: 'vayu',
  kind: 'powers',
  order: 2,
  name: 'Vayu',
  title: 'Tempest Wind Vortex',
  color: 0xa8dadc,
  color2: 0xffffff,
  energyCost: 15,
  cooldown: 4.2,

  _cd: 0,
  _scene: null,
  _vortexActive: null,
  _bound: false,

  init(ctx) {
    this._scene = ctx?.scene || null;
    this._cd = 0;
    this._vortexActive = null;

    if (!this._bound) {
      this._bound = true;
      bus.on('loop:tick', ({ rawDt }) => this.updateRaw(rawDt ?? 0.016));
    }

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
    if (!this._scene) this._scene = ctx?.scene || null;

    const player = ctx.player;
    const facing = player.facing || 1;
    const startCenter = new THREE.Vector3(player.position.x + facing * 1.4, 0.05, 0);
    const target = ctx.target || ctx.getTarget?.();
    const endX = target?.position
      ? THREE.MathUtils.clamp(target.position.x, -CONST.ARENA.BOUNDARY_X + 1.0, CONST.ARENA.BOUNDARY_X - 1.0)
      : THREE.MathUtils.clamp(player.position.x + facing * 4.5, -CONST.ARENA.BOUNDARY_X + 1.0, CONST.ARENA.BOUNDARY_X - 1.0);

    this._cd = this.cooldown;
    this._clearVortex();

    player.anim?.play?.('magic_area', { force: true, lock: true, timeScale: 2.2 });
    bus.emit('time:slowmo_request', { scale: 0.45, duration: 0.80 });
    bus.emit('silhouette:pulse', { seconds: 2.2 });
    bus.emit('fx:wind', { power: 0.9, dir: facing });

    let group = null;
    const rings = [];
    if (this._scene) {
      group = new THREE.Group();
      group.position.copy(startCenter);

      for (let i = 0; i < 8; i++) {
        const r = 0.45 + i * 0.34;
        const ringGeo = new THREE.TorusGeometry(r, 0.065, 6, 32);
        ringGeo.rotateX(Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xa8dadc : 0xffffff,
          transparent: true,
          opacity: 0.80,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.y = 0.22 + i * 0.48;
        group.add(ring);
        rings.push({ mesh: ring, geo: ringGeo, mat: ringMat, baseR: r, offset: i * 0.7 });
      }
      this._scene.add(group);
    }

    this._vortexActive = {
      group,
      rings,
      startX: startCenter.x,
      endX,
      center: startCenter.clone(),
      duration: 1.75,
      age: 0,
      radius: VORTEX_RADIUS,
      facing,
      pulse1: false,
      pulse2: false,
      player,
      ctxRef: { enemies: ctx.enemies || [], formMul: ctx.getFormStats?.()?.damageMul || 1 }
    };

    bus.emit('camera:shake_request', { amount: 0.32, dirX: facing });
    bus.emit('sfx:play', { id: 'vayu_vortex' });
    bus.emit('banner:show', { title: 'VAYU — TEMPEST VORTEX', sub: 'CUTTING WIND TORNADO', ms: 1300 });
  },

  _clearVortex() {
    if (this._vortexActive?.group && this._scene) {
      this._scene.remove(this._vortexActive.group);
      for (const r of this._vortexActive.rings) {
        r.geo?.dispose?.();
        r.mat?.dispose?.();
      }
    }
    this._vortexActive = null;
  },

  _pulseDamage(v, factor = 1) {
    const enemies = v.ctxRef.enemies || [];
    if (stateMachine.is(STATES.DOJO) && Math.abs(v.center.x - 2.4) <= 3.6) {
      bus.emit('dojo:bag_hit', { force: 5.5, direction: v.facing });
    }
    for (const e of enemies) {
      if (!e || e.alive === false) continue;
      if (Math.abs(e.position.x - v.center.x) <= v.radius) {
        bus.emit('enemy:damage', {
          enemy: e,
          attacker: v.player,
          amount: 55 * factor * v.ctxRef.formMul,
          heavy: true,
          element: 'vayu',
          knockback: { x: v.facing * 2.0, z: 0 }
        });
        e.hitStun = Math.max(e.hitStun || 0, 0.35);
        bus.emit('slash:spawn', {
          position: e.position.clone().setY(1.3),
          facing: v.facing,
          color: 0xa8dadc,
          scale: 1.3,
          life: 0.25
        });
      }
    }
    if (particleBursts.scene) {
      particleBursts.spawn({
        position: v.center.clone().setY(1.2),
        color: 0x38f2b8,
        color2: 0xffffff,
        count: 16,
        speed: 6.5,
        spread: 1.3,
        gravity: -2,
        life: 0.5
      });
    }
    bus.emit('fx:wind', { power: 0.55, dir: v.facing });
    bus.emit('camera:shake_request', { amount: 0.32, dirX: v.facing });
  },

  update(dt) {
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);
    this.cooldownRemaining = this._cd;
  },

  // Driven by rawDt so the advancing tornado stays fluid during 0.45x slow-mo
  updateRaw(rawDt) {
    const dt = Math.min(rawDt || 0.016, 0.05);
    const v = this._vortexActive;
    if (!v) return;
    v.age += dt;
    const k = Math.min(1, v.age / v.duration);

    const curX = THREE.MathUtils.lerp(v.startX, v.endX, Math.min(1, k * 1.15));
    v.center.x = curX;
    if (v.group) v.group.position.x = curX;

    for (const r of v.rings) {
      r.mesh.rotation.z += dt * (4.5 + r.baseR * 2.2);
      r.mesh.position.y = 0.22 + (r.baseR - 0.45) * 1.38 + Math.sin(v.age * 7 + r.offset) * 0.16;
      r.mat.opacity = Math.max(0, 0.80 * (1 - k));
    }

    // Pull & lift enemies gently toward tornado core
    for (const e of v.ctxRef.enemies || []) {
      if (!e || e.alive === false) continue;
      const dx = curX - e.position.x;
      if (Math.abs(dx) <= v.radius && Math.abs(dx) > 0.5) {
        e.position.x += Math.sign(dx) * 4.5 * dt;
        e.position.y = Math.min(1.6, Math.sin(k * Math.PI) * 1.5);
      }
    }

    if (!v.pulse1 && v.age >= 0.65) {
      v.pulse1 = true;
      this._pulseDamage(v, 0.9);
    }
    if (!v.pulse2 && v.age >= 1.25) {
      v.pulse2 = true;
      this._pulseDamage(v, 1.15);
      for (const e of v.ctxRef.enemies || []) {
        if (e) e.position.y = 0;
      }
    }

    if (k >= 1) {
      for (const e of v.ctxRef.enemies || []) {
        if (e) e.position.y = 0;
      }
      this._clearVortex();
    }
  },

  dispose() {
    this._clearVortex();
  }
};