// KAGE FLASH — Global Game State Machine
// boot -> title -> vs_loadout -> playing -> clash -> round_end -> match_end / dojo / combo_lab

import { bus } from './eventBus.js';
import { CONST } from './constants.js';

export const STATES = {
  BOOT: 'boot',
  TITLE: 'title',
  VS_LOADOUT: 'vs_loadout',
  PLAYING: 'playing',
  CLASH: 'clash',
  ROUND_END: 'round_end',
  MATCH_END: 'match_end',
  DOJO: 'dojo',
  COMBO_LAB: 'combo_lab',
  PAUSED: 'paused'
};

const VALID_TRANSITIONS = {
  boot: ['title'],
  title: ['vs_loadout', 'dojo', 'combo_lab'],
  vs_loadout: ['title', 'playing'],
  playing: ['clash', 'round_end', 'match_end', 'paused', 'title', 'dojo', 'combo_lab'],
  clash: ['playing', 'round_end', 'match_end'],
  round_end: ['playing', 'match_end', 'vs_loadout', 'title'],
  match_end: ['title', 'vs_loadout', 'dojo', 'combo_lab'],
  dojo: ['title', 'playing'],
  combo_lab: ['title', 'dojo'],
  paused: ['playing', 'title']
};

export class StateMachine {
  constructor() {
    this.current = STATES.BOOT;
    this.prev = null;
    this.payload = null;
    this.history = [];
    this.mode = '1v1';        // '1v1' | '1v2' | 'ladder' | 'dojo'
    this.matchContext = {};
  }

  canTransition(next) {
    const allowed = VALID_TRANSITIONS[this.current];
    return Array.isArray(allowed) && allowed.includes(next);
  }

  set(next, payload = null, force = false) {
    if (next === this.current) return false;
    if (!force && !this.canTransition(next)) {
      console.warn(`[StateMachine] Invalid transition: ${this.current} -> ${next}`);
      return false;
    }
    const prev = this.current;
    this.prev = prev;
    this.current = next;
    this.payload = payload;
    this.history.push({ from: prev, to: next, at: performance.now() });
    if (this.history.length > 50) this.history.shift();

    bus.emit(CONST.EVENTS.STATE_CHANGE, {
      state: next,
      prev,
      payload,
      mode: this.mode,
      context: this.matchContext
    });
    bus.emit(`state:${next}`, payload);
    return true;
  }

  is(...states) {
    return states.includes(this.current);
  }

  isPlaying() {
    return this.current === STATES.PLAYING || this.current === STATES.CLASH;
  }

  setMode(mode, context = {}) {
    this.mode = mode;
    this.matchContext = { ...this.matchContext, ...context };
  }

  resetMatchContext() {
    this.matchContext = {};
  }
}

export const stateMachine = new StateMachine();