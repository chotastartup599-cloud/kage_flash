// KAGE FLASH — Zero-AI Practice Dojo Overlay (Live Damage Telemetry + Punching Bag Reset)
// Updates LAST DMG, TOTAL DMG, COMBO HITS, MAX RECORD, and INPUT TAPE live on both
// damage:dealt AND dojo:bag_hit events, with a compact Reset Position / Bag button.

import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { STATES } from '../core/stateMachine.js';
import { arenaScene } from '../scene/arenaScene.js';

export class DojoUI {
  constructor() {
    this.root = null;
    this.drawer = null;
    this._initialized = false;
    this._infinite = true;
    this._hits = 0;
    this._maxHits = 0;
    this._lastDmg = 0;
    this._totalDmg = 0;
    this._hitResetTimer = null;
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
        <h3>PRACTICE DOJO (ZERO AI)</h3>
        <label><input type="checkbox" data-inf-toggle checked /> Infinite HP / Energy</label>

        <h3>INSTANT FORM</h3>
        <div class="kf-dojo-forms">
          <button data-form="basic">BASE</button>
          <button data-form="advanced">ADV</button>
          <button data-form="ultimate">ULT</button>
        </div>

        <button type="button" class="kf-dojo-reset" data-reset-bag>↻ RESET POSITION / BAG</button>

        <div class="kf-dojo-telemetry">
          <div>COMBO HITS: <b data-hits>0</b></div>
          <div>MAX RECORD: <b data-max-hits>0</b></div>
          <div>LAST DMG: <b data-last-dmg>0</b></div>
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
        position: fixed; top: 96px; left: 14px; z-index: 35; font-family: 'Rajdhani', sans-serif; color: #fff;
      }
      .kf-dojo-toggle {
        pointer-events: auto; cursor: pointer; padding: 6px 12px; border-radius: 8px;
        background: rgba(8,16,22,0.88); border: 1px solid #00e5ff; color: #00e5ff;
        font-weight: 800; font-size: 11px; letter-spacing: 1px;
      }
      .kf-dojo-drawer {
        margin-top: 6px; width: 208px; padding: 10px 12px; border-radius: 10px;
        background: rgba(6,10,16,0.92); border: 1px solid rgba(255,209,102,0.45);
        box-shadow: 0 0 20px rgba(0,0,0,0.65);
        pointer-events: auto; display: flex; flex-direction: column; gap: 7px;
      }
      .kf-dojo-drawer.kf-hidden { display: none; }
      .kf-dojo-drawer h3 { font-size: 10px; letter-spacing: 1.8px; color: #ffd166; margin: 0; }
      .kf-dojo-drawer label { font-size: 12px; display: flex; align-items: center; gap: 6px; cursor: pointer; }
      .kf-dojo-forms { display: flex; gap: 4px; }
      .kf-dojo-forms button {
        flex: 1; font-family: inherit; font-size: 10px; font-weight: 800; padding: 5px 4px;
        background: #142029; color: #fff; border: 1px solid #3ddc84; border-radius: 5px; cursor: pointer;
      }
      .kf-dojo-reset {
        font-family: inherit; font-size: 11px; font-weight: 800; letter-spacing: 0.8px;
        padding: 6px 8px; border-radius: 6px; cursor: pointer;
        background: rgba(255, 209, 102, 0.14); color: #ffd166;
        border: 1px solid rgba(255, 209, 102, 0.65);
      }
      .kf-dojo-reset:hover { background: rgba(255, 209, 102, 0.28); }
      .kf-dojo-telemetry { font-size: 12px; background: rgba(0,0,0,0.45); padding: 6px 8px; border-radius: 6px; }
      .kf-dojo-telemetry b { color: #00e5ff; }
      .kf-input-tape { font-size: 10px; color: #9ec5b5; margin-top: 4px; word-break: break-word; }
    `;
    document.head.appendChild(style);
  }

  _registerHit(amount = 0, label = '') {
    const val = Math.max(0, Math.round(amount || 0));
    this._hits++;
    if (this._hits > this._maxHits) this._maxHits = this._hits;
    if (val > 0) {
      this._lastDmg = val;
      this._totalDmg += val;
    }
    if (label) {
      const tape = this.root.querySelector('[data-tape]');
      if (tape) tape.textContent = `[${label.toUpperCase()}] ✓`;
    }
    this._updateTelemetry();

    clearTimeout(this._hitResetTimer);
    this._hitResetTimer = setTimeout(() => {
      this._hits = 0;
      this._updateTelemetry();
    }, 1800);
  }

  _bind() {
    this.root.querySelector('[data-toggle]')?.addEventListener('click', () => {
      this.drawer?.classList.toggle('kf-hidden');
    });

    this.root.querySelector('[data-inf-toggle]')?.addEventListener('change', (e) => {
      this._infinite = e.target.checked;
      bus.emit('dojo:infinite_toggle', { enabled: this._infinite });
    });

    this.root.querySelectorAll('[data-form]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const form = btn.dataset.form;
        bus.emit('dojo:set_form', { formId: form });
      });
    });

    this.root.querySelector('[data-reset-bag]')?.addEventListener('click', () => {
      this._hits = 0;
      this._lastDmg = 0;
      this._totalDmg = 0;
      this._updateTelemetry();
      const tape = this.root.querySelector('[data-tape]');
      if (tape) tape.textContent = '—';
      arenaScene.setDojoActive(true);
      bus.emit('round:reset', { dojo: true });
      bus.emit(CONST.EVENTS.ROUND_START, { dojo: true });
    });

    this._unsubs.push(bus.on(CONST.EVENTS.STATE_CHANGE, ({ state }) => {
      const show = state === STATES.DOJO;
      this.root?.classList.toggle('kf-hidden', !show);
    }));

    this._unsubs.push(bus.on(CONST.EVENTS.DAMAGE_DEALT, ({ amount, element } = {}) => {
      this._registerHit(amount, element || 'hit');
    }));

    this._unsubs.push(bus.on('dojo:bag_hit', ({ damage, move } = {}) => {
      this._registerHit(damage || 28, move || 'bag');
    }));

    this._unsubs.push(bus.on('great:step', (d) => {
      const tape = this.root.querySelector('[data-tape]');
      if (tape && d?.blockId) tape.textContent = `[${d.blockId}] ✓`;
    }));

    this._unsubs.push(bus.on('round:reset', () => {
      this._hits = 0;
      this._updateTelemetry();
    }));
  }

  _updateTelemetry() {
    const h = this.root.querySelector('[data-hits]');
    const m = this.root.querySelector('[data-max-hits]');
    const l = this.root.querySelector('[data-last-dmg]');
    const d = this.root.querySelector('[data-dmg]');
    if (h) h.textContent = String(this._hits);
    if (m) m.textContent = String(this._maxHits);
    if (l) l.textContent = String(this._lastDmg);
    if (d) d.textContent = String(this._totalDmg);
  }

  forceShow(v) {
    this.root?.classList.toggle('kf-hidden', !v);
  }

  dispose() {
    clearTimeout(this._hitResetTimer);
    for (const u of this._unsubs) u?.();
    this._unsubs.length = 0;
  }
}

export const dojoUI = new DojoUI();
