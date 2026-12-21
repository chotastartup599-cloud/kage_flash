// KAGE FLASH — Agni Mouth Fire Cone / Dragon Flamethrower VFX
// Layered additive cones + rising ember sparks from player's mouth/chest.

import * as THREE from 'three';

export class FireConeFX {
  constructor() {
    this.scene = null;
    this.bursts = [];
    this._coneGeo = null;
    this._emberGeo = null;
    this._initialized = false;
  }

  init(scene) {
    if (this._initialized) return;
    this._initialized = true;
    this.scene = scene;
    this._coneGeo = new THREE.ConeGeometry(1.0, 1.0, 12, 1, true);
    this._coneGeo.rotateX(Math.PI / 2);
    this._coneGeo.translate(0, 0, 0.5);
    this._emberGeo = new THREE.OctahedronGeometry(0.08, 0);
  }

  spawn({ origin, dir = new THREE.Vector3(1, 0, 0), range = 5.5, color = 0xff6b35, color2 = 0xffd166, duration = 0.65 }) {
    if (!this.scene || !this._coneGeo) return;

    const group = new THREE.Group();
    group.position.copy(origin);
    const nd = dir.clone().normalize();
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nd);
    this.scene.add(group);

    const layers = [];
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i === 0 ? color2 : color,
        transparent: true,
        opacity: 0.72 - i * 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const cone = new THREE.Mesh(this._coneGeo, mat);
      cone.scale.set(0.85 + i * 0.35, 0.85 + i * 0.35, range * (0.65 + i * 0.15));
      group.add(cone);
      layers.push({ cone, mat });
    }

    const embers = [];
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? color2 : color,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const m = new THREE.Mesh(this._emberGeo, mat);
      const spread = (Math.random() - 0.5) * 1.4;
      m.position.set(spread, (Math.random() - 0.5) * 1.0, Math.random() * range * 0.85);
      group.add(m);
      embers.push({
        mesh: m,
        mat,
        vel: new THREE.Vector3(spread * 0.8, 1.8 + Math.random() * 2.2, range * (0.4 + Math.random() * 0.6))
      });
    }

    this.bursts.push({ group, layers, embers, age: 0, duration });
  }

  update(dt) {
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      const k = b.age / b.duration;
      if (k >= 1) {
        this.scene?.remove(b.group);
        for (const l of b.layers) l.mat.dispose();
        for (const e of b.embers) e.mat.dispose();
        this.bursts.splice(i, 1);
        continue;
      }

      const grow = 1 + k * 0.45;
      for (let l = 0; l < b.layers.length; l++) {
        const layer = b.layers[l];
        layer.cone.scale.x = (0.85 + l * 0.35) * grow;
        layer.cone.scale.y = (0.85 + l * 0.35) * grow;
        layer.mat.opacity = (0.72 - l * 0.14) * (1 - k);
      }

      for (const em of b.embers) {
        em.mesh.position.addScaledVector(em.vel, dt * (1 - k * 0.5));
        em.mat.opacity = Math.max(0, 0.95 * (1 - k));
      }
    }
  }

  clear() {
    for (const b of this.bursts) {
      this.scene?.remove(b.group);
      for (const l of b.layers) l.mat.dispose();
      for (const e of b.embers) e.mat.dispose();
    }
    this.bursts.length = 0;
  }
}

export const fireConeFX = new FireConeFX();