// KAGE FLASH — Copy-Ninja Memory (LocalStorage)
// Saves player's used moves (3-slot deck) + habit tracking for counter-strategy.
// Enemy AI reads this via enemyBrain.

const KEY = 'kage_flash_copyninja_v1';
const MAX_DECK = 3;

const DEFAULT_DATA = () => ({
  deck: [],                    // up to 3 moved IDs (strings)
  playerMovesUsed: {},         // { moveId: count }
  habits: {
    blockRatio: 0,             // 0..1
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

  // Debounced save so rapid hits don't spam localStorage
  _markDirty() {
    this._dirty = true;
    if (this._flushTimer) return;
    this._flushTimer = setTimeout(() => {
      this._flushTimer = null;
      if (this._dirty) {
        this._dirty = false;
        this._save();
      }
    }, 1500);
  }

  // Learn move (player used it) — auto-updates deck with FIFO if >3
  learnMove(moveId) {
    if (!moveId) return;
    const used = this.data.playerMovesUsed;
    used[moveId] = (used[moveId] || 0) + 1;

    // Check if player uses this move often -> prioritize it
    const deck = this.data.deck;
    if (!deck.includes(moveId)) {
      if (deck.length >= MAX_DECK) {
        // Evict oldest by count
        deck.shift();
      }
      deck.push(moveId);
    } else if (used[moveId] >= 3) {
      // Frequently used -> bump to front
      const idx = deck.indexOf(moveId);
      if (idx > 0) {
        deck.splice(idx, 1);
        deck.unshift(moveId);
      }
    }
    this.data.lastUpdated = Date.now();
    this._markDirty();
  }

  recordAction(actionType) {
    const h = this.data.habits;
    h.totalActions = (h.totalActions || 0) + 1;
    if (actionType === 'block') {
      // rolling average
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

  getHabits() {
    return { ...this.data.habits };
  }

  getMostUsedMoves(limit = 3) {
    const entries = Object.entries(this.data.playerMovesUsed || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit);
    return entries.map(([id, count]) => ({ id, count }));
  }

  // Enemy counter-strategy recommendation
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