// KAGE FLASH — GREAT RASGAN (Minato-style Back-Hit Chakra Sphere)
// Triggered by manual request or GREAT combo finisher block (free = no energy cost).
// Slow-mo 0.25s, camera finisher tilt, cyan-blue Rasengan shader + shockwave.

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { rasenganFX } from '../fx/shaderRasengan.js';
import { particleBursts } from '../fx/particleBursts.js';

const RASGAN_ENERGY = 40;
const RASGAN_DAMAGE = 190;
const CHARGE_TIME = 0.38;

export default {
  id: 'great_rasgan',
  kind: 'special',
  order: 20,
  energyCost: RASGAN_ENERGY,
  damage: RASGAN_DAMAGE,
  cooldown: 6.0,

  _scene: null,
  _queue: [],
  _cd: 0,
  _bound: false,
  _ctxRef: null,

  init(ctx) {
    this._ctxRef = ctx;
    this._scene = ctx?.scene || null;
    if (!this._bound) {
      this._bound = true;
      bus.on('loop:tick', ({ dt }) => this.update(dt));
      bus.on('special:rasgan_cast', (d) => this.cast(d?.ctx || this._ctxRef, d));
      bus.on('player:rasgan_request', (d) => this.cast(this._ctxRef, d));
    }
    if (this._scene) {
      rasenganFX.init(this._scene);
      particleBursts.init(this._scene);
    }
  },

  cast(ctx, opts = {}) {
    const scene = ctx?.scene || this._scene;
    const player = ctx?.player;
    const target = opts?.target || ctx?.target || ctx?.getTarget?.();
    if (!player || !scene) return false;
    if (!opts.free && this._cd > 0) return false;

    if (!opts.free) {
      let allowed = false;
      bus.emit('energy:spend_request', {
        amount: RASGAN_ENERGY,
        reason: 'great_rasgan',
        onResult: (ok) => { allowed = ok; }
      });
      if (!allowed) return false;
      this._cd = this.cooldown;
    } else {
      // Combo-triggered: use charge token (no energy)
      // Still brief cooldown to avoid double triggers
      this._cd = 1.2;
    }

    if (!this._scene) this._scene = scene;
    rasenganFX.init(scene);
    particleBursts.init(scene);

    const facing = player.facing || 1;
    let behindPos = null;
    if (target && target.position) {
      behindPos = new THREE.Vector3(
        target.position.x - facing * 1.45,
        0,
        (target.position.z || 0) + 0.2
      );
      behindPos.x = THREE.MathUtils.clamp(behindPos.x, -CONST.ARENA.BOUNDARY_X + 0.8, CONST.ARENA.BOUNDARY_X - 0.8);
      behindPos.z = THREE.MathUtils.clamp(behindPos.z, -CONST.ARENA.BOUNDARY_Z + 0.8, CONST.ARENA.BOUNDARY_Z - 0.8);
    }

    this._queue.push({
      ctxRef: ctx,
      target,
      facing,
      behindPos,
      age: 0,
      phase: 'teleport',    // teleport -> charge -> impact -> done
      chargeTimer: 0,
      rasenganInstance: null,
      chargedPos: null
    });

    return true;
  },

  update(dt) {
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);
    rasenganFX.update(dt);
    particleBursts.update?.(dt);

    for (let i = this._queue.length - 1; i >= 0; i--) {
      const q = this._queue[i];
      q.age += dt;

      if (q.phase === 'teleport') {
        // Yellow Flash behind target
        const player = q.ctxRef?.player;
        if (player && q.behindPos) {
          const from = player.position.clone();
          player.position.copy(q.behindPos);
          player.iFrames = Math.max(player.iFrames || 0, 0.4);
          if (q.target && q.target.position) {
            const dx = q.target.position.x - player.position.x;
            player.facing = dx >= 0 ? 1 : -1;
          }
          bus.emit(CONST.EVENTS.TELEPORT_FLASH, { from, to: q.behindPos.clone() });
          bus.emit('sfx:play', { id: 'yellow_flash' });
          bus.emit('camera:shake_request', { amount: 0.25 });
        }
        q.phase = 'charge';
        q.chargeTimer = 0;
      } else if (q.phase === 'charge') {
        q.chargeTimer += dt;
        const player = q.ctxRef?.player;
        if (player && !q.rasenganInstance) {
          const pos = new THREE.Vector3(player.position.x, 1.25, player.position.z || 0);
          // slightly toward target's back
          if (q.target && q.target.position) {
            pos.x += (q.target.position.x - player.position.x) * 0.35;
            pos.z += ((q.target.position.z || 0) - (player.position.z || 0)) * 0.35;
          }
          q.chargedPos = pos.clone();
          q.rasenganInstance = rasenganFX.spawn({
            position: pos,
            color: optsColor(q.ctxRef),
            color2: 0xffffff,
            scale: 0.85,
            duration: CHARGE_TIME + 0.15
          });
          bus.emit('camera:finisher', { duration: 1.2, tiltDeg: 28, focusPos: pos.clone() });
          bus.emit('banner:show', { title: 'GREAT RASGAN', sub: 'CHAKRA SPHERE CHARGE', ms: 900 });
        }

        if (q.chargeTimer >= CHARGE_TIME) {
          this._impact(q);
          q.phase = 'done';
        }
      } else if (q.phase === 'done') {
        if (q.age > CHARGE_TIME + 1.1) {
          this._queue.splice(i, 1);
        }
      }
    }
  },

  _impact(q) {
    const ctx = q.ctxRef || {};
    const target = q.target;
    const player = ctx.player;
    const pos = q.chargedPos || (player ? new THREE.Vector3(player.position.x, 1.25, player.position.z || 0) : new THREE.Vector3(0, 1.2, 0));

    const formMul = ctx.getFormStats?.()?.damageMul || 1;
    const dmg = RASGAN_DAMAGE * formMul;

    // Blast visual + sounds
    rasenganFX.burstImpact({ position: pos.clone(), color: optsColor(ctx), color2: 0xffffff, radius: 4.2 });
    bus.emit('great:step', { pos: pos.clone().setY(0.05), elementColor: optsColor(ctx) });
    bus.emit('silhouette:pulse', { seconds: 4.5 });
    bus.emit('camera:finisher', { duration: 1.4, tiltDeg: 35, focusPos: pos.clone() });
    bus.emit('camera:shake_request', { amount: 0.85 });
    bus.emit('hitstop:request', {
      duration: COMBAT_BALANCE.HIT_STOP.RASGAN_DURATION,
      scale: COMBAT_BALANCE.HIT_STOP.RASGAN_SCALE
    });
    bus.emit('sfx:play', { id: 'great_rasgan_impact' });
    bus.emit('banner:show', { title: 'GREAT RASGAN!', sub: 'YELLOW FLASH BACK-HIT', ms: 1600 });

    if (particleBursts.scene) {
      particleBursts.spawn({
        position: pos.clone(),
        color: optsColor(ctx),
        color2: 0xffffff,
        count: 34,
        speed: 11,
        spread: 1.6,
        gravity: -5,
        life: 0.65
      });
    }

    // Damage all enemies in blast radius (or target + nearby in 1v2)
    const enemies = ctx.enemies || (target ? [target] : []);
    for (const e of enemies) {
      if (!e || e.alive === false) continue;
      const d = target ? Math.hypot(e.position.x - (target.position?.x ?? pos.x), (e.position.z || 0) - (target.position?.z ?? pos.z)) : 0;
      const isMain = e === target;
      if (isMain || d <= 4.5) {
        bus.emit('enemy:damage', {
          enemy: e,
          amount: isMain ? dmg : dmg * 0.45,
          heavy: true,
          crit: isMain,
          element: 'tejas',
          knockback: { x: (isMain ? q.facing : 1) * 6.5, z: 0 }
        });
        e.hitStun = Math.max(e.hitStun || 0, isMain ? 1.15 : 0.55);

        // GREAT combo penalties on enemy (guard break + energy/awaken drain event for AI)
        e.blocking = false;
        e.guardBroken = true;
        if (isMain) {
          bus.emit('enemy:guard_break', { enemy: e });
          bus.emit('enemy:energy_drain', { enemy: e, pct: COMBAT_BALANCE.GREAT_COMBO.OPPONENT_ENERGY_DRAIN_PCT });
          bus.emit('enemy:awaken_drain', { enemy: e, amount: COMBAT_BALANCE.GREAT_COMBO.OPPONENT_AWAKEN_DRAIN });
        }
      }
    }
  },

  dispose() {
    this._queue.length = 0;
  }
};

function optsColor(ctx) {
  const elId = ctx?.getActiveElement?.() || 'tejas';
  const elDef = CONST.ELEMENTS[String(elId).toUpperCase()];
  return elDef?.color ?? 0x00e5ff;
}