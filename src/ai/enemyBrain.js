// KAGE FLASH — Active Close-Range Copy-Ninja AI & Entity Manager
// Strike range 2.7m so enemy actively executes fast kicks, low sweeps, combos,
// Yellow-Flash Teleports, Naag Binds, Crimson Shadow Clones (<65% HP), and Dark Great Rasgan.
// Strictly enforces attacker.isEnemy !== target.isEnemy && attacker.id !== target.id (zero self-hit).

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

let _enemyUid = 1;

class EnemyCrimsonClone {
  constructor(scene, position, target) {
    this.scene = scene;
    this.id = `enemy_clone_${_enemyUid++}`;
    this.isEnemy = true;
    this.isPlayer = false;
    this.alive = true;
    this.life = 5.5;
    this.target = target;
    this.attackCd = 0.65;
    this._time = 0;

    this.rig = new FighterRig({
      isPlayer: false,
      archetype: 'assassin',
      elementColor: 0xd90429
    });
    this.rig.setElementColor(0xd90429);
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

  update(dt, playerRef) {
    if (!this.alive) return;
    this._time += dt;
    this.life -= dt;
    this.attackCd = Math.max(0, this.attackCd - dt);

    if (this.life <= 0 || !playerRef || playerRef.alive === false) {
      this.alive = false;
      this.dispose();
      return;
    }

    const dx = playerRef.position.x - this.position.x;
    const dist = Math.abs(dx);
    const dirX = dx >= 0 ? 1 : -1;
    this.root.rotation.y = dirX >= 0 ? -Math.PI * 0.5 : Math.PI * 0.5;

    if (dist > 2.45) {
      this.position.x += dirX * 5.2 * dt;
      if (!this.anim.locked) this.anim.play('run');
    } else if (this.attackCd <= 0) {
      this.attackCd = 1.3;
      const atk = Math.random() < 0.5 ? 'slash' : 'kick_high';
      this.rig.playFBXClip?.(atk, { timeScale: 1.65, fade: 0.06, lock: true });
      this.anim.play(atk, { force: true, lock: true, timeScale: 1.65 });

      if (playerRef.isEnemy !== this.isEnemy && playerRef.id !== this.id) {
        healthSystem.takeDamage(playerRef, {
          attacker: this,
          amount: 16,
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
    this.isBoss = !!def.isBoss;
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
    this.maxHp = opts.maxHp || def.maxHp || 1000;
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
    this.aiTimer = 0.2;
    this.aiCooldown = 0;
    this.attackCd = Math.min(def.attackCooldown || 1.1, 1.2);
    this.attackRange = 2.7; // Active close-combat strike range (collision ~1.8m)
    this.damage = def.attackDamage || 28;
    this.moveSpeed = Math.max(def.moveSpeed || 4.5, 4.4);
    this.role = opts.role || 'attacker';

    this.copiedDeck = copyNinjaMemory.getDeck();
    this.specialCd = 3.2;
    this.teleportCd = 4.5;
    this.clonesSpawned = false;
    this.energy = 45;
    this.energyMax = 100;

    this.blocking = false;
    this.guardBroken = false;
    this._freezeTimer = 0;
    this._slowTimer = 0;
    this._slowMul = 1;
    this._burnTimer = 0;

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

  flashHit() {
    this.energy = Math.min(this.energyMax, this.energy + 6);
    if (this.alive && !this.blocking) {
      this.rig.playFBXClip?.('hit', { timeScale: 1.5, fade: 0.05, lock: true });
      this._setAnim('hit', { force: true, lock: true, fade: 0.05, timeScale: 1.5 });
    }
  }

  takeDamage(amount, attacker = null) {
    if (!this.alive) return;
    if (attacker && (attacker.id === this.id || attacker.isEnemy === this.isEnemy)) return;
    bus.emit('enemy:damage', {
      enemy: this,
      attacker,
      amount,
      element: null
    });
  }

  applyKnockback(vec) {
    if (!vec) return;
    const bossResist = this.isBoss ? 0.55 : 1.0;
    const distX = vec.x || 0;
    const distZ = vec.z || 0;
    this.knockbackVelX = distX * 9.5 * bossResist;
    this.knockbackVelZ = distZ * 7.0 * bossResist;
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
    this.energy = 45;
    this.root.visible = true;
    this.aiState = 'approach';
    this.aiTimer = 0.2;
    this.specialCd = 2.8;
    this.teleportCd = 4.2;
    if (this.anim) this.anim.locked = false;
    this._setAnim('idle', { force: true });
  }

  updateBaseTimers(dt) {
    this._time += dt;
    this.iFrames = Math.max(0, this.iFrames - dt);
    this.specialCd = Math.max(0, this.specialCd - dt);
    this.teleportCd = Math.max(0, this.teleportCd - dt);
    this.energy = Math.min(this.energyMax, this.energy + dt * 4.5);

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
    this._attackerIndex = 0;
    this._switchTimer = 0;
    this._initialized = false;
    this._bossPhase = 1;
    this._trainInDojo = false;
  }

  init(ctx) {
    if (this._initialized) return;
    this._initialized = true;
    this.scene = ctx?.scene || null;

    if (!this._bound) {
      this._bound = true;
      bus.on(CONST.EVENTS.ROUND_START, () => {
        this._roundActive = true;
        this._attackerIndex = 0;
        this._switchTimer = 0;
        this.clearClones();
        for (const e of this.entities) e.reset();
      });
      bus.on('round:reset', () => {
        this._roundActive = false;
        this.clearClones();
        for (const e of this.entities) e.reset();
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
      bus.on('enemy:learn_move', ({ moveId }) => {
        this._recordPlayerMove(moveId);
      });
      bus.on('enemy:guard_break', ({ enemy }) => {
        if (enemy) {
          enemy.blocking = false;
          enemy.guardBroken = true;
          enemy.hitStun = Math.max(enemy.hitStun || 0, 0.9);
          enemy.rig?.playFBXClip?.('hit_heavy', { timeScale: 1.2, fade: 0.05, lock: true });
          enemy._setAnim('hit', { force: true, lock: true, fade: 0.06, timeScale: 1.2 });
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
      e.copiedDeck = deck.slice();
    }
  }

  spawn(defId, startX = CONST.ARENA.ENEMY_START_X, opts = {}) {
    const def = registry.get('enemies', defId);
    if (!def || !this.scene) return null;
    const e = new EnemyEntity(this.scene, def, startX, opts);
    e.copiedDeck = copyNinjaMemory.getDeck();
    this.entities.push(e);
    return e;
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
    const count = e.isBoss ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const pos = new THREE.Vector3(
        THREE.MathUtils.clamp(e.position.x + (i === 0 ? -1.8 : 1.8), -CONST.ARENA.BOUNDARY_X + 0.8, CONST.ARENA.BOUNDARY_X - 0.8),
        0,
        i === 0 ? 0.9 : -0.9
      );
      bus.emit('particle:burst', { position: pos.clone().setY(1.1), color: 0xd90429, count: 16, speed: 5.0 });
      this.enemyClones.push(new EnemyCrimsonClone(this.scene, pos, this.playerRef));
    }
    bus.emit('banner:show', { title: 'SHADOW CLONE JUTSU!', sub: 'ENEMY SUMMONED CLONES', ms: 1000 });
  }

  _castYellowFlashTeleport(e, playerPos) {
    if (!this.playerRef || this.playerRef.isEnemy === e.isEnemy || this.playerRef.id === e.id) return;
    e.teleportCd = 6.0;
    e.rig.spawnAfterimage?.(0xff3b5c);
    bus.emit('particle:burst', { position: e.position.clone().setY(1.2), color: 0xffd166, count: 14, speed: 5.5 });

    const side = this.playerRef.facing || 1;
    const targetX = THREE.MathUtils.clamp(
      playerPos.x - side * 1.55,
      -CONST.ARENA.BOUNDARY_X + 0.8,
      CONST.ARENA.BOUNDARY_X - 0.8
    );
    e.position.x = targetX;
    e.rig.spawnAfterimage?.(0xff3b5c);
    e.rig.playFBXClip?.('slash', { timeScale: 1.65, fade: 0.06, lock: true });
    e._setAnim('slash', { force: true, lock: true, timeScale: 1.65, fade: 0.06 });

    bus.emit('banner:show', { title: 'YELLOW FLASH!', sub: 'ENEMY TELEPORT STRIKE', ms: 800 });
    bus.emit('slash:spawn', {
      position: playerPos.clone().setY(1.4),
      facing: side,
      color: 0xffd166,
      scale: 1.25,
      life: 0.22,
      spin: 4.5
    });
    healthSystem.takeDamage(this.playerRef, {
      attacker: e,
      amount: e.damage * 0.95,
      source: 'enemy_teleport',
      heavy: true
    });
  }

  _castNaagBind(e, playerPos) {
    if (!this.playerRef || this.playerRef.isEnemy === e.isEnemy || this.playerRef.id === e.id) return;
    e.specialCd = 5.2;
    e.rig.playFBXClip?.('magic_summon', { timeScale: 1.35, fade: 0.08, lock: true });
    e._setAnim('slash', { force: true, lock: true, timeScale: 1.4 });
    bus.emit('banner:show', { title: 'NAAG SNAKE BIND!', sub: 'SERPENT COIL & POISON', ms: 900 });
    bus.emit('particle:burst', { position: playerPos.clone().setY(0.8), color: 0x38b000, count: 22, speed: 4.5 });
    bus.emit('slash:spawn', {
      position: playerPos.clone().setY(0.9),
      facing: 1,
      color: 0x9b5de5,
      scale: 1.45,
      life: 0.3,
      spin: 6.0
    });
    this.playerRef.attackLock = Math.max(this.playerRef.attackLock, 0.55);
    this.playerRef.velocity.x = 0;
    healthSystem.takeDamage(this.playerRef, {
      attacker: e,
      amount: 26,
      source: 'enemy_naag',
      heavy: true,
      element: 'naag'
    });
  }

  _castDarkGreatRasgan(e, playerPos) {
    if (!this.playerRef || this.playerRef.isEnemy === e.isEnemy || this.playerRef.id === e.id) return;
    e.energy = Math.max(0, e.energy - 70);
    e.specialCd = 6.5;

    const dirX = playerPos.x >= e.position.x ? 1 : -1;
    e.position.x = THREE.MathUtils.clamp(
      playerPos.x - dirX * 1.45,
      -CONST.ARENA.BOUNDARY_X + 0.8,
      CONST.ARENA.BOUNDARY_X - 0.8
    );
    e.rig.playFBXClip?.('dive_slam', { timeScale: 1.45, fade: 0.06, lock: true });
    e._setAnim('punch', { force: true, lock: true, timeScale: 1.45 });

    bus.emit('banner:show', { title: 'DARK GREAT RASGAN!', sub: 'CRIMSON SOVEREIGN FINISHER', ms: 1100 });
    bus.emit('particle:burst', { position: playerPos.clone().setY(1.3), color: 0xd90429, count: 28, speed: 6.5 });
    bus.emit('slash:spawn', {
      position: playerPos.clone().setY(1.3),
      facing: dirX,
      color: 0x7209b7,
      scale: 1.75,
      life: 0.32,
      spin: 8.5
    });
    bus.emit('camera:shake_request', { amount: 0.65 });
    bus.emit('hitstop:request', { duration: 0.14, scale: 0.15 });

    healthSystem.takeDamage(this.playerRef, {
      attacker: e,
      amount: 52,
      source: 'enemy_dark_rasgan',
      heavy: true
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
      if (!e.clonesSpawned && e.hp / e.maxHp <= 0.65) {
        this._spawnEnemyClones(e);
      }
      if (e.isBoss && this._bossPhase === 1 && e.hp / e.maxHp <= 0.5) {
        this._bossPhase = 2;
        bus.emit('banner:show', { title: 'BOSS AWAKENED', sub: 'SOVEREIGN PHASE 2', ms: 1600 });
        bus.emit('silhouette:pulse', { seconds: 4 });
        bus.emit('camera:shake_request', { amount: 0.65 });
        e.moveSpeed *= 1.15;
        e.damage *= 1.12;
        e.attackCd = Math.max(0.65, e.attackCd * 0.85);
      }
    }
  }

  tickEnemy(e, dt, playerPos) {
    if (!playerPos || !this.playerRef) return;
    if (this.playerRef.isEnemy === e.isEnemy || this.playerRef.id === e.id) return;

    const dx = playerPos.x - e.position.x;
    const dist = Math.abs(dx);
    const dirX = dx >= 0 ? 1 : -1;

    e.root.rotation.y = dirX >= 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
    e.aiTimer -= dt;
    e.aiCooldown = Math.max(0, (e.aiCooldown || 0) - dt);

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
          e.rig.playFBXClip?.('slash', { timeScale: 1.65, fade: 0.08, lock: true });
          e._setAnim('slash', { force: true, lock: true, timeScale: 1.65 });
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
          e.aiTimer = 0.06;
        }
        break;

      case 'decide':
        if (e.aiTimer > 0) break;

        if (e.energy >= 70 && e.specialCd <= 0 && dist <= 4.5 && Math.random() < 0.5) {
          this._castDarkGreatRasgan(e, playerPos);
          e.aiState = 'recover';
          e.aiTimer = 0.65;
          break;
        }

        if (e.teleportCd <= 0 && dist > 2.2 && Math.random() < 0.35) {
          this._castYellowFlashTeleport(e, playerPos);
          e.aiState = 'recover';
          e.aiTimer = 0.42;
          break;
        }

        if (e.specialCd <= 0 && dist <= 3.8 && Math.random() < 0.35) {
          if (e.copiedDeck.length && Math.random() < 0.55) {
            const moveId = e.copiedDeck[Math.floor(Math.random() * e.copiedDeck.length)];
            bus.emit('banner:show', { title: 'SHARINGAN SYNC: COPIED!', sub: `EXECUTES ${moveId.toUpperCase()}`, ms: 900 });
            e.specialCd = 4.2;
            e.rig.playFBXClip?.('sword_combo', { timeScale: 1.65, fade: 0.08, lock: true });
            e._setAnim('slash', { force: true, lock: true, timeScale: 1.65 });
            bus.emit('enemy:copied_attack', {
              enemy: e,
              moveId,
              target: this.playerRef,
              position: new THREE.Vector3(e.position.x, 1.3, e.position.z || 0),
              dir: new THREE.Vector3(dirX, 0, 0)
            });
          } else {
            this._castNaagBind(e, playerPos);
          }
          e.aiState = 'recover';
          e.aiTimer = 0.55;
          break;
        }

        const habits = copyNinjaMemory.recommendCounter();
        const pHint = this.playerRef?.attackLock > 0;
        if (pHint && dist < 2.8 && Math.random() < 0.3) {
          e.blocking = true;
          e._setAnim('block', { force: true });
          e.aiState = 'block';
          e.aiTimer = 0.5;
          break;
        }

        e.aiState = 'attack';
        const atkPool = habits.includes('guard_break')
          ? ['kick_high', 'kick_low', 'sword_combo']
          : ['punch', 'kick_high', 'kick_low', 'sword_combo'];
        const chosen = atkPool[Math.floor(Math.random() * atkPool.length)];
        const isKick = chosen === 'kick_high' || chosen === 'kick_low';
        e.aiTimer = chosen === 'kick_low' ? 0.14 : (chosen === 'kick_high' ? 0.17 : 0.15);
        bus.emit('enemy:attack_start', { enemy: e, move: chosen });
        e.rig.playFBXClip?.(chosen, { timeScale: isKick ? 1.75 : 1.65, fade: 0.07, lock: true });
        e._setAnim(chosen, { force: true, lock: true, timeScale: isKick ? 1.75 : 1.65, fade: 0.07 });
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
          e.aiTimer = 0.28;
        }
        break;

      case 'block':
        if (e.aiTimer <= 0) {
          e.blocking = false;
          e.aiState = 'recover';
          e.aiTimer = 0.22;
        }
        break;

      case 'recover':
        if (!e.anim?.locked) e._setAnim('idle');
        if (e.aiTimer <= 0) {
          e.aiState = dist > e.attackRange ? 'approach' : (Math.random() < 0.2 ? 'retreat' : 'decide');
          e.aiTimer = 0.15;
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