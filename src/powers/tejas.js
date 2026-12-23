// src/powers/tejas.js
// KAGE FLASH — TEJAS (Thunder Dragon Bolt — 1.55s Sequential Slow-Mo Lightning Sequence)
// 3 colossal sequential sky-to-ground bolts with electric floor cracks, chain arcs, and micro hit-stop.

import * as THREE from 'three';
import { gsap } from 'gsap';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { lightningBolts } from '../fx/lightningBolts.js';
import { particleBursts } from '../fx/particleBursts.js';
import { knockdown } from '../moves/meleeCombos.js';

const STRIKE_RADIUS = 4.2;
const CHAIN_RADIUS = 6.5;

export default {
  id: 'tejas',
  kind: 'powers',
  order: 5,
  name: 'Tejas',
  title: 'Thunder Dragon Bolt',
  color: 0xffe066,
  color2: 0xff4d6d,
  energyCost: 15,
  cooldown: 4.5,

  _cd: 0,
  _scene: null,
  _initScene: false,
  _activeTl: null,

  init(ctx) {
    this._scene = ctx?.scene || null;
    this._cd = 0;

    bus.on('enemy:damage', (d) => {
      if (d?.element === 'tejas' && d.enemy) {
        d.enemy.hitStun = Math.max(d.enemy.hitStun || 0, 0.25);
      }
    });
    bus.on(CONST.EVENTS.ROUND_START, () => {
      this._cd = 0;
      this._activeTl?.kill();
      this._activeTl = null;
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
      ? new THREE.Vector3(target.position.x, 0, 0)
      : new THREE.Vector3(player.position.x + (player.facing || 1) * 4.0, 0, 0);

    this._cd = this.cooldown;
    this._activeTl?.kill();

    const tl = gsap.timeline({ onComplete: () => { this._activeTl = null; } });
    this._activeTl = tl;

    // 0.00s: Sky darkens + magic_area + 0.45x slow-mo
    tl.call(() => {
      player.anim?.play?.('magic_area', { force: true, lock: true, timeScale: 2.4 });
      bus.emit('time:slowmo_request', { scale: 0.45, duration: 0.85 });
      bus.emit('silhouette:pulse', { seconds: 2.4 });
      bus.emit('camera:finisher', { duration: 1.45, tiltDeg: 10, focusPos: center.clone().setY(1.2) });
      bus.emit('banner:show', { title: 'TEJAS — THUNDER DRAGON', sub: 'SKY LIGHTNING STRIKE', ms: 1300 });
    }, null, 0.00);

    const offsets = [-1.1, 0.0, 1.1];
    offsets.forEach((ox, idx) => {
      tl.call(() => {
        const strikePos = new THREE.Vector3(center.x + ox, 0, 0);
        const col = idx === 2 ? 0xff4d6d : 0xffe066;
        lightningBolts.strike({
          position: strikePos,
          color: col,
          skyHeight: 12 + idx * 1.5,
          duration: 0.30
        });

        bus.emit('arena:crater', { position: strikePos.clone().setY(0.02), radius: idx === 2 ? 2.1 : 1.3, color: col });
        bus.emit('camera:shake_request', { amount: idx === 2 ? 0.58 : 0.30 });
        bus.emit('fx:wind', { power: idx === 2 ? 0.7 : 0.35, dir: player.facing || 1 });
        bus.emit('sfx:play', { id: 'tejas_thunder' });

        if (particleBursts.scene) {
          particleBursts.spawn({
            position: strikePos.clone().setY(0.9),
            color: col,
            color2: 0xffffff,
            count: 20,
            speed: 7.5,
            spread: 1.3,
            gravity: -4,
            life: 0.45
          });
        }

        if (stateMachine.is(STATES.DOJO) && Math.abs(strikePos.x - 2.4) <= 3.0) {
          bus.emit('dojo:bag_hit', { force: 5.5, direction: player.position.x <= 2.4 ? 1 : -1 });
        }

        const enemies = ctx.enemies || [];
        const perBoltDmg = (idx === 2 ? 65 : 35) * (ctx.getFormStats?.()?.damageMul || 1);
        for (const e of enemies) {
          if (!e || e.alive === false) continue;
          if (Math.abs(e.position.x - strikePos.x) <= STRIKE_RADIUS) {
            bus.emit('enemy:damage', {
              enemy: e,
              attacker: player,
              amount: perBoltDmg,
              heavy: true,
              crit: idx === 2,
              element: 'tejas',
              knockback: { x: (player.facing || 1) * (idx === 2 ? 3.5 : 1.2), z: 0 }
            });
            if (idx === 2 && e.alive !== false && e.hp > 0) {
              knockdown(e, player.facing || 1);
            } else {
              e.hitStun = Math.max(e.hitStun || 0, 0.45);
            }
            this._chainSparks(e, enemies, perBoltDmg * 0.35);
          }
        }
      }, null, 0.28 + idx * 0.24);
    });
  },

  _chainSparks(fromEnemy, enemies, dmg) {
    let target = null;
    let bestD = CHAIN_RADIUS;
    for (const e of enemies) {
      if (!e || e === fromEnemy || e.alive === false) continue;
      const d = Math.abs(e.position.x - fromEnemy.position.x);
      if (d < bestD) {
        bestD = d;
        target = e;
      }
    }
    if (!target) return;

    lightningBolts.chain({
      from: new THREE.Vector3(fromEnemy.position.x, 1.3, 0),
      to: new THREE.Vector3(target.position.x, 1.2, 0),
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

  dispose() {
    this._activeTl?.kill();
    this._activeTl = null;
  }
};