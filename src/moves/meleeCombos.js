// KAGE FLASH — Surgical Melee Combos (Final Patch A)
// Fixes: prevents re-hitting knockedDown target inside _executeImpact() and kills prior target._kdTl
// before starting a new knockdown timeline so get_up timers never overlap.

import * as THREE from 'three';
import { gsap } from 'gsap';
import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { inputManager } from '../input/inputManager.js';
import { getEquippedWeapon, CLIP_SPEEDS } from '../characters/fighterRig.js';

export const HIT_Y = {
  head: 1.65,
  chest: 1.10,
  ankle: 0.25
};

const TIMING_TABLE = {
  punch:       { speed: 1.80, hits: [0.20] },
  punch_cross: { speed: 1.70, hits: [0.27] },
  uppercut:    { speed: 1.60, hits: [0.40] },
  kick_low:    { speed: 2.00, hits: [0.38] },
  slash:       { speed: 2.00, hits: [0.47] },
  kick_high:   { speed: 2.00, hits: [0.45] },
  flying_kick: { speed: 1.60, hits: [0.40], lunge: true }
};

const MOVE_MATRIX = {
  ATK: {
    neutral: 'Jab -> Cross -> Slash',
    forward: 'Lunging Slash',
    up_forward: 'Rising Uppercut',
    up: 'Rising Uppercut',
    up_back: 'Rising Uppercut',
    down: 'Jab',
    down_back: 'Jab',
    back: 'Jab -> Cross -> Slash'
  },
  KICK: {
    neutral: 'High -> Low -> High Kick',
    forward: 'High Kick',
    up_forward: 'Flying Kick',
    up: 'Flying Kick',
    up_back: 'Flying Kick',
    down: 'Low Sweep',
    down_back: 'In-Place High Kick',
    back: 'In-Place High Kick'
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
    fx.ringMat.opacity = 0.88;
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

  // Kill any prior knockdown timeline so get_up timers never overlap!
  if (target?._kdTl) {
    target._kdTl.kill();
    target._kdTl = null;
  }

  gsap.killTweensOf(root.position);
  if (target) {
    target.knockedDown = true;
    target.hitStun = Math.max(target.hitStun || 0, 1.6);
    target.aiState = 'recover';
    target.aiTimer = 0.25;
    target.anim?.play?.('ko_fall', { force: true, lock: true, timeScale: 3.5 });
  }

  const boundX = (CONST.ARENA?.BOUNDARY_X ?? 9.0) - 0.6;
  const endX = THREE.MathUtils.clamp(root.position.x + direction * 0.9, -boundX, boundX);

  const tl = gsap.timeline({
    onComplete: () => {
      if (target) {
        target._kdTl = null;
        target.knockedDown = false;
        target.aiState = 'recover';
        target.aiTimer = Math.max(target.aiTimer || 0, 0.25);
      }
    }
  });

  if (target) target._kdTl = tl;

  tl.to(root.position, { x: endX, y: 0.55, duration: 0.18, ease: 'power3.out' }, 0);
  tl.to(root.position, { y: 0, duration: 0.16, ease: 'power2.in' }, 0.18);
  tl.call(() => {
    if (target && target.alive !== false && target.hp > 0 && !target.rig?._cinematicLock && target.state !== 'ko') {
      target.aiState = 'recover';
      target.aiTimer = Math.max(target.aiTimer || 0, 0.25);
      target.anim?.play?.('get_up', { force: true, lock: true, timeScale: CLIP_SPEEDS.get_up || 3.4, fade: 0.08 });
    }
  }, null, 0.54);
  tl.to(root.position, { y: 0, duration: 0.05 }, 1.50);

  return tl;
}

export default {
  id: 'melee_combos',
  kind: 'moves',
  name: 'Normal Melee Combos',
  order: 10,

  _step: 0,
  _kickStep: 0,
  _resetTimer: 0,
  _kickResetTimer: 0,
  _parryWindow: 0,
  _blocking: false,
  _lunge: null,
  _activeAttack: null,
  _playerRef: null,
  _combatFX: null,
  _lastPlayerAtkTime: -99,
  _lastEnemyAtkTime: -99,
  _simTime: 0,
  _comboHitsByTarget: new Map(),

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
      this._lastEnemyAtkTime = this._simTime;
    });
    bus.on('enemy:attack_incoming', (d) => this._tryParry(ctx, d));

    bus.on(CONST.EVENTS.PLAYER_DAMAGED || 'player:damaged', () => this.cancelPending());
    bus.on('player:ko', () => this.cancelPending());
    bus.on(CONST.EVENTS.ROUND_START, () => this.reset());
  },

  resolveMove(input) {
    const attack = input.attack?.toUpperCase();
    const sector = input.direction?.toLowerCase() ?? 'neutral';
    if (!['ATK', 'KICK'].includes(attack)) return null;
    const name = MOVE_MATRIX[attack]?.[sector] || MOVE_MATRIX[attack].neutral;
    return {
      name,
      attack,
      direction: sector,
      facing: input.facing ?? 1,
      airborne: !input.grounded || sector === 'up' || sector === 'up_forward'
    };
  },

  cancelPending() {
    this._lunge = null;
    this._activeAttack = null;
    if (this._playerRef) this._playerRef.externalAnim = false;
  },

  reset() {
    this.cancelPending();
    this._step = 0;
    this._kickStep = 0;
    this._resetTimer = 0;
    this._kickResetTimer = 0;
    this._parryWindow = 0;
    this._blocking = false;
    this._lastPlayerAtkTime = -99;
    this._lastEnemyAtkTime = -99;
    this._comboHitsByTarget.clear();
  },

  _computeLungeDelta(player, target, facing, maxStep = 0, desiredGap = 1.15) {
    if (!maxStep || maxStep <= 0) return 0;
    const boundX = CONST.ARENA?.BOUNDARY_X ?? 9.0;
    if (!target || target.alive === false) {
      const dest = THREE.MathUtils.clamp(player.position.x + facing * (maxStep * 0.55), -boundX, boundX);
      return dest - player.position.x;
    }
    const dx = target.position.x - player.position.x;
    const dist = Math.abs(dx);
    if (dist > 3.4) {
      const dest = THREE.MathUtils.clamp(player.position.x + facing * 0.75, -boundX, boundX);
      return dest - player.position.x;
    }
    const dir = Math.sign(dx) || facing;
    if (dist <= desiredGap) return 0;
    const step = Math.min(maxStep, dist - desiredGap);
    const dest = THREE.MathUtils.clamp(player.position.x + dir * step, -boundX, boundX);
    return dest - player.position.x;
  },

  handleInput(ctx, d) {
    if (!ctx?.player || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    if (ctx.player.rig?._cinematicLock || ctx.player.knockedDown) return;
    if (ctx.scene && !this._combatFX) this._combatFX = createCombatFX(ctx.scene);

    const player = ctx.player;
    this._playerRef = player;
    const target = d?.target || player.target;
    const facing = d?.facing || player.facing || 1;
    const weapon = getEquippedWeapon();

    const isAtkButton = d.button === 'ATK' || d.step !== undefined || ['punch', 'slash', 'uppercut', 'air_cleave'].includes(d.type);
    const sector = d.sector || inputManager.get6SectorDirection(facing);
    const airborne = !player.isGrounded;

    let move;
    if (isAtkButton) {
      if (airborne) {
        move = {
          id: 'air_cleave', anim: 'slash', timeScale: TIMING_TABLE.slash.speed, hits: TIMING_TABLE.slash.hits,
          lungeMax: 1.15, dmg: 44, range: 2.85, knockbackDist: 1.7,
          isFinisher: true, isKnockdown: true, heavy: true, hitY: HIT_Y.chest, hitReact: 'punch_hit', tilt: -0.65
        };
      } else if (sector === 'up' || sector === 'up_forward' || sector === 'up_back') {
        move = {
          id: 'rising_uppercut', anim: 'uppercut', timeScale: TIMING_TABLE.uppercut.speed, hits: TIMING_TABLE.uppercut.hits,
          lungeMax: 0, dmg: 44, range: 2.65, launch: 2.5, knockbackDist: 1.2,
          isFinisher: true, isKnockdown: true, heavy: true, hitY: HIT_Y.head, hitReact: 'punch_hit', tilt: 1.15
        };
      } else if (sector === 'forward') {
        move = {
          id: 'lunging_slash', anim: 'slash', timeScale: TIMING_TABLE.slash.speed, hits: TIMING_TABLE.slash.hits,
          lungeMax: 1.65, dmg: 40, range: 2.75, knockbackDist: 1.5,
          heavy: true, hitY: HIT_Y.chest, hitReact: 'punch_hit', tilt: 0.15
        };
      } else if (sector === 'down' || sector === 'down_back' || sector === 'down_forward') {
        move = {
          id: 'low_jab', anim: 'punch', timeScale: TIMING_TABLE.punch.speed, hits: TIMING_TABLE.punch.hits,
          lungeMax: 0, dmg: 26, range: 2.65, knockbackDist: 0.6,
          heavy: false, hitY: HIT_Y.chest, hitReact: 'punch_hit', tilt: 0.25
        };
      } else {
        const stepIdx = this._step % 3;
        this._step = (this._step + 1) % 3;
        this._resetTimer = COMBAT_BALANCE.COMBO_TIMING.COMBO_RESET_TIME;
        if (stepIdx === 0) {
          move = {
            id: 'punch1', anim: 'punch', timeScale: TIMING_TABLE.punch.speed, hits: TIMING_TABLE.punch.hits,
            lungeMax: 0, dmg: 26, range: 2.65, knockbackDist: 0.6,
            heavy: false, hitY: HIT_Y.head, hitReact: 'punch_hit', tilt: 0.35
          };
        } else if (stepIdx === 1) {
          move = {
            id: 'punch2', anim: 'punch_cross', timeScale: TIMING_TABLE.punch_cross.speed, hits: TIMING_TABLE.punch_cross.hits,
            lungeMax: 0, dmg: 32, range: 2.70, knockbackDist: 0.8,
            heavy: false, hitY: HIT_Y.chest, hitReact: 'punch_hit', tilt: -0.45
          };
        } else {
          move = {
            id: 'slash_finisher', anim: 'slash', timeScale: TIMING_TABLE.slash.speed, hits: TIMING_TABLE.slash.hits,
            lungeMax: 0, dmg: 46, range: 2.85, knockbackDist: 1.65,
            isFinisher: true, isKnockdown: true, heavy: true, hitY: HIT_Y.chest, hitReact: 'hit_heavy', tilt: -0.32
          };
        }
      }
    } else {
      if (airborne || sector === 'up' || sector === 'up_forward' || sector === 'up_back') {
        move = {
          id: 'flying_kick', anim: 'flying_kick', timeScale: TIMING_TABLE.flying_kick.speed, hits: TIMING_TABLE.flying_kick.hits,
          lungeMax: 1.45, dmg: 44, range: 2.95, knockbackDist: 1.8,
          isKnockdown: true, isHeavyKick: true, heavy: true, hitY: HIT_Y.head, hitReact: 'kick_hit', tilt: -0.35
        };
      } else if (sector === 'back' || sector === 'down_back') {
        player.velocity.x = 0;
        move = {
          id: 'back_high_kick', anim: 'kick_high', timeScale: TIMING_TABLE.kick_high.speed, hits: TIMING_TABLE.kick_high.hits,
          lungeMax: 0, dmg: 42, range: 2.90, knockbackDist: 1.7,
          isHeavyKick: true, guardBreak: true, heavy: true, hitY: HIT_Y.head, hitReact: 'kick_hit', tilt: -0.55
        };
      } else if (sector === 'down' || sector === 'down_forward') {
        move = {
          id: 'low_sweep', anim: 'kick_low', timeScale: TIMING_TABLE.kick_low.speed, hits: TIMING_TABLE.kick_low.hits,
          lungeMax: 0, dmg: 32, range: 2.80, knockbackDist: 0.8,
          isKnockdown: true, isHeavyKick: true, heavy: true, hitY: HIT_Y.ankle, hitReact: 'kick_hit', tilt: 0.08
        };
      } else if (sector === 'forward') {
        move = {
          id: 'high_face_kick', anim: 'kick_high', timeScale: TIMING_TABLE.kick_high.speed, hits: TIMING_TABLE.kick_high.hits,
          lungeMax: 1.35, dmg: 40, range: 2.90, knockbackDist: 1.7,
          isHeavyKick: true, guardBreak: true, heavy: true, hitY: HIT_Y.head, hitReact: 'kick_hit', tilt: -0.22
        };
      } else {
        const kickIdx = this._kickStep % 3;
        this._kickStep = (this._kickStep + 1) % 3;
        this._kickResetTimer = COMBAT_BALANCE.COMBO_TIMING.COMBO_RESET_TIME + 0.15;
        if (kickIdx === 0) {
          move = {
            id: 'kick_1', anim: 'kick_high', timeScale: TIMING_TABLE.kick_high.speed, hits: TIMING_TABLE.kick_high.hits,
            lungeMax: 0, dmg: 32, range: 2.85, knockbackDist: 0.7,
            isHeavyKick: false, heavy: false, hitY: HIT_Y.chest, hitReact: 'kick_hit', tilt: -0.18
          };
        } else if (kickIdx === 1) {
          move = {
            id: 'kick_2', anim: 'kick_low', timeScale: TIMING_TABLE.kick_low.speed, hits: TIMING_TABLE.kick_low.hits,
            lungeMax: 0, dmg: 34, range: 2.80, knockbackDist: 0.75,
            isHeavyKick: false, heavy: false, hitY: HIT_Y.ankle, hitReact: 'kick_hit', tilt: 0.18
          };
        } else {
          move = {
            id: 'kick_3_finisher', anim: 'kick_high', timeScale: TIMING_TABLE.kick_high.speed, hits: TIMING_TABLE.kick_high.hits,
            lungeMax: 0, dmg: 44, range: 2.90, knockbackDist: 1.75,
            isFinisher: true, isKnockdown: true, isHeavyKick: true, guardBreak: true, heavy: true,
            hitY: HIT_Y.head, hitReact: 'kick_hit', tilt: -0.45
          };
        }
      }
    }

    this.cancelPending();

    const nowSim = this._simTime;
    this._lastPlayerAtkTime = nowSim;

    if (target && target.alive !== false && !target.knockedDown) {
      const dist = Math.hypot(target.position.x - player.position.x, (target.position.z || 0) - player.position.z);
      const enemySwinging = (nowSim - this._lastEnemyAtkTime <= 0.12) || target.aiState === 'attack';
      if (dist <= 2.7 && enemySwinging && Math.abs(nowSim - this._lastEnemyAtkTime) <= 0.12) {
        const clashPos = player.position.clone().lerp(target.position, 0.5).setY(HIT_Y.chest);
        this._combatFX?.impact(clashPos, 0.78, 1.35);
        bus.emit('particle:burst', { position: clashPos, color: 0xffd166, count: 24, speed: 6.5 });
        bus.emit('sfx:play', { id: 'parry' });
        bus.emit('camera:shake_request', { amount: 0.45, dirX: facing });
        bus.emit('banner:show', { title: 'WEAPON CLASH!', sub: 'STEEL PARRY SPARKS', ms: 650 });

        const boundX = (CONST.ARENA?.BOUNDARY_X ?? 9.0) - 0.6;
        player.position.x = THREE.MathUtils.clamp(player.position.x - facing * 1.0, -boundX, boundX);
        target.applyKnockback?.({ x: facing * 1.0, z: 0 });
        return;
      }
    }

    const finalScale = move.timeScale * (weapon.speedBonus || 1.0);

    const c = player.rig?.fbxClips?.[move.anim];
    const lastHitAt = move.hits[move.hits.length - 1];
    const clipDur = c?.duration ? (c.duration / finalScale) : (lastHitAt / finalScale + 0.14);
    player.anim?.play(move.anim, { force: true, lock: true, timeScale: finalScale, duration: clipDur, fade: 0.08 });
    player.attackLock = Math.max(player.attackLock, clipDur * 0.85);

    const lungeDelta = this._computeLungeDelta(player, target, facing, move.lungeMax || 0, 1.15);
    if (lungeDelta !== 0) {
      const lungeDuration = Math.max(0.06, (move.hits[0] / finalScale) - 0.01);
      this._lunge = {
        player,
        remaining: lungeDuration,
        speed: lungeDelta / lungeDuration
      };
    } else {
      this._lunge = null;
    }

    const elId = ctx.getActiveElement?.() || 'tejas';
    const elDef = CONST.ELEMENTS[elId.toUpperCase()] || CONST.ELEMENTS.TEJAS;

    this._activeAttack = {
      ctx,
      player,
      target,
      facing,
      move,
      weapon,
      elId,
      elDef,
      speedScale: finalScale,
      clipTime: 0,
      firedMask: 0,
      hits: move.hits
    };
  },

  _registerRapidComboHit(target) {
    if (!target) return;
    let entry = this._comboHitsByTarget.get(target);
    if (!entry) {
      entry = { count: 0, timer: 0, times: [] };
      this._comboHitsByTarget.set(target, entry);
    }
    entry.times.push(this._simTime);
    while (entry.times.length && this._simTime - entry.times[0] > 0.85) {
      entry.times.shift();
    }
    entry.count = Math.max(entry.count + 1, entry.times.length);
    entry.timer = 0.52;
  },

  _executeImpact(atk, hitIndex = 0) {
    const { ctx, player, target, facing, move, weapon, elId, elDef, hits } = atk;
    if (!player || player.alive === false || player.state === 'ko' || player.hitStun > 0) return;

    const isFinalHitOfMove = hitIndex === hits.length - 1;
    const hitY = move.hitY ?? HIT_Y.chest;

    if (stateMachine.is(STATES.DOJO)) {
      const distBag = Math.abs(player.position.x - 2.4);
      if (distBag <= (move.range || 2.8)) {
        const dmg = move.dmg * (ctx.getFormStats?.()?.damageMul || 1);
        bus.emit('dojo:bag_hit', {
          force: move.heavy ? 5.2 : 3.2,
          direction: player.position.x <= 2.4 ? 1 : -1,
          damage: dmg,
          move: move.id
        });
      }
    }

    // Do not interrupt an already knocked-down opponent's ko_fall -> get_up sequence
    if (target?.knockedDown) return;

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
      crit: !!(move.isFinisher && isFinalHitOfMove),
      knockback: {
        x: facing * (isFinalHitOfMove ? (move.knockbackDist || 0.7) : 0.45),
        z: 0
      },
      element: elId
    });

    this._combatFX?.impact(hitPos, move.tilt || 0.35, move.heavy ? 1.25 : 0.95);

    if (target.alive !== false && target.hp > 0) {
      this._registerRapidComboHit(target);

      if ((move.isKnockdown || move.isFinisher) && isFinalHitOfMove) {
        knockdown(target, facing);
      } else if (move.isHeavyKick) {
        const react = move.hitReact || 'kick_hit';
        target.anim?.play?.(react, { force: true, lock: true, timeScale: CLIP_SPEEDS[react] || 2.0, fade: 0.05 });
        bus.emit('particle:burst', { position: target.position.clone().setY(0.1), color: 0xb8a99a, count: 14, speed: 4.5 });
      } else {
        const react = move.hitReact || 'punch_hit';
        target.anim?.play?.(react, { force: true, lock: true, timeScale: CLIP_SPEEDS[react] || 2.2, fade: 0.04 });
      }
    }

    if (move.isFinisher && isFinalHitOfMove) {
      const craterPos = target.position.clone().setY(0.02);
      bus.emit('decal:spawn', { position: craterPos, type: 'crack', radius: 1.6 });
      bus.emit('arena:crater', { position: craterPos, radius: 1.6 });
      bus.emit('fx:wind', { power: 0.4, dir: facing });
      bus.emit('combo:finisher', { type: move.id, target, damage: dmg });
    }

    if (move.guardBreak && isFinalHitOfMove) {
      bus.emit('enemy:guard_break', { enemy: target });
    }
    if (move.launch > 0 && isFinalHitOfMove && typeof target.applyLaunch === 'function') {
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
      scale: (move.isFinisher && isFinalHitOfMove) ? 1.5 : (move.heavy ? 1.25 : 0.95),
      life: 0.2,
      spin: facing * (move.heavy ? 4.8 : 3.2)
    });

    bus.emit('particle:burst', {
      position: hitPos,
      color: vfxColor,
      count: move.heavy ? 16 : 10,
      speed: move.heavy ? 5.5 : 3.8
    });

    bus.emit('camera:shake_request', {
      amount: (move.isFinisher && isFinalHitOfMove) ? 0.38 : (move.heavy ? 0.24 : 0.12),
      dirX: facing
    });
    bus.emit('hitstop:request', {
      duration: (move.isFinisher && isFinalHitOfMove) ? 0.12 : 0.07,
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
      bus.emit('camera:shake_request', { amount: 0.24 });
      return true;
    }
    return false;
  },

  update(dt) {
    const safeDt = Math.max(0, dt || 0);
    this._simTime += safeDt;

    if (this._parryWindow > 0) this._parryWindow = Math.max(0, this._parryWindow - safeDt);
    if (this._resetTimer > 0) {
      this._resetTimer -= safeDt;
      if (this._resetTimer <= 0) this._step = 0;
    }
    if (this._kickResetTimer > 0) {
      this._kickResetTimer -= safeDt;
      if (this._kickResetTimer <= 0) this._kickStep = 0;
    }

    for (const [target, entry] of this._comboHitsByTarget.entries()) {
      if (entry.timer > 0) {
        entry.timer -= safeDt;
        if (entry.timer <= 0) {
          if (
            entry.count >= 4 &&
            target &&
            target.alive !== false &&
            target.hp > 0 &&
            !target.knockedDown &&
            !target.rig?._cinematicLock
          ) {
            target.hitStun = Math.max(target.hitStun || 0, 0.85);
            target.aiState = 'recover';
            target.aiTimer = Math.max(target.aiTimer || 0, 0.65);
            target.anim?.play?.('hit_combo', { force: true, lock: true, timeScale: CLIP_SPEEDS.hit_combo || 2.0 });
            bus.emit('banner:show', { title: `${entry.count} HIT DIZZY!`, sub: 'GUARD SHATTERED', ms: 700 });
          }
          this._comboHitsByTarget.delete(target);
        }
      }
    }

    if (this._lunge) {
      const L = this._lunge;
      const stepDt = Math.min(safeDt, L.remaining);
      const boundX = CONST.ARENA?.BOUNDARY_X ?? 9.0;
      L.player.position.x = THREE.MathUtils.clamp(L.player.position.x + L.speed * stepDt, -boundX, boundX);
      L.remaining -= safeDt;
      if (L.remaining <= 0) this._lunge = null;
    }

    if (this._activeAttack) {
      const atk = this._activeAttack;
      const prev = atk.clipTime;
      atk.clipTime += safeDt * atk.speedScale;

      for (let i = 0; i < atk.hits.length; i++) {
        const hitAt = atk.hits[i];
        if (prev <= hitAt && atk.clipTime >= hitAt && !(atk.firedMask & (1 << i))) {
          atk.firedMask |= (1 << i);
          this._executeImpact(atk, i);
        }
      }

      const lastAt = atk.hits[atk.hits.length - 1];
      if (atk.clipTime >= lastAt + 0.04 && atk.firedMask === (1 << atk.hits.length) - 1) {
        this._activeAttack = null;
      }
    }
  },

  dispose() {
    this.cancelPending();
    this._comboHitsByTarget.clear();
  }
};
