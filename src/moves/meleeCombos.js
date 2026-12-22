// KAGE FLASH — 8-Move Directional Matrix + SF2 Ink-Slash Pool + Weapon Clash + Knockdown
// Resolves ATK (3-Hit Punch/Sword, Lunging Thrust, Rising Uppercut, Air Downward Cleave)
// and KICK (Mid Roundhouse, High Face Kick @ Y=1.65, Flying Dragon Jump Kick, Low Ankle Sweep @ Y=0.25).
// Features pooled gold/black ink-slash + white shock-ring at exact HIT_Y, 0.12s Weapon Clash,
// and GSAP bounce knockdown on Low Sweep / Heavy Finishers.

import * as THREE from 'three';
import { gsap } from 'gsap';
import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { inputManager } from '../input/inputManager.js';
import { getEquippedWeapon } from '../characters/fighterRig.js';

export const HIT_Y = {
  head: 1.65,
  chest: 1.10,
  ankle: 0.25
};

const MOVE_MATRIX = {
  ATK: {
    neutral: '3-Hit Slash',
    forward: 'Lunging Thrust',
    down: 'Rising Uppercut',
    up: 'Air Cleave',
    back: '3-Hit Slash'
  },
  KICK: {
    neutral: 'Mid Roundhouse',
    forward: 'High Face Kick',
    up: 'Flying Jump Kick',
    down: 'Low Ankle Sweep',
    back: 'Mid Roundhouse'
  }
};

function createCombatFX(scene) {
  const pool = Array.from({ length: 20 }, () => {
    const slashGroup = new THREE.Group();
    const goldMat = new THREE.MeshBasicMaterial({
      color: 0xd9a83e,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const inkMat = new THREE.MeshBasicMaterial({
      color: 0x05070c,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const goldPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 0.24), goldMat);
    const inkCore = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.09), inkMat);
    inkCore.position.z = 0.01;
    slashGroup.add(goldPlane, inkCore);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.028, 6, 32), ringMat);
    scene.add(slashGroup, ring);
    return { slashGroup, goldMat, inkMat, ring, ringMat, busy: false };
  });

  function impact(pos, tiltZ = 0.35, scale = 1.0) {
    const fx = pool.find((x) => !x.busy);
    if (!fx) return;
    fx.busy = true;

    fx.slashGroup.position.copy(pos);
    fx.ring.position.copy(pos);
    fx.slashGroup.lookAt(pos.clone().add(new THREE.Vector3(0, 0, 1)));
    fx.slashGroup.rotation.z = tiltZ;

    fx.goldMat.opacity = 0.95;
    fx.inkMat.opacity = 0.92;
    fx.ringMat.opacity = 0.95;
    fx.slashGroup.scale.set(0.15 * scale, 0.15 * scale, 1);
    fx.ring.scale.setScalar(0.12 * scale);

    gsap.to(fx.slashGroup.scale, { x: 1.85 * scale, y: 1.05 * scale, duration: 0.12, ease: 'power3.out' });
    gsap.to(fx.ring.scale, { x: 2.8 * scale, y: 2.8 * scale, z: 2.8 * scale, duration: 0.24, ease: 'power2.out' });
    gsap.to([fx.goldMat, fx.inkMat, fx.ringMat], {
      opacity: 0,
      duration: 0.25,
      ease: 'power2.in',
      onComplete: () => {
        fx.busy = false;
      }
    });
  }

  return { impact };
}

