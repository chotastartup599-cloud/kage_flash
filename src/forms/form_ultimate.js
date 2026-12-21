// KAGE FLASH — Stage 3 Form: ULTIMATE (Sage / Sovereign Mode)
// +30% stats, Golden Chakra Cloak, Twin Blades, 6-Hit Omni-Combo,
// Auto-Kunai on Dodge, Super-Armor on Finisher, +5 Energy regen/sec,
// Golden Mirror Clone Assist on 4-hit combo, Rank S +20% AOE.

import { FORM_STATS } from '../config/formStats.js';
import { bus } from '../core/eventBus.js';
import { CONST } from '../core/constants.js';

export default {
  id: 'ultimate',
  stage: 3,
  order: 3,
  name: FORM_STATS.ultimate.name,
  title: FORM_STATS.ultimate.title,
  description: FORM_STATS.ultimate.description,
  stats: FORM_STATS.ultimate,

  _mirrorAssistCd: 0,
  _mirrorQueue: 0,

  onEnter(ctx) {
    const { player } = ctx || {};
    player?.setForm?.('ultimate', 0xffd166);
    this._mirrorAssistCd = 0;
    this._mirrorQueue = 0;

    bus.emit('form:visual_update', { formId: 'ultimate', stage: 3, auraColor: 0xffd166 });
    bus.emit('silhouette:pulse', { seconds: 4.5 });
    bus.emit('camera:finisher', { duration: 1.2, tiltDeg: 18 });
    bus.emit('sfx:play', { id: 'ultimate_awaken' });
    bus.emit('banner:show', { title: 'SOVEREIGN MODE', sub: 'STAGE 3 — ULTIMATE', ms: 1600 });
  },

  onMeleeHit(ctx, info) {
    // 6-hit omni-combo + Mirror Clone Assist every 4 hits
    if (this._mirrorAssistCd <= 0) {
      this._mirrorQueue = (this._mirrorQueue || 0) + 1;
      if (this._mirrorQueue >= 4) {
        this._mirrorQueue = 0;
        this._mirrorAssistCd = 1.2;
        bus.emit('form:mirror_clone_assist', {
          target: info?.target || ctx?.target,
          position: ctx?.player?.position?.clone?.() || null,
          damage: (info?.damage || 30) * 0.45,
          element: info?.element || 'tejas'
        });
      }
    }
    return {
      ...info,
      extendedCombo: true,
      omniCombo: true,
      superArmor: true
    };
  },

  onDodge(ctx) {
    // Auto-Kunai on Dodge
    bus.emit('form:auto_kunai_dodge', {
      position: ctx?.player?.position?.clone?.() || null,
      target: ctx?.target || null
    });
    return { airDashUnlocked: true, autoKunai: true };
  },

  canUseSuperArmorFinisher() {
    return true;
  },

  getKunaiMarkDuration() {
    return FORM_STATS.ultimate.kunaiMarkDuration;
  },

  getTeleportCost() {
    return FORM_STATS.ultimate.teleportCostOverride ?? 10;
  },

  getRankSAoeMultiplier() {
    return 1 + (FORM_STATS.ultimate.rankSAoeBonus || 0.2);
  },

  update(dt, ctx) {
    if (this._mirrorAssistCd > 0) {
      this._mirrorAssistCd = Math.max(0, this._mirrorAssistCd - dt);
    }
  }
};