// KAGE FLASH — TEJAS (Lightning / Sage Element)
// Signature: Sky Lightning — 3 red-yellow bolts strike target 4m radius + chain sparks to nearby enemies
// Infusion: Micro-stun & chain sparks on normal hits

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { lightningBolts } from '../fx/lightningBolts.js';

const STRIKE_RADIUS = 4.0;
const CHAIN_RADIUS = 6.5;
const BOLT_COUNT = 3;

export default {
  id: 'tejas',
  kind: 'powers',
  order: 5,
  name: 'Tejas',
  title: 'Lightning',
  color: 0xffe066,
  color2: 0xff4d6d,
  energyCost: 25,
  cooldown: 5.0,

  _cd: 0,
  _scene: null,
  _initScene: false,

  init(ctx) {
    this._scene = ctx?.scene || null;
    this._cd = 0;

    bus.on('enemy:damage', (d) => {
      if (d?.element === 'tejas' && d.enemy) {
        d.enemy.hitStun = Math.max(d.enemy.hitStun || 0, 0.22);
      }
    });
    bus.on(CONST.EVENTS.ROUND_START, () => {
      this._cd = 0;
    });
  },

  cast(ctx) {
    if (!ctx?.player || this._cd > 0 || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    if (!this._initScene && this._scene) {
      lightningBolts.init(this._scene);
      this._initScene = true;
    }

    const player = ctx.player;
    const target = ctx.target || ctx.getTarget?.();
    const center = target?.position
      ? new THREE.Vector3(target.position.x, 0, target.position.z || 0)
      : new THREE.Vector3(player.position.x + (player.facing || 1) * 4.0, 0, 0);

    this._cd = this.cooldown;

    // Visual: 3 sky lightning bolts strike around center
    for (let i = 0; i < BOLT_COUNT; i++) {
      const ang = (i / BOLT_COUNT) * Math.PI * 2 + Math.random() * 0.5;
      const r = i === 0 ? 0 : 1.4;
      const strikePos = new THREE.Vector3(
        center.x + Math.cos(ang) * r,
        0,
        center.z + Math.sin(ang) * r
      );
      lightningBolts.strike({
        position: strikePos,
        color: i % 2 === 0 ? 0xffe066 : 0xff4d6d,
        skyHeight: 11 + i * 1.5,
        duration: 0.22 + i * 0.08
      });
    }

    // Damage enemies in strike radius
    const enemies = ctx.enemies || [];
    for (const e of enemies) {
      if (!e || e.alive === false) continue;
      const dist = Math.hypot(e.position.x - center.x, (e.position.z || 0) - center.z);
      if (dist <= STRIKE_RADIUS) {
        const dmg = 125 * (ctx.getFormStats?.()?.damageMul || 1);
        bus.emit('enemy:damage', {
          enemy: e,
          amount: dmg,
          heavy: true,
          crit: true,
          element: 'tejas',
          knockback: { x: (e.position.x >= center.x ? 1 : -1) * 2.5, z: 0 }
        });
        e.hitStun = Math.max(e.hitStun || 0, 0.55);

        // Chain lightning to 1 extra enemy
        this._chainSparks(e, enemies, ctx, dmg * 0.35);
      }
    }

    bus.emit('camera:shake_request', { amount: 0.55 });
    bus.emit('hitstop:request', { duration: 0.16, scale: 0.1 });
    bus.emit('silhouette:pulse', { seconds: 3.2 });
    bus.emit('sfx:play', { id: 'tejas_thunder' });
    bus.emit('banner:show', { title: 'TEJAS — SKY LIGHTNING', sub: 'HALILINTAR STRIKE', ms: 1300 });
  },

  _chainSparks(fromEnemy, enemies, ctx, dmg) {
    let target = null;
    let bestD = CHAIN_RADIUS;
    for (const e of enemies) {
      if (!e || e === fromEnemy || e.alive === false) continue;
      const d = Math.hypot(e.position.x - fromEnemy.position.x, (e.position.z || 0) - (fromEnemy.position.z || 0));
      if (d < bestD) {
        bestD = d;
        target = e;
      }
    }
    if (!target) return;

    lightningBolts.chain({
      from: new THREE.Vector3(fromEnemy.position.x, 1.3, fromEnemy.position.z || 0),
      to: new THREE.Vector3(target.position.x, 1.2, target.position.z || 0),
      color: 0xffe066
    });
    bus.emit('enemy:damage', {
      enemy: target,
      amount: dmg,
      isChip: true,
      element: 'tejas'
    });
  },

  update(dt) {
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);
    this.cooldownRemaining = this._cd;
  },

  dispose() {}
};