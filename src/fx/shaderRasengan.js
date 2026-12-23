// src/fx/shaderRasengan.js
// KAGE FLASH — 3-Layer Anime Spiral Chakra Shader + 35 Inward Particles + Ground Aura & Rock Debris
// Layer 1 (Hand): Vivid Bloom Fresnel sphere (1.7 + f * 0.6) + 2 counter-rotating diagonal spiral shells +
// 35 inward-pulling chakra particles + soft blue point light (all rawDt driven!).
// Layer 2 (Back Mandala): Giant 4-arm rotating spiral chakra wheel (makeSpiral(), scale 3.2) behind attacker.
// Layer 3 (Ground): Thick cyan-gold Ground Chakra Seal (Y=0.07) + vertical aura rim + swirling dust ring.

import * as THREE from 'three';
import { bus } from '../core/eventBus.js';

const SEAL_VERT = /* glsl */ `
  varying vec2 uv0;
  void main() {
    uv0 = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SEAL_FRAG = /* glsl */ `
  varying vec2 uv0;
  uniform float time, charge;
  uniform vec3 uColorA, uColorB;
  void main() {
    vec2 p = uv0 - 0.5;
    float r = length(p);
    float a = atan(p.y, p.x);
    float ring = abs(fract(r * 18.0 - charge * 0.14) - 0.5);
    float rune = 0.45 + 0.55 * abs(sin(a * 16.0 + time * 2.2));
    float glow = exp(-ring * 22.0) * rune;
    float outerBand = exp(-abs(r - 0.44) * 32.0) * 1.25;
    float edge = smoothstep(0.50, 0.36, r);
    vec3 col = mix(uColorA, uColorB, step(0.5, sin(a * 8.0 + time)));
    float alpha = clamp((glow + outerBand) * edge * charge * 1.6, 0.0, 1.0);
    gl_FragColor = vec4(col * (1.35 + alpha * 0.55), alpha);
  }
