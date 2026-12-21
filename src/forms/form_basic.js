// KAGE FLASH — Stage 1 Form: BASIC (Tactical Ninja)
// Auto-registered by Registry.js into kind: 'forms'
// Base stats (100% speed/damage), 4-hit combo, 8s Kunai mark, standard Yellow Flash.

import { FORM_STATS } from '../config/formStats.js';
import { bus } from '../core/eventBus.js';
import { CONST } from '../core/constants.js';

export default {
  id: 'basic',
  stage: 1,
  order: 1,
  name: FORM_STATS.basic.name,
  title: FORM_STATS.basic.title,
  description: FORM_STATS.basic.description,
  stats: FORM_STATS.basic,

  onEnter(ctx) {
    const { player } = ctx || {};
    player?.setForm?.('basic');
    bus.emit('form:visual_update', { formId: 'basic', stage: 1, auraColor: 0x00e5ff });
  },

  onExit(ctx) {
    // Cleanup basic-only states if any
  },

  onMeleeHit(ctx, info) {
    // Base form: standard hit, no lingering elemental infusion
    return info;
  },

  onDodge(ctx) {
    // Auto-kunai on dodge is locked until Stage 3
    return false;
  },

  canUseSuperArmorFinisher() {
    return false;
  },

  getKunaiMarkDuration() {
    return FORM_STATS.basic.kunaiMarkDuration;
  },

  getTeleportCost() {
    return CONST.ENERGY?.TELEPORT || 15;
  },

  update(dt, ctx) {
    // No per-frame passive needed in Basic
  }
};