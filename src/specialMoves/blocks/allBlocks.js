// KAGE FLASH — All 24 GREAT Combo Blocks (Auto-registered into kind: 'blocks')
// 4 Slots: mobility (6) -> melee (6) -> animal (5 incl none) -> finisher (7)
// Energy costs & damage exactly as per locked balance GDD.

export default [
  // ================= SLOT 1: MOBILITY / ANIME OPENER =================
  {
    id: 'teleport_behind', slot: 'mobility', order: 1,
    name: 'Teleport Behind', desc: 'Yellow flash behind enemy + 0.4s back-stun.',
    energyCost: 15, damage: 10, color: 0xffd166, element: 'tejas', fxType: 'teleport', heavy: false
  },
  {
    id: 'kunai_flash', slot: 'mobility', order: 2,
    name: 'Kunai Yellow-Flash', desc: 'Throw 3-pronged kunai and flash-teleport with X-slash.',
    energyCost: 10, damage: 20, color: 0xffd166, element: 'tejas', fxType: 'teleport', heavy: false
  },
  {
    id: 'shadow_step', slot: 'mobility', order: 3,
    name: 'Shadow Step', desc: 'Dash through enemy with smoke afterimage & i-frames.',
    energyCost: 10, damage: 15, color: 0x4cc9f0, element: 'vayu', fxType: 'dash', heavy: false
  },
  {
    id: 'air_launch', slot: 'mobility', order: 4,
    name: 'Air Launch', desc: 'Rising upper-kick that launches enemy 2.5m into the air.',
    energyCost: 15, damage: 25, color: 0xa8dadc, element: 'vayu', fxType: 'launch', heavy: true, launch: 2.4
  },
  {
    id: 'clone_swap', slot: 'mobility', order: 5,
    name: 'Clone Swap (Kawarimi)', desc: 'Decoy log puff + dive attack from above.',
    energyCost: 15, damage: 15, color: 0x9b5de5, element: 'tejas', fxType: 'swap', heavy: false
  },
  {
    id: 'double_clone_pincer', slot: 'mobility', order: 6,
    name: 'Double Clone Pincer', desc: '2 elemental clones clamp enemy from both sides.',
    energyCost: 25, damage: 35, color: 0x9b5de5, element: 'tejas', fxType: 'clone', heavy: true
  },

  // ================= SLOT 2: NORMAL MELEE BRIDGE =================
  {
    id: 'punch_string', slot: 'melee', order: 1,
    name: '3-Hit Punch String', desc: 'Jab -> Cross -> Solar-plexus palm strike.',
    energyCost: 5, damage: 35, color: 0xffffff, element: 'tejas', fxType: 'melee', heavy: false
  },
  {
    id: 'roundhouse_kick', slot: 'melee', order: 2,
    name: 'Roundhouse Kick', desc: '360° high kick that breaks guard.',
    energyCost: 5, damage: 40, color: 0x00e5ff, element: 'tejas', fxType: 'melee', heavy: true, guardBreak: true
  },
  {
    id: 'uppercut_launcher', slot: 'melee', order: 3,
    name: 'Uppercut Launcher', desc: 'Glowing fist uppercut sending enemy skyward.',
    energyCost: 10, damage: 45, color: 0xffd166, element: 'tejas', fxType: 'launch', heavy: true, launch: 2.4
  },
  {
    id: 'low_sweep', slot: 'melee', order: 4,
    name: 'Low Sweep', desc: 'Slide sweep dropping enemy to knees.',
    energyCost: 5, damage: 30, color: 0xc28e5c, element: 'prithvi', fxType: 'melee', heavy: true, stagger: 0.6
  },
  {
    id: 'air_juggle_kicks', slot: 'melee', order: 5,
    name: 'Air Juggle Kicks', desc: '3 rapid bicycle kicks keeping enemy suspended.',
    energyCost: 10, damage: 50, color: 0xa8dadc, element: 'vayu', fxType: 'melee', heavy: true
  },
  {
    id: 'blade_slash_combo', slot: 'melee', order: 6,
    name: 'Blade Slash Combo', desc: 'Two diagonal neon X-slashes with ribbon trail.',
    energyCost: 10, damage: 55, color: 0x00f5d4, element: 'tejas', fxType: 'slash', heavy: true
  },

  // ================= SLOT 3: ANIMAL SUMMON =================
  {
    id: 'animal_none', slot: 'animal', order: 1,
    name: 'None (Pure Martial)', desc: 'Skip animal summon for fastest combo flow.',
    energyCost: 0, damage: 0, color: 0xffffff, element: 'tejas', fxType: 'none', animalId: 'none', heavy: false
  },
  {
    id: 'naag', slot: 'animal', order: 2,
    name: 'Naag (Snake Bind)', desc: '2 vipers freeze enemy 1.2s + poison DOT.',
    energyCost: 15, damage: 45, color: 0x7a2cff, element: 'prithvi', fxType: 'animal', animalId: 'naag', heavy: true
  },
  {
    id: 'simha', slot: 'animal', order: 3,
    name: 'Simha (Lion Roar)', desc: 'Golden fire lion roar — guard break + 4m pushback.',
    energyCost: 20, damage: 65, color: 0xff8c1a, element: 'agni', fxType: 'animal', animalId: 'simha', heavy: true
  },
  {
    id: 'garuda', slot: 'animal', order: 4,
    name: 'Garuda (Eagle Dive)', desc: 'Electric eagle lifts 3.5m then slams down.',
    energyCost: 20, damage: 70, color: 0x00f5d4, element: 'tejas', fxType: 'animal', animalId: 'garuda', heavy: true
  },
  {
    id: 'vyaghra', slot: 'animal', order: 5,
    name: 'Vyaghra (Tiger Rush)', desc: 'White-lightning tiger 3x Z-slash hitting all in 1v2.',
    energyCost: 20, damage: 75, color: 0xe8ffff, element: 'vayu', fxType: 'animal', animalId: 'vyaghra', heavy: true
  },

  // ================= SLOT 4: ELEMENTAL / ULTIMATE FINISHERS =================
  {
    id: 'agni_mouth_fire', slot: 'finisher', order: 1,
    name: 'Agni Mouth Fire', desc: 'Massive fire-dragon flamethrower cone (5.5m).',
    energyCost: 20, damage: 95, color: 0xff6b35, element: 'agni', fxType: 'finisher', heavy: true
  },
  {
    id: 'prithvi_gorilla_hands', slot: 'finisher', order: 2,
    name: 'Prithvi Gorilla Hands', desc: '2 giant rock fists rise & clap enemy.',
    energyCost: 25, damage: 115, color: 0xc28e5c, element: 'prithvi', fxType: 'finisher', heavy: true
  },
  {
    id: 'jal_water_beam', slot: 'finisher', order: 3,
    name: 'Jal Water Beam', desc: 'Piercing 10m high-pressure water laser (1v2 pierce).',
    energyCost: 20, damage: 100, color: 0x00b4d8, element: 'jal', fxType: 'finisher', heavy: true
  },
  {
    id: 'vayu_air_vortex', slot: 'finisher', order: 4,
    name: 'Vayu Air Vortex', desc: 'Suction tornado pulling & lifting enemies.',
    energyCost: 20, damage: 95, color: 0xa8dadc, element: 'vayu', fxType: 'finisher', heavy: true
  },
  {
    id: 'tejas_sky_lightning', slot: 'finisher', order: 5,
    name: 'Tejas Sky Lightning', desc: '3 red-yellow sky bolts strike 4m area.',
    energyCost: 25, damage: 125, color: 0xffe066, element: 'tejas', fxType: 'finisher', heavy: true, crit: true
  },
  {
    id: 'two_element_fusion', slot: 'finisher', order: 6,
    name: '2-Element Fusion', desc: 'Fire + Lightning dome explosion hitting all enemies.',
    energyCost: 35, damage: 165, color: 0xff9f1c, element: 'agni', fxType: 'fusion', heavy: true, crit: true
  },
  {
    id: 'great_rasgan', slot: 'finisher', order: 7,
    name: 'Great Rasgan', desc: 'Yellow Flash back-hit giant chakra sphere + 0.25s slow-mo.',
    energyCost: 40, damage: 190, color: 0x00e5ff, element: 'tejas', fxType: 'rasgan', heavy: true, crit: true
  }
];