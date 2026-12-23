// src/powers/elementFusion.js
// KAGE FLASH — Cinematic 2-Element Fusion Dome Blasts (Slow-Mo Clarity + Wind Sync + Cracks)
// Supports: Magma Meteor (Agni+Prithvi), Overload Storm (Tejas+Jal), Scorch Blaze (Vayu+Agni),
// Wood Bind (Prithvi+Jal), Plasma Tempest (Vayu+Tejas), Sandstorm (Vayu+Prithvi), Steam Detonation.

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { lightningBolts } from '../fx/lightningBolts.js';

const FUSION_DEFS = {
  'agni+prithvi': { id: 'magma',          name: 'MAGMA METEOR',     color: 0xff3d00, color2: 0xff9f1c, damage: 175, radius: 6.5, effect: 'burn' },
  'jal+tejas':    { id: 'overload_storm', name: 'OVERLOAD STORM',   color: 0x00e5ff, color2: 0xffe066, damage: 180, radius: 6.5, effect: 'chain' },
  'agni+vayu':    { id: 'scorch_blaze',   name: 'SCORCH BLAZE',     color: 0xff6b00, color2: 0x38f2b8, damage: 165, radius: 6.2, effect: 'burn' },
  'jal+prithvi':  { id: 'wood_bind',      name: 'WOOD BIND',        color: 0x38b000, color2: 0xd4a373, damage: 150, radius: 5.8, effect: 'bind' },
  'tejas+vayu':   { id: 'plasma_tempest', name: 'PLASMA TEMPEST',   color: 0x72efdd, color2: 0xffe066, damage: 175, radius: 6.4, effect: 'chain' },
  'prithvi+vayu': { id: 'sandstorm',      name: 'SANDSTORM',        color: 0xe9c28f, color2: 0xffd166, damage: 145, radius: 6.0, effect: 'slow' },
  'agni+jal':     { id: 'steam_burst',    name: 'STEAM DETONATION', color: 0x90e0ef, color2: 0xff7b54, damage: 155, radius: 6.0, effect: 'slow' },
  'tejas+*':      { id: 'overload',       name: 'OVERLOAD',         color: 0xffe066, color2: 0xff4d6d, damage: 170, radius: 6.0, effect: 'chain' }
};

