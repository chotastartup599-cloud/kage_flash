// KAGE FLASH — Stage 4 Enemy: Blaze Berserker (1v1)
// Uses Advanced Form vibes — Simha Lion Roar + Prithvi Gorilla Hands + aggressive combos.

export default {
  id: 'blaze_berserker',
  kind: 'enemies',
  order: 4,
  name: 'Blaze Berserker',
  stage: 4,
  isBoss: false,
  maxHp: 1000,
  moveSpeed: 4.2,
  attackDamage: 34,
  attackRange: 2.8,
  attackCooldown: 1.25,
  color: 0xff6b35,
  signatureAbilities: ['simha', 'prithvi_gorilla_hands'],
  aiProfile: 'heavy_pressure'
};