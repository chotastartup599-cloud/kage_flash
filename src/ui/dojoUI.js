// KAGE FLASH — Practice Dojo Overlay Panel
// Dummy modes (STATIC / AUTO-BLOCK / SPAR / COPY-TEST), Infinite HP/Energy, Instant Form Switcher, Telemetry.

import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { awakeningSystem } from '../stats/awakeningSystem.js';
import { energySystem } from '../stats/energySystem.js';
import { healthSystem } from '../stats/healthSystem.js';

export class DojoUI {
  constructor() {
    this.root = null;
    this.drawer = null;
    this._initialized = false;
    this._dummyMode = 'static';
    this._infinite = true;
    this._hits = 0;
    this._maxHits = 0;
    this._totalDmg = 0;
    this._unsubs = [];
  }

  init(parentEl = document.body) {
    if (this._initialized) return;
    this._initialized = true;
    this._injectStyles();

    this.root = document.createElement('div');
    this.root.id = 'kf-dojo-ui';
    this.root.className = 'kf-dojo-wrap kf-hidden';
    this.root.innerHTML = `
      <button class="kf-dojo-toggle" data-toggle>DOJO ⚙</button>
      <div class="kf-dojo-drawer kf-hidden" data-drawer>
        <h3>PRACTICE SETTINGS</h3>
        <label>Dummy Mode
          <select data-dummy-mode>
            <option value="static">STATIC</option>
            <option value="autoblock">AUTO-BLOCK</option>
            <option value="spar">SPAR / AGGRESSIVE</option>
            <option value="copytest">COPY-TEST</option>
          </select>
        </label>
        <label><input type="checkbox" data-inf-toggle checked /> Infinite HP / Energy</label>
        <label><input type="checkbox" data-train-ai /> Train AI from Practice</label>

        <h3>INSTANT FORM</h3>
        <div class="kf-dojo-forms">
          <button data-form="basic">BASE</button>
          <button data-form="advanced">ADVANCED</button>
          <button data-form="ultimate">ULTIMATE</button>
        </div>

        <div class="kf-dojo-telemetry">
          <div>COMBO HITS: <b data-hits>0</b></div>
          <div>MAX RECORD: <b data-max-hits>0</b></div>
          <div>TOTAL DMG: <b data-dmg>0</b></div>
          <div class="kf-input-tape" data-tape>—</div>
        </div>
      </div>
    `;
    parentEl.appendChild(this.root);

    this.drawer = this.root.querySelector('[data-drawer]');
    this._bind();
  }

  _injectStyles() {
    if (document.getElementById('kf-dojo-styles')) return;
    const style = document.createElement('style');
    style.id = 'kf-dojo-styles';
    style.textContent = `
      .kf-dojo-wrap.kf-hidden { display: none !important; }
      .kf-dojo-wrap {
        position: fixed; top: 96px; right: 14px; z-index: 35; font-family: 'Rajdhani', sans-serif; color: #fff;
      }
      .kf-dojo-toggle {
        pointer-events: auto; cursor: pointer; padding: 7px 12px; border-radius: 8px;
        background: rgba(8,16,22,0.85); border: 1px solid #00e5ff; color: #00e5ff;
        font-weight: 800; font-size: 12px; letter-spacing: 1px;
      }
      .kf-dojo-drawer {
        margin-top: 8px; width: 220px; padding: 12px; border-radius: 10px;
        background: rgba(6,10,16,0.92); border: 1px solid #334; box-shadow: 0 0 20px rgba(0,0,0,0.6);
        pointer-events: auto; display: flex; flex-direction: column; gap: 8px;
      }
      .kf-dojo-drawer.kf-hidden { display: none; }
      .kf-dojo-drawer h3 { font-size: 11px; letter-spacing: 2px; color: #ffd166; margin: 0; }
      .kf-dojo-drawer label { font-size: 12px; display: flex; flex-direction: column; gap: 4px; }
      .kf-dojo-drawer select {
        background: #101a22; color: #fff; border: 1px solid #2e8b57; border-radius: 5px; padding: 4px; font-size: 12px;
      }
      .kf-dojo-forms { display: flex; gap: 4px; }
      .kf-dojo-forms button {
        flex: 1; font-family: inherit; font-size: 10px; font-weight: 800; padding: 6px 4px;
        background: #142029; color: #fff; border: 1px solid #3ddc84; border-radius: 5px; cursor: pointer;
      }
      .kf-dojo-telemetry { font-size: 12px; background: rgba(0,0,0,0.4); padding: 6px 8px; border-radius: 6px; }
      .kf-dojo-telemetry b { color: #00e5ff; }
      .kf-input-tape { font-size: 10px; color: #9ec5b5; margin-top: 4px; word-break: break-word; }
    `;
    document.head.appendChild(style);
  }

  _bind() {
    this.root.querySelector('[data-toggle]')?.addEventListener('click', () => {
      this.drawer?.classList.toggle('kf-hidden');
    });

    this.root.querySelector('[data-dummy-mode]')?.addEventListener('change', (e) => {
      this._dummyMode = e.target.value;
      bus.emit('dojo:dummy_mode', { mode: this._dummyMode });
    });

    this.root.querySelector('[data-inf-toggle]')?.addEventListener('change', (e) => {
      this._infinite = e.target.checked;
      bus.emit('dojo:infinite_toggle', { enabled: this._infinite });
    });

    this.root.querySelector('[data-train-ai]')?.addEventListener('change', (e) => {
      bus.emit('dojo:train_ai_toggle', { enabled: e.target.checked });
    });

    this.root.querySelectorAll('[data-form]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const form = btn.dataset.form;
        bus.emit('dojo:set_form', { formId: form });
      });
    });

    this._unsubs.push(bus.on(bus ? 'state:change' : 'noop', ({ state }) => {
      const show = state === STATES.DOJO;
      this.root?.classList.toggle('kf-hidden', !show);
    }));
    this._unsubs.push(bus.on('hit:landed', () => {
      this._hits++;
      if (this._hits > this._maxHits) this._maxHits = this._hits;
      this._updateTelemetry();
    }));
    this._unsubs.push(bus.on('great:step', (d) => {
      const tape = this.root.querySelector('[data-tape]');
      if (tape) tape.textContent = `[${d.blockId}] ✓`;
    }));
    this._unsubs.push(bus.on('round:reset', () => {
      this._hits = 0;
      this._updateTelemetry();
    }));
  }

  _updateTelemetry() {
    const h = this.root.querySelector('[data-hits]');
    const m = this.root.querySelector('[data-max-hits]');
    if (h) h.textContent = String(this._hits);
    if (m) m.textContent = String(this._maxHits);
  }

  forceShow(v) {
    this.root?.classList.toggle('kf-hidden', !v);
  }
}

export const dojoUI = new DojoUI();