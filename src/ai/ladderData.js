// src/ai/ladderData.js
// KAGE FLASH — 5 Curated Hardcore Boss Challenges (Zero Filler Stages)
// Stage 1: Crimson Shadow Assassin | Stage 2: Twin Phantom Ambush (1v2) | Stage 3: Five-Element Sage
// Stage 4: Mythic Beast Tamer | Stage 5: Sovereign God-King Boss (3600 HP, Dark Rasgan, 3 Clones)

export const LADDER_STAGES = [
  {
    stage: 1,
    id: 'stage_1_assassin',
    title: 'CRIMSON SHADOW ASSASSIN',
    mode: '1v1',
    enemies: ['crimson_assassin'],
    enemyHp: [2400],
    rewards: { unlock: 'yellow_flash_counter', description: 'Fast teleport counters & blade combos mastered.' }
  },
  {
    stage: 2,
    id: 'stage_2_twin_phantom',
    title: 'TWIN PHANTOM AMBUSH',
    mode: '1v2',
    enemies: ['phantom_guard_a', 'phantom_guard_b'],
    enemyHp: [2200, 2200],
    rewards: { unlock: 'vyaghra_preset_c3', description: 'Coordinated dual-enemy pressure conquered.' }
  },
  {
    stage: 3,
    id: 'stage_3_element_sage',
    title: 'FIVE-ELEMENT SAGE',
    mode: '1v1',
    enemies: ['five_element_sage'],
    enemyHp: [2800],
    rewards: { unlock: 'element_fusion', description: 'Agni, Jal, Vayu, Prithvi, Tejas & Fusions unlocked.' }
  },
  {
    stage: 4,
    id: 'stage_4_beast_tamer',
    title: 'MYTHIC BEAST TAMER',
    mode: '1v1',
    enemies: ['mythic_beast_tamer'],
    enemyHp: [3000],
    rewards: { unlock: 'mythic_beasts', description: 'Garuda, Naag, Simha, Vyaghra + 2 Shadow Clones.' }
  },
  {
    stage: 5,
    id: 'stage_5_god_king',
    title: 'SOVEREIGN GOD-KING BOSS',
    mode: '1v1',
    enemies: ['boss_sovereign'],
    enemyHp: [3600],
    isBossStage: true,
    rewards: { unlock: 'great_rasgan', description: 'Ultimate Form, Dark Great Rasgan & 3 Clones defeated!' }
  }
];

export function getStageById(stageNum) {
  return LADDER_STAGES.find((s) => s.stage === stageNum) || LADDER_STAGES[0];
}

export function createMatchConfigFromStage(stageNum) {
  const s = getStageById(stageNum);
  return {
    mode: s.mode,
    enemies: s.enemies,
    enemyHp: s.enemyHp,
    title: s.title,
    isBossStage: !!s.isBossStage,
    rewards: s.rewards
  };
}

export default { LADDER_STAGES, getStageById, createMatchConfigFromStage };