export default {
  id: 'element_fusion',
  kind: 'powers',
  order: 10,
  name: 'Element Fusion',
  title: '2-Element Dome Blast',
  energyCost: 25,
  cooldown: 4.5,

  _cd: 0,
  _scene: null,
  _domes: [],
  _initScene: false,

  init(ctx) {
    this._scene = ctx?.scene || null;
    this._cd = 0;
    this._domes = [];

    bus.on('element:fusion_cast', (d) => this.castFusion(ctx, d?.pair, d?.opts));
    bus.on(CONST.EVENTS.ROUND_START, () => {
      this._cd = 0;
      this._clearDomes();
    });
  },

  resolvePair(pair) {
    if (!Array.isArray(pair) || pair.length < 2) return null;
    const a = String(pair[0]).toLowerCase();
    const b = String(pair[1]).toLowerCase();
    const key1 = `${a}+${b}`;
    const key2 = `${b}+${a}`;
    if (FUSION_DEFS[key1]) return FUSION_DEFS[key1];
    if (FUSION_DEFS[key2]) return FUSION_DEFS[key2];
    if (a === 'tejas' || b === 'tejas') return FUSION_DEFS['tejas+*'];
    return {
      id: `${a}_${b}`,
      name: `${a.toUpperCase()} + ${b.toUpperCase()}`,
      color: 0xffd166,
      color2: 0x00e5ff,
      damage: 160,
      radius: 6.0,
      effect: 'burn'
    };
  },

  castFusion(ctx, pair = ['agni', 'prithvi'], opts = {}) {
    if (!ctx?.player || this._cd > 0 || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    const fusion = this.resolvePair(pair);
    if (!fusion) return;

    const cost = opts.cost ?? this.energyCost;
    bus.emit('energy:spend_request', {
      amount: cost,
      reason: `fusion_${fusion.id}`,
      onResult: (ok) => {
        if (!ok) return;
        this._executeFusion(ctx, fusion, pair);
      }
    });
  },

  _executeFusion(ctx, fusion, pair = ['agni', 'prithvi']) {
    if (!this._initScene && this._scene) {
      lightningBolts.init(this._scene);
      this._initScene = true;
    }

    const player = ctx.player;
    const target = ctx.target || ctx.getTarget?.();
    const center = target?.position
      ? new THREE.Vector3(target.position.x, 0.05, target.position.z || 0)
      : new THREE.Vector3(player.position.x + (player.facing || 1) * 3.5, 0.05, 0);

    this._cd = this.cooldown;

    if (this._scene) {
      const domeGeo = new THREE.SphereGeometry(1, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.62);
      const domeMat = new THREE.MeshBasicMaterial({
        color: fusion.color,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const dome = new THREE.Mesh(domeGeo, domeMat);
      dome.position.copy(center);
      this._scene.add(dome);

      const ringGeo = new THREE.RingGeometry(0.4, 0.72, 36);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: fusion.color2,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.copy(center).setY(0.06);
      this._scene.add(ring);

      this._domes.push({
        dome, domeMat, ring, ringMat,
        age: 0,
        life: 1.25,
        maxRadius: fusion.radius
      });
    }

    const enemies = ctx.enemies || [];
    const formMul = ctx.getFormStats?.()?.damageMul || 1;
    for (const e of enemies) {
      if (!e || e.alive === false) continue;
      const d = Math.hypot(e.position.x - center.x, (e.position.z || 0) - center.z);
      if (d <= fusion.radius + 0.5) {
        const dmg = fusion.damage * formMul;
        bus.emit('enemy:damage', {
          enemy: e,
          attacker: player,
          amount: dmg,
          heavy: true,
          crit: true,
          element: fusion.id.includes('overload') ? 'tejas' : pairFirst(pair),
          knockback: { x: (e.position.x >= center.x ? 1 : -1) * 4.5, z: 0 }
        });
        e.hitStun = Math.max(e.hitStun || 0, 1.0);

        if (fusion.effect === 'bind') e._freezeTimer = Math.max(e._freezeTimer || 0, 1.8);
        if (fusion.effect === 'freeze') e._freezeTimer = Math.max(e._freezeTimer || 0, 1.4);
        if (fusion.effect === 'slow') {
          e._slowTimer = Math.max(e._slowTimer || 0, 3.5);
          e._slowMul = 0.45;
        }
        if (fusion.effect === 'burn') {
          e._burnTimer = Math.max(e._burnTimer || 0, 3.8);
        }
      }
    }

    if (fusion.effect === 'chain' && this._scene) {
      for (const e of enemies) {
        if (!e || e.alive === false) continue;
        lightningBolts.strike({
          position: new THREE.Vector3(e.position.x, 0, e.position.z || 0),
          color: fusion.color,
          skyHeight: 10,
          duration: 0.35
        });
      }
    }

    if (stateMachine.is(STATES.DOJO) && Math.abs(center.x - 2.4) <= fusion.radius) {
      bus.emit('dojo:bag_hit', { force: 6.5, direction: player.position.x <= 2.4 ? 1 : -1 });
    }

    bus.emit('arena:crater', { position: center.clone().setY(0.02), radius: 2.2, color: fusion.color });
    bus.emit('fx:wind', { power: 0.85, dir: player.facing || 1 });
    bus.emit('great:step', { pos: center.clone(), elementColor: fusion.color });
    bus.emit('camera:shake_request', { amount: 0.65, dirX: player.facing || 1 });
    bus.emit('time:slowmo_request', { scale: 0.32, duration: 0.55 });
    bus.emit('silhouette:pulse', { seconds: 3.5 });
    bus.emit('sfx:play', { id: `fusion_${fusion.id}` });
    bus.emit('banner:show', {
      title: `${fusion.name}`,
      sub: '2-ELEMENT FUSION BLAST',
      ms: 1450
    });
  },

  _clearDomes() {
    for (const d of this._domes) {
      if (this._scene) {
        this._scene.remove(d.dome);
        this._scene.remove(d.ring);
      }
      d.domeMat.dispose();
      d.ringMat.dispose();
    }
    this._domes.length = 0;
  },

  update(dt) {
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);
    this.cooldownRemaining = this._cd;

    for (let i = this._domes.length - 1; i >= 0; i--) {
      const d = this._domes[i];
      d.age += dt;
      const k = Math.min(1, d.age / d.life);
      const ease = 1 - Math.pow(1 - k, 3);
      const r = d.maxRadius * (0.25 + 0.75 * ease);
      d.dome.scale.set(r, r * 0.72, r);
      d.domeMat.opacity = 0.62 * (1 - k);
      d.ring.scale.setScalar(1 + r * 2.4);
      d.ringMat.opacity = 0.95 * (1 - k);
      if (d.age >= d.life) {
        if (this._scene) {
          this._scene.remove(d.dome);
          this._scene.remove(d.ring);
        }
        d.domeMat.dispose();
        d.ringMat.dispose();
        this._domes.splice(i, 1);
      }
    }
  },

  dispose() {
    this._clearDomes();
  }
};

function pairFirst(pair) {
  if (!Array.isArray(pair)) return 'tejas';
  return pair[0] === 'tejas' ? pair[1] : pair[0];
}
