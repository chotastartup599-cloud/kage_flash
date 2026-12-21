// KAGE FLASH — Combat Balance & Match Rules Data
// Saare numbers yahan hain taaki gameplay tweak karne ke liye logic files na chhedni pade.

export const COMBAT_BALANCE = {
  MATCH: {
    MODES: {
      DUEL_1V1: { id: '1v1', enemies: 1, playerHp: 1000, enemyHp: [1000], energyGainMul: 1.0, bestOf: 3, timerSec: 99 },
      DUEL_1V2: { id: '1v2', enemies: 2, playerHp: 1000, enemyHp: [650, 650], bossMixHp: [800, 550], energyGainMul: 1.25, bestOf: 3, timerSec: 99 }
    },
    BEST_OF: 3,
    ROUND_TIMER: 99,
    ROUND_INTRO_TIME: 2.2,
    ROUND_END_DELAY: 2.4,
    VS_SCREEN_TIME: 2.5
  },

  HEALTH: {
    MAX_HP: 1000,
    HP_1V2_ENEMY: 650,
    GHOST_TRAIL_SPEED: 0.35,       // fraction per second after delay
    GHOST_TRAIL_DELAY: 0.35,
    LOW_HP_THRESHOLD: 0.4,         // 40% -> Awakening comeback boost
    LOW_HP_AWAKEN_BOOST: 25,
    CHIP_DAMAGE_MUL: 0.85,         // Stage 2 reduces chip damage
    SUPER_ARMOR_THRESHOLD: 0.5     // Stage 3 ignores small hits during finisher
  },

  ENERGY: {
    MAX: 100,
    BAR_COUNT: 4,
    GAIN_ON_HIT: 8,
    GAIN_ON_COMBO_FULL: 35,
    GAIN_ON_PARRY: 15,
    GAIN_ON_DAMAGE_TAKEN: 5,
    PASSIVE_REGEN: 2,              // per second
    ULTIMATE_REGEN_STAGE3: 5,      // per second in Ultimate form
    COSTS: {
      KUNAI_THROW: 0,
      TELEPORT: 15,
      TELEPORT_ADVANCED: 10,
      ELEMENT_SWITCH: 10,
      SHADOW_CLONE: 15,
      KAWARIMI_SWAP: 15,
      DOUBLE_CLONE_PINCER: 25,
      ANIMAL_NAAG: 15,
      ANIMAL_SIMHA: 20,
      ANIMAL_GARUDA: 20,
      ANIMAL_VYAGHRA: 20,
      FINISHER_AGNI: 20,
      FINISHER_PRITHVI: 25,
      FINISHER_JAL: 20,
      FINISHER_VAYU: 20,
      FINISHER_TEJAS: 25,
      FINISHER_FUSION: 35,
      FINISHER_RASGAN: 40,
      TRIPLE_SPLIT_MANUAL: 100
    }
  },

  DAMAGE: {
    NORMAL_MIN: 25,
    NORMAL_MAX: 35,
    COMBO_FINISHER_MIN: 80,
    COMBO_FINISHER_MAX: 110,
    RASGAN_IMPACT: 190,
    RASGAN_AOE: 220,
    ELEMENTAL_FINISHER_MIN: 95,
    ELEMENTAL_FINISHER_MAX: 165,
    TRIPLE_SPLIT_ULTIMATE: 300,
    CLASH_WINNER_MUL: 1.5,
    CLASH_LOSER_MUL: 0.5,
    AI_COPIED_DAMAGE_MUL: 0.9,     // Enemy uses copied move at 90% potency
    CRIT_MUL: 1.35,
    CRIT_CHANCE: 0.08
  },

  HIT_STOP: {
    NORMAL_DURATION: 0.04,
    NORMAL_SCALE: 0.08,
    FINISHER_DURATION: 0.18,
    FINISHER_SCALE: 0.12,
    RASGAN_DURATION: 0.25,
    RASGAN_SCALE: 0.10,
    CLASH_DURATION: 1.5,
    CLASH_SCALE: 0.25
  },

  COMBO_TIMING: {
    HIT1: { startup: 0.12, active: 0.10, recovery: 0.25, bufferStart: 0.15, bufferEnd: 0.55 },
    HIT2: { startup: 0.14, active: 0.10, recovery: 0.25, bufferStart: 0.18, bufferEnd: 0.58 },
    HIT3: { startup: 0.15, active: 0.12, recovery: 0.28, bufferStart: 0.20, bufferEnd: 0.60 },
    HIT4: { startup: 0.18, active: 0.14, recovery: 0.38, bufferStart: 0.22, bufferEnd: 0.65 },
    CROSS_FADE: 0.10,
    COMBO_RESET_TIME: 1.25,
    PARRY_WINDOW: 0.16,
    I_FRAME_DEFAULT: 0.30
  },

  GREAT_COMBO: {
    MAX_PRESETS: 3,
    SLOT_COUNT: 4,
    RANKS: [
      { id: 'B', minCost: 40, maxCost: 55, color: '#00b4d8', label: 'RANK B' },
      { id: 'A', minCost: 60, maxCost: 80, color: '#ffd166', label: 'RANK A' },
      { id: 'S', minCost: 85, maxCost: 100, color: '#c77dff', label: 'RANK S' }
    ],
    MIN_COST: 40,
    MAX_COST: 100,
    START_GATE_TIME: 8.0,          // seconds into round
    START_GATE_HITS: 6,            // OR hits landed
    BASE_CHARGES: 1,
    EVOLVED_EXTRA_CHARGE: 1,       // Max 2 total after form change
    SUPER_ARMOR_DURING_EXECUTION: true,
    AUTO_GAP_CLOSE: true,
    OPPONENT_ENERGY_DRAIN_PCT: 0.35, // 35% enemy energy drained
    OPPONENT_AWAKEN_DRAIN: 25,
    OPPONENT_STAGGER_TIME: 1.0,
    SYNERGY_REFUND: 15,
    QTE_WINDOW: 0.28,
    QTE_DAMAGE_BOOST: 0.15,
    QTE_ENERGY_REFUND: 10
  },

  CLASH: {
    METER_TIME: 1.5,
    TAP_COUNT_NEEDED: 14,
    WINNER_AWAKEN_BOOST: 25,
    COOLDOWN_AFTER_CLASH: 4.0
  },

  AI: {
    MEMORY_SLOTS: 3,
    COPY_DELAY_SEC: 5.0,           // 5s in-match or next match
    PRACTICE_TRAIN_DEFAULT: false,
    HABIT_BLOCK_THRESHOLD: 0.70,   // 70% block -> guard break
    HABIT_TELEPORT_SPAM: 3,        // 3x in short window -> counter
    COUNTER_PUNISH_CHANCE: 0.75,
    PERFECT_PARRY_ENERGY_REWARD: 30,
    TOKEN_1V2_SWITCH_DELAY: 2.8
  },

  FORMS: {
    AWAKENING_MAX: 100,
    GAIN_ON_FINISHER: 15,
    GAIN_ON_PARRY: 12,
    GAIN_LOW_HP: 25,
    CARRY_OVER_ROUNDS: true,
    RESET_ON_NEW_MATCH: true
  },

  ANIMALS: {
    NAAG:    { id: 'naag',    energy: 15, damage: 45, freeze: 1.2, radius: 3.5, order: 1 },
    SIMHA:   { id: 'simha',   energy: 20, damage: 65, push: 4.0,   radius: 5.0, guardBreak: true, order: 2 },
    GARUDA:  { id: 'garuda',  energy: 20, damage: 70, lift: 3.5,   slamRadius: 3.0, order: 3 },
    VYAGHRA: { id: 'vyaghra', energy: 20, damage: 75, hits: 3,     range: 6.0, aoe: true, order: 4 }
  },

  ELEMENTS_LIST: ['agni', 'prithvi', 'jal', 'vayu', 'tejas'],

  SYNERGIES: [
    { animal: 'naag',    elements: ['agni', 'tejas'],        label: 'SERPENT INFERNO' },
    { animal: 'simha',   elements: ['prithvi', 'agni'],      label: 'MAGMA LION' },
    { animal: 'garuda',  elements: ['tejas', 'vayu'],        label: 'STORM EAGLE' },
    { animal: 'vyaghra', elements: ['vayu', 'tejas'],        label: 'LIGHTNING TIGER' }
  ]
};