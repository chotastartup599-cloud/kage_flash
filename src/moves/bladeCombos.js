// KAGE FLASH — Katana / Energy Blade X-Slash Combo & Crescent Trail
// Two diagonal slashes (X pattern) with elemental ribbon trail + bleed/shadow edge bonus.

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';

export default {
  id: 'blade_combos',
  kind: 'moves',
  name: 'Blade Slash Combo',
  order: 12,

  _slashIndex: 0,
  _resetTimer: 0,

  init(ctx) {
    bus.on('player:blade_input', (d) => this.performSlash(ctx, d));
    bus.on(CONST.EVENTS.ROUND_START, () => {
      this._slashIndex = 0;
      this._resetTimer = 0;
    });
  },

  performSlash(ctx, d) {
    if (!ctx?.player || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    const player = ctx.player;
    const target = d?.target || player.target;
    if (!target || target.alive === false) return;

    const dist = Math.hypot(
      target.position.x - player.position.x,
      (target.position.z || 0) - player.position.z
    );
    const range = 2.9;
    if (dist > range) return;

    const elId = ctx.getActiveElement?.() || 'tejas';
    const elDef = CONST.ELEMENTS[elId.toUpperCase()] || CONST.ELEMENTS.TEJAS;
    const formMul = ctx.getFormStats?.()?.damageMul || 1.0;

    // Two-stage X slash
    const isSecond = this._slashIndex === 1;
    const dmg = (isSecond ? 58 : 48) * formMul;

    const hitPos = target.position.clone();
    hitPos.y = 1.2;

    bus.emit('enemy:damage', {
      enemy: target,
      amount: dmg,
      heavy: true,
      crit: isSecond,
      knockback: { x: (d.facing || 1) * (isSecond ? 5.2 : 3.0), z: 0 },
      element: elId
    });

    // Dual crescent slash arcs (X pattern)
    bus.emit('slash:spawn', {
      position: hitPos,
      facing: d.facing || 1,
      tiltZ: isSecond ? -0.55 : 0.55,
      color: elDef.color,
      scale: isSecond ? 1.35 : 1.05,
      life: 0.26,
      spin: isSecond ? -4.2 : 4.2
    });
    bus.emit('slash:spawn', {
      position: hitPos,
      facing: d.facing || 1,
      tiltZ: isSecond ? 0.55 : -0.55,
      color: elDef.color2,
      scale: isSecond ? 1.1 : 0.9,
      life: 0.22
    });

    bus.emit('camera:shake_request', { amount: isSecond ? 0.42 : 0.24 });
    bus.emit('hitstop:request', {
      duration: isSecond ? COMBAT_BALANCE.HIT_STOP.FINISHER_DURATION : COMBAT_BALANCE.HIT_STOP.NORMAL_DURATION,
      scale: isSecond ? COMBAT_BALANCE.HIT_STOP.FINISHER_SCALE : COMBAT_BALANCE.HIT_STOP.NORMAL_SCALE
    });
    bus.emit('sfx:play', { id: isSecond ? 'blade_heavy' : 'blade_slash' });

    if (isSecond) {
      bus.emit('combo:finisher', { type: 'blade_x', target, damage: dmg });
    }

    this._slashIndex = isSecond ? 0 : 1;
    this._resetTimer = 0.85;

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
  },

  dispose() {}
};