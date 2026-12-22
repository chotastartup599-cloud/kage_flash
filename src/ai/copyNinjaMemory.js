// KAGE FLASH — Copy-Ninja Memory (LocalStorage)
// Saves player's used moves into a 3-slot adaptive deck + tracks combat habits
// so enemy AI can execute copied moves and counter-strategies.

const KEY = 'kage_flash_copyninja_v1';
const MAX_DECK = 3;

const DEFAULT_DATA = () => ({
  deck: [],
  playerMovesUsed: {},
  habits: {
    blockRatio: 0,
    teleportCount: 0,
    airAttackCount: 0,
    totalActions: 0
  },
  lastUpdated: 0
});

class CopyNinjaMemory {
  constructor() {
    this.data = this._load();
    this._dirty = false;
    this._flushTimer = null;
  }

  _load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return { ...DEFAULT_DATA(), ...parsed };
      }
    } catch (_) {}
    return DEFAULT_DATA();
  }

  _save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch (_) {}
  }

  _markDirty() {
    this._dirty = true;
    if (this._flushTimer) return;
    this._flushTimer = setTimeout(() => {
      this._flushTimer = null;
      if (this._dirty) {
        this._dirty = false;
        this._save();
      }
    }, 900);
  }

  // Learn move — updates 3-slot deck & returns { learnedNew, deck }
  learnMove(moveId) {
    if (!moveId || typeof moveId !== 'string') return { learnedNew: false, deck: this.getDeck() };
    const cleanId = moveId.trim().toLowerCase();
    const used = this.data.playerMovesUsed;
    used[cleanId] = (used[cleanId] || 0) + 1;

    const deck = this.data.deck;
    let learnedNew = false;

    if (!deck.includes(cleanId)) {
      if (deck.length >= MAX_DECK) deck.shift();
      deck.push(cleanId);
      learnedNew = true;
      this._save(); // Save immediately when a brand-new move enters the 3-slot deck
    } else if (used[cleanId] >= 3) {
      const idx = deck.indexOf(cleanId);
      if (idx > 0) {
        deck.splice(idx, 1);
        deck.unshift(cleanId);
      }
    }

    this.data.lastUpdated = Date.now();
    this._markDirty();
    return { learnedNew, deck: this.getDeck() };
  }

  recordAction(actionType) {
    const h = this.data.habits;
    h.totalActions = (h.totalActions || 0) + 1;
    if (actionType === 'block') {
      h.blockRatio = h.blockRatio * 0.85 + 1 * 0.15;
    } else if (actionType === 'attack') {
      h.blockRatio = h.blockRatio * 0.85;
    }
    if (actionType === 'teleport') h.teleportCount = (h.teleportCount || 0) + 1;
    if (actionType === 'air_attack') h.airAttackCount = (h.airAttackCount || 0) + 1;
    this._markDirty();
  }

  getDeck() {
    return this.data.deck.slice();
  }

  hasCopied(moveId) {
    return this.data.deck.includes((moveId || '').toLowerCase());
  }

  getLatestCopiedMove() {
    return this.data.deck.length ? this.data.deck[this.data.deck.length - 1] : null;
  }

  getHabits() {
    return { ...this.data.habits };
  }

  getMostUsedMoves(limit = 3) {
    const entries = Object.entries(this.data.playerMovesUsed || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit);
    return entries.map(([id, count]) => ({ id, count }));
  }

  recommendCounter() {
    const h = this.data.habits;
    const out = [];
    if (h.blockRatio >= 0.55) out.push('guard_break');
    if ((h.teleportCount || 0) >= 6) out.push('punish_behind');
    if ((h.airAttackCount || 0) >= 5) out.push('anti_air');
    return out;
  }

  clearAll() {
    this.data = DEFAULT_DATA();
    this._save();
  }
}

export const copyNinjaMemory = new CopyNinjaMemory();