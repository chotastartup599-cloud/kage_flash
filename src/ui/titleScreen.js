// KAGE FLASH — Title Screen + Mode Select + VS Loadout Screen
// Shadow Fight style dark slanted UI. Emits events for starting 1v1, 1v2, Ladder, Dojo, Combo Lab, Scroll.

import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { LADDER_STAGES } from '../ai/ladderData.js';

export class TitleScreen {
  constructor() {
    this.root = null;
    this.vsRoot = null;
    this._initialized = false;
    this._unsubs = [];
    this._selectedStage = 1;
  }

  init(parentEl = document.body) {
    if (this._initialized) return;
    this._initialized = true;
    this._injectStyles();

    // Title overlay
    this.root = document.createElement('div');
    this.root.id = 'kf-title';
    this.root.className = 'kf-overlay';
    this.root.innerHTML = `
      <div class="kf-title-card">
        <h1 class="kf-logo">KAGE FLASH</h1>
        <p class="kf-sub">SHINOBI & ELEMENTAL DUEL</p>

        <div class="kf-menu">
          <button class="kf-btn primary" data-mode="1v1">1v1 DUEL</button>
          <button class="kf-btn" data-mode="1v2">1v2 SURVIVAL</button>
          <button class="kf-btn" data-mode="ladder">SHINOBI LADDER (6 STAGES)</button>
          <button class="kf-btn" data-mode="dojo">PRACTICE DOJO</button>
          <button class="kf-btn" data-mode="combolab">COMBO LAB</button>
          <button class="kf-btn" data-mode="scroll">SHINOBI SCROLL</button>
        </div>

        <div class="kf-ladder-picker kf-hidden" data-ladder-picker>
          <h3>SELECT STAGE</h3>
          <div class="kf-ladder-list" data-ladder-list></div>
          <button class="kf-btn small" data-close-ladder>BACK</button>
        </div>
      </div>
    `;
    parentEl.appendChild(this.root);

    // VS Screen overlay
    this.vsRoot = document.createElement('div');
    this.vsRoot.id = 'kf-vs';
    this.vsRoot.className = 'kf-overlay kf-hidden';
    this.vsRoot.innerHTML = `
      <div class="kf-vs-wrap">
        <div class="kf-vs-side left">
          <h2>YOU</h2>
          <p data-vs-mode>1v1 DUEL</p>
        </div>
        <div class="kf-vs-mid">VS</div>
        <div class="kf-vs-side right">
          <h2 data-vs-enemy>OPPONENT</h2>
          <p data-vs-sub>GET READY</p>
        </div>
      </div>
    `;
    parentEl.appendChild(this.vsRoot);

    this._bind();
  }

  _injectStyles() {
    if (document.getElementById('kf-title-styles')) return;
    const style = document.createElement('style');
    style.id = 'kf-title-styles';
    style.textContent = `
      .kf-overlay {
        position: fixed; inset: 0; z-index: 60;
        display: flex; align-items: center; justify-content: center;
        background: radial-gradient(circle at center, rgba(16,12,26,0.82), rgba(4,6,10,0.96));
        font-family: 'Rajdhani', sans-serif; color: #fff;
      }
      .kf-overlay.kf-hidden { display: none !important; }
      .kf-title-card {
        width: min(460px, 92vw); text-align: center; padding: 26px 24px;
        background: rgba(8, 14, 20, 0.92); border: 1px solid #ffd166;
        border-radius: 14px; box-shadow: 0 0 36px rgba(255, 140, 66, 0.25);
      }
      .kf-logo {
        font-family: 'Cinzel', serif; font-size: clamp(34px, 6vw, 54px);
        letter-spacing: 8px; color: #ffd166; margin: 0;
        text-shadow: 0 0 20px rgba(255, 107, 53, 0.65);
      }
      .kf-sub { font-size: 12px; letter-spacing: 4px; color: #9ec5b5; margin: 6px 0 18px; }
      .kf-menu { display: flex; flex-direction: column; gap: 9px; }
      .kf-btn {
        font-family: inherit; font-size: 15px; font-weight: 800; letter-spacing: 1.5px;
        padding: 12px 18px; cursor: pointer; color: #d0f5e4;
        background: #121b22; border: 1px solid #2b4c44; border-radius: 8px;
        transform: skewX(-8deg); transition: transform 0.08s, background 0.12s;
      }
      .kf-btn:hover { background: #1d2f38; transform: skewX(-8deg) scale(1.02); }
      .kf-btn.primary {
        color: #05070a; border: none; background: linear-gradient(90deg, #ffd166, #ff6b35);
      }
      .kf-btn.small { font-size: 12px; padding: 8px 14px; margin-top: 8px; }
      .kf-ladder-picker { margin-top: 14px; }
      .kf-ladder-picker.kf-hidden { display: none; }
      .kf-ladder-picker h3 { font-size: 12px; letter-spacing: 2px; color: #ffe066; margin: 0 0 8px; }
      .kf-ladder-list { display: flex; flex-direction: column; gap: 6px; }
      .kf-stage-btn {
        font-family: inherit; font-size: 13px; font-weight: 700; text-align: left;
        padding: 8px 12px; color: #fff; background: rgba(0,0,0,0.45);
        border: 1px solid rgba(255,255,255,0.2); border-radius: 6px; cursor: pointer;
      }
      .kf-stage-btn:hover { border-color: #ffd166; }

      .kf-vs-wrap {
        display: flex; align-items: center; justify-content: center; gap: 32px;
        width: min(760px, 94vw); padding: 30px;
      }
      .kf-vs-side { flex: 1; text-align: center; }
      .kf-vs-side h2 { font-size: 26px; letter-spacing: 3px; margin: 0 0 6px; color: #00e5ff; }
      .kf-vs-side.right h2 { color: #ff3b5c; }
      .kf-vs-side p { font-size: 13px; color: #9ec5b5; letter-spacing: 2px; margin: 0; }
      .kf-vs-mid {
        font-family: 'Cinzel', serif; font-size: 44px; font-weight: 900; color: #ffd166;
        text-shadow: 0 0 18px #ff6b35;
      }
    `;
    document.head.appendChild(style);
  }

