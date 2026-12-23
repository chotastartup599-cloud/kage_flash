// KAGE FLASH — Zero-Overlap Sequenced 4-Phase GREAT Combo Choreography (Final Patch A)
// Fix: re-asserts cinema:bars:true at start of Phase 3 so black letterbox bars stay seamlessly ON
// right after Phase 2's Animal Summon finishes until the entire GREAT combo ends!

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { registry } from '../core/registry.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { fireConeFX } from '../fx/fireCone.js';
import { rasenganFX } from '../fx/shaderRasengan.js';
import { cameraRig } from '../scene/cameraRig.js';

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
  _activePresetIndex: 2,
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
      bus.on('loop:tick', ({ rawDt, dt }) => this.update(rawDt ?? dt ?? 0.016));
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

    const bMob = registry.get('blocks', preset.blocks[0]);
    const bMelee = registry.get('blocks', preset.blocks[1]);
    const bAnimal = registry.get('blocks', preset.blocks[2]);
    const bFin = registry.get('blocks', preset.blocks[3]);

    if (!bMob || !bMelee || !bAnimal || !bFin) {
      bus.emit('ui:toast', { text: 'Invalid preset block' });
      return;
    }

    const hasAnimal = bAnimal.animalId && bAnimal.animalId !== 'none';
    const isRasganFin = bFin.fxType === 'rasgan' || String(bFin.id || '').includes('rasgan');

    const steps = [];
    let t = 0;

    steps.push({ phase: 'intro', time: t, duration: 0.90 });
    t += 0.90;

    if (hasAnimal) {
      steps.push({ phase: 'animal', block: bAnimal, index: 2, time: t, duration: 2.65 });
      t += 2.65;
    }

    steps.push({ phase: 'mobility', block: bMob, index: 0, time: t, duration: 0.48 });
    t += 0.48;

    steps.push({ phase: 'melee', block: bMelee, index: 1, time: t, duration: 0.52 });
    t += 0.52;

    const finDur = isRasganFin ? 2.40 : 1.95;
    steps.push({ phase: 'finisher', block: bFin, index: 3, time: t, duration: finDur, isLast: true });
    t += finDur;

    this._steps = steps;
    this._stepIndex = 0;
    this._elapsed = 0;
    this._running = true;
    this._qteSuccess = false;
    this._qteActive = false;
    this._totalDuration = t;
    this._presetSnapshot = preset;

    const finStep = steps[steps.length - 1];
    this._qteStart = finStep.time - 0.30;
    this._qteEnd = finStep.time + 0.16;

    if (player) {
      player.facing = this._facing;
      player.iFrames = Math.max(player.iFrames || 0, this._totalDuration + 0.45);
      player.attackLock = Math.max(player.attackLock || 0, this._totalDuration);
    }

    bus.emit(CONST.EVENTS.GREAT_START, { preset: preset.name, blocks: preset.blocks });
    bus.emit('cinema:bars', { show: true });
    bus.emit('silhouette:pulse', { seconds: Math.max(4.0, this._totalDuration) });
    bus.emit('sfx:play', { id: 'great_combo_start' });
    bus.emit('banner:show', { title: 'GREAT COMBO', sub: preset.name, ms: 1200 });
  },

  update(rawDt) {
    const dt = Math.min(rawDt || 0.016, 0.05);
    if (this._scene) fireConeFX.update?.(dt);
    if (!this._running) return;
    this._elapsed += dt;
    this._qteActive = !this._qteSuccess && this._elapsed >= this._qteStart && this._elapsed <= this._qteEnd;

    while (this._stepIndex < this._steps.length && this._elapsed >= this._steps[this._stepIndex].time) {
      const step = this._steps[this._stepIndex];
      this._executePhase(step);
      this._stepIndex++;
    }

    if (this._elapsed >= this._totalDuration + 0.15) {
      this._finishCombo();
    }
  },

  _executePhase(step) {
    const ctx = this._ctxRef;
    const player = ctx?.player;
    if (!ctx || !player) return;

    let target = this._target;
    if (!target || target.alive === false) {
      const list = ctx.enemies || [];
      target = list.find((e) => e && e.alive !== false && e.isEnemy !== player.isEnemy) || null;
      this._target = target;
    }

    if (step.phase === 'intro') {
      player.anim?.play?.('magic_summon', { force: true, lock: true, timeScale: 1.8 });
      bus.emit('time:slowmo_request', { scale: 0.45, duration: 0.85 });
      rasenganFX.spawnGroundSeal({
        position: player.position.clone(),
        duration: 1.2,
        colorA: 0x00e5ff,
        colorB: 0xffd166,
        tiltCamera: true
      });
      return;
    }

    if (step.phase === 'animal') {
      bus.emit('time:slowmo_request', { scale: 0.35, duration: 1.8 });
      bus.emit('animal:summon', { id: step.block.animalId, ctx: { ...ctx, target } });
      return;
    }

    if (step.phase === 'mobility') {
      // Seamless Cinema Bars handoff right after Phase 2 Animal Summon ends!
      bus.emit('cinema:bars', { show: true });
      cameraRig.setSpeedLines(true);
      bus.emit('time:slowmo_request', { scale: 0.55, duration: 0.90 });
      player.anim?.play?.('sprint_dash', { force: true, lock: true, timeScale: 1.8, duration: 0.35 });
      player.rig?.dashGhost?.(0xffd166);
      if (target?.position) {
        player.position.x = THREE.MathUtils.clamp(
          target.position.x - this._facing * 1.75,
          -CONST.ARENA.BOUNDARY_X + 0.8,
          CONST.ARENA.BOUNDARY_X - 0.8
        );
      }
      bus.emit(CONST.EVENTS.TELEPORT_FLASH, { pos: player.position.clone() });
      return;
    }

    if (step.phase === 'melee') {
      bus.emit('cinema:bars', { show: true });
      cameraRig.setSpeedLines(false);
      const b = step.block;
      const anim = String(b.id || '').includes('uppercut')
        ? 'uppercut'
        : (String(b.id || '').includes('sweep') ? 'kick_low' : (String(b.id || '').includes('kick') ? 'kick_high' : 'slash'));
      player.anim?.play?.(anim, { force: true, lock: true });

      const baseDmg = (b.damage || 40) * (ctx.getFormStats?.()?.damageMul || 1);
      if (target && target.alive !== false) {
        bus.emit('enemy:damage', {
          enemy: target,
          attacker: player,
          amount: baseDmg,
          heavy: true,
          element: b.element || 'tejas',
          knockback: { x: this._facing * 2.2, z: 0 }
        });
        bus.emit('slash:spawn', {
          position: target.position.clone().setY(1.25),
          facing: this._facing,
          color: b.color || 0x00e5ff,
          scale: 1.4,
          life: 0.25
        });
      }
      bus.emit('camera:shake_request', { amount: 0.34, dirX: this._facing });
      bus.emit('sfx:play', { id: 'heavy_hit' });
      return;
    }

    if (step.phase === 'finisher') {
      bus.emit('cinema:bars', { show: true });
      const b = step.block;
      const bid = String(b.id || '').toLowerCase();

      if (b.fxType === 'rasgan' || bid.includes('rasgan')) {
        bus.emit('special:rasgan_cast', { ctx, target, free: true, mini: false, isSmall: false });
        return;
      }

      const elId = b.element || (bid.includes('agni') ? 'agni' : bid.includes('jal') ? 'jal' : bid.includes('vayu') ? 'vayu' : bid.includes('prithvi') ? 'prithvi' : 'tejas');
      const power = registry.get('powers', elId);
      if (power?.cast) {
        power._cd = 0;
        power.cast({ ...ctx, target });
      }
      bus.emit(CONST.EVENTS.GREAT_STEP, {
        index: step.index,
        slot: 4,
        blockId: b.id,
        block: b,
        pos: target?.position?.clone?.() || player.position.clone(),
        elementColor: b.color,
        heavy: true
      });
    }
  },

  _finishCombo() {
    const preset = this._presetSnapshot;
    const player = this._ctxRef?.player;
    this._running = false;
    this._qteActive = false;

    if (player) player.attackLock = 0;
    bus.emit('cinema:bars', { show: false });
    cameraRig.setSpeedLines(false);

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
    if (this._ctxRef?.player) this._ctxRef.player.attackLock = 0;
    bus.emit('cinema:bars', { show: false });
    cameraRig.setSpeedLines(false);
    bus.emit(CONST.EVENTS.GREAT_END, { cancelled: true });
  },

  dispose() {
    this.cancel();
  }
};
