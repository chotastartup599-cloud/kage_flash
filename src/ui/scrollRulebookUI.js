// KAGE FLASH — Shinobi & Elemental Scroll (Rulebook + Animal Rules + Mastery Unlocks)
// Opened from Title Screen. Pure UI overlay; no edits needed later.

import { bus } from '../core/eventBus.js';
import { CONST } from '../core/constants.js';
import { copyNinjaMemory } from '../ai/copyNinjaMemory.js';

export class ScrollRulebookUI {
  constructor() {
    this.root = null;
    this._initialized = false;
    this._tab = 'guide';
  }

  init(parentEl = document.body) {
    if (this._initialized) return;
    this._initialized = true;
    this._injectStyles();

    this.root = document.createElement('div');
    this.root.id = 'kf-scroll-ui';
    this.root.className = 'kf-scroll-overlay kf-hidden';
    this.root.innerHTML = `
      <div class="kf-scroll-card">
        <h2>SHINOBI & ELEMENTAL SCROLL</h2>
        <div class="kf-scroll-tabs">
          <button class="kf-scroll-tab active" data-tab="guide">ANIMAL & ELEMENT RULES</button>
          <button class="kf-scroll-tab" data-tab="mastery">MOVES & MASTERY</button>
          <button class="kf-scroll-tab" data-tab="ai">AI MEMORY</button>
        </div>
        <div class="kf-scroll-body" data-body></div>
        <div class="kf-scroll-footer">
          <button class="kf-btn small" data-close>CLOSE SCROLL</button>
        </div>
      </div>
    `;
    parentEl.appendChild(this.root);

    this.root.querySelector('[data-close]')?.addEventListener('click', () => this.close());
    this.root.querySelectorAll('.kf-scroll-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._tab = btn.dataset.tab;
        this.root.querySelectorAll('.kf-scroll-tab').forEach((b) => b.classList.toggle('active', b === btn));
        this._renderBody();
      });
    });

    bus.on('ui:open_scroll', () => this.open());
  }

  _injectStyles() {
    if (document.getElementById('kf-scroll-styles')) return;
    const style = document.createElement('style');
    style.id = 'kf-scroll-styles';
    style.textContent = `
      #kf-scroll-ui.kf-hidden { display: none !important; }
      .kf-scroll-overlay {
        position: fixed; inset: 0; z-index: 70; display: flex; align-items: center; justify-content: center;
        background: rgba(4, 6, 10, 0.86); font-family: 'Rajdhani', sans-serif; color: #fff;
      }
      .kf-scroll-card {
        width: min(760px, 95vw); max-height: 88vh; overflow-y: auto;
        background: linear-gradient(180deg, #1b1610, #0c0e12);
        border: 2px solid #ffd166; border-radius: 14px; padding: 20px;
        box-shadow: 0 0 36px rgba(255, 140, 66, 0.25);
      }
      .kf-scroll-card h2 {
        font-family: 'Cinzel', serif; letter-spacing: 4px; color: #ffd166; margin: 0 0 12px; text-align: center;
      }
      .kf-scroll-tabs { display: flex; gap: 8px; justify-content: center; margin-bottom: 14px; flex-wrap: wrap; }
      .kf-scroll-tab {
        font-family: inherit; font-weight: 800; font-size: 12px; padding: 7px 14px; cursor: pointer;
        background: #1a1c22; color: #d6efe3; border: 1px solid #554433; border-radius: 6px;
      }
      .kf-scroll-tab.active { background: #3a2d1a; color: #ffd166; border-color: #ffd166; }
      .kf-scroll-body { text-align: left; font-size: 14px; line-height: 1.5; color: #d6efe3; }
      .kf-scroll-item {
        border-bottom: 1px solid rgba(255,255,255,0.08); padding: 8px 0;
      }
      .kf-scroll-item b { color: #ffe066; }
      .kf-scroll-item small { display: block; color: #9ec5b5; margin-top: 2px; }
      .kf-scroll-footer { text-align: center; margin-top: 14px; }
    `;
    document.head.appendChild(style);
  }

  open() {
    this.root?.classList.remove('kf-hidden');
    this._renderBody();
  }

  close() {
    this.root?.classList.add('kf-hidden');
  }

  _renderBody() {
    const body = this.root.querySelector('[data-body]');
    if (!body) return;

    if (this._tab === 'guide') {
      body.innerHTML = `
        <div class="kf-scroll-item"><b>Naag (Snake Bind)</b> — Freezes enemy 1.2s + poison DOT. Best setup for heavy finishers.<small>⚡ 15 Energy • 45 DMG</small></div>
        <div class="kf-scroll-item"><b>Simha (Lion Roar)</b> — Guard Break + pushes second enemy 4m back in 1v2.<small>⚡ 20 Energy • 65 DMG</small></div>
        <div class="kf-scroll-item"><b>Garuda (Eagle Dive)</b> — Lifts enemy 3.5m & slams down. Synergy with Tejas Sky Lightning.<small>⚡ 20 Energy • 70 DMG</small></div>
        <div class="kf-scroll-item"><b>Vyaghra (Tiger Rush)</b> — 3x Z-pattern slashes; hits both enemies in 1v2.<small>⚡ 20 Energy • 75 DMG</small></div>
        <div class="kf-scroll-item"><b>Form Evolution</b> — Round 1 Basic → Round 2 Advanced (+15%) → Round 3 Ultimate (+30%). Carry-over within match; resets on new match.<small>GREAT Charges: 1 base, +1 after evolving (max 2)</small></div>
        <div class="kf-scroll-item"><b>2-Element Fusion</b> — Agni+Prithvi (Magma), Agni+Vayu (Inferno), Jal+Vayu (Frost), Jal+Prithvi (Mud), Vayu+Prithvi (Sandstorm), Tejas+Any (Overload).<small>⚡ 35 Energy • 165 DMG AOE</small></div>
      `;
    } else if (this._tab === 'mastery') {
      body.innerHTML = `
        <div class="kf-scroll-item"><b>Starting Kit</b> — Basic Martial + Kunai Flash + Naag/Simha + Agni/Jal/Vayu/Tejas.</div>
        <div class="kf-scroll-item"><b>Unlock Garuda</b> — Defeat Stage 2: Mist Assassin.</div>
        <div class="kf-scroll-item"><b>Unlock Vyaghra & Preset C3</b> — Defeat Stage 3: Twin Shadow Guards (1v2).</div>
        <div class="kf-scroll-item"><b>Unlock Tejas Sky Lightning & Fusion</b> — Defeat Stage 4: Blaze Berserker.</div>
        <div class="kf-scroll-item"><b>Unlock Halilintar Blade</b> — Defeat Stage 5: Elemental Commanders (1v2).</div>
        <div class="kf-scroll-item"><b>Unlock Great Rasgan</b> — Defeat Final Boss: Copy-Ninja Sovereign (Stage 6).</div>
      `;
    } else {
      const deck = copyNinjaMemory.getDeck();
      const habits = copyNinjaMemory.getHabits();
      const deckTxt = deck.length ? deck.map((id) => `<b>${id}</b>`).join(', ') : 'None copied yet';
      body.innerHTML = `
        <div class="kf-scroll-item"><b>Copy-Ninja Memory Slots (3 max)</b><small>${deckTxt}</small></div>
        <div class="kf-scroll-item"><b>Habits Tracked</b><small>Block Ratio: ${Math.round((habits.blockRatio || 0) * 100)}% • Teleports: ${habits.teleportCount || 0} • Air Attacks: ${habits.airAttackCount || 0}</small></div>
        <div class="kf-scroll-item"><b>Sovereign Boss Rule</b><small>Final Boss equips your top 3 copied moves from localStorage and triggers Phase 2 at 50% HP.</small></div>
      `;
    }
  }
}

export const scrollRulebookUI = new ScrollRulebookUI();