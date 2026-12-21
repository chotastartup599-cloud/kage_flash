// KAGE FLASH — Player Duel Controller
// Movement (WASD / Joystick), Jump, Crouch, Block/Parry hold, Auto-Nearest Target Lock,
// Action Event Dispatch (Punch/Kick/Teleport/Element/Clone/Great) + Boundary Clamp.

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { inputManager } from '../input/inputManager.js';
import { FighterRig } from './fighterRig.js';
import { AnimationMixer } from './animationMixer.js';

export class PlayerController {
  constructor(scene) {
    this.scene = scene;
    this.rig = new FighterRig({ isPlayer: true });
    this.anim = new AnimationMixer(this.rig);
    this.root = this.rig.root;
    scene.add(this.root);

    // Transform / Physics
    this.position = this.root.position;
    this.velocity = new THREE.Vector3();
    this.facing = 1;               // +1 right, -1 left
    this.grounded = true;
    this.crouching = false;
    this.blocking = false;
    this.blockHoldTime = 0;
    this.state = 'idle';           // idle | run | jump | crouch | block | attack | dodge | ko

    // Combat / AI lock
    this.enemies = [];
    this.target = null;
    this.targetLockCooldown = 0;

    // Buffers
    this.comboStep = 0;
    this.comboWindow = 0;
    this.lastAttackTime = -99;
    this.attackLock = 0;
    this.airJumpsLeft = 1;
    this.iFrames = 0;

    // Combo input buffer
    this.bufferedAction = null;
    this.bufferTimer = 0;

    this._tmp = new THREE.Vector3();
    this._time = 0;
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
    this.airJumpsLeft = 1;
    this.iFrames = 0;
    this.bufferedAction = null;
    this.root.visible = true;
    this.anim.play('idle', { force: true });
  }

  getCenter(out = new THREE.Vector3()) {
    return out.set(this.position.x, this.position.y + 1.15, this.position.z);
  }

  getHandPos(side = 'right', out = new THREE.Vector3()) {
    return this.rig.getHandWorldPos(side, out);
  }

  // ---------- Target Lock (Auto-Nearest + Manual Switch) ----------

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
      // Stick to current target unless nearest is significantly closer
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

  // ---------- Main Update ----------

