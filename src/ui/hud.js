// KAGE FLASH — Main Combat HUD
// Slanted HP bars with ghost trail, Energy 4-bar, Awakening Ring, GREAT Charge pips,
// Round Timer + Pips, Combo Counter, Form Badge, Boss Health Bar, Target Lock Box.

import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { healthSystem } from '../stats/healthSystem.js';
import { energySystem } from '../stats/energySystem.js';
import { awakeningSystem } from '../stats/awakeningSystem.js';
import { matchRules } from '../stats/matchRules.js';

export class Hud {
  constructor() {
    this.root = null;
    this._initialized = false;
    this._unsubs = [];
    this._comboCount = 0;
    this._comboTimer = 0;
    this._refs = {};
    this._boundLoop = false;
    this._formName = 'BASIC';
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
          </div>
        </div>

        <div class="kf-hud-center">
          <div class="kf-timer" data-timer>99</div>
          <div class="kf-round-pips" data-round-pips>
            <i></i><i></i><i></i>
          </div>
          <div class="kf-round-label" data-round-label>ROUND 1</div>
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
        <div class="kf-combo-pop kf-hidden" data-combo-pop>3x COMBO!</div>
      </div>

      <div class="kf-lock-box kf-hidden" data-lock-box>LOCK</div>
    `;
    parentEl.appendChild(this.root);

    // Cache refs
    const q = (sel) => this.root.querySelector(sel);
    this._refs = {
      hpFill: q('[data-hp-fill]'),
      hpGhost: q('[data-hp-ghost]'),
      ehpFill: q('[data-ehp-fill]'),
      ehpGhost: q('[data-ehp-ghost]'),
      energyBars: [...this.root.querySelectorAll('[data-energy-bars] span')],
      enemyEnergyBars: [...this.root.querySelectorAll('[data-enemy-energy] span')],
      timer: q('[data-timer]'),
      roundPips: [...this.root.querySelectorAll('[data-round-pips] i')],
      roundLabel: q('[data-round-label]'),
      bossBar: q('[data-boss-bar]'),
      bossName: q('[data-boss-name]'),
      bossFill: q('[data-boss-fill]'),
      formBadge: q('[data-form-badge]'),
      awakenFill: q('[data-awaken-fill]'),
      greatPips: [...this.root.querySelectorAll('[data-great-pips] i')],
      elemBadge: q('[data-elem-badge]'),
      comboPop: q('[data-combo-pop]'),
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
      .kf-fighter-card { display: flex; align-items: center; gap: 10px; width: 38%; }
      .kf-fighter-card.right { justify-content: flex-end; }
      .kf-portrait {
        width: 52px; height: 52px; border-radius: 50%;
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

      .kf-hud-center { display: flex; flex-direction: column; align-items: center; min-width: 110px; }
      .kf-timer { font-size: 32px; font-weight: 800; color: #ffe066; text-shadow: 0 2px 0 #000; line-height: 1; }
      .kf-round-pips { display: flex; gap: 6px; margin-top: 4px; }
      .kf-round-pips i { width: 10px; height: 10px; border-radius: 50%; background: #222; border: 1px solid #777; }
      .kf-round-pips i.win { background: #3ddc84; border-color: #3ddc84; box-shadow: 0 0 8px #3ddc84; }
      .kf-round-pips i.lose { background: #ff2a4c; border-color: #ff2a4c; }
      .kf-round-label { font-size: 11px; letter-spacing: 2px; color: #9ec5b5; margin-top: 2px; }

      .kf-boss-bar {
        position: absolute; top: 86px; left: 50%; transform: translateX(-50%);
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
        position: absolute; right: 16px; bottom: 18px; display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
      }
      .kf-elem-badge {
        padding: 5px 10px; border-radius: 6px; font-size: 12px; font-weight: 800; letter-spacing: 1px;
        background: rgba(0,0,0,0.7); border: 1px solid #00e5ff; color: #00e5ff;
      }
      .kf-combo-pop {
        font-size: 22px; font-weight: 900; font-style: italic; color: #ffe066;
        text-shadow: 0 0 12px #ff8c42, 0 2px 0 #000;
      }
      .kf-lock-box {
        position: absolute; border: 2px solid #ffe066; border-radius: 5px;
        transform: translate(-50%, -50%);
        box-shadow: 0 0 10px rgba(255,209,102,0.65);
        font-size: 10px; font-weight: 800; color: #ffe066; padding: 1px 4px;
        background: rgba(0,0,0,0.4);
      }
    `;
    document.head.appendChild(style);
  }

