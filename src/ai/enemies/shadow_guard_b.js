// KAGE FLASH — Stage 3B Enemy: Shadow Guard B (1v2 Flanker)
// Signature: Kunai Throw + Vayu Air Vortex.

export default {
  id: 'shadow_guard_b',
  kind: 'enemies',
  order: 4,
  name: 'Shadow Guard B',
  stage: 3,
  isBoss: false,
  maxHp: 650,
  moveSpeed: 5.2,
  attackDamage: 22,
  attackRange: 2.2,
  attackCooldown: 1.6,
  color: 0x4cc9f0,
  signatureAbilities: ['kunai_flash', 'vayu_air_vortex'],
  aiProfile: 'ranged_flanker',
  defaultRole: 'flanker'
};