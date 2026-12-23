// KAGE FLASH — Combat HUD (Final Patch A: KeyV Preset Cycle replaces Tab so switch_target never collides)
// Keeps separate Left (P1) & Right (CPU) combo counters, Dark-Gold Sliding Doors Round Curtain,
// [ C1 | C2 | C3 ] quick switcher (1/2/3/V), and Survival Wave tracker.

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { inputManager } from '../input/inputManager.js';
import { healthSystem } from '../stats/healthSystem.js';
import { energySystem } from '../stats/energySystem.js';
import { awakeningSystem } from '../stats/awakeningSystem.js';
import { matchRules } from '../stats/matchRules.js';
import { cameraRig } from '../scene/cameraRig.js';
import { elementManager } from '../powers/elementManager.js';
import { copyNinjaMemory } from '../ai/copyNinjaMemory.js';

export class Hud {
  constructor() {
    this.root = null;
    this.pauseModal = null;
    this.curtainEl = null;
    this._initialized = false;
    this._unsubs = [];

    this._p1ComboCount = 0;
    this._p1ComboTimer = 0;
    this._cpuComboCount = 0;
    this._cpuComboTimer = 0;

    this._refs = {};
    this._boundLoop = false;
    this._formName = 'BASIC';
    this._roundResults = [];
    this._paused = false;
    this._prevPlayState = STATES.PLAYING;
    this._projVec = new THREE.Vector3();

    this._activePresetIdx = 2;
    this._survivalActive = false;
    this._survivalWave = 1;
    this._survivalKills = 0;
  }

  init(parentEl = document.body) {
    if (this._initialized) return;
    this._initialized = true;
    this._injectStyles();

    this.root = document.createElement('div');
    this.root.id = 'kf-hud';
    this.root.className = 'kf-hud kf-hidden';
    this.root.innerHTML = `
      <div class="kf-hud-top">
        <div class="kf-fighter-card left">
          <div class="kf-portrait p1">P1</div>
          <div class="kf-bars">
            <div class="kf-hp-wrap">
              <div class="kf-hp-ghost" data-hp-ghost></div>
              <div class="kf-hp-fill" data-hp-fill></div>
            </div>
            <div class="kf-energy-wrap" data-energy-bars>
              <span></span><span></span><span></span><span></span>
            </div>
            <div class="kf-combo-pop left kf-hidden" data-p1-combo>P1: 2x COMBO!</div>
          </div>
        </div>

        <div class="kf-hud-center">
          <div class="kf-timer" data-timer>99</div>
          <div class="kf-round-pips" data-round-pips>
            <i></i><i></i><i></i>
          </div>
          <div class="kf-round-label" data-round-label>ROUND 1</div>
          <div class="kf-survival-pill kf-hidden" data-survival-pill>WAVE 1 | KILLS: 0</div>
          <div class="kf-preset-pill" data-preset-pill title="Switch GREAT Combo Preset (1 / 2 / 3 / V)">
            <button type="button" data-preset-btn="0">C1</button>
            <button type="button" data-preset-btn="1">C2</button>
            <button type="button" class="on" data-preset-btn="2">C3</button>
          </div>
          <button type="button" class="kf-pause-btn" data-pause-btn title="Pause (Esc / P)">⏸</button>
        </div>

        <div class="kf-fighter-card right">
          <div class="kf-bars right">
            <div class="kf-hp-wrap flip">
              <div class="kf-hp-ghost" data-ehp-ghost></div>
              <div class="kf-hp-fill enemy" data-ehp-fill></div>
            </div>
            <div class="kf-energy-wrap enemy" data-enemy-energy>
              <span></span><span></span>
            </div>
            <div class="kf-enemy-count kf-hidden" data-enemy-count>1v2: 2 LEFT</div>
            <div class="kf-combo-pop right kf-hidden" data-cpu-combo>CPU: 2x COMBO!</div>
          </div>
          <div class="kf-portrait enemy">CPU</div>
        </div>
      </div>

      <div class="kf-boss-bar kf-hidden" data-boss-bar>
        <span data-boss-name>COPY-NINJA SOVEREIGN</span>
        <div class="kf-boss-track"><i data-boss-fill></i></div>
      </div>

      <div class="kf-hud-left">
        <div class="kf-form-badge" data-form-badge>STAGE 1 — BASIC</div>
        <div class="kf-awaken-ring" title="Awakening">
          <span>AWK</span>
          <div class="kf-awaken-fill" data-awaken-fill></div>
        </div>
        <div class="kf-great-pips" data-great-pips title="GREAT Charges">
          <i></i><i></i>
        </div>
      </div>

      <div class="kf-hud-right">
        <div class="kf-elem-badge" data-elem-badge>TEJAS</div>
        <div class="kf-fusion-badge kf-hidden" data-fusion-badge>⚡ FUSION ACTIVE</div>
      </div>

      <div class="kf-lock-box kf-hidden" data-lock-box>LOCK</div>
    `;
    parentEl.appendChild(this.root);

    this.curtainEl = document.createElement('div');
    this.curtainEl.id = 'kf-round-curtain';
    this.curtainEl.className = 'kf-curtain kf-hidden';
    this.curtainEl.innerHTML = `
      <div class="kf-door left"></div>
      <div class="kf-door right"></div>
      <div class="kf-curtain-card">
        <h2 data-curtain-title>ROUND 1 WON</h2>
        <p class="kf-curtain-sub" data-curtain-sub>SHINOBI VICTORY</p>
        <div class="kf-curtain-stats">
          <div><b data-curtain-score>1 - 0</b><span>SCORE</span></div>
          <div><b data-curtain-dmg>480</b><span>DAMAGE DEALT</span></div>
          <div><b data-curtain-copied>0</b><span>AI COPIED</span></div>
        </div>
        <div class="kf-curtain-actions">
          <button type="button" class="kf-cbtn primary" data-curtain-next>▶ NEXT ROUND</button>
          <button type="button" class="kf-cbtn primary kf-hidden" data-curtain-rematch>↻ REMATCH</button>
          <button type="button" class="kf-cbtn danger kf-hidden" data-curtain-menu>🚪 MAIN MENU</button>
        </div>
      </div>
    `;
    parentEl.appendChild(this.curtainEl);

    this.pauseModal = document.createElement('div');
    this.pauseModal.id = 'kf-pause-modal';
    this.pauseModal.className = 'kf-pause-overlay kf-hidden';
    this.pauseModal.innerHTML = `
      <div class="kf-pause-box">
        <h2>PAUSED</h2>
        <p class="kf-pause-sub">SHADOW DUEL SUSPENDED</p>
        <div class="kf-pause-menu">
          <button type="button" class="kf-pbtn primary" data-pause-resume>▶ RESUME</button>
          <button type="button" class="kf-pbtn" data-pause-restart>↻ RESTART MATCH</button>
          <button type="button" class="kf-pbtn" data-pause-controls>? CONTROLS & MOVES</button>
          <button type="button" class="kf-pbtn danger" data-pause-quit>🚪 QUIT TO MENU</button>
        </div>
      </div>
    `;
    parentEl.appendChild(this.pauseModal);

    const q = (sel) => this.root.querySelector(sel);
    this._refs = {
      hpFill: q('[data-hp-fill]'),
      hpGhost: q('[data-hp-ghost]'),
      ehpFill: q('[data-ehp-fill]'),
      ehpGhost: q('[data-ehp-ghost]'),
      energyBars: [...this.root.querySelectorAll('[data-energy-bars] span')],
      enemyEnergyBars: [...this.root.querySelectorAll('[data-enemy-energy] span')],
      enemyCount: q('[data-enemy-count]'),
      timer: q('[data-timer]'),
      roundPipsWrap: q('[data-round-pips]'),
      roundPips: [...this.root.querySelectorAll('[data-round-pips] i')],
      roundLabel: q('[data-round-label]'),
      survivalPill: q('[data-survival-pill]'),
      presetBtns: [...this.root.querySelectorAll('[data-preset-btn]')],
      bossBar: q('[data-boss-bar]'),
      bossName: q('[data-boss-name]'),
      bossFill: q('[data-boss-fill]'),
      formBadge: q('[data-form-badge]'),
      awakenFill: q('[data-awaken-fill]'),
      greatPips: [...this.root.querySelectorAll('[data-great-pips] i')],
      elemBadge: q('[data-elem-badge]'),
      fusionBadge: q('[data-fusion-badge]'),
      p1Combo: q('[data-p1-combo]'),
      cpuCombo: q('[data-cpu-combo]'),
      lockBox: q('[data-lock-box]')
    };

    this._bindEvents();
  }

