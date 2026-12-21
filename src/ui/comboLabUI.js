// KAGE FLASH — 4-Slot Combo Builder Panel (COMBO LAB)
// 3 Presets, Rank B/A/S Energy Meter, Synergy badge, 24 block picker, Save & Test.

import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { registry } from '../core/registry.js';
import comboExecutor from '../specialMoves/comboExecutor.js';

const SLOTS = ['mobility', 'melee', 'animal', 'finisher'];
const SLOT_TITLES = ['1. MOBILITY', '2. MELEE', '3. ANIMAL', '4. FINISHER'];

export class ComboLabUI {
  constructor() {
    this.root = null;
    this._initialized = false;
    this._unsubs = [];
    this._presetIndex = 0;
    this._draftBlocks = ['teleport_behind', 'uppercut_launcher', 'garuda', 'great_rasgan'];
    this._activeSlotIndex = 0;
  }

  init(parentEl = document.body) {
    if (this._initialized) return;
    this._initialized = true;
    this._injectStyles();

    this.root = document.createElement('div');
    this.root.id = 'kf-combolab';
    this.root.className = 'kf-overlay kf-hidden';
    this.root.innerHTML = `
      <div class="kf-cl-card">
        <div class="kf-cl-top">
          <div class="kf-cl-tabs" data-preset-tabs></div>
          <div class="kf-cl-meter" data-meter-wrap>
            <span data-cost-label>COST: 85 / 100</span>
            <span class="kf-rank-badge" data-rank-badge>RANK S</span>
          </div>
        </div>

        <div class="kf-cl-chain" data-chain></div>
        <div class="kf-cl-synergy" data-synergy></div>

        <div class="kf-cl-picker">
          <h3 data-slot-title>CHOOSE BLOCK</h3>
          <div class="kf-cl-grid" data-block-grid></div>
        </div>

        <div class="kf-cl-footer">
          <button class="kf-btn small" data-clear>RANDOM</button>
          <button class="kf-btn small" data-test>▶ TEST IN ARENA</button>
          <button class="kf-btn small primary" data-save>✔ SAVE & EQUIP</button>
          <button class="kf-btn small" data-close>CLOSE</button>
        </div>
      </div>
    `;
    parentEl.appendChild(this.root);

    this._bind();
    this._unsubs.push(bus.on('ui:open_combolab', () => this.open()));
  }

  _injectStyles() {
    if (document.getElementById('kf-cl-styles')) return;
    const style = document.createElement('style');
    style.id = 'kf-cl-styles';
    style.textContent = `
      #kf-combolab.kf-hidden { display: none !important; }
      .kf-cl-card {
        width: min(820px, 96vw); max-height: 92vh; overflow-y: auto;
        background: rgba(8, 14, 20, 0.96); border: 1px solid #9b5de5;
        border-radius: 14px; padding: 18px; font-family: 'Rajdhani', sans-serif; color: #fff;
      }
      .kf-cl-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
      .kf-cl-tabs { display: flex; gap: 6px; }
      .kf-cl-tab {
        font-family: inherit; font-weight: 800; font-size: 12px; padding: 6px 12px;
        color: #b8d8c8; background: #121b22; border: 1px solid #334; border-radius: 6px; cursor: pointer;
      }
      .kf-cl-tab.active { border-color: #ffd166; color: #ffd166; background: rgba(255,209,102,0.12); }
      .kf-cl-meter { display: flex; align-items: center; gap: 10px; font-weight: 800; font-size: 13px; }
      .kf-rank-badge { padding: 3px 8px; border-radius: 5px; background: #00b4d8; color: #05070a; }

      .kf-cl-chain { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 10px; }
      .kf-chain-card {
        background: rgba(0,0,0,0.45); border: 2px solid rgba(255,255,255,0.18);
        border-radius: 10px; padding: 10px 8px; text-align: center; cursor: pointer;
      }
      .kf-chain-card.active { border-color: #ffd166; background: rgba(255,209,102,0.1); }
      .kf-chain-card small { display: block; font-size: 10px; color: #9ec5b5; letter-spacing: 1px; }
      .kf-chain-card b { display: block; font-size: 13px; margin: 4px 0; color: #fff; }
      .kf-chain-card span { font-size: 11px; color: #ffd166; }

      .kf-cl-synergy {
        min-height: 20px; font-size: 12px; font-weight: 800; color: #00f5d4; margin-bottom: 8px;
      }
      .kf-cl-picker h3 { font-size: 11px; letter-spacing: 2px; color: #ffe066; margin: 0 0 8px; }
      .kf-cl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; margin-bottom: 12px; }
      .kf-block-btn {
        font-family: inherit; text-align: left; padding: 8px 10px; cursor: pointer;
        background: rgba(0,0,0,0.42); border: 1px solid rgba(255,255,255,0.18); border-radius: 8px; color: #fff;
      }
      .kf-block-btn:hover { border-color: #00e5ff; }
      .kf-block-btn b { display: block; font-size: 13px; }
      .kf-block-btn span { display: block; font-size: 11px; color: #9ec5b5; }
      .kf-block-btn em { font-style: normal; font-size: 11px; color: #ffd166; font-weight: 800; }

      .kf-cl-footer { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; }
    `;
    document.head.appendChild(style);
  }

