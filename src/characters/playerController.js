// KAGE FLASH — Player Duel Controller (Jump-Before-Attack Order Fix + Form Dodge Hook)
// Processes jump() BEFORE melee inputs so Up + ATK/KICK launches into the air first!
// Exposes isGrounded getter, triggers formDef.onDodge() on dash/dodge, and handles Pause key.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { inputManager } from '../input/inputManager.js';
import { formManager } from '../forms/formManager.js';
import { FighterRig } from './fighterRig.js';
import { AnimationMixer } from './animationMixer.js';

export class PlayerController {
  constructor(scene) {
    this.scene = scene;
    this.rig = new FighterRig({ isPlayer: true });
    this.anim = new AnimationMixer(this.rig);
    this.root = this.rig.root;
    scene.add(this.root);

    this.id = 'player_1';
    this.isPlayer = true;
    this.isEnemy = false;

    this.position = this.root.position;
    this.velocity = new THREE.Vector3();
    this.facing = 1;
    this.grounded = true;
    this.crouching = false;
    this.blocking = false;
    this.blockHoldTime = 0;
    this.state = 'idle';

    this.enemies = [];
    this.target = null;
    this.targetLockCooldown = 0;

    this.comboStep = 0;
    this.comboWindow = 0;
    this.lastAttackTime = -99;
    this.attackLock = 0;
    this.externalAnim = false;
    this.airJumpsLeft = 1;
    this.iFrames = 0;
    this.bufferedAction = null;
    this.bufferTimer = 0;

    this.glbModel = null;
    this.glbMixer = null;
    this._time = 0;

    bus.on(CONST.EVENTS.PLAYER_DAMAGED || 'player:damaged', () => {
      if (!this.blocking && this.state !== 'ko') {
        this.externalAnim = false;
        this.rig.playFBXClip?.('hit', { timeScale: 1.5, fade: 0.05, lock: true });
        this.anim.play('hit', { force: true, lock: true, fade: 0.05, timeScale: 1.5 });
        this.rig.flashHit?.();
      }
    });

    bus.on(CONST.EVENTS.TELEPORT_FLASH || 'teleport:flash', () => {
      this.rig.dashGhost?.(0xffd166);
    });

    bus.on(CONST.EVENTS.ROUND_START, () => {
      this.reset(CONST.ARENA.PLAYER_START_X);
    });
  }

  get isGrounded() {
    return this.grounded;
  }