  _injectStyles() {
    if (document.getElementById('kf-hud-styles')) return;
    const style = document.createElement('style');
    style.id = 'kf-hud-styles';
    style.textContent = `
      .kf-hidden { display: none !important; }
      .kf-hud {
        position: fixed; inset: 0; z-index: 20; pointer-events: none;
        font-family: 'Rajdhani', sans-serif; color: #fff;
      }
      .kf-hud-top {
        display: flex; align-items: flex-start; justify-content: space-between;
        padding: 12px 18px; gap: 12px;
      }
      .kf-fighter-card { display: flex; align-items: flex-start; gap: 10px; width: 38%; }
      .kf-fighter-card.right { justify-content: flex-end; }
      .kf-portrait {
        width: 52px; height: 52px; border-radius: 50%; flex-shrink: 0;
        background: radial-gradient(circle, #1a2430, #070b10);
        border: 2px solid #00e5ff; display: flex; align-items: center; justify-content: center;
        font-weight: 800; font-size: 13px; color: #00e5ff;
        box-shadow: 0 0 12px rgba(0,229,255,0.4);
      }
      .kf-portrait.enemy { border-color: #ff3b5c; color: #ff3b5c; box-shadow: 0 0 12px rgba(255,59,92,0.4); }

      .kf-bars { flex: 1; display: flex; flex-direction: column; gap: 5px; }
      .kf-bars.right { align-items: flex-end; }
      .kf-hp-wrap {
        position: relative; width: 100%; height: 18px;
        background: #10151c; border: 1px solid rgba(255,255,255,0.25);
        transform: skewX(-18deg); overflow: hidden;
      }
      .kf-hp-wrap.flip { transform: skewX(18deg); }
      .kf-hp-ghost, .kf-hp-fill { position: absolute; inset: 0; width: 100%; transform-origin: left; }
      .kf-hp-ghost { background: #ffe066; transition: transform 0.08s linear; }
      .kf-hp-fill { background: linear-gradient(90deg, #ff2a4c, #ff7b54); transition: transform 0.12s ease-out; }
      .kf-hp-fill.enemy { background: linear-gradient(90deg, #ff7b54, #ff2a4c); }
      .kf-hp-wrap.flip .kf-hp-ghost, .kf-hp-wrap.flip .kf-hp-fill { transform-origin: right; }

      .kf-energy-wrap { display: flex; gap: 3px; width: 70%; }
      .kf-energy-wrap.enemy { width: 45%; justify-content: flex-end; }
      .kf-energy-wrap span {
        flex: 1; height: 7px; background: #1b222c; transform: skewX(-18deg);
        border: 1px solid rgba(0,180,216,0.35);
      }
      .kf-energy-wrap span.on { background: linear-gradient(90deg, #00b4d8, #90e0ef); box-shadow: 0 0 8px rgba(0,180,216,0.65); }
      .kf-enemy-count { font-size: 10px; font-weight: 800; letter-spacing: 1.5px; color: #ff8c9e; }

      .kf-combo-pop {
        margin-top: 4px; font-size: 20px; font-weight: 900; font-style: italic;
        letter-spacing: 1.2px; text-shadow: 0 2px 0 #000;
      }
      .kf-combo-pop.left { color: #00e5ff; text-shadow: 0 0 12px rgba(0, 229, 255, 0.8), 0 2px 0 #000; }
      .kf-combo-pop.right { color: #ff4d6d; text-shadow: 0 0 12px rgba(255, 59, 92, 0.85), 0 2px 0 #000; }

      .kf-hud-center { display: flex; flex-direction: column; align-items: center; min-width: 128px; }
      .kf-timer { font-size: 32px; font-weight: 800; color: #ffe066; text-shadow: 0 2px 0 #000; line-height: 1; }
      .kf-round-pips { display: flex; gap: 6px; margin-top: 4px; }
      .kf-round-pips i { width: 10px; height: 10px; border-radius: 50%; background: #222; border: 1px solid #777; }
      .kf-round-pips i.win { background: #3ddc84; border-color: #3ddc84; box-shadow: 0 0 8px #3ddc84; }
      .kf-round-pips i.lose { background: #ff2a4c; border-color: #ff2a4c; box-shadow: 0 0 8px #ff2a4c; }
      .kf-round-label { font-size: 11px; letter-spacing: 2px; color: #9ec5b5; margin-top: 2px; }

      .kf-survival-pill {
        margin-top: 3px; padding: 2px 10px; border-radius: 10px;
        background: rgba(18, 8, 28, 0.86); border: 1px solid #38f2b8;
        font-size: 11px; font-weight: 900; letter-spacing: 1.6px; color: #38f2b8;
        box-shadow: 0 0 10px rgba(56, 242, 184, 0.35);
      }

      .kf-preset-pill {
        pointer-events: auto; display: inline-flex; gap: 3px; margin-top: 5px;
        padding: 2px 4px; border-radius: 8px;
        background: rgba(8, 12, 20, 0.84); border: 1px solid rgba(199, 125, 255, 0.5);
      }
      .kf-preset-pill button {
        font-family: 'Rajdhani', sans-serif; font-size: 10px; font-weight: 900;
        padding: 2px 7px; border-radius: 5px; border: none; cursor: pointer;
        background: transparent; color: #b7a8d4;
      }
      .kf-preset-pill button.on {
        background: linear-gradient(90deg, #9b5de5, #f15bb5);
        color: #fff; box-shadow: 0 0 8px rgba(199, 125, 255, 0.65);
      }

      .kf-pause-btn {
        pointer-events: auto; margin-top: 4px; padding: 2px 9px;
        border-radius: 5px; border: 1px solid rgba(255,209,102,0.55);
        background: rgba(7,12,18,0.82); color: #ffd166;
        font-size: 11px; font-weight: 900; cursor: pointer;
      }
      .kf-pause-btn:hover { background: rgba(255,209,102,0.22); }

      .kf-boss-bar {
        position: absolute; top: 96px; left: 50%; transform: translateX(-50%);
        width: min(440px, 72vw); text-align: center;
      }
      .kf-boss-bar span { font-size: 12px; font-weight: 900; letter-spacing: 3px; color: #c77dff; text-shadow: 0 2px 2px #000; }
      .kf-boss-track { height: 12px; background: #120b1a; border: 1px solid #9b5de5; border-radius: 6px; overflow: hidden; margin-top: 3px; }
      .kf-boss-track i { display: block; height: 100%; width: 100%; transform-origin: left; background: linear-gradient(90deg, #ff2a4c, #c77dff); }

      .kf-hud-left {
        position: absolute; left: 16px; bottom: 18px; display: flex; align-items: center; gap: 10px;
      }
      .kf-form-badge {
        background: rgba(6,12,18,0.78); border: 1px solid #ffd166; color: #ffd166;
        font-weight: 800; font-size: 12px; letter-spacing: 1px; padding: 5px 10px; border-radius: 6px;
      }
      .kf-awaken-ring {
        position: relative; width: 44px; height: 44px; border-radius: 50%;
        background: rgba(0,0,0,0.65); border: 2px solid #ffd166;
        display: flex; align-items: center; justify-content: center; overflow: hidden;
        font-size: 9px; font-weight: 800; color: #fff;
      }
      .kf-awaken-fill {
        position: absolute; left: 0; right: 0; bottom: 0; height: 0%;
        background: linear-gradient(0deg, rgba(255,209,102,0.85), rgba(255,140,66,0.5));
        transition: height 0.15s linear;
      }
      .kf-awaken-ring span { position: relative; z-index: 2; }
      .kf-awaken-ring.ready { box-shadow: 0 0 16px #ffd166; animation: kfAwkPulse 0.9s infinite alternate; }
      @keyframes kfAwkPulse { from { transform: scale(1); } to { transform: scale(1.09); } }

      .kf-great-pips { display: flex; gap: 4px; }
      .kf-great-pips i {
        width: 14px; height: 14px; border-radius: 3px;
        background: #1a1c24; border: 1px solid #555; transform: rotate(45deg);
      }
      .kf-great-pips i.on { background: #c77dff; border-color: #ffe066; box-shadow: 0 0 10px #c77dff; }

      .kf-hud-right {
        position: absolute; right: 18px; top: 88px; display: flex; flex-direction: column; align-items: flex-end; gap: 6px;
      }
      .kf-elem-badge {
        padding: 5px 10px; border-radius: 6px; font-size: 12px; font-weight: 800; letter-spacing: 1px;
        background: rgba(0,0,0,0.7); border: 1px solid #00e5ff; color: #00e5ff;
      }
      .kf-fusion-badge {
        padding: 3px 9px; border-radius: 6px; font-size: 10px; font-weight: 900; letter-spacing: 1.2px;
        background: linear-gradient(90deg, rgba(255,107,53,0.9), rgba(255,209,102,0.9));
        color: #05070a; box-shadow: 0 0 12px rgba(255, 166, 48, 0.7);
      }
      .kf-lock-box {
        position: fixed; border: 1.5px solid #ffe066; border-radius: 4px;
        transform: translate(-50%, -50%);
        box-shadow: 0 0 10px rgba(255,209,102,0.65);
        font-size: 9px; font-weight: 900; letter-spacing: 1px; color: #ffe066; padding: 1px 5px;
        background: rgba(0,0,0,0.48); pointer-events: none; z-index: 25;
      }

      .kf-curtain {
        position: fixed; inset: 0; z-index: 72;
        display: flex; align-items: center; justify-content: center;
        pointer-events: auto; font-family: 'Rajdhani', sans-serif; color: #fff;
        overflow: hidden;
      }
      .kf-door {
        position: absolute; top: 0; bottom: 0; width: 52%;
        background: linear-gradient(90deg, #06080d, #111622);
        border-color: #ffd166;
        transition: transform 0.45s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .kf-door.left { left: 0; border-right: 3px solid #ffd166; transform: translateX(-100%); box-shadow: inset -24px 0 40px rgba(255,209,102,0.12); }
      .kf-door.right { right: 0; border-left: 3px solid #ffd166; transform: translateX(100%); box-shadow: inset 24px 0 40px rgba(255,209,102,0.12); }
      .kf-curtain.open .kf-door.left,
      .kf-curtain.open .kf-door.right { transform: translateX(0); }
      .kf-curtain-card {
        position: relative; z-index: 3; width: min(460px, 90vw); padding: 24px 22px; text-align: center;
        background: rgba(8, 12, 18, 0.96); border: 1.5px solid #ffd166; border-radius: 14px;
        box-shadow: 0 0 42px rgba(255, 180, 66, 0.34);
        opacity: 0; transform: scale(0.92); transition: opacity 0.25s ease 0.25s, transform 0.25s ease 0.25s;
      }
      .kf-curtain.open .kf-curtain-card { opacity: 1; transform: scale(1); }
      .kf-curtain-card h2 {
        font-family: 'Cinzel', serif; font-size: clamp(24px, 4.5vw, 36px);
        letter-spacing: 5px; margin: 0 0 4px; color: #ffd166;
      }
      .kf-curtain-card.lost h2 { color: #ff3b5c; }
      .kf-curtain-sub { font-size: 12px; letter-spacing: 2.5px; color: #9ec5b5; margin: 0 0 16px; }
      .kf-curtain-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 16px; }
      .kf-curtain-stats div { background: rgba(0,0,0,0.48); border: 1px solid rgba(255,255,255,0.14); border-radius: 8px; padding: 8px; }
      .kf-curtain-stats b { display: block; font-size: 18px; color: #00e5ff; }
      .kf-curtain-stats span { font-size: 10px; letter-spacing: 1px; color: #9ec5b5; }
      .kf-curtain-actions { display: flex; flex-direction: column; gap: 8px; }
      .kf-cbtn {
        font-family: inherit; font-size: 15px; font-weight: 900; letter-spacing: 2px;
        padding: 12px 18px; border-radius: 8px; cursor: pointer;
        background: #141f29; color: #fff; border: 1px solid rgba(255,209,102,0.45);
      }
      .kf-cbtn.primary { background: linear-gradient(90deg, #ffd166, #ff6b35); color: #05070a; border: none; }
      .kf-cbtn.danger { border-color: rgba(255,59,92,0.65); color: #ff8c9e; }

      .kf-pause-overlay {
        position: fixed; inset: 0; z-index: 80;
        display: flex; align-items: center; justify-content: center;
        background: rgba(4, 6, 10, 0.84); backdrop-filter: blur(5px);
        font-family: 'Rajdhani', sans-serif; color: #fff;
      }
      .kf-pause-box {
        width: min(380px, 90vw); padding: 24px 22px; text-align: center;
        background: rgba(9, 14, 20, 0.96); border: 1px solid #ffd166;
        border-radius: 14px; box-shadow: 0 0 36px rgba(255, 209, 102, 0.25);
      }
      .kf-pause-box h2 {
        font-family: 'Cinzel', serif; color: #ffd166; margin: 0 0 4px;
        letter-spacing: 5px; font-size: 28px;
      }
      .kf-pause-sub { font-size: 11px; letter-spacing: 2.5px; color: #9ec5b5; margin: 0 0 16px; }
      .kf-pause-menu { display: flex; flex-direction: column; gap: 9px; }
      .kf-pbtn {
        font-family: inherit; font-size: 14px; font-weight: 800; letter-spacing: 1.5px;
        padding: 11px 16px; border-radius: 8px; cursor: pointer;
        background: #141f29; color: #d6efe5; border: 1px solid rgba(255,209,102,0.35);
      }
      .kf-pbtn:hover { background: #1f3040; border-color: #ffd166; }
      .kf-pbtn.primary { background: linear-gradient(90deg, #ffd166, #ff6b35); color: #05070a; border: none; }
      .kf-pbtn.danger { border-color: rgba(255, 59, 92, 0.65); color: #ff8c9e; }
    `;
    document.head.appendChild(style);
  }

