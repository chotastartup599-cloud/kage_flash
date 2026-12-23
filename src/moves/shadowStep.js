// src/moves/shadowStep.js
// KAGE FLASH — Shadow Step & Air Dash (Locked 0.25s sprint_dash + Strict 2.5D Z=0)

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';

export default {
  id: 'shadow_step',
  kind: 'moves',
  name: 'Shadow Step & Air Dash',
  order: 18,

  _scene: null,
  _smokeGeo: null,
  _smokes: [],
  _dashCd: 0,
  _airDashAvailable: true,

  init(ctx) {
    this._scene = ctx?.scene || null;
    if (this._scene) {
      this._smokeGeo = new THREE.SphereGeometry(0.55, 8, 8);
    }

    bus.on('player:shadow_step_request', (d) => this.performStep(ctx, d));
    bus.on('player:air_dash_request', (d) => this.performAirDash(ctx, d));
    bus.on(CONST.EVENTS.ROUND_START, () => {
      this._dashCd = 0;
      this._airDashAvailable = true;
      this._clearSmokes();
    });
  },

  performStep(ctx, d) {
    if (!ctx?.player || this._dashCd > 0 || !stateMachine.is(STATES.PLAYING, STATES.DOJO)) return;
    const player = ctx.player;
    if (player.knockedDown || player.state === 'ko') return;
    if (player.grounded === false) return this.performAirDash(ctx, d);

    const facing = d?.facing || player.facing || 1;
    const target = d?.target || player.target;

    let dirX = facing;
    if (target && target.position) {
      dirX = target.position.x >= player.position.x ? 1 : -1;
    }

    const distance = 5.2;
    const fromPos = player.position.clone();
    player.rig?.dashGhost?.(0x00e5ff);
    player.position.x = THREE.MathUtils.clamp(
      player.position.x + dirX * distance,
      -CONST.ARENA.BOUNDARY_X + 0.8,
      CONST.ARENA.BOUNDARY_X - 0.8
    );
    player.position.z = 0;
    player.iFrames = Math.max(player.iFrames || 0, COMBAT_BALANCE.COMBO_TIMING.I_FRAME_DEFAULT);
    player.anim?.play?.('sprint_dash', { force: true, lock: true, duration: 0.25 });
    this._dashCd = 0.85;

    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      const sx = THREE.MathUtils.lerp(fromPos.x, player.position.x, t);
      this._spawnSmoke(sx, 0.6 + (i % 2) * 0.35, 0, 0x0b0d12);
    }

    bus.emit('sfx:play', { id: 'shadow_step' });
    bus.emit('camera:shake_request', { amount: 0.14, dirX });
    bus.emit('shadow:step_done', { from: fromPos.clone(), to: player.position.clone(), dirX });
  },

  performAirDash(ctx, d) {
    if (!ctx?.player) return;
    const formStats = ctx.getFormStats?.() || {};
    if (!formStats.airDashUnlocked || !this._airDashAvailable) return;

    const player = ctx.player;
    if (player.knockedDown || player.state === 'ko') return;
    const facing = d?.facing || player.facing || 1;
    this._airDashAvailable = false;

    player.rig?.dashGhost?.(0x9b5de5);
    player.position.x = THREE.MathUtils.clamp(
      player.position.x + facing * 3.6,
      -CONST.ARENA.BOUNDARY_X + 0.8,
      CONST.ARENA.BOUNDARY_X - 0.8
    );
    player.position.z = 0;
    player.velocity.y = Math.max(player.velocity.y, 2.2);
    player.iFrames = Math.max(player.iFrames || 0, 0.22);
    player.anim?.play?.('sprint_dash', { force: true, lock: true, duration: 0.25 });

    this._spawnSmoke(player.position.x, 1.1, 0, 0x1a1424);
    bus.emit('sfx:play', { id: 'air_dash' });
    bus.emit('shadow:air_dash_done', { pos: player.position.clone() });
  },

  _spawnSmoke(x, y, z, colorHex = 0x10141a) {
    if (!this._scene || !this._smokeGeo) return;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.75,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(this._smokeGeo, mat);
    mesh.position.set(x, y, z);
    this._scene.add(mesh);
    this._smokes.push({ mesh, mat, age: 0, life: 0.42 });
  },

  _clearSmokes() {
    for (const s of this._smokes) {
      if (this._scene) this._scene.remove(s.mesh);
      s.mat.dispose();
    }
    this._smokes.length = 0;
  },

  update(dt, ctx) {
    if (this._dashCd > 0) this._dashCd = Math.max(0, this._dashCd - dt);
    if (ctx?.player?.grounded) this._airDashAvailable = true;

    for (let i = this._smokes.length - 1; i >= 0; i--) {
      const s = this._smokes[i];
      s.age += dt;
      const k = s.age / s.life;
      if (k >= 1) {
        if (this._scene) this._scene.remove(s.mesh);
        s.mat.dispose();
        this._smokes.splice(i, 1);
        continue;
      }
      s.mesh.scale.setScalar(1 + k * 1.3);
      s.mat.opacity = 0.75 * (1 - k);
    }
  },

  dispose() {
    this._clearSmokes();
  }
};