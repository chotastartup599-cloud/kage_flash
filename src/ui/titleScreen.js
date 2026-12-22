// KAGE FLASH — Title Screen + Infinite Survival Mode + Sovereign Boss + Armory + Controls Guide
// Includes [ ♾ INFINITE SURVIVAL ] mode button, updated 2400 HP / Wheel / C1-C3 guide, and Fullscreen lock.

import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { LADDER_STAGES } from '../ai/ladderData.js';
import { ARMORY_WEAPONS, getEquippedWeapon, setEquippedWeapon } from '../characters/fighterRig.js';
import { toggleMobileFullscreen } from './touchControls.js';

export class TitleScreen {
  constructor() {
    this.root = null;
    this.vsRoot = null;
    this.armoryModal = null;
    this.controlsModal = null;
    this._initialized = false;
    this._unsubs = [];
    this._selectedStage = 1;
  }

  init(parentEl = document.body) {
    if (this._initialized) return;
    this._initialized = true;
    this._injectStyles();

    this.root = document.createElement('div');
    this.root.id = 'kf-title';
    this.root.className = 'kf-overlay';
    this.root.innerHTML = `
      <div class="kf-title-card">
        <div class="kf-top-actions">
          <button class="kf-pill-btn" data-open-controls>? CONTROLS</button>
          <button class="kf-pill-btn" data-toggle-fs>⛶ FULLSCREEN</button>
        </div>

        <h1 class="kf-logo">KAGE FLASH</h1>
        <p class="kf-sub">SHINOBI & ELEMENTAL DUEL</p>

        <div class="kf-equipped-pill" data-equipped-pill>
          EQUIPPED: <b>${getEquippedWeapon().name.toUpperCase()}</b>
        </div>

        <div class="kf-menu">
          <button class="kf-btn primary" data-mode="1v1">1v1 DUEL</button>
          <button class="kf-btn survival" data-mode="survival">♾ INFINITE SURVIVAL</button>
          <button class="kf-btn" data-mode="1v2">1v2 SURVIVAL</button>
          <button class="kf-btn boss" data-mode="boss">👹 SOVEREIGN BOSS</button>
          <button class="kf-btn" data-mode="ladder">SHINOBI LADDER (6 STAGES)</button>
          <button class="kf-btn armory" data-mode="armory">⚔ ARMORY (WEAPONS)</button>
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

      <div class="kf-armory-modal kf-hidden" data-armory-modal>
        <div class="kf-armory-box">
          <h2>SHINOBI ARMORY</h2>
          <p class="kf-armory-sub">SELECT YOUR SIGNATURE WEAPON</p>
          <div class="kf-armory-grid" data-armory-grid></div>
          <button class="kf-btn primary small" data-close-armory>CONFIRM & CLOSE</button>
        </div>
      </div>
    `;
    parentEl.appendChild(this.root);

    this.controlsModal = document.createElement('div');
    this.controlsModal.id = 'kf-controls-modal';
    this.controlsModal.className = 'kf-armory-modal kf-hidden';
    this.controlsModal.innerHTML = `
      <div class="kf-armory-box kf-controls-box">
        <h2>CONTROLS & PRO TRICKS</h2>
        <p class="kf-armory-sub">SHADOW FIGHT 2 DIRECTIONAL MATRIX + CHAKRA WHEEL</p>

        <div class="kf-ctrl-grid">
          <div class="kf-ctrl-card">
            <h4>⌨ LAPTOP KEYBOARD & MOUSE</h4>
            <ul>
              <li><b>A / D</b> or <b>← / →</b> : Move Left / Right</li>
              <li><b>W / ↑ / Space</b> : Jump | <b>S / ↓</b> : Crouch</li>
              <li><b>J</b> or <b>Left-Click</b> : ATK (Punch / Blade)</li>
              <li><b>K</b> or <b>Right-Click</b> : KICK (<b>Hold</b> = Block)</li>
              <li><b>L / E</b> : Kunai / Yellow Flash (<b>Back+TP</b> = Backflip)</li>
              <li><b>U / Q</b> : <b>Tap</b> = Cast Element | <b>Hold</b> = Chakra Wheel</li>
              <li><b>1 / 2 / 3</b> or <b>Tab</b> : Switch GREAT Preset (C1/C2/C3)</li>
              <li><b>I / C</b> : Shadow Clone | <b>O / R</b> : GREAT | <b>G</b> : EVOLVE</li>
            </ul>
          </div>

          <div class="kf-ctrl-card">
            <h4>🥋 9-MOVE DIRECTIONAL MATRIX</h4>
            <ul>
              <li><b>Neutral + ATK</b> : 3-Hit Punch / Sword Combo</li>
              <li><b>Forward + ATK</b> : Lunging Thrust Dash</li>
              <li><b>Down + ATK</b> : Rising Uppercut Launcher</li>
              <li><b>Air + ATK</b> : Air Downward Cleave</li>
              <li><b>Neutral + KICK</b> : 3-Hit Kick → Tornado Kick!</li>
              <li><b>Forward + KICK</b> : High Face Kick (Head Hit)</li>
              <li><b>Air / Up + KICK</b> : Flying Dragon Jump Kick</li>
              <li><b>Back + KICK</b> : 360° Spinning Hook Kick (In Place)</li>
              <li><b>Down + KICK</b> : Low Ankle Sweep (Knockdown!)</li>
            </ul>
          </div>
        </div>

        <div class="kf-ctrl-card full">
          <h4>⚡ ELEMENTAL WHEEL & PRO TRICKS</h4>
          <p>
            <b>Hold ELM (U/Q):</b> Slows time to <b>0.25x</b> & opens the 5-Element Yin-Yang Wheel. Select <b>1 node</b> to equip, or <b>2 nodes</b> for <b>15s 2-Element Fusion</b>!<br/>
            <b>Tap ELM (U/Q):</b> Casts your Element's signature jutsu (or Fusion Blast) for <b>15 Energy</b>!<br/>
            <b>Infinite Survival:</b> Defeat endless escalating waves (+35% HP heal per wave). From Wave 3+, watch out for Dark-Crimson Shadow Clones!
          </p>
        </div>

        <button class="kf-btn primary small" data-close-controls>GOT IT</button>
      </div>
    `;
    parentEl.appendChild(this.controlsModal);

    this.armoryModal = this.root.querySelector('[data-armory-modal]');

    this.vsRoot = document.createElement('div');
    this.vsRoot.id = 'kf-vs';
    this.vsRoot.className = 'kf-overlay kf-hidden';
    this.vsRoot.innerHTML = `
      <div class="kf-vs-wrap">
        <div class="kf-vs-side left">
          <h2>YOU</h2>
          <p data-vs-mode>1v1 DUEL</p>
          <small data-vs-weapon style="display:block;margin-top:6px;color:#ffd166;letter-spacing:1.5px;"></small>
        </div>
        <div class="kf-vs-mid">VS</div>
        <div class="kf-vs-side right">
          <h2 data-vs-enemy>OPPONENT</h2>
          <p data-vs-sub>GET READY</p>
        </div>
      </div>
    `;
    parentEl.appendChild(this.vsRoot);

    this._renderArmory();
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
        width: min(460px, 92vw); max-height: 92vh; overflow-y: auto; text-align: center; padding: 18px 22px;
        background: rgba(8, 14, 20, 0.92); border: 1px solid #ffd166;
        border-radius: 14px; box-shadow: 0 0 36px rgba(255, 140, 66, 0.25);
      }
      .kf-top-actions { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
      .kf-pill-btn {
        font-family: inherit; font-size: 11px; font-weight: 800; letter-spacing: 1.2px;
        padding: 5px 10px; border-radius: 6px; cursor: pointer;
        background: rgba(255, 209, 102, 0.1); color: #ffd166;
        border: 1px solid rgba(255, 209, 102, 0.5);
      }
      .kf-pill-btn:hover { background: rgba(255, 209, 102, 0.25); }
      .kf-logo {
        font-family: 'Cinzel', serif; font-size: clamp(30px, 6vw, 48px);
        letter-spacing: 8px; color: #ffd166; margin: 0;
        text-shadow: 0 0 20px rgba(255, 107, 53, 0.65);
      }
      .kf-sub { font-size: 12px; letter-spacing: 4px; color: #9ec5b5; margin: 4px 0 10px; }
      .kf-equipped-pill {
        font-size: 11px; letter-spacing: 1.5px; color: #90e0ef; margin-bottom: 12px;
        padding: 4px 10px; border-radius: 6px; background: rgba(0, 229, 255, 0.08);
        border: 1px solid rgba(0, 229, 255, 0.3); display: inline-block;
      }
      .kf-equipped-pill b { color: #ffd166; }
      .kf-menu { display: flex; flex-direction: column; gap: 7px; }
      .kf-btn {
        font-family: inherit; font-size: 14px; font-weight: 800; letter-spacing: 1.5px;
        padding: 10px 16px; cursor: pointer; color: #d0f5e4;
        background: #121b22; border: 1px solid #2b4c44; border-radius: 8px;
        transform: skewX(-8deg); transition: transform 0.08s, background 0.12s;
      }
      .kf-btn:hover { background: #1d2f38; transform: skewX(-8deg) scale(1.02); }
      .kf-btn.primary { color: #05070a; border: none; background: linear-gradient(90deg, #ffd166, #ff6b35); }
      .kf-btn.survival {
        border-color: #38f2b8; color: #b8ffea;
        background: linear-gradient(90deg, rgba(10, 62, 54, 0.8), rgba(14, 42, 68, 0.85));
        box-shadow: 0 0 14px rgba(56, 242, 184, 0.25);
      }
      .kf-btn.boss {
        border-color: #ff2a4c; color: #ffd6de;
        background: linear-gradient(90deg, rgba(114, 9, 183, 0.65), rgba(217, 4, 41, 0.72));
        box-shadow: 0 0 14px rgba(255, 42, 76, 0.35);
      }
      .kf-btn.armory { border-color: #00e5ff; color: #90e0ef; background: rgba(0, 48, 64, 0.65); }
      .kf-btn.small { font-size: 12px; padding: 9px 16px; margin-top: 10px; }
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

      .kf-armory-modal {
        position: fixed; inset: 0; z-index: 95;
        display: flex; align-items: center; justify-content: center;
        background: rgba(3, 5, 10, 0.88); backdrop-filter: blur(6px);
        font-family: 'Rajdhani', sans-serif; color: #fff;
      }
      .kf-armory-modal.kf-hidden { display: none !important; }
      .kf-armory-box {
        width: min(640px, 94vw); max-height: 90vh; overflow-y: auto; padding: 20px;
        background: #0b1118; border: 1px solid #ffd166; border-radius: 14px;
        text-align: center; box-shadow: 0 0 34px rgba(255, 209, 102, 0.28);
      }
      .kf-controls-box { width: min(760px, 95vw); }
      .kf-armory-box h2 { font-family: 'Cinzel', serif; color: #ffd166; margin: 0 0 4px; letter-spacing: 3px; }
      .kf-armory-sub { font-size: 11px; letter-spacing: 2px; color: #9ec5b5; margin: 0 0 14px; }
      .kf-armory-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px; }
      .kf-weapon-card {
        text-align: left; padding: 12px 14px; border-radius: 10px; cursor: pointer;
        background: rgba(18, 28, 38, 0.85); border: 1px solid rgba(255,255,255,0.18);
        transition: border-color 0.12s, transform 0.1s;
      }
      .kf-weapon-card:hover { transform: translateY(-2px); border-color: #ffd166; }
      .kf-weapon-card.equipped {
        border-color: #00e5ff; background: rgba(0, 62, 82, 0.52);
        box-shadow: 0 0 16px rgba(0, 229, 255, 0.28);
      }
      .kf-weapon-card h4 { margin: 0 0 4px; font-size: 15px; color: #fff; }
      .kf-weapon-card p { margin: 0 0 8px; font-size: 12px; color: #b7d7cc; }
      .kf-weapon-tag {
        display: inline-block; font-size: 10px; font-weight: 800; letter-spacing: 1.5px;
        padding: 3px 8px; border-radius: 4px; background: #1e2d3a; color: #9ec5b5;
      }
      .kf-weapon-card.equipped .kf-weapon-tag { background: #00e5ff; color: #04070a; }
      .kf-ctrl-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 10px; text-align: left; }
      .kf-ctrl-card { background: rgba(14, 22, 30, 0.88); border: 1px solid rgba(255, 209, 102, 0.3); border-radius: 10px; padding: 12px 14px; }
      .kf-ctrl-card.full { margin-top: 10px; text-align: left; }
      .kf-ctrl-card h4 { margin: 0 0 8px; font-size: 13px; letter-spacing: 1.5px; color: #ffd166; }
      .kf-ctrl-card ul { margin: 0; padding-left: 16px; font-size: 12px; line-height: 1.6; color: #d6efe5; }
      .kf-ctrl-card p { margin: 0; font-size: 12px; line-height: 1.65; color: #d6efe5; }
      .kf-ctrl-card b { color: #ffe066; }
      .kf-vs-wrap { display: flex; align-items: center; justify-content: center; gap: 32px; width: min(760px, 94vw); padding: 30px; }
      .kf-vs-side { flex: 1; text-align: center; }
      .kf-vs-side h2 { font-size: 26px; letter-spacing: 3px; margin: 0 0 6px; color: #00e5ff; }
      .kf-vs-side.right h2 { color: #ff3b5c; }
      .kf-vs-side p { font-size: 13px; color: #9ec5b5; letter-spacing: 2px; margin: 0; }
      .kf-vs-mid { font-family: 'Cinzel', serif; font-size: 44px; font-weight: 900; color: #ffd166; text-shadow: 0 0 18px #ff6b35; }
    `;
    document.head.appendChild(style);
  }

  _renderArmory() {
    const grid = this.root?.querySelector('[data-armory-grid]');
    const pill = this.root?.querySelector('[data-equipped-pill] b');
    if (!grid) return;

    const equipped = getEquippedWeapon();
    if (pill) pill.textContent = equipped.name.toUpperCase();

    grid.innerHTML = '';
    for (const w of Object.values(ARMORY_WEAPONS)) {
      const isEq = w.id === equipped.id;
      const card = document.createElement('div');
      card.className = `kf-weapon-card ${isEq ? 'equipped' : ''}`;
      card.innerHTML = `
        <h4 style="color:#${w.color.toString(16).padStart(6, '0')}">${w.name}</h4>
        <p>${w.desc}</p>
        <span class="kf-weapon-tag">${isEq ? '✓ EQUIPPED' : 'EQUIP'}</span>
      `;
      card.addEventListener('click', () => {
        setEquippedWeapon(w.id);
        bus.emit(CONST.EVENTS.UI_CLICK, 'armory_equip');
        this._renderArmory();
      });
      grid.appendChild(card);
    }
  }

  openControls() {
    this.controlsModal?.classList.remove('kf-hidden');
  }

  closeControls() {
    this.controlsModal?.classList.add('kf-hidden');
    bus.emit('ui:close_controls');
  }

  _bind() {
    this.root.addEventListener('click', (e) => {
      if (e.target.closest('[data-open-controls]')) {
        this.openControls();
        return;
      }
      if (e.target.closest('[data-toggle-fs]')) {
        toggleMobileFullscreen();
        return;
      }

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
      } else if (mode === 'survival') {
        this.showVsScreen('INFINITE SURVIVAL', 'ENDLESS WAVES');
        this.hide();
        setTimeout(() => {
          this.hideVs();
          bus.emit('game:start_survival');
        }, COMBAT_BALANCE.MATCH.VS_SCREEN_TIME * 1000);
      } else if (mode === 'boss') {
        this.showVsScreen('BOSS MODE', 'SOVEREIGN BOSS');
        this.hide();
        setTimeout(() => {
          this.hideVs();
          bus.emit('game:start_boss');
        }, COMBAT_BALANCE.MATCH.VS_SCREEN_TIME * 1000);
      } else if (mode === 'ladder') {
        this._showLadderPicker();
      } else if (mode === 'armory') {
        this._renderArmory();
        this.armoryModal?.classList.remove('kf-hidden');
      } else if (mode === 'dojo') {
        this.hide();
        bus.emit('game:enter_dojo');
      } else if (mode === 'combolab') {
        bus.emit('ui:open_combolab');
      } else if (mode === 'scroll') {
        bus.emit('ui:open_scroll');
      }
    });

    this.root.querySelector('[data-close-armory]')?.addEventListener('click', () => {
      this.armoryModal?.classList.add('kf-hidden');
    });

    this.controlsModal?.querySelector('[data-close-controls]')?.addEventListener('click', () => {
      this.closeControls();
    });

    bus.on('ui:open_controls', () => this.openControls());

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
    const weaponEl = this.vsRoot.querySelector('[data-vs-weapon]');
    if (modeEl) modeEl.textContent = mode.toUpperCase();
    if (enemyEl) enemyEl.textContent = enemyTitle;
    if (weaponEl) weaponEl.textContent = `WEAPON: ${getEquippedWeapon().name.toUpperCase()}`;
    this.vsRoot.classList.remove('kf-hidden');
  }

  hideVs() {
    this.vsRoot?.classList.add('kf-hidden');
  }

  show() {
    this._renderArmory();
    this.armoryModal?.classList.add('kf-hidden');
    this.root?.classList.remove('kf-hidden');
    this.hideVs();
  }

  hide() {
    this.armoryModal?.classList.add('kf-hidden');
    this.root?.classList.add('kf-hidden');
  }
}

export const titleScreen = new TitleScreen();
