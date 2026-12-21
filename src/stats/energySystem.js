// KAGE FLASH — Energy / Chakra System (Max 100, 4 Bars)
// Hit-to-Charge: +8/hit, +35 full combo, +15 parry, +5 damage taken, +2/sec passive (+5 Stage 3)
// +25% energy gain in 1v2 mode. Cost spend requests via bus.

import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { FORM_STATS } from '../config/formStats.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';

export class EnergySystem {
  constructor() {
    this.energy = COMBAT_BALANCE.ENERGY.MAX;
    this.max = COMBAT_BALANCE.ENERGY.MAX;
    this.modeMul = 1.0;
    this.formId = 'basic';
    this.comboHitCount = 0;
    this.comboResetTimer = 0;
    this._initialized = false;
    this._unsubs = [];
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;

    this._unsubs.push(bus.on('energy:gain', (d) => this.gain(d.amount || 0, d.reason)));
    this._unsubs.push(bus.on('energy:spend_request', (d) => this.handleSpendRequest(d)));
    this._unsubs.push(bus.on(CONST.EVENTS.HIT_LANDED, () => this._onHitLanded()));
    this._unsubs.push(bus.on('parry:success', () => this.gain(COMBAT_BALANCE.ENERGY.GAIN_ON_PARRY, 'parry')));
    this._unsubs.push(bus.on('form:evolved', (d) => {
      if (d?.formId) this.formId = d.formId;
      if (d?.energyRefill) this.energy = this.max;
    }));
    this._unsubs.push(bus.on('match:mode', ({ mode, energyGainMul }) => {
      this.modeMul = energyGainMul || (mode === '1v2' ? COMBAT_BALANCE.MATCH.MODES.DUEL_1V2.energyGainMul : 1.0);
    }));
    this._unsubs.push(bus.on(CONST.EVENTS.ROUND_START, () => {
      this.energy = this.max;
      this.comboHitCount = 0;
      this.comboResetTimer = 0;
      bus.emit(CONST.EVENTS.ENERGY_CHANGE, { energy: this.energy, max: this.max });
    }));
    this._unsubs.push(bus.on('energy:set_mode_mul', ({ mul }) => {
      this.modeMul = mul ?? 1.0;
    }));
  }

  _onHitLanded() {
    this.comboHitCount++;
    this.comboResetTimer = COMBAT_BALANCE.COMBO_TIMING.COMBO_RESET_TIME;
    if (this.comboHitCount >= 3) {
      this.gain(COMBAT_BALANCE.ENERGY.GAIN_ON_COMBO_FULL, 'full_combo');
      this.comboHitCount = 0;
    } else {
      this.gain(COMBAT_BALANCE.ENERGY.GAIN_ON_HIT, 'hit');
    }
  }

  gain(amount, reason = 'generic') {
    if (amount <= 0) return;
    const mul = reason === 'damage_taken' || reason === 'low_hp' ? 1 : this.modeMul;
    this.energy = Math.min(this.max, this.energy + amount * mul);
    bus.emit(CONST.EVENTS.ENERGY_CHANGE, {
      energy: this.energy,
      max: this.max,
      delta: amount * mul,
      reason
    });
  }

  spend(amount) {
    if (amount <= 0) return true;
    if (this.energy < amount) return false;
    this.energy -= amount;
    bus.emit(CONST.EVENTS.ENERGY_CHANGE, {
      energy: this.energy,
      max: this.max,
      delta: -amount,
      reason: 'spend'
    });
    return true;
  }

  handleSpendRequest(d) {
    const ok = this.spend(d.amount || 0);
    d.onResult?.(ok);
    if (ok) bus.emit(CONST.EVENTS.SFX, { id: 'energy_spend' });
  }

  getBars() {
    const perBar = this.max / COMBAT_BALANCE.ENERGY.BAR_COUNT;
    return Math.min(COMBAT_BALANCE.ENERGY.BAR_COUNT, Math.floor(this.energy / perBar));
  }

  reset() {
    this.energy = this.max;
    this.comboHitCount = 0;
    this.comboResetTimer = 0;
    bus.emit(CONST.EVENTS.ENERGY_CHANGE, { energy: this.energy, max: this.max });
  }

  update(dt) {
    if (stateMachine.current !== STATES.PLAYING && stateMachine.current !== STATES.DOJO) return;
    const form = FORM_STATS[this.formId] || FORM_STATS.basic;
    const regen = form.stage >= 3
      ? COMBAT_BALANCE.ENERGY.ULTIMATE_REGEN_STAGE3
      : COMBAT_BALANCE.ENERGY.PASSIVE_REGEN;

    if (this.energy < this.max) {
      this.gain(regen * dt * form.energyRegenMul, 'passive');
    }

    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= dt;
      if (this.comboResetTimer <= 0) this.comboHitCount = 0;
    }
  }
}

export const energySystem = new EnergySystem();