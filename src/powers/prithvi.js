// KAGE FLASH — PRITHVI (Earth Element)
// Signature: Gorilla Stone Hands — 2 giant rock fists rise & clap around enemy (3.2m box)
// Stone Shield: While player blocks, damage reduced + glowing earth aura
// Infusion: Heavy knockback + micro-stagger on normal hits

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';

const CLAP_RANGE = 3.4;

export default {
  id: 'prithvi',
  kind: 'powers',
  order: 4,
  name: 'Prithvi',
  title: 'Earth',
  color: 0xc28e5c,
  color2: 0xe9c28f,
  energyCost: 25,
  cooldown: 5.0,

  _cd: 0,
  _scene: null,
  _handGeo: null,
  _handMat: null,
  _activeHands: [],

  init(ctx) {
    this._scene = ctx?.scene || null;
    this._cd = 0;
    this._activeHands = [];

    if (this._scene) {
      this._handGeo = new THREE.DodecahedronGeometry(0.75, 0);
      this._handMat = new THREE.MeshStandardMaterial({
        color: 0x6b5a48,
        emissive: 0xc28e5c,
        emissiveIntensity: 0.55,
        roughness: 0.85,
        flatShading: true
      });
    }

    bus.on('enemy:damage', (d) => {
      if (d?.element === 'prithvi' && d.enemy) {
        d.enemy.hitStun = Math.max(d.enemy.hitStun || 0, 0.35);
      }
    });
    bus.on('player:block_state', ({ blocking }) => {
      bus.emit('form:shield_active', { active: !!blocking, element: blocking ? 'prithvi' : null });
    });
    bus.on(CONST.EVENTS.ROUND_START, () => {
      this._cd = 0;
      this._clearHands();
    });
  },

  cast(ctx) {
    if (!ctx?.player || this._cd > 0 || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    const target = ctx.target || ctx.getTarget?.();
    const player = ctx.player;
    const facing = player.facing || 1;

    const basePos = target?.position
      ? new THREE.Vector3(target.position.x, 0.1, target.position.z || 0)
      : new THREE.Vector3(player.position.x + facing * 2.6, 0.1, 0);

    this._cd = this.cooldown;

    // Spawn 2 rock hands left/right that slam inward
    if (this._scene && this._handGeo) {
      for (const side of [-1, 1]) {
        const mat = this._handMat.clone();
        const hand = new THREE.Mesh(this._handGeo, mat);
        hand.position.set(basePos.x + side * 2.4, 0.2, basePos.z);
        hand.scale.setScalar(0.6);
        this._scene.add(hand);
        this._activeHands.push({
          mesh: hand,
          mat,
          startX: basePos.x + side * 2.4,
          targetX: basePos.x + side * 0.55,
          pos: basePos.clone(),
          age: 0,
          life: 0.75,
          side
        });
      }
    }

    // Hit enemies in clap box after 0.15s delay (handled via small timeout)
    setTimeout(() => {
      const enemies = ctx.enemies || [];
      for (const e of enemies) {
        if (!e || e.alive === false) continue;
        const dx = Math.abs(e.position.x - basePos.x);
        const dz = Math.abs((e.position.z || 0) - basePos.z);
        if (dx <= CLAP_RANGE && dz <= 2.4) {
          const dmg = 115 * (ctx.getFormStats?.()?.damageMul || 1);
          bus.emit('enemy:damage', {
            enemy: e,
            amount: dmg,
            heavy: true,
            element: 'prithvi',
            knockback: { x: facing * 3.5, z: 0 }
          });
          e.hitStun = Math.max(e.hitStun || 0, 0.7);
        }
      }
      bus.emit('great:step', { pos: basePos.clone(), elementColor: 0xc28e5c });
      bus.emit('camera:shake_request', { amount: 0.55 });
      bus.emit('hitstop:request', { duration: 0.18, scale: 0.1 });
      bus.emit('sfx:play', { id: 'prithvi_clap' });
    }, 160);

    bus.emit('silhouette:pulse', { seconds: 3.0 });
    bus.emit('banner:show', { title: 'PRITHVI — STONE HANDS', sub: 'GORILLA CLAP', ms: 1300 });
  },

  _clearHands() {
    for (const h of this._activeHands) {
      if (this._scene) this._scene.remove(h.mesh);
      h.mat.dispose();
    }
    this._activeHands.length = 0;
  },

  update(dt) {
    if (this._cd > 0) this._cd = Math.max(0, this._cd - dt);
    this.cooldownRemaining = this._cd;

    for (let i = this._activeHands.length - 1; i >= 0; i--) {
      const h = this._activeHands[i];
      h.age += dt;
      const k = Math.min(1, h.age / 0.35);
      const easeOut = 1 - Math.pow(1 - k, 3);
      h.mesh.position.x = THREE.MathUtils.lerp(h.startX, h.targetX, easeOut);
      h.mesh.position.y = 0.2 + Math.sin(k * Math.PI) * 0.6;
      const s = 0.6 + k * 0.75;
      h.mesh.scale.setScalar(s);
      h.mesh.rotation.y += dt * 4;
      if (h.age >= h.life) {
        if (this._scene) this._scene.remove(h.mesh);
        h.mat.dispose();
        this._activeHands.splice(i, 1);
      }
    }
  },

  dispose() {
    this._clearHands();
  }
};