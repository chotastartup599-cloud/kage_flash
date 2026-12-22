// src/specialMoves/comboExecutor.js
// KAGE FLASH — Smart GREAT Button & 4-Slot Combo Executor
// Defaults to Preset C3 (God Combo ending in great_rasgan),
// supports live C1/C2/C3 switching via combo:preset_select / combo:select_preset,
// extends Slot 4 Rasgan wait by +1.85s (2.25s total) so GREAT_END never cuts off the spline camera,
// and triggers Small Rasgan (isSmall: true) when GREAT Charge === 0 and Energy >= 35.

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { registry } from '../core/registry.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { fireConeFX } from '../fx/fireCone.js';

const STORAGE_KEY = 'kage_flash_presets_v1';
const SMALL_RASGAN_COST = 35;

const DEFAULT_PRESETS = [
  { name: 'C1 Speed Assassin', blocks: ['kunai_flash', 'blade_slash_combo', 'animal_none', 'tejas_sky_lightning'] },
  { name: 'C2 1v2 Crowd Crusher', blocks: ['double_clone_pincer', 'low_sweep', 'simha', 'vayu_air_vortex'] },
  { name: 'C3 God Combo', blocks: ['teleport_behind', 'uppercut_launcher', 'garuda', 'great_rasgan'] }
];