  _bind() {
    this.root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mode]');
      if (!btn) return;
      const mode = btn.dataset.mode;
      bus.emit(CONST.EVENTS.UI_CLICK, mode);

      if (mode === '1v1' || mode === '1v2') {
        this.showVsScreen(mode, mode === '1v1' ? 'DUEL OPPONENT' : 'TWIN GUARDS');
        this.hide();
        setTimeout(() => {
          this.hideVs();
          bus.emit('game:start_match', { mode });
        }, COMBAT_BALANCE.MATCH.VS_SCREEN_TIME * 1000);
      } else if (mode === 'ladder') {
        this._showLadderPicker();
      } else if (mode === 'dojo') {
        this.hide();
        bus.emit('game:enter_dojo');
      } else if (mode === 'combolab') {
        bus.emit('ui:open_combolab');
      } else if (mode === 'scroll') {
        bus.emit('ui:open_scroll');
      }
    });

    const closeLadder = this.root.querySelector('[data-close-ladder]');
    closeLadder?.addEventListener('click', () => {
      this.root.querySelector('[data-ladder-picker]')?.classList.add('kf-hidden');
    });

    this._unsubs.push(bus.on(CONST.EVENTS.STATE_CHANGE, ({ state }) => {
      if (state === STATES.TITLE) {
        this.show();
      } else {
        this.hide();
      }
    }));
  }

  _showLadderPicker() {
    const picker = this.root.querySelector('[data-ladder-picker]');
    const list = this.root.querySelector('[data-ladder-list]');
    if (!picker || !list) return;
    picker.classList.remove('kf-hidden');
    list.innerHTML = '';
    for (const s of LADDER_STAGES) {
      const b = document.createElement('button');
      b.className = 'kf-stage-btn';
      b.textContent = `STAGE ${s.stage}: ${s.title} (${s.mode.toUpperCase()})`;
      b.addEventListener('click', () => {
        this._selectedStage = s.stage;
        this.showVsScreen(s.mode, s.title);
        this.hide();
        setTimeout(() => {
          this.hideVs();
          bus.emit('game:start_ladder_stage', { stage: s.stage });
        }, COMBAT_BALANCE.MATCH.VS_SCREEN_TIME * 1000);
      });
      list.appendChild(b);
    }
  }

  showVsScreen(mode, enemyTitle = 'OPPONENT') {
    if (!this.vsRoot) return;
    const modeEl = this.vsRoot.querySelector('[data-vs-mode]');
    const enemyEl = this.vsRoot.querySelector('[data-vs-enemy]');
    if (modeEl) modeEl.textContent = mode.toUpperCase();
    if (enemyEl) enemyEl.textContent = enemyTitle;
    this.vsRoot.classList.remove('kf-hidden');
  }

  hideVs() {
    this.vsRoot?.classList.add('kf-hidden');
  }

  show() {
    this.root?.classList.remove('kf-hidden');
    this.hideVs();
  }

  hide() {
    this.root?.classList.add('kf-hidden');
  }
}

export const titleScreen = new TitleScreen();