// KAGE FLASH — Enemy Brain & Entity Manager
// Independent SkeletonUtils.clone Mixamo FBX animations, fast 0.06s hit reaction crossfade,
// physical knockback slide velocity (0.8m normal / 1.8m heavy / kneel stumble on kick_low),
// and clean round-start position & HP/state resets.

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { registry } from '../core/registry.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { FighterRig } from '../characters/fighterRig.js';
import { AnimationMixer } from '../characters/animationMixer.js';
import { copyNinjaMemory } from './copyNinjaMemory.js';

class EnemyEntity {
  constructor(scene, def, startX, opts = {}) {
    this.scene = scene;
    this.def = def;
    this.id = def.id;
    this.name = def.name || def.id;
    this.isBoss = !!def.isBoss;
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
    this._time = 0;

    // Physical knockback slide velocity
    this.knockbackVelX = 0;
    this.knockbackVelZ = 0;
    this.stumbleKneel = false;

    this.aiState = 'idle';
    this.aiTimer = 0.6 + Math.random() * 0.4;
    this.aiCooldown = 0;
    this.attackCd = def.attackCooldown || 1.6;
    this.attackRange = def.attackRange || 2.4;
    this.damage = def.attackDamage || 28;
    this.moveSpeed = def.moveSpeed || 4.0;
    this.role = opts.role || 'attacker';

    this.copiedDeck = [];
    this.copiedMoveCd = 6.0;
    this.energy = 60;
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
    this.rig.flashHit?.(0xff2a4c);
    if (this.alive && !this.blocking) {
      // Snap back quickly via 0.06s crossFadeTo
      this._setAnim('hit', { force: true, lock: true, fade: 0.06, timeScale: 1.15 });
    }
  }

  takeDamage(amount) {
    if (!this.alive) return;
    bus.emit('enemy:damage', {
      enemy: this,
      amount,
      element: null
    });
  }

  // Physical knockback slide velocity (smoothly damped in updateBaseTimers)
  applyKnockback(vec) {
    if (!vec) return;
    const bossResist = this.isBoss ? 0.55 : 1.0;
    const distX = vec.x || 0;
    const distZ = vec.z || 0;
    // Scale impulse so damping (~10/s) produces exact ~0.8m normal / ~1.8m heavy slide
    this.knockbackVelX = distX * 9.5 * bossResist;
    this.knockbackVelZ = distZ * 7.0 * bossResist;
    if (vec.stumbleKneel) {
      this.stumbleKneel = true;
      this.hitStun = Math.max(this.hitStun, 0.65);
      this._setAnim('kick_low', { force: true, lock: true, fade: 0.06, timeScale: 0.65 });
    }
  }

  reset(startX = this.spawnX) {
    this.position.set(startX, 0, this.spawnZ);
    this.alive = true;
    this.hp = this.maxHp;
    this.ghostHp = this.hp;
    this.iFrames = 0;
    this.hitStun = 0;
    this.knockbackVelX = 0;
    this.knockbackVelZ = 0;
    this.stumbleKneel = false;
    this.blocking = false;
    this.guardBroken = false;
    this._freezeTimer = 0;
    this._slowTimer = 0;
    this._slowMul = 1;
    this._burnTimer = 0;
    this.root.visible = true;
    this.aiState = 'idle';
    this.aiTimer = 0.7;
    if (this.anim) this.anim.locked = false;
    this._setAnim('idle', { force: true });
  }

