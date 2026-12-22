// KAGE FLASH — Awakening Bar (0-100%) & GREAT Charge Tokens
// Fills reliably via combos (+4 light / +15 heavy), parries (+12), and low HP (<40% -> +25).
// Immediately reveals glowing EVOLVE button + enables [G] key at 100%.
// Evolving triggers 0.4s chakra shockwave, +1 GREAT charge (max 2), and carries over across rounds.

import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { FORM_ORDER, getNextFormId, getFormData } from '../config/formStats.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { touchControls } from '../ui/touchControls.js';

export class AwakeningSystem {
  constructor() {
    this.value = 0;
    this.max = COMBAT_BALANCE.FORMS.AWAKENING_MAX || 100;
    this.formId = 'basic';
    this.formIndex = 0;

    this.greatCharges = COMBAT_BALANCE.GREAT_COMBO.BASE_CHARGES || 1;
    this.greatMaxCharges = COMBAT_BALANCE.GREAT_COMBO.BASE_CHARGES || 1;

    this.roundTime = 0;
    this.hitsThisRound = 0;
    this.greatUnlocked = false;
    this._readyAnnounced = false;

    this._initialized = false;
    this._unsubs = [];
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;

    this._unsubs.push(bus.on('awakening:gain', (d) => this.gain(d?.amount || 0, d?.reason)));
    this._unsubs.push(bus.on(CONST.EVENTS.HIT_LANDED, ({ heavy } = {}) => {
      this.hitsThisRound++;
      const amt = heavy ? (COMBAT_BALANCE.FORMS.GAIN_ON_FINISHER || 15) : 5;
      this.gain(amt, heavy ? 'finisher' : 'combo_hit');
      this._checkStartGate();
    }));
    this._unsubs.push(bus.on('combo:finisher', () => {
      this.gain(COMBAT_BALANCE.FORMS.GAIN_ON_FINISHER || 15, 'combo_finisher');
    }));
    this._unsubs.push(bus.on('parry:success', () => {
      this.gain(COMBAT_BALANCE.FORMS.GAIN_ON_PARRY || 12, 'parry');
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
      touchControls.setFormEvolveVisible(this.canEvolve());
      bus.emit('great:availability', { unlocked: false, charges: this.greatCharges, max: this.greatMaxCharges });
      bus.emit(CONST.EVENTS.AWAKEN_CHANGE, { value: this.value, max: this.max, canEvolve: this.canEvolve() });
    }));

    this._unsubs.push(bus.on('match:new', () => {
      this.resetForMatch();
    }));

    this._unsubs.push(bus.on('ui:form_evolve_click', () => this.tryEvolve()));
  }

  _resetGreatChargesForForm() {
    const form = getFormData(this.formId);
    this.greatMaxCharges = form.greatCharges || (this.formIndex > 0 ? 2 : 1);
    this.greatCharges = this.greatMaxCharges;
  }

  gain(amount, reason = 'generic') {
    if (amount <= 0) return;
    if (this.formIndex >= FORM_ORDER.length - 1) {
      this.value = this.max;
      touchControls.setFormEvolveVisible(false);
      return;
    }

    const prevCan = this.canEvolve();
    this.value = Math.min(this.max, this.value + amount);
    const canNow = this.canEvolve();

    touchControls.setFormEvolveVisible(canNow);

    bus.emit(CONST.EVENTS.AWAKEN_CHANGE, {
      value: this.value,
      max: this.max,
      canEvolve: canNow,
      reason
    });

    if (canNow && !prevCan) {
      this._readyAnnounced = true;
      bus.emit('awakening:ready', { nextForm: getNextFormId(this.formId) });
      bus.emit('banner:show', {
        title: 'AWAKENING READY!',
        sub: 'PRESS [G] OR TAP EVOLVE',
        ms: 1300
      });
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
    this._readyAnnounced = false;
    touchControls.setFormEvolveVisible(false);

    // Evolved form grants +1 GREAT Finisher Charge (up to 2)
    const form = getFormData(nextId);
    this.greatMaxCharges = Math.min(2, form.greatCharges || (this.greatMaxCharges + 1));
    this.greatCharges = Math.min(2, this.greatCharges + 1);

    // 0.4s Chakra Shockwave Explosion on Evolve
    bus.emit('hitstop:request', { duration: 0.4, scale: 0.25 });
    bus.emit('camera:shake_request', { amount: 0.65 });
    bus.emit('silhouette:pulse', { seconds: 4.5 });

    bus.emit(CONST.EVENTS.FORM_EVOLVE, {
      formId: nextId,
      formIndex: this.formIndex,
      stage: form.stage,
      name: form.name,
      energyRefill: true
    });
    bus.emit('form:evolved', { formId: nextId, formIndex: this.formIndex, stage: form.stage, energyRefill: true });
    bus.emit('energy:gain', { amount: 100, reason: 'form_evolve' });
    bus.emit('great:availability', { unlocked: this.greatUnlocked, charges: this.greatCharges, max: this.greatMaxCharges });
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

  drainForEnemyGreat(amount = COMBAT_BALANCE.GREAT_COMBO.OPPONENT_AWAKEN_DRAIN) {
    this.value = Math.max(0, this.value - amount);
    touchControls.setFormEvolveVisible(this.canEvolve());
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
    this._readyAnnounced = false;
    this.greatMaxCharges = 1;
    this.greatCharges = 1;
    this.roundTime = 0;
    this.hitsThisRound = 0;
    this.greatUnlocked = false;
    touchControls.setFormEvolveVisible(false);
    bus.emit('form:reset', { formId: 'basic' });
    bus.emit(CONST.EVENTS.AWAKEN_CHANGE, { value: 0, max: this.max, canEvolve: false });
  }
}

export const awakeningSystem = new AwakeningSystem();