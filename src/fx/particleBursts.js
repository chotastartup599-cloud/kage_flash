// KAGE FLASH — Lightweight Pooled Particle Burst FX
// Used by elements, animals, impact hits and teleports. Zero external textures.

import * as THREE from 'three';
import { bus } from '../core/eventBus.js';

export class ParticleBursts {
  constructor() {
    this.scene = null;
    this.particles = [];
    this._geo = null;
    this._initialized = false;
    this._bound = false;
    this._max = 140;
  }

  init(scene) {
    if (this._initialized) return;
    this._initialized = true;
    this.scene = scene;
    this._geo = new THREE.OctahedronGeometry(0.09, 0);
    if (!this._bound) {
      this._bound = true;
      bus.on('loop:tick', ({ dt }) => this.update(dt));
    }
  }

  spawn({
    position,
    color = 0xffffff,
    color2 = null,
    count = 10,
    speed = 5,
    spread = 1,
    gravity = -8,
    size = 1,
    life = 0.5,
    dir = null
  }) {
    if (!this.scene || !this._geo) return;
    const pos = position.clone();
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this._max) break;
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? color : (color2 ?? color),
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this._geo, mat);
      mesh.position.copy(pos);
      mesh.scale.setScalar(size * (0.7 + Math.random() * 0.6));
      this.scene.add(mesh);

      let vx = (Math.random() - 0.5) * 2 * spread;
      let vy = (Math.random() - 0.2) * 2 * spread;
      let vz = (Math.random() - 0.5) * 2 * spread;
      if (dir) {
        vx += dir.x * spread;
        vy += dir.y * spread;
        vz += dir.z * spread;
      }
      const sp = speed * (0.6 + Math.random() * 0.6);
      this.particles.push({
        mesh,
        mat,
        vel: new THREE.Vector3(vx * sp, vy * sp, vz * sp),
        age: 0,
        life: life * (0.7 + Math.random() * 0.5),
        gravity
      });
    }
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      const k = p.age / p.life;
      if (k >= 1) {
        this.scene?.remove(p.mesh);
        p.mat.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y += p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += dt * 8;
      p.mesh.rotation.y += dt * 6;
      p.mat.opacity = Math.max(0, 1 - k);
    }
  }

  clear() {
    for (const p of this.particles) {
      this.scene?.remove(p.mesh);
      p.mat.dispose();
    }
    this.particles.length = 0;
  }
}

export const particleBursts = new ParticleBursts();