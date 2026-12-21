// KAGE FLASH — 3-Step Permanent Form Evolution Data
// Base -> Advanced -> Ultimate (Match ke andar permanent carry-over, naye match pe reset).

export const FORM_ORDER = ['basic', 'advanced', 'ultimate'];

export const FORM_STATS = {
  basic: {
    id: 'basic',
    stage: 1,
    name: 'Tactical Ninja',
    title: 'STAGE 1 — BASIC',
    speedMul: 1.0,
    damageMul: 1.0,
    energyRegenMul: 1.0,
    cooldownMul: 1.0,
    teleportCostOverride: null,
    maxComboHits: 4,
    airDashUnlocked: false,
    autoKunaiOnDodge: false,
    superArmorFinisher: false,
    mirrorCloneAssist: false,
    chipDamageResist: 0,
    rankSAoeBonus: 0,
    elementalInfusionTime: 0,
    kunaiMarkDuration: 8.0,
    greatCharges: 1,
    auraColor: 0x00e5ff,
    bladeColor: 0x00e5ff,
    cloakVisible: false,
    description: 'Base ninja form. 4-hit combo, tactical Kunai marks and standard Yellow Flash.'
  },

  advanced: {
    id: 'advanced',
    stage: 2,
    name: 'Elemental Resonator',
    title: 'STAGE 2 — ADVANCED',
    speedMul: 1.15,
    damageMul: 1.15,
    energyRegenMul: 1.15,
    cooldownMul: 0.90,
    teleportCostOverride: 10,
    maxComboHits: 5,
    airDashUnlocked: true,
    autoKunaiOnDodge: false,
    superArmorFinisher: false,
    mirrorCloneAssist: false,
    chipDamageResist: 0.35,
    rankSAoeBonus: 0,
    elementalInfusionTime: 5.0,
    kunaiMarkDuration: 10.0,
    greatCharges: 2,
    auraColor: 0xff8c42,
    bladeColor: 0x00f5d4,
    cloakVisible: false,
    description: 'Energy blade awakens. +15% stats, 5-hit combo, Air Dash, and Elemental Infusion on weapon.'
  },

  ultimate: {
    id: 'ultimate',
    stage: 3,
    name: 'Sage / Sovereign Mode',
    title: 'STAGE 3 — ULTIMATE',
    speedMul: 1.30,
    damageMul: 1.30,
    energyRegenMul: 1.40,
    cooldownMul: 0.80,
    teleportCostOverride: 10,
    maxComboHits: 6,
    airDashUnlocked: true,
    autoKunaiOnDodge: true,
    superArmorFinisher: true,
    mirrorCloneAssist: true,
    chipDamageResist: 0.60,
    rankSAoeBonus: 0.20,
    elementalInfusionTime: 8.0,
    kunaiMarkDuration: 12.0,
    greatCharges: 2,
    auraColor: 0xffd166,
    bladeColor: 0xffd166,
    cloakVisible: true,
    description: 'Golden Chakra Cloak, Twin Energy Blades, Mirror Clone Assist, Auto-Kunai on Dodge and +30% stats.'
  }
};

export function getFormData(formId) {
  return FORM_STATS[formId] || FORM_STATS.basic;
}

export function getNextFormId(currentFormId) {
  const idx = FORM_ORDER.indexOf(currentFormId);
  if (idx < 0 || idx >= FORM_ORDER.length - 1) return null;
  return FORM_ORDER[idx + 1];
}