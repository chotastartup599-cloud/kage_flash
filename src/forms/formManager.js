// KAGE FLASH — Form Manager (Round Carry-Over + New Match Reset)
// Connects AwakeningSystem, Form definitions (Auto-Registry), Player Rig, Touch Evolve Button & Passives.

import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { registry } from '../core/registry.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { FORM_ORDER, getFormData, getNextFormId } from '../config/formStats.js';
import { awakeningSystem } from '../stats/awakeningSystem.js';

export class FormManager {
  constructor() {
    this.currentFormId = 'basic';
    this.currentStage = 1;
    this.playerRef = null;
    this.elementColor = 0x00e5ff;
    this.infusedElement = null;
    this.infusionTimer = 0;
    this._initialized = false;
    this._unsubs = [];
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;

    this._unsubs.push(bus.on(CONST.EVENTS.FORM_EVOLVE, (d) => this._onEvolve(d)));
    this._unsubs.push(bus.on('form:reset', (d) => this._forceForm(d?.formId || 'basic')));
    this._unsubs.push(bus.on('element:changed', (d) => {
      if (d?.color) this.elementColor = d.color;
      this.playerRef?.setElement?.(this.elementColor);
    }));
    this._unsubs.push(bus.on(CONST.EVENTS.ROUND_START, () => {
      // Carry-over form to next round automatically
      this._applyFormToPlayer(this.currentFormId);
      bus.emit('great:availability', {
        unlocked: awakeningSystem.greatUnlocked,
        charges: awakeningSystem.greatCharges,
        max: awakeningSystem.greatMaxCharges
      });
    }));
    this._unsubs.push(bus.on('match:start', () => {
      if (awakeningSystem.formId === 'basic') this._forceForm('basic');
    }));
    this._unsubs.push(bus.on('enemy:great_hit', () => {
      awakeningSystem.drainForEnemyGreat?.();
      if (this.currentFormId === 'ultimate' && awakeningSystem.value < 20) {
        // Optional: Ultimate stays permanent within match per rules, so only bar drains
      }
    }));
  }

  attachPlayer(player) {
    this.playerRef = player;
    this._applyFormToPlayer(this.currentFormId);
  }

  _onEvolve(d) {
    const nextFormId = d?.formId || awakeningSystem.formId;
    if (!nextFormId) return;
    this.currentFormId = nextFormId;
    const formDef = registry.get('forms', nextFormId);
    this.currentStage = formDef?.stage || getFormData(nextFormId).stage || 1;

    const ctx = this._buildContext();
    formDef?.onEnter?.(ctx);
    this._applyFormToPlayer(nextFormId);
    bus.emit('silhouette:pulse', { seconds: 4.5 });
    bus.emit('banner:show', {
      title: formDef?.name || nextFormId.toUpperCase(),
      sub: formDef?.title || `STAGE ${this.currentStage}`,
      ms: 1700
    });
  }

  _forceForm(formId) {
    this.currentFormId = formId;
    const formDef = registry.get('forms', formId);
    this.currentStage = formDef?.stage || 1;
    this._applyFormToPlayer(formId);
  }

  _applyFormToPlayer(formId) {
    const form = getFormData(formId);
    if (this.playerRef) {
      this.playerRef.setForm?.(formId, this.elementColor);
    }
    bus.emit('form:active', {
      formId,
      stage: form.stage,
      stats: form
    });
  }

  _buildContext() {
    return {
      player: this.playerRef,
      elementColor: this.elementColor,
      target: this.playerRef?.target || null
    };
  }

  getActiveFormDef() {
    return registry.get('forms', this.currentFormId);
  }

  getFormStats() {
    return getFormData(this.currentFormId);
  }

  getTeleportCost() {
    const def = this.getActiveFormDef();
    return def?.getTeleportCost?.() ?? 15;
  }

  getKunaiMarkDuration() {
    const def = this.getActiveFormDef();
    return def?.getKunaiMarkDuration?.() ?? 8.0;
  }

  hasSuperArmorFinisher() {
    const def = this.getActiveFormDef();
    return !!def?.canUseSuperArmorFinisher?.();
  }

  update(dt) {
    if (stateMachine.current !== STATES.PLAYING && stateMachine.current !== STATES.DOJO) return;
    const def = this.getActiveFormDef();
    def?.update?.(dt, this._buildContext());

    if (this.infusionTimer > 0) {
      this.infusionTimer = Math.max(0, this.infusionTimer - dt);
      if (this.infusionTimer === 0) this.infusedElement = null;
    }
  }
}

export const formManager = new FormManager();