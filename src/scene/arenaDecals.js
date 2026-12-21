// KAGE FLASH — Ground Cracks, Scorch Marks & Kunai Seal Marks
// Pooled glowing decals jo 8–10 second me fade hote hain.

import * as THREE from 'three';
import { bus } from '../core/eventBus.js';
import { CONST } from '../core/constants.js';

const MAX_DECALS = 28;

export class ArenaDecals {
  constructor() {
    this.scene = null;
    this.group = null;
    this.items = [];
    this._initialized = false;
    this._crackGeo = null;
    this._ringGeo = null;
    this._discGeo = null;
  }

  init(scene) {
    if (this._initialized) return;
    this._initialized = true;
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'ArenaDecals';
    scene.add(this.group);

    // Shared geometries
    this._ringGeo = new THREE.RingGeometry(0.35, 0.48, 24);
    this._ringGeo.rotateX(-Math.PI / 2);
    this._discGeo = new THREE.CircleGeometry(0.5, 20);
    this._discGeo.rotateX(-Math.PI / 2);
    this._crackGeo = new THREE.RingGeometry(0.1, 1.0, 16);
    this._crackGeo.rotateX(-Math.PI / 2);

    const E = CONST.EVENTS;
    bus.on(E.KUNAI_MARK, (d) => this.spawnKunaiSeal(d?.pos));
    bus.on(E.GREAT_STEP, (d) => {
      if (d?.pos && d?.elementColor) this.spawnScorch(d.pos, d.elementColor, 1.6);
    });
    bus.on(E.CLASH_END, (d) => {
      const pos = d?.pos || new THREE.Vector3(0, 0, 0);
      this.spawnCrack(pos, 0xffd166, 2.4);
      this.spawnScorch(pos, 0xff6b35, 2.0);
    });
    bus.on('finisher:impact', (d) => {
      const pos = d?.pos || new THREE.Vector3(0, 0, 0);
      const color = d?.color || 0x00e5ff;
      this.spawnCrack(pos, color, 2.2);
      this.spawnScorch(pos, color, 1.8);
    });
  }

  _clampPos(pos) {
    const x = THREE.MathUtils.clamp(pos.x, -CONST.ARENA.BOUNDARY_X + 0.5, CONST.ARENA.BOUNDARY_X - 0.5);
    const z = THREE.MathUtils.clamp(pos.z ?? 0, -CONST.ARENA.BOUNDARY_Z + 0.4, CONST.ARENA.BOUNDARY_Z - 0.4);
    return new THREE.Vector3(x, 0.025, z);
  }

  _pushItem(mesh, mat, life, fadeStart = 0.7, pulse = false) {
    if (this.items.length >= MAX_DECALS) {
      const old = this.items.shift();
      this.group.remove(old.mesh);
      old.mat.dispose();
    }
    this.group.add(mesh);
    this.items.push({ mesh, mat, age: 0, life, fadeStart, baseOpacity: mat.opacity, pulse });
  }

  spawnKunaiSeal(pos) {
    if (!this.group || !pos) return;
    const p = this._clampPos(pos);
    const mat = new THREE.MeshBasicMaterial({
      color: CONST.COLORS.RUNE_GOLD,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(this._ringGeo, mat);
    mesh.position.copy(p);
    mesh.scale.setScalar(1.25);
    this._pushItem(mesh, mat, 8.0, 0.75, true);
  }

  spawnScorch(pos, colorHex = 0xff6b35, radius = 1.5) {
    if (!this.group) return;
    const p = this._clampPos(pos);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(this._discGeo, mat);
    mesh.position.copy(p);
    mesh.position.y = 0.02;
    mesh.scale.setScalar(radius * 1.4);
    this._pushItem(mesh, mat, 9.0, 0.65, true);
  }

  spawnCrack(pos, colorHex = 0xffd166, radius = 2.0) {
    if (!this.group) return;
    const p = this._clampPos(pos);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(this._crackGeo, mat);
    mesh.position.copy(p);
    mesh.position.y = 0.03;
    mesh.scale.setScalar(radius);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    this._pushItem(mesh, mat, 10.0, 0.7, false);
  }

  clear() {
    for (const it of this.items) {
      this.group?.remove(it.mesh);
      it.mat.dispose();
    }
    this.items.length = 0;
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.age += dt;
      if (it.age >= it.life) {
        this.group.remove(it.mesh);
        it.mat.dispose();
        this.items.splice(i, 1);
        continue;
      }
      const k = it.age / it.life;
      if (it.pulse) {
        it.mat.opacity = it.baseOpacity * (0.75 + 0.25 * Math.sin(it.age * 8));
      }
      if (k > it.fadeStart) {
        const fadeK = 1 - (k - it.fadeStart) / (1 - it.fadeStart);
        it.mat.opacity = Math.max(0, it.baseOpacity * fadeK);
      }
    }
  }
}

export const arenaDecals = new ArenaDecals();