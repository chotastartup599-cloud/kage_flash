// src/powers/elementManager.js
// KAGE FLASH — 5-Element Manager + Anime Elemental Chakra Wheel (Hold ELM) + Tap Cast + 15s 2-Element Fusion
// Tap ELM (U / Q / Touch < 0.22s): casts active Element signature (15E) with Mixamo magic poses,
// or casts 2-Element Fusion Ultimate Blast if Fusion is active.
// Hold ELM (>= 0.22s): slows gameClock to 0.25x and opens the glowing Yin-Yang 5-Element Wheel.

import { gsap } from 'gsap';
import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { registry } from '../core/registry.js';
import { inputManager } from '../input/inputManager.js';
import greatRasgan from '../specialMoves/greatRasgan.js';
import elementFusion from './elementFusion.js';

const WHEEL_ELEMENTS = [
  { id: 'agni',    label: 'Agni',    sub: 'FIRE',      color: '#ff5a1f', hex: 0xff5a1f },
  { id: 'tejas',   label: 'Tejas',   sub: 'LIGHTNING', color: '#ffd166', hex: 0xffd166 },
  { id: 'prithvi', label: 'Prithvi', sub: 'EARTH',     color: '#d4a373', hex: 0xd4a373 },
  { id: 'vayu',    label: 'Vayu',    sub: 'WIND',      color: '#38f2b8', hex: 0x38f2b8 },
  { id: 'jal',     label: 'Jal',     sub: 'WATER',     color: '#00b4d8', hex: 0x00b4d8 }
];

const ELEMENT_ANIM_MAP = {
  agni: 'magic_agni',
  tejas: 'magic_area',
  prithvi: 'magic_area',
  vayu: 'magic_area',
  jal: 'magic_beam'
};

export class ElementManager {
  constructor() {
    this.activeId = 'tejas';
    this.previousId = 'agni';
    this.list = COMBAT_BALANCE.ELEMENTS_LIST || ['agni', 'prithvi', 'jal', 'vayu', 'tejas'];
    this.index = this.list.indexOf('tejas');

    this.fusionReady = false;
    this.fusionPair = null;
    this.fusionTimer = 0;

    this._ctx = null;
    this._initialized = false;
    this._unsubs = [];
    this._infusionTimer = 0;

    // Chakra Wheel State
    this.wheelEl = null;
    this._wheelOpen = false;
    this._selectedNodes = [];
    this._hoveredId = null;
    this._keyHoldTimer = null;
    this._keyHeld = false;
    this._wheelOpenedByKey = false;
    this._joyPollRaf = null;
  }

  attachCtx(ctx) {
    this._ctx = ctx;
  }

  init(ctx = null) {
    if (ctx) this._ctx = ctx;
    if (this._initialized) return;
    this._initialized = true;

    this._buildChakraWheelUI();
    this._bindKeyboardWheel();

    // Tap ELM or programmatic cast
    this._unsubs.push(bus.on('player:element_cast_request', () => this.castSignature()));
    // Prevent old press-to-cycle from wasting 10 energy; Tap now casts & Hold opens Wheel
    this._unsubs.push(bus.on('player:element_cycle_request', () => {}));
    this._unsubs.push(bus.on('element:hold_start', () => this.openWheel()));
    this._unsubs.push(bus.on('element:hold_end', () => this.closeWheel(true)));

    this._unsubs.push(bus.on('form:active', ({ stage }) => {
      if (stage >= 2) this._infusionTimer = 5.0;
    }));
    this._unsubs.push(bus.on(CONST.EVENTS.ROUND_START, () => {
      this._resetToDefault();
    }));
    this._unsubs.push(bus.on(CONST.EVENTS.MATCH_END, () => {
      this.closeWheel(false);
      this._clearFusion();
    }));
    this._unsubs.push(bus.on(CONST.EVENTS.STATE_CHANGE, ({ state }) => {
      if (![STATES.PLAYING, STATES.DOJO, STATES.CLASH].includes(state)) {
        this.closeWheel(false);
      }
    }));

    this._emitChange('init');
  }

