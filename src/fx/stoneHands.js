// KAGE FLASH — Prithvi Gorilla Stone Hands Clap FX
// Spawns 2 giant rock fists left & right of target that rush inwards and clap.

import * as THREE from 'three';
import { bus } from '../core/eventBus.js';

export class StoneHandsFX {
  constructor() {
    this.scene = null;
    this.active = [];
    this._geo = null;
    this._initialized = false;
    this._bound = false;
  }

  init(scene) {
    if (this._initialized) return;
    this._initialized = true;
    this.scene = scene;
    this._geo = new THREE.DodecahedronGeometry(0.85, 0);
    if (!this._bound) {
      this._bound = true;
      bus.on('loop:tick', ({ dt }) => this.update(dt));
    }
  }

  clap({ position, color = 0xc28e5c, color2 = 0xe9c28f, scale = 1.0, duration = 0.55 }) {
    if (!this.scene || !this._geo) return;
    const center = position.clone();
    center.y = 0.2;

    for (const side of [-1, 1]) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x6b5a48,
        emissive: color,
        emissiveIntensity: 0.75,
        roughness: 0.85,
        flatShading: true
      });
      const hand = new THREE.Mesh(this._geo, mat);
      const startX = center.x + side * 2.9 * scale;
      const endX = center.x + side * 0.45 * scale;
      hand.position.set(startX, 0.3, center.z);
      hand.scale.setScalar(0.7 * scale);
      hand.castShadow = true;
      this.scene.add(hand);

      // Dust particles at base
      const dustMat = new THREE.MeshBasicMaterial({
        color: color2,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const dust = new THREE.Mesh(new THREE.SphereGeometry(0.3, 6, 6), dustMat);
      dust.position.set(startX, 0.15, center.z);
      this.scene.add(dust);

      this.active.push({
        mesh: hand,
        mat,
        dust,
        dustMat,
        startX,
        endX,
        center,
        side,
        age: 0,
        duration,
        scale
      });
    }

    bus.emit('camera:shake_request', { amount: 0.55 });
    bus.emit('sfx:play', { id: 'stone_clap' });
  }

  update(dt) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const it = this.active[i];
      it.age += dt;
      const k = it.age / it.duration;
      if (k >= 1) {
        this.scene?.remove(it.mesh);
        this.scene?.remove(it.dust);
        it.mat.dispose();
        it.dustMat.dispose();
        this.active.splice(i, 1);
        continue;
      }

      const rush = Math.min(1, k / 0.45);
      const ease = 1 - Math.pow(1 - rush, 3);
      const x = THREE.MathUtils.lerp(it.startX, it.endX, ease);
      it.mesh.position.x = x;
      it.mesh.position.y = 0.3 + Math.sin(rush * Math.PI) * 0.85;
      const s = (0.7 + ease * 0.45) * it.scale;
      it.mesh.scale.setScalar(s);
      it.mesh.rotation.z += dt * it.side * 2.2;
      it.mesh.rotation.y += dt * 1.5;

      // Dust expands and fades
      it.dust.scale.setScalar(1 + k * 2.5);
      it.dustMat.opacity = Math.max(0, 0.75 * (1 - k));
    }
  }

  clear() {
    for (const it of this.active) {
      this.scene?.remove(it.mesh);
      this.scene?.remove(it.dust);
      it.mat.dispose();
      it.dustMat.dispose();
    }
    this.active.length = 0;
  }
}

export const stoneHandsFX = new StoneHandsFX();