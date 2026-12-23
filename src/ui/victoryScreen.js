// KAGE FLASH — Match Victory / Fallen / Infinite Survival End-Screen Overlay
// Displays WAVE REACHED & TOTAL KILLS when mode === 'survival' instead of ROUNDS: X - 1.

import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { matchRules } from '../stats/matchRules.js';
import { copyNinjaMemory } from '../ai/copyNinjaMemory.js';

export class VictoryScreen {
  constructor() {
    this.root = null;
    this._initialized = false;
    this._lastMatch = null;
    this._ladderStage = null;
  }

  init(parentEl = document.body) {
    if (this._initialized) return;
    this._initialized = true;
    this._injectStyles();

    this.root = document.createElement('div');
    this.root.id = 'kf-victory';
    this.root.className = 'kf-victory-overlay kf-hidden';
    this.root.innerHTML = `
      <div class="kf-vic-card">
        <h1 data-vic-title>VICTORY</h1>
        <p class="kf-vic-sub" data-vic-sub>ROUNDS WON: 2 — 0</p>

        <div class="kf-vic-stats">
          <div><b data-vic-mode>1v1</b><span>MODE</span></div>
          <div><b data-vic-rounds>2 - 0</b><span data-vic-rounds-label>ROUNDS</span></div>
          <div><b data-vic-learned>0</b><span>AI COPIED</span></div>
        </div>

        <div class="kf-vic-learned" data-learned-list></div>

        <div class="kf-vic-actions">
          <button class="kf-btn primary" data-btn="rematch">PLAY AGAIN</button>
          <button class="kf-btn" data-btn="combolab">COMBO LAB</button>
          <button class="kf-btn" data-btn="scroll">SCROLL</button>
          <button class="kf-btn danger" data-btn="menu">MAIN MENU</button>
        </div>
      </div>
    `;
    parentEl.appendChild(this.root);

    this.root.querySelectorAll('[data-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.btn;
        bus.emit(CONST.EVENTS.UI_CLICK, act);
        this.hide();
        if (act === 'rematch') {
          bus.emit('game:rematch');
        } else if (act === 'combolab') {
          bus.emit('ui:open_combolab');
        } else if (act === 'scroll') {
          bus.emit('ui:open_scroll');
        } else if (act === 'menu') {
          bus.emit('game:to_menu');
        }
      });
    });

    bus.on(CONST.EVENTS.MATCH_END, (result) => this._showMatchEnd(result));
    bus.on(CONST.EVENTS.ROUND_END, (r) => this._showRoundBanner(r));
  }

  _injectStyles() {
    if (document.getElementById('kf-vic-styles')) return;
    const style = document.createElement('style');
    style.id = 'kf-vic-styles';
    style.textContent = `
      #kf-victory.kf-hidden { display: none !important; }
      .kf-victory-overlay {
        position: fixed; inset: 0; z-index: 65; display: flex; align-items: center; justify-content: center;
        background: radial-gradient(circle, rgba(12,18,24,0.82), rgba(4,6,10,0.96));
        font-family: 'Rajdhani', sans-serif; color: #fff;
      }
      .kf-vic-card {
        width: min(480px, 92vw); text-align: center; padding: 26px 24px;
        background: rgba(8, 14, 20, 0.95); border: 1px solid #ffd166; border-radius: 14px;
        box-shadow: 0 0 40px rgba(255, 140, 66, 0.3);
      }
      .kf-vic-card h1 {
        font-family: 'Cinzel', serif; font-size: 42px; letter-spacing: 6px; margin: 0 0 6px; color: #ffd166;
      }
      .kf-vic-card.fallen h1 { color: #ff3b5c; }
      .kf-vic-sub { font-size: 13px; letter-spacing: 2px; color: #9ec5b5; margin-bottom: 14px; }
      .kf-vic-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 12px; }
      .kf-vic-stats div { background: rgba(0,0,0,0.45); border: 1px solid rgba(255,255,255,0.12); border-radius: 8px; padding: 8px; }
      .kf-vic-stats b { display: block; font-size: 18px; color: #00e5ff; }
      .kf-vic-stats span { font-size: 10px; letter-spacing: 1px; color: #9ec5b5; }
      .kf-vic-learned { font-size: 12px; color: #ffe066; margin-bottom: 14px; min-height: 18px; }
      .kf-vic-actions { display: flex; flex-direction: column; gap: 8px; }
    `;
    document.head.appendChild(style);
  }

  _showRoundBanner({ winner, round, matchOver }) {
    if (matchOver) return;
    const title = winner === 'player' ? `ROUND ${round} WON` : `ROUND ${round} LOST`;
    bus.emit('banner:show', {
      title,
      sub: winner === 'player' ? 'GET READY FOR NEXT' : 'STAY SHARP',
      ms: 1500
    });
  }

  _showMatchEnd(result) {
    if (!result) return;
    this._lastMatch = result;
    const isSurvival = result.mode === 'survival' || stateMachine.current === STATES.SURVIVAL;
    const win = !isSurvival && result.winner === 'player';
    const card = this.root.querySelector('.kf-vic-card');
    card?.classList.toggle('fallen', !win);

    const title = isSurvival ? 'SURVIVAL OVER' : (win ? 'VICTORY' : 'FALLEN');
    const sub = isSurvival
      ? `WAVE REACHED: ${result.wave ?? 1} | TOTAL KILLS: ${result.kills ?? 0}`
      : (result.isBossStage
          ? (win ? 'SOVEREIGN DEFEATED!' : 'THE SOVEREIGN STANDS')
          : (win ? 'MATCH WON' : 'DEFEATED — TRY AGAIN'));

    this.root.querySelector('[data-vic-title]').textContent = title;
    this.root.querySelector('[data-vic-sub]').textContent = sub;
    this.root.querySelector('[data-vic-mode]').textContent = (result.mode || '1v1').toUpperCase();

    const roundsEl = this.root.querySelector('[data-vic-rounds]');
    const labelEl = this.root.querySelector('[data-vic-rounds-label]');
    if (isSurvival) {
      if (roundsEl) roundsEl.textContent = `W${result.wave ?? 1} / K${result.kills ?? 0}`;
      if (labelEl) labelEl.textContent = 'WAVE / KILLS';
    } else {
      if (roundsEl) roundsEl.textContent = `${result.roundWins?.player ?? 0} - ${result.roundWins?.enemy ?? 0}`;
      if (labelEl) labelEl.textContent = 'ROUNDS';
    }

    const deck = copyNinjaMemory.getDeck();
    this.root.querySelector('[data-vic-learned]').textContent = String(deck.length);
    const learnedEl = this.root.querySelector('[data-learned-list]');
    if (learnedEl) {
      learnedEl.textContent = deck.length
        ? `AI copied: ${deck.join(', ').toUpperCase()}`
        : '';
    }

    this.root.classList.remove('kf-hidden');
  }

  hide() {
    this.root?.classList.add('kf-hidden');
  }
}

export const victoryScreen = new VictoryScreen();
