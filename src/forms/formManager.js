// KAGE FLASH — Form Manager (Round Carry-Over + New Match Reset)
// Connects AwakeningSystem, Form Registry modules, Player Rig visuals,
// Chakra shockwave explosion on evolve, and Melee/Finisher passive hooks.

import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { registry } from '../core/registry.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { getFormData } from '../config/formStats.js';
import { awakeningSystem } from '../stats/awakeningSystem.js';
import { touchControls } from '../ui/touchControls.js';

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

    // Carry-over evolved form & visuals into Rounds 2 & 3 automatically
    this._unsubs.push(bus.on(CONST.EVENTS.ROUND_START, () => {
      const targetId = awakeningSystem.formId || this.currentFormId || 'basic';
      this.currentFormId = targetId;
      const formDef = registry.get('forms', targetId);
      this.currentStage = formDef?.stage || getFormData(targetId).stage || 1;

      this._applyFormToPlayer(targetId);
      if (this.currentStage > 1) {
        formDef?.onEnter?.(this._buildContext());
      }
      touchControls.setFormEvolveVisible(awakeningSystem.canEvolve());
      bus.emit('great:availability', {
        unlocked: awakeningSystem.greatUnlocked,
        charges: awakeningSystem.greatCharges,
        max: awakeningSystem.greatMaxCharges
      });
    }));

    this._unsubs.push(bus.on('match:start', () => {
      if (awakeningSystem.formId === 'basic') this._forceForm('basic');
    }));

    // Forward melee hits & finishers to active Form passive hooks (Stage 2 infusion / Stage 3 mirror clone)
    this._unsubs.push(bus.on('player:melee_hit', (info) => {
      if (!info || info.isMirror) return;
      const def = this.getActiveFormDef();
      def?.onMeleeHit?.(this._buildContext(), info);
    }));

    this._unsubs.push(bus.on('great:step', (info) => {
      const def = this.getActiveFormDef();
      if (info?.slot === 4) def?.onSlot4Finisher?.(this._buildContext(), info);
    }));

    this._unsubs.push(bus.on('enemy:great_hit', () => {
      awakeningSystem.drainForEnemyGreat?.();
    }));
  }

  attachPlayer(player) {
    this.playerRef = player;
    this._applyFormToPlayer(this.currentFormId);
  }

  _spawnShockwaveExplosion(colorHex) {
    if (!this.playerRef) return;
    const p = this.playerRef.position.clone().setY(1.1);
    const col = colorHex || this.elementColor || 0xffd166;
    bus.emit('particle:burst', { position: p, color: col, count: 36, speed: 7.5 });
    bus.emit('particle:burst', { position: p, color: 0xffffff, count: 20, speed: 5.5 });
    bus.emit('slash:spawn', { position: p, facing: 1, tiltZ: 0, color: col, scale: 2.2, life: 0.36, spin: 6.5 });
    bus.emit('slash:spawn', { position: p, facing: -1, tiltZ: 1.57, color: 0xffffff, scale: 1.9, life: 0.32, spin: -6.5 });
    this.playerRef.rig?.spawnAfterimage?.(col);
  }

  _onEvolve(d) {
    const prevDef = this.getActiveFormDef();
    const ctx = this._buildContext();
    prevDef?.onExit?.(ctx);

    const nextFormId = d?.formId || awakeningSystem.formId;
    if (!nextFormId) return;
    this.currentFormId = nextFormId;
    const formDef = registry.get('forms', nextFormId);
    this.currentStage = formDef?.stage || getFormData(nextFormId).stage || 1;

    this._applyFormToPlayer(nextFormId);
    formDef?.onEnter?.(ctx);

    const burstColor = this.currentStage >= 3 ? 0xffd166 : this.elementColor;
    this._spawnShockwaveExplosion(burstColor);

    bus.emit('silhouette:pulse', { seconds: 4.5 });
    bus.emit('banner:show', {
      title: formDef?.name || nextFormId.toUpperCase(),
      sub: formDef?.title || `STAGE ${this.currentStage}`,
      ms: 1700
    });
  }

  _forceForm(formId) {
    const prevDef = this.getActiveFormDef();
    const ctx = this._buildContext();
    if (prevDef && prevDef.id !== formId) {
      prevDef.onExit?.(ctx);
    }

    this.currentFormId = formId;
    const formDef = registry.get('forms', formId);
    this.currentStage = formDef?.stage || 1;
    this._applyFormToPlayer(formId);
    if (this.currentStage > 1) {
      formDef?.onEnter?.(ctx);
    } else {
      // Clean any Stage 2/3 props when resetting to basic
      registry.get('forms', 'advanced')?.onExit?.(ctx);
      registry.get('forms', 'ultimate')?.onExit?.(ctx);
    }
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