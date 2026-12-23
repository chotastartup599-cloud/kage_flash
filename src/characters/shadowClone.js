// src/characters/shadowClone.js
// KAGE FLASH — Shadow Clone Manager (Strict Max 2 + Active Hitboxes + Damage/Knockback + Poof Destroy)
// Clones now have real HP (220), takeDamage(), applyKnockback(), hitStun, and smoke-poof destruction
// when struck by enemy attacks, ranged skills, or Rasengan, and use walk_forward + trimmed slash.

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { FighterRig, CLIP_SPEEDS } from './fighterRig.js';
import { AnimationMixer } from './animationMixer.js';

const MAX_CLONES = 2;
const CLONE_LIFE = 7.0;
const CLONE_MAX_HP = 220;

function createChakraCloneMaterial(cyanHex = 0x00e5ff, purpleHex = 0x9b5de5, opacity = 0.72) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColorA: { value: new THREE.Color(cyanHex) },
      uColorB: { value: new THREE.Color(purpleHex) },
      uOpacity: { value: opacity },
      uTime: { value: 0 }
    },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      varying vec3 vNormView;
      varying vec3 vViewPos;
      void main() {
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        vNormView = normalize(transformedNormal);
        vViewPos = -mvPosition.xyz;
      }
    `,
    fragmentShader: `
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uOpacity;
      uniform float uTime;
      varying vec3 vNormView;
      varying vec3 vViewPos;
      void main() {
        vec3 viewDir = normalize(vViewPos);
        float fresnel = pow(1.0 - max(dot(viewDir, normalize(vNormView)), 0.0), 2.1);
        float pulse = 0.5 + 0.5 * sin(uTime * 5.0);
        vec3 rim = mix(uColorA, uColorB, pulse) * (1.2 + fresnel * 1.4);
        vec3 base = mix(vec3(0.03, 0.06, 0.12), rim, clamp(fresnel + 0.22, 0.0, 1.0));
        gl_FragColor = vec4(base, uOpacity * (0.55 + 0.45 * fresnel));
      }
    `
  });
}

class CloneUnit {
  constructor(scene, position, elementHex, index = 0) {
    this.scene = scene;
    this.alive = true;
    this.isEnemy = false;
    this.isPlayer = true;
    this.isClone = true;
    this.id = `shadow_clone_${index}_${Math.floor(Math.random() * 10000)}`;
    this.maxHp = CLONE_MAX_HP;
    this.hp = CLONE_MAX_HP;
    this.iFrames = 0.15;
    this.hitStun = 0;
    this.knockbackVelX = 0;
    this.life = CLONE_LIFE;
    this.attackCd = 0.45;
    this.target = null;
    this.phase = index * Math.PI + Math.random() * 0.6;
    this.side = index % 2 === 0 ? 1 : -1;
    this._dashLock = 0;

    this.chakraMat = createChakraCloneMaterial(0x00e5ff, 0x9b5de5, 0.75);

    this.rig = new FighterRig({ isPlayer: true, elementColor: elementHex || 0x00e5ff });
    this.rig.setFormVisual('advanced', elementHex || 0x00e5ff);
    this.root = this.rig.root;
    this.root.position.copy(position);
    this.root.position.y = 0;

    this.anim = new AnimationMixer(this.rig);
    this.anim.play('idle', { force: true });

    this._applyChakraLook();
    this.rig.onFBXReady(() => this._applyChakraLook());

    scene.add(this.root);
    this._time = 0;
  }

  _applyChakraLook() {
    this.root.traverse((o) => {
      if (o.isMesh) {
        const lname = (o.name || '').toLowerCase();
        if (lname.includes('eye') || lname.includes('katanaedge') || lname.includes('kunaipoint')) return;
        o.material = this.chakraMat;
      }
    });
  }

  get position() {
    return this.root.position;
  }

  applyKnockback(vec) {
    if (!vec) return;
    this.knockbackVelX = (vec.x || 0) * 7.5;
  }

  takeDamage(amount = 20, attacker = null, opts = {}) {
    if (!this.alive || this.iFrames > 0) return 0;
    if (attacker && attacker.isEnemy === this.isEnemy) return 0;

    this.hp = Math.max(0, this.hp - amount);
    this.iFrames = 0.14;
    this.hitStun = Math.max(this.hitStun, opts.heavy ? 0.45 : 0.25);

    const dir = attacker?.position
      ? (this.position.x >= attacker.position.x ? 1 : -1)
      : (opts.dir || -1);
    this.applyKnockback({ x: dir * (opts.heavy ? 2.2 : 1.1) });

    this.anim.play(opts.heavy ? 'hit_heavy' : 'hit', { force: true, lock: true });
    bus.emit('particle:burst', {
      position: this.position.clone().setY(1.1),
      color: 0x00e5ff,
      count: 10,
      speed: 4.0
    });

    if (this.hp <= 0) {
      this.poofDestroy();
    }
    return amount;
  }

  poofDestroy() {
    if (!this.alive) return;
    this.alive = false;
    const p = this.position.clone().setY(1.0);
    bus.emit('particle:burst', { position: p, color: 0xd8e2ec, count: 22, speed: 5.5 });
    bus.emit('sfx:play', { id: 'clone_poof' });
    this.dispose();
  }

  takeMirrorSlash(target, elementId, damage, moveType = 'slash') {
    if (!this.alive || !target || target.alive === false) return;
    if (!!target.isEnemy === !!this.isEnemy) return;

    const tp = target.position || { x: 0, z: 0 };
    const dx = tp.x - this.position.x;
    const dz = (tp.z || 0) - (this.position.z || 0);
    const dir = Math.sign(dx) || 1;

    const desiredX = tp.x - dir * 1.45;
    this.position.x = THREE.MathUtils.lerp(
      this.position.x,
      THREE.MathUtils.clamp(desiredX, -CONST.ARENA.BOUNDARY_X + 0.5, CONST.ARENA.BOUNDARY_X - 0.5),
      0.72
    );
    this.root.rotation.y = dx >= 0 ? 0 : Math.PI;
    this._dashLock = 0.28;

    const animKey = moveType === 'kick_high' ? 'kick_high' : (moveType === 'kick_low' ? 'kick_low' : 'slash');
    this.anim.play(animKey, { force: true, lock: true, timeScale: CLIP_SPEEDS[animKey] || 2.0, fade: 0.08 });
    this.rig.dashGhost?.(0x9b5de5);

    const hitPos = new THREE.Vector3(tp.x, animKey === 'kick_low' ? 0.35 : 1.4, tp.z || 0);
    bus.emit('slash:spawn', {
      position: hitPos,
      facing: dir,
      tiltZ: 0.45 * this.side,
      color: this.side > 0 ? 0x00e5ff : 0x9b5de5,
      scale: 0.95,
      life: 0.20,
      spin: dir * 4.0
    });

    const dist = Math.hypot(tp.x - this.position.x, dz);
    if (dist <= 2.9) {
      bus.emit('enemy:damage', {
        enemy: target,
        attacker: this,
        amount: Math.max(8, damage),
        heavy: false,
        knockback: { x: dir * 0.4, z: 0 },
        element: elementId
      });
    }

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
    this.iFrames = Math.max(0, this.iFrames - dt);
    this.hitStun = Math.max(0, this.hitStun - dt);
    this.attackCd = Math.max(0, this.attackCd - dt);
    this._dashLock = Math.max(0, this._dashLock - dt);
    this.chakraMat.uniforms.uTime.value = this._time;

    if (Math.abs(this.knockbackVelX) > 0.02) {
      this.position.x = THREE.MathUtils.clamp(
        this.position.x + this.knockbackVelX * dt,
        -CONST.ARENA.BOUNDARY_X + 0.4,
        CONST.ARENA.BOUNDARY_X - 0.4
      );
      this.knockbackVelX *= Math.exp(-9.5 * dt);
    }

    if (this.life <= 0) {
      this.poofDestroy();
      onExpire?.(this);
      return;
    }

    if (this.life < 0.65) {
      this.chakraMat.uniforms.uOpacity.value = Math.max(0, this.life / 0.65) * 0.75;
    }

    if (this.hitStun > 0) {
      this.anim.update(dt);
      this.rig.updateVisuals(dt, this._time, 0.2);
      return;
    }

    if (!this.target || this.target.alive === false) {
      let best = null;
      let bd = Infinity;
      for (const e of enemies) {
        if (!e || e.alive === false || !e.isEnemy) continue;
        const ep = e.position || { x: 0, z: 0 };
        const d = Math.hypot(ep.x - this.position.x, (ep.z || 0) - this.position.z);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      this.target = best;
    }

    if (this.target) {
      const tp = this.target.position || { x: 0, z: 0 };
      const dx = tp.x - this.position.x;
      const dz = (tp.z || 0) - (this.position.z || 0);
      const dist = Math.hypot(dx, dz) || 1;
      const dirX = dx >= 0 ? 1 : -1;

      this.phase += dt * 1.6;
      const desiredX = tp.x + this.side * 1.75;
      const desiredZ = (tp.z || 0) + Math.sin(this.phase) * 0.65 * this.side;

      if (this._dashLock <= 0) {
        const k = 1 - Math.exp(-dt * 6.5);
        const stepX = (desiredX - this.position.x) * k;
        this.position.x += stepX;
        this.position.z += (desiredZ - this.position.z) * k;

        if (!this.anim.locked) {
          const moving = Math.abs(stepX / Math.max(dt, 0.001)) > 0.6;
          this.anim.play(moving ? 'walk_forward' : 'idle', { timeScale: moving ? 1.4 : 1.0 });
        }
      }

      this.root.rotation.y = dirX >= 0 ? 0 : Math.PI;

      if (this.attackCd <= 0 && dist < 3.4) {
        this.attackCd = 1.45 + Math.random() * 0.45;
        this.takeMirrorSlash(this.target, 'tejas', 14, Math.random() < 0.5 ? 'kick_high' : 'slash');
      }
    } else {
      this.phase += dt * 1.0;
      const ox = playerPos.x - 1.6 * this.side;
      const oz = (playerPos.z || 0) + Math.sin(this.phase) * 0.8;
      this.position.x += (ox - this.position.x) * Math.min(1, dt * 5);
      this.position.z += (oz - this.position.z) * Math.min(1, dt * 5);
      if (!this.anim.locked) this.anim.play('idle');
    }

    this.position.x = THREE.MathUtils.clamp(this.position.x, -CONST.ARENA.BOUNDARY_X + 0.4, CONST.ARENA.BOUNDARY_X - 0.4);
    this.position.z = THREE.MathUtils.clamp(this.position.z || 0, -CONST.ARENA.BOUNDARY_Z + 0.4, CONST.ARENA.BOUNDARY_Z - 0.4);

    this.anim.update(dt);
    this.rig.updateVisuals(dt, this._time, 0.55);
  }

  dispose() {
    this.scene.remove(this.root);
    this.chakraMat.dispose();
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
    this._lastSpawnTimestamp = 0;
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
    // Active Hitbox Check: Enemy attacks, ranged casts, & Dark Rasgan damage clones in range!
    this._unsubs.push(bus.on('enemy:attack_start', ({ enemy } = {}) => {
      if (!enemy || !this.clones.length) return;
      for (let i = this.clones.length - 1; i >= 0; i--) {
        const c = this.clones[i];
        const dist = Math.abs(c.position.x - enemy.position.x);
        if (dist <= 3.1) {
          c.takeDamage((enemy.damage || 28) * 0.85, enemy, { heavy: false });
          if (!c.alive) this.clones.splice(i, 1);
        }
      }
    }));
    this._unsubs.push(bus.on('player:damaged', (d = {}) => {
      if (!this.clones.length) return;
      const center = this.playerRef?.position;
      if (!center) return;
      for (let i = this.clones.length - 1; i >= 0; i--) {
        const c = this.clones[i];
        if (Math.abs(c.position.x - center.x) <= 3.6) {
          c.takeDamage((d.amount || 24) * 0.8, null, { heavy: !!d.heavy });
          if (!c.alive) this.clones.splice(i, 1);
        }
      }
    }));
    this._unsubs.push(bus.on('clone:damage', ({ clone, amount, attacker, heavy } = {}) => {
      if (clone && clone.takeDamage) {
        clone.takeDamage(amount ?? 25, attacker, { heavy: !!heavy });
        if (!clone.alive) {
          const idx = this.clones.indexOf(clone);
          if (idx >= 0) this.clones.splice(idx, 1);
        }
      }
    }));

    this._unsubs.push(bus.on(E.GREAT_START, () => this._onGreatStart()));
    this._unsubs.push(bus.on('round:reset', () => this.clearAll()));
    this._unsubs.push(bus.on(E.MATCH_END, () => this.clearAll()));
  }

  _spawnCloneUnits(basePos, count = MAX_CLONES) {
    for (let i = 0; i < count; i++) {
      if (this.clones.length >= MAX_CLONES) break;
      const idx = this.clones.length;
      const side = idx % 2 === 0 ? 1 : -1;
      const spawnPos = new THREE.Vector3(
        basePos.x + side * 1.8,
        0,
        (basePos.z || 0) + (idx === 0 ? 0.6 : -0.6)
      );
      spawnPos.x = THREE.MathUtils.clamp(spawnPos.x, -CONST.ARENA.BOUNDARY_X + 0.6, CONST.ARENA.BOUNDARY_X - 0.6);
      spawnPos.z = THREE.MathUtils.clamp(spawnPos.z, -CONST.ARENA.BOUNDARY_Z + 0.6, CONST.ARENA.BOUNDARY_Z - 0.6);

      bus.emit('particle:burst', { position: spawnPos.clone().setY(1.1), color: 0x00e5ff, count: 14, speed: 4.5 });
      const unit = new CloneUnit(this.scene, spawnPos, this.elementHex, idx);
      this.clones.push(unit);
    }
  }

  _onCloneRequest(d) {
    if (this.cooldown > 0) return;
    if (this.clones.length >= MAX_CLONES) return;
    if (!this._spendEnergy(COMBAT_BALANCE.ENERGY.COSTS.SHADOW_CLONE, 'shadow_clone')) return;

    const basePos = d?.position || this.playerRef?.position || { x: 0, z: 0 };
    this._spawnCloneUnits(basePos, MAX_CLONES - this.clones.length);
    this._lastSpawnTimestamp = performance.now();
    this.cooldown = 1.4;

    bus.emit(CONST.EVENTS.CLONE_SPAWN, { count: this.clones.length, element: this.elementId });
    bus.emit(CONST.EVENTS.SFX || 'sfx:play', { id: 'clone_spawn' });
  }

  _spendEnergy(amount, reason) {
    let allowed = false;
    bus.emit('energy:spend_request', {
      amount,
      reason,
      onResult: (ok) => { allowed = ok; }
    });
    return allowed;
  }

  kawarimiSwap() {
    if (!this.playerRef) return false;
    const now = performance.now();
    const justSpawnedFromTap1 = (now - this._lastSpawnTimestamp) <= 350;

    if (this.clones.length === 0) {
      const cost = COMBAT_BALANCE.ENERGY.COSTS.KAWARIMI_SWAP;
      if (!this._spendEnergy(cost, 'kawarimi')) return false;
      this._spawnCloneUnits(this.playerRef.position, 1);
      if (this.clones.length === 0) return false;
    } else if (!justSpawnedFromTap1) {
      const cost = COMBAT_BALANCE.ENERGY.COSTS.KAWARIMI_SWAP;
      if (!this._spendEnergy(cost, 'kawarimi')) return false;
    }

    const clone = this.clones[0];
    const pPos = this.playerRef.position.clone();
    const cPos = clone.position.clone();

    bus.emit('particle:burst', { position: pPos.clone().setY(1.1), color: 0xd8e2ec, count: 22, speed: 5.2 });
    bus.emit('particle:burst', { position: cPos.clone().setY(1.1), color: 0x9b5de5, count: 18, speed: 4.8 });
    this.playerRef.rig?.dashGhost?.(0x00e5ff);

    this.playerRef.position.copy(cPos);
    clone.position.copy(pPos);
    this.playerRef.iFrames = Math.max(this.playerRef.iFrames || 0, 0.5);

    if (this.playerRef.target?.position) {
      const dx = this.playerRef.target.position.x - this.playerRef.position.x;
      this.playerRef.facing = dx >= 0 ? 1 : -1;
      clone.root.rotation.y = (this.playerRef.target.position.x - clone.position.x) >= 0 ? 0 : Math.PI;
    }

    bus.emit(CONST.EVENTS.CLONE_SWAP, {
      playerFrom: pPos,
      cloneFrom: cPos,
      cloneIndex: 0
    });
    bus.emit(CONST.EVENTS.SFX || 'sfx:play', { id: 'kawarimi' });
    return true;
  }

  _onPlayerMeleeHit(d) {
    if (!this.clones.length || !d?.target || !d.target.isEnemy) return;
    const dmg = (d.damage || 22) * 0.45;
    for (const c of this.clones) {
      c.takeMirrorSlash(d.target, this.elementId, dmg, d.type);
    }
  }

  _onGreatStart() {
    if (!this.clones.length) return;
    for (const c of this.clones) {
      c.anim.play('slash', { force: true, lock: true, timeScale: CLIP_SPEEDS.slash || 2.0 });
    }
  }

  update(dt) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (!this.playerRef) return;
    const enemies = this.enemiesRef || [];

    for (let i = this.clones.length - 1; i >= 0; i--) {
      const c = this.clones[i];
      c.update(dt, this.playerRef.position, enemies, () => {
        const idx = this.clones.indexOf(c);
        if (idx >= 0) this.clones.splice(idx, 1);
      });
    }
  }

  clearAll() {
    for (const c of this.clones) c.dispose();
    this.clones.length = 0;
    this.cooldown = 0;
    this._lastSpawnTimestamp = 0;
  }

  dispose() {
    this.clearAll();
    for (const u of this._unsubs) u();
  }
}
