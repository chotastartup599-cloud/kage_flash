// KAGE FLASH — Awakening Bar (0-100%) & GREAT Charge Tokens
// Fills via combo finisher (+15), perfect parry (+12), low HP (+25).
// At 100% -> Form Evolve ready (Basic -> Advanced -> Ultimate).
// GREAT Charge tokens: Base 1 + Evolved +1 (max 2). Start-gate locked 8s or 6 hits.

import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { FORM_ORDER, getNextFormId, getFormData } from '../config/formStats.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';

export class AwakeningSystem {
  constructor() {
    this.value = 0;              // 0..100
    this.max = COMBAT_BALANCE.FORMS.AWAKENING_MAX;
    this.formId = 'basic';
    this.formIndex = 0;

    // GREAT charge tokens
    this.greatCharges = COMBAT_BALANCE.GREAT_COMBO.BASE_CHARGES;
    this.greatMaxCharges = COMBAT_BALANCE.GREAT_COMBO.BASE_CHARGES;

    // Start gate
    this.roundTime = 0;
    this.hitsThisRound = 0;
    this.greatUnlocked = false;

    this._initialized = false;
    this._unsubs = [];
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;

    this._unsubs.push(bus.on('awakening:gain', (d) => this.gain(d.amount || 0, d.reason)));
    this._unsubs.push(bus.on(CONST.EVENTS.HIT_LANDED, ({ heavy }) => {
      this.hitsThisRound++;
      if (heavy) this.gain(COMBAT_BALANCE.FORMS.GAIN_ON_FINISHER, 'finisher');
      this._checkStartGate();
    }));
    this._unsubs.push(bus.on('combo:finisher', () => {
      this.gain(COMBAT_BALANCE.FORMS.GAIN_ON_FINISHER, 'combo_finisher');
    }));
    this._unsubs.push(bus.on('parry:success', () => {
      this.gain(COMBAT_BALANCE.FORMS.GAIN_ON_PARRY, 'parry');
    }));
    this._unsubs.push(bus.on('great:charge_consume', () => this.consumeGreatCharge()));
    this._unsubs.push(bus.on('great:qte_success', () => {
      this.greatCharges = Math.min(this.greatMaxCharges, this.greatCharges);
    }));

    this._unsubs.push(bus.on(CONST.EVENTS.ROUND_START, () => {
      this.roundTime = 0;
      this.hitsThisRound = 0;
      this.greatUnlocked = false;
      this._resetGreatChargesForForm();
      bus.emit('great:availability', { unlocked: false, charges: this.greatCharges, max: this.greatMaxCharges });
      bus.emit(CONST.EVENTS.AWAKEN_CHANGE, { value: this.value, max: this.max, canEvolve: this.canEvolve() });
    }));

    this._unsubs.push(bus.on('match:new', () => {
      // New match -> reset to Basic form
      this.formId = 'basic';
      this.formIndex = 0;
      this.value = 0;
      this._resetGreatChargesForForm();
      bus.emit('form:reset', { formId: 'basic' });
      bus.emit(CONST.EVENTS.AWAKEN_CHANGE, { value: this.value, max: this.max, canEvolve: false });
    }));

    this._unsubs.push(bus.on('ui:form_evolve_click', () => this.tryEvolve()));
  }

  _resetGreatChargesForForm() {
    const form = getFormData(this.formId);
    this.greatMaxCharges = form.greatCharges || 1;
    // Base form starts with 1; evolved forms get max 2 total
    this.greatCharges = Math.min(this.greatMaxCharges, Math.max(1, this.greatMaxCharges - (this.formIndex === 0 ? 0 : 1)));
    if (this.formIndex > 0) this.greatCharges = this.greatMaxCharges;
  }

  gain(amount, reason = 'generic') {
    if (amount <= 0) return;
    if (this.formIndex >= FORM_ORDER.length - 1) {
      // Ultimate reached -> bar stays full
      this.value = this.max;
      return;
    }
    this.value = Math.min(this.max, this.value + amount);
    bus.emit(CONST.EVENTS.AWAKEN_CHANGE, {
      value: this.value,
      max: this.max,
      canEvolve: this.canEvolve(),
      reason
    });
    if (this.value >= this.max) {
      bus.emit('awakening:ready', { nextForm: getNextFormId(this.formId) });
      bus.emit(CONST.EVENTS.SFX, { id: 'awaken_ready' });
    }
  }

  canEvolve() {
    const next = getNextFormId(this.formId);
    return !!next && this.value >= this.max;
  }

  tryEvolve() {
    if (!this.canEvolve()) return false;
    const nextId = getNextFormId(this.formId);
    if (!nextId) return false;

    this.formId = nextId;
    this.formIndex = FORM_ORDER.indexOf(nextId);
    this.value = 0;

    // Evolved form gets extra GREAT charge (+1, up to max 2)
    const form = getFormData(nextId);
    this.greatMaxCharges = form.greatCharges || 2;
    this.greatCharges = this.greatMaxCharges;

    bus.emit(CONST.EVENTS.FORM_EVOLVE, {
      formId: nextId,
      formIndex: this.formIndex,
      stage: form.stage,
      name: form.name,
      energyRefill: true
    });
    bus.emit('form:evolved', { formId: nextId, formIndex: this.formIndex, stage: form.stage, energyRefill: true });
    bus.emit(CONST.EVENTS.AWAKEN_CHANGE, { value: 0, max: this.max, canEvolve: false });
    bus.emit(CONST.EVENTS.SFX, { id: 'form_evolve' });
    this._checkStartGate();
    return true;
  }

  _checkStartGate() {
    const cfg = COMBAT_BALANCE.GREAT_COMBO;
    if (this.greatUnlocked) return;
    if (this.roundTime >= cfg.START_GATE_TIME || this.hitsThisRound >= cfg.START_GATE_HITS) {
      this.greatUnlocked = true;
      bus.emit('great:availability', {
        unlocked: true,
        charges: this.greatCharges,
        max: this.greatMaxCharges
      });
    }
  }

  consumeGreatCharge() {
    if (this.greatCharges <= 0) return false;
    this.greatCharges--;
    bus.emit('great:availability', {
      unlocked: this.greatUnlocked,
      charges: this.greatCharges,
      max: this.greatMaxCharges
    });
    return true;
  }

  canUseGreat() {
    return this.greatUnlocked && this.greatCharges > 0;
  }

  // Drain awakening when enemy GREAT hits player
  drainForEnemyGreat(amount = COMBAT_BALANCE.GREAT_COMBO.OPPONENT_AWAKEN_DRAIN) {
    this.value = Math.max(0, this.value - amount);
    bus.emit(CONST.EVENTS.AWAKEN_CHANGE, {
      value: this.value,
      max: this.max,
      canEvolve: this.canEvolve(),
      reason: 'enemy_great_drain'
    });
  }

  update(dt) {
    if (stateMachine.current === STATES.PLAYING || stateMachine.current === STATES.DOJO) {
      this.roundTime += dt;
      this._checkStartGate();
    }
  }

  resetForMatch() {
    this.formId = 'basic';
    this.formIndex = 0;
    this.value = 0;
    this.greatMaxCharges = 1;
    this.greatCharges = 1;
    this.roundTime = 0;
    this.hitsThisRound = 0;
    this.greatUnlocked = false;
    bus.emit('form:reset', { formId: 'basic' });
    bus.emit(CONST.EVENTS.AWAKEN_CHANGE, { value: 0, max: this.max, canEvolve: false });
  }
}

export const awakeningSystem = new AwakeningSystem();