  update(dt) {
    this._time += dt;
    this.targetLockCooldown = Math.max(0, this.targetLockCooldown - dt);
    this.iFrames = Math.max(0, this.iFrames - dt);
    this.attackLock = Math.max(0, this.attackLock - dt);
    this.comboWindow = Math.max(0, this.comboWindow - dt);
    if (this.comboWindow <= 0) this.comboStep = 0;

    this.updateTargetLock();

    // Only full control during active play / dojo
    const active = stateMachine.is(STATES.PLAYING, STATES.DOJO);
    if (!active) {
      this.anim.update(dt);
      this.rig.updateVisuals(dt, this._time, 0);
      return;
    }

    // Manual target switch
    if (inputManager.wasPressed(CONST.ACTIONS.SWITCH_TARGET)) {
      this.cycleTarget();
    }

    // Face current target
    if (this.target) {
      const tp = this.target.position || { x: 0, z: 0 };
      const dx = tp.x - this.position.x;
      if (Math.abs(dx) > 0.25 && this.attackLock <= 0 && !this.blocking) {
        this.facing = dx >= 0 ? 1 : -1;
      }
    }
    this.root.rotation.y = this.facing === 1 ? 0 : Math.PI;

    // Inputs
    const mv = inputManager.getMoveVector();
    const punchPressed = inputManager.wasPressed(CONST.ACTIONS.PUNCH);
    const kickPressed = inputManager.wasPressed(CONST.ACTIONS.KICK);
    const kickHeld = inputManager.isDown(CONST.ACTIONS.KICK);
    const tpPressed = inputManager.wasPressed(CONST.ACTIONS.TELEPORT);
    const elmPressed = inputManager.wasPressed(CONST.ACTIONS.ELEMENT);
    const clonePressed = inputManager.wasPressed(CONST.ACTIONS.CLONE);
    const cloneDouble = inputManager.wasDoubleTapped(CONST.ACTIONS.CLONE);
    const greatPressed = inputManager.wasPressed(CONST.ACTIONS.GREAT);

    // Dodge / Shadow Step shortcut
    if (inputManager.wasPressed(CONST.ACTIONS.MOVE_DOWN) && Math.abs(mv.x) > 0.5 && this.attackLock <= 0) {
      // quick back-dodge handled via velocity impulse
      this.iFrames = Math.max(this.iFrames, 0.22);
    }

    // High-level action dispatch events (handled by moves/specialMoves/stats modules)
    if (punchPressed && this.attackLock <= 0) {
      this.comboStep = this.comboStep >= 4 ? 1 : this.comboStep + 1;
      this.comboWindow = 0.65;
      this.attackLock = 0.16;
      const dirY = mv.y < -0.5 ? 'down' : mv.y > 0.5 ? 'up' : 'neutral';
      if (dirY === 'up') this.anim.play('uppercut', { force: true, lock: true });
      else if (dirY === 'down') this.anim.play('sweep', { force: true, lock: true });
      else this.anim.play(`punch${Math.min(3, this.comboStep)}`, { force: true, lock: true });
      bus.emit('player:melee_input', {
        type: 'punch',
        step: this.comboStep,
        dirY,
        inAir: !this.grounded,
        position: this.position.clone(),
        facing: this.facing,
        target: this.target
      });
    }

    if (kickPressed && this.attackLock <= 0) {
      this.attackLock = 0.22;
      const dirY = mv.y < -0.5 ? 'down' : 'neutral';
      if (!this.grounded) this.anim.play('air_kick', { force: true, lock: true });
      else if (dirY === 'down') this.anim.play('sweep', { force: true, lock: true });
      else this.anim.play('kick', { force: true, lock: true });
      bus.emit('player:melee_input', {
        type: dirY === 'down' ? 'sweep' : (!this.grounded ? 'air_kick' : 'kick'),
        inAir: !this.grounded,
        position: this.position.clone(),
        facing: this.facing,
        target: this.target
      });
    }

    // Block / Parry (hold KICK while not attacking)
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

    // Teleport / Kunai Flash request
    if (tpPressed) {
      this.anim.play('teleport', { force: true });
      bus.emit('player:teleport_request', {
        position: this.position.clone(),
        facing: this.facing,
        target: this.target
      });
    }

    // Element cycle request
    if (elmPressed) {
      bus.emit('player:element_cycle_request');
    }

    // Clone / Kawarimi request
    if (cloneDouble) {
      bus.emit('player:kawarimi_request', { position: this.position.clone(), facing: this.facing });
    } else if (clonePressed) {
      bus.emit('player:clone_request', { position: this.position.clone(), facing: this.facing, target: this.target });
    }

    // GREAT combo request
    if (greatPressed) {
      bus.emit('player:great_request', {
        position: this.position.clone(),
        facing: this.facing,
        target: this.target
      });
    }

    // ---------- Movement & Physics ----------
    const speedBase = CONST.PHYSICS.MOVE_SPEED;
    const speedMul = this.blocking ? 0.35 : (this.crouching ? 0.45 : 1.0);
    const targetVx = mv.x * speedBase * speedMul;

    if (this.attackLock <= 0) {
      this.velocity.x += (targetVx - this.velocity.x) * Math.min(1, dt * CONST.PHYSICS.GROUND_FRICTION);
      // slight depth lane movement from joystick Y only when grounded & not jumping/crouching
      const targetZ = THREE.MathUtils.clamp((this.position.z || 0) + mv.y * 1.6 * dt, -CONST.ARENA.BOUNDARY_Z + 0.8, CONST.ARENA.BOUNDARY_Z - 0.8);
      this.position.z += (targetZ - this.position.z) * Math.min(1, dt * 8);
    } else {
      this.velocity.x *= Math.pow(0.02, dt);
    }

    // Jump
    if (inputManager.wasPressed(CONST.ACTIONS.MOVE_UP) && this.attackLock <= 0) {
      if (this.grounded) {
        this.velocity.y = CONST.PHYSICS.JUMP_SPEED;
        this.grounded = false;
        this.anim.play('jump', { force: true });
      } else if (this.airJumpsLeft > 0) {
        this.airJumpsLeft--;
        this.velocity.y = CONST.PHYSICS.JUMP_SPEED * 0.85;
        this.iFrames = Math.max(this.iFrames, 0.12);
        this.anim.play('jump', { force: true });
      }
    }

    // Crouch
    this.crouching = this.grounded && mv.y < -0.55 && this.attackLock <= 0 && !this.blocking;

    // Gravity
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

    // Clamp Arena Bounds
    this.position.x = THREE.MathUtils.clamp(
      this.position.x,
      -CONST.ARENA.BOUNDARY_X,
      CONST.ARENA.BOUNDARY_X
    );
    this.position.z = THREE.MathUtils.clamp(
      this.position.z || 0,
      -CONST.ARENA.BOUNDARY_Z,
      CONST.ARENA.BOUNDARY_Z
    );

    // Base State Animation (if not locked in attack/teleport)
    if (!this.anim.locked && this.attackLock <= 0) {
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
        if (this.anim.current !== 'idle' && !this.anim.locked) this.anim.play('idle', { force: true });
      }
    }

    this.anim.update(dt);
    this.rig.updateVisuals(dt, this._time, Math.min(1, Math.abs(this.velocity.x) / 7));
  }

  setForm(formId, elementHex = null) {
    this.rig.setFormVisual(formId, elementHex);
  }

  setElement(hex) {
    this.rig.setElementColor(hex);
  }

  playKO() {
    this.anim.play('ko', { force: true, lock: true });
    this.velocity.set(0, 0, 0);
  }

  dispose() {
    this.scene.remove(this.root);
    this.rig.dispose();
  }
}