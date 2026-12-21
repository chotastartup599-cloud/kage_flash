// KAGE FLASH — Stage 2 Enemy: Mist Assassin (1v1)
// Uses Kunai Yellow-Flash style teleport + Blade Slash + Jal Water Beam.

export default {
  id: 'mist_assassin',
  kind: 'enemies',
  order: 2,
  name: 'Mist Assassin',
  stage: 2,
  isBoss: false,
  maxHp: 1000,
  moveSpeed: 5.0,
  attackDamage: 28,
  attackRange: 2.6,
  attackCooldown: 1.35,
  color: 0x00b4d8,
  signatureAbilities: ['kunai_flash', 'blade_slash_combo', 'jal_water_beam'],
  aiProfile: 'mobile_tactical'
};