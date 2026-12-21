// KAGE FLASH — Stage 2 Form: ADVANCED (Elemental Resonator)
// +15% stats, Energy Blade, 5-hit combo, Air Dash, Teleport cost -5,
// 5s Elemental Infusion passive after Slot 1/4 attack, +1 GREAT Charge.

import { FORM_STATS } from '../config/formStats.js';
import { bus } from '../core/eventBus.js';
import { CONST } from '../core/constants.js';

export default {
  id: 'advanced',
  stage: 2,
  order: 2,
  name: FORM_STATS.advanced.name,
  title: FORM_STATS.advanced.title,
  description: FORM_STATS.advanced.description,
  stats: FORM_STATS.advanced,

  _infusionTimer: 0,
  _activeElement: 'tejas',

  onEnter(ctx) {
    const { player } = ctx || {};
    player?.setForm?.('advanced', this._getElementColor(ctx));
    this._infusionTimer = 0;
    bus.emit('form:visual_update', { formId: 'advanced', stage: 2, auraColor: 0xff8c42 });
    bus.emit('sfx:play', { id: 'form_evolve' });
  },

  _getElementColor(ctx) {
    return ctx?.elementColor ?? 0x00f5d4;
  },

  onMeleeHit(ctx, info) {
    // 5-Hit extended combo unlock + Elemental Infusion trigger
    this._infusionTimer = FORM_STATS.advanced.elementalInfusionTime || 5.0;
    if (info?.element) this._activeElement = info.element;

    return {
      ...info,
      extendedCombo: true,
      infusionActive: true,
      infusionTime: this._infusionTimer
    };
  },

  onSlot4Finisher(ctx, info) {
    // After Elemental Finisher, weapon retains element 5s
    this._infusionTimer = FORM_STATS.advanced.elementalInfusionTime || 5.0;
    if (info?.element) this._activeElement = info.element;
    bus.emit('form:infusion_started', {
      element: this._activeElement,
      duration: this._infusionTimer
    });
  },

  onDodge(ctx) {
    // Air Dash unlocked (auto-kunai on dodge still false)
    return { airDashUnlocked: true, autoKunai: false };
  },

  canUseSuperArmorFinisher() {
    return false;
  },

  getKunaiMarkDuration() {
    return FORM_STATS.advanced.kunaiMarkDuration;
  },

  getTeleportCost() {
    return FORM_STATS.advanced.teleportCostOverride ?? 10;
  },

  update(dt, ctx) {
    if (this._infusionTimer > 0) {
      this._infusionTimer = Math.max(0, this._infusionTimer - dt);
      if (this._infusionTimer === 0) {
        bus.emit('form:infusion_ended');
      }
    }
  }
};