// KAGE FLASH — Stage 1 Enemy: Dojo Disciple (1v1)
// Only martial arts + Agni Mouth Fire signature.

export default {
  id: 'dojo_disciple',
  kind: 'enemies',
  order: 1,
  name: 'Dojo Disciple',
  stage: 1,
  isBoss: false,
  maxHp: 1000,
  moveSpeed: 4.4,
  attackDamage: 26,
  attackRange: 2.4,
  attackCooldown: 1.5,
  color: 0x9b5de5,
  signatureAbilities: ['agni_mouth_fire'],
  aiProfile: 'martial_aggressive'
};