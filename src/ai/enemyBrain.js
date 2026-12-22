// KAGE FLASH — "No Mercy" Adaptive AI + 2400/3600 HP + Infinite Survival Waves & Wave 3+ Dark-Crimson Clones
// Supports escalating Infinite Survival waves (+15% HP/dmg per wave, faster AI, Element casts,
// Dark Great Rasgan, and up to 3 permanent Dark-Crimson Shadow Clones from Wave 3+).

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { registry } from '../core/registry.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { FighterRig } from '../characters/fighterRig.js';
import { AnimationMixer } from '../characters/animationMixer.js';
import { copyNinjaMemory } from './copyNinjaMemory.js';
import { healthSystem } from '../stats/healthSystem.js';
import greatRasgan from '../specialMoves/greatRasgan.js';

let _enemyUid = 1;
const AI_ELEMENTS = [
  { id: 'agni',    color: 0xff5a1f, anim: 'magic_agni' },
  { id: 'jal',     color: 0x00b4d8, anim: 'magic_beam' },
  { id: 'vayu',    color: 0x38f2b8, anim: 'magic_area' },
  { id: 'prithvi', color: 0xd4a373, anim: 'magic_area' },
  { id: 'tejas',   color: 0xffd166, anim: 'magic_area' }
];
const ALL_ANIMALS = ['naag', 'simha', 'garuda', 'vyaghra'];

class EnemyCrimsonClone {
  constructor(scene, position, target, opts = {}) {
    this.scene = scene;
    this.id = `enemy_clone_${_enemyUid++}`;
    this.isEnemy = true;
    this.isPlayer = false;
    this.isClone = true;
    this.alive = true;
    this.permanent = !!opts.permanent;
    this.life = this.permanent ? 9999 : 6.0;
    this.maxHp = opts.maxHp || 360;
    this.hp = this.maxHp;
    this.ghostHp = this.maxHp;
    this.iFrames = 0;
    this.hitStun = 0;
    this.target = target;
    this.damage = opts.damage || 18;
    this.attackCd = 0.75;
    this._time = 0;

    this.rig = new FighterRig({
      isPlayer: false,
      archetype: 'assassin',
      elementColor: 0x8b1028
    });
    this.rig.setElementColor(0x8b1028);
    this.root = this.rig.root;
    this.root.position.copy(position);
    this.root.position.y = 0;

    this.anim = new AnimationMixer(this.rig);
    this.anim.play('run', { force: true });
    scene.add(this.root);
  }

  get position() {
    return this.root.position;
  }

  applyKnockback(vec) {
    if (!vec) return;
    const boundX = (CONST.ARENA?.BOUNDARY_X ?? 9.0) - 0.8;
    this.position.x = THREE.MathUtils.clamp(this.position.x + (vec.x || 0) * 0.45, -boundX, boundX);
  }

  update(dt, playerRef) {
    if (!this.alive) return;
    this._time += dt;
    if (!this.permanent) this.life -= dt;
    this.attackCd = Math.max(0, this.attackCd - dt);
    this.iFrames = Math.max(0, this.iFrames - dt);
    this.hitStun = Math.max(0, this.hitStun - dt);

    if (this.life <= 0 || this.hp <= 0 || !playerRef || playerRef.alive === false) {
      this.alive = false;
      this.dispose();
      return;
    }

    if (this.hitStun > 0) {
      this.anim.update(dt);
      this.rig.updateVisuals(dt, this._time, 0.2);
      return;
    }

    const dx = playerRef.position.x - this.position.x;
    const dist = Math.abs(dx);
    const dirX = dx >= 0 ? 1 : -1;
    this.root.rotation.y = dirX >= 0 ? -Math.PI * 0.5 : Math.PI * 0.5;

    if (dist > 2.45) {
      this.position.x += dirX * 5.0 * dt;
      if (!this.anim.locked) this.anim.play('run');
    } else if (this.attackCd <= 0) {
      this.attackCd = 1.35;
      const atk = Math.random() < 0.5 ? 'sword_combo' : 'kick_high';
      this.rig.playFBXClip?.(atk, { timeScale: 1.25, fade: 0.06, lock: true });
      this.anim.play(atk, { force: true, lock: true, timeScale: 1.25 });

      if (playerRef.isEnemy !== this.isEnemy && playerRef.id !== this.id) {
        healthSystem.takeDamage(playerRef, {
          attacker: this,
          amount: this.damage,
          source: 'enemy_clone',
          heavy: false
        });
        bus.emit('slash:spawn', {
          position: playerRef.position.clone().setY(1.3),
          facing: dirX,
          color: 0xd90429,
          scale: 0.95,
          life: 0.2
        });
      }
    } else if (!this.anim.locked) {
      this.anim.play('idle');
    }

    this.position.x = THREE.MathUtils.clamp(this.position.x, -CONST.ARENA.BOUNDARY_X + 0.8, CONST.ARENA.BOUNDARY_X - 0.8);
    this.anim.update(dt);
    this.rig.updateVisuals(dt, this._time, 0.5);
  }

