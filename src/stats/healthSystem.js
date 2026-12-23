// src/stats/healthSystem.js
// KAGE FLASH — 2400 HP Health System (3600 Boss) + 0.30s Player Hitstun AttackLock
// Sets player.attackLock = Math.max(player.attackLock || 0, 0.30) whenever taking unblocked damage,
// supports Survival wave HP preservation, +35% HP heal, and strict anti-self-damage.

import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { FORM_STATS } from '../config/formStats.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';

const NORMAL_MAX_HP = 2400;
const BOSS_MAX_HP = 3600;
const GLOBAL_DMG_SCALE = 0.78;

export class HealthSystem {
  constructor() {
    this.player = null;
    this.enemies = [];
    this.playerFormId = 'basic';
    this._unsubs = [];
    this._initialized = false;
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;

    this._unsubs.push(bus.on('player:damage', (d) => this.damagePlayer(d)));
    this._unsubs.push(bus.on('enemy:damage', (d) => this.damageEnemy(d)));
    this._unsubs.push(bus.on('form:evolved', (d) => {
      if (d?.formId) this.playerFormId = d.formId;
    }));
    this._unsubs.push(bus.on('round:reset', () => this.resetForRound()));
    this._unsubs.push(bus.on(CONST.EVENTS.ROUND_START, () => this.resetForRound()));
    this._unsubs.push(bus.on('health:query_pct', (cb) => {
      const pPct = this.player ? this.player.hp / this.player.maxHp : 0;
      const aliveEnemies = this.enemies.filter((e) => e && e.alive !== false);
      const ePct = aliveEnemies.length
        ? aliveEnemies.reduce((sum, e) => sum + (e.hp / e.maxHp), 0) / aliveEnemies.length
        : 0;
      cb?.onPlayer?.(pPct);
      cb?.onEnemy?.(ePct);
    }));
  }

