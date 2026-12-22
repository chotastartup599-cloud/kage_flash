// KAGE FLASH — Compulsory 3-Round Match Rules + 4.0s Failed-Recovery Cinematic Ending
// Plays ROUND 1 -> ROUND 2 -> ROUND 3 (FINAL ROUND) in all normal matches.
// Round 1 & 2 hold winner victory_pose / loser ko_fall for ~2.2s before next round.
// Final Round K.O. triggers a 4.0-second 0.35x slow-mo dramatic finish where Winner holds
// victory_pose and Loser plays get_up interrupted at 48% into ko_fall collapse.

import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { awakeningSystem } from './awakeningSystem.js';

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
    this.matchFinishRealTimer = 0;
    this.matchEnded = false;
    this.lastRoundWinner = null;
    this.totalRounds = 3;
    this._lastRealNow = 0;
    this._initialized = false;
    this._unsubs = [];
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;
    this._unsubs.push(bus.on(CONST.EVENTS.STATE_CHANGE, ({ state, payload }) => {
      if (state === STATES.PLAYING && payload?.startMatch) {
        this.startMatch(payload.mode || '1v1');
      } else if (state === STATES.TITLE) {
        this.resetAll();
      }
    }));
    this._unsubs.push(bus.on('player:ko', () => this.handleKO('enemy')));
    this._unsubs.push(bus.on('enemy:all_ko', () => this.handleKO('player')));
  }

  _clearTimers() {
    this.matchFinishRealTimer = 0;
    this._lastRealNow = 0;
  }

  _isDojoMode() {
    return stateMachine.current === STATES.DOJO || this.mode === 'dojo';
  }

  startMatch(mode = '1v1', opts = {}) {
    this._clearTimers();
    this.mode = mode === '1v2' ? '1v2' : (mode === 'boss' ? 'boss' : '1v1');
    this.config = COMBAT_BALANCE.MATCH.MODES[this.mode === '1v2' ? 'DUEL_1V2' : 'DUEL_1V1'];
    this.round = 1;
    this.roundWins = { player: 0, enemy: 0 };
    this.matchEnded = false;
    this.lastRoundWinner = null;
    this.totalRounds = 3;
    stateMachine.setMode(this.mode === 'boss' ? '1v1' : this.mode, { ...opts });
    bus.emit('match:start', { mode: this.mode, config: this.config });
    this.startRound();
  }

  startRound() {
    this._clearTimers();
    this.roundTimer = this.config.timerSec || 99;
    this.roundActive = false;
    this.roundIntroTimer = COMBAT_BALANCE.MATCH.ROUND_INTRO_TIME ?? 1.1;
    this.roundEndTimer = 0;

    // Auto-escalate Player Form: Round 2 -> Stage 2 (ADVANCED), Round 3 -> Stage 3 (ULTIMATE)
    const targetForm = this.round >= 3 ? 'ultimate' : (this.round === 2 ? 'advanced' : 'basic');
    const targetIdx = this.round >= 3 ? 2 : (this.round === 2 ? 1 : 0);
    if (awakeningSystem.formIndex < targetIdx) {
      bus.emit('dojo:set_form', { formId: targetForm });
    }

    const isFinal = this.isFinalRound();
    const label = isFinal ? 'FINAL ROUND' : `ROUND ${this.round}`;
    const sub = this.round === 3
      ? 'ULTIMATE SHOWDOWN!'
      : (this.round === 2 ? 'STAGE 2 — ADVANCED' : (this.mode === 'boss' ? 'SOVEREIGN BOSS' : 'READY... FIGHT!'));

    bus.emit('banner:show', { title: label, sub, ms: 1250 });

    bus.emit(CONST.EVENTS.ROUND_START, {
      round: this.round,
      timer: this.roundTimer,
      isFinalRound: isFinal,
      roundWins: { ...this.roundWins },
      autoForm: targetForm
    });
    bus.emit(CONST.EVENTS.SFX, { id: 'round_start' });
  }

  isFinalRound() {
    return this.round >= 3;
  }

  handleKO(winner) {
    if (this._isDojoMode()) return;
    if (!this.roundActive && this.roundIntroTimer > 0) return;
    if (this.roundEndTimer > 0 || this.matchEnded) return;
    this._endRound(winner, 'ko');
  }

  _endRound(winner, reason = 'ko') {
    if (this._isDojoMode()) return;
    this._clearTimers();

    this.roundActive = false;
    this.lastRoundWinner = winner;

    if (winner === 'player') this.roundWins.player++;
    else if (winner === 'enemy') this.roundWins.enemy++;

    // COMPULSORY 3 ROUNDS: Match ends ONLY after Round 3 finishes!
    const matchOver = this.round >= 3;
    const loser = winner === 'player' ? 'enemy' : 'player';

    if (matchOver) {
      this.matchEnded = true;
      this.roundEndTimer = 4.0;
      this.matchFinishRealTimer = 4.0;
      this._lastRealNow = performance.now();
      bus.emit('hitstop:request', { duration: 4.0, scale: 0.35 });
    } else {
      this.roundEndTimer = 2.2;
      bus.emit('hitstop:request', { duration: 0.85, scale: 0.25 });
    }

    bus.emit('banner:show', {
      title: reason === 'timeout' ? 'TIME UP!' : (matchOver ? 'FINAL K.O.!' : 'K.O.'),
      sub: winner === 'player' ? (matchOver ? 'ULTIMATE VICTORY' : 'ROUND WON') : (matchOver ? 'DEFEATED' : 'ROUND LOST'),
      ms: matchOver ? 2400 : 1400
    });

    bus.emit('match:round_cinematic', {
      round: this.round,
      winner,
      loser,
      reason,
      matchOver,
      duration: matchOver ? 4.0 : 2.2
    });

    bus.emit(CONST.EVENTS.ROUND_END, {
      round: this.round,
      winner,
      reason,
      roundWins: { ...this.roundWins },
      matchOver,
      duration: matchOver ? 4.0 : 2.2
    });
    bus.emit(CONST.EVENTS.SFX, { id: winner === 'player' ? 'round_win' : 'round_lose' });
  }

  _finishMatch() {
    if (this._isDojoMode()) return;
    const winner = this.roundWins.player >= this.roundWins.enemy ? 'player' : 'enemy';
    bus.emit(CONST.EVENTS.MATCH_END, {
      winner,
      mode: this.mode,
      roundWins: { ...this.roundWins },
      roundsPlayed: this.round
    });
  }

  nextRound() {
    if (this.matchEnded || this._isDojoMode()) return;
    if (this.round >= 3) {
      this.matchEnded = true;
      this._finishMatch();
      return;
    }
    this.round++;
    bus.emit('round:reset', { round: this.round });
    this.startRound();
  }

  update(dt) {
    if (this._isDojoMode()) return;
    if (stateMachine.current !== STATES.PLAYING && stateMachine.current !== STATES.CLASH) {
      this._lastRealNow = performance.now();
      return;
    }

    const safeDt = Math.min(Math.max(dt || 0, 0), 0.05);
    const now = performance.now();
    const realDt = this._lastRealNow > 0 ? Math.min(Math.max((now - this._lastRealNow) / 1000, 0), 0.1) : safeDt;
    this._lastRealNow = now;

    if (this.roundIntroTimer > 0) {
      this.roundIntroTimer -= safeDt;
      if (this.roundIntroTimer <= 0) {
        this.roundIntroTimer = 0;
        this.roundActive = true;
        bus.emit('round:fight_start', { round: this.round });
      }
      return;
    }

    if (this.roundActive) {
      this.roundTimer -= safeDt;
      if (this.roundTimer <= 0) {
        this.roundTimer = 0;
        this._resolveTimeUp();
      }
    }

    if (this.matchEnded && this.matchFinishRealTimer > 0) {
      this.matchFinishRealTimer -= realDt;
      if (this.matchFinishRealTimer <= 0) {
        this.matchFinishRealTimer = 0;
        this.roundEndTimer = 0;
        this._finishMatch();
      }
      return;
    }

    if (this.roundEndTimer > 0 && !this.matchEnded) {
      this.roundEndTimer -= realDt;
      if (this.roundEndTimer <= 0) {
        this.roundEndTimer = 0;
        this.nextRound();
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
    this._clearTimers();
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
