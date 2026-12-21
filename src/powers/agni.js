// KAGE FLASH — AGNI (Fire Element)
// Signature: Mouth Fire Cone (5.5m, 45°) + Burn DOT on enemies
// Infusion: Normal hits apply light burn (2 dmg/sec for 3s)

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { registry } from '../core/registry.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { slashTrails } from '../fx/slashTrails.js';

const FIRE_RANGE = 5.5;
const FIRE_CONE_DOT = 0.65; // cos(49°)
const BURN_DURATION = 4.0;
const BURN_DPS = 9;

export default {
  id: 'agni',
  kind: 'powers',
  order: 1,
  name: 'Agni',
  title: 'Fire',
  color: 0xff6b35,
  color2: 0xffd166,
  energyCost: 20,
  cooldown: 4.0,

  _cd: 0,
  _scene: null,
  _coneGroup: null,
  _burnList: [],

  init(ctx) {
    this._scene = ctx?.scene || null;
    this._cd = 0;
    this._burnList = [];

    bus.on('enemy:damage', (d) => {
      if (d?.element === 'agni' && d.enemy) {
        this._applyBurn(d.enemy, 3.0, BURN_DPS * 0.5);
      }
    });
    bus.on(CONST.EVENTS.ROUND_START, () => {
      this._cd = 0;
      this._burnList.length = 0;
    });
  },

  cast(ctx) {
    if (!ctx?.player || this._cd > 0 || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    const player = ctx.player;
    const facing = player.facing || 1;
    const origin = player.position.clone();
    origin.y = 1.5;

    const dir = new THREE.Vector3(facing, 0, 0).normalize();

    this._cd = this.cooldown;

    // Cone hit detection against enemies
    const enemies = ctx.enemies || [];
    for (const e of enemies) {
      if (!e || e.alive === false) continue;
      const toEnemy = new THREE.Vector3(
        e.position.x - origin.x,
        (e.position.y + 1.0) - origin.y,
        (e.position.z || 0) - origin.z
      );
      const dist = toEnemy.length();
      if (dist > FIRE_RANGE + 1.5) continue;
      const nd = toEnemy.clone().normalize();
      if (nd.dot(dir) < FIRE_CONE_DOT) continue;

      const dmg = 95 * (ctx.getFormStats?.()?.damageMul || 1);
      bus.emit('enemy:damage', {
        enemy: e,
        amount: dmg,
        heavy: true,
        element: 'agni',
        knockback: { x: facing * 4.2, z: 0 }
      });
      this._applyBurn(e, BURN_DURATION, BURN_DPS);
    }

    // Visual Cone FX: layered slash arcs + ground scorch
    for (let i = 0; i < 3; i++) {
      bus.emit('slash:spawn', {
        position: origin.clone().addScaledVector(dir, 1.2 + i * 1.2),
        facing,
        tiltZ: (i - 1) * 0.15,
        color: i % 2 === 0 ? 0xff6b35 : 0xffd166,
        scale: 1.4 + i * 0.35,
        life: 0.42,
        spin: (i % 2 === 0 ? 2.5 : -2.5)
      });
    }

    // Ground scorch
    bus.emit('great:step', {
      pos: origin.clone().addScaledVector(dir, 2.5).setY(0.02),
      elementColor: 0xff6b35
    });

    bus.emit('camera:shake_request', { amount: 0.42 });
    bus.emit('hitstop:request', { duration: 0.14, scale: 0.12 });
    bus.emit('silhouette:pulse', { seconds: 2.5 });
    bus.emit('sfx:play', { id: 'agni_mouth_fire' });
    bus.emit('banner:show', { title: 'AGNI — MOUTH FIRE', sub: 'FIRE CONE', ms: 1100 });
  },

  _applyBurn(enemy, duration, dps) {
    let entry = this._burnList.find((b) => b.enemy === enemy);
    if (entry) {
      entry.timeLeft = Math.max(entry.timeLeft, duration);
      entry.dps = Math.max(entry.dps, dps);
    } else {
      this._burnList.push({ enemy, timeLeft: duration, dps, tickAcc: 0 });
    }
  },

  update(dt) {
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);
    this.cooldownRemaining = this._cd;

    for (let i = this._burnList.length - 1; i >= 0; i--) {
      const b = this._burnList[i];
      if (!b.enemy || b.enemy.alive === false) {
        this._burnList.splice(i, 1);
        continue;
      }
      b.timeLeft -= dt;
      b.tickAcc += dt;
      if (b.tickAcc >= 0.5) {
        b.tickAcc = 0;
        bus.emit('enemy:damage', {
          enemy: b.enemy,
          amount: b.dps * 0.5,
          isChip: true,
          element: 'agni'
        });
      }
      if (b.timeLeft <= 0) this._burnList.splice(i, 1);
    }
  },

  dispose() {
    this._burnList.length = 0;
  }
};