  _bindEvents() {
    this._unsubs.push(bus.on(CONST.EVENTS.STATE_CHANGE, ({ state }) => {
      const show = [STATES.PLAYING, STATES.CLASH, STATES.PAUSED, STATES.DOJO].includes(state);
      this.root?.classList.toggle('kf-hidden', !show);
    }));
    this._unsubs.push(bus.on(CONST.EVENTS.HIT_LANDED, () => {
      this._comboCount++;
      this._comboTimer = 1.4;
    }));
    this._unsubs.push(bus.on(CONST.EVENTS.ROUND_START, () => {
      this._comboCount = 0;
      this._comboTimer = 0;
      this._refs.comboPop?.classList.add('kf-hidden');
    }));
    this._unsubs.push(bus.on('element:changed', (d) => {
      if (!this._refs.elemBadge || !d) return;
      this._refs.elemBadge.textContent = `${(d.name || d.id || 'TEJAS').toUpperCase()}`;
      const hex = '#' + (d.color || 0x00e5ff).toString(16).padStart(6, '0');
      this._refs.elemBadge.style.borderColor = hex;
      this._refs.elemBadge.style.color = hex;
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
    if (!this.root || this.root.classList.contains('kf-hidden')) return;

    // Player HP
    const p = healthSystem.player;
    if (p) {
      const pFill = Math.max(0, Math.min(1, p.hp / (p.maxHp || 1000)));
      const pGhost = Math.max(0, Math.min(1, (p.ghostHp ?? p.hp) / (p.maxHp || 1000)));
      if (this._refs.hpFill) this._refs.hpFill.style.transform = `scaleX(${pFill})`;
      if (this._refs.hpGhost) this._refs.hpGhost.style.transform = `scaleX(${pGhost})`;
    }

    // Active enemy HP + Boss bar
    const aliveEnemies = (healthSystem.enemies || []).filter((e) => e && e.alive !== false);
    const mainEnemy = aliveEnemies[0] || null;
    if (mainEnemy) {
      const eFill = Math.max(0, Math.min(1, mainEnemy.hp / (mainEnemy.maxHp || 1000)));
      const eGhost = Math.max(0, Math.min(1, (mainEnemy.ghostHp ?? mainEnemy.hp) / (mainEnemy.maxHp || 1000)));
      if (this._refs.ehpFill) this._refs.ehpFill.style.transform = `scaleX(${eFill})`;
      if (this._refs.ehpGhost) this._refs.ehpGhost.style.transform = `scaleX(${eGhost})`;
    }

    const boss = aliveEnemies.find((e) => e.isBoss);
    if (boss) {
      this._refs.bossBar?.classList.remove('kf-hidden');
      if (this._refs.bossFill) {
        this._refs.bossFill.style.transform = `scaleX(${Math.max(0, boss.hp / (boss.maxHp || 1200))})`;
      }
      if (this._refs.bossName) this._refs.bossName.textContent = (boss.name || 'BOSS').toUpperCase();
    } else {
      this._refs.bossBar?.classList.add('kf-hidden');
    }

    // Energy 4-bars
    const bars = energySystem.getBars();
    this._refs.energyBars?.forEach((el, idx) => {
      el.classList.toggle('on', idx < bars);
    });
    if (mainEnemy) {
      const eEnergy = Math.round(((mainEnemy.energy ?? 60) / 100) * 2);
      this._refs.enemyEnergyBars?.forEach((el, idx) => el.classList.toggle('on', idx < eEnergy));
    }

    // Timer & round pips
    if (this._refs.timer) {
      this._refs.timer.textContent = String(Math.ceil(matchRules.roundTimer || 0)).padStart(2, '0');
    }
    if (this._refs.roundLabel) {
      this._refs.roundLabel.textContent = matchRules.isFinalRound() ? 'FINAL ROUND' : `ROUND ${matchRules.round || 1}`;
    }
    this._refs.roundPips?.forEach((el, idx) => {
      el.classList.remove('win', 'lose');
      const pWins = matchRules.roundWins?.player || 0;
      const eWins = matchRules.roundWins?.enemy || 0;
      if (idx < pWins) el.classList.add('win');
      else if (idx < pWins + eWins) el.classList.add('lose');
    });

    // Awakening + GREAT pips
    const awkPct = Math.min(100, awakeningSystem.value || 0);
    if (this._refs.awakenFill) this._refs.awakenFill.style.height = `${awkPct}%`;
    const ringEl = this.root.querySelector('.kf-awaken-ring');
    ringEl?.classList.toggle('ready', awakeningSystem.canEvolve());
    this._refs.greatPips?.forEach((el, idx) => {
      el.classList.toggle('on', idx < (awakeningSystem.greatCharges || 0));
    });

    // Combo counter
    if (this._comboTimer > 0) {
      this._comboTimer -= dt;
      if (this._comboCount >= 2) {
        this._refs.comboPop?.classList.remove('kf-hidden');
        if (this._refs.comboPop) this._refs.comboPop.textContent = `${this._comboCount}x COMBO!`;
      }
      if (this._comboTimer <= 0) {
        this._comboCount = 0;
        this._refs.comboPop?.classList.add('kf-hidden');
      }
    }
  }

  showToast(text) {
    bus.emit('banner:show', { title: text, sub: '', ms: 1100 });
  }
}

export const hud = new Hud();