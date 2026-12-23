// src/fx/lightningBolts.js
// KAGE FLASH — Procedural Jagged Sky Lightning & Chain Bolts FX (rawDt Fluid Slow-Mo + Bloom Glow)

import * as THREE from 'three';
import { bus } from '../core/eventBus.js';

export class LightningBolts {
  constructor() {
    this.scene = null;
    this.bolts = [];
    this._initialized = false;
    this._bound = false;
  }

  init(scene) {
    if (this._initialized) return;
    this._initialized = true;
    this.scene = scene;
    if (!this._bound) {
      this._bound = true;
      bus.on('loop:tick', ({ rawDt }) => this._tickRaw(rawDt ?? 0.016));
    }
  }

  _makeBoltGeometry(from, to, segments = 11, jitter = 1.1) {
    const pts = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const p = new THREE.Vector3().lerpVectors(from, to, t);
      if (i > 0 && i < segments) {
        p.x += (Math.random() - 0.5) * jitter;
        p.z += (Math.random() - 0.5) * jitter * 0.4;
        p.y += (Math.random() - 0.5) * jitter * 0.35;
      }
      pts.push(p);
    }
    return new THREE.BufferGeometry().setFromPoints(pts);
  }

  strike({ position, color = 0xffe066, skyHeight = 11, duration = 0.28 }) {
    if (!this.scene) return;
    const top = new THREE.Vector3(position.x + (Math.random() - 0.5) * 1.2, skyHeight, (position.z || 0) + (Math.random() - 0.5) * 0.6);
    const bottom = new THREE.Vector3(position.x, position.y ?? 0.05, position.z || 0);

    const geo = this._makeBoltGeometry(top, bottom, 12, 1.35);
    const mat = new THREE.LineBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(1.5),
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);

    const mat2 = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const line2 = new THREE.Line(geo, mat2);
    this.scene.add(line2);

    const ringGeo = new THREE.RingGeometry(0.25, 0.58, 22);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(1.4),
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.copy(bottom).setY(0.05);
    this.scene.add(ring);

    this.bolts.push({
      meshes: [line, line2, ring],
      mats: [mat, mat2, ringMat],
      ring,
      age: 0,
      duration
    });
  }

  chain({ from, to, color = 0xffe066, duration = 0.22 }) {
    if (!this.scene) return;
    const geo = this._makeBoltGeometry(from, to, 7, 0.45);
    const mat = new THREE.LineBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(1.5),
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.bolts.push({
      meshes: [line],
      mats: [mat],
      ring: null,
      age: 0,
      duration
    });
  }

  // Keep empty update() signature for backward compatibility with main.js; rawDt drives actual fade
  update() {}

  _tickRaw(rawDt) {
    const dt = Math.min(rawDt || 0.016, 0.05);
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.age += dt;
      const k = b.age / b.duration;
      if (k >= 1) {
        for (const m of b.meshes) {
          this.scene?.remove(m);
          m.geometry?.dispose?.();
        }
        for (const mat of b.mats) mat.dispose?.();
        this.bolts.splice(i, 1);
        continue;
      }
      const op = 1 - k;
      for (const mat of b.mats) mat.opacity = op;
      if (b.ring) b.ring.scale.setScalar(1 + k * 3.6);
    }
  }

  clear() {
    for (const b of this.bolts) {
      for (const m of b.meshes) {
        this.scene?.remove(m);
        m.geometry?.dispose?.();
      }
      for (const mat of b.mats) mat.dispose?.();
    }
    this.bolts.length = 0;
  }
}

export const lightningBolts = new LightningBolts();