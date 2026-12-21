// KAGE FLASH — Clash / Beam Struggle (Anime Peak Moment)
// Triggered via 'clash:trigger' when both sides launch finishers.
// 1.5s Rapid Tap/Hold meter -> winner breaks through (1.5x) & gets +25% Awakening.

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { COMBAT_BALANCE } from '../config/combatBalance.js';
import { bus } from '../core/eventBus.js';
import { stateMachine, STATES } from '../core/stateMachine.js';
import { particleBursts } from '../fx/particleBursts.js';

export default {
  id: 'clash_struggle',
  kind: 'special',
  order: 30,

  _scene: null,
  _ctxRef: null,
  _bound: false,

  _active: false,
  _timeLeft: 0,
  _duration: 1.5,
  _taps: 0,
  _tapsNeeded: 14,
  _lastTapTime: 0,
  _center: new THREE.Vector3(),
  _enemy: null,
  _visuals: null,
  _wasPlaying: false,

  init(ctx) {
    this._ctxRef = ctx;
    this._scene = ctx?.scene || null;
    if (!this._bound) {
      this._bound = true;
      bus.on('loop:tick', ({ dt }) => this.update(dt));
      bus.on('clash:trigger', (d) => this.trigger(d));
      bus.on('clash:tap', () => this._onTap());
      bus.on('player:melee_input', () => { if (this._active) this._onTap(); });
      bus.on('player:great_request', () => { if (this._active) this._onTap(); });
    }
  },

  isActive() {
    return this._active;
  },

  trigger(d = {}) {
    if (this._active) return;
    if (!this._scene) this._scene = this._ctxRef?.scene || null;
    this._active = true;
    this._taps = 0;
    this._lastTapTime = 0;
    this._duration = d.duration ?? COMBAT_BALANCE.CLASH.METER_TIME;
    this._timeLeft = this._duration;
    this._tapsNeeded = COMBAT_BALANCE.CLASH.TAP_COUNT_NEEDED;
    this._enemy = d.enemy || this._ctxRef?.player?.target || null;

    const center = d.pos
      ? new THREE.Vector3(d.pos.x, d.pos.y ?? 1.4, d.pos.z ?? 0)
      : new THREE.Vector3(CONST.ARENA.CLASH_CENTER_X, 1.4, 0);
    this._center.copy(center);

    this._wasPlaying = stateMachine.is(STATES.PLAYING);
    if (this._wasPlaying) {
      stateMachine.set(STATES.CLASH, { clash: true }, true);
    }

    this._spawnVisuals(d.playerColor || 0x00e5ff, d.enemyColor || 0xff3b5c);

    bus.emit(CONST.EVENTS.CLASH_START, { pos: center.clone() });
    bus.emit('camera:finisher', { duration: this._duration, tiltDeg: 8, focusPos: center.clone() });
    bus.emit('banner:show', { title: 'CLASH!', sub: 'RAPID TAP TO WIN', ms: 1400 });
    bus.emit('sfx:play', { id: 'clash_start' });
  },

  _spawnVisuals(playerColor, enemyColor) {
    const group = new THREE.Group();
    group.position.copy(this._center);
    this._scene?.add(group);

    const sphereGeo = new THREE.SphereGeometry(0.45, 16, 12);
    const pMat = new THREE.MeshBasicMaterial({
      color: playerColor,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const eMat = new THREE.MeshBasicMaterial({
      color: enemyColor,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const playerOrb = new THREE.Mesh(sphereGeo, pMat);
    playerOrb.position.set(-0.5, 0, 0);
    const enemyOrb = new THREE.Mesh(sphereGeo, eMat);
    enemyOrb.position.set(0.5, 0, 0);
    group.add(playerOrb, enemyOrb);

    // Expanding rings
    const rings = [];
    for (let i = 0; i < 3; i++) {
      const rGeo = new THREE.TorusGeometry(0.8 + i * 0.35, 0.07, 6, 26);
      const rMat = new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const ring = new THREE.Mesh(rGeo, rMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.15 * i;
      group.add(ring);
      rings.push({ mesh: ring, mat: rMat, offset: i });
    }

    // Center beam column
    const beamGeo = new THREE.CylinderGeometry(0.12, 0.3, 6, 10, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = 2.8;
    group.add(beam);

    this._visuals = { group, playerOrb, enemyOrb, pMat, eMat, rings, beam, beamMat };
  },

  _onTap() {
    if (!this._active) return;
    const now = performance.now();
    if (now - this._lastTapTime < 35) return;
    this._lastTapTime = now;
    this._taps++;
    bus.emit('sfx:play', { id: 'clash_tap' });
    if (this._visuals) {
      this._visuals.playerOrb.position.x += 0.08;
      this._visuals.enemyOrb.position.x -= 0.08;
    }
  },

  update(dt) {
    if (!this._active) return;
    this._timeLeft -= dt;

    if (this._visuals) {
      const v = this._visuals;
      v.group.rotation.y += dt * 1.6;
      v.playerOrb.position.y = Math.sin(this._timeLeft * 14) * 0.12;
      v.enemyOrb.position.y = Math.cos(this._timeLeft * 14) * 0.12;
      v.pMat.opacity = 0.65 + Math.sin(this._timeLeft * 22) * 0.3;
      v.eMat.opacity = 0.65 + Math.cos(this._timeLeft * 22) * 0.3;
      v.beamMat.opacity = 0.55 + Math.sin(this._timeLeft * 30) * 0.25;
      for (const r of v.rings) {
        r.mesh.scale.setScalar(1 + Math.sin(this._timeLeft * 10 + r.offset) * 0.25);
      }
    }

    if (this._timeLeft <= 0) {
      this._resolve();
    }
  },

  _resolve() {
    const winner = this._taps >= this._tapsNeeded ? 'player' : 'enemy';
    this._active = false;

    const center = this._center.clone();
    this._destroyVisuals();

    bus.emit(CONST.EVENTS.CLASH_END, {
      winner,
      pos: center,
      taps: this._taps,
      needed: this._tapsNeeded
    });

    if (particleBursts.scene) {
      particleBursts.spawn({
        position: center.clone(),
        color: winner === 'player' ? 0x00e5ff : 0xff3b5c,
        color2: 0xffffff,
        count: 34,
        speed: 12,
        spread: 1.5,
        gravity: -5,
        life: 0.65
      });
    }

    bus.emit('camera:shake_request', { amount: 0.85 });
    bus.emit('hitstop:request', { duration: 0.22, scale: 0.1 });
    bus.emit('silhouette:pulse', { seconds: 3.0 });
    bus.emit('sfx:play', { id: winner === 'player' ? 'clash_win' : 'clash_lose' });

    if (winner === 'player') {
      bus.emit('banner:show', { title: 'CLASH WON!', sub: '+25% AWAKENING', ms: 1400 });
      bus.emit('awakening:gain', { amount: COMBAT_BALANCE.CLASH.WINNER_AWAKEN_BOOST, reason: 'clash_win' });
      bus.emit('energy:gain', { amount: 10, reason: 'clash_win' });
      if (this._enemy && this._enemy.alive !== false) {
        bus.emit('enemy:damage', {
          enemy: this._enemy,
          amount: 160 * (this._ctxRef?.getFormStats?.()?.damageMul || 1),
          heavy: true,
          crit: true,
          element: 'tejas',
          knockback: { x: 6.5, z: 0 }
        });
        this._enemy.hitStun = Math.max(this._enemy.hitStun || 0, 1.0);
      }
    } else {
      bus.emit('banner:show', { title: 'CLASH LOST', sub: 'ENEMY BREAKS THROUGH', ms: 1400 });
      bus.emit('player:damage', {
        amount: 140,
        heavy: true,
        isChip: false,
        source: 'clash'
      });
    }

    if (this._wasPlaying) {
      stateMachine.set(STATES.PLAYING, {}, true);
    }
    this._enemy = null;
  },

  _destroyVisuals() {
    const v = this._visuals;
    if (!v) return;
    this._scene?.remove(v.group);
    v.pMat.dispose();
    v.eMat.dispose();
    v.beamMat.dispose();
    for (const r of v.rings) r.mat.dispose();
    this._visuals = null;
  },

  dispose() {
    this._destroyVisuals();
    this._active = false;
  }
};