// KAGE FLASH — Shadow Clone Manager (Strict Max 2)
// Spawns up to 2 Shadow Clones using SkeletonUtils.clone (from three/addons/utils/SkeletonUtils.js)
// styled with a translucent glowing cyan/purple chakra silhouette shader.
// Clones flank enemies, dash in with synchronized mirror attacks, and support double-tap SHD Kawarimi swap.

import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { FighterRig, loadSharedMixamoAssets } from './fighterRig.js';
import { AnimationMixer } from './animationMixer.js';

const MAX_CLONES = 2;
const CLONE_LIFE = 7.0;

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

    // Apply glowing cyan/purple chakra shader to initial meshes AND cloned Mixamo FBX once ready
    this._applyChakraLook();
    this.rig.onFBXReady(() => this._applyChakraLook());
    this._ensureMixamoClone();

    scene.add(this.root);
    this._time = 0;
  }

  async _ensureMixamoClone() {
    if (this.rig.fbxReady || !this.alive) return;
    const assets = await loadSharedMixamoAssets();
    if (!assets?.base || this.rig.fbxReady || !this.alive) return;
    const cloneScene = SkeletonUtils.clone(assets.base);
    cloneScene.traverse((o) => {
      if (o.isMesh) {
        o.frustumCulled = false;
        o.material = this.chakraMat;
      }
    });
    // FighterRig._initMixamoFBX handles binding if not ready yet; keep chakra look synced
    this._applyChakraLook();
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

  takeMirrorSlash(target, elementId, damage, moveType = 'slash') {
    if (!this.alive || !target || target.alive === false) return;
    if (!!target.isEnemy === !!this.isEnemy) return; // Never hit self or allies

    const tp = target.position || { x: 0, z: 0 };
    const dx = tp.x - this.position.x;
    const dz = (tp.z || 0) - (this.position.z || 0);
    const dir = Math.sign(dx) || 1;

    // Dash in smoothly toward target before mirror strike
    const desiredX = tp.x - dir * 1.45;
    this.position.x = THREE.MathUtils.lerp(
      this.position.x,
      THREE.MathUtils.clamp(desiredX, -CONST.ARENA.BOUNDARY_X + 0.5, CONST.ARENA.BOUNDARY_X - 0.5),
      0.72
    );
    this.root.rotation.y = dx >= 0 ? 0 : Math.PI;
    this._dashLock = 0.28;

    const animKey = moveType === 'kick_high' ? 'kick_high' : (moveType === 'kick_low' ? 'kick_low' : 'slash');
    this.anim.play(animKey, { force: true, lock: true, timeScale: 1.65, fade: 0.08 });
    this.rig.spawnAfterimage?.(0x9b5de5);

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
    this.attackCd = Math.max(0, this.attackCd - dt);
    this._dashLock = Math.max(0, this._dashLock - dt);
    this.chakraMat.uniforms.uTime.value = this._time;

    if (this.life <= 0) {
      this.alive = false;
      this.dispose();
      onExpire?.(this);
      return;
    }

    if (this.life < 0.65) {
      this.chakraMat.uniforms.uOpacity.value = Math.max(0, this.life / 0.65) * 0.75;
    }

    // Pick nearest valid enemy target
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
      // Flank on opposite side of the target from player when possible
      const flankDir = this.side;
      const desiredX = tp.x + flankDir * 1.75;
      const desiredZ = (tp.z || 0) + Math.sin(this.phase) * 0.85 * this.side;

      if (this._dashLock <= 0) {
        const k = 1 - Math.exp(-dt * 6.5);
        const stepX = (desiredX - this.position.x) * k;
        this.position.x += stepX;
        this.position.z += (desiredZ - this.position.z) * k;

        if (!this.anim.locked) {
          this.anim.play(Math.abs(stepX / Math.max(dt, 0.001)) > 0.8 ? 'run' : 'idle');
        }
      }

      // Keep side-profile facing aligned with FighterRig modelGroup rotation
      this.root.rotation.y = dirX >= 0 ? 0 : Math.PI;

      if (this.attackCd <= 0 && dist < 3.4) {
        this.attackCd = 1.45 + Math.random() * 0.45;
        this.takeMirrorSlash(this.target, 'tejas', 14, Math.random() < 0.5 ? 'kick_high' : 'slash');
      }
    } else {
      this.phase += dt * 1.0;
      const ox = playerPos.x - 1.6 * this.side;
      const oz = (playerPos.z || 0) + Math.sin(this.phase) * 1.0;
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
    this._unsubs.push(bus.on(E.MATCH_END, () => this.clearAll()));
  }

  _onCloneRequest(d) {
    if (this.cooldown > 0) return;
    if (this.clones.length >= MAX_CLONES) return;
    if (!this._spendCloneEnergy()) return;

    const basePos = d?.position || this.playerRef?.position || { x: 0, z: 0 };
    const toSpawn = MAX_CLONES - this.clones.length;

    for (let i = 0; i < toSpawn; i++) {
      const idx = this.clones.length;
      const side = idx % 2 === 0 ? 1 : -1;
      const spawnPos = new THREE.Vector3(
        basePos.x + side * 1.8,
        0,
        (basePos.z || 0) + (idx === 0 ? 0.8 : -0.8)
      );
      spawnPos.x = THREE.MathUtils.clamp(spawnPos.x, -CONST.ARENA.BOUNDARY_X + 0.6, CONST.ARENA.BOUNDARY_X - 0.6);
      spawnPos.z = THREE.MathUtils.clamp(spawnPos.z, -CONST.ARENA.BOUNDARY_Z + 0.6, CONST.ARENA.BOUNDARY_Z - 0.6);

      bus.emit('particle:burst', { position: spawnPos.clone().setY(1.1), color: 0x00e5ff, count: 14, speed: 4.5 });
      const unit = new CloneUnit(this.scene, spawnPos, this.elementHex, idx);
      this.clones.push(unit);
    }

    this.cooldown = 1.4;
    bus.emit(CONST.EVENTS.CLONE_SPAWN, { count: this.clones.length, element: this.elementId });
    bus.emit(CONST.EVENTS.SFX || 'sfx:play', { id: 'clone_spawn' });
  }

  _spendCloneEnergy() {
    const cost = COMBAT_BALANCE.ENERGY.COSTS.SHADOW_CLONE;
    let allowed = false;
    bus.emit('energy:spend_request', {
      amount: cost,
      reason: 'shadow_clone',
      onResult: (ok) => { allowed = ok; }
    });
    return allowed;
  }

  kawarimiSwap() {
    if (!this.playerRef) return false;
    if (this.clones.length === 0) {
      // If double-tap happened without an active clone, spawn clones first if energy allows
      this._onCloneRequest({ position: this.playerRef.position });
      if (this.clones.length === 0) return false;
    }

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

    // Smoke puff VFX at both swap coordinates
    bus.emit('particle:burst', { position: pPos.clone().setY(1.1), color: 0xd8e2ec, count: 22, speed: 5.2 });
    bus.emit('particle:burst', { position: cPos.clone().setY(1.1), color: 0x9b5de5, count: 18, speed: 4.8 });
    this.playerRef.rig?.spawnAfterimage?.(0x00e5ff);

    this.playerRef.position.copy(cPos);
    clone.position.copy(pPos);
    this.playerRef.iFrames = Math.max(this.playerRef.iFrames || 0, 0.5);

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
      c.anim.play('slash', { force: true, lock: true, timeScale: 1.65 });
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