  dispose() {
    this.scene.remove(this.root);
    this.rig.dispose();
  }
}

class EnemyEntity {
  constructor(scene, def, startX, opts = {}) {
    this.scene = scene;
    this.def = def;
    this.defId = def.id;
    this.id = `${def.id}_${_enemyUid++}`;
    this.name = def.name || def.id;
    this.isBoss = !!def.isBoss || !!opts.isBoss;
    this.isEnemy = true;
    this.isPlayer = false;
    this.stage = def.stage || 1;
    this.spawnX = startX;
    this.spawnZ = opts.z || 0;

    this.rig = new FighterRig({
      isPlayer: false,
      archetype: this.isBoss ? 'boss' : 'ronin',
      elementColor: def.color || 0xff3b5c
    });
    if (def.color) this.rig.setElementColor?.(def.color);
    this.anim = new AnimationMixer(this.rig);
    this.root = this.rig.root;
    this.root.position.set(startX, 0, this.spawnZ);
    this.root.rotation.y = startX > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
    scene.add(this.root);

    this.position = this.root.position;
    this.maxHp = opts.maxHp || (this.isBoss ? 3600 : 2400);
    this.hp = this.maxHp;
    this.ghostHp = this.hp;
    this.alive = true;
    this.iFrames = 0;
    this.hitStun = 0;
    this.knockedDown = false;
    this._time = 0;

    this.knockbackVelX = 0;
    this.knockbackVelZ = 0;
    this.stumbleKneel = false;

    this.aiState = 'approach';
    this.aiTimer = 0.18;
    this.aiCooldown = 0;
    this.attackCd = Math.min(def.attackCooldown || 1.05, 1.15);
    this.attackRange = 2.7;
    this.damage = (this.isBoss ? 34 : (def.attackDamage || 28)) * (opts.damageMul || 1.0);
    this.moveSpeed = (this.isBoss ? 5.1 : Math.max(def.moveSpeed || 4.5, 4.4)) * (opts.speedMul || 1.0);
    this.role = opts.role || 'attacker';
    this.wave = opts.wave || 0;

    this.copiedDeck = (this.isBoss || this.wave >= 2)
      ? ['teleport', 'naag', 'simha', 'garuda', 'vyaghra', 'great_rasgan', ...copyNinjaMemory.getDeck()]
      : copyNinjaMemory.getDeck();
    this.specialCd = 3.0;
    this.teleportCd = 4.0;
    this.elementSwitchCd = 12.0;
    this.elemIndex = 0;
    this.formStage = (this.isBoss || this.wave >= 4) ? 3 : (this.wave >= 2 ? 2 : 1);
    this.clonesSpawned = false;
    this.energy = this.isBoss ? 75 : 45;
    this.energyMax = 100;

    this.blocking = false;
    this.guardBroken = false;
    this._freezeTimer = 0;
    this._slowTimer = 0;
    this._slowMul = 1;
    this._burnTimer = 0;

    if (this.formStage >= 3) {
      this.rig.setFormVisual('ultimate', 0xff3b5c);
    } else if (this.formStage === 2) {
      this.rig.setFormVisual('advanced', AI_ELEMENTS[0].color);
    }
    this._setAnim('idle');
  }

  _setAnim(name, opts = {}) {
    if (this.anim) {
      this.anim.play(name, {
        force: !!opts.force,
        lock: opts.lock,
        fade: opts.fade,
        timeScale: opts.timeScale
      });
    }
  }

  evolveToStage(stage) {
    if (stage <= this.formStage) return;
    this.formStage = stage;
    const formId = stage >= 3 ? 'ultimate' : 'advanced';
    this.rig.setFormVisual(formId, this.isBoss ? 0xff3b5c : AI_ELEMENTS[this.elemIndex].color);
    this.moveSpeed *= 1.12;
    this.damage *= 1.1;
    bus.emit('particle:burst', { position: this.position.clone().setY(1.2), color: 0xff3b5c, count: 24, speed: 5.5 });
  }

  flashHit() {
    this.energy = Math.min(this.energyMax, this.energy + 6);
    if (this.alive && !this.blocking) {
      this.rig.playFBXClip?.('hit', { timeScale: 1.35, fade: 0.05, lock: true });
      this._setAnim('hit', { force: true, lock: true, fade: 0.05, timeScale: 1.35 });
    }
  }

