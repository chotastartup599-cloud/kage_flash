// KAGE FLASH — Normal Melee & Parry/Dodge Controller
// 3-4 Hit Punch/Kick string (Head Punch, Body Blow, Roundhouse, Finisher), Uppercut Launcher,
// Low Sweep, Air Juggle, Block/Parry window & Hit-Stun/Launch application.

import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';

const COMBO_CHAIN = [
  { id: 'punch1', dmg: 26, startup: 0.12, active: 0.10, range: 2.1, launch: 0, knockback: 2.0, heavy: false },
  { id: 'punch2', dmg: 28, startup: 0.14, active: 0.10, range: 2.2, launch: 0, knockback: 2.4, heavy: false },
  { id: 'punch3', dmg: 34, startup: 0.15, active: 0.12, range: 2.4, launch: 0, knockback: 3.8, heavy: true },
  { id: 'punch4', dmg: 38, startup: 0.18, active: 0.14, range: 2.5, launch: 1.8, knockback: 5.0, heavy: true }
];

export default {
  id: 'melee_combos',
  kind: 'moves',
  name: 'Normal Melee Combos',
  order: 10,

  _step: 0,
  _resetTimer: 0,
  _parryWindow: 0,
  _blocking: false,

  init(ctx) {
    bus.on('player:melee_input', (d) => this.handleInput(ctx, d));
    bus.on('player:block_state', ({ blocking }) => {
      this._blocking = !!blocking;
      if (blocking) this._parryWindow = COMBAT_BALANCE.COMBO_TIMING.PARRY_WINDOW;
    });
    bus.on('enemy:attack_incoming', (d) => this._tryParry(ctx, d));
    bus.on(CONST.EVENTS.ROUND_START, () => this.reset());
  },

  reset() {
    this._step = 0;
    this._resetTimer = 0;
    this._parryWindow = 0;
    this._blocking = false;
  },

  handleInput(ctx, d) {
    if (!ctx?.player || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    const player = ctx.player;
    const target = d?.target || player.target;
    if (!target || target.alive === false) return;

    const dist = Math.hypot(
      target.position.x - player.position.x,
      (target.position.z || 0) - player.position.z
    );
    const isKick = d.type === 'kick';
    const isSweep = d.type === 'sweep';
    const isUppercut = d.type === 'uppercut';
    const isAir = d.type === 'air_kick';

    // Range check before connecting
    const maxRange = isKick ? 2.7 : isSweep ? 2.6 : isAir ? 2.5 : 2.3;
    if (dist > maxRange) {
      bus.emit('melee:whiff', { type: d.type });
      return;
    }

    // Resolve combo step
    let move;
    if (isUppercut) {
      move = { id: 'uppercut', dmg: 42, launch: 2.4, knockback: 3.0, heavy: true };
    } else if (isSweep) {
      move = { id: 'low_sweep', dmg: 30, launch: 0, knockback: 2.2, heavy: true, staggerKneel: true };
    } else if (isKick) {
      move = { id: 'roundhouse', dmg: 36, launch: 0.4, knockback: 4.6, heavy: true, guardBreak: true };
    } else if (isAir) {
      move = { id: 'air_kick', dmg: 34, launch: 0, knockback: 3.2, heavy: true };
    } else {
      move = COMBO_CHAIN[Math.min(this._step, COMBO_CHAIN.length - 1)];
      this._step = (this._step + 1) % COMBO_CHAIN.length;
      this._resetTimer = COMBAT_BALANCE.COMBO_TIMING.COMBO_RESET_TIME;
    }

    const formStats = ctx.getFormStats?.() || { damageMul: 1.0 };
    const dmg = move.dmg * (formStats.damageMul || 1);

    // Apply damage + status via HealthSystem
    const hitPos = target.position.clone();
    hitPos.y = 1.2;
    bus.emit('enemy:damage', {
      enemy: target,
      amount: dmg,
      heavy: !!move.heavy,
      knockback: { x: (d.facing || 1) * (move.knockback || 2), z: 0 },
      element: ctx.getActiveElement?.() || 'tejas'
    });

    if (move.staggerKneel) target.hitStun = Math.max(target.hitStun || 0, 0.55);
    if (move.launch > 0 && typeof target.applyLaunch === 'function') {
      target.applyLaunch(move.launch);
    }

    // VFX slash + sparks
    bus.emit('slash:spawn', {
      position: hitPos,
      facing: d.facing || 1,
      color: CONST.ELEMENTS[ctx.getActiveElement?.()?.toUpperCase() || 'TEJAS']?.color || 0x00f5d4,
      scale: move.heavy ? 1.15 : 0.92,
      life: 0.2
    });

    bus.emit('camera:shake_request', { amount: move.heavy ? 0.32 : 0.14 });
    if (move.heavy) {
      bus.emit('hitstop:request', {
        duration: COMBAT_BALANCE.HIT_STOP.NORMAL_DURATION,
        scale: COMBAT_BALANCE.HIT_STOP.NORMAL_SCALE
      });
    }

    bus.emit('player:melee_hit', {
      target,
      damage: dmg,
      type: move.id,
      element: ctx.getActiveElement?.() || 'tejas'
    });
  },

  _tryParry(ctx, incoming) {
    if (this._parryWindow > 0 && this._blocking) {
      this._parryWindow = 0;
      bus.emit('parry:success', { position: ctx?.player?.position?.clone?.() || null });
      bus.emit('sfx:play', { id: 'parry' });
      bus.emit('camera:shake_request', { amount: 0.28 });
      return true;
    }
    return false;
  },

  update(dt) {
    if (this._parryWindow > 0) this._parryWindow = Math.max(0, this._parryWindow - dt);
    if (this._resetTimer > 0) {
      this._resetTimer -= dt;
      if (this._resetTimer <= 0) this._step = 0;
    }
  },

  dispose() {}
};