`;

const BALL_VERT = /* glsl */ `
  varying vec3 N, V;
  varying vec2 U;
  void main() {
    U = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    N = normalize(normalMatrix * normal);
    V = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const BALL_FRAG = /* glsl */ `
  varying vec3 N, V;
  varying vec2 U;
  uniform float time;
  uniform float charge;
  void main() {
    float f = pow(1.0 - max(dot(normalize(N), normalize(V)), 0.0), 2.1);
    float swirlA = sin(U.x * 58.0 + U.y * 34.0 + time * 5.8);
    float swirlB = cos(U.x * 36.0 - U.y * 52.0 - time * 7.2);
    float plasma = 0.5 + 0.5 * (swirlA * swirlB);
    vec3 deepBlue = vec3(0.03, 0.36, 1.0);
    vec3 cyanEdge = vec3(0.20, 0.90, 1.0);
    vec3 coreWhite = vec3(0.85, 0.98, 1.0);
    vec3 col = mix(deepBlue, cyanEdge, clamp(f * 1.1 + plasma * 0.25, 0.0, 1.0));
    col = mix(col, coreWhite, pow(f, 3.0) * 0.5 * charge);
    gl_FragColor = vec4(col * (1.7 + f * 0.6), 0.92);
  }
`;

const RIBBON_SHELL_FRAG = /* glsl */ `
  varying vec3 N, V;
  varying vec2 U;
  uniform float time;
  uniform vec3 uTint;
  void main() {
    float s = sin((U.x * 6.0 + U.y * 3.0) * 6.2831 - time * 9.0);
    float alpha = smoothstep(0.75, 1.0, s);
    gl_FragColor = vec4(uTint * 1.45, alpha * 0.92);
  }
`;

const CORE_FRAG = /* glsl */ `
  varying vec3 N, V;
  varying vec2 U;
  uniform float time;
  void main() {
    float f = pow(max(dot(normalize(N), normalize(V)), 0.0), 1.4);
    float pulse = 0.9 + 0.15 * sin(time * 9.0 + U.x * 20.0);
    vec3 c = mix(vec3(0.16, 0.78, 1.0), vec3(0.92, 1.0, 1.0), f);
    gl_FragColor = vec4(c * 1.85 * pulse, 0.92);
  }
`;

const SPIRAL_GEO = new THREE.PlaneGeometry(1.5, 1.5);
const SPIRAL_VERT = /* glsl */ `
  varying vec2 U;
  void main() {
    U = uv - 0.5;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const SPIRAL_FRAG = /* glsl */ `
  uniform float time;
  uniform vec3 uColor;
  varying vec2 U;
  void main() {
    float r = length(U) * 2.0;
    float a = atan(U.y, U.x);
    float arm = smoothstep(0.45, 1.0, sin(a * 4.0 + r * 12.0 - time * 10.0));
    float ring = exp(-abs(r - 0.82) * 14.0) * 0.65;
    float fade = 1.0 - smoothstep(0.45, 1.0, r);
    float alpha = clamp((arm + ring) * fade, 0.0, 1.0);
    gl_FragColor = vec4(uColor * 1.65, alpha);
  }
`;

export function makeSpiral(colorHex = 0x35bfff) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      time: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) }
    },
    vertexShader: SPIRAL_VERT,
    fragmentShader: SPIRAL_FRAG
  });
  const m = new THREE.Mesh(SPIRAL_GEO, mat);
  m.onBeforeRender = () => {
    mat.uniforms.time.value = performance.now() / 1000;
  };
  return m;
}

export function createChakraSeal(scene) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    side: THREE.DoubleSide,
    uniforms: {
      time: { value: 0 },
      charge: { value: 0 },
      uColorA: { value: new THREE.Color(0.0, 0.8, 1.0) },
      uColorB: { value: new THREE.Color(1.0, 0.65, 0.08) }
    },
    vertexShader: SEAL_VERT,
    fragmentShader: SEAL_FRAG
  });

  const seal = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 3.8), mat);
  seal.rotation.x = -Math.PI / 2;
  seal.position.y = 0.07;
  seal.renderOrder = 6;
  scene.add(seal);

  const ballMat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { time: { value: 0 }, charge: { value: 1 } },
    vertexShader: BALL_VERT,
    fragmentShader: BALL_FRAG
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.32, 32, 32), ballMat);
  const spiral = makeSpiral(0x35bfff);
  ball.add(spiral);
  scene.add(ball);

  return {
    seal,
    ball,
    mat,
    ballMat,
    spiral,
    update(t, c, pos) {
      mat.uniforms.time.value = t;
      mat.uniforms.charge.value = c;
      seal.scale.setScalar(0.8 + c * 0.2);
      if (pos) ball.position.copy(pos);
      ballMat.uniforms.time.value = t;
      ballMat.uniforms.charge.value = c;
    },
    dispose() {
      scene.remove(seal);
      scene.remove(ball);
      seal.geometry.dispose();
      mat.dispose();
      ball.geometry.dispose();
      ballMat.dispose();
      spiral.material.dispose();
    }
  };
}

export class RasenganFX {
  constructor() {
    this.scene = null;
    this.instances = [];
    this._geo = null;
    this._coreGeo = null;
    this._shellGeo = null;
    this._sealGeo = null;
    this._ringGeo = null;
    this._debrisGeo = null;
    this._tmpVec = new THREE.Vector3();
    this._initialized = false;
    this._playerAnchor = null;
  }

  init(scene) {
    if (this._initialized) return;
    this._initialized = true;
    this.scene = scene;
    this._geo = new THREE.SphereGeometry(0.36, 32, 24);
    this._coreGeo = new THREE.SphereGeometry(0.20, 24, 18);
    this._shellGeo = new THREE.SphereGeometry(0.41, 24, 18);
    this._sealGeo = new THREE.PlaneGeometry(3.8, 3.8);
    this._ringGeo = new THREE.TorusGeometry(0.46, 0.015, 8, 48);
    this._debrisGeo = new THREE.DodecahedronGeometry(0.12, 0);

    bus.on('element:changed', (d) => {
      if (!d || d.reason === 'boot') return;
      const pos = this._playerAnchor?.position?.clone?.() || new THREE.Vector3(0, 0, 0);
      this.spawnElementPulse({ position: pos, color: d.color ?? 0x00e5ff, duration: 1.2 });
    });
  }

  attachPlayer(player) {
    this._playerAnchor = player;
  }

  spawnElementPulse({ position, color = 0x00e5ff, duration = 1.2 }) {
    if (!this.scene || !this._sealGeo) return null;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      side: THREE.DoubleSide,
      uniforms: {
        time: { value: 0 },
        charge: { value: 0.9 },
        uColorA: { value: new THREE.Color(color) },
        uColorB: { value: new THREE.Color(0xffffff) }
      },
      vertexShader: SEAL_VERT,
      fragmentShader: SEAL_FRAG
    });
    const seal = new THREE.Mesh(this._sealGeo, mat);
    seal.rotation.x = -Math.PI / 2;
    seal.position.set(position?.x || 0, 0.07, position?.z || 0);
    seal.renderOrder = 6;
    this.scene.add(seal);

    const inst = {
      type: 'element_seal',
      group: seal,
      mat,
      age: 0,
      duration,
      followPlayer: !!this._playerAnchor
    };
    this.instances.push(inst);
    return inst;
  }

  // Layer 3: Ground Seal + Vertical Ground Aura Rim + Swirling Dust Ring
  spawnGroundSeal({ position, duration = 1.5, colorA = 0x00ccff, colorB = 0xffa614, tiltCamera = true }) {
    if (!this.scene || !this._sealGeo) return null;
    const group = new THREE.Group();
    group.position.set(position?.x || 0, 0, position?.z || 0);

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      side: THREE.DoubleSide,
      uniforms: {
        time: { value: 0 },
        charge: { value: 0.15 },
        uColorA: { value: new THREE.Color(colorA) },
        uColorB: { value: new THREE.Color(colorB) }
      },
      vertexShader: SEAL_VERT,
      fragmentShader: SEAL_FRAG
    });
    const seal = new THREE.Mesh(this._sealGeo, mat);
    seal.rotation.x = -Math.PI / 2;
    seal.position.y = 0.07;
    seal.renderOrder = 6;
    group.add(seal);

    // Vertical aura rim visible from side-view camera
    const auraGeo = new THREE.CylinderGeometry(1.55, 1.85, 0.45, 32, 1, true);
    const auraMat = new THREE.MeshBasicMaterial({
      color: colorA,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const auraCyl = new THREE.Mesh(auraGeo, auraMat);
    auraCyl.position.y = 0.24;
    group.add(auraCyl);

    // Flat swirling dust torus ring
    const dustGeo = new THREE.TorusGeometry(1.75, 0.045, 6, 40);
    dustGeo.rotateX(-Math.PI / 2);
    const dustMat = new THREE.MeshBasicMaterial({
      color: colorB,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const dustRing = new THREE.Mesh(dustGeo, dustMat);
    dustRing.position.y = 0.05;
    group.add(dustRing);

    this.scene.add(group);

    if (tiltCamera) {
      bus.emit('camera:seal_pitch', { duration: Math.min(duration, 1.25), pitchDeg: 14, focusPos: position?.clone?.() });
    }

    const inst = {
      type: 'seal',
      group,
      seal,
      auraCyl,
      dustRing,
      mat,
      auraMat,
      dustMat,
      auraGeo,
      dustGeo,
      age: 0,
      duration
    };
    this.instances.push(inst);
    return inst;
  }

  // Layer 2: Giant Rotating 4-Arm Back Mandala behind attacker
  spawnBackMandala({ attacker, position, scale = 3.2, duration = 1.85, color = 0x35bfff }) {
    if (!this.scene) return null;
    const mesh = makeSpiral(color);
    mesh.scale.setScalar(scale * 0.2);
    if (position) mesh.position.copy(position).setY(1.25);
    this.scene.add(mesh);

    const inst = {
      type: 'mandala',
      group: mesh,
      mat: mesh.material,
      attacker,
      targetScale: scale,
      age: 0,
      duration
    };
    this.instances.push(inst);
    return inst;
  }

  // Layer 1: Hand Rasengan (Core + Fresnel + 2 Diagonal Spiral Shells + 35 Inward Particles + Light)
  spawn({ position, anchor = null, scale = 1.0, duration = 1.5, color = 0x35bfff }) {
    if (!this.scene || !this._geo) return null;
    const group = new THREE.Group();
    if (position) group.position.copy(position);

    const coreMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: { value: 0 } },
      vertexShader: BALL_VERT,
      fragmentShader: CORE_FRAG
    });
    const coreSphere = new THREE.Mesh(this._coreGeo, coreMat);
    group.add(coreSphere);

    const ballMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: { value: 0 }, charge: { value: 0.2 } },
      vertexShader: BALL_VERT,
      fragmentShader: BALL_FRAG
    });
    const sphere = new THREE.Mesh(this._geo, ballMat);
    group.add(sphere);

    // 2 counter-rotating diagonal spiral energy shells
    const shellMats = [];
    const shells = [];
    for (let s = 0; s < 2; s++) {
      const sMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          time: { value: 0 },
          uTint: { value: new THREE.Color(s === 0 ? 0x66eaff : 0x4299ff) }
        },
        vertexShader: BALL_VERT,
        fragmentShader: RIBBON_SHELL_FRAG
      });
      const sm = new THREE.Mesh(this._shellGeo, sMat);
      sm.scale.setScalar(1.0 + s * 0.08);
      sm.rotation.set(s === 0 ? 0.55 : -0.65, 0, s === 0 ? 0.45 : -0.45);
      group.add(sm);
      shellMats.push(sMat);
      shells.push(sm);
    }

    // Hand Spiral overlay
    const handSpiral = makeSpiral(color);
    handSpiral.scale.setScalar(0.75);
    group.add(handSpiral);

    // 35 inward-pulling chakra particles
    const P_COUNT = 35;
    const pPos = new Float32Array(P_COUNT * 3);
    const pMeta = [];
    for (let i = 0; i < P_COUNT; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = 0.25 + Math.random() * 1.15;
      pMeta.push({ theta, phi, r, speed: 1.4 + Math.random() * 1.6 });
      pPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      pPos[i * 3 + 1] = Math.cos(phi) * r;
      pPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0x99f3ff,
      size: 0.065,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const particles = new THREE.Points(pGeo, pMat);
    group.add(particles);

    // Soft blue point light illuminating fighter hand & chest
    const light = new THREE.PointLight(0x35bfff, 2.2, 4.5, 2);
    group.add(light);

    group.scale.setScalar(scale * 0.22);
    this.scene.add(group);

    const inst = {
      type: 'sphere',
      group,
      anchor,
      sphere,
      coreMat,
      mat: ballMat,
      shellMats,
      shells,
      handSpiral,
      particles,
      pGeo,
      pMat,
      pMeta,
      light,
      age: 0,
      duration,
      targetScale: scale
    };
    this.instances.push(inst);
    return inst;
  }

  removeSpheres() {
    for (let i = this.instances.length - 1; i >= 0; i--) {
      const it = this.instances[i];
      if (it.type === 'sphere' || it.type === 'mandala') {
        this._disposeInstance(it);
        this.instances.splice(i, 1);
      }
    }
  }

  burstImpact({ position, color = 0x35bfff, radius = 4.5 }) {
    if (!this.scene) return;

    const ringGeo = new THREE.RingGeometry(0.45, 0.88, 40);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.copy(position).setY(0.08);
    ring.renderOrder = 6;
    this.scene.add(ring);
    this.instances.push({
      type: 'ring',
      group: ring,
      mat: ringMat,
      geo: ringGeo,
      age: 0,
      duration: 0.55,
      targetRadius: radius * 1.25
    });

    const blastGeo = new THREE.TorusGeometry(0.5, 0.04, 8, 36);
    blastGeo.rotateX(-Math.PI / 2);
    const blastMat = new THREE.MeshBasicMaterial({
      color: 0xb8f0ff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false
    });
    const blast = new THREE.Mesh(blastGeo, blastMat);
    blast.position.copy(position).setY(0.14);
    blast.renderOrder = 7;
    this.scene.add(blast);
    this.instances.push({
      type: 'ring',
      group: blast,
      mat: blastMat,
      geo: blastGeo,
      age: 0,
      duration: 0.45,
      targetRadius: radius * 1.02
    });

    // Flying rock debris chunks jumping upward & bouncing
    const debGroup = new THREE.Group();
    const debMat = new THREE.MeshStandardMaterial({
      color: 0x2a2520,
      emissive: color,
      emissiveIntensity: 0.35,
      roughness: 0.9,
      flatShading: true
    });
    const chunks = [];
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(this._debrisGeo, debMat);
      const ang = (i / 10) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 2.8 + Math.random() * 3.5;
      m.position.set(position.x, 0.15, position.z || 0);
      m.scale.setScalar(0.6 + Math.random() * 0.9);
      debGroup.add(m);
      chunks.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 3.5 + Math.random() * 4.0,
        vz: Math.sin(ang) * spd * 0.5
      });
    }
    this.scene.add(debGroup);
    this.instances.push({
      type: 'debris',
      group: debGroup,
      mat: debMat,
      chunks,
      age: 0,
      duration: 0.75
    });
  }

  _disposeInstance(it) {
    this.scene?.remove(it.group);
    it.mat?.dispose?.();
    it.coreMat?.dispose?.();
    it.ringMat?.dispose?.();
    it.auraMat?.dispose?.();
    it.dustMat?.dispose?.();
    it.pMat?.dispose?.();
    it.pGeo?.dispose?.();
    it.geo?.dispose?.();
    it.auraGeo?.dispose?.();
    it.dustGeo?.dispose?.();
    it.handSpiral?.material?.dispose?.();
    if (it.shellMats) {
      for (const sm of it.shellMats) sm.dispose?.();
    }
  }

  // Uses rawDt for sphere, mandala, seal, ring, and debris so slow-mo never stalls Chakra FX!
  update(dt, rawDt = dt) {
    const safeRaw = Math.min(rawDt || dt || 0.016, 0.05);

    for (let i = this.instances.length - 1; i >= 0; i--) {
      const it = this.instances[i];
      it.age += safeRaw;
      const k = Math.min(1, it.age / it.duration);

      if (k >= 1) {
        this._disposeInstance(it);
        this.instances.splice(i, 1);
        continue;
      }

      if (it.type === 'seal') {
        const c = k < 0.72 ? Math.min(1, k / 0.22) : Math.max(0, (1 - k) / 0.28);
        it.mat.uniforms.time.value = it.age * 2.8;
        it.mat.uniforms.charge.value = c;
        it.seal.scale.setScalar(0.82 + c * 0.26);
        it.auraCyl.scale.set(0.88 + c * 0.22, 0.8 + c * 0.5, 0.88 + c * 0.22);
        it.auraMat.opacity = 0.34 * c;
        it.dustRing.rotation.z += safeRaw * 2.8;
        it.dustRing.scale.setScalar(0.85 + c * 0.35);
        it.dustMat.opacity = 0.55 * c;
      } else if (it.type === 'element_seal') {
        if (it.followPlayer && this._playerAnchor?.position) {
          it.group.position.x = this._playerAnchor.position.x;
          it.group.position.z = this._playerAnchor.position.z || 0;
        }
        const c = Math.max(0, 1 - k);
        it.mat.uniforms.time.value = it.age * 3.8;
        it.mat.uniforms.charge.value = c;
        it.group.scale.setScalar(0.55 + k * 1.15);
      } else if (it.type === 'mandala') {
        if (it.attacker?.position) {
          const facing = it.attacker.facing || 1;
          it.group.position.set(
            it.attacker.position.x - facing * 0.35,
            (it.attacker.position.y || 0) + 1.25,
            (it.attacker.position.z || 0) - 0.15
          );
          it.group.lookAt(it.group.position.x, it.group.position.y, it.group.position.z + 4);
        }
        const grow = Math.min(1, it.age / 0.25);
        const fade = k > 0.82 ? (1 - k) / 0.18 : 1.0;
        it.group.scale.setScalar(it.targetScale * grow * fade);
      } else if (it.type === 'sphere') {
        if (it.anchor) {
          it.anchor.getWorldPosition(this._tmpVec);
          it.group.position.copy(this._tmpVec);
        }
        const grow = Math.min(1, it.age / 0.30);
        const breath = 1.0 + Math.sin(it.age * 16) * 0.05;
        const s = it.targetScale * (0.22 + 0.78 * (1 - Math.pow(1 - grow, 3))) * breath;
        it.group.scale.setScalar(s);

        if (it.mat?.uniforms) {
          it.mat.uniforms.time.value = it.age * 5.2;
          it.mat.uniforms.charge.value = grow;
        }
        if (it.coreMat?.uniforms) {
          it.coreMat.uniforms.time.value = it.age * 5.8;
        }
        it.shells.forEach((sh, idx) => {
          const dir = idx % 2 === 0 ? 1 : -1;
          sh.rotation.y += safeRaw * 7.5 * dir;
          sh.rotation.z += safeRaw * 4.5 * dir;
          it.shellMats[idx].uniforms.time.value = it.age * dir;
        });

        // Pull 35 chakra particles inward toward sphere center
        const pArr = it.pGeo.attributes.position.array;
        for (let p = 0; p < it.pMeta.length; p++) {
          const pm = it.pMeta[p];
          pm.r -= pm.speed * safeRaw;
          pm.theta += 6.5 * safeRaw;
          if (pm.r <= 0.14) pm.r = 1.25 + Math.random() * 0.25;
          pArr[p * 3] = Math.sin(pm.phi) * Math.cos(pm.theta) * pm.r;
          pArr[p * 3 + 1] = Math.cos(pm.phi) * pm.r;
          pArr[p * 3 + 2] = Math.sin(pm.phi) * Math.sin(pm.theta) * pm.r;
        }
        it.pGeo.attributes.position.needsUpdate = true;
      } else if (it.type === 'ring') {
        const ease = 1 - Math.pow(1 - k, 2.2);
        it.group.scale.setScalar(1 + ease * it.targetRadius);
        it.mat.opacity = 0.80 * (1 - k);
      } else if (it.type === 'debris') {
        for (const ch of it.chunks) {
          ch.vy -= 18 * safeRaw;
          ch.mesh.position.x += ch.vx * safeRaw;
          ch.mesh.position.y = Math.max(0.05, ch.mesh.position.y + ch.vy * safeRaw);
          ch.mesh.position.z += ch.vz * safeRaw;
          ch.mesh.rotation.x += 8 * safeRaw;
          ch.mesh.rotation.z += 6 * safeRaw;
        }
        it.mat.transparent = true;
        it.mat.opacity = 1 - k;
      }
    }
  }

  clear() {
    for (const it of this.instances) {
      this._disposeInstance(it);
    }
    this.instances.length = 0;
  }
}

export const rasenganFX = new RasenganFX();