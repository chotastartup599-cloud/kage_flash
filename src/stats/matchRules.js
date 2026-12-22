// KAGE FLASH — Match & Round Rules Manager
// Best-of-3 enforcement: Match ends ONLY at 2 round wins (roundWins >= 2).
// Properly transitions Round 2 (1-1 tie) -> Round 3 (FINAL ROUND), resets HP to 1000
// & fighter positions while preserving Form Evolution carry-over, and skips KO in DOJO mode.

import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';

export class MatchRules {
  constructor() {
    this.mode = '1v1';
    this.config = COMBAT_BALANCE.MATCH.MODES.DUEL_1V1;
    this.round = 1;
    this.roundWins = { player: 0, enemy: 0 };
    this.roundTimer = COMBAT_BALANCE.MATCH.ROUND_TIMER;
    this.roundActive = false;
    this.roundIntroTimer = 0;
    this.roundEndTimer = 0;
    this.matchEnded = false;
    this.lastRoundWinner = null;
    this.totalRounds = 3;
    this._initialized = false;
    this._unsubs = [];
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;
    this._unsubs.push(bus.on(CONST.EVENTS.STATE_CHANGE, ({ state, payload }) => {
      if (state === STATES.PLAYING && payload?.startMatch) {
        this.startMatch(payload.mode || '1v1');
      }
    }));
    this._unsubs.push(bus.on('player:ko', () => this.handleKO('enemy')));
    this._unsubs.push(bus.on('enemy:all_ko', () => this.handleKO('player')));
  }

  _isDojoMode() {
    return stateMachine.current === STATES.DOJO || this.mode === 'dojo';
  }

  startMatch(mode = '1v1', opts = {}) {
    this.mode = mode === '1v2' ? '1v2' : '1v1';
    this.config = COMBAT_BALANCE.MATCH.MODES[this.mode === '1v2' ? 'DUEL_1V2' : 'DUEL_1V1'];
    this.round = 1;
    this.roundWins = { player: 0, enemy: 0 };
    this.matchEnded = false;
    this.lastRoundWinner = null;
    this.totalRounds = this.config.bestOf || 3;
    stateMachine.setMode(this.mode, { ...opts });
    bus.emit('match:start', { mode: this.mode, config: this.config });
    this.startRound();
  }

  startRound() {
    this.roundTimer = this.config.timerSec || 99;
    this.roundActive = false;
    this.roundIntroTimer = COMBAT_BALANCE.MATCH.ROUND_INTRO_TIME ?? 1.1;
    this.roundEndTimer = 0;

    const isFinal = this.isFinalRound();
    const label = isFinal ? 'FINAL ROUND' : `ROUND ${this.round}`;
    bus.emit('banner:show', { title: label, sub: 'READY... FIGHT!', ms: 1200 });

    bus.emit(CONST.EVENTS.ROUND_START, {
      round: this.round,
      timer: this.roundTimer,
      isFinalRound: isFinal,
      roundWins: { ...this.roundWins }
    });
    bus.emit(CONST.EVENTS.SFX, { id: 'round_start' });
  }

  isFinalRound() {
    const need = 2;
    return (this.round === 3) || (this.roundWins.player === need - 1 && this.roundWins.enemy === need - 1);
  }

  handleKO(winner) {
    if (this._isDojoMode()) return;
    if (!this.roundActive && this.roundIntroTimer > 0) return;
    if (this.roundEndTimer > 0 || this.matchEnded) return;
    this._endRound(winner, 'ko');
  }

  _endRound(winner, reason = 'ko') {
    if (this._isDojoMode()) return;

    this.roundActive = false;
    this.lastRoundWinner = winner;
    this.roundEndTimer = Math.max(1.35, COMBAT_BALANCE.MATCH.ROUND_END_DELAY || 1.6);

    if (winner === 'player') this.roundWins.player++;
    else if (winner === 'enemy') this.roundWins.enemy++;

    // Best-of-3: match ends ONLY when a fighter reaches 2 round wins
    const winsNeeded = 2;
    const matchOver = this.roundWins.player >= winsNeeded || this.roundWins.enemy >= winsNeeded;

    bus.emit('hitstop:request', { duration: 0.8, scale: 0.22 });
    bus.emit('banner:show', {
      title: reason === 'timeout' ? 'TIME UP!' : 'K.O.',
      sub: winner === 'player' ? 'ROUND WON' : 'ROUND LOST',
      ms: 1400
    });

    bus.emit(CONST.EVENTS.ROUND_END, {
      round: this.round,
      winner,
      reason,
      roundWins: { ...this.roundWins },
      matchOver
    });
    bus.emit(CONST.EVENTS.SFX, { id: winner === 'player' ? 'round_win' : 'round_lose' });

    if (matchOver) {
      this.matchEnded = true;
      setTimeout(() => this._finishMatch(), 1050);
    }
  }

  _finishMatch() {
    if (this._isDojoMode()) return;
    const winner = this.roundWins.player >= 2 || this.roundWins.player > this.roundWins.enemy ? 'player' : 'enemy';
    bus.emit(CONST.EVENTS.MATCH_END, {
      winner,
      mode: this.mode,
      roundWins: { ...this.roundWins },
      roundsPlayed: this.round
    });
  }

  nextRound() {
    if (this.matchEnded || this._isDojoMode()) return;
    if (this.roundWins.player >= 2 || this.roundWins.enemy >= 2) {
      this.matchEnded = true;
      this._finishMatch();
      return;
    }
    this.round = Math.min(3, this.round + 1);
    bus.emit('round:reset', { round: this.round });
    this.startRound();
  }

  update(dt) {
    if (this._isDojoMode()) return;
    if (stateMachine.current !== STATES.PLAYING && stateMachine.current !== STATES.CLASH) return;

    if (this.roundIntroTimer > 0) {
      this.roundIntroTimer -= dt;
      if (this.roundIntroTimer <= 0) {
        this.roundIntroTimer = 0;
        this.roundActive = true;
        bus.emit('round:fight_start', { round: this.round });
      }
      return;
    }

    if (this.roundActive) {
      this.roundTimer -= dt;
      if (this.roundTimer <= 0) {
        this.roundTimer = 0;
        this._resolveTimeUp();
      }
    }

    if (this.roundEndTimer > 0) {
      this.roundEndTimer -= Math.max(dt, 0.016);
      if (this.roundEndTimer <= 0) {
        this.roundEndTimer = 0;
        if (!this.matchEnded) this.nextRound();
      }
    }
  }

  _resolveTimeUp() {
    if (!this.roundActive || this._isDojoMode()) return;
    let pPct = 0;
    let ePct = 0;
    bus.emit('health:query_pct', {
      onPlayer: (v) => { pPct = v; },
      onEnemy: (v) => { ePct = v; }
    });
    const winner = pPct >= ePct ? 'player' : 'enemy';
    this._endRound(winner, 'timeout');
  }

  resetAll() {
    this.round = 1;
    this.roundWins = { player: 0, enemy: 0 };
    this.roundTimer = this.config.timerSec;
    this.roundActive = false;
    this.roundIntroTimer = 0;
    this.roundEndTimer = 0;
    this.matchEnded = false;
    this.lastRoundWinner = null;
  }
}

export const matchRules = new MatchRules();