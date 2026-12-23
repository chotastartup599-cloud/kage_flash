// src/powers/elementManager.js
// KAGE FLASH — Toggleable Spinning 5-Element Chakra Wheel + Center Drag-to-Fuse + Elemental Cast
// Single Tap ELM (U / Q / Touch): toggles Wheel open & locked at 0.25x slow-mo (stays open without holding).
// Double Tap ELM (<= 300ms) or dedicated CAST trigger: unleashes active Element / Fusion jutsu (15E).
// Tap 1 node -> hand-seal + particle burst + equips element + spins wheel closed.
// Drag Node 1 -> Central Yin-Yang Core -> Node 2 (or click Node 1 -> Center -> Node 2) -> 15s Fusion + burst!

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

    // Spinning Toggle Wheel + Center Drag-to-Fuse State
    this.wheelEl = null;
    this._wheelOpen = false;
    this._closingAnim = false;
    this._selectedNodes = [];
    this._hoveredId = null;
    this._passedCenter = false;
    this._dragging = false;
    this._dragStartNode = null;
    this._lastElmTapAt = 0;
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

    this._unsubs.push(bus.on('player:element_cast_request', () => this.castSignature()));
    this._unsubs.push(bus.on('player:element_cycle_request', () => {}));
    this._unsubs.push(bus.on('element:wheel_toggle', () => this.handleElmTap()));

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

  _getSvgPoint(clientX, clientY) {
    const svg = this.wheelEl?.querySelector('#kf-wheel-svg');
    if (!svg) return { x: 150, y: 150 };
    const r = svg.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / Math.max(1, r.width)) * 300,
      y: ((clientY - r.top) / Math.max(1, r.height)) * 300
    };
  }

  _hitNodeAtSvgPoint(pt) {
    for (let i = 0; i < WHEEL_ELEMENTS.length; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
      const cx = 150 + 104 * Math.cos(a);
      const cy = 150 + 104 * Math.sin(a);
      if (Math.hypot(pt.x - cx, pt.y - cy) <= 32) {
        return { item: WHEEL_ELEMENTS[i], cx, cy };
      }
    }
    return null;
  }

  _buildChakraWheelUI() {
    if (this.wheelEl) return;

    const style = document.createElement('style');
    style.id = 'kf-chakra-wheel-style';
    style.textContent = `
      .kf-wheel-overlay {
        position: fixed; inset: 0; z-index: 88;
        display: none; place-items: center;
        background: radial-gradient(circle, rgba(6, 12, 26, 0.56), rgba(2, 4, 10, 0.82));
        backdrop-filter: blur(4px);
        pointer-events: auto; user-select: none; touch-action: none;
        font-family: 'Rajdhani', sans-serif;
      }
      .kf-wheel-wrap {
        position: relative; width: min(350px, 86vw); height: min(350px, 86vw);
        display: grid; place-items: center;
      }
      .kf-wheel-close {
        position: absolute; top: -6px; right: -6px; z-index: 5;
        width: 34px; height: 34px; border-radius: 50%; cursor: pointer;
        background: rgba(12, 18, 28, 0.92); color: #ffd66b;
        border: 1.5px solid #ffd66b; font-weight: 900; font-size: 16px;
        display: grid; place-items: center;
      }
      .kf-wheel-close:hover { background: #ff3b5c; color: #fff; border-color: #fff; }
      .kf-wheel-hint {
        position: absolute; bottom: -30px; left: 50%; transform: translateX(-50%);
        white-space: nowrap; font-size: 11px; font-weight: 800; letter-spacing: 1.4px;
        color: #ffd66b; text-shadow: 0 2px 4px #000;
      }
      .kf-wheel-node { cursor: pointer; }
      .kf-wheel-node circle.bg { transition: all 0.12s ease; }
      .kf-wheel-node.hover circle.bg,
      .kf-wheel-node.selected circle.bg {
        stroke: #ffffff !important; stroke-width: 3.5 !important;
        filter: drop-shadow(0 0 12px currentColor);
      }
      #kf-yin-core.armed circle {
        stroke: #00f5d4 !important; stroke-width: 3.5 !important;
        filter: drop-shadow(0 0 16px #00f5d4);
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
      <div class="kf-wheel-wrap" id="kf-wheel-wrap">
        <button type="button" class="kf-wheel-close" id="kf-wheel-close" title="Close (Esc)">✕</button>
        <svg id="kf-wheel-svg" viewBox="0 0 300 300" width="100%" height="100%">
          <defs>
            <radialGradient id="kfYinGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#1e3256"/>
              <stop offset="100%" stop-color="#0a1222"/>
            </radialGradient>
          </defs>
          <g id="kf-wheel-spin-ring">
            <circle cx="150" cy="150" r="122" fill="none" stroke="#d8ae48" stroke-width="2.2" stroke-dasharray="10 6"/>
            <circle cx="150" cy="150" r="104" fill="none" stroke="#40dfff" stroke-width="1" opacity="0.45"/>
            <path d="M150 46 L248 214 H52 Z M52 86 L248 86 L150 254 Z" fill="none" stroke="#40dfff" stroke-width="1.3" opacity="0.58"/>
          </g>
          <line id="kf-drag-line" x1="150" y1="150" x2="150" y2="150" stroke="#ffd66b" stroke-width="4" stroke-linecap="round" opacity="0"/>
          <g id="kf-yin-core" style="cursor:pointer">
            <circle cx="150" cy="150" r="37" fill="url(#kfYinGrad)" stroke="#ffd66b" stroke-width="2.4"/>
            <text x="150" y="153" text-anchor="middle" fill="#ffd66b" font-size="27">☯</text>
            <text id="kf-wheel-status" x="150" y="176" text-anchor="middle" fill="#90e0ef" font-size="7.5" font-weight="800">TAP OR DRAG ☯</text>
          </g>
          ${nodesSvg}
        </svg>
        <div class="kf-wheel-hint" id="kf-wheel-hint">TAP 1 NODE TO EQUIP • DRAG NODE → ☯ → 2ND NODE TO FUSE</div>
      </div>
    `;

    document.body.appendChild(el);
    this.wheelEl = el;

    const svg = el.querySelector('#kf-wheel-svg');
    const dragLine = el.querySelector('#kf-drag-line');
    const yinCore = el.querySelector('#kf-yin-core');

    el.querySelector('#kf-wheel-close')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.closeWheel(false);
    });

    // Continuous Pointer Drag (Node A -> Center Yin-Yang -> Node B) + Tap fallback
    svg.addEventListener('pointerdown', (e) => {
      if (!this._wheelOpen || this._closingAnim) return;
      e.preventDefault();
      const pt = this._getSvgPoint(e.clientX, e.clientY);
      const hit = this._hitNodeAtSvgPoint(pt);

      if (hit) {
        try { svg.setPointerCapture(e.pointerId); } catch (_) {}
        this._dragging = true;
        this._dragStartNode = hit;
        this._setHovered(hit.item.id);
        if (!this._selectedNodes.includes(hit.item.id)) {
          this._selectedNodes.push(hit.item.id);
        }
        if (dragLine) {
          dragLine.setAttribute('x1', hit.cx);
          dragLine.setAttribute('y1', hit.cy);
          dragLine.setAttribute('x2', pt.x);
          dragLine.setAttribute('y2', pt.y);
          dragLine.setAttribute('stroke', hit.item.color);
          dragLine.setAttribute('opacity', '0.9');
        }
        this._refreshWheelVisuals();
        return;
      }

      // Clicking Center Yin-Yang Core arms Fusion mode if 1 node was already tapped
      if (Math.hypot(pt.x - 150, pt.y - 150) <= 44 && this._selectedNodes.length === 1) {
        this._passedCenter = true;
        yinCore?.classList.add('armed');
        this._refreshWheelVisuals();
      }
    });

    svg.addEventListener('pointermove', (e) => {
      if (!this._wheelOpen || !this._dragging || !this._dragStartNode) return;
      const pt = this._getSvgPoint(e.clientX, e.clientY);
      if (dragLine) {
        dragLine.setAttribute('x2', pt.x);
        dragLine.setAttribute('y2', pt.y);
      }

      // Detect passing through Central Yin-Yang Core!
      if (Math.hypot(pt.x - 150, pt.y - 150) <= 46) {
        this._passedCenter = true;
        yinCore?.classList.add('armed');
        this._refreshWheelVisuals();
      }

      const hit = this._hitNodeAtSvgPoint(pt);
      this._setHovered(hit ? hit.item.id : null);

      if (hit && hit.item.id !== this._dragStartNode.item.id && this._passedCenter) {
        this._dragging = false;
        this._completeFusionChoice(this._dragStartNode.item.id, hit.item.id);
      }
    });

    const endDrag = (e) => {
      if (!this._dragging) return;
      this._dragging = false;
      if (dragLine) dragLine.setAttribute('opacity', '0');

      const pt = this._getSvgPoint(e.clientX, e.clientY);
      const hit = this._hitNodeAtSvgPoint(pt);

      if (hit && this._dragStartNode) {
        if (hit.item.id !== this._dragStartNode.item.id && this._passedCenter) {
          this._completeFusionChoice(this._dragStartNode.item.id, hit.item.id);
          return;
        }
        // Released on same node without dragging through center:
        if (!this._passedCenter && this._selectedNodes.length === 1) {
          this._completeSingleChoice(hit.item.id);
          return;
        }
        if (this._passedCenter && this._selectedNodes.length >= 2) {
          this._completeFusionChoice(this._selectedNodes[0], this._selectedNodes[1]);
          return;
        }
      }
      this._dragStartNode = null;
    };

    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);

    el.addEventListener('pointerdown', (e) => {
      if (e.target === el) {
        this.closeWheel(false);
      }
    });
  }

  _bindKeyboardWheel() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (!stateMachine.is(STATES.PLAYING, STATES.DOJO, STATES.CLASH)) return;

      if (e.code === 'KeyU' || e.code === 'KeyQ') {
        e.preventDefault();
        this.handleElmTap();
        return;
      }

      if (this._wheelOpen) {
        const keyMap = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4 };
        if (e.code in keyMap) {
          e.preventDefault();
          const item = WHEEL_ELEMENTS[keyMap[e.code]];
          if (!item) return;
          if (this._selectedNodes.length === 0) {
            this._completeSingleChoice(item.id);
          } else if (this._selectedNodes[0] !== item.id) {
            this._completeFusionChoice(this._selectedNodes[0], item.id);
          }
        } else if (e.code === 'Escape') {
          this.closeWheel(false);
        }
      }
    });

    window.addEventListener('blur', () => {
      if (this._wheelOpen) this.closeWheel(false);
    });
  }

  handleElmTap() {
    if (!stateMachine.is(STATES.PLAYING, STATES.DOJO, STATES.CLASH)) return;
    const now = performance.now();
    const isDoubleTap = (now - this._lastElmTapAt) <= 300;
    this._lastElmTapAt = now;

    if (this._wheelOpen) {
      this.closeWheel(false);
      if (isDoubleTap) {
        this.castSignature();
      }
      return;
    }

    this.openWheel();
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
    if (this._passedCenter && this._selectedNodes.length === 1) {
      if (statusEl) statusEl.textContent = `${this._selectedNodes[0].toUpperCase()} ☯ ?`;
      if (hintEl) hintEl.textContent = `DROP ON 2ND ELEMENT TO FUSE WITH ${this._selectedNodes[0].toUpperCase()}!`;
    } else if (this._selectedNodes.length >= 2) {
      const f = elementFusion.resolvePair(this._selectedNodes);
      if (statusEl) statusEl.textContent = f ? f.name : 'FUSION!';
      if (hintEl) hintEl.textContent = `⚡ FUSION: ${f ? f.name : '2-ELEMENT BLAST'}`;
    } else {
      if (statusEl) statusEl.textContent = 'TAP OR DRAG ☯';
      if (hintEl) hintEl.textContent = 'TAP 1 NODE TO EQUIP • DRAG NODE → ☯ → 2ND NODE TO FUSE';
    }
  }

  _completeSingleChoice(id) {
    this._clearFusion();
    this.setElement(id);
    const player = this._ctx?.player;
    const def = CONST.ELEMENTS[id.toUpperCase()] || CONST.ELEMENTS.TEJAS;

    if (player) {
      player.anim?.play?.('magic_summon', { force: true, lock: true, timeScale: 2.0, fade: 0.06 });
      bus.emit('particle:burst', {
        position: player.position.clone().setY(1.15),
        color: def.color,
        count: 26,
        speed: 5.5
      });
    }
    bus.emit('camera:shake_request', { amount: 0.14 });
    bus.emit('sfx:play', { id: 'ui_click' });
    this._spinAndClose();
  }

  _completeFusionChoice(idA, idB) {
    this._activateFusion([idA, idB]);
    const player = this._ctx?.player;
    const def = elementFusion.resolvePair([idA, idB]);
    if (player) {
      player.anim?.play?.('magic_summon', { force: true, lock: true, timeScale: 1.8, fade: 0.06 });
      bus.emit('particle:burst', {
        position: player.position.clone().setY(1.2),
        color: def?.color ?? 0xffd166,
        count: 34,
        speed: 7.0
      });
    }
    bus.emit('camera:shake_request', { amount: 0.28 });
    bus.emit('sfx:play', { id: 'great_combo_start' });
    this._spinAndClose();
  }

  _spinAndClose() {
    if (!this.wheelEl || this._closingAnim) return;
    this._closingAnim = true;
    const wrap = this.wheelEl.querySelector('#kf-wheel-wrap');
    if (wrap) {
      gsap.to(wrap, {
        rotation: 180,
        scale: 0.72,
        opacity: 0,
        duration: 0.20,
        ease: 'power2.in',
        onComplete: () => {
          this._closingAnim = false;
          gsap.set(wrap, { rotation: 0, scale: 1, opacity: 1 });
          this.closeWheel(false);
        }
      });
    } else {
      this._closingAnim = false;
      this.closeWheel(false);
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
      sub: '2-ELEMENT FUSION LOCKED (15s)',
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
    this._closingAnim = false;
    this._selectedNodes = [];
    this._passedCenter = false;
    this._dragging = false;
    this._dragStartNode = null;
    this.wheelEl.querySelector('#kf-yin-core')?.classList.remove('armed');
    const dragLine = this.wheelEl.querySelector('#kf-drag-line');
    if (dragLine) dragLine.setAttribute('opacity', '0');

    this._setHovered(this.activeId);
    this._refreshWheelVisuals();

    this.wheelEl.style.display = 'grid';
    const wrap = this.wheelEl.querySelector('#kf-wheel-wrap');
    if (wrap) {
      gsap.killTweensOf(wrap);
      gsap.fromTo(wrap, { scale: 0.78, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.16, ease: 'back.out(1.4)' });
    }
    const ring = this.wheelEl.querySelector('#kf-wheel-spin-ring');
    if (ring) {
      gsap.killTweensOf(ring);
      gsap.to(ring, { rotation: 360, transformOrigin: '50% 50%', duration: 10, repeat: -1, ease: 'none' });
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
      if (Math.hypot(mx, my) >= 0.55) {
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

  closeWheel(applySelection = false) {
    if (!this._wheelOpen) return;
    this._wheelOpen = false;
    this._dragging = false;
    this._dragStartNode = null;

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
      }
    }

    if (this.wheelEl) {
      const ring = this.wheelEl.querySelector('#kf-wheel-spin-ring');
      if (ring) gsap.killTweensOf(ring);
      this.wheelEl.style.display = 'none';
    }
    this._selectedNodes = [];
    this._passedCenter = false;

    if (greatRasgan?.gameClock && !greatRasgan.isActive?.()) {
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

  castSignature() {
    if (!stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    const player = this._ctx?.player;
    if (player?.rig?._cinematicLock || player?.knockedDown) return;

    if (this.fusionReady && Array.isArray(this.fusionPair) && this.fusionPair.length >= 2) {
      if (player) {
        player.anim?.play?.('magic_area', { force: true, lock: true, timeScale: 2.0 });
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
          player.anim?.play?.(animName, { force: true, lock: true });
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
    for (const u of this._unsubs) u();
    this.wheelEl?.remove();
  }
}

export const elementManager = new ElementManager();