  takeDamage(amount, attacker = null) {
    if (!this.alive) return;
    if (attacker && (attacker.id === this.id || attacker.isEnemy === this.isEnemy)) return;
    bus.emit('enemy:damage', { enemy: this, attacker, amount, element: null });
  }

  applyKnockback(vec) {
    if (!vec) return;
    const bossResist = this.isBoss ? 0.55 : 1.0;
    this.knockbackVelX = (vec.x || 0) * 9.5 * bossResist;
    this.knockbackVelZ = (vec.z || 0) * 7.0 * bossResist;
    if (vec.stumbleKneel) {
      this.stumbleKneel = true;
      this.hitStun = Math.max(this.hitStun, 0.65);
    }
  }

  reset(startX = this.spawnX) {
    this.position.set(startX, 0, this.spawnZ);
    if (this.rig?.modelGroup) this.rig.modelGroup.rotation.x = 0;
    this.root.rotation.z = 0;
    this.alive = true;
    this.hp = this.maxHp;
    this.ghostHp = this.hp;
    this.iFrames = 0;
    this.hitStun = 0;
    this.knockedDown = false;
    this.knockbackVelX = 0;
    this.knockbackVelZ = 0;
    this.stumbleKneel = false;
    this.blocking = false;
    this.guardBroken = false;
    this._freezeTimer = 0;
    this._slowTimer = 0;
    this._slowMul = 1;
    this._burnTimer = 0;
    this.clonesSpawned = false;
    this.energy = this.isBoss ? 75 : 45;
    this.root.visible = true;
    this.aiState = 'approach';
    this.aiTimer = 0.2;
    this.specialCd = 2.8;
    this.teleportCd = 4.0;
    this.elementSwitchCd = 12.0;
    if (this.anim) this.anim.locked = false;
    this._setAnim('idle', { force: true });
  }

  updateBaseTimers(dt) {
    this._time += dt;
    this.iFrames = Math.max(0, this.iFrames - dt);
    this.specialCd = Math.max(0, this.specialCd - dt);
    this.teleportCd = Math.max(0, this.teleportCd - dt);
    this.elementSwitchCd = Math.max(0, this.elementSwitchCd - dt);
    this.energy = Math.min(this.energyMax, this.energy + dt * (this.isBoss ? 6.5 : 4.8));

    if (this.elementSwitchCd <= 0) {
      this.elementSwitchCd = 12.0;
      this.elemIndex = (this.elemIndex + 1) % AI_ELEMENTS.length;
      const el = AI_ELEMENTS[this.elemIndex];
      this.rig.setElementColor(el.color);
      bus.emit('particle:burst', { position: this.position.clone().setY(1.1), color: el.color, count: 16, speed: 4.5 });
    }

    if (this._freezeTimer > 0) this._freezeTimer = Math.max(0, this._freezeTimer - dt);
    if (this._slowTimer > 0) {
      this._slowTimer = Math.max(0, this._slowTimer - dt);
      if (this._slowTimer <= 0) this._slowMul = 1;
    }
    if (this._burnTimer > 0) {
      this._burnTimer -= dt;
      if (Math.random() < dt * 2) {
        bus.emit('enemy:damage', { enemy: this, amount: 5, isChip: true, element: 'agni' });
      }
    }
    if (this.hitStun > 0) {
      this.hitStun = Math.max(0, this.hitStun - dt);
      if (this.hitStun <= 0) this.stumbleKneel = false;
    }

    if (Math.abs(this.knockbackVelX) > 0.02 || Math.abs(this.knockbackVelZ) > 0.02) {
      this.position.x = THREE.MathUtils.clamp(
        this.position.x + this.knockbackVelX * dt,
        -CONST.ARENA.BOUNDARY_X + 0.6,
        CONST.ARENA.BOUNDARY_X - 0.6
      );
      this.position.z = THREE.MathUtils.clamp(
        (this.position.z || 0) + this.knockbackVelZ * dt,
        -CONST.ARENA.BOUNDARY_Z + 0.5,
        CONST.ARENA.BOUNDARY_Z - 0.5
      );
      const decay = Math.exp(-9.5 * dt);
      this.knockbackVelX *= decay;
      this.knockbackVelZ *= decay;
    }
  }

