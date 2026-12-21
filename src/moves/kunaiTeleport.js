// KAGE FLASH — Minato Style 3-Pronged Kunai Throw + 8s Golden Seal Mark + 0.05s Yellow Flash Teleport
// Manual Neutral: TELEPORT once = throw kunai; within mark = teleport to seal + free back-slash.
// GREAT Combo: auto-chain emits 'kunai:force_teleport'.

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';

const MAX_MARKS = 4;
const KUNAI_SPEED = 28;
const KUNAI_RANGE = 12;

export default {
  id: 'kunai_teleport',
  kind: 'moves',
  name: 'Hiraishin Kunai & Yellow Flash',
  order: 15,

  _marks: [],
  _inFlight: [],
  _scene: null,
  _kunaiGeo: null,
  _kunaiMat: null,
  _markGeo: null,
  _markMat: null,

  init(ctx) {
    this._scene = ctx?.scene || null;
    if (this._scene) {
      this._kunaiGeo = new THREE.ConeGeometry(0.07, 0.55, 4);
      this._kunaiGeo.rotateX(Math.PI / 2);
      this._kunaiMat = new THREE.MeshStandardMaterial({
        color: 0xd8dee9,
        emissive: 0xffd166,
        emissiveIntensity: 0.9,
        metalness: 0.8,
        roughness: 0.25
      });
      this._markGeo = new THREE.RingGeometry(0.32, 0.48, 20);
      this._markGeo.rotateX(-Math.PI / 2);
      this._markMat = new THREE.MeshBasicMaterial({
        color: CONST.COLORS.RUNE_GOLD,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });
    }

    bus.on('player:teleport_request', (d) => this.onTeleportRequest(ctx, d));
    bus.on('kunai:force_teleport', (d) => this.forceTeleport(ctx, d));
    bus.on(CONST.EVENTS.ROUND_START, () => this.clearAll());
  },

  onTeleportRequest(ctx, d) {
    if (!ctx?.player || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    // If any active mark exists & within range -> teleport behind/to mark
    const mark = this._nearestMark(ctx.player.position);
    if (mark) {
      const cost = ctx.getTeleportCost?.() || COMBAT_BALANCE.ENERGY.COSTS.TELEPORT;
      bus.emit('energy:spend_request', {
        amount: cost,
        reason: 'teleport_flash',
        onResult: (ok) => {
          if (!ok) return;
          this._doFlashTeleport(ctx, mark);
        }
      });
      return;
    }

    // Otherwise throw a fresh kunai
    this._throwKunai(ctx, d);
  },

  _throwKunai(ctx, d) {
    const player = ctx.player;
    const facing = d?.facing || player.facing || 1;
    const target = d?.target || player.target;

    const startPos = player.position.clone();
    startPos.y = 1.25;

    let dir = new THREE.Vector3(facing, 0, 0);
    if (target && target.position) {
      const tPos = target.position.clone();
      tPos.y = 1.25;
      dir = tPos.sub(startPos).normalize();
    }

    // Create visual kunai
    let mesh = null;
    if (this._scene && this._kunaiGeo) {
      mesh = new THREE.Mesh(this._kunaiGeo, this._kunaiMat);
      mesh.position.copy(startPos);
      mesh.lookAt(startPos.clone().add(dir));
      this._scene.add(mesh);
    }

    this._inFlight.push({
      mesh,
      pos: startPos,
      dir,
      startPos,
      traveled: 0,
      maxRange: KUNAI_RANGE,
      speed: KUNAI_SPEED,
      target
    });

    bus.emit(CONST.EVENTS.KUNAI_THROW, { position: startPos.clone(), dir });
    bus.emit(CONST.EVENTS.SFX, { id: 'kunai_throw' });
  },

  _spawnMark(pos, attachedEnemy = null) {
    const clamped = new THREE.Vector3(
      THREE.MathUtils.clamp(pos.x, -CONST.ARENA.BOUNDARY_X + 0.5, CONST.ARENA.BOUNDARY_X - 0.5),
      0.03,
      THREE.MathUtils.clamp(pos.z || 0, -CONST.ARENA.BOUNDARY_Z + 0.4, CONST.ARENA.BOUNDARY_Z - 0.4)
    );

    let mesh = null;
    if (this._scene && this._markGeo) {
      mesh = new THREE.Mesh(this._markGeo, this._markMat.clone());
      mesh.position.copy(clamped);
      mesh.scale.setScalar(1.15);
      this._scene.add(mesh);
    }

    const duration = this._getMarkDuration(ctxRef);
    this._marks.push({
      mesh,
      pos: clamped,
      attachedEnemy,
      life: duration,
      maxLife: duration
    });
    if (this._marks.length > MAX_MARKS) {
      const old = this._marks.shift();
      if (old.mesh && this._scene) this._scene.remove(old.mesh);
    }

    bus.emit(CONST.EVENTS.KUNAI_MARK, { pos: clamped.clone(), duration });
    bus.emit('camera:shake_request', { amount: 0.08 });
  },

  _nearestMark(playerPos) {
    if (!this._marks.length) return null;
    let best = null;
    let bestD = 28; // reasonable teleport reach across arena
    for (const m of this._marks) {
      let mp = m.pos;
      if (m.attachedEnemy && m.attachedEnemy.alive !== false && m.attachedEnemy.position) {
        mp = m.attachedEnemy.position;
      }
      const d = Math.hypot(mp.x - playerPos.x, (mp.z || 0) - (playerPos.z || 0));
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
    return best;
  },

  _doFlashTeleport(ctx, mark) {
    const player = ctx.player;
    let dest = mark.pos.clone();
    let freeSlash = false;

    if (mark.attachedEnemy && mark.attachedEnemy.alive !== false) {
      const e = mark.attachedEnemy;
      const facing = player.facing || 1;
      // Land behind enemy
      dest.set(
        e.position.x - facing * 1.4,
        0,
        (e.position.z || 0) + 0.25
      );
      freeSlash = true;
    }

    dest.x = THREE.MathUtils.clamp(dest.x, -CONST.ARENA.BOUNDARY_X + 0.8, CONST.ARENA.BOUNDARY_X - 0.8);
    dest.z = THREE.MathUtils.clamp(dest.z || 0, -CONST.ARENA.BOUNDARY_Z + 0.8, CONST.ARENA.BOUNDARY_Z - 0.8);

    const fromPos = player.position.clone();
    player.position.copy(dest);
    player.iFrames = Math.max(player.iFrames || 0, COMBAT_BALANCE.COMBO_TIMING.I_FRAME_DEFAULT * 0.9);

    // Consume mark
    if (mark.mesh && this._scene) this._scene.remove(mark.mesh);
    const idx = this._marks.indexOf(mark);
    if (idx >= 0) this._marks.splice(idx, 1);

    bus.emit(CONST.EVENTS.TELEPORT_FLASH, { from: fromPos, to: dest.clone() });
    bus.emit(CONST.EVENTS.SFX, { id: 'yellow_flash' });
    bus.emit('camera:shake_request', { amount: 0.22 });
    bus.emit('slash:spawn', {
      position: dest.clone().setY(1.2),
      facing: player.facing || 1,
      color: 0xffd166,
      scale: 1.25,
      life: 0.25,
      spin: 3.5
    });

    if (freeSlash && mark.attachedEnemy) {
      const elId = ctx.getActiveElement?.() || 'tejas';
      const dmg = 38 * (ctx.getFormStats?.()?.damageMul || 1);
      bus.emit('enemy:damage', {
        enemy: mark.attachedEnemy,
        amount: dmg,
        heavy: true,
        element: elId
      });
      bus.emit('player:melee_hit', {
        target: mark.attachedEnemy,
        damage: dmg,
        type: 'yellow_flash_slash',
        element: elId
      });
    }
  },

  forceTeleport(ctx, d) {
    if (!ctx?.player) return;
    const dest = d?.position || (d?.target?.position ? new THREE.Vector3(d.target.position.x - 1.6, 0, 0.2) : null);
    if (!dest) return;
    const fromPos = ctx.player.position.clone();
    ctx.player.position.x = THREE.MathUtils.clamp(dest.x, -CONST.ARENA.BOUNDARY_X + 0.8, CONST.ARENA.BOUNDARY_X - 0.8);
    ctx.player.position.z = THREE.MathUtils.clamp(dest.z || 0, -CONST.ARENA.BOUNDARY_Z + 0.8, CONST.ARENA.BOUNDARY_Z - 0.8);
    ctx.player.iFrames = Math.max(ctx.player.iFrames || 0, 0.32);

    bus.emit(CONST.EVENTS.TELEPORT_FLASH, { from: fromPos, to: ctx.player.position.clone() });
    bus.emit(CONST.EVENTS.SFX, { id: 'yellow_flash' });
    bus.emit('slash:spawn', {
      position: ctx.player.position.clone().setY(1.2),
      facing: ctx.player.facing || 1,
      color: 0xffd166,
      scale: 1.3,
      life: 0.25
    });
  },

  update(dt) {
    // Update flying kunai
    for (let i = this._inFlight.length - 1; i >= 0; i--) {
      const k = this._inFlight[i];
      const step = k.speed * dt;
      k.pos.addScaledVector(k.dir, step);
      k.traveled += step;
      if (k.mesh) k.mesh.position.copy(k.pos);

      // Hit enemy check
      let hitEnemy = null;
      if (k.target && k.target.alive !== false) {
        const d = k.pos.distanceTo(new THREE.Vector3(k.target.position.x, 1.2, k.target.position.z || 0));
        if (d < 1.15) hitEnemy = k.target;
      }

      // Hit ground or max range
      if (hitEnemy || k.traveled >= k.maxRange || k.pos.y <= 0.1) {
        if (k.mesh && this._scene) this._scene.remove(k.mesh);
        const markPos = hitEnemy
          ? new THREE.Vector3(hitEnemy.position.x, 0.03, hitEnemy.position.z || 0)
          : new THREE.Vector3(k.pos.x, 0.03, k.pos.z);
        this._spawnMark(markPos, hitEnemy);
        this._inFlight.splice(i, 1);
      }
    }

    // Update marks lifecycle
    for (let i = this._marks.length - 1; i >= 0; i--) {
      const m = this._marks[i];
      m.life -= dt;
      if (m.attachedEnemy && m.attachedEnemy.alive !== false && m.attachedEnemy.position && m.mesh) {
        m.mesh.position.set(m.attachedEnemy.position.x, 0.03, m.attachedEnemy.position.z || 0);
      }
      if (m.mesh) {
        m.mesh.rotation.z += dt * 2.2;
        m.mesh.material.opacity = 0.65 + Math.sin(m.life * 8) * 0.25;
      }
      if (m.life <= 0) {
        if (m.mesh && this._scene) this._scene.remove(m.mesh);
        this._marks.splice(i, 1);
      }
    }
  },

  _getMarkDuration(ctx) {
    return ctx?.getKunaiMarkDuration?.() || 8.0;
  },

  clearAll() {
    for (const k of this._inFlight) {
      if (k.mesh && this._scene) this._scene.remove(k.mesh);
    }
    this._inFlight.length = 0;
    for (const m of this._marks) {
      if (m.mesh && this._scene) this._scene.remove(m.mesh);
    }
    this._marks.length = 0;
  },

  dispose() {
    this.clearAll();
  }
};

// Store ctx ref for helper methods called without ctx
let ctxRef = null;
export function setKunaiCtx(c) { ctxRef = c; }