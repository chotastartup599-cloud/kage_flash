// KAGE FLASH — Hiraishin Kunai + 0.22s @ 0.32x Slow-Mo Yellow-Flash Teleport (Player & AI)
// Pulses greatRasgan.gameClock smoothly to 0.32x for 0.22s, spawns golden lightning bolts,
// origin dashGhost(), 0.16s whip-pan camera (camera:teleport_flash), exact behind-target facing,
// and properly disposes cloned mark materials.

import * as THREE from 'three';
import { gsap } from 'gsap';
import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { getEquippedWeapon } from '../characters/fighterRig.js';
import greatRasgan from '../specialMoves/greatRasgan.js';

const MAX_MARKS = 4;
const KUNAI_SPEED = 28;
const KUNAI_RANGE = 12;

let ctxRef = null;
export function setKunaiCtx(c) { ctxRef = c; }

export default {
  id: 'kunai_teleport',
  kind: 'moves',
  name: 'Hiraishin Kunai & Yellow Flash',
  order: 15,

  _marks: [],
  _inFlight: [],
  _scene: null,
  _ctx: null,
  _kunaiMat: null,
  _markGeo: null,
  _markMat: null,
  _slowMoTl: null,

  init(ctx) {
    ctxRef = ctx || ctxRef;
    this._ctx = ctx || ctxRef;
    this._scene = ctx?.scene || null;
    if (this._scene) {
      this._kunaiMat = new THREE.MeshStandardMaterial({
        color: 0xd8dee9,
        emissive: 0xffd166,
        emissiveIntensity: 1.2,
        metalness: 0.8,
        roughness: 0.22
      });
      this._markGeo = new THREE.RingGeometry(0.36, 0.56, 24);
      this._markGeo.rotateX(-Math.PI / 2);
      this._markMat = new THREE.MeshBasicMaterial({
        color: CONST.COLORS.RUNE_GOLD,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });
    }

    bus.on('player:teleport_request', (d) => this.onTeleportRequest(ctx, d));
    bus.on('kunai:force_teleport', (d) => this.forceTeleport(ctx, d));
    bus.on('teleport:flash_request', (d) => this.teleportBehindTarget(d?.attacker, d?.target, d));
    bus.on(CONST.EVENTS.ROUND_START, () => this.clearAll());
  },

  _pulseSlowMo() {
    // Only pulse gameClock if a full 4-beat Rasgan isn't currently controlling it
    if (greatRasgan.isActive?.()) return;
    this._slowMoTl?.kill();
    const tl = gsap.timeline();
    this._slowMoTl = tl;
    tl.to(greatRasgan.gameClock, { value: 0.32, duration: 0.04, ease: 'power2.out' });
    tl.to(greatRasgan.gameClock, { value: 0.32, duration: 0.14 });
    tl.to(greatRasgan.gameClock, { value: 1.0, duration: 0.04, ease: 'power2.in' });
  },

  _createKunaiMesh() {
    const g = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.42, 4), this._kunaiMat);
    blade.rotation.x = Math.PI / 2;
    blade.position.z = 0.14;
    g.add(blade);

    for (const s of [-1, 1]) {
      const prong = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.22, 4), this._kunaiMat);
      prong.rotation.x = Math.PI / 2;
      prong.rotation.z = -s * 0.38;
      prong.position.set(s * 0.08, 0, 0.05);
      g.add(prong);
    }
    return g;
  },

  _disposeMark(mark) {
    if (!mark?.mesh) return;
    this._scene?.remove(mark.mesh);
    mark.mesh.material?.dispose?.();
    mark.mesh = null;
  },

  _spawnGoldenLightningBolts(fromPos, toPos, colorHex = 0xffd166) {
    if (!this._scene) return;
    for (let b = 0; b < 2; b++) {
      const pts = [];
      const segs = 8;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const p = new THREE.Vector3().lerpVectors(fromPos, toPos, t).setY(1.2);
        if (i > 0 && i < segs) {
          p.y += (Math.random() - 0.5) * (0.55 + b * 0.25);
          p.z += (Math.random() - 0.5) * 0.4;
        }
        pts.push(p);
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.95
      });
      const line = new THREE.Line(geo, mat);
      this._scene.add(line);
      setTimeout(() => {
        this._scene?.remove(line);
        geo.dispose();
        mat.dispose();
      }, 220);
    }
  },

  // Unified behind-target Yellow/Crimson Flash Teleport for both Player and AI
  teleportBehindTarget(attacker, target, opts = {}) {
    if (!attacker) return false;
    const maxBound = CONST.ARENA.BOUNDARY_X - 0.8;
    const fromPos = attacker.position.clone();
    const color = opts.color ?? (attacker.isEnemy ? 0xff3b5c : 0xffd166);

    attacker.rig?.dashGhost?.(color);
    bus.emit('particle:burst', { position: fromPos.clone().setY(1.2), color, count: 16, speed: 5.2 });

    let dest = fromPos.clone();
    if (target?.position) {
      const approachDir = target.position.x >= fromPos.x ? 1 : -1;
      let behindX = target.position.x + approachDir * 1.4;
      if (behindX > maxBound || behindX < -maxBound) {
        target.position.x = THREE.MathUtils.clamp(target.position.x - approachDir * 1.0, -maxBound + 1.25, maxBound - 1.25);
        behindX = target.position.x + approachDir * 1.4;
      }
      dest.set(behindX, 0, (target.position.z || 0) + 0.12);
    }

    dest.x = THREE.MathUtils.clamp(dest.x, -maxBound, maxBound);
    dest.z = THREE.MathUtils.clamp(dest.z || 0, -CONST.ARENA.BOUNDARY_Z + 0.8, CONST.ARENA.BOUNDARY_Z - 0.8);

    attacker.position.copy(dest);
    attacker.iFrames = Math.max(attacker.iFrames || 0, 0.35);

    if (target?.position) {
      attacker.facing = target.position.x >= attacker.position.x ? 1 : -1;
    }

    this._spawnGoldenLightningBolts(fromPos, dest, color);
    this._pulseSlowMo();

    bus.emit(CONST.EVENTS.TELEPORT_FLASH, { from: fromPos, to: dest.clone() });
    bus.emit('camera:teleport_flash', { duration: 0.16, from: fromPos, to: dest.clone() });
    bus.emit('banner:show', {
      title: 'YELLOW FLASH!',
      sub: attacker.isEnemy ? 'ENEMY TELEPORT' : 'HIRAISHIN TELEPORT',
      ms: 750
    });
    bus.emit(CONST.EVENTS.SFX, { id: 'yellow_flash' });
    bus.emit('camera:shake_request', { amount: 0.28 });
    bus.emit('particle:burst', { position: dest.clone().setY(1.2), color, count: 18, speed: 5.5 });
    bus.emit('slash:spawn', {
      position: dest.clone().setY(1.25),
      facing: attacker.facing || 1,
      color,
      scale: 1.35,
      life: 0.25,
      spin: 4.5
    });
    return true;
  },

  onTeleportRequest(ctx, d) {
    if (!ctx?.player || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;

    const mark = this._nearestMark(ctx.player.position);
    if (mark) {
      const baseCost = ctx.getTeleportCost?.() || COMBAT_BALANCE.ENERGY.COSTS.TELEPORT;
      const weapon = getEquippedWeapon();
      const finalCost = Math.max(1, baseCost - (weapon.tpCostReduction || 0));

      bus.emit('energy:spend_request', {
        amount: finalCost,
        reason: 'teleport_flash',
        onResult: (ok) => {
          if (!ok) {
            bus.emit('ui:toast', { text: `Need ${finalCost} Energy to Flash!` });
            return;
          }
          this._doFlashTeleport(ctx, mark);
        }
      });
      return;
    }

    this._throwKunai(ctx, d);
  },

  _throwKunai(ctx, d) {
    const player = ctx.player;
    const facing = d?.facing || player.facing || 1;
    const target = d?.target || player.target;

    const startPos = player.position.clone();
    startPos.y = 1.28;

    let dir = new THREE.Vector3(facing, 0, 0);
    if (target && target.position) {
      const tPos = target.position.clone();
      tPos.y = 1.28;
      dir = tPos.sub(startPos).normalize();
    }

    player.rig?.playFBXClip?.('punch', { timeScale: 1.75, fade: 0.06, lock: false });

    let mesh = null;
    if (this._scene) {
      mesh = this._createKunaiMesh();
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
      mesh.scale.setScalar(1.2);
      this._scene.add(mesh);
    }

    const duration = this._getMarkDuration(this._ctx || ctxRef);
    this._marks.push({
      mesh,
      pos: clamped,
      attachedEnemy,
      life: duration,
      maxLife: duration
    });
    if (this._marks.length > MAX_MARKS) {
      const old = this._marks.shift();
      this._disposeMark(old);
    }

    bus.emit(CONST.EVENTS.KUNAI_MARK, { pos: clamped.clone(), duration });
    bus.emit('camera:shake_request', { amount: 0.08 });
  },

  _nearestMark(playerPos) {
    if (!this._marks.length) return null;
    let best = null;
    let bestD = 28;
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
    const attachedEnemy = (mark.attachedEnemy && mark.attachedEnemy.alive !== false) ? mark.attachedEnemy : null;

    if (attachedEnemy) {
      this.teleportBehindTarget(player, attachedEnemy, { color: 0xffd166 });
    } else {
      const fromPos = player.position.clone();
      const dest = mark.pos.clone().setY(0);
      dest.x = THREE.MathUtils.clamp(dest.x, -CONST.ARENA.BOUNDARY_X + 0.8, CONST.ARENA.BOUNDARY_X - 0.8);
      dest.z = THREE.MathUtils.clamp(dest.z || 0, -CONST.ARENA.BOUNDARY_Z + 0.8, CONST.ARENA.BOUNDARY_Z - 0.8);
      player.rig?.dashGhost?.(0xffd166);
      player.position.copy(dest);
      if (player.target?.position) {
        player.facing = player.target.position.x >= player.position.x ? 1 : -1;
      }
      this._spawnGoldenLightningBolts(fromPos, dest, 0xffd166);
      this._pulseSlowMo();
      bus.emit(CONST.EVENTS.TELEPORT_FLASH, { from: fromPos, to: dest.clone() });
      bus.emit('camera:teleport_flash', { duration: 0.16, from: fromPos, to: dest.clone() });
      bus.emit('banner:show', { title: 'YELLOW FLASH!', sub: 'HIRAISHIN TELEPORT', ms: 750 });
      bus.emit(CONST.EVENTS.SFX, { id: 'yellow_flash' });
    }

    player.rig?.playFBXClip?.('sword_combo', { timeScale: 1.75, fade: 0.05, lock: true });

    const idx = this._marks.indexOf(mark);
    if (idx >= 0) this._marks.splice(idx, 1);
    this._disposeMark(mark);

    if (attachedEnemy && attachedEnemy.isEnemy !== player.isEnemy) {
      const elId = ctx.getActiveElement?.() || 'tejas';
      const dmg = 40 * (ctx.getFormStats?.()?.damageMul || 1);
      bus.emit('enemy:damage', {
        enemy: attachedEnemy,
        attacker: player,
        amount: dmg,
        heavy: true,
        knockback: { x: (player.facing || 1) * 1.6, z: 0 },
        element: elId
      });
      if (attachedEnemy.alive !== false && attachedEnemy.hp > 0) {
        attachedEnemy.rig?.playFBXClip?.('hit_heavy', { timeScale: 1.3, fade: 0.05, lock: true });
      }
      bus.emit('player:melee_hit', {
        target: attachedEnemy,
        damage: dmg,
        type: 'yellow_flash_slash',
        element: elId
      });
    }
  },

  forceTeleport(ctx, d) {
    if (!ctx?.player) return;
    const lookTarget = d?.target || ctx.player.target;
    if (lookTarget) {
      this.teleportBehindTarget(ctx.player, lookTarget, { color: 0xffd166 });
      return;
    }
    const dest = d?.position;
    if (!dest) return;
    const fromPos = ctx.player.position.clone();
    ctx.player.rig?.dashGhost?.(0xffd166);
    ctx.player.position.x = THREE.MathUtils.clamp(dest.x, -CONST.ARENA.BOUNDARY_X + 0.8, CONST.ARENA.BOUNDARY_X - 0.8);
    ctx.player.position.z = THREE.MathUtils.clamp(dest.z || 0, -CONST.ARENA.BOUNDARY_Z + 0.8, CONST.ARENA.BOUNDARY_Z - 0.8);
    this._spawnGoldenLightningBolts(fromPos, ctx.player.position, 0xffd166);
    this._pulseSlowMo();
    bus.emit(CONST.EVENTS.TELEPORT_FLASH, { from: fromPos, to: ctx.player.position.clone() });
    bus.emit('camera:teleport_flash', { duration: 0.16, from: fromPos, to: ctx.player.position.clone() });
    bus.emit('banner:show', { title: 'YELLOW FLASH!', sub: 'HIRAISHIN', ms: 700 });
    bus.emit(CONST.EVENTS.SFX, { id: 'yellow_flash' });
  },

  update(dt) {
    for (let i = this._inFlight.length - 1; i >= 0; i--) {
      const k = this._inFlight[i];
      const step = k.speed * dt;
      k.pos.addScaledVector(k.dir, step);
      k.traveled += step;
      if (k.mesh) k.mesh.position.copy(k.pos);

      let hitEnemy = null;
      if (k.target && k.target.alive !== false) {
        const d = k.pos.distanceTo(new THREE.Vector3(k.target.position.x, 1.2, k.target.position.z || 0));
        if (d < 1.15) hitEnemy = k.target;
      }

      if (hitEnemy || k.traveled >= k.maxRange || k.pos.y <= 0.1) {
        if (k.mesh && this._scene) this._scene.remove(k.mesh);
        const markPos = hitEnemy
          ? new THREE.Vector3(hitEnemy.position.x, 0.03, hitEnemy.position.z || 0)
          : new THREE.Vector3(k.pos.x, 0.03, k.pos.z);
        this._spawnMark(markPos, hitEnemy);
        this._inFlight.splice(i, 1);
      }
    }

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
        this._disposeMark(m);
        this._marks.splice(i, 1);
      }
    }
  },

  _getMarkDuration(ctx) {
    return ctx?.getKunaiMarkDuration?.() || 8.0;
  },

  clearAll() {
    this._slowMoTl?.kill();
    this._slowMoTl = null;
    for (const k of this._inFlight) {
      if (k.mesh && this._scene) this._scene.remove(k.mesh);
    }
    this._inFlight.length = 0;
    for (const m of this._marks) {
      this._disposeMark(m);
    }
    this._marks.length = 0;
  },

  dispose() {
    this.clearAll();
  }
};