  _buildChakraWheelUI() {
    if (this.wheelEl) return;

    const style = document.createElement('style');
    style.id = 'kf-chakra-wheel-style';
    style.textContent = `
      .kf-wheel-overlay {
        position: fixed; inset: 0; z-index: 88;
        display: none; place-items: center;
        background: radial-gradient(circle, rgba(6, 12, 26, 0.52), rgba(2, 4, 10, 0.78));
        backdrop-filter: blur(3px);
        pointer-events: auto; user-select: none;
        font-family: 'Rajdhani', sans-serif;
      }
      .kf-wheel-wrap {
        position: relative; width: min(330px, 86vw); height: min(330px, 86vw);
        display: grid; place-items: center;
      }
      .kf-wheel-hint {
        position: absolute; bottom: -32px; left: 50%; transform: translateX(-50%);
        white-space: nowrap; font-size: 12px; font-weight: 800; letter-spacing: 1.6px;
        color: #ffd66b; text-shadow: 0 2px 4px #000;
      }
      .kf-wheel-node { cursor: pointer; transition: transform 0.1s ease; }
      .kf-wheel-node circle.bg { transition: all 0.12s ease; }
      .kf-wheel-node.hover circle.bg,
      .kf-wheel-node.selected circle.bg {
        stroke: #ffffff !important; stroke-width: 3.5 !important;
        filter: drop-shadow(0 0 12px currentColor);
      }
    `;
    document.head.appendChild(style);

    const el = document.createElement('div');
    el.id = 'kf-chakra-wheel';
    el.className = 'kf-wheel-overlay';

    const nodesSvg = WHEEL_ELEMENTS.map((n, i) => {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
      const cx = 150 + 104 * Math.cos(a);
      const cy = 150 + 104 * Math.sin(a);
      return `
        <g class="kf-wheel-node" data-el="${n.id}" data-idx="${i}" style="color:${n.color}">
          <circle class="bg" cx="${cx}" cy="${cy}" r="27" fill="#0c1528" stroke="${n.color}" stroke-width="2.2"/>
          <text x="${cx}" y="${cy - 1}" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="800">${n.label.toUpperCase()}</text>
          <text x="${cx}" y="${cy + 11}" text-anchor="middle" fill="${n.color}" font-size="8" font-weight="700">[${i + 1}] ${n.sub}</text>
        </g>
      `;
    }).join('');

    el.innerHTML = `
      <div class="kf-wheel-wrap">
        <svg viewBox="0 0 300 300" width="100%" height="100%">
          <defs>
            <radialGradient id="kfYinGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#1e3256"/>
              <stop offset="100%" stop-color="#0a1222"/>
            </radialGradient>
          </defs>
          <circle id="kf-wheel-ring" cx="150" cy="150" r="118" fill="none" stroke="#d8ae48" stroke-width="2" stroke-dasharray="10 6"/>
          <circle cx="150" cy="150" r="104" fill="none" stroke="#40dfff" stroke-width="1" opacity="0.45"/>
          <path d="M150 46 L248 214 H52 Z M52 86 L248 86 L150 254 Z" fill="none" stroke="#40dfff" stroke-width="1.3" opacity="0.58"/>
          <circle cx="150" cy="150" r="36" fill="url(#kfYinGrad)" stroke="#ffd66b" stroke-width="2.2"/>
          <text x="150" y="154" text-anchor="middle" fill="#ffd66b" font-size="28">☯</text>
          <text id="kf-wheel-status" x="150" y="176" text-anchor="middle" fill="#90e0ef" font-size="8" font-weight="800">CHOOSE 1 OR 2</text>
          ${nodesSvg}
        </svg>
        <div class="kf-wheel-hint" id="kf-wheel-hint">TAP 1 NODE TO EQUIP • SELECT 2 NODES FOR 15s FUSION</div>
      </div>
    `;

    document.body.appendChild(el);
    this.wheelEl = el;

    el.querySelectorAll('.kf-wheel-node').forEach((node) => {
      node.addEventListener('pointerenter', () => {
        this._setHovered(node.dataset.el);
      });
      node.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._toggleWheelNode(node.dataset.el);
      });
    });

    el.addEventListener('pointerdown', (e) => {
      if (e.target === el) {
        this.closeWheel(true);
      }
    });
  }

  _bindKeyboardWheel() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (!stateMachine.is(STATES.PLAYING, STATES.DOJO, STATES.CLASH)) return;

      if (e.code === 'KeyU' || e.code === 'KeyQ') {
        if (this._keyHeld) return;
        this._keyHeld = true;
        this._wheelOpenedByKey = false;
        clearTimeout(this._keyHoldTimer);
        this._keyHoldTimer = setTimeout(() => {
          if (this._keyHeld && stateMachine.is(STATES.PLAYING, STATES.DOJO, STATES.CLASH)) {
            this._wheelOpenedByKey = true;
            this.openWheel();
          }
        }, 220);
        return;
      }

      if (this._wheelOpen) {
        const keyMap = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4 };
        if (e.code in keyMap) {
          e.preventDefault();
          const item = WHEEL_ELEMENTS[keyMap[e.code]];
          if (item) this._toggleWheelNode(item.id);
        } else if (e.code === 'Escape') {
          this.closeWheel(false);
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyU' || e.code === 'KeyQ') {
        if (!this._keyHeld) return;
        this._keyHeld = false;
        clearTimeout(this._keyHoldTimer);
        if (this._wheelOpenedByKey || this._wheelOpen) {
          this._wheelOpenedByKey = false;
          this.closeWheel(true);
        } else if (stateMachine.is(STATES.PLAYING, STATES.DOJO)) {
          this.castSignature();
        }
      }
    });

    window.addEventListener('blur', () => {
      this._keyHeld = false;
      clearTimeout(this._keyHoldTimer);
      if (this._wheelOpen) this.closeWheel(false);
    });
  }

  isWheelOpen() {
    return this._wheelOpen;
  }

  _setHovered(id) {
    this._hoveredId = id;
    this.wheelEl?.querySelectorAll('.kf-wheel-node').forEach((n) => {
      n.classList.toggle('hover', n.dataset.el === id);
    });
  }

  _refreshWheelVisuals() {
    if (!this.wheelEl) return;
    this.wheelEl.querySelectorAll('.kf-wheel-node').forEach((n) => {
      n.classList.toggle('selected', this._selectedNodes.includes(n.dataset.el));
    });
    const statusEl = this.wheelEl.querySelector('#kf-wheel-status');
    const hintEl = this.wheelEl.querySelector('#kf-wheel-hint');
    if (this._selectedNodes.length === 1) {
      if (statusEl) statusEl.textContent = `${this._selectedNodes[0].toUpperCase()} + ?`;
      if (hintEl) hintEl.textContent = `PICK 2ND ELEMENT FOR FUSION OR RELEASE FOR ${this._selectedNodes[0].toUpperCase()}`;
    } else if (this._selectedNodes.length >= 2) {
      const f = elementFusion.resolvePair(this._selectedNodes);
      if (statusEl) statusEl.textContent = f ? f.name : 'FUSION!';
      if (hintEl) hintEl.textContent = `⚡ FUSION READY: ${f ? f.name : '2-ELEMENT BLAST'}`;
    } else {
      if (statusEl) statusEl.textContent = 'CHOOSE 1 OR 2';
      if (hintEl) hintEl.textContent = 'TAP 1 NODE TO EQUIP • SELECT 2 NODES FOR 15s FUSION';
    }
  }

  _toggleWheelNode(id) {
    if (!id || !this._wheelOpen) return;
    if (this._selectedNodes.includes(id)) return;
    this._selectedNodes.push(id);
    this._setHovered(id);
    this._refreshWheelVisuals();
    bus.emit(CONST.EVENTS.SFX, { id: 'ui_click' });

    if (this._selectedNodes.length >= 2) {
      const pair = [this._selectedNodes[0], this._selectedNodes[1]];
      this._activateFusion(pair);
      setTimeout(() => {
        if (this._wheelOpen) this.closeWheel(false);
      }, 110);
    }
  }

  _activateFusion(pair) {
    this.fusionPair = [pair[0], pair[1]];
    this.fusionReady = true;
    this.fusionTimer = 15.0;
    this.previousId = pair[0];
    this.setElement(pair[1]);

    const def = elementFusion.resolvePair(this.fusionPair);
    const label = def?.name || `${pair[0].toUpperCase()} + ${pair[1].toUpperCase()}`;

    bus.emit('element:fusion_ready', {
      pair: this.fusionPair,
      label,
      duration: 15.0
    });
    bus.emit('banner:show', {
      title: `${label}`,
      sub: '2-ELEMENT FUSION ACTIVE (15s)',
      ms: 1450
    });
  }

  _clearFusion() {
    this.fusionReady = false;
    this.fusionPair = null;
    this.fusionTimer = 0;
    this._emitChange('fusion_end');
  }

  openWheel() {
    if (this._wheelOpen || !this.wheelEl) return;
    if (!stateMachine.is(STATES.PLAYING, STATES.DOJO, STATES.CLASH)) return;

    this._wheelOpen = true;
    this._selectedNodes = [];
    this._setHovered(this.activeId);
    this._refreshWheelVisuals();

    this.wheelEl.style.display = 'grid';
    const ring = this.wheelEl.querySelector('#kf-wheel-ring');
    if (ring) {
      gsap.killTweensOf(ring);
      gsap.to(ring, { rotation: 360, transformOrigin: '50% 50%', duration: 12, repeat: -1, ease: 'none' });
    }
    if (greatRasgan?.gameClock) {
      gsap.killTweensOf(greatRasgan.gameClock);
      gsap.to(greatRasgan.gameClock, { value: 0.25, duration: 0.18, ease: 'power2.out' });
    }
    bus.emit('element:wheel_state', { open: true });

    const pollDir = () => {
      if (!this._wheelOpen) return;
      const mx = inputManager.moveX || 0;
      const my = inputManager.moveY || 0;
      if (Math.hypot(mx, my) >= 0.45) {
        // Map joystick vector (up = +my, right = +mx) to top-first 5-node ring
        let ang = Math.atan2(-my, mx) + Math.PI / 2;
        if (ang < 0) ang += Math.PI * 2;
        const idx = Math.round(ang / ((Math.PI * 2) / 5)) % 5;
        const item = WHEEL_ELEMENTS[idx];
        if (item && item.id !== this._hoveredId) {
          this._setHovered(item.id);
        }
      }
      this._joyPollRaf = requestAnimationFrame(pollDir);
    };
    this._joyPollRaf = requestAnimationFrame(pollDir);
  }

  closeWheel(applySelection = true) {
    if (!this._wheelOpen) return;
    this._wheelOpen = false;

    if (this._joyPollRaf) {
      cancelAnimationFrame(this._joyPollRaf);
      this._joyPollRaf = null;
    }

    if (applySelection) {
      if (this._selectedNodes.length >= 2) {
        this._activateFusion([this._selectedNodes[0], this._selectedNodes[1]]);
      } else if (this._selectedNodes.length === 1) {
        this._clearFusion();
        this.setElement(this._selectedNodes[0]);
      } else if (this._hoveredId && this._hoveredId !== this.activeId) {
        this._clearFusion();
        this.setElement(this._hoveredId);
      }
    }

    if (this.wheelEl) {
      const ring = this.wheelEl.querySelector('#kf-wheel-ring');
      if (ring) gsap.killTweensOf(ring);
      this.wheelEl.style.display = 'none';
    }
    this._selectedNodes = [];

    if (greatRasgan?.gameClock) {
      gsap.killTweensOf(greatRasgan.gameClock);
      gsap.to(greatRasgan.gameClock, { value: 1, duration: 0.2, ease: 'power2.out' });
    }
    bus.emit('element:wheel_state', { open: false });
  }

  _resetToDefault() {
    this.closeWheel(false);
    this.activeId = 'tejas';
    this.index = this.list.indexOf('tejas');
    this._clearFusion();
    this._emitChange('round_reset');
  }

  cycleElement() {
    this.previousId = this.activeId;
    this.index = (this.index + 1) % this.list.length;
    this.activeId = this.list[this.index];
    this._emitChange('cycle');
  }

  setElement(id) {
    if (!this.list.includes(id)) return;
    this.previousId = this.activeId;
    this.activeId = id;
    this.index = this.list.indexOf(id);
    this._emitChange('set');
  }

  _emitChange(reason) {
    const def = CONST.ELEMENTS[this.activeId.toUpperCase()] || CONST.ELEMENTS.TEJAS;
    bus.emit('element:changed', {
      id: this.activeId,
      name: def.name,
      title: def.title,
      color: def.color,
      color2: def.color2,
      reason,
      fusionReady: this.fusionReady,
      fusionPair: this.fusionPair
    });
  }

  onElementHold() {
    this.openWheel();
  }

  // Trigger active Element's signature attack OR active 2-Element Fusion Ultimate Blast
  castSignature() {
    if (!stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    const player = this._ctx?.player;
    if (player?.rig?._cinematicLock) return;

    if (this.fusionReady && Array.isArray(this.fusionPair) && this.fusionPair.length >= 2) {
      if (player) {
        player.rig?.playFBXClip?.('magic_area', { timeScale: 1.25, fade: 0.08, lock: true });
        player.anim?.play?.('magic_area', { force: true, lock: true, timeScale: 1.25 });
      }
      elementFusion.castFusion(this._ctx || {
        player,
        enemies: [],
        getTarget: () => null,
        getFormStats: () => ({ damageMul: 1 })
      }, this.fusionPair, { cost: 15 });
      return;
    }

    const def = registry.get('powers', this.activeId);
    if (!def || !def.cast) return;
    if (def.cooldownRemaining && def.cooldownRemaining > 0) return;

    const cost = 15;
    bus.emit('energy:spend_request', {
      amount: cost,
      reason: `element_cast:${this.activeId}`,
      onResult: (ok) => {
        if (!ok) return;
        const animName = ELEMENT_ANIM_MAP[this.activeId] || 'magic_area';
        if (player) {
          player.rig?.playFBXClip?.(animName, { timeScale: 1.25, fade: 0.08, lock: true });
          player.anim?.play?.(animName, { force: true, lock: true, timeScale: 1.25 });
        }
        const castCtx = this._ctx
          ? {
              ...this._ctx,
              getElementColor: () => this.getColor(),
              getElementColor2: () => this.getColor2()
            }
          : {
              getTarget: () => null,
              getElementColor: () => this.getColor(),
              getElementColor2: () => this.getColor2()
            };
        def.cast(castCtx);
      }
    });
  }

  getActiveElement() {
    return this.activeId;
  }

  getColor() {
    return CONST.ELEMENTS[this.activeId.toUpperCase()]?.color ?? 0x00e5ff;
  }

  getColor2() {
    return CONST.ELEMENTS[this.activeId.toUpperCase()]?.color2 ?? 0xffffff;
  }

  getDef() {
    return registry.get('powers', this.activeId);
  }

  update(dt) {
    if (this._infusionTimer > 0) {
      this._infusionTimer = Math.max(0, this._infusionTimer - dt);
    }
    if (this.fusionReady && this.fusionTimer > 0) {
      this.fusionTimer -= dt;
      if (this.fusionTimer <= 0) {
        this._clearFusion();
      }
    }
  }

  dispose() {
    this.closeWheel(false);
    clearTimeout(this._keyHoldTimer);
    for (const u of this._unsubs) u();
    this.wheelEl?.remove();
  }
}

export const elementManager = new ElementManager();