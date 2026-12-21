// KAGE FLASH — 6-Stage Shinobi Ladder Config & Unlock Rules

export const LADDER_STAGES = [
  {
    stage: 1,
    id: 'stage_1',
    title: 'DOJO DISCIPLE',
    mode: '1v1',
    enemies: ['dojo_disciple'],
    enemyHp: [1000],
    rewards: { unlock: 'basic_tutorial', description: 'Learn martial combos and Agni.' }
  },
  {
    stage: 2,
    id: 'stage_2',
    title: 'MIST ASSASSIN',
    mode: '1v1',
    enemies: ['mist_assassin'],
    enemyHp: [1000],
    rewards: { unlock: 'garuda', description: 'Garuda Eagle Seal unlocked.' }
  },
  {
    stage: 3,
    id: 'stage_3',
    title: 'TWIN SHADOW GUARDS',
    mode: '1v2',
    enemies: ['shadow_guard_a', 'shadow_guard_b'],
    enemyHp: [650, 650],
    rewards: { unlock: 'vyaghra_preset_c3', description: 'Vyaghra Seal + Preset C3 unlocked.' }
  },
  {
    stage: 4,
    id: 'stage_4',
    title: 'BLAZE BERSERKER',
    mode: '1v1',
    enemies: ['blaze_berserker'],
    enemyHp: [1000],
    rewards: { unlock: 'tejas_fusion', description: 'Tejas Sky Lightning & Fusion unlocked.' }
  },
  {
    stage: 5,
    id: 'stage_5',
    title: 'ELEMENTAL COMMANDERS',
    mode: '1v2',
    enemies: ['commander_a', 'commander_b'],
    enemyHp: [650, 650],
    rewards: { unlock: 'halilintar_blade', description: 'Halilintar Blade unlocked.' }
  },
  {
    stage: 6,
    id: 'stage_6',
    title: 'COPY-NINJA SOVEREIGN',
    mode: '1v1',
    enemies: ['copy_ninja_sovereign'],
    enemyHp: [1200],
    isBossStage: true,
    rewards: { unlock: 'great_rasgan', description: 'Great Rasgan + Sovereign Title unlocked!' }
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