  update(dt, playerPos, brain) {
    this.updateBaseTimers(dt);
    if (!this.alive) {
      this.anim?.update(dt);
      return;
    }

    if (greatRasgan.isRunning(this)) {
      this.anim?.update(dt);
      this.rig.updateVisuals?.(dt, this._time, 0.9);
      return;
    }

    const frozen = this._freezeTimer > 0;
    if (frozen || this.hitStun > 0 || this.knockedDown) {
      this.anim?.update(dt);
      this.rig.updateVisuals?.(dt, this._time, Math.min(1.2, Math.abs(this.knockbackVelX) / 6));
      return;
    }

    if (brain) brain.tickEnemy(this, dt, playerPos);

    this.anim?.update(dt);
    this.rig.updateVisuals?.(dt, this._time, this.aiState === 'approach' ? 0.6 : 0.1);
  }

  dispose() {
    this.scene.remove(this.root);
    this.rig.dispose?.();
  }
}

class EnemyBrain {
  constructor() {
    this.scene = null;
    this.entities = [];
    this.enemyClones = [];
    this.playerRef = null;
    this._bound = false;
    this._roundActive = false;
    this._currentRound = 1;
    this._attackerIndex = 0;
    this._switchTimer = 0;
    this._initialized = false;
    this._bossPhase = 1;
    this._trainInDojo = false;

    // Infinite Survival State
    this.survivalMode = false;
    this.survivalWave = 1;
    this.survivalKills = 0;
    this._cloneRespawnTimer = 0;
  }

  init(ctx) {
    if (this._initialized) return;
    this._initialized = true;
    this.scene = ctx?.scene || null;

    if (!this._bound) {
      this._bound = true;
      bus.on(CONST.EVENTS.ROUND_START, ({ round } = {}) => {
        this.survivalMode = false;
        this._roundActive = true;
        this._currentRound = round || 1;
        this._attackerIndex = 0;
        this._switchTimer = 0;
        this.clearClones();
        for (const e of this.entities) {
          e.reset();
          if (this._currentRound >= 3 && e.formStage < 3) e.evolveToStage(3);
          else if (this._currentRound === 2 && e.formStage < 2) e.evolveToStage(2);
        }
      });
      bus.on('round:reset', () => {
        this._roundActive = false;
        this.clearClones();
        for (const e of this.entities) e.reset();
      });
      bus.on('survival:wave_start', ({ wave = 1, kills = 0 } = {}) => {
        this.survivalMode = true;
        this.survivalWave = wave;
        this.survivalKills = kills;
        this._roundActive = true;
        this._currentRound = wave >= 3 ? 3 : (wave === 2 ? 2 : 1);
        this._cloneRespawnTimer = 0;
        this.syncSurvivalClones();
      });
      bus.on('game:to_menu', () => {
        this.survivalMode = false;
        this._roundActive = false;
      });
      bus.on('dojo:train_ai_toggle', ({ enabled }) => {
        this._trainInDojo = !!enabled;
      });
      bus.on('player:melee_hit', (d) => {
        if (d?.type) this._recordPlayerMove(d.type);
      });
      bus.on('player:teleport_request', () => {
        this._recordPlayerMove('teleport');
      });
      bus.on('special:rasgan_cast', (d) => {
        if (d?.isDark || d?.attacker?.isEnemy) return;
        const attacker = this.getAlive()[0];
        if (!attacker || !this.playerRef) return;
        if ((attacker.isBoss || this._currentRound >= 2 || this.survivalWave >= 2) && attacker.energy >= 70 && Math.random() < 0.4) {
          attacker.energy = Math.max(0, attacker.energy - 70);
          greatRasgan.execute({
            scene: this.scene,
            attacker,
            target: this.playerRef,
            isDark: true,
            free: true
          });
        } else if (attacker.teleportCd <= 0) {
          this._castYellowFlashTeleport(attacker, this.playerRef.position);
        }
      });
      bus.on('enemy:learn_move', ({ moveId }) => this._recordPlayerMove(moveId));
      bus.on('enemy:guard_break', ({ enemy }) => {
        if (enemy) {
          enemy.blocking = false;
          enemy.guardBroken = true;
          enemy.hitStun = Math.max(enemy.hitStun || 0, 0.9);
          enemy.rig?.playFBXClip?.('hit_heavy', { timeScale: 1.15, fade: 0.05, lock: true });
          enemy._setAnim('hit', { force: true, lock: true, fade: 0.06, timeScale: 1.15 });
        }
      });
      bus.on('enemy:energy_drain', ({ enemy, pct }) => {
        if (enemy) enemy.energy = Math.max(0, (enemy.energy || 0) - (enemy.energyMax || 100) * (pct || 0.35));
      });
      bus.on('enemy:awaken_drain', ({ enemy, amount }) => {
        if (enemy) enemy.awakening = Math.max(0, (enemy.awakening || 0) - (amount || 25));
      });
    }
  }