  _bind() {
    this.root.querySelector('[data-close]')?.addEventListener('click', () => this.close());
    this.root.querySelector('[data-save]')?.addEventListener('click', () => {
      const preset = comboExecutor.getPresets()[this._presetIndex];
      comboExecutor.savePreset(this._presetIndex, this._draftBlocks, preset?.name || `C${this._presetIndex + 1}`);
      bus.emit('ui:toast', { text: 'Preset Saved & Equipped!' });
      bus.emit('sfx:play', { id: 'ui_confirm' });
    });
    this.root.querySelector('[data-test]')?.addEventListener('click', () => {
      comboExecutor.savePreset(this._presetIndex, this._draftBlocks);
      comboExecutor.selectPreset(this._presetIndex);
      this.close();
      bus.emit('game:enter_dojo');
    });
    this.root.querySelector('[data-clear]')?.addEventListener('click', () => {
      this._draftBlocks = SLOTS.map((slot) => {
        const list = registry.all('blocks').filter((b) => b.slot === slot);
        return list.length ? list[Math.floor(Math.random() * list.length)].id : 'animal_none';
      });
      this._renderAll();
    });
  }

  open() {
    this.root?.classList.remove('kf-hidden');
    const preset = comboExecutor.getPresets()[this._presetIndex] || comboExecutor.getActivePreset();
    if (preset?.blocks) this._draftBlocks = preset.blocks.slice(0, 4);
    this._renderAll();
  }

  close() {
    this.root?.classList.add('kf-hidden');
  }

  _calcCost() {
    let sum = 0;
    for (const id of this._draftBlocks) {
      const b = registry.get('blocks', id);
      sum += b?.energyCost || 0;
    }
    return sum;
  }

  _rankForCost(cost) {
    if (cost >= 85) return { id: 'S', label: 'RANK S', color: '#c77dff' };
    if (cost >= 60) return { id: 'A', label: 'RANK A', color: '#ffd166' };
    return { id: 'B', label: 'RANK B', color: '#00b4d8' };
  }

  _renderAll() {
    this._renderTabs();
    this._renderChain();
    this._renderMeter();
    this._renderSynergy();
    this._renderPicker();
  }

  _renderTabs() {
    const wrap = this.root.querySelector('[data-preset-tabs]');
    if (!wrap) return;
    wrap.innerHTML = '';
    const presets = comboExecutor.getPresets();
    presets.forEach((p, idx) => {
      const btn = document.createElement('button');
      btn.className = `kf-cl-tab${idx === this._presetIndex ? ' active' : ''}`;
      btn.textContent = `PRESET ${idx + 1}`;
      btn.addEventListener('click', () => {
        this._presetIndex = idx;
        this._draftBlocks = (p.blocks || this._draftBlocks).slice(0, 4);
        this._renderAll();
      });
      wrap.appendChild(btn);
    });
  }

  _renderChain() {
    const wrap = this.root.querySelector('[data-chain]');
    if (!wrap) return;
    wrap.innerHTML = '';
    SLOTS.forEach((slot, idx) => {
      const block = registry.get('blocks', this._draftBlocks[idx]);
      const card = document.createElement('div');
      card.className = `kf-chain-card${idx === this._activeSlotIndex ? ' active' : ''}`;
      card.innerHTML = `
        <small>${SLOT_TITLES[idx]}</small>
        <b>${block?.name || '—'}</b>
        <span>⚡ ${block?.energyCost ?? 0} • ${block?.damage ?? 0} DMG</span>
      `;
      card.addEventListener('click', () => {
        this._activeSlotIndex = idx;
        this._renderChain();
        this._renderPicker();
      });
      wrap.appendChild(card);
    });
  }

  _renderMeter() {
    const cost = this._calcCost();
    const rank = this._rankForCost(cost);
    const costEl = this.root.querySelector('[data-cost-label]');
    const badgeEl = this.root.querySelector('[data-rank-badge]');
    if (costEl) costEl.textContent = `COST: ${cost} / 100`;
    if (badgeEl) {
      badgeEl.textContent = rank.label;
      badgeEl.style.background = rank.color;
    }
  }

  _renderSynergy() {
    const el = this.root.querySelector('[data-synergy]');
    if (!el) return;
    const animalId = this._draftBlocks[2];
    const finBlock = registry.get('blocks', this._draftBlocks[3]);
    let found = null;
    for (const s of COMBAT_BALANCE.SYNERGIES) {
      if (s.animal === animalId && s.elements.includes(finBlock?.element)) {
        found = s;
        break;
      }
    }
    el.textContent = found
      ? `⚡ SYNERGY ACTIVE: ${found.label} (+15 ENERGY REFUND)`
      : '';
  }

  _renderPicker() {
    const grid = this.root.querySelector('[data-block-grid]');
    const title = this.root.querySelector('[data-slot-title]');
    if (!grid || !title) return;
    const slot = SLOTS[this._activeSlotIndex];
    title.textContent = `CHOOSE FOR SLOT ${this._activeSlotIndex + 1} — ${slot.toUpperCase()}`;
    grid.innerHTML = '';
    const list = registry.all('blocks').filter((b) => b.slot === slot);
    for (const b of list) {
      const btn = document.createElement('button');
      btn.className = 'kf-block-btn';
      btn.innerHTML = `<b>${b.name}</b><span>${b.desc || ''}</span><em>⚡ ${b.energyCost} • ${b.damage} DMG</em>`;
      btn.addEventListener('click', () => {
        this._draftBlocks[this._activeSlotIndex] = b.id;
        this._renderAll();
        bus.emit('sfx:play', { id: 'ui_click' });
      });
      grid.appendChild(btn);
    }
  }
}

export const comboLabUI = new ComboLabUI();