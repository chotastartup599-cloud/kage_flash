// KAGE FLASH — Stage 5B Enemy: Elemental Commander B (1v2)
// Signature: 2-Element Fusion + Vayu Air Vortex + Jal Beam.

export default {
  id: 'commander_b',
  kind: 'enemies',
  order: 6,
  name: 'Elemental Commander B',
  stage: 5,
  isBoss: false,
  maxHp: 650,
  moveSpeed: 4.5,
  attackDamage: 26,
  attackRange: 2.5,
  attackCooldown: 1.5,
  color: 0xff7b00,
  signatureAbilities: ['two_element_fusion', 'vayu_air_vortex', 'jal_water_beam'],
  aiProfile: 'mobile_tactical',
  defaultRole: 'flanker'
};