  _recordPlayerMove(moveId) {
    if (stateMachine.is(STATES.DOJO) && !this._trainInDojo) return;
    const { learnedNew } = copyNinjaMemory.learnMove(moveId);
    this._refreshBossDeck();
    if (learnedNew && stateMachine.is(STATES.PLAYING, STATES.DOJO)) {
      bus.emit('banner:show', {
        title: 'SHARINGAN SYNC: COPIED!',
        sub: `${String(moveId).toUpperCase()} SAVED`,
        ms: 1050
      });
      bus.emit('ai:copied', { moveId });
    }
  }

  attachPlayer(player) {
    this.playerRef = player;
    if (this.playerRef) {
      this.playerRef.id = this.playerRef.id || 'player_1';
      this.playerRef.isEnemy = false;
      this.playerRef.isPlayer = true;
    }
  }

  _refreshBossDeck() {
    const deck = copyNinjaMemory.getDeck();
    for (const e of this.entities) {
      e.copiedDeck = (e.isBoss || e.wave >= 2)
        ? [...new Set(['teleport', 'naag', 'simha', 'garuda', 'vyaghra', 'great_rasgan', ...deck])]
        : deck.slice();
    }
  }

  spawn(defId, startX = CONST.ARENA.ENEMY_START_X, opts = {}) {
    const def = registry.get('enemies', defId) || {
      id: defId,
      name: opts.name || (opts.isBoss ? 'SOVEREIGN BOSS' : 'SHADOW WARRIOR'),
      isBoss: !!opts.isBoss,
      maxHp: opts.maxHp || (opts.isBoss ? 3600 : 2400),
      color: opts.color || 0xff3b5c
    };
    if (!this.scene) return null;
    const e = new EnemyEntity(this.scene, def, startX, opts);
    this.entities.push(e);
    return e;
  }

  spawnSurvivalWave(wave = 1) {
    this.clearAll();
    this.survivalMode = true;
    this.survivalWave = wave;
    this._roundActive = true;
    this._currentRound = wave >= 3 ? 3 : (wave === 2 ? 2 : 1);

    const isBossWave = wave % 5 === 0;
    const hpMul = 1 + (wave - 1) * 0.15;
    const dmgMul = 1 + (wave - 1) * 0.15;
    const spdMul = Math.min(1.6, 1 + (wave - 1) * 0.08);
    const maxHp = Math.round((isBossWave ? 3600 : 2400) * hpMul);

    const pool = ['dojo_disciple', 'mist_assassin', 'blaze_berserker'];
    const defId = isBossWave ? 'boss_sovereign' : pool[(wave - 1) % pool.length];

    const enemy = this.spawn(defId, CONST.ARENA.ENEMY_START_X, {
      maxHp,
      damageMul: dmgMul,
      speedMul: spdMul,
      isBoss: isBossWave,
      wave,
      name: isBossWave ? `WAVE ${wave} SOVEREIGN` : `WAVE ${wave} CHALLENGER`
    });

    this.syncSurvivalClones();
    return enemy;
  }

  // Wave 3+: permanently maintains up to 3 Dark-Crimson Shadow Clones alongside the enemy
  syncSurvivalClones() {
    if (!this.survivalMode || !this.scene || this.survivalWave < 3) return;
    const aliveMain = this.getAlive();
    if (!aliveMain.length) return;

    const desired = Math.min(this.survivalWave - 2, 3);
    const activeClones = this.enemyClones.filter((c) => c.alive);
    if (activeClones.length >= desired) return;

    const offsets = [-2.2, 2.2, 0.0];
    const zOffsets = [1.1, -1.1, 1.8];
    for (let i = activeClones.length; i < desired; i++) {
      const anchorX = aliveMain[0].position.x;
      const pos = new THREE.Vector3(
        THREE.MathUtils.clamp(anchorX + offsets[i % 3], -CONST.ARENA.BOUNDARY_X + 0.9, CONST.ARENA.BOUNDARY_X - 0.9),
        0,
        zOffsets[i % 3]
      );
      bus.emit('particle:burst', { position: pos.clone().setY(1.1), color: 0x8b1028, count: 16, speed: 5.0 });
      const clone = new EnemyCrimsonClone(this.scene, pos, this.playerRef, {
        permanent: true,
        maxHp: 320 + this.survivalWave * 40,
        damage: 14 + this.survivalWave * 2
      });
      this.enemyClones.push(clone);
      if (!healthSystem.enemies.includes(clone)) {
        healthSystem.enemies.push(clone);
      }
    }
  }

  clearClones() {
    for (const c of this.enemyClones) c.dispose();
    this.enemyClones.length = 0;
  }

