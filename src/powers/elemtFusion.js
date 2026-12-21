// KAGE FLASH — 2-Element Fusion Dome Blasts
// Supports: Magma (Agni+Prithvi), Inferno (Agni+Vayu), Frost (Jal+Vayu),
// Mud (Jal+Prithvi), Sandstorm (Vayu+Prithvi), Overload (Tejas + Any)

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { lightningBolts } from '../fx/lightningBolts.js';

const FUSION_DEFS = {
  'agni+prithvi': { id: 'magma', name: 'MAGMA', color: 0xff3d00, color2: 0xff9f1c, damage: 165, radius: 6.5, effect: 'burn' },
  'agni+vayu':    { id: 'inferno', name: 'INFERNO', color: 0xff7b00, color2: 0xffd166, damage: 155, radius: 6.2, effect: 'burn' },
  'jal+vayu':     { id: 'frost', name: 'FROST', color: 0x9ae6ff, color2: 0xdff6ff, damage: 145, radius: 5.8, effect: 'freeze' },
  'jal+prithvi':  { id: 'mud', name: 'MUD TRAP', color: 0x8d6e4a, color2: 0xc28e5c, damage: 135, radius: 5.5, effect: 'slow' },
  'prithvi+vayu': { id: 'sandstorm', name: 'SANDSTORM', color: 0xe9c28f, color2: 0xffd166, damage: 140, radius: 6.0, effect: 'pull' },
  'tejas+*':      { id: 'overload', name: 'OVERLOAD', color: 0xffe066, color2: 0xff4d6d, damage: 170, radius: 6.0, effect: 'chain' }
};

export default {
  id: 'element_fusion',
  kind: 'powers',
  order: 10,
  name: 'Element Fusion',
  title: '2-Element Dome Blast',
  energyCost: 35,
  cooldown: 8.0,

  _cd: 0,
  _scene: null,
  _domes: [],
  _initScene: false,

  init(ctx) {
    this._scene = ctx?.scene || null;
    this._cd = 0;
    this._domes = [];

    bus.on('element:fusion_cast', (d) => this.castFusion(ctx, d?.pair));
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
    return null;
  },

  castFusion(ctx, pair = ['agni', 'prithvi']) {
    if (!ctx?.player || this._cd > 0 || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    const fusion = this.resolvePair(pair);
    if (!fusion) return;

    bus.emit('energy:spend_request', {
      amount: this.energyCost,
      reason: `fusion_${fusion.id}`,
      onResult: (ok) => {
        if (!ok) return;
        this._executeFusion(ctx, fusion);
      }
    });
  },

  _executeFusion(ctx, fusion) {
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

    // Visual expanding dome
    if (this._scene) {
      const domeGeo = new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62);
      const domeMat = new THREE.MeshBasicMaterial({
        color: fusion.color,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const dome = new THREE.Mesh(domeGeo, domeMat);
      dome.position.copy(center);
      this._scene.add(dome);

      const ringGeo = new THREE.RingGeometry(0.4, 0.65, 32);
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
        life: 0.75,
        maxRadius: fusion.radius
      });
    }

    // Damage + Status Effects
    const enemies = ctx.enemies || [];
    const formMul = ctx.getFormStats?.()?.damageMul || 1;
    for (const e of enemies) {
      if (!e || e.alive === false) continue;
      const d = Math.hypot(e.position.x - center.x, (e.position.z || 0) - center.z);
      if (d <= fusion.radius + 0.5) {
        const dmg = fusion.damage * formMul;
        bus.emit('enemy:damage', {
          enemy: e,
          amount: dmg,
          heavy: true,
          crit: true,
          element: fusion.id === 'overload' ? 'tejas' : pairFirst(pair),
          knockback: { x: (e.position.x >= center.x ? 1 : -1) * 5.5, z: 0 }
        });
        e.hitStun = Math.max(e.hitStun || 0, 0.8);

        if (fusion.effect === 'freeze') e._freezeTimer = Math.max(e._freezeTimer || 0, 1.4);
        if (fusion.effect === 'slow') {
          e._slowTimer = Math.max(e._slowTimer || 0, 3.5);
          e._slowMul = 0.45;
        }
        if (fusion.effect === 'burn') {
          e._burnTimer = Math.max(e._burnTimer || 0, 3.5);
        }
      }
    }

    if (fusion.effect === 'chain' && this._scene) {
      for (const e of enemies) {
        if (!e || e.alive === false) continue;
        lightningBolts.strike({
          position: new THREE.Vector3(e.position.x, 0, e.position.z || 0),
          color: fusion.color,
          skyHeight: 9,
          duration: 0.22
        });
      }
    }

    bus.emit('great:step', { pos: center.clone(), elementColor: fusion.color });
    bus.emit('camera:shake_request', { amount: 0.65 });
    bus.emit('hitstop:request', { duration: 0.20, scale: 0.10 });
    bus.emit('silhouette:pulse', { seconds: 4.0 });
    bus.emit('sfx:play', { id: `fusion_${fusion.id}` });
    bus.emit('banner:show', {
      title: `${fusion.name} FUSION`,
      sub: '2-ELEMENT DOME BLAST',
      ms: 1500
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
      d.domeMat.opacity = 0.55 * (1 - k);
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