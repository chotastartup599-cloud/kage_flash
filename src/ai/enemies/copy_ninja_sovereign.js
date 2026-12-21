// KAGE FLASH — Stage 6 Final Boss: Copy-Ninja Sovereign
// Uses player's localStorage copied moves + Great Rasgan (Dark) + Phase 2 at 50% HP (Summons 2 clones, Stage 3).

export default {
  id: 'copy_ninja_sovereign',
  kind: 'enemies',
  order: 10,
  name: 'Copy-Ninja Sovereign',
  stage: 6,
  isBoss: true,
  maxHp: 1200,
  moveSpeed: 4.8,
  attackDamage: 32,
  attackRange: 2.8,
  attackCooldown: 1.25,
  color: 0x9b5de5,
  signatureAbilities: ['great_rasgan', 'tejas_sky_lightning', 'prithvi_gorilla_hands'],
  aiProfile: 'boss_copy_ninja',
  phase2HpThreshold: 0.5,
  phase2Form: 'ultimate',
  alwaysEnabledUltimates: ['great_rasgan'],
  hasKawarimiEscape: true,
  kawarimiCooldown: 15
};