// KAGE FLASH — Procedural Jagged Sky Lightning & Chain Bolts FX
// Zero assets: BufferGeometry zig-zag bolt from sky -> ground + electric sparks + bright flash.

import * as THREE from 'three';

export class LightningBolts {
  constructor() {
    this.scene = null;
    this.bolts = [];
    this._initialized = false;
  }

  init(scene) {
    if (this._initialized) return;
    this._initialized = true;
    this.scene = scene;
  }

  _makeBoltGeometry(from, to, segments = 11, jitter = 1.1) {
    const pts = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const p = new THREE.Vector3().lerpVectors(from, to, t);
      if (i > 0 && i < segments) {
        p.x += (Math.random() - 0.5) * jitter;
        p.z += (Math.random() - 0.5) * jitter;
        p.y += (Math.random() - 0.5) * jitter * 0.35;
      }
      pts.push(p);
    }
    return new THREE.BufferGeometry().setFromPoints(pts);
  }

  strike({ position, color = 0xffe066, skyHeight = 11, duration = 0.24 }) {
    if (!this.scene) return;
    const top = new THREE.Vector3(position.x + (Math.random() - 0.5) * 1.2, skyHeight, position.z + (Math.random() - 0.5) * 1.2);
    const bottom = new THREE.Vector3(position.x, position.y ?? 0.05, position.z);

    const geo = this._makeBoltGeometry(top, bottom, 12, 1.35);
    const mat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);

    // Thick core clone
    const mat2 = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const line2 = new THREE.Line(geo, mat2);
    line2.scale.set(0.99, 0.99, 0.99);
    this.scene.add(line2);

    // Ground flash ring
    const ringGeo = new THREE.RingGeometry(0.25, 0.55, 18);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.copy(bottom).setY(0.04);
    this.scene.add(ring);

    this.bolts.push({
      meshes: [line, line2, ring],
      mats: [mat, mat2, ringMat],
      ring,
      age: 0,
      duration
    });
  }

  chain({ from, to, color = 0xffe066, duration = 0.18 }) {
    if (!this.scene) return;
    const geo = this._makeBoltGeometry(from, to, 7, 0.45);
    const mat = new THREE.LineBasicMaterial({
      color,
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

  update(dt) {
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
      if (b.ring) b.ring.scale.setScalar(1 + k * 3.2);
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