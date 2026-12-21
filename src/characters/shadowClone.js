// KAGE FLASH — Shadow Clone Manager (Strict Max 2)
// Pincer flank AI, mirror slash on player hit, Kawarimi swap, Great Combo assist.

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { FighterRig } from './fighterRig.js';
import { AnimationMixer } from './animationMixer.js';

const MAX_CLONES = 2;
const CLONE_LIFE = 6.0;

class CloneUnit {
  constructor(scene, position, elementHex) {
    this.scene = scene;
    this.alive = true;
    this.life = CLONE_LIFE;
    this.attackCd = 0.35;
    this.target = null;
    this.phase = Math.random() * Math.PI * 2;
    this.side = Math.random() < 0.5 ? 1 : -1;

    this.rig = new FighterRig({ isPlayer: true });
    this.rig.setFormVisual('advanced', elementHex);
    this.root = this.rig.root;
    this.root.position.copy(position);
    this.root.position.y = 0;
    this.anim = new AnimationMixer(this.rig);
    this.anim.play('idle', { force: true });
    // Slight ghost look
    this.root.traverse((o) => {
      if (o.material && o.material.transparent !== true) {
        o.material.transparent = true;
        o.material.opacity = Math.min(0.78, o.material.opacity ?? 0.78);
      }
    });
    scene.add(this.root);
    this._time = 0;
  }

  get position() {
    return this.root.position;
  }

  takeMirrorSlash(target, elementId, damage) {
    if (!this.alive || !target) return;
    const tp = target.position || { x: 0, z: 0 };
    const angle = Math.atan2(tp.x - this.position.x, (tp.z || 0) - this.position.z);
    this.root.rotation.y = angle;
    this.anim.play('slash1', { force: true, lock: true, duration: 0.32 });
    bus.emit('clone:slash', {
      clone: this,
      target,
      elementId,
      damage,
      position: this.position.clone()
    });
  }

  update(dt, playerPos, enemies, onExpire) {
    if (!this.alive) return;
    this._time += dt;
    this.life -= dt;
    this.attackCd = Math.max(0, this.attackCd - dt);

    if (this.life <= 0) {
      this.alive = false;
      this.dispose();
      onExpire?.(this);
      return;
    }

    // Fade out last 0.6s
    if (this.life < 0.6) {
      const op = Math.max(0, this.life / 0.6) * 0.78;
      this.root.traverse((o) => {
        if (o.material) o.material.opacity = op;
      });
    }

    // Pick nearest enemy to clone
    if (!this.target || this.target.alive === false) {
      let best = null;
      let bd = Infinity;
      for (const e of enemies) {
        if (!e || e.alive === false) continue;
        const ep = e.position || { x: 0, z: 0 };
        const d = Math.hypot(ep.x - this.position.x, (ep.z || 0) - this.position.z);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      this.target = best;
    }

    // Flank movement around target
    if (this.target) {
      const tp = this.target.position || { x: 0, z: 0 };
      const dx = tp.x - this.position.x;
      const dz = (tp.z || 0) - this.position.z;
      const dist = Math.hypot(dx, dz) || 1;
      const nx = dx / dist;
      const nz = dz / dist;
      this.phase += dt * 1.4;

      const flankOffset = Math.sin(this.phase) * 1.6 * this.side;
      const desiredX = tp.x - nx * 3.0 + -nz * flankOffset;
      const desiredZ = (tp.z || 0) - nz * 3.0 + nx * flankOffset;

      const k = 1 - Math.exp(-dt * 5.5);
      this.position.x += (desiredX - this.position.x) * k;
      this.position.z += (desiredZ - this.position.z) * k;

      const faceAngle = Math.atan2(dx, dz);
      this.root.rotation.y = faceAngle;

      // Occasional light projectile / lunge slash
      if (this.attackCd <= 0 && dist < 9) {
        this.attackCd = 1.3 + Math.random() * 0.4;
        this.anim.play('slash2', { force: true, lock: true, duration: 0.34 });
        bus.emit('clone:ranged_attack', {
          clone: this,
          target: this.target,
          position: this.position.clone(),
          origin: new THREE.Vector3(this.position.x, 1.25, this.position.z)
        });
      }
    } else {
      // Orbit player when no enemies
      this.phase += dt * 0.9;
      const ox = playerPos.x + Math.cos(this.phase) * 2.0;
      const oz = (playerPos.z || 0) + Math.sin(this.phase) * 1.4;
      this.position.x += (ox - this.position.x) * Math.min(1, dt * 5);
      this.position.z += (oz - this.position.z) * Math.min(1, dt * 5);
    }

    // Clamp arena
    this.position.x = THREE.MathUtils.clamp(this.position.x, -CONST.ARENA.BOUNDARY_X + 0.4, CONST.ARENA.BOUNDARY_X - 0.4);
    this.position.z = THREE.MathUtils.clamp(this.position.z || 0, -CONST.ARENA.BOUNDARY_Z + 0.4, CONST.ARENA.BOUNDARY_Z - 0.4);

    this.anim.update(dt);
    this.rig.updateVisuals(dt, this._time, 0.5);
  }

  dispose() {
    this.scene.remove(this.root);
    this.rig.dispose();
  }
}

export class ShadowCloneManager {
  constructor(scene) {
    this.scene = scene;
    this.clones = [];
    this.cooldown = 0;
    this.elementHex = 0x00e5ff;
    this.elementId = 'tejas';
    this.playerRef = null;
    this.enemiesRef = [];
    this._unsubs = [];

    this._bindEvents();
  }

