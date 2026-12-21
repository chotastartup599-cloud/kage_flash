// KAGE FLASH — Stage 5A Enemy: Elemental Commander A (1v2)
// Signature: Tejas Sky Lightning + Blade Slash.

export default {
  id: 'commander_a',
  kind: 'enemies',
  order: 5,
  name: 'Elemental Commander A',
  stage: 5,
  isBoss: false,
  maxHp: 650,
  moveSpeed: 4.9,
  attackDamage: 28,
  attackRange: 2.6,
  attackCooldown: 1.35,
  color: 0xffe066,
  signatureAbilities: ['tejas_sky_lightning', 'blade_slash_combo'],
  aiProfile: 'heavy_pressure',
  defaultRole: 'attacker'
};