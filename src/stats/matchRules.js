// KAGE FLASH — Match & Round Rules Manager
// 1v1 / 1v2 modes, Best-of-3 rounds, 99s timer, 0.8s KO slow-mo finish,
// round carry-over progression, and Practice Dojo protection.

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
    this.totalRounds = 0;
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
    this.totalRounds = this.config.bestOf;
    stateMachine.setMode(this.mode, { ...opts });
    bus.emit('match:start', { mode: this.mode, config: this.config });
    this.startRound();
  }

  startRound() {
    this.roundTimer = this.config.timerSec;
    this.roundActive = false;
    this.roundIntroTimer = COMBAT_BALANCE.MATCH.ROUND_INTRO_TIME;
    this.roundEndTimer = 0;

    const isFinal = this.isFinalRound();
    const label = isFinal ? 'FINAL ROUND' : `ROUND ${this.round}`;
    bus.emit('banner:show', { title: label, sub: 'READY... FIGHT!', ms: 1200 });

    bus.emit(CONST.EVENTS.ROUND_START, {
      round: this.round,
      timer: this.roundTimer,
      isFinalRound: isFinal
    });
    bus.emit(CONST.EVENTS.SFX, { id: 'round_start' });
  }

  isFinalRound() {
    const need = Math.ceil(this.config.bestOf / 2);
    return this.roundWins.player === need - 1 && this.roundWins.enemy === need - 1;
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

    const need = Math.ceil(this.config.bestOf / 2);
    const matchOver = this.roundWins.player >= need || this.roundWins.enemy >= need;

    // 0.8s KO slow-motion finish + "K.O." banner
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
    const winner = this.roundWins.player > this.roundWins.enemy ? 'player' : 'enemy';
    bus.emit(CONST.EVENTS.MATCH_END, {
      winner,
      mode: this.mode,
      roundWins: { ...this.roundWins },
      roundsPlayed: this.round
    });
  }

  nextRound() {
    if (this.matchEnded || this._isDojoMode()) return;
    this.round++;
    // Reset positions & restore HP while preserving evolved Form (carry-over)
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
      // Advance roundEndTimer smoothly even during KO slow-motion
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