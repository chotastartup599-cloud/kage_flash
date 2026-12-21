// KAGE FLASH — Great Rasgan / Rasengan Shader FX
// Nested Fresnel + Swirling Noise spheres + golden wind rings + impact explosion flash.

import * as THREE from 'three';
import { bus } from '../core/eventBus.js';

const VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform vec3 uColor2;
  uniform float uIntensity;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec2 vUv;

  void main() {
    float fresnel = pow(1.0 - max(dot(vNormal, vViewDir), 0.0), 2.2);
    float swirl = sin(vUv.y * 28.0 - uTime * 14.0 + sin(vUv.x * 12.0 + uTime * 6.0) * 3.0) * 0.5 + 0.5;
    float core = smoothstep(0.15, 0.85, swirl);
    vec3 col = mix(uColor, uColor2, core * 0.65 + fresnel * 0.5);
    float alpha = clamp(0.35 + fresnel * 0.85 + core * 0.25, 0.0, 1.0) * uIntensity;
    gl_FragColor = vec4(col * (1.2 + fresnel * 1.4), alpha);
  }
`;

export class RasenganFX {
  constructor() {
    this.scene = null;
    this.instances = [];
    this._geo = null;
    this._ringGeo = null;
    this._initialized = false;
  }

  init(scene) {
    if (this._initialized) return;
    this._initialized = true;
    this.scene = scene;
    this._geo = new THREE.SphereGeometry(0.42, 20, 16);
    this._ringGeo = new THREE.TorusGeometry(0.52, 0.035, 6, 24);
  }

  spawn({ position, color = 0x00e5ff, color2 = 0xffffff, scale = 1.0, duration = 1.0 }) {
    if (!this.scene || !this._geo) return null;
    const group = new THREE.Group();
    group.position.copy(position);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(color) },
        uColor2: { value: new THREE.Color(color2) },
        uIntensity: { value: 1.0 }
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    const sphere = new THREE.Mesh(this._geo, mat);
    sphere.scale.setScalar(scale);
    group.add(sphere);

    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const rings = [];
    for (let i = 0; i < 2; i++) {
      const r = new THREE.Mesh(this._ringGeo, ringMat);
      r.scale.setScalar(scale * (1 + i * 0.3));
      r.rotation.x = i === 0 ? 0.4 : -0.6;
      r.rotation.y = i * 1.2;
      group.add(r);
      rings.push(r);
    }

    this.scene.add(group);
    const inst = {
      group,
      sphere,
      mat,
      ringMat,
      rings,
      age: 0,
      duration,
      baseScale: scale
    };
    this.instances.push(inst);
    return inst;
  }

  burstImpact({ position, color = 0x00e5ff, color2 = 0xffffff, radius = 3.5 }) {
    if (!this.scene) return;
    const inst = this.spawn({ position, color, color2, scale: 1.6, duration: 0.42 });
    if (!inst) return;
    // Extra expanding ring burst
    const ringGeo = new THREE.RingGeometry(0.4, 0.7, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.copy(position).setY(0.08);
    this.scene.add(ring);
    this.instances.push({
      group: ring,
      sphere: null,
      mat: ringMat,
      ringMat,
      rings: [],
      age: 0,
      duration: 0.55,
      baseScale: radius
    });
  }

  update(dt) {
    for (let i = this.instances.length - 1; i >= 0; i--) {
      const it = this.instances[i];
      it.age += dt;
      const k = it.age / it.duration;
      if (k >= 1) {
        this.scene?.remove(it.group);
        it.mat?.dispose?.();
        it.ringMat?.dispose?.();
        this.instances.splice(i, 1);
        continue;
      }

      if (it.mat?.uniforms) {
        it.mat.uniforms.uTime.value = it.age * 4.0;
        it.mat.uniforms.uIntensity.value = 1 - k * 0.65;
      }
      if (it.rings && it.rings.length) {
        for (let r = 0; r < it.rings.length; r++) {
          it.rings[r].rotation.z += dt * (6 + r * 4);
        }
      }
      if (it.sphere) {
        it.sphere.scale.setScalar(it.baseScale * (1 + k * 0.45));
      } else if (it.group) {
        it.group.scale.setScalar(1 + k * it.baseScale * 2.4);
        it.mat.opacity = 0.95 * (1 - k);
      }
    }
  }

  clear() {
    for (const it of this.instances) {
      this.scene?.remove(it.group);
      it.mat?.dispose?.();
      it.ringMat?.dispose?.();
    }
    this.instances.length = 0;
  }
}

export const rasenganFX = new RasenganFX();