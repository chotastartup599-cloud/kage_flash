// KAGE FLASH — Exact Impact-Frame Synced Melee & Parry Controller
// Zero damage/VFX at t = 0: starts Mixamo clip at 1.25x, slides forward via step-in lunge,
// and executes hitbox + damage + 0.055s hit-stop + directional shake + element spark burst
// at exact peak contact frames:
//   punch: 0.16s | slash: 0.20s | kick_low: 0.22s (Y=0.25) | kick_high: 0.26s (Y=1.65)
// Cancels pending delayed hit immediately if player is interrupted/hit before impact.

import * as THREE from 'three';
import { gsap } from 'gsap';
import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';

const COMBO_CHAIN = [
  { id: 'punch', anim: 'punch', impactDelay: 0.16, dmg: 26, range: 2.6, launch: 0, knockbackDist: 0.8, heavy: false, targetY: 1.55, tilt: 0.35 },
  { id: 'punch2', anim: 'punch', impactDelay: 0.16, dmg: 29, range: 2.6, launch: 0, knockbackDist: 0.8, heavy: false, targetY: 1.62, tilt: -0.45 },
  { id: 'slash', anim: 'slash', impactDelay: 0.20, dmg: 36, range: 2.75, launch: 0, knockbackDist: 1.2, heavy: true, targetY: 1.35, tilt: 0.3 },
  { id: 'slash_finisher', anim: 'slash', impactDelay: 0.20, dmg: 42, range: 2.85, launch: 1.8, knockbackDist: 1.8, heavy: true, targetY: 1.55, tilt: -0.55 }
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
  _lungeTl: null,
  _pendingStrike: null,
  _playerRef: null,

  init(ctx) {
    this._playerRef = ctx?.player || null;

    bus.on('player:melee_input', (d) => this.handleInput(ctx, d));
    bus.on('player:block_state', ({ blocking }) => {
      this._blocking = !!blocking;
      if (blocking) this._parryWindow = COMBAT_BALANCE.COMBO_TIMING.PARRY_WINDOW;
    });
    bus.on('enemy:attack_incoming', (d) => this._tryParry(ctx, d));

    // Cancel pending delayed hit if player is hit or KO'd before impact frame
    bus.on(CONST.EVENTS.PLAYER_DAMAGED || 'player:damaged', () => this.cancelPending());
    bus.on('player:ko', () => this.cancelPending());
    bus.on(CONST.EVENTS.ROUND_START, () => this.reset());
  },

  cancelPending() {
    this._lungeTl?.kill();
    this._lungeTl = null;
    this._pendingStrike = null;
    if (this._playerRef) this._playerRef.externalAnim = false;
  },

  reset() {
    this.cancelPending();
    this._step = 0;
    this._resetTimer = 0;
    this._parryWindow = 0;
    this._blocking = false;
  },

  _computeLungeX(player, target, facing, maxStep = 1.05, desiredGap = 1.15) {
    const boundX = CONST.ARENA?.BOUNDARY_X ?? 9.0;
    if (!target || target.alive === false) {
      return THREE.MathUtils.clamp(player.position.x + facing * (maxStep * 0.5), -boundX, boundX);
    }
    const dx = target.position.x - player.position.x;
    const dist = Math.abs(dx);
    if (dist > 2.65) {
      return THREE.MathUtils.clamp(player.position.x + facing * 0.45, -boundX, boundX);
    }
    const dir = Math.sign(dx) || facing;
    if (dist <= desiredGap) return player.position.x;
    const step = Math.min(maxStep, dist - desiredGap);
    return THREE.MathUtils.clamp(player.position.x + dir * step, -boundX, boundX);
  },

  handleInput(ctx, d) {
    if (!ctx?.player || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    const player = ctx.player;
    this._playerRef = player;
    const target = d?.target || player.target;
    const facing = d?.facing || player.facing || 1;

    const isKick = d.type === 'kick';
    const isSweep = d.type === 'sweep';
    const isUppercut = d.type === 'uppercut';
    const isAir = d.type === 'air_kick';
    const isSlash = d.type === 'slash';

    let move;
    if (isUppercut) {
      move = { id: 'uppercut', anim: 'punch', impactDelay: 0.16, dmg: 42, range: 2.6, launch: 2.4, knockbackDist: 1.2, heavy: true, targetY: 1.65, tilt: 1.15 };
    } else if (isSweep) {
      move = { id: 'kick_low', anim: 'kick_low', impactDelay: 0.22, dmg: 32, range: 2.8, launch: 0, knockbackDist: 0.8, heavy: true, staggerKneel: true, targetY: 0.25, tilt: 0.08 };
    } else if (isKick) {
      move = { id: 'kick_high', anim: 'kick_high', impactDelay: 0.26, dmg: 38, range: 2.95, launch: 0.5, knockbackDist: 1.8, heavy: true, guardBreak: true, targetY: 1.65, tilt: -0.22 };
    } else if (isAir) {
      move = { id: 'air_kick', anim: 'kick_high', impactDelay: 0.24, dmg: 35, range: 2.8, launch: 0, knockbackDist: 1.5, heavy: true, targetY: 1.65, tilt: -0.25 };
    } else if (isSlash) {
      move = { id: 'slash', anim: 'slash', impactDelay: 0.20, dmg: 38, range: 2.85, launch: 0.6, knockbackDist: 1.4, heavy: true, targetY: 1.45, tilt: 0.48 };
    } else {
      move = COMBO_CHAIN[Math.min(this._step, COMBO_CHAIN.length - 1)];
      this._step = (this._step + 1) % COMBO_CHAIN.length;
      this._resetTimer = COMBAT_BALANCE.COMBO_TIMING.COMBO_RESET_TIME;
    }

    // Cancel any previous un-landed strike
    this.cancelPending();

    // Start 1.25x snappy animation immediately (zero damage/VFX at t = 0)
    player.anim?.play(move.anim, { force: true, lock: true, timeScale: 1.25, fade: 0.1 });
    player.attackLock = Math.max(player.attackLock, move.impactDelay + 0.08);

    // Smooth step-in lunge synced with windup -> impact frame
    const lungeX = this._computeLungeX(player, target, facing, 1.15, 1.15);
    this._lungeTl = gsap.to(player.position, {
      x: lungeX,
      duration: Math.max(0.1, move.impactDelay - 0.02),
      ease: 'power3.out'
    });

    const elId = ctx.getActiveElement?.() || 'tejas';
    const elDef = CONST.ELEMENTS[elId.toUpperCase()] || CONST.ELEMENTS.TEJAS;

    // Schedule impact check at exact Mixamo peak contact frame
    this._pendingStrike = {
      ctx,
      player,
      target,
      facing,
      move,
      elId,
      elDef,
      timer: move.impactDelay
    };
  },

  _executeImpact(strike) {
    const { ctx, player, target, facing, move, elId, elDef } = strike;
    if (!player || player.alive === false || player.state === 'ko' || player.hitStun > 0) return;

    const enemyBaseY = target?.position?.y || 0;
    const contactY = move.id === 'kick_low' ? enemyBaseY + 0.25 : enemyBaseY + (move.targetY || 1.65);

    if (!target || target.alive === false) {
      const whiffPos = player.position.clone().add(new THREE.Vector3(facing * 1.2, contactY, 0));
      bus.emit('slash:spawn', {
        position: whiffPos,
        facing,
        tiltZ: move.tilt || 0.25,
        color: elDef.color,
        scale: move.heavy ? 1.05 : 0.8,
        life: 0.16,
        spin: facing * 3.5
      });
      bus.emit('melee:whiff', { type: move.id });
      return;
    }

    const dist = Math.hypot(
      target.position.x - player.position.x,
      (target.position.z || 0) - player.position.z
    );

    if (dist > move.range) {
      const whiffPos = player.position.clone().add(new THREE.Vector3(facing * 1.2, contactY, 0));
      bus.emit('slash:spawn', {
        position: whiffPos,
        facing,
        tiltZ: move.tilt || 0.25,
        color: elDef.color,
        scale: 0.85,
        life: 0.16,
        spin: facing * 3.0
      });
      bus.emit('melee:whiff', { type: move.id });
      return;
    }

    const formStats = ctx.getFormStats?.() || { damageMul: 1.0 };
    const dmg = move.dmg * (formStats.damageMul || 1);

    // Exact contact point (Y=1.65 for face kick, Y=0.25 for low leg sweep)
    const hitPos = target.position.clone();
    hitPos.y = contactY;

    // Deal damage + trigger enemy 0.06s hit reaction + physical knockback slide velocity
    bus.emit('enemy:damage', {
      enemy: target,
      amount: dmg,
      heavy: !!move.heavy,
      knockback: {
        x: facing * (move.knockbackDist || 0.8),
        z: 0,
        stumbleKneel: !!move.staggerKneel
      },
      element: elId
    });

    if (move.guardBreak) {
      bus.emit('enemy:guard_break', { enemy: target });
    }
    if (move.launch > 0 && typeof target.applyLaunch === 'function') {
      target.applyLaunch(move.launch);
    }

    // Impact VFX: slash arc + bright element spark burst at exact contact point
    bus.emit('slash:spawn', {
      position: hitPos,
      facing,
      tiltZ: move.tilt || 0.3,
      color: elDef.color,
      scale: move.heavy ? 1.35 : 0.98,
      life: 0.22,
      spin: facing * (move.heavy ? 4.8 : 3.2)
    });

    bus.emit('particle:burst', {
      position: hitPos,
      color: elDef.color,
      count: move.heavy ? 18 : 11,
      speed: move.heavy ? 5.5 : 3.8
    });

    if (move.heavy) {
      bus.emit('slash:spawn', {
        position: hitPos,
        facing,
        tiltZ: -(move.tilt || 0.3) * 0.65,
        color: elDef.color2 || 0xffffff,
        scale: 0.98,
        life: 0.18
      });
    }

    // Directional camera shake + 0.055s hit-stop micro-freeze
    bus.emit('camera:shake_request', { amount: move.heavy ? 0.42 : 0.20, dirX: facing });
    bus.emit('hitstop:request', {
      duration: 0.055,
      scale: COMBAT_BALANCE.HIT_STOP?.NORMAL_SCALE ?? 0.12
    });
    bus.emit('sfx:play', { id: move.heavy ? 'heavy_hit' : 'hit' });

    bus.emit('player:melee_hit', {
      target,
      damage: dmg,
      type: move.id,
      element: elId
    });
  },

  _tryParry(ctx) {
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

    if (this._pendingStrike) {
      this._pendingStrike.timer -= dt;
      if (this._pendingStrike.timer <= 0) {
        const s = this._pendingStrike;
        this._pendingStrike = null;
        this._executeImpact(s);
      }
    }
  },

  dispose() {
    this.cancelPending();
  }
};