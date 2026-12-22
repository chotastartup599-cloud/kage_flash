// KAGE FLASH — Zero-Whiteout Ground Chakra Seal + Swirling Fresnel Rasengan Shader
// Implements exact Ground Chakra Seal (Y=0.02, counter-rotating cyan & gold rune rings)
// and capped-luminance Fresnel Rasengan (emissive <= 1.25, 3 tilted TorusGeometry wind rings)
// + translucent 4.5m / 3.0m shockwave ring detonation (never washes out screen).

import * as THREE from 'three';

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
  void main() {
    vec2 p = uv0 - 0.5;
    float r = length(p);
    float a = atan(p.y, p.x);
    float ring = abs(fract(r * 18.0 - charge * 0.12) - 0.5);
    float rune = abs(sin(a * 16.0 + time * 2.0));
    float glow = exp(-ring * 65.0) * rune;
    float edge = smoothstep(0.49, 0.35, r);
    vec3 col = mix(vec3(0.0, 0.8, 1.0), vec3(1.0, 0.65, 0.08), step(0.5, sin(a * 8.0 + time)));
    float alpha = glow * edge * charge;
    gl_FragColor = vec4(col * min(alpha * 1.2, 1.2), alpha);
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
  void main() {
    float f = pow(1.0 - max(dot(normalize(N), normalize(V)), 0.0), 2.0);
    float swirl = sin(U.x * 55.0 + U.y * 35.0 + time * 5.0);
    vec3 c = mix(vec3(0.01, 0.25, 0.9), vec3(0.1, 0.8, 1.0), f + swirl * 0.08);
    gl_FragColor = vec4(c * min(1.0 + f * 0.25, 1.25), 1.0);
  }
`;

export function createChakraSeal(scene) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      time: { value: 0 },
      charge: { value: 0 }
    },
    vertexShader: SEAL_VERT,
    fragmentShader: SEAL_FRAG
  });

  const seal = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 3.8), mat);
  seal.rotation.x = -Math.PI / 2;
  seal.position.y = 0.02;
  scene.add(seal);

  const ballMat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: BALL_VERT,
    fragmentShader: BALL_FRAG
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.32, 32, 32), ballMat);

  const rings = Array.from({ length: 3 }, (_, i) => {
    const m = new THREE.Mesh(
      new THREE.TorusGeometry(0.39 + i * 0.035, 0.012, 8, 64),
      new THREE.MeshBasicMaterial({
        color: 0x35bfff,
        transparent: true,
        opacity: 0.78
      })
    );
    m.rotation.set(i * 0.8, i * 0.65, 0);
    ball.add(m);
    return m;
  });
  scene.add(ball);

  return {
    seal,
    ball,
    mat,
    ballMat,
    rings,
    update(t, c, pos) {
      mat.uniforms.time.value = t;
      mat.uniforms.charge.value = c;
      seal.scale.setScalar(0.8 + c * 0.2);
      if (pos) ball.position.copy(pos);
      ballMat.uniforms.time.value = t;
      rings.forEach((r, i) => {
        r.rotation.z = t * (i % 2 ? 2.5 : -2.5);
      });
    },
    dispose() {
      scene.remove(seal);
      scene.remove(ball);
      seal.geometry.dispose();
      mat.dispose();
      ball.geometry.dispose();
      ballMat.dispose();
      rings.forEach((r) => {
        r.geometry.dispose();
        r.material.dispose();
      });
    }
  };
}

export class RasenganFX {
  constructor() {
    this.scene = null;
    this.instances = [];
    this._geo = null;
    this._sealGeo = null;
    this._ringGeo = null;
    this._tmpVec = new THREE.Vector3();
    this._initialized = false;
  }

  init(scene) {
    if (this._initialized) return;
    this._initialized = true;
    this.scene = scene;
    this._geo = new THREE.SphereGeometry(0.38, 32, 24);
    this._sealGeo = new THREE.PlaneGeometry(3.8, 3.8);
    this._ringGeo = new THREE.TorusGeometry(0.46, 0.014, 8, 48);
  }

  spawnGroundSeal({ position, duration = 1.2 }) {
    if (!this.scene || !this._sealGeo) return null;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        time: { value: 0 },
        charge: { value: 0.05 }
      },
      vertexShader: SEAL_VERT,
      fragmentShader: SEAL_FRAG
    });
    const seal = new THREE.Mesh(this._sealGeo, mat);
    seal.rotation.x = -Math.PI / 2;
    seal.position.set(position?.x || 0, 0.02, position?.z || 0);
    this.scene.add(seal);

    const inst = {
      type: 'seal',
      group: seal,
      mat,
      age: 0,
      duration,
      charge: 0
    };
    this.instances.push(inst);
    return inst;
  }

  spawn({ position, anchor = null, scale = 1.0, duration = 1.0 }) {
    if (!this.scene || !this._geo) return null;
    const group = new THREE.Group();
    if (position) group.position.copy(position);

    const ballMat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: BALL_VERT,
      fragmentShader: BALL_FRAG
    });
    const sphere = new THREE.Mesh(this._geo, ballMat);
    group.add(sphere);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x35bfff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false
    });
    const rings = [];
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(this._ringGeo, ringMat);
      r.scale.setScalar(1.0 + i * 0.14);
      r.rotation.set(i * 0.85, i * 0.65, 0);
      group.add(r);
      rings.push(r);
    }

    group.scale.setScalar(scale * 0.25);
    this.scene.add(group);

    const inst = {
      type: 'sphere',
      group,
      anchor,
      sphere,
      mat: ballMat,
      ringMat,
      rings,
      age: 0,
      duration,
      targetScale: scale
    };
    this.instances.push(inst);
    return inst;
  }

  burstImpact({ position, color = 0x35bfff, radius = 4.5 }) {
    if (!this.scene) return;

    // Translucent cyan-white shockwave ring (zero whiteout!)
    const ringGeo = new THREE.RingGeometry(0.45, 0.78, 40);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.copy(position).setY(0.05);
    this.scene.add(ring);
    this.instances.push({
      type: 'ring',
      group: ring,
      mat: ringMat,
      geo: ringGeo,
      age: 0,
      duration: 0.48,
      targetRadius: radius * 1.25
    });

    // Translucent vertical torus shock-ring at impact center
    const blastGeo = new THREE.TorusGeometry(0.5, 0.032, 8, 36);
    const blastMat = new THREE.MeshBasicMaterial({
      color: 0xb8f0ff,
      transparent: true,
      opacity: 0.65,
      depthWrite: false
    });
    const blast = new THREE.Mesh(blastGeo, blastMat);
    blast.position.copy(position);
    this.scene.add(blast);
    this.instances.push({
      type: 'ring',
      group: blast,
      mat: blastMat,
      geo: blastGeo,
      age: 0,
      duration: 0.36,
      targetRadius: radius * 0.9
    });
  }

  update(dt) {
    for (let i = this.instances.length - 1; i >= 0; i--) {
      const it = this.instances[i];
      it.age += dt;
      const k = Math.min(1, it.age / it.duration);
      if (k >= 1) {
        this.scene?.remove(it.group);
        it.mat?.dispose?.();
        it.ringMat?.dispose?.();
        it.geo?.dispose?.();
        this.instances.splice(i, 1);
        continue;
      }

      if (it.type === 'seal') {
        const c = k < 0.7 ? Math.min(1, k / 0.35) : Math.max(0, (1 - k) / 0.3);
        it.mat.uniforms.time.value = it.age * 2.5;
        it.mat.uniforms.charge.value = c;
        it.group.scale.setScalar(0.8 + c * 0.2);
      } else if (it.type === 'sphere') {
        if (it.anchor) {
          it.anchor.getWorldPosition(this._tmpVec);
          it.group.position.copy(this._tmpVec);
        }
        const grow = Math.min(1, it.age / 0.26);
        const s = it.targetScale * (0.25 + 0.75 * (1 - Math.pow(1 - grow, 3)));
        it.group.scale.setScalar(s);

        if (it.mat?.uniforms) {
          it.mat.uniforms.time.value = it.age * 4.0;
        }
        for (let r = 0; r < it.rings.length; r++) {
          it.rings[r].rotation.z += dt * (r % 2 ? 14 : -14);
        }
      } else if (it.type === 'ring') {
        const ease = 1 - Math.pow(1 - k, 2);
        it.group.scale.setScalar(1 + ease * it.targetRadius);
        it.mat.opacity = 0.72 * (1 - k);
      }
    }
  }

  clear() {
    for (const it of this.instances) {
      this.scene?.remove(it.group);
      it.mat?.dispose?.();
      it.ringMat?.dispose?.();
      it.geo?.dispose?.();
    }
    this.instances.length = 0;
  }
}

export const rasenganFX = new RasenganFX();