  _syncPresetPill(idx) {
    const safeIdx = ((idx % 3) + 3) % 3;
    this._activePresetIdx = safeIdx;
    this._refs.presetBtns?.forEach((b, i) => b.classList.toggle('on', i === safeIdx));
  }

  selectPreset(idx) {
    const safeIdx = ((idx % 3) + 3) % 3;
    this._syncPresetPill(safeIdx);
    const label = `C${safeIdx + 1}`;
    bus.emit('combo:preset_select', { index: safeIdx, id: label });
    bus.emit('combo:select_preset', { index: safeIdx, id: label });
    bus.emit('ui:toast', { text: `GREAT PRESET: ${label}`, ms: 1000 });
  }

  _showRoundCurtain(d = {}) {
    if (!this.curtainEl) return;
    const isWin = d.winner === 'player';
    const matchOver = !!d.matchOver;
    const card = this.curtainEl.querySelector('.kf-curtain-card');
    card?.classList.toggle('lost', !isWin);

    const titleEl = this.curtainEl.querySelector('[data-curtain-title]');
    const subEl = this.curtainEl.querySelector('[data-curtain-sub]');
    const scoreEl = this.curtainEl.querySelector('[data-curtain-score]');
    const dmgEl = this.curtainEl.querySelector('[data-curtain-dmg]');
    const copiedEl = this.curtainEl.querySelector('[data-curtain-copied]');

    if (titleEl) {
      titleEl.textContent = matchOver
        ? (isWin ? 'VICTORY' : 'DEFEATED')
        : (isWin ? `ROUND ${d.round} WON` : `ROUND ${d.round} LOST`);
    }
    if (subEl) {
      subEl.textContent = matchOver
        ? (isWin ? 'SHINOBI CHAMPION' : 'FALLEN IN BATTLE')
        : (d.nextRound === 3 ? 'FINAL ROUND AWAITS!' : `PREPARE FOR ROUND ${d.nextRound}`);
    }
    if (scoreEl) scoreEl.textContent = `${d.roundWins?.player ?? 0} - ${d.roundWins?.enemy ?? 0}`;
    if (dmgEl) dmgEl.textContent = String(d.damageDealt ?? 0);
    if (copiedEl) copiedEl.textContent = String(copyNinjaMemory.getDeck().length);

    this.curtainEl.querySelector('[data-curtain-next]')?.classList.toggle('kf-hidden', matchOver);
    this.curtainEl.querySelector('[data-curtain-rematch]')?.classList.toggle('kf-hidden', !matchOver);
    this.curtainEl.querySelector('[data-curtain-menu]')?.classList.toggle('kf-hidden', !matchOver);

    this.curtainEl.classList.remove('kf-hidden');
    requestAnimationFrame(() => this.curtainEl.classList.add('open'));
  }

