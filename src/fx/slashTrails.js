// KAGE FLASH — Pooled Glowing Slash Arc / Weapon Trail VFX
// Zero external texture/assets; additive crescent ribbons using procedural arc mesh + particle sparks.

import * as THREE from 'three';
import { bus } from '../core/eventBus.js';
import { CONST } from '../core/constants.js';

const MAX_TRAILS = 12;

export class SlashTrails {
  constructor() {
    this.scene = null;
    this.group = null;
    this.pool = [];
    this.active = [];
    this.sparks = [];
    this._initialized = false;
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

    // Procedural crescent arc geometry (扇形 ring segment)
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

    bus.on(CONST.EVENTS.HIT_LANDED, (d) => {
      this.spawnHitSparks(d?.pos || null, d?.element || 'tejas', d?.crit ? 1.6 : 1.0);
    });
    bus.on('slash:spawn', (d) => this.spawnSlash(d));
    bus.on('blade:hit', (d) => this.spawnSlash(d));
  }

  _makeArcGeometry(radius, thickness, segments) {
    const geo = new THREE.RingGeometry(radius - thickness, radius, segments, 1, 0, Math.PI * 0.95);
    return geo;
  }

  // Spawn glowing crescent slash at position with yaw & tilt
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
    item.mat.color.setHex(color);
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
        color: el.color2 || 0xffe066,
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
        life: 0.22 + Math.random() * 0.14
      });
    }
  }

  update(dt) {
    // Update active slash arcs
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
      const s = 0.85 + k * 0.45;
      it.mesh.scale.setScalar(s);
      it.mat.opacity = 0.95 * (1 - k);
    }

    // Update sparks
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