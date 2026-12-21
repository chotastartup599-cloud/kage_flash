// KAGE FLASH — JAL (Water Element)
// Signature: Piercing Water Beam — 10m high-pressure laser (hits all in line, 1v2 pierce)
// Infusion: Slow/steam status on enemies (35% slow for 2.5s)

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';

const BEAM_RANGE = 10.0;
const BEAM_HALF_WIDTH = 1.35;

export default {
  id: 'jal',
  kind: 'powers',
  order: 3,
  name: 'Jal',
  title: 'Water',
  color: 0x00b4d8,
  color2: 0x90e0ef,
  energyCost: 20,
  cooldown: 4.5,

  _cd: 0,
  _scene: null,
  _beamActive: [],
  _slowList: [],

  init(ctx) {
    this._scene = ctx?.scene || null;
    this._cd = 0;
    this._beamActive = [];
    this._slowList = [];

    bus.on('enemy:damage', (d) => {
      if (d?.element === 'jal' && d.enemy) {
        this._applySlow(d.enemy, 2.5, 0.6);
      }
    });
    bus.on(CONST.EVENTS.ROUND_START, () => {
      this._cd = 0;
      this._clearBeams();
      this._slowList.length = 0;
    });
  },

  cast(ctx) {
    if (!ctx?.player || this._cd > 0 || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    const player = ctx.player;
    const facing = player.facing || 1;
    const origin = player.position.clone();
    origin.y = 1.35;

    const dir = new THREE.Vector3(facing, 0, 0).normalize();
    const end = origin.clone().addScaledVector(dir, BEAM_RANGE);

    this._cd = this.cooldown;

    // Visual beam (cylinder along path)
    if (this._scene) {
      const len = BEAM_RANGE;
      const geo = new THREE.CylinderGeometry(0.22, 0.35, len, 10, 1, true);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x00b4d8,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const beam = new THREE.Mesh(geo, mat);
      beam.position.copy(origin).addScaledVector(dir, len * 0.5);
      beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      this._scene.add(beam);
      this._beamActive.push({ mesh: beam, mat, age: 0, life: 0.6 });
    }

    // Hit enemies along the beam line
    const enemies = ctx.enemies || [];
    for (const e of enemies) {
      if (!e || e.alive === false) continue;
      const toE = new THREE.Vector3(e.position.x - origin.x, 0, (e.position.z || 0) - origin.z);
      const t = toE.dot(dir);
      if (t < 0 || t > BEAM_RANGE) continue;
      const perp = toE.addScaledVector(dir, -t).length();
      if (perp > BEAM_HALF_WIDTH) continue;

      const dmg = 100 * (ctx.getFormStats?.()?.damageMul || 1);
      bus.emit('enemy:damage', {
        enemy: e,
        amount: dmg,
        heavy: true,
        element: 'jal',
        knockback: { x: facing * 3.0, z: 0 }
      });
      this._applySlow(e, 3.0, 0.55);
    }

    bus.emit('camera:shake_request', { amount: 0.36 });
    bus.emit('hitstop:request', { duration: 0.14, scale: 0.12 });
    bus.emit('silhouette:pulse', { seconds: 2.8 });
    bus.emit('sfx:play', { id: 'jal_beam' });
    bus.emit('banner:show', { title: 'JAL — WATER BEAM', sub: 'PIERCING LASER', ms: 1200 });
  },

  _applySlow(enemy, duration, mul) {
    enemy._slowTimer = Math.max(enemy._slowTimer || 0, duration);
    enemy._slowMul = Math.min(enemy._slowMul ?? 1, mul);
    let entry = this._slowList.find((s) => s.enemy === enemy);
    if (!entry) {
      this._slowList.push({ enemy, timeLeft: duration });
    } else {
      entry.timeLeft = Math.max(entry.timeLeft, duration);
    }
  },

  _clearBeams() {
    for (const b of this._beamActive) {
      if (this._scene) this._scene.remove(b.mesh);
      b.mat.dispose();
    }
    this._beamActive.length = 0;
  },

  update(dt) {
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);
    this.cooldownRemaining = this._cd;

    for (let i = this._beamActive.length - 1; i >= 0; i--) {
      const b = this._beamActive[i];
      b.age += dt;
      const k = b.age / b.life;
      b.mat.opacity = 0.85 * (1 - k);
      if (k >= 1) {
        if (this._scene) this._scene.remove(b.mesh);
        b.mat.dispose();
        this._beamActive.splice(i, 1);
      }
    }

    for (let i = this._slowList.length - 1; i >= 0; i--) {
      const s = this._slowList[i];
      if (!s.enemy || s.enemy.alive === false) {
        this._slowList.splice(i, 1);
        continue;
      }
      s.timeLeft -= dt;
      if (s.timeLeft <= 0) {
        s.enemy._slowTimer = 0;
        s.enemy._slowMul = 1;
        this._slowList.splice(i, 1);
      }
    }
  },

  dispose() {
    this._clearBeams();
  }
};