  async loadGLBModel(url = '/models/fighter.glb') {
    try {
      const head = await fetch(url, { method: 'HEAD' });
      const ct = head.headers.get('content-type') || '';
      if (!head.ok || ct.includes('text/html')) return null;

      const loader = new GLTFLoader();
      const gltf = await new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
      const model = gltf?.scene;
      if (!model) return null;

      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      box.getSize(size);
      if (size.y > 0.01) model.scale.setScalar(1.85 / size.y);

      model.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          const lname = (child.name || '').toLowerCase();
          child.material = (lname.includes('eye') || lname.includes('visor') || lname.includes('blade'))
            ? this.rig.materials.eyeGlow
            : this.rig.materials.silhouetteShader;
        }
      });

      this.rig.proceduralGroup.visible = false;
      if (this.rig.fbxRoot) this.rig.fbxRoot.visible = false;
      this.rig.modelGroup.add(model);
      this.glbModel = model;

      if (gltf.animations?.length) {
        this.glbMixer = new THREE.AnimationMixer(model);
      }
      return model;
    } catch {
      return null;
    }
  }

  jump() {
    if (this.attackLock > 0 || this.state === 'ko') return false;
    if (this.grounded) {
      this.velocity.y = CONST.PHYSICS.JUMP_SPEED;
      this.grounded = false;
      this.crouching = false;
      this.anim.play('jump', { force: true });
      return true;
    }
    if (this.airJumpsLeft > 0) {
      this.airJumpsLeft--;
      this.velocity.y = CONST.PHYSICS.JUMP_SPEED * 0.85;
      this.iFrames = Math.max(this.iFrames, 0.14);
      this._triggerFormDodge(1);
      this.anim.play('jump', { force: true });
      return true;
    }
    return false;
  }

  _triggerFormDodge(dirX = 1) {
    this.rig.dashGhost?.();
    const formDef = formManager.getActiveFormDef?.();
    const res = formDef?.onDodge?.({ player: this, target: this.target });
    if (res?.airDashUnlocked && !this.grounded) {
      this.velocity.x = (dirX || this.facing) * 10.5;
    }
  }

  setEnemies(list) {
    this.enemies = list || [];
  }

  reset(startX = CONST.ARENA.PLAYER_START_X) {
    this.position.set(startX, 0, 0);
    this.velocity.set(0, 0, 0);
    this.facing = 1;
    this.grounded = true;
    this.crouching = false;
    this.blocking = false;
    this.state = 'idle';
    this.comboStep = 0;
    this.comboWindow = 0;
    this.attackLock = 0;
    this.externalAnim = false;
    this.airJumpsLeft = 1;
    this.iFrames = 0;
    this.bufferedAction = null;
    this.root.visible = true;
    this.anim.locked = false;
    this.anim.play('idle', { force: true });
  }

  getCenter(out = new THREE.Vector3()) {
    return out.set(this.position.x, this.position.y + 1.15, this.position.z);
  }

  getHandPos(side = 'right', out = new THREE.Vector3()) {
    return this.rig.getHandWorldPos(side, out);
  }

  updateTargetLock() {
    if (!this.enemies || this.enemies.length === 0) {
      this.target = null;
      return;
    }
    const alive = this.enemies.filter((e) => e && e.alive !== false);
    if (alive.length === 0) {
      this.target = null;
      return;
    }

    let nearest = null;
    let bestD = Infinity;
    for (const e of alive) {
      const ep = e.position || e.getPosition?.() || { x: 0, z: 0 };
      const d = Math.hypot(ep.x - this.position.x, (ep.z || 0) - this.position.z);
      if (d < bestD) {
        bestD = d;
        nearest = e;
      }
    }

    if (!this.target || this.target.alive === false) {
      this.target = nearest;
    } else if (this.targetLockCooldown <= 0 && nearest && nearest !== this.target) {
      const tp = this.target.position || { x: 0, z: 0 };
      const curD = Math.hypot(tp.x - this.position.x, (tp.z || 0) - this.position.z);
      if (bestD + 1.2 < curD) this.target = nearest;
    }
  }

  cycleTarget() {
    const alive = this.enemies.filter((e) => e && e.alive !== false);
    if (alive.length <= 1) return;
    const idx = alive.indexOf(this.target);
    this.target = alive[(idx + 1) % alive.length];
    this.targetLockCooldown = 0.4;
    bus.emit('ui:target_switched', { target: this.target });
  }

  update(dt) {
    this._time += dt;
    this.targetLockCooldown = Math.max(0, this.targetLockCooldown - dt);
    this.iFrames = Math.max(0, this.iFrames - dt);
    this.attackLock = Math.max(0, this.attackLock - dt);
    this.comboWindow = Math.max(0, this.comboWindow - dt);
    if (this.comboWindow <= 0) this.comboStep = 0;

    this.updateTargetLock();

    if (inputManager.wasPressed('pause')) {
      bus.emit('ui:toggle_pause');
    }

    const active = stateMachine.is(STATES.PLAYING, STATES.DOJO);
    if (!active) {
      if (!this.externalAnim || this.rig.fbxReady) this.anim.update(dt);
      if (this.glbMixer) this.glbMixer.update(dt);
      this.rig.updateVisuals(dt, this._time, 0);
      return;
    }

    if (inputManager.wasPressed(CONST.ACTIONS.SWITCH_TARGET)) {
      this.cycleTarget();
    }

    if (inputManager.wasPressed('evolve')) {
      bus.emit('ui:form_evolve_click');
    }

    if (this.target) {
      const tp = this.target.position || { x: 0, z: 0 };
      const dx = tp.x - this.position.x;
      if (Math.abs(dx) > 0.2 && this.attackLock <= 0 && !this.blocking) {
        this.facing = dx >= 0 ? 1 : -1;
      }
    }
    this.root.rotation.y = this.facing === 1 ? 0 : Math.PI;

    const mv = inputManager.getMoveVector();
    const sector = inputManager.get6SectorDirection(this.facing);

    // 1. CRITICAL ORDER: Process Jump BEFORE melee attack inputs so Up + ATK/KICK launches first!
    if (inputManager.wasPressed(CONST.ACTIONS.MOVE_UP)) {
      this.jump();
    }

    // Dodge / Evade dash
    if (inputManager.wasPressed(CONST.ACTIONS.MOVE_DOWN) && Math.abs(mv.x) > 0.5 && this.attackLock <= 0) {
      this.iFrames = Math.max(this.iFrames, 0.24);
      this.velocity.x = Math.sign(mv.x) * 11.5;
      this._triggerFormDodge(Math.sign(mv.x));
    }

    const punchPressed = inputManager.wasPressed(CONST.ACTIONS.PUNCH);
    const kickPressed = inputManager.wasPressed(CONST.ACTIONS.KICK);
    const kickHeld = inputManager.isDown(CONST.ACTIONS.KICK);
    const tpPressed = inputManager.wasPressed(CONST.ACTIONS.TELEPORT);
    const elmPressed = inputManager.wasPressed(CONST.ACTIONS.ELEMENT);
    const clonePressed = inputManager.wasPressed(CONST.ACTIONS.CLONE);
    const cloneDouble = inputManager.wasDoubleTapped(CONST.ACTIONS.CLONE);
    const greatPressed = inputManager.wasPressed(CONST.ACTIONS.GREAT);

    // 2. Melee ATK input
    if (punchPressed && this.attackLock <= 0) {
      this.comboStep = this.comboStep >= 4 ? 1 : this.comboStep + 1;
      this.comboWindow = 0.72;
      this.attackLock = 0.17;
      const dirY = mv.y < -0.42 ? 'down' : mv.y > 0.42 ? 'up' : 'neutral';
      const moveType = !this.grounded ? 'air_cleave' : (dirY === 'down' ? 'uppercut' : (this.comboStep >= 3 ? 'slash' : 'punch'));

      bus.emit('player:melee_input', {
        type: moveType,
        button: 'ATK',
        sector,
        step: this.comboStep,
        dirY,
        inAir: !this.grounded,
        position: this.position.clone(),
        facing: this.facing,
        target: this.target
      });
    }

    // 3. Melee KICK input
    if (kickPressed && this.attackLock <= 0) {
      this.attackLock = 0.22;
      const dirY = mv.y < -0.42 ? 'down' : 'neutral';
      const moveType = !this.grounded
        ? 'air_kick'
        : (sector === 'back' || sector === 'down_back' ? 'backflip_kick' : (dirY === 'down' ? 'sweep' : 'kick'));

      bus.emit('player:melee_input', {
        type: moveType,
        button: 'KICK',
        sector,
        inAir: !this.grounded,
        position: this.position.clone(),
        facing: this.facing,
        target: this.target
      });
    }

    // Block / Shield (hold KICK)
    const canBlock = kickHeld && !kickPressed && this.attackLock <= 0 && this.grounded;
    if (canBlock) {
      if (!this.blocking) {
        this.blocking = true;
        this.blockHoldTime = 0;
        this.anim.play('block', { force: true });
      }
      this.blockHoldTime += dt;
    } else if (this.blocking) {
      this.blocking = false;
      this.anim.play('idle', { force: true });
    }

    if (tpPressed) {
      this.rig.dashGhost?.(0xffd166);
      bus.emit('player:teleport_request', {
        position: this.position.clone(),
        facing: this.facing,
        target: this.target
      });
    }

    if (elmPressed) {
      bus.emit('player:element_cycle_request');
    }

    if (cloneDouble) {
      this.rig.dashGhost?.(0x00e5ff);
      bus.emit('player:kawarimi_request', { position: this.position.clone(), facing: this.facing });
    } else if (clonePressed) {
      bus.emit('player:clone_request', { position: this.position.clone(), facing: this.facing, target: this.target });
    }

    if (greatPressed) {
      bus.emit('player:great_request', {
        position: this.position.clone(),
        facing: this.facing,
        target: this.target
      });
    }

    // Movement & Physics
    const speedBase = CONST.PHYSICS.MOVE_SPEED;
    const speedMul = this.blocking ? 0.35 : (this.crouching ? 0.45 : 1.0);
    const targetVx = mv.x * speedBase * speedMul;

    if (this.attackLock <= 0 && (!this.externalAnim || this.rig.fbxReady)) {
      this.velocity.x += (targetVx - this.velocity.x) * Math.min(1, dt * CONST.PHYSICS.GROUND_FRICTION);
      const targetZ = THREE.MathUtils.clamp(
        (this.position.z || 0) + mv.y * 1.4 * dt,
        -CONST.ARENA.BOUNDARY_Z + 0.8,
        CONST.ARENA.BOUNDARY_Z - 0.8
      );
      this.position.z += (targetZ - this.position.z) * Math.min(1, dt * 8);
    } else {
      this.velocity.x *= Math.pow(0.02, dt);
    }

    this.crouching = this.grounded && mv.y < -0.42 && this.attackLock <= 0 && !this.blocking;

    this.velocity.y -= CONST.PHYSICS.GRAVITY * dt;
    this.position.x += this.velocity.x * dt;
    this.position.y += this.velocity.y * dt;
    this.position.z = (this.position.z || 0) + this.velocity.z * dt;

    if (this.position.y <= 0) {
      this.position.y = 0;
      if (this.velocity.y < 0) this.velocity.y = 0;
      if (!this.grounded) {
        this.grounded = true;
        this.airJumpsLeft = 1;
      }
    }

    this.position.x = THREE.MathUtils.clamp(this.position.x, -CONST.ARENA.BOUNDARY_X, CONST.ARENA.BOUNDARY_X);
    this.position.z = THREE.MathUtils.clamp(this.position.z || 0, -CONST.ARENA.BOUNDARY_Z, CONST.ARENA.BOUNDARY_Z);

    if ((!this.externalAnim || this.rig.fbxReady) && !this.anim.locked && this.attackLock <= 0) {
      if (!this.grounded) {
        if (this.anim.current !== 'air_kick' && this.anim.current !== 'jump') {
          this.anim.play('jump', { force: true });
        }
      } else if (this.blocking) {
        if (this.anim.current !== 'block') this.anim.play('block', { force: true });
      } else if (this.crouching) {
        if (this.anim.current !== 'crouch') this.anim.play('crouch', { force: true });
      } else if (Math.abs(this.velocity.x) > 0.5) {
        if (this.anim.current !== 'run') this.anim.play('run', { force: true });
      } else {
        if (this.anim.current !== 'idle') this.anim.play('idle', { force: true });
      }
    }

    if (!this.externalAnim || this.rig.fbxReady) {
      this.anim.update(dt);
    }
    if (this.glbMixer) this.glbMixer.update(dt);
    this.rig.updateVisuals(dt, this._time, Math.min(1, Math.abs(this.velocity.x) / 7));
  }

  setForm(formId, elementHex = null) {
    this.rig.setFormVisual(formId, elementHex);
  }

  setElement(hex) {
    this.rig.setElementColor(hex);
  }

  playKO() {
    this.externalAnim = false;
    this.rig.playFBXClip?.('ko_fall', { fade: 0.08, timeScale: 0.9, lock: true, clamp: true });
    this.anim.play('ko_fall', { force: true, lock: true, fade: 0.08 });
    this.velocity.set(0, 0, 0);
  }

  dispose() {
    this.scene.remove(this.root);
    this.rig.dispose();
  }
}