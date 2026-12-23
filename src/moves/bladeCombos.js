// src/moves/bladeCombos.js
// KAGE FLASH — Katana / Energy Blade X-Slash Combo (Uses Trimmed 'slash', Single-Fire Anim, Dojo Bag Hit)
// Replaced removed 'sword_combo' with trimmed 'slash' (speed 2.0), removed duplicate playFBXClip call,
// adds Practice Dojo Punching Bag hit detection, and guards knockedDown targets cleanly.

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { getEquippedWeapon, CLIP_SPEEDS } from '../characters/fighterRig.js';
import { knockdown, HIT_Y } from './meleeCombos.js';

export default {
  id: 'blade_combos',
  kind: 'moves',
  name: 'Blade Slash Combo',
  order: 12,

  _slashIndex: 0,
  _resetTimer: 0,
  _pendingBlade: null,
  _lunge: null,

  init(ctx) {
    bus.on('player:blade_input', (d) => this.performSlash(ctx, d));
    bus.on(CONST.EVENTS.PLAYER_DAMAGED || 'player:damaged', () => this.cancelPending());
    bus.on(CONST.EVENTS.ROUND_START, () => {
      this.cancelPending();
      this._slashIndex = 0;
      this._resetTimer = 0;
    });
  },

  cancelPending() {
    this._lunge = null;
    this._pendingBlade = null;
  },

  performSlash(ctx, d) {
    if (!ctx?.player || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    const player = ctx.player;
    if (player.knockedDown || player.state === 'ko') return;

    const target = d?.target || player.target;
    const facing = d?.facing || player.facing || 1;
    const weapon = getEquippedWeapon();

    this.cancelPending();

    const isSecond = !!d?.comboFinisher || this._slashIndex === 1;
    this._slashIndex = isSecond ? 0 : 1;
    this._resetTimer = 0.85;

    const speedMul = (CLIP_SPEEDS.slash || 2.0) * (weapon.speedBonus || 1.0);
    const impactDelay = 0.47 / speedMul;

    // Single-fire trimmed 'slash' via anim.play
    player.anim?.play('slash', { force: true, lock: true, timeScale: speedMul, fade: 0.07 });
    player.attackLock = Math.max(player.attackLock, impactDelay + 0.12);

    if (target && target.alive !== false) {
      const dx = target.position.x - player.position.x;
      if (Math.abs(dx) <= 3.2 && Math.abs(dx) > 1.2) {
        const step = Math.min(1.25, Math.abs(dx) - 1.15);
        this._lunge = {
          player,
          remaining: Math.max(0.05, impactDelay - 0.01),
          speed: (Math.sign(dx) * step) / Math.max(0.05, impactDelay - 0.01)
        };
      }
    }

    this._pendingBlade = {
      ctx,
      player,
      target,
      facing,
      isSecond,
      weapon,
      timer: impactDelay
    };
  },

  _executeBladeImpact(b) {
    const { ctx, player, target, facing, isSecond, weapon } = b;
    if (!player || player.alive === false || player.hitStun > 0 || player.knockedDown) return;

    const elId = ctx.getActiveElement?.() || 'tejas';
    const elDef = CONST.ELEMENTS[elId.toUpperCase()] || CONST.ELEMENTS.TEJAS;
    const formMul = ctx.getFormStats?.()?.damageMul || 1.0;
    const heavyMul = weapon.heavyBonus || 1.0;
    const dmg = (isSecond ? 54 : 44) * formMul * heavyMul;

    if (stateMachine.is(STATES.DOJO) && Math.abs(player.position.x - 2.4) <= 2.95) {
      bus.emit('dojo:bag_hit', {
        force: isSecond ? 6.0 : 4.2,
        direction: player.position.x <= 2.4 ? 1 : -1,
        damage: dmg,
        move: isSecond ? 'blade_x_finisher' : 'blade_slash'
      });
    }

    if (target?.knockedDown) return;
    const validTarget = target && target !== player && target.alive !== false && (!!target.isEnemy !== !!player.isEnemy);
    if (!validTarget) return;

    const dist = Math.hypot(target.position.x - player.position.x, (target.position.z || 0) - player.position.z);
    if (dist > 2.95) return;

    const hitPos = target.root
      ? target.root.localToWorld(new THREE.Vector3(0, HIT_Y.chest, 0))
      : target.position.clone().setY(HIT_Y.chest);

    bus.emit('enemy:damage', {
      enemy: target,
      attacker: player,
      amount: dmg,
      heavy: true,
      crit: isSecond,
      knockback: { x: facing * (isSecond ? 4.2 : 1.6), z: 0 },
      element: elId
    });

    if (target.alive !== false && target.hp > 0) {
      if (isSecond) {
        knockdown(target, facing);
      } else {
        target.anim?.play?.('hit', { force: true, lock: true, timeScale: CLIP_SPEEDS.hit || 1.75 });
      }
      bus.emit('particle:burst', { position: target.position.clone().setY(0.1), color: 0xb8a99a, count: 14, speed: 4.2 });
    }

    const slashColor = weapon.id === 'halilintar'
      ? 0xffe066
      : (weapon.id === 'sovereign_great' ? 0xffd166 : elDef.color);

    bus.emit('slash:spawn', {
      position: hitPos,
      facing,
      tiltZ: isSecond ? -0.55 : 0.55,
      color: slashColor,
      scale: isSecond ? 1.5 : 1.15,
      life: 0.26,
      spin: isSecond ? -4.5 : 4.5
    });
    bus.emit('slash:spawn', {
      position: hitPos,
      facing,
      tiltZ: isSecond ? 0.55 : -0.55,
      color: elDef.color2 || 0xffffff,
      scale: isSecond ? 1.2 : 0.95,
      life: 0.22
    });
    bus.emit('particle:burst', { position: hitPos, color: slashColor, count: isSecond ? 20 : 12, speed: 5.2 });

    if (isSecond) {
      const craterPos = target.position.clone().setY(0.02);
      bus.emit('decal:spawn', { position: craterPos, type: 'crack', radius: 1.6 });
      bus.emit('arena:crater', { position: craterPos, radius: 1.6, color: slashColor });
      bus.emit('fx:wind', { power: 0.45, dir: facing });
      bus.emit('combo:finisher', { type: 'blade_x', target, damage: dmg });
    }

    bus.emit('camera:shake_request', { amount: isSecond ? 0.48 : 0.26, dirX: facing });
    bus.emit('hitstop:request', {
      duration: isSecond ? COMBAT_BALANCE.HIT_STOP.FINISHER_DURATION : 0.07,
      scale: isSecond ? COMBAT_BALANCE.HIT_STOP.FINISHER_SCALE : COMBAT_BALANCE.HIT_STOP.NORMAL_SCALE
    });
    bus.emit('sfx:play', { id: isSecond ? 'blade_heavy' : 'blade_slash' });

    bus.emit('player:melee_hit', {
      target,
      damage: dmg,
      type: isSecond ? 'blade_x_finisher' : 'blade_slash',
      element: elId
    });
  },

  update(dt) {
    if (this._resetTimer > 0) {
      this._resetTimer -= dt;
      if (this._resetTimer <= 0) this._slashIndex = 0;
    }

    if (this._lunge) {
      const L = this._lunge;
      const stepDt = Math.min(dt, L.remaining);
      const boundX = CONST.ARENA?.BOUNDARY_X ?? 9.0;
      L.player.position.x = THREE.MathUtils.clamp(L.player.position.x + L.speed * stepDt, -boundX, boundX);
      L.remaining -= dt;
      if (L.remaining <= 0) this._lunge = null;
    }

    if (this._pendingBlade) {
      this._pendingBlade.timer -= dt;
      if (this._pendingBlade.timer <= 0) {
        const b = this._pendingBlade;
        this._pendingBlade = null;
        this._executeBladeImpact(b);
      }
    }
  },

  dispose() {
    this.cancelPending();
  }
};