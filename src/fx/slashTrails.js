// src/fx/slashTrails.js
// KAGE FLASH — Pooled Glowing Slash Arc / Weapon Trail VFX (rawDt Fluid Slow-Mo + Bloom Glow)

import * as THREE from 'three';
import { bus } from '../core/eventBus.js';
import { CONST } from '../core/constants.js';

const MAX_TRAILS = 14;

export class SlashTrails {
  constructor() {
    this.scene = null;
    this.group = null;
    this.pool = [];
    this.active = [];
    this.sparks = [];
    this._initialized = false;
    this._bound = false;
    this._arcGeo = null;
    this._sparkGeo = null;
  }

  init(scene) {
    if (this._initialized) return;
    this._initialized = true;
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'SlashTrailsFX';
    scene.add(this.group);

    this._arcGeo = this._makeArcGeometry(1.6, 0.55, 24);
    this._sparkGeo = new THREE.OctahedronGeometry(0.06, 0);

    for (let i = 0; i < MAX_TRAILS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x00f5d4,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const mesh = new THREE.Mesh(this._arcGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 8;
      this.group.add(mesh);
      this.pool.push({ mesh, mat, active: false });
    }

    if (!this._bound) {
      this._bound = true;
      bus.on('loop:tick', ({ rawDt }) => this._tickRaw(rawDt ?? 0.016));
    }

    bus.on(CONST.EVENTS.HIT_LANDED, (d) => {
      this.spawnHitSparks(d?.pos || null, d?.element || 'tejas', d?.crit ? 1.6 : 1.0);
    });
    bus.on('slash:spawn', (d) => this.spawnSlash(d));
    bus.on('blade:hit', (d) => this.spawnSlash(d));
  }

  _makeArcGeometry(radius, thickness, segments) {
    return new THREE.RingGeometry(radius - thickness, radius, segments, 1, 0, Math.PI * 0.95);
  }

  spawnSlash({ position, facing = 1, tiltZ = 0, color = 0x00f5d4, scale = 1, life = 0.24, spin = 0 }) {
    if (!position) return;
    const item = this.pool.find((p) => !p.active);
    if (!item) return;

    item.active = true;
    item.age = 0;
    item.life = life;
    item.spin = spin;
    item.mesh.visible = true;
    item.mesh.position.set(position.x, (position.y ?? 1.15), (position.z ?? 0));
    item.mesh.rotation.set(0, facing >= 0 ? 0 : Math.PI, tiltZ);
    item.mesh.scale.setScalar(scale);
    item.mat.color.setHex(color).multiplyScalar(1.45);
    item.mat.opacity = 0.95;
    this.active.push(item);
  }

  spawnHitSparks(pos, elementId = 'tejas', power = 1) {
    if (!this.scene) return;
    const el = CONST.ELEMENTS[elementId?.toUpperCase()] || CONST.ELEMENTS.TEJAS;
    const count = Math.round(6 * power);
    const p = pos || new THREE.Vector3(0, 1.2, 0);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(el.color2 || 0xffe066).multiplyScalar(1.4),
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this._sparkGeo, mat);
      mesh.position.copy(p);
      this.group.add(mesh);
      const a = Math.random() * Math.PI * 2;
      const b = (Math.random() - 0.5) * Math.PI;
      const speed = (4 + Math.random() * 5) * power;
      this.sparks.push({
        mesh,
        mat,
        vel: new THREE.Vector3(Math.cos(a) * Math.cos(b) * speed, Math.sin(b) * speed + 2.5, Math.sin(a) * Math.cos(b) * speed),
        age: 0,
        life: 0.24 + Math.random() * 0.14
      });
    }
  }

  update() {}

  _tickRaw(rawDt) {
    const dt = Math.min(rawDt || 0.016, 0.05);
    for (let i = this.active.length - 1; i >= 0; i--) {
      const it = this.active[i];
      it.age += dt;
      const k = it.age / it.life;
      if (k >= 1) {
        it.active = false;
        it.mesh.visible = false;
        it.mat.opacity = 0;
        this.active.splice(i, 1);
        continue;
      }
      it.mesh.rotation.z += it.spin * dt;
      it.mesh.scale.setScalar(0.85 + k * 0.45);
      it.mat.opacity = 0.95 * (1 - k);
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.age += dt;
      if (sp.age >= sp.life) {
        this.group.remove(sp.mesh);
        sp.mat.dispose();
        this.sparks.splice(i, 1);
        continue;
      }
      sp.vel.y -= 12 * dt;
      sp.mesh.position.addScaledVector(sp.vel, dt);
      sp.mat.opacity = Math.max(0, 1 - sp.age / sp.life);
    }
  }

  clear() {
    for (const it of this.active) {
      it.active = false;
      it.mesh.visible = false;
      it.mat.opacity = 0;
    }
    this.active.length = 0;
    for (const sp of this.sparks) {
      this.group.remove(sp.mesh);
      sp.mat.dispose();
    }
    this.sparks.length = 0;
  }
}

export const slashTrails = new SlashTrails();