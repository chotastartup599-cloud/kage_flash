// KAGE FLASH — Global Constants
// Saare IDs, layers, arena dimensions, colors aur control action keys yahan lock hain.

export const CONST = {
  GAME: {
    TITLE: 'KAGE FLASH',
    SUBTITLE: 'Shinobi & Elemental Duel',
    VERSION: '1.0.0'
  },

  LAYERS: {
    GROUND: 1,
    DECALS: 2,
    CHARACTERS: 3,
    VFX: 4,
    UI: 5
  },

  ARENA: {
    WIDTH: 20,
    DEPTH: 8,
    FLOOR_Y: 0,
    BOUNDARY_X: 9.2,
    BOUNDARY_Z: 3.2,
    PLAYER_START_X: -4.2,
    ENEMY_START_X: 4.2,
    CLASH_CENTER_X: 0
  },

  CAMERA: {
    FOV_BASE: 48,
    FOV_CHARGE_MAX: 56,
    FOV_FINISHER: 40,
    DIST_BASE: 11.5,
    DIST_ZOOM_MIN: 7.5,
    DIST_ZOOM_MAX: 14.5,
    HEIGHT: 4.2,
    LOOK_AT_Y: 1.6,
    SIDE_OFFSET_Z: 0.6,
    FINISHER_TILT_DEG: 35
  },

  PHYSICS: {
    GRAVITY: 26,
    JUMP_SPEED: 9.5,
    MOVE_SPEED: 6.5,
    LIGHTNING_SPEED_MUL: 1.7,
    HEAVY_SPEED_MUL: 0.85,
    AIR_CONTROL: 0.65,
    GROUND_FRICTION: 12
  },

  COLORS: {
    BG_DARK: 0x05070a,
    FOG: 0x0d1418,
    GROUND: 0x16191e,
    RUNE_GOLD: 0xffd166,
    RIM_ORANGE: 0xff6b35,
    RIM_CYAN: 0x00f5d4,
    PLAYER_ACCENT: 0x00e5ff,
    ENEMY_ACCENT: 0xff3b5c,
    BOSS_ACCENT: 0x9b5de5,
    HP_RED: 0xff2a4c,
    HP_GHOST: 0xffe066,
    ENERGY_BLUE: 0x00b4d8,
    AWAKEN_GOLD: 0xffd166,
    SILHOUETTE_BG: 0x090314
  },

  ELEMENTS: {
    AGNI:    { id: 'agni',    name: 'Agni',    title: 'Fire',      color: 0xff6b35, color2: 0xffd166 },
    PRITHVI: { id: 'prithvi', name: 'Prithvi', title: 'Earth',     color: 0xc28e5c, color2: 0xe9c28f },
    JAL:     { id: 'jal',     name: 'Jal',     title: 'Water',     color: 0x00b4d8, color2: 0x90e0ef },
    VAYU:    { id: 'vayu',    name: 'Vayu',    title: 'Wind',      color: 0xa8dadc, color2: 0xffffff },
    TEJAS:   { id: 'tejas',   name: 'Tejas',   title: 'Lightning', color: 0xffe066, color2: 0xff4d6d }
  },

  ACTIONS: {
    MOVE_LEFT: 'left',
    MOVE_RIGHT: 'right',
    MOVE_UP: 'up',
    MOVE_DOWN: 'down',
    PUNCH: 'punch',
    KICK: 'kick',
    TELEPORT: 'teleport',
    ELEMENT: 'element',
    CLONE: 'clone',
    GREAT: 'great',
    PAUSE: 'pause',
    SWITCH_TARGET: 'switch_target'
  },

  EVENTS: {
    STATE_CHANGE: 'state:change',
    ROUND_START: 'round:start',
    ROUND_END: 'round:end',
    MATCH_END: 'match:end',
    HIT_LANDED: 'hit:landed',
    DAMAGE_DEALT: 'damage:dealt',
    PLAYER_DAMAGED: 'player:damaged',
    ENERGY_CHANGE: 'energy:change',
    AWAKEN_CHANGE: 'awaken:change',
    FORM_EVOLVE: 'form:evolve',
    ELEMENT_SWITCH: 'element:switch',
    GREAT_START: 'great:start',
    GREAT_STEP: 'great:step',
    GREAT_END: 'great:end',
    GREAT_QTE: 'great:qte',
    CLASH_START: 'clash:start',
    CLASH_END: 'clash:end',
    CLONE_SPAWN: 'clone:spawn',
    CLONE_SWAP: 'clone:swap',
    TELEPORT_FLASH: 'teleport:flash',
    KUNAI_THROW: 'kunai:throw',
    KUNAI_MARK: 'kunai:mark',
    AI_COPIED: 'ai:copied',
    AI_PARRY_SEAL: 'ai:parry_seal',
    COMBO_HIT: 'combo:hit',
    BOON_UNLOCK: 'unlock:skill',
    UI_CLICK: 'ui:click',
    SFX: 'sfx:play'
  },

  KEYS_PC: {
    KeyA: 'left',
    ArrowLeft: 'left',
    KeyD: 'right',
    ArrowRight: 'right',
    KeyW: 'up',
    ArrowUp: 'up',
    KeyS: 'down',
    ArrowDown: 'down',
    KeyJ: 'punch',
    KeyK: 'kick',
    KeyL: 'teleport',
    KeyU: 'element',
    KeyI: 'clone',
    KeyO: 'great',
    KeyE: 'great',
    KeyQ: 'clone',
    KeyR: 'teleport',
    Tab: 'switch_target',
    Escape: 'pause',
    KeyP: 'pause'
  }
};