export function knockdown(target, direction = 1) {
  const root = target?.root || target;
  if (!root || !root.position) return null;

  gsap.killTweensOf(root.position);
  gsap.killTweensOf(root.rotation);

  const model = target?.rig?.modelGroup || null;
  if (model) gsap.killTweensOf(model.rotation);
  if (target) {
    target.knockedDown = true;
    target.hitStun = Math.max(target.hitStun || 0, 0.85);
  }

  const boundX = (CONST.ARENA?.BOUNDARY_X ?? 9.0) - 0.6;
  const endX = THREE.MathUtils.clamp(root.position.x + direction * 0.9, -boundX, boundX);

  const tl = gsap.timeline({
    onComplete: () => {
      if (target) target.knockedDown = false;
    }
  });

  // Fly back + up, rotate onto back at y: 0.36 with bounce, hold 0.35s, recover cleanly
  tl.to(root.position, { x: endX, y: 0.8, duration: 0.18, ease: 'power3.out' }, 0);
  tl.to(root.position, { y: 0.36, duration: 0.12, ease: 'power2.in' }, 0.18);
  tl.to(root.position, { y: 0.43, duration: 0.05 }, 0.30);
  tl.to(root.position, { y: 0.36, duration: 0.05 }, 0.35);

  if (model) {
    tl.to(model.rotation, { x: -Math.PI * 0.48, duration: 0.12 }, 0.18);
    tl.to(model.rotation, { x: 0, duration: 0.18, ease: 'back.out(1.4)' }, 0.72);
  } else {
    tl.to(root.rotation, { z: direction * Math.PI * 0.5, duration: 0.12 }, 0.18);
    tl.to(root.rotation, { z: 0, duration: 0.18, ease: 'back.out(1.4)' }, 0.72);
  }

  tl.to(root.position, { y: 0, duration: 0.14, ease: 'power2.out' }, 0.72);
  return tl;
}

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
  _combatFX: null,
  _lastPlayerAtkTime: -99,
  _lastEnemyAtkTime: -99,

  init(ctx) {
    this._playerRef = ctx?.player || null;
    if (ctx?.scene && !this._combatFX) {
      this._combatFX = createCombatFX(ctx.scene);
    }

    bus.on('player:melee_input', (d) => this.handleInput(ctx, d));
    bus.on('player:block_state', ({ blocking }) => {
      this._blocking = !!blocking;
      if (blocking) this._parryWindow = COMBAT_BALANCE.COMBO_TIMING.PARRY_WINDOW;
    });
    bus.on('enemy:attack_start', () => {
      this._lastEnemyAtkTime = performance.now() / 1000;
    });
    bus.on('enemy:attack_incoming', (d) => this._tryParry(ctx, d));

    bus.on(CONST.EVENTS.PLAYER_DAMAGED || 'player:damaged', () => this.cancelPending());
    bus.on('player:ko', () => this.cancelPending());
    bus.on(CONST.EVENTS.ROUND_START, () => this.reset());
  },

  resolveMove(input) {
    const attack = input.attack?.toUpperCase();
    const direction = input.direction?.toLowerCase() ?? 'neutral';
    if (!['ATK', 'KICK'].includes(attack)) return null;
    const name = MOVE_MATRIX[attack]?.[direction];
    if (!name) return null;
    return {
      name,
      attack,
      direction,
      facing: input.facing ?? 1,
      airborne: direction === 'up'
    };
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
    this._lastPlayerAtkTime = -99;
    this._lastEnemyAtkTime = -99;
  },

  _computeLungeX(player, target, facing, maxStep = 1.25, desiredGap = 1.15) {
    const boundX = CONST.ARENA?.BOUNDARY_X ?? 9.0;
    if (!target || target.alive === false) {
      return THREE.MathUtils.clamp(player.position.x + facing * (maxStep * 0.5), -boundX, boundX);
    }
    const dx = target.position.x - player.position.x;
    const dist = Math.abs(dx);
    if (dist > 3.1) {
      return THREE.MathUtils.clamp(player.position.x + facing * 0.6, -boundX, boundX);
    }
    const dir = Math.sign(dx) || facing;
    if (dist <= desiredGap) return player.position.x;
    const step = Math.min(maxStep, dist - desiredGap);
    return THREE.MathUtils.clamp(player.position.x + dir * step, -boundX, boundX);
  },

  handleInput(ctx, d) {
    if (!ctx?.player || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    if (ctx.scene && !this._combatFX) this._combatFX = createCombatFX(ctx.scene);

    const player = ctx.player;
    this._playerRef = player;
    const target = d?.target || player.target;
    const facing = d?.facing || player.facing || 1;
    const weapon = getEquippedWeapon();

    const isAtkButton = d.step !== undefined || d.dirY !== undefined || ['punch', 'slash', 'uppercut'].includes(d.type);
    const direction = inputManager.getDirectionalInput(facing, player.grounded);
    const resolved = this.resolveMove({ attack: isAtkButton ? 'ATK' : 'KICK', direction, facing });

    let move;
    if (resolved?.attack === 'ATK') {
      if (resolved.direction === 'forward') {
        // Lunging Thrust: sprint_dash + slash
        player.rig?.playFBXClip?.('sprint_dash', { timeScale: 1.9, fade: 0.05, lock: false });
        move = { id: 'lunging_thrust', anim: 'slash', timeScale: 1.65, impactDelay: 0.15, lungeMax: 1.85, dmg: 38, range: 2.85, knockbackDist: 1.6, heavy: true, hitY: HIT_Y.chest, tilt: 0.15 };
      } else if (resolved.direction === 'down') {
        // Rising Uppercut Launcher
        move = { id: 'rising_uppercut', anim: 'punch', timeScale: 1.65, impactDelay: 0.15, lungeMax: 1.15, dmg: 42, range: 2.6, launch: 2.4, knockbackDist: 1.4, isFinisher: true, heavy: true, hitY: HIT_Y.head, tilt: 1.15 };
      } else if (resolved.direction === 'up') {
        // Air Downward Cleave
        move = { id: 'air_cleave', anim: 'dive_slam', timeScale: 1.55, impactDelay: 0.16, lungeMax: 1.35, dmg: 44, range: 2.85, knockbackDist: 1.8, isFinisher: true, heavy: true, hitY: HIT_Y.chest, tilt: -0.65 };
      } else {
        // Neutral / Back: 3-Hit Punch / Sword Combo
        const stepIdx = this._step % 3;
        this._step = (this._step + 1) % 3;
        this._resetTimer = COMBAT_BALANCE.COMBO_TIMING.COMBO_RESET_TIME;
        if (stepIdx === 0) {
          move = { id: 'punch1', anim: 'punch', timeScale: 1.65, impactDelay: 0.15, lungeMax: 1.05, dmg: 26, range: 2.6, knockbackDist: 0.8, heavy: false, hitY: HIT_Y.head, tilt: 0.35 };
        } else if (stepIdx === 1) {
          move = { id: 'punch2', anim: 'punch', timeScale: 1.65, impactDelay: 0.15, lungeMax: 1.1, dmg: 30, range: 2.65, knockbackDist: 0.9, heavy: false, hitY: HIT_Y.chest, tilt: -0.45 };
        } else {
          move = { id: 'sword_finisher', anim: 'sword_combo', timeScale: 1.65, impactDelay: 0.15, lungeMax: 1.35, dmg: 42, range: 2.85, knockbackDist: 1.6, isFinisher: true, heavy: true, hitY: HIT_Y.chest, tilt: -0.55 };
        }
      }
    } else {
      // KICK Matrix
      if (resolved?.direction === 'down') {
        // Low Ankle Sweep: trips enemy onto their back!
        move = { id: 'low_sweep', anim: 'kick_low', timeScale: 1.75, impactDelay: 0.14, lungeMax: 1.15, dmg: 32, range: 2.75, knockbackDist: 0.9, isKnockdown: true, isHeavyKick: true, heavy: true, hitY: HIT_Y.ankle, tilt: 0.08 };
      } else if (resolved?.direction === 'forward') {
        // High Face Kick (Y = 1.65 head impact)
        move = { id: 'high_face_kick', anim: 'kick_high', timeScale: 1.75, impactDelay: 0.17, lungeMax: 1.25, dmg: 40, range: 2.85, knockbackDist: 1.8, isHeavyKick: true, guardBreak: true, heavy: true, hitY: HIT_Y.head, tilt: -0.22 };
      } else if (resolved?.direction === 'up') {
        // Flying Dragon Jump Kick
        move = { id: 'flying_jump_kick', anim: 'kick_high', timeScale: 1.75, impactDelay: 0.17, lungeMax: 1.45, dmg: 42, range: 2.9, knockbackDist: 1.8, isKnockdown: true, isHeavyKick: true, heavy: true, hitY: HIT_Y.head, tilt: -0.35 };
      } else {
        // Neutral / Back: Fast Mid Roundhouse
        move = { id: 'mid_roundhouse', anim: 'kick_high', timeScale: 1.75, impactDelay: 0.17, lungeMax: 1.15, dmg: 36, range: 2.8, knockbackDist: 1.5, isHeavyKick: true, guardBreak: true, heavy: true, hitY: HIT_Y.chest, tilt: -0.18 };
      }
    }

    this.cancelPending();

    const nowSec = performance.now() / 1000;
    this._lastPlayerAtkTime = nowSec;

    // Weapon Clash check: both fighters swung within 0.12s at close range
    if (target && target.alive !== false) {
      const dist = Math.hypot(target.position.x - player.position.x, (target.position.z || 0) - player.position.z);
      const enemySwinging = (nowSec - this._lastEnemyAtkTime <= 0.12) || target.aiState === 'attack';
      if (dist <= 2.7 && enemySwinging && Math.abs(nowSec - this._lastEnemyAtkTime) <= 0.12) {
        const clashPos = player.position.clone().lerp(target.position, 0.5).setY(HIT_Y.chest);
        this._combatFX?.impact(clashPos, 0.78, 1.35);
        bus.emit('particle:burst', { position: clashPos, color: 0xffd166, count: 24, speed: 6.5 });
        bus.emit('sfx:play', { id: 'parry' });
        bus.emit('camera:shake_request', { amount: 0.45 });
        bus.emit('banner:show', { title: 'WEAPON CLASH!', sub: 'STEEL PARRY SPARKS', ms: 650 });

        // 1.0m mutual recoil
        const boundX = (CONST.ARENA?.BOUNDARY_X ?? 9.0) - 0.6;
        player.position.x = THREE.MathUtils.clamp(player.position.x - facing * 1.0, -boundX, boundX);
        target.applyKnockback?.({ x: facing * 1.0, z: 0 });
        return;
      }
    }

    const finalScale = move.timeScale * (weapon.speedBonus || 1.0);
    const scaledDelay = move.impactDelay / (weapon.speedBonus || 1.0);

    player.rig?.playFBXClip?.(move.anim, { timeScale: finalScale, fade: 0.08, lock: true });
    player.anim?.play(move.anim, { force: true, lock: true, timeScale: finalScale, fade: 0.08 });
    player.attackLock = Math.max(player.attackLock, scaledDelay + 0.06);

    const lungeX = this._computeLungeX(player, target, facing, move.lungeMax || 1.2, 1.15);
    this._lungeTl = gsap.to(player.position, {
      x: lungeX,
      duration: Math.max(0.08, scaledDelay - 0.015),
      ease: 'power3.out'
    });

    const elId = ctx.getActiveElement?.() || 'tejas';
    const elDef = CONST.ELEMENTS[elId.toUpperCase()] || CONST.ELEMENTS.TEJAS;

    this._pendingStrike = {
      ctx,
      player,
      target,
      facing,
      move,
      weapon,
      elId,
      elDef,
      timer: scaledDelay
    };
  },

  _executeImpact(strike) {
    const { ctx, player, target, facing, move, weapon, elId, elDef } = strike;
    if (!player || player.alive === false || player.state === 'ko' || player.hitStun > 0) return;

    const hitY = move.hitY ?? HIT_Y.chest;
    const validTarget = target && target !== player && target.alive !== false && (!!target.isEnemy !== !!player.isEnemy);

    if (!validTarget) {
      bus.emit('melee:whiff', { type: move.id });
      return;
    }

    const dist = Math.hypot(
      target.position.x - player.position.x,
      (target.position.z || 0) - player.position.z
    );

    if (dist > move.range) {
      bus.emit('melee:whiff', { type: move.id });
      return;
    }

    const formStats = ctx.getFormStats?.() || { damageMul: 1.0 };
    const heavyWeaponMul = move.heavy ? (weapon.heavyBonus || 1.0) : 1.0;
    const dmg = move.dmg * (formStats.damageMul || 1) * heavyWeaponMul;

    const hitPos = target.root
      ? target.root.localToWorld(new THREE.Vector3(0, hitY, 0))
      : target.position.clone().setY(hitY);

    bus.emit('enemy:damage', {
      enemy: target,
      attacker: player,
      amount: dmg,
      heavy: !!move.heavy,
      crit: !!move.isFinisher,
      knockback: {
        x: facing * (move.knockbackDist || 0.8),
        z: 0
      },
      element: elId
    });

    // Pooled Shadow Fight 2 Gold/Black Ink-Slash + White Shock-Ring at exact hitPoint
    this._combatFX?.impact(hitPos, move.tilt || 0.35, move.heavy ? 1.25 : 0.95);

    if (target.alive !== false && target.hp > 0) {
      if (move.isKnockdown || move.isFinisher) {
        knockdown(target, facing);
        target.rig?.playFBXClip?.('hit_heavy', { timeScale: 1.2, fade: 0.05, lock: true });
      } else if (move.isHeavyKick) {
        target.rig?.playFBXClip?.('hit_heavy', { timeScale: 1.25, fade: 0.05, lock: true });
        bus.emit('particle:burst', { position: target.position.clone().setY(0.1), color: 0xb8a99a, count: 14, speed: 4.5 });
      } else {
        target.rig?.playFBXClip?.('hit', { timeScale: 1.5, fade: 0.04, lock: true });
      }
    }

    if (move.isFinisher) {
      const craterPos = target.position.clone().setY(0.02);
      bus.emit('decal:spawn', { position: craterPos, type: 'crack', radius: 1.6 });
      bus.emit('arena:crater', { position: craterPos, radius: 1.6 });
      bus.emit('combo:finisher', { type: move.id, target, damage: dmg });
    }

    if (move.guardBreak) {
      bus.emit('enemy:guard_break', { enemy: target });
    }
    if (move.launch > 0 && typeof target.applyLaunch === 'function') {
      target.applyLaunch(move.launch);
    }

    const vfxColor = weapon.id === 'halilintar'
      ? 0xffe066
      : (weapon.id === 'sovereign_great' ? 0xffd166 : elDef.color);

    bus.emit('slash:spawn', {
      position: hitPos,
      facing,
      tiltZ: move.tilt || 0.3,
      color: vfxColor,
      scale: move.isFinisher ? 1.5 : (move.heavy ? 1.25 : 0.95),
      life: 0.2,
      spin: facing * (move.heavy ? 4.8 : 3.2)
    });

    bus.emit('particle:burst', {
      position: hitPos,
      color: vfxColor,
      count: move.heavy ? 16 : 10,
      speed: move.heavy ? 5.5 : 3.8
    });

    bus.emit('camera:shake_request', { amount: move.isFinisher ? 0.52 : (move.heavy ? 0.38 : 0.18), dirX: facing });
    bus.emit('hitstop:request', {
      duration: move.isFinisher ? 0.075 : 0.055,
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