  clearAll() {
    this.clearClones();
    for (const e of this.entities) e.dispose();
    this.entities.length = 0;
    this._bossPhase = 1;
  }

  getAlive() {
    return this.entities.filter((e) => e.alive);
  }

  _spawnEnemyClones(e) {
    if (!this.scene || e.clonesSpawned) return;
    e.clonesSpawned = true;
    for (let i = 0; i < 2; i++) {
      const pos = new THREE.Vector3(
        THREE.MathUtils.clamp(e.position.x + (i === 0 ? -1.8 : 1.8), -CONST.ARENA.BOUNDARY_X + 0.8, CONST.ARENA.BOUNDARY_X - 0.8),
        0,
        i === 0 ? 0.9 : -0.9
      );
      bus.emit('particle:burst', { position: pos.clone().setY(1.1), color: 0xd90429, count: 16, speed: 5.0 });
      this.enemyClones.push(new EnemyCrimsonClone(this.scene, pos, this.playerRef));
    }
    bus.emit('banner:show', { title: 'SHADOW CLONE JUTSU!', sub: 'ENEMY SUMMONED 2 CLONES', ms: 1000 });
  }

  _castYellowFlashTeleport(e, playerPos) {
    if (!this.playerRef || this.playerRef.isEnemy === e.isEnemy || this.playerRef.id === e.id) return;
    e.teleportCd = this.survivalMode ? Math.max(3.2, 5.5 - this.survivalWave * 0.25) : 5.5;
    bus.emit('teleport:flash_request', { attacker: e, target: this.playerRef, color: 0xff3b5c });
    e.rig.playFBXClip?.('sword_combo', { timeScale: 1.20, fade: 0.06, lock: true });
    healthSystem.takeDamage(this.playerRef, {
      attacker: e,
      amount: e.damage * 0.9,
      source: 'enemy_teleport',
      heavy: true
    });
  }

  _castElementStrike(e, playerPos) {
    if (!this.playerRef || this.playerRef.isEnemy === e.isEnemy || this.playerRef.id === e.id) return;
    const el = AI_ELEMENTS[e.elemIndex % AI_ELEMENTS.length];
    e.specialCd = 4.2;
    e.rig.playFBXClip?.(el.anim, { timeScale: 1.25, fade: 0.08, lock: true });
    bus.emit('banner:show', {
      title: `${el.id.toUpperCase()} JUTSU!`,
      sub: 'ELEMENTAL COUNTERBLAST',
      ms: 850
    });
    bus.emit('particle:burst', { position: playerPos.clone().setY(1.0), color: el.color, count: 24, speed: 5.5 });
    bus.emit('slash:spawn', {
      position: playerPos.clone().setY(1.15),
      facing: e.position.x <= playerPos.x ? 1 : -1,
      color: el.color,
      scale: 1.35,
      life: 0.25
    });
    healthSystem.takeDamage(this.playerRef, {
      attacker: e,
      amount: e.damage * 1.15,
      source: `enemy_${el.id}`,
      heavy: true,
      element: el.id
    });
  }

  _castAnimalOrNaag(e, playerPos) {
    if (!this.playerRef || this.playerRef.isEnemy === e.isEnemy || this.playerRef.id === e.id) return;
    e.specialCd = (e.isBoss || this.survivalWave >= 3) ? 3.8 : 5.2;
    const animal = (e.isBoss || this.survivalWave >= 2)
      ? ALL_ANIMALS[Math.floor(Math.random() * ALL_ANIMALS.length)]
      : 'naag';
    e.rig.playFBXClip?.('magic_summon', { timeScale: 1.30, fade: 0.08, lock: true });
    bus.emit('banner:show', {
      title: `${animal.toUpperCase()} SUMMON!`,
      sub: e.isBoss ? 'SOVEREIGN SPIRIT ATTACK' : 'SERPENT COIL & BIND',
      ms: 950
    });
    bus.emit('particle:burst', { position: playerPos.clone().setY(0.9), color: animal === 'naag' ? 0x38b000 : 0xff9e00, count: 22, speed: 5.0 });
    this.playerRef.attackLock = Math.max(this.playerRef.attackLock, 0.5);
    healthSystem.takeDamage(this.playerRef, {
      attacker: e,
      amount: e.isBoss ? 34 : (26 * (1 + Math.max(0, this.survivalWave - 1) * 0.12)),
      source: `enemy_${animal}`,
      heavy: true,
      element: animal
    });
  }

  _castDarkGreatRasgan(e) {
    if (!this.playerRef || greatRasgan.isActive()) return;
    e.energy = Math.max(0, e.energy - 70);
    e.specialCd = 7.0;
    greatRasgan.execute({
      scene: this.scene,
      attacker: e,
      target: this.playerRef,
      enemies: [this.playerRef],
      isDark: true,
      free: true
    });
  }