  attachEntities(player, enemies, opts = {}) {
    this.player = player;
    this.enemies = enemies || [];
    if (this.player) {
      this.player.id = this.player.id || 'player_1';
      this.player.isEnemy = false;
      this.player.isPlayer = true;
      this.player.maxHp = NORMAL_MAX_HP;
      if (!opts.preservePlayerHp) {
        this.player.hp = NORMAL_MAX_HP;
        this.player.ghostHp = NORMAL_MAX_HP;
        this.player._lowHpBoostGiven = false;
      }
      this.player._ghostDelay = 0;
      this.player.alive = true;
    }
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e) continue;
      e.id = e.id || `enemy_${i}`;
      e.isEnemy = true;
      e.isPlayer = false;
      e.maxHp = e.maxHp || (e.isBoss ? BOSS_MAX_HP : NORMAL_MAX_HP);
      e.hp = e.maxHp;
      e.ghostHp = e.hp;
      e._ghostDelay = 0;
      e.alive = true;
    }
  }

  healPlayerPct(pct = 0.35) {
    const p = this.player;
    if (!p || p.alive === false) return 0;
    const heal = Math.round((p.maxHp || NORMAL_MAX_HP) * pct);
    p.hp = Math.min(p.maxHp || NORMAL_MAX_HP, p.hp + heal);
    p.ghostHp = Math.max(p.ghostHp || p.hp, p.hp);
    bus.emit('particle:burst', { position: p.position.clone().setY(1.1), color: 0x38f2b8, count: 24, speed: 4.5 });
    return heal;
  }

  _isValidFactionHit(attacker, target) {
    if (!target) return false;
    if (!attacker) return true;
    if (attacker === target) return false;
    if (attacker.id && target.id && attacker.id === target.id) return false;
    if (attacker.isEnemy !== undefined && target.isEnemy !== undefined) {
      return !!attacker.isEnemy !== !!target.isEnemy;
    }
    return true;
  }

  takeDamage(target, opts = {}) {
    if (!target || target.alive === false) return 0;
    if (!this._isValidFactionHit(opts.attacker, target)) return 0;
    if (target.isEnemy) {
      return this.damageEnemy({ enemy: target, ...opts });
    }
    return this.damagePlayer(opts);
  }

  _applyChipResist(amount) {
    const form = FORM_STATS[this.playerFormId] || FORM_STATS.basic;
    const resist = form.chipDamageResist || 0;
    return amount * (1 - resist * 0.35);
  }

  damagePlayer({ attacker = null, amount = 0, isChip = false, source = 'enemy', element = null, knockback = null, heavy = false }) {
    const p = this.player;
    if (!p || p.alive === false) return 0;
    if (!this._isValidFactionHit(attacker, p)) return 0;
    if (p.iFrames > 0) return 0;

    let dmg = amount * GLOBAL_DMG_SCALE;
    if (isChip) dmg = this._applyChipResist(dmg);
    if (p.blocking && !isChip) dmg *= 0.25;

    const isDojo = stateMachine.is(STATES.DOJO);
    p.hp = isDojo ? Math.max(1, p.hp - dmg) : Math.max(0, p.hp - dmg);
    p._ghostDelay = COMBAT_BALANCE.HEALTH.GHOST_TRAIL_DELAY;
    p.hitStun = heavy ? 0.38 : 0.16;
    p.iFrames = Math.max(p.iFrames || 0, 0.12);

    // Prevent player from attacking mid-flinch when taking unblocked damage
    if (!p.blocking) {
      p.attackLock = Math.max(p.attackLock || 0, 0.30);
    }

    bus.emit(CONST.EVENTS.PLAYER_DAMAGED, {
      amount: dmg,
      hp: p.hp,
      maxHp: p.maxHp,
      source,
      element,
      knockback
    });
    bus.emit(CONST.EVENTS.SFX, { id: 'player_hit' });

    bus.emit('energy:gain', { amount: COMBAT_BALANCE.ENERGY.GAIN_ON_DAMAGE_TAKEN, reason: 'damage_taken' });
    const pct = p.hp / p.maxHp;
    if (pct <= COMBAT_BALANCE.HEALTH.LOW_HP_THRESHOLD && !p._lowHpBoostGiven) {
      p._lowHpBoostGiven = true;
      bus.emit('awakening:gain', { amount: COMBAT_BALANCE.HEALTH.LOW_HP_AWAKEN_BOOST, reason: 'low_hp' });
    }

    if (!isDojo && p.hp <= 0) {
      p.alive = false;
      p.playKO?.();
      bus.emit('player:ko', { source });
    }
    return dmg;
  }

  damageEnemy({ enemy, attacker = null, amount = 0, isChip = false, element = null, knockback = null, heavy = false, crit = false }) {
    const e = enemy;
    if (!e || e.alive === false) return 0;
    if (!this._isValidFactionHit(attacker, e)) return 0;
    if (e.iFrames > 0) return 0;
    if (e.superArmor && !heavy) return 0;

    let dmg = amount * GLOBAL_DMG_SCALE;
    if (isChip) dmg *= 0.8;

    const isDojo = stateMachine.is(STATES.DOJO);
    e.hp = Math.max(0, e.hp - dmg);
    if (isDojo && e.hp <= 0) {
      e.hp = e.maxHp;
      e.ghostHp = e.maxHp;
    }

    e._ghostDelay = COMBAT_BALANCE.HEALTH.GHOST_TRAIL_DELAY;
    e.hitStun = Math.max(e.hitStun || 0, heavy ? 0.45 : 0.22);
    e.iFrames = Math.max(e.iFrames || 0, 0.08);
    if (knockback && typeof e.applyKnockback === 'function') {
      e.applyKnockback(knockback);
    }

    bus.emit(CONST.EVENTS.DAMAGE_DEALT, {
      enemy: e,
      amount: dmg,
      hp: e.hp,
      maxHp: e.maxHp,
      element,
      heavy,
      crit
    });
    bus.emit(CONST.EVENTS.HIT_LANDED, { heavy, crit, element });
    bus.emit(CONST.EVENTS.SFX, { id: heavy ? 'heavy_hit' : 'hit' });

    if (crit) {
      bus.emit('hitstop:request', { duration: COMBAT_BALANCE.HIT_STOP.NORMAL_DURATION * 1.5, scale: 0.14 });
    } else if (heavy) {
      bus.emit('hitstop:request', { duration: COMBAT_BALANCE.HIT_STOP.NORMAL_DURATION, scale: 0.14 });
    }

    if (!isDojo && e.hp <= 0) {
      e.alive = false;
      bus.emit('enemy:ko', { enemy: e, element });
      if (!e.isClone) {
        this._checkAllEnemiesKO();
      }
    }
    return dmg;
  }

  _checkAllEnemiesKO() {
    if (stateMachine.is(STATES.DOJO)) return;
    const anyAlive = this.enemies.some((e) => e && !e.isClone && e.alive !== false);
    if (!anyAlive) {
      bus.emit('enemy:all_ko', {});
    }
  }

  resetForRound() {
    const p = this.player;
    if (p) {
      p.alive = true;
      p.hp = p.maxHp;
      p.ghostHp = p.hp;
      p._ghostDelay = 0;
      p._lowHpBoostGiven = false;
      p.iFrames = 0;
      p.hitStun = 0;
      p.attackLock = 0;
    }
    for (const e of this.enemies) {
      if (!e) continue;
      e.alive = true;
      e.hp = e.maxHp;
      e.ghostHp = e.hp;
      e._ghostDelay = 0;
      e.iFrames = 0;
      e.hitStun = 0;
    }
  }

  update(dt) {
    const p = this.player;
    if (p) {
      if (p._ghostDelay > 0) p._ghostDelay = Math.max(0, p._ghostDelay - dt);
      else if (p.ghostHp > p.hp) {
        p.ghostHp = Math.max(p.hp, p.ghostHp - p.maxHp * COMBAT_BALANCE.HEALTH.GHOST_TRAIL_SPEED * dt);
      }
      if (p.hitStun > 0) p.hitStun = Math.max(0, p.hitStun - dt);
    }
    for (const e of this.enemies) {
      if (!e) continue;
      if (e._ghostDelay > 0) e._ghostDelay = Math.max(0, e._ghostDelay - dt);
      else if (e.ghostHp > e.hp) {
        e.ghostHp = Math.max(e.hp, e.ghostHp - e.maxHp * COMBAT_BALANCE.HEALTH.GHOST_TRAIL_SPEED * dt);
      }
      if (e.hitStun > 0) e.hitStun = Math.max(0, e.hitStun - dt);
    }
  }
}

export const healthSystem = new HealthSystem();