  _hideRoundCurtain() {
    if (!this.curtainEl) return;
    this.curtainEl.classList.remove('open');
    this.curtainEl.classList.add('kf-hidden');
  }

  togglePause(forceState = null) {
    const canPause = stateMachine.is(STATES.PLAYING, STATES.CLASH, STATES.DOJO, STATES.PAUSED);
    if (!canPause && forceState !== false) return;

    const next = forceState !== null ? !!forceState : !this._paused;
    if (next === this._paused) return;
    this._paused = next;

    if (this._paused) {
      if (!stateMachine.is(STATES.PAUSED)) this._prevPlayState = stateMachine.current;
      stateMachine.set(STATES.PAUSED, null, true);
      inputManager.releaseAll();
      this.pauseModal?.classList.remove('kf-hidden');
      try { window.speechSynthesis?.pause?.(); } catch (_) {}
      bus.emit('game:paused', { paused: true });
    } else {
      this.pauseModal?.classList.add('kf-hidden');
      stateMachine.set(this._prevPlayState || STATES.PLAYING, null, true);
      try { window.speechSynthesis?.resume?.(); } catch (_) {}
      bus.emit('game:paused', { paused: false });
    }
  }

  _bindEvents() {
    this.curtainEl.querySelector('[data-curtain-next]')?.addEventListener('click', (e) => {
      e.preventDefault();
      this._hideRoundCurtain();
      bus.emit('match:next_round_click');
    });
    this.curtainEl.querySelector('[data-curtain-rematch]')?.addEventListener('click', (e) => {
      e.preventDefault();
      this._hideRoundCurtain();
      bus.emit('game:rematch');
    });
    this.curtainEl.querySelector('[data-curtain-menu]')?.addEventListener('click', (e) => {
      e.preventDefault();
      this._hideRoundCurtain();
      bus.emit('game:to_menu');
    });

    this._unsubs.push(bus.on('match:round_curtain', (d) => this._showRoundCurtain(d)));
    this._unsubs.push(bus.on('game:to_menu', () => this._hideRoundCurtain()));

    this._refs.presetBtns?.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const idx = Number(btn.dataset.presetBtn || 0);
        this.selectPreset(idx);
      });
    });

    this._unsubs.push(bus.on('combo:preset_changed', ({ index } = {}) => {
      if (index !== undefined) this._syncPresetPill(index);
    }));

    this.root.querySelector('[data-pause-btn]')?.addEventListener('click', (e) => {
      e.preventDefault();
      this.togglePause(true);
    });

    this.pauseModal.querySelector('[data-pause-resume]')?.addEventListener('click', () => {
      this.togglePause(false);
    });
    this.pauseModal.querySelector('[data-pause-restart]')?.addEventListener('click', () => {
      this._paused = false;
      this.pauseModal?.classList.add('kf-hidden');
      this._hideRoundCurtain();
      try { window.speechSynthesis?.resume?.(); } catch (_) {}
      bus.emit('game:paused', { paused: false });
      bus.emit('game:rematch');
    });
    this.pauseModal.querySelector('[data-pause-controls]')?.addEventListener('click', () => {
      bus.emit('ui:open_controls');
    });
    this.pauseModal.querySelector('[data-pause-quit]')?.addEventListener('click', () => {
      this._paused = false;
      this.pauseModal?.classList.add('kf-hidden');
      this._hideRoundCurtain();
      try { window.speechSynthesis?.cancel?.(); } catch (_) {}
      bus.emit('game:paused', { paused: false });
      bus.emit('game:to_menu');
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (elementManager.isWheelOpen()) return;
        if (stateMachine.is(STATES.PLAYING, STATES.CLASH, STATES.DOJO, STATES.PAUSED)) {
          e.preventDefault();
          this.togglePause();
        }
        return;
      }

      if (elementManager.isWheelOpen()) return;
      if (!stateMachine.is(STATES.PLAYING, STATES.DOJO, STATES.CLASH)) return;

      // KeyV cycles presets cleanly without colliding with Tab (switch_target)
      if (e.code === 'Digit1') this.selectPreset(0);
      else if (e.code === 'Digit2') this.selectPreset(1);
      else if (e.code === 'Digit3') this.selectPreset(2);
      else if (e.code === 'KeyV') {
        e.preventDefault();
        this.selectPreset((this._activePresetIdx + 1) % 3);
      }
    });

    this._unsubs.push(bus.on('ui:toggle_pause', () => this.togglePause()));
    this._unsubs.push(bus.on('ui:open_controls', () => {
      if (stateMachine.is(STATES.PLAYING, STATES.CLASH, STATES.DOJO)) {
        this.togglePause(true);
      }
    }));

    this._unsubs.push(bus.on(CONST.EVENTS.STATE_CHANGE, ({ state }) => {
      const show = [STATES.PLAYING, STATES.CLASH, STATES.PAUSED, STATES.DOJO].includes(state);
      this.root?.classList.toggle('kf-hidden', !show);
      if (state !== STATES.PAUSED && this._paused) {
        this._paused = false;
        this.pauseModal?.classList.add('kf-hidden');
      }
    }));

    this._unsubs.push(bus.on('match:start', () => {
      this._survivalActive = false;
      this._roundResults = [];
      this._hideRoundCurtain();
      this._refs.survivalPill?.classList.add('kf-hidden');
      this._refs.roundPipsWrap?.classList.remove('kf-hidden');
      this._refs.timer?.classList.remove('kf-hidden');
      this._refs.roundLabel?.classList.remove('kf-hidden');
    }));

    this._unsubs.push(bus.on('survival:wave_start', ({ wave = 1, kills = 0 } = {}) => {
      this._survivalActive = true;
      this._survivalWave = wave;
      this._survivalKills = kills;
      this._hideRoundCurtain();
      this._refs.survivalPill?.classList.remove('kf-hidden');
      if (this._refs.survivalPill) {
        this._refs.survivalPill.textContent = `WAVE ${wave} | KILLS: ${kills}`;
      }
      this._refs.roundPipsWrap?.classList.add('kf-hidden');
      this._refs.timer?.classList.add('kf-hidden');
      this._refs.roundLabel?.classList.add('kf-hidden');
    }));

    this._unsubs.push(bus.on('survival:stats_update', ({ wave, kills } = {}) => {
      if (wave !== undefined) this._survivalWave = wave;
      if (kills !== undefined) this._survivalKills = kills;
      if (this._refs.survivalPill && this._survivalActive) {
        this._refs.survivalPill.textContent = `WAVE ${this._survivalWave} | KILLS: ${this._survivalKills}`;
      }
    }));

    this._unsubs.push(bus.on(CONST.EVENTS.ROUND_END, (d) => {
      if (d?.winner === 'player' || d?.winner === 'enemy') {
        this._roundResults.push(d.winner);
      }
    }));

    this._unsubs.push(bus.on(CONST.EVENTS.DAMAGE_DEALT, (d) => {
      if (d?.isChip) return;
      this._p1ComboCount++;
      this._p1ComboTimer = 1.6;
    }));
    this._unsubs.push(bus.on(CONST.EVENTS.PLAYER_DAMAGED, (d) => {
      if (d?.isChip) return;
      this._cpuComboCount++;
      this._cpuComboTimer = 1.6;
    }));

    this._unsubs.push(bus.on(CONST.EVENTS.ROUND_START, () => {
      this._hideRoundCurtain();
      this._p1ComboCount = 0;
      this._p1ComboTimer = 0;
      this._cpuComboCount = 0;
      this._cpuComboTimer = 0;
      this._refs.p1Combo?.classList.add('kf-hidden');
      this._refs.cpuCombo?.classList.add('kf-hidden');
    }));
    this._unsubs.push(bus.on('element:changed', (d) => {
      if (!this._refs.elemBadge || !d) return;
      this._refs.elemBadge.textContent = `${(d.name || d.id || 'TEJAS').toUpperCase()}`;
      const hex = '#' + (d.color || 0x00e5ff).toString(16).padStart(6, '0');
      this._refs.elemBadge.style.borderColor = hex;
      this._refs.elemBadge.style.color = hex;
      this._refs.fusionBadge?.classList.toggle('kf-hidden', !d.fusionReady);
    }));
    this._unsubs.push(bus.on('element:fusion_ready', ({ label } = {}) => {
      if (this._refs.fusionBadge) {
        this._refs.fusionBadge.dataset.baseLabel = label || 'FUSION ACTIVE';
        this._refs.fusionBadge.classList.remove('kf-hidden');
        this._refs.fusionBadge.textContent = `⚡ ${this._refs.fusionBadge.dataset.baseLabel} (15s)`;
      }
    }));
    this._unsubs.push(bus.on(CONST.EVENTS.FORM_EVOLVE, (d) => {
      this._formName = d?.name || d?.formId?.toUpperCase() || 'EVOLVED';
      if (this._refs.formBadge) {
        this._refs.formBadge.textContent = `STAGE ${d?.stage || 2} — ${this._formName.toUpperCase()}`;
      }
    }));
    this._unsubs.push(bus.on('form:reset', () => {
      this._formName = 'BASIC';
      if (this._refs.formBadge) this._refs.formBadge.textContent = 'STAGE 1 — BASIC';
    }));

    if (!this._boundLoop) {
      this._boundLoop = true;
      bus.on('loop:tick', ({ dt }) => this.update(dt));
    }
  }

  update(dt) {
    if (!this.root || this.root.classList.contains('kf-hidden') || this._paused) return;

    const p = healthSystem.player;
    if (p) {
      const pFill = Math.max(0, Math.min(1, p.hp / (p.maxHp || 2400)));
      const pGhost = Math.max(0, Math.min(1, (p.ghostHp ?? p.hp) / (p.maxHp || 2400)));
      if (this._refs.hpFill) this._refs.hpFill.style.transform = `scaleX(${pFill})`;
      if (this._refs.hpGhost) this._refs.hpGhost.style.transform = `scaleX(${pGhost})`;
    }

    const allEnemies = (healthSystem.enemies || []).filter(Boolean);
    const aliveEnemies = allEnemies.filter((e) => e.alive !== false);
    if (allEnemies.length > 0) {
      const totalHp = allEnemies.reduce((sum, e) => sum + Math.max(0, e.hp || 0), 0);
      const totalGhost = allEnemies.reduce((sum, e) => sum + Math.max(0, e.ghostHp ?? e.hp ?? 0), 0);
      const totalMax = allEnemies.reduce((sum, e) => sum + (e.maxHp || 2400), 0) || 1;
      if (this._refs.ehpFill) this._refs.ehpFill.style.transform = `scaleX(${Math.max(0, Math.min(1, totalHp / totalMax))})`;
      if (this._refs.ehpGhost) this._refs.ehpGhost.style.transform = `scaleX(${Math.max(0, Math.min(1, totalGhost / totalMax))})`;

      if (this._refs.enemyCount) {
        if (allEnemies.length > 1) {
          this._refs.enemyCount.classList.remove('kf-hidden');
          this._refs.enemyCount.textContent = `1v${allEnemies.length}: ${aliveEnemies.length} LEFT`;
        } else {
          this._refs.enemyCount.classList.add('kf-hidden');
        }
      }
    }

    const boss = aliveEnemies.find((e) => e.isBoss);
    if (boss) {
      this._refs.bossBar?.classList.remove('kf-hidden');
      if (this._refs.bossFill) {
        this._refs.bossFill.style.transform = `scaleX(${Math.max(0, boss.hp / (boss.maxHp || 3600))})`;
      }
      if (this._refs.bossName) this._refs.bossName.textContent = (boss.name || 'SOVEREIGN BOSS').toUpperCase();
    } else {
      this._refs.bossBar?.classList.add('kf-hidden');
    }

    const target = p?.target || aliveEnemies[0] || null;
    const cam = cameraRig.camera;
    if (target && target.alive !== false && cam && this._refs.lockBox) {
      this._projVec.set(target.position.x, (target.position.y || 0) + 1.25, target.position.z || 0);
      this._projVec.project(cam);
      if (this._projVec.z >= -1 && this._projVec.z <= 1) {
        const sx = (this._projVec.x * 0.5 + 0.5) * window.innerWidth;
        const sy = (-this._projVec.y * 0.5 + 0.5) * window.innerHeight;
        this._refs.lockBox.style.left = `${sx}px`;
        this._refs.lockBox.style.top = `${sy}px`;
        this._refs.lockBox.classList.remove('kf-hidden');
      } else {
        this._refs.lockBox.classList.add('kf-hidden');
      }
    } else {
      this._refs.lockBox?.classList.add('kf-hidden');
    }

    const bars = energySystem.getBars();
    this._refs.energyBars?.forEach((el, idx) => el.classList.toggle('on', idx < bars));
    const mainEnemy = aliveEnemies[0] || null;
    if (mainEnemy) {
      const eEnergy = Math.round(((mainEnemy.energy ?? 60) / 100) * 2);
      this._refs.enemyEnergyBars?.forEach((el, idx) => el.classList.toggle('on', idx < eEnergy));
    }

    if (!this._survivalActive) {
      if (this._refs.timer) {
        this._refs.timer.textContent = String(Math.ceil(matchRules.roundTimer || 0)).padStart(2, '0');
      }
      if (this._refs.roundLabel) {
        this._refs.roundLabel.textContent = matchRules.isFinalRound() ? 'FINAL ROUND' : `ROUND ${matchRules.round || 1}`;
      }
      this._refs.roundPips?.forEach((el, idx) => {
        el.classList.remove('win', 'lose');
        const res = this._roundResults[idx];
        if (res === 'player') el.classList.add('win');
        else if (res === 'enemy') el.classList.add('lose');
      });
    }

    if (this._refs.fusionBadge && elementManager.fusionReady) {
      const sec = Math.max(0, elementManager.fusionTimer || 0).toFixed(0);
      this._refs.fusionBadge.classList.remove('kf-hidden');
      const base = this._refs.fusionBadge.dataset.baseLabel || 'FUSION ACTIVE';
      this._refs.fusionBadge.textContent = `⚡ ${base} (${sec}s)`;
    } else if (this._refs.fusionBadge && !elementManager.fusionReady) {
      this._refs.fusionBadge.classList.add('kf-hidden');
    }

    const awkPct = Math.min(100, awakeningSystem.value || 0);
    if (this._refs.awakenFill) this._refs.awakenFill.style.height = `${awkPct}%`;
    const ringEl = this.root.querySelector('.kf-awaken-ring');
    ringEl?.classList.toggle('ready', awakeningSystem.canEvolve());
    this._refs.greatPips?.forEach((el, idx) => el.classList.toggle('on', idx < (awakeningSystem.greatCharges || 0)));

    if (this._p1ComboTimer > 0) {
      this._p1ComboTimer -= dt;
      if (this._p1ComboCount >= 2 && this._refs.p1Combo) {
        this._refs.p1Combo.classList.remove('kf-hidden');
        this._refs.p1Combo.textContent = `P1: ${this._p1ComboCount}x COMBO!`;
      }
      if (this._p1ComboTimer <= 0) {
        this._p1ComboCount = 0;
        this._refs.p1Combo?.classList.add('kf-hidden');
      }
    }

    if (this._cpuComboTimer > 0) {
      this._cpuComboTimer -= dt;
      if (this._cpuComboCount >= 2 && this._refs.cpuCombo) {
        this._refs.cpuCombo.classList.remove('kf-hidden');
        this._refs.cpuCombo.textContent = `CPU: ${this._cpuComboCount}x COMBO!`;
      }
      if (this._cpuComboTimer <= 0) {
        this._cpuComboCount = 0;
        this._refs.cpuCombo?.classList.add('kf-hidden');
      }
    }
  }

  showToast(text) {
    bus.emit('banner:show', { title: text, sub: '', ms: 1100 });
  }
}

export const hud = new Hud();