  update(dt, playerPos) {
    if (!this._roundActive && !stateMachine.is(STATES.DOJO)) return;
    if (!stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;

    for (let i = this.enemyClones.length - 1; i >= 0; i--) {
      const c = this.enemyClones[i];
      c.update(dt, this.playerRef);
      if (!c.alive) this.enemyClones.splice(i, 1);
    }

    const alive = this.getAlive();
    if (!alive.length) return;

    // Keep Wave 3+ Dark-Crimson Clones synced throughout the wave
    if (this.survivalMode && this.survivalWave >= 3) {
      const desired = Math.min(this.survivalWave - 2, 3);
      if (this.enemyClones.length < desired) {
        this._cloneRespawnTimer += dt;
        if (this._cloneRespawnTimer >= 2.4) {
          this._cloneRespawnTimer = 0;
          this.syncSurvivalClones();
        }
      }
    }

    if (alive.length === 2) {
      this._switchTimer += dt;
      if (this._switchTimer >= COMBAT_BALANCE.AI.TOKEN_1V2_SWITCH_DELAY) {
        this._switchTimer = 0;
        this._attackerIndex = (this._attackerIndex + 1) % 2;
      }
      alive.forEach((e, i) => {
        e.role = i === this._attackerIndex ? 'attacker' : 'flanker';
      });
    } else if (alive.length === 1) {
      alive[0].role = 'attacker';
    }

    for (const e of alive) {
      if (!this.survivalMode && !e.clonesSpawned && e.hp / e.maxHp <= 0.65) {
        this._spawnEnemyClones(e);
      }
      if (e.isBoss && this._bossPhase === 1 && e.hp / e.maxHp <= 0.5) {
        this._bossPhase = 2;
        bus.emit('banner:show', { title: 'BOSS UNLEASHED', sub: 'SOVEREIGN OVERDRIVE', ms: 1600 });
        bus.emit('silhouette:pulse', { seconds: 4 });
        bus.emit('camera:shake_request', { amount: 0.65 });
        e.moveSpeed *= 1.15;
        e.damage *= 1.12;
        e.attackCd = Math.max(0.6, e.attackCd * 0.85);
      }
    }
  }

  tickEnemy(e, dt, playerPos) {
    if (!playerPos || !this.playerRef || greatRasgan.isActive()) return;
    if (this.playerRef.isEnemy === e.isEnemy || this.playerRef.id === e.id) return;

    const dx = playerPos.x - e.position.x;
    const dist = Math.abs(dx);
    const dirX = dx >= 0 ? 1 : -1;

    e.root.rotation.y = dirX >= 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
    e.aiTimer -= dt;
    e.aiCooldown = Math.max(0, (e.aiCooldown || 0) - dt);

    if (e.teleportCd <= 0 && dist > 5.0 && Math.random() < dt * 2.5) {
      this._castYellowFlashTeleport(e, playerPos);
      e.aiState = 'recover';
      e.aiTimer = 0.35;
      return;
    }

    if (e.role === 'flanker' && e.aiState !== 'attack') {
      if (dist > 4.8) {
        e.position.x += dirX * e.moveSpeed * 0.65 * dt;
        e._setAnim('run');
      } else if (dist < 3.4) {
        e.position.x -= dirX * e.moveSpeed * 0.45 * dt;
        e._setAnim('run');
      } else {
        e._setAnim('idle');
        if (e.aiCooldown <= 0 && Math.random() < dt * 0.75) {
          e.aiCooldown = 2.4;
          e.rig.playFBXClip?.('slash', { timeScale: 1.25, fade: 0.08, lock: true });
          e._setAnim('slash', { force: true, lock: true, timeScale: 1.25 });
          bus.emit('enemy:ranged_attack', {
            enemy: e,
            origin: new THREE.Vector3(e.position.x, 1.3, e.position.z || 0),
            dir: new THREE.Vector3(dirX, 0, 0),
            damage: e.damage * 0.5
          });
        }
      }
      return;
    }

    const speed = e.moveSpeed * (e._slowTimer > 0 ? e._slowMul : 1);

    switch (e.aiState) {
      case 'idle':
        e._setAnim('idle');
        if (e.aiTimer <= 0) e.aiState = 'approach';
        break;

      case 'approach':
        if (dist > e.attackRange - 0.35) {
          e.position.x += dirX * speed * dt;
          e._setAnim('run');
        } else {
          e.aiState = 'decide';
          e.aiTimer = 0.05;
        }
        break;

      case 'decide':
        if (e.aiTimer > 0) break;

        if (
          e.energy >= 70 &&
          e.specialCd <= 0 &&
          (this._currentRound >= 2 || e.isBoss || this.survivalWave >= 2) &&
          dist <= 5.5 &&
          Math.random() < 0.55
        ) {
          this._castDarkGreatRasgan(e);
          e.aiState = 'recover';
          e.aiTimer = 0.8;
          break;
        }

        if (e.specialCd <= 0 && dist <= 4.2 && Math.random() < (this.survivalMode ? 0.52 : 0.38)) {
          if (e.copiedDeck.length && Math.random() < (this.survivalMode ? 0.45 : 0.40) && !e.isBoss) {
            const moveId = e.copiedDeck[Math.floor(Math.random() * e.copiedDeck.length)];
            bus.emit('banner:show', { title: 'SHARINGAN SYNC: COPIED!', sub: `EXECUTES ${moveId.toUpperCase()}`, ms: 900 });
            e.specialCd = 4.0;
            e.rig.playFBXClip?.('sword_combo', { timeScale: 1.20, fade: 0.08, lock: true });
            bus.emit('enemy:copied_attack', {
              enemy: e,
              moveId,
              target: this.playerRef,
              position: new THREE.Vector3(e.position.x, 1.3, e.position.z || 0),
              dir: new THREE.Vector3(dirX, 0, 0)
            });
          } else if (this.survivalMode && Math.random() < 0.5) {
            this._castElementStrike(e, playerPos);
          } else {
            this._castAnimalOrNaag(e, playerPos);
          }
          e.aiState = 'recover';
          e.aiTimer = 0.48;
          break;
        }

        const habits = copyNinjaMemory.recommendCounter();
        const pHint = this.playerRef?.attackLock > 0;
        if (pHint && dist < 2.8 && Math.random() < 0.28) {
          e.blocking = true;
          e._setAnim('block', { force: true });
          e.aiState = 'block';
          e.aiTimer = 0.48;
          break;
        }

        e.aiState = 'attack';
        const atkPool = habits.includes('guard_break')
          ? ['kick_high', 'kick_low', 'sword_combo']
          : ['punch', 'kick_high', 'kick_low', 'sword_combo'];
        const chosen = atkPool[Math.floor(Math.random() * atkPool.length)];
        const isKick = chosen === 'kick_high' || chosen === 'kick_low';
        e.aiTimer = isKick ? 0.24 : 0.22;
        bus.emit('enemy:attack_start', { enemy: e, move: chosen });
        e.rig.playFBXClip?.(chosen, { timeScale: isKick ? 1.25 : 1.20, fade: 0.07, lock: true });
        e._setAnim(chosen, { force: true, lock: true, timeScale: isKick ? 1.25 : 1.20, fade: 0.07 });
        break;

      case 'attack':
        if (e.aiTimer <= 0) {
          if (
            dist <= e.attackRange + 0.15 &&
            this.playerRef &&
            this.playerRef.alive !== false &&
            this.playerRef.isEnemy !== e.isEnemy &&
            this.playerRef.id !== e.id
          ) {
            e.energy = Math.min(e.energyMax, e.energy + 10);
            healthSystem.takeDamage(this.playerRef, {
              attacker: e,
              amount: e.damage,
              source: 'enemy_melee',
              heavy: Math.random() < 0.4
            });
          }
          e.aiState = 'recover';
          e.aiTimer = this.survivalMode ? Math.max(0.16, 0.26 - this.survivalWave * 0.015) : 0.26;
        }
        break;

      case 'block':
        if (e.aiTimer <= 0) {
          e.blocking = false;
          e.aiState = 'recover';
          e.aiTimer = 0.2;
        }
        break;

      case 'recover':
        if (!e.anim?.locked) e._setAnim('idle');
        if (e.aiTimer <= 0) {
          e.aiState = dist > e.attackRange ? 'approach' : (Math.random() < 0.18 ? 'retreat' : 'decide');
          e.aiTimer = 0.14;
        }
        break;

      case 'retreat':
        if (dist < 4.2) {
          e.position.x -= dirX * speed * 0.75 * dt;
          e._setAnim('run');
        }
        if (e.aiTimer <= 0 || dist >= 4.2) {
          e.aiState = 'approach';
        }
        break;
    }

    e.position.x = THREE.MathUtils.clamp(e.position.x, -CONST.ARENA.BOUNDARY_X + 0.8, CONST.ARENA.BOUNDARY_X - 0.8);
  }

  dispose() {
    this.clearAll();
  }
}

export const enemyBrain = new EnemyBrain();
