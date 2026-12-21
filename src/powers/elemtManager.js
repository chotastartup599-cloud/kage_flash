// KAGE FLASH — Element Manager
// Cycles 5 elements (Agni, Prithvi, Jal, Vayu, Tejas), emits element:changed,
// handles normal-hit infusion status, and element hold for Fusion stance.

import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { registry } from '../core/registry.js';

export class ElementManager {
  constructor() {
    this.activeId = 'tejas';
    this.previousId = 'agni';
    this.list = COMBAT_BALANCE.ELEMENTS_LIST; // ['agni','prithvi','jal','vayu','tejas']
    this.index = this.list.indexOf('tejas');
    this.fusionReady = false;
    this.fusionPair = null;
    this._initialized = false;
    this._unsubs = [];
    this._infusionTimer = 0;
  }

  init() {
    if (this._initialized) return;
    this._initialized = true;

    this._unsubs.push(bus.on('player:element_cycle_request', () => this.cycleElement()));
    this._unsubs.push(bus.on('player:element_cast_request', () => this.castSignature()));
    this._unsubs.push(bus.on('element:hold_start', () => this.onElementHold()));
    this._unsubs.push(bus.on('form:active', ({ stage }) => {
      if (stage >= 2) this._infusionTimer = 5.0;
    }));
    this._unsubs.push(bus.on(CONST.EVENTS.ROUND_START, () => {
      this._resetToDefault();
    }));
    this._unsubs.push(bus.on(CONST.EVENTS.MATCH_END, () => {
      this.fusionReady = false;
    }));

    // Emit initial
    this._emitChange('init');
  }

  _resetToDefault() {
    this.activeId = 'tejas';
    this.index = this.list.indexOf('tejas');
    this.fusionReady = false;
    this.fusionPair = null;
    this._emitChange('round_reset');
  }

  cycleElement() {
    bus.emit('energy:spend_request', {
      amount: COMBAT_BALANCE.ENERGY.COSTS.ELEMENT_SWITCH,
      reason: 'element_switch',
      onResult: (ok) => {
        if (!ok) return;
        this.previousId = this.activeId;
        this.index = (this.index + 1) % this.list.length;
        this.activeId = this.list[this.index];
        this._emitChange('cycle');
      }
    });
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
      fusionReady: this.fusionReady
    });
  }

  onElementHold() {
    // Hold element -> pair with previous for fusion stance
    if (this.previousId && this.previousId !== this.activeId) {
      this.fusionPair = [this.previousId, this.activeId];
      this.fusionReady = true;
      bus.emit('element:fusion_ready', {
        pair: this.fusionPair,
        label: `${CONST.ELEMENTS[this.previousId.toUpperCase()].name} + ${CONST.ELEMENTS[this.activeId.toUpperCase()].name}`
      });
    }
  }

  // Trigger active element's signature attack (mouth fire, gorilla hands, etc.)
  castSignature() {
    if (!stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    const def = registry.get('powers', this.activeId);
    if (!def || !def.cast) return;

    const cost = def.energyCost || 20;
    bus.emit('energy:spend_request', {
      amount: cost,
      reason: `element_cast:${this.activeId}`,
      onResult: (ok) => {
        if (!ok) return;
        if (def.cooldownRemaining && def.cooldownRemaining > 0) return;
        def.cast({
          getTarget: () => bus.emit('player:target_query', {}),
          getElementColor: () => this.getColor(),
          getElementColor2: () => this.getColor2()
        });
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
  }

  dispose() {
    for (const u of this._unsubs) u();
  }
}

export const elementManager = new ElementManager();