export default {
  id: 'combo_executor',
  kind: 'special',
  order: 25,

  _ctxRef: null,
  _scene: null,
  _presets: [],
  _activePresetIndex: 2, // Default active preset = C3 God Combo (great_rasgan)
  _availability: { unlocked: false, charges: 1, max: 1 },

  _running: false,
  _elapsed: 0,
  _steps: [],
  _stepIndex: 0,
  _target: null,
  _facing: 1,
  _qteActive: false,
  _qteSuccess: false,
  _qteStart: 0,
  _qteEnd: 0,
  _totalDuration: 0,
  _presetSnapshot: null,
  _bound: false,

  init(ctx) {
    this._ctxRef = ctx;
    this._scene = ctx?.scene || null;
    this._loadPresets();

    if (!this._bound) {
      this._bound = true;
      bus.on('loop:tick', ({ dt }) => this.update(dt));
      bus.on('player:great_request', (d) => this._onGreatRequest(d));
      bus.on('great:availability', (a) => {
        if (a) this._availability = { ...this._availability, ...a };
      });
      bus.on('combo:preset_select', ({ index } = {}) => {
        if (index !== undefined) this.selectPreset(index);
      });
      bus.on('combo:select_preset', ({ index } = {}) => {
        if (index !== undefined) this.selectPreset(index);
      });
      bus.on('combo:preset_save', ({ index, blocks, name }) => this.savePreset(index, blocks, name));
      bus.on(CONST.EVENTS.ROUND_START, () => this.cancel());
    }

    bus.emit('combo:preset_changed', {
      index: this._activePresetIndex,
      preset: this.getActivePreset()
    });
  },

  _loadPresets() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length === 3) {
          this._presets = parsed;
          this._activePresetIndex = 2;
          return;
        }
      }
    } catch (_) {}
    this._presets = JSON.parse(JSON.stringify(DEFAULT_PRESETS));
    this._activePresetIndex = 2;
  },

  _persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this._presets));
    } catch (_) {}
  },

  getPresets() {
    return this._presets;
  },

  getActivePreset() {
    return this._presets[this._activePresetIndex] || this._presets[2] || this._presets[0];
  },

  selectPreset(index) {
    const idx = Number(index);
    if (!Number.isInteger(idx) || idx < 0 || idx >= this._presets.length) return;
    if (this._activePresetIndex === idx) return;
    this._activePresetIndex = idx;
    bus.emit('combo:preset_changed', { index: idx, preset: this.getActivePreset() });
  },

  setPreset(index) {
    this.selectPreset(index);
  },

  savePreset(index, blocks, name = null) {
    if (index < 0 || index >= 3) return;
    if (!Array.isArray(blocks) || blocks.length !== 4) return;
    this._presets[index] = { name: name || `C${index + 1} Custom`, blocks: blocks.slice(0, 4) };
    this._persist();
    bus.emit('combo:preset_saved', { index, preset: this._presets[index] });
  },

  isRunning() {
    return this._running;
  },

  _tryCastSmallRasgan(d) {
    const ctx = this._ctxRef;
    const player = ctx?.player;
    if (!player) return false;

    let allowed = false;
    bus.emit('energy:spend_request', {
      amount: SMALL_RASGAN_COST,
      reason: 'small_rasgan',
      onResult: (ok) => { allowed = ok; }
    });

    if (!allowed) {
      bus.emit('ui:toast', { text: 'Need 35 Energy for Small Rasgan (or GREAT Charge)' });
      return false;
    }

    const target = d?.target || player.target || (ctx.enemies || []).find((e) => e && e.alive !== false);
    bus.emit('special:rasgan_cast', { ctx, target, free: true, mini: true, isSmall: true });
    return true;
  },

  _onGreatRequest(d) {
    if (this._running) {
      if (this._qteActive && !this._qteSuccess) {
        this._qteSuccess = true;
        this._qteActive = false;
        bus.emit(CONST.EVENTS.GREAT_QTE, { success: true });
        bus.emit('sfx:play', { id: 'qte_perfect' });
        bus.emit('banner:show', { title: 'PERFECT TIMING!', sub: 'QTE +15% FINISHER', ms: 900 });
      }
      return;
    }

    if (!stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;

    if (this._availability.unlocked && this._availability.charges >= 1) {
      bus.emit('great:charge_consume');
      this.startCombo(d);
      return;
    }

    this._tryCastSmallRasgan(d);
  },

  startCombo(d) {
    const ctx = this._ctxRef;
    const player = ctx?.player;
    if (!player) return;
    const preset = this.getActivePreset();
    if (!preset || !preset.blocks) return;

    const target = d?.target || player.target || (ctx.enemies || []).find((e) => e && e.alive !== false);
    this._target = target || null;
    this._facing = target?.position
      ? (target.position.x >= player.position.x ? 1 : -1)
      : (d?.facing || player.facing || 1);

    const resolved = preset.blocks.map((id) => registry.get('blocks', id) || null);
    if (resolved.some((b) => !b)) {
      bus.emit('ui:toast', { text: 'Invalid preset block' });
      return;
    }

    const steps = [];
    let t = 0;
    resolved.forEach((block, i) => {
      const isLast = i === resolved.length - 1;
      const isRasgan = block.fxType === 'rasgan' || String(block.id || '').includes('rasgan');
      const duration = isRasgan ? 2.25 : (isLast ? 0.78 : 0.52);
      steps.push({ block, index: i, time: t, duration, isLast });
      t += duration;
    });

    this._steps = steps;
    this._stepIndex = 0;
    this._elapsed = 0;
    this._running = true;
    this._qteSuccess = false;
    this._qteActive = false;
    this._totalDuration = t;
    this._presetSnapshot = preset;

    const lastStep = steps[steps.length - 1];
    this._qteStart = lastStep.time - 0.28;
    this._qteEnd = lastStep.time + 0.14;

    if (target && target.position && player) {
      const dist = Math.hypot(target.position.x - player.position.x, (target.position.z || 0) - (player.position.z || 0));
      if (dist > 4.5) {
        player.position.x = THREE.MathUtils.clamp(
          target.position.x - this._facing * 2.0,
          -CONST.ARENA.BOUNDARY_X + 0.8,
          CONST.ARENA.BOUNDARY_X - 0.8
        );
      }
      player.facing = this._facing;
    }

    if (player) {
      player.iFrames = Math.max(player.iFrames || 0, this._totalDuration + 0.45);
      player.attackLock = Math.max(player.attackLock || 0, this._totalDuration);
    }

    bus.emit(CONST.EVENTS.GREAT_START, { preset: preset.name, blocks: preset.blocks });
    bus.emit('silhouette:pulse', { seconds: Math.max(3.2, this._totalDuration + 0.5) });
    bus.emit('camera:finisher', { duration: this._totalDuration, tiltDeg: 24, focusPos: target?.position?.clone?.() || null });
    bus.emit('sfx:play', { id: 'great_combo_start' });
    bus.emit('banner:show', { title: 'GREAT COMBO', sub: preset.name, ms: 1200 });
  },

  update(dt) {
    if (this._scene) fireConeFX.update?.(dt);
    if (!this._running) return;
    this._elapsed += dt;
    this._qteActive = !this._qteSuccess && this._elapsed >= this._qteStart && this._elapsed <= this._qteEnd;

    while (this._stepIndex < this._steps.length && this._elapsed >= this._steps[this._stepIndex].time) {
      const step = this._steps[this._stepIndex];
      this._executeStep(step);
      this._stepIndex++;
    }

    if (this._elapsed >= this._totalDuration + 0.35) {
      this._finishCombo();
    }
  },

  _playBlockMixamoClip(player, block) {
    const id = String(block.id || '').toLowerCase();
    if (block.fxType === 'animal') {
      player.rig?.playFBXClip?.('magic_summon', { timeScale: 1.35, fade: 0.08, lock: true });
      bus.emit('camera:summon', { duration: 0.85, focusPos: player.position.clone() });
    } else if (id.includes('agni')) {
      player.rig?.playFBXClip?.('magic_agni', { timeScale: 1.35, fade: 0.08, lock: true });
    } else if (id.includes('jal') || id.includes('prithvi')) {
      player.rig?.playFBXClip?.('magic_beam', { timeScale: 1.35, fade: 0.08, lock: true });
    } else if (id.includes('vayu') || id.includes('tejas') || block.fxType === 'fusion') {
      player.rig?.playFBXClip?.('magic_area', { timeScale: 1.35, fade: 0.08, lock: true });
    } else if (block.fxType === 'teleport' || id.includes('shadow') || id.includes('flash')) {
      player.rig?.playFBXClip?.('sprint_dash', { timeScale: 1.75, fade: 0.06, lock: true });
      bus.emit('camera:teleport_flash');
    } else if (id.includes('blade') || id.includes('slash')) {
      player.rig?.playFBXClip?.('sword_combo', { timeScale: 1.25, fade: 0.08, lock: true });
    } else if (id.includes('uppercut')) {
      player.rig?.playFBXClip?.('uppercut', { timeScale: 1.20, fade: 0.08, lock: true });
    } else if (id.includes('sweep')) {
      player.rig?.playFBXClip?.('kick_low', { timeScale: 1.25, fade: 0.08, lock: true });
    } else if (id.includes('kick')) {
      player.rig?.playFBXClip?.('kick_high', { timeScale: 1.25, fade: 0.08, lock: true });
    } else {
      player.rig?.playFBXClip?.('punch', { timeScale: 1.20, fade: 0.08, lock: true });
    }
  },

  _executeStep(step) {
    const block = step.block;
    const ctx = this._ctxRef;
    const player = ctx?.player;
    if (!ctx || !player) return;

    let target = this._target;
    if (!target || target.alive === false) {
      const list = ctx.enemies || [];
      target = list.find((e) => e && e.alive !== false && e.isEnemy !== player.isEnemy) || null;
      this._target = target;
    }

    if (target && target.position) {
      const dist = Math.hypot(target.position.x - player.position.x, (target.position.z || 0) - (player.position.z || 0));
      if (dist > 3.6 && block.fxType !== 'teleport') {
        player.position.x = THREE.MathUtils.clamp(
          target.position.x - this._facing * 1.8,
          -CONST.ARENA.BOUNDARY_X + 0.8,
          CONST.ARENA.BOUNDARY_X - 0.8
        );
      }
    }

    if (block.fxType === 'rasgan' || String(block.id || '').includes('rasgan')) {
      bus.emit('special:rasgan_cast', { ctx, target, free: true, mini: false, isSmall: false });
      return;
    }

    this._playBlockMixamoClip(player, block);

    bus.emit(CONST.EVENTS.GREAT_STEP, {
      index: step.index,
      slot: step.index + 1,
      blockId: block.id,
      block,
      pos: target?.position?.clone?.() || player.position.clone(),
      elementColor: block.color,
      heavy: !!block.heavy
    });
    bus.emit('camera:shake_request', { amount: block.heavy ? 0.35 : 0.16 });

    const baseDmg = (block.damage || 0) * (ctx.getFormStats?.()?.damageMul || 1);

    if (block.fxType === 'animal' && block.animalId && block.animalId !== 'none') {
      bus.emit('animal:summon', { id: block.animalId, ctx: { ...ctx, target } });
      return;
    }

    const enemies = ctx.enemies || [];
    const targets = [];
    if (target && target.isEnemy !== player.isEnemy) targets.push(target);
    if (block.fxType === 'finisher' || block.fxType === 'fusion' || block.id === 'vayu_air_vortex') {
      for (const e of enemies) {
        if (!e || e.alive === false || e.isEnemy === player.isEnemy) continue;
        if (!targets.includes(e)) {
          const d = target
            ? Math.hypot(e.position.x - target.position.x, (e.position.z || 0) - (target.position.z || 0))
            : 0;
          if (!target || d <= 6.2) targets.push(e);
        }
      }
    }

    const qteMul = step.isLast && this._qteSuccess ? 1 + COMBAT_BALANCE.GREAT_COMBO.QTE_DAMAGE_BOOST : 1;
    const dmgEach = baseDmg * qteMul;

    for (const e of targets) {
      if (!e || e.alive === false) continue;
      const isMain = e === target;
      bus.emit('enemy:damage', {
        enemy: e,
        attacker: player,
        amount: isMain ? dmgEach : dmgEach * 0.55,
        heavy: !!block.heavy,
        crit: !!block.crit || (step.isLast && this._qteSuccess),
        element: block.element || 'tejas',
        knockback: { x: this._facing * (block.heavy ? 3.8 : 2.0), z: 0 }
      });
      e.hitStun = Math.max(e.hitStun || 0, block.heavy ? 0.55 : 0.22);

      bus.emit('slash:spawn', {
        position: new THREE.Vector3(e.position.x, 1.2, e.position.z || 0),
        facing: this._facing,
        tiltZ: (Math.random() - 0.5) * 0.8,
        color: block.color || 0x00f5d4,
        scale: block.heavy ? 1.25 : 0.95,
        life: 0.22,
        spin: (Math.random() < 0.5 ? 1 : -1) * 4.5
      });
    }

    if (block.fxType === 'finisher' || block.fxType === 'fusion') {
      bus.emit('hitstop:request', {
        duration: COMBAT_BALANCE.HIT_STOP.FINISHER_DURATION,
        scale: COMBAT_BALANCE.HIT_STOP.FINISHER_SCALE
      });
      bus.emit('silhouette:pulse', { seconds: 2.5 });
      bus.emit('banner:show', { title: block.name.toUpperCase(), sub: 'GREAT FINISHER', ms: 900 });
      if (target?.position) {
        bus.emit('great:step', {
          pos: new THREE.Vector3(target.position.x, 0.02, target.position.z || 0),
          elementColor: block.color
        });
      }
    }

    if (block.fxType === 'teleport' && player) {
      player.iFrames = Math.max(player.iFrames || 0, 0.3);
      bus.emit(CONST.EVENTS.TELEPORT_FLASH, { pos: player.position.clone() });
    }

    if (block.fxType === 'launch' && target) {
      target._launched = true;
    }

    bus.emit('sfx:play', { id: block.heavy ? 'heavy_hit' : 'hit' });
  },

  _finishCombo() {
    const preset = this._presetSnapshot;
    this._running = false;
    this._qteActive = false;

    let synergyLabel = null;
    if (preset && preset.blocks && preset.blocks.length === 4) {
      const animalId = preset.blocks[2];
      const finisherId = preset.blocks[3];
      const finisherBlock = registry.get('blocks', finisherId);
      const finBlockEl = finisherBlock?.element;
      for (const s of COMBAT_BALANCE.SYNERGIES) {
        const matchAnimal = s.animal === animalId;
        const matchEl = Array.isArray(s.elements) && finBlockEl && s.elements.includes(finBlockEl);
        if (matchAnimal && matchEl) {
          synergyLabel = s.label;
          bus.emit('energy:gain', { amount: COMBAT_BALANCE.GREAT_COMBO.SYNERGY_REFUND, reason: 'synergy_refund' });
          bus.emit('banner:show', { title: 'SYNERGY LINK!', sub: `+${COMBAT_BALANCE.GREAT_COMBO.SYNERGY_REFUND} ENERGY REFUND`, ms: 1100 });
          break;
        }
      }
    }

    if (this._qteSuccess) {
      bus.emit('energy:gain', { amount: COMBAT_BALANCE.GREAT_COMBO.QTE_ENERGY_REFUND, reason: 'qte_refund' });
    }

    if (this._target && this._target.alive !== false) {
      bus.emit('enemy:guard_break', { enemy: this._target });
      bus.emit('enemy:energy_drain', {
        enemy: this._target,
        pct: COMBAT_BALANCE.GREAT_COMBO.OPPONENT_ENERGY_DRAIN_PCT
      });
      bus.emit('enemy:awaken_drain', {
        enemy: this._target,
        amount: COMBAT_BALANCE.GREAT_COMBO.OPPONENT_AWAKEN_DRAIN
      });
    }

    bus.emit(CONST.EVENTS.GREAT_END, {
      preset: preset?.name,
      qteSuccess: this._qteSuccess,
      synergy: synergyLabel
    });

    this._steps = [];
    this._presetSnapshot = null;
    this._target = null;
  },

  cancel() {
    if (!this._running) return;
    this._running = false;
    this._steps = [];
    this._qteActive = false;
    this._target = null;
    bus.emit(CONST.EVENTS.GREAT_END, { cancelled: true });
  },

  dispose() {
    this.cancel();
  }
};