  attachRefs(playerRef, enemiesRef) {
    this.playerRef = playerRef;
    this.enemiesRef = enemiesRef || [];
  }

  _bindEvents() {
    const E = CONST.EVENTS;
    this._unsubs.push(bus.on('player:clone_request', (d) => this._onCloneRequest(d)));
    this._unsubs.push(bus.on('player:kawarimi_request', () => this.kawarimiSwap()));
    this._unsubs.push(bus.on('player:melee_hit', (d) => this._onPlayerMeleeHit(d)));
    this._unsubs.push(bus.on('element:changed', (d) => {
      if (d?.color) this.elementHex = d.color;
      if (d?.id) this.elementId = d.id;
    }));
    this._unsubs.push(bus.on(E.GREAT_START, () => this._onGreatStart()));
    this._unsubs.push(bus.on('round:reset', () => this.clearAll()));
  }

  _onCloneRequest(d) {
    if (this.cooldown > 0) return;
    if (this.clones.length >= MAX_CLONES) return;
    const canSpawn = bus.emit && this._spendCloneEnergy();
    if (!canSpawn) return;

    const basePos = d?.position || this.playerRef?.position || { x: 0, z: 0 };
    const toSpawn = MAX_CLONES - this.clones.length;
    for (let i = 0; i < toSpawn; i++) {
      const ang = (i === 0 ? 0.8 : -0.8) + (this.clones.length * 1.1);
      const spawnPos = new THREE.Vector3(
        basePos.x + Math.cos(ang) * 2.0,
        0,
        (basePos.z || 0) + Math.sin(ang) * 1.2
      );
      spawnPos.x = THREE.MathUtils.clamp(spawnPos.x, -CONST.ARENA.BOUNDARY_X + 0.6, CONST.ARENA.BOUNDARY_X - 0.6);
      spawnPos.z = THREE.MathUtils.clamp(spawnPos.z, -CONST.ARENA.BOUNDARY_Z + 0.6, CONST.ARENA.BOUNDARY_Z - 0.6);
      const unit = new CloneUnit(this.scene, spawnPos, this.elementHex);
      this.clones.push(unit);
    }
    this.cooldown = 1.6;
    bus.emit(CONST.EVENTS.CLONE_SPAWN, { count: this.clones.length, element: this.elementId });
    bus.emit(CONST.EVENTS.SF_X || CONST.EVENTS.SFX, { id: 'clone_spawn' });
  }

  _spendCloneEnergy() {
    const cost = COMBAT_BALANCE.ENERGY.COSTS.SHADOW_CLONE;
    // EnergySystem listens to 'energy:spend_request'
    let allowed = false;
    bus.emit('energy:spend_request', {
      amount: cost,
      reason: 'shadow_clone',
      onResult: (ok) => { allowed = ok; }
    });
    return allowed;
  }

  kawarimiSwap() {
    if (this.clones.length === 0 || !this.playerRef) return false;
    let allowed = false;
    const cost = COMBAT_BALANCE.ENERGY.COSTS.KAWARIMI_SWAP;
    bus.emit('energy:spend_request', {
      amount: cost,
      reason: 'kawarimi',
      onResult: (ok) => { allowed = ok; }
    });
    if (!allowed) return false;

    const clone = this.clones[0];
    const pPos = this.playerRef.position.clone();
    const cPos = clone.position.clone();

    this.playerRef.position.copy(cPos);
    clone.position.copy(pPos);
    this.playerRef.iFrames = Math.max(this.playerRef.iFrames || 0, 0.35);

    bus.emit(CONST.EVENTS.CLONE_SWAP, {
      playerFrom: pPos,
      cloneFrom: cPos,
      cloneIndex: 0
    });
    bus.emit(CONST.EVENTS.SFX, { id: 'kawarimi' });
    return true;
  }

  _onPlayerMeleeHit(d) {
    if (!this.clones.length || !d?.target) return;
    const dmg = (d.damage || 20) * 0.45;
    for (const c of this.clones) {
      if (c.target === d.target || Math.random() < 0.65) {
        c.takeMirrorSlash(d.target, this.elementId, dmg);
      }
    }
  }

  _onGreatStart() {
    // Clones assist during GREAT finisher
    if (!this.clones.length) return;
    for (const c of this.clones) {
      c.anim.play('slash1', { force: true, lock: true, duration: 0.4 });
    }
  }

  update(dt) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (!this.playerRef) return;
    const enemies = this.enemiesRef || [];

    for (let i = this.clones.length - 1; i >= 0; i--) {
      const c = this.clones[i];
      c.update(dt, this.playerRef.position, enemies, () => {
        this.clones.splice(i, 1);
      });
    }
  }

  clearAll() {
    for (const c of this.clones) c.dispose();
    this.clones.length = 0;
    this.cooldown = 0;
  }

  dispose() {
    this.clearAll();
    for (const u of this._unsubs) u();
  }
}