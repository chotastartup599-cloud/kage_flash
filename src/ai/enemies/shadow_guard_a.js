// KAGE FLASH — Stage 3A Enemy: Shadow Guard A (1v2 Attacker)
// Signature: Shadow Step + Naag Snake Bind.

export default {
  id: 'shadow_guard_a',
  kind: 'enemies',
  order: 3,
  name: 'Shadow Guard A',
  stage: 3,
  isBoss: false,
  maxHp: 650,
  moveSpeed: 4.8,
  attackDamage: 24,
  attackRange: 2.4,
  attackCooldown: 1.45,
  color: 0x9b5de5,
  signatureAbilities: ['shadow_step', 'naag'],
  aiProfile: 'mobile_tactical',
  defaultRole: 'attacker'
};