  updateBaseTimers(dt) {
    this._time += dt;
    this.iFrames = Math.max(0, this.iFrames - dt);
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

    // Physical knockback slide decay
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
    if (frozen || this.hitStun > 0) {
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
    this.playerRef = null;
    this._bound = false;
    this._roundActive = false;
    this._attackerIndex = 0;
    this._switchTimer = 0;
    this._initialized = false;
    this._bossPhase = 1;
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
        for (const e of this.entities) e.reset();
      });
      bus.on('round:reset', () => {
        this._roundActive = false;
        for (const e of this.entities) e.reset();
      });
      bus.on('enemy:learn_move', ({ moveId }) => {
        copyNinjaMemory.learnMove(moveId);
        this._refreshBossDeck();
      });
      bus.on('enemy:guard_break', ({ enemy }) => {
        if (enemy) {
          enemy.blocking = false;
          enemy.guardBroken = true;
          enemy.hitStun = Math.max(enemy.hitStun || 0, 0.9);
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

  attachPlayer(player) {
    this.playerRef = player;
  }

  _refreshBossDeck() {
    const deck = copyNinjaMemory.getDeck();
    for (const e of this.entities) {
      if (e.isBoss) e.copiedDeck = deck.slice();
    }
  }

  spawn(defId, startX = CONST.ARENA.ENEMY_START_X, opts = {}) {
    const def = registry.get('enemies', defId);
    if (!def || !this.scene) return null;
    const e = new EnemyEntity(this.scene, def, startX, opts);
    if (def.isBoss) e.copiedDeck = copyNinjaMemory.getDeck();
    this.entities.push(e);
    return e;
  }

  clearAll() {
    for (const e of this.entities) e.dispose();
    this.entities.length = 0;
    this._bossPhase = 1;
  }

  getAlive() {
    return this.entities.filter((e) => e.alive);
  }

  update(dt, playerPos) {
    if (!this._roundActive && !stateMachine.is(STATES.DOJO)) return;
    if (!stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;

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
      if (e.isBoss && this._bossPhase === 1 && e.hp / e.maxHp <= 0.5) {
        this._bossPhase = 2;
        bus.emit('banner:show', { title: 'BOSS AWAKENED', sub: 'SOVEREIGN PHASE 2', ms: 1600 });
        bus.emit('silhouette:pulse', { seconds: 4 });
        bus.emit('camera:shake_request', { amount: 0.65 });
        e.moveSpeed *= 1.18;
        e.damage *= 1.12;
        e.attackCd = Math.max(0.7, e.attackCd * 0.85);
      }
    }
  }

  tickEnemy(e, dt, playerPos) {
    if (!playerPos) return;
    const dx = playerPos.x - e.position.x;
    const dist = Math.abs(dx);
    const dirX = dx >= 0 ? 1 : -1;

    e.root.rotation.y = dirX >= 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
    e.aiTimer -= dt;
    e.aiCooldown = Math.max(0, (e.aiCooldown || 0) - dt);

    if (e.role === 'flanker' && e.aiState !== 'attack') {
      if (dist > 5.5) {
        e.position.x += dirX * e.moveSpeed * 0.55 * dt;
        e._setAnim('run');
      } else if (dist < 4.5) {
        e.position.x -= dirX * e.moveSpeed * 0.4 * dt;
        e._setAnim('run');
      } else {
        e._setAnim('idle');
        if (e.aiCooldown <= 0 && Math.random() < dt * 0.6) {
          e.aiCooldown = 3.2;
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
        if (dist > e.attackRange - 0.4) {
          e.position.x += dirX * speed * dt;
          e._setAnim('run');
        } else {
          e.aiState = 'decide';
          e.aiTimer = 0.15;
        }
        break;

      case 'decide':
        if (e.aiTimer > 0) break;
        if (e.isBoss && e.copiedDeck.length && e.copiedMoveCd <= 0 && Math.random() < 0.45) {
          const moveId = e.copiedDeck[Math.floor(Math.random() * e.copiedDeck.length)];
          bus.emit('banner:show', { title: 'SHARINGAN SYNC', sub: `COPIED ${moveId.toUpperCase()}`, ms: 900 });
          bus.emit('ai:copied', { enemy: e, moveId });
          e.copiedMoveCd = 7.5;
          e.aiCooldown = 1.2;
          e._setAnim('slash', { force: true, lock: true, timeScale: 1.25 });
          bus.emit('enemy:copied_attack', {
            enemy: e,
            moveId,
            target: this.playerRef,
            position: new THREE.Vector3(e.position.x, 1.3, e.position.z || 0),
            dir: new THREE.Vector3(dirX, 0, 0)
          });
          e.aiState = 'recover';
          e.aiTimer = 1.4;
          break;
        }

        const sigs = e.def.signatureAbilities || [];
        if (sigs.length && Math.random() < 0.35 && e.aiCooldown <= 0) {
          const sigId = sigs[Math.floor(Math.random() * sigs.length)];
          e._setAnim('slash', { force: true, lock: true, timeScale: 1.25 });
          bus.emit('enemy:signature_cast', { enemy: e, abilityId: sigId, target: this.playerRef });
          e.aiCooldown = e.attackCd * 1.4;
          e.aiState = 'recover';
          e.aiTimer = 1.1;
          break;
        }

        const pHint = this.playerRef?.attackLock > 0;
        if (pHint && dist < 3.0 && Math.random() < 0.4) {
          e.blocking = true;
          e._setAnim('block', { force: true });
          e.aiState = 'block';
          e.aiTimer = 0.75;
          break;
        }

        e.aiState = 'attack';
        e.aiTimer = 0.24; // Matches peak frame of 1.25x Mixamo attack
        const atkPool = ['punch', 'kick_high', 'kick_low', 'slash'];
        const chosen = atkPool[Math.floor(Math.random() * atkPool.length)];
        e._setAnim(chosen, { force: true, lock: true, timeScale: 1.25 });
        break;

      case 'attack':
        if (e.aiTimer <= 0) {
          if (dist <= e.attackRange + 0.6 && this.playerRef && this.playerRef.alive !== false) {
            bus.emit('player:damage', {
              amount: e.damage,
              source: 'enemy_melee',
              heavy: Math.random() < 0.35
            });
          }
          e.aiState = 'recover';
          e.aiTimer = 0.55;
        }
        break;

      case 'block':
        if (e.aiTimer <= 0) {
          e.blocking = false;
          e.aiState = 'recover';
          e.aiTimer = 0.35;
        }
        break;

      case 'recover':
        if (!e.anim?.locked) e._setAnim('idle');
        if (e.aiTimer <= 0) {
          e.aiState = Math.random() < 0.35 ? 'retreat' : 'approach';
          e.aiTimer = 0.4;
        }
        break;

      case 'retreat':
        if (dist < 6.5) {
          e.position.x -= dirX * speed * 0.7 * dt;
          e._setAnim('run');
        }
        if (e.aiTimer <= 0 || dist >= 6.5) {
          e.aiState = 'approach';
        }
        break;
    }

    if (e.copiedMoveCd > 0) e.copiedMoveCd = Math.max(0, e.copiedMoveCd - dt);
    e.position.x = THREE.MathUtils.clamp(e.position.x, -CONST.ARENA.BOUNDARY_X + 1.0, CONST.ARENA.BOUNDARY_X - 1.0);
  }

  dispose() {
    this.clearAll();
  }
}

export const enemyBrain = new EnemyBrain();