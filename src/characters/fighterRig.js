// KAGE FLASH — Console-Quality Minato x Shadow Fight 2 Silhouette Rig
// Custom GLSL Fresnel Rim-Light Shader (#04060a jet-black interior + glowing rim outline)
// with full Three.js SkinnedMesh bone deformation support.
// Features: 5-segment flowing Hokage battle cloak with glowing red-orange flame hem,
// spiky Minato hair + glowing eyes on mixamorigHead, curved Energy Katana on mixamorigRightHand,
// glowing hand/foot energy orbs & trails (mixamorigRightHand / mixamorigRightFoot),
// and translucent speed-ghost afterimages on dashes/teleports.

import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

import { CONST } from '../core/constants.js';
import { FORM_STATS } from '../config/formStats.js';

const MODEL_PATHS = {
  base: '/models/fighter.fbx',
  anims: {
    idle: '/models/idle.fbx',
    run: '/models/run.fbx',
    punch: '/models/punch.fbx',
    kick_high: '/models/kick_high.fbx',
    kick_low: '/models/kick_low.fbx',
    slash: '/models/slash.fbx',
    block: '/models/block.fbx',
    hit: '/models/hit.fbx'
  }
};

let _sharedFBXPromise = null;
let _sharedFBXData = null;

async function _fetchFBXSafe(loader, url) {
  try {
    const res = await fetch(url);
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || ct.includes('text/html')) return null;
    const buffer = await res.arrayBuffer();
    return loader.parse(buffer, '/models/');
  } catch {
    return null;
  }
}

function _stripRootDriftAndNormalizeClip(clip, name) {
  if (!clip) return null;
  const cloned = clip.clone();
  cloned.name = name;
  for (const track of cloned.tracks) {
    track.name = track.name.replace(/mixamorig:/g, 'mixamorig');
    if (/Hips\.position$/i.test(track.name)) {
      const vals = track.values;
      for (let i = 0; i < vals.length; i += 3) {
        vals[i] = 0;
        vals[i + 2] = 0;
      }
    }
  }
  return cloned;
}

export function loadSharedMixamoAssets() {
  if (_sharedFBXData) return Promise.resolve(_sharedFBXData);
  if (_sharedFBXPromise) return _sharedFBXPromise;

  _sharedFBXPromise = (async () => {
    const loader = new FBXLoader();
    const base = await _fetchFBXSafe(loader, MODEL_PATHS.base);
    if (!base) return null;

    base.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(base);
    const size = new THREE.Vector3();
    box.getSize(size);
    const normScale = size.y > 0.01 ? 1.85 / size.y : 0.01;
    base.scale.setScalar(normScale);

    base.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(base);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);
    base.position.set(-center.x, -scaledBox.min.y, -center.z);

    base.traverse((obj) => {
      if (obj.name && obj.name.includes('mixamorig:')) {
        obj.name = obj.name.replace(/mixamorig:/g, 'mixamorig');
      }
    });

    const entries = Object.entries(MODEL_PATHS.anims);
    const animResults = await Promise.all(
      entries.map(async ([clipName, url]) => {
        const fbxAnim = await _fetchFBXSafe(loader, url);
        const rawClip = fbxAnim?.animations?.[0] || null;
        return [clipName, _stripRootDriftAndNormalizeClip(rawClip, clipName)];
      })
    );

    const clips = {};
    for (const [clipName, clip] of animResults) {
      if (clip) clips[clipName] = clip;
    }

    _sharedFBXData = { base, clips, normScale };
    return _sharedFBXData;
  })();

  return _sharedFBXPromise;
}

function findBone(root, ...candidates) {
  let found = null;
  const lowered = candidates.map((c) => c.toLowerCase());
  root.traverse((obj) => {
    if (found) return;
    const n = (obj.name || '').replace(/mixamorig:/gi, 'mixamorig').toLowerCase();
    for (const target of lowered) {
      if (n === target || n.endsWith(target)) {
        found = obj;
        return;
      }
    }
  });
  return found;
}

// Custom GLSL Fresnel Rim-Light Shader supporting SkinnedMesh bone deformation
function createSilhouetteShaderMaterial(rimColorHex = 0x00e5ff) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uRimColor: { value: new THREE.Color(rimColorHex) },
      uRimPower: { value: 2.8 },
      uRimStrength: { value: 1.6 },
      uBaseColor: { value: new THREE.Color(0x04060a) }
    },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      varying vec3 vNormalView;
      varying vec3 vViewPosition;
      void main() {
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        vNormalView = normalize(transformedNormal);
        vViewPosition = -mvPosition.xyz;
      }
    `,
    fragmentShader: `
      uniform vec3 uRimColor;
      uniform float uRimPower;
      uniform float uRimStrength;
      uniform vec3 uBaseColor;
      varying vec3 vNormalView;
      varying vec3 vViewPosition;
      void main() {
        vec3 viewDir = normalize(vViewPosition);
        float fresnel = pow(1.0 - max(dot(viewDir, normalize(vNormalView)), 0.0), uRimPower);
        vec3 finalColor = mix(uBaseColor, uRimColor * uRimStrength, fresnel);
        gl_FragColor = vec4(finalColor, 1.0);
      }
    `
  });
}

// Lightweight ribbon streak attached to kicking foot / punching hands
class LimbEnergyTrail {
  constructor(anchorObj, colorHex, maxPts = 12) {
    this.anchor = anchorObj;
    this.maxPts = maxPts;
    this.points = [];
    this.positions = new Float32Array(maxPts * 6);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(2.4),
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this._tmp = new THREE.Vector3();
    this._last = new THREE.Vector3();
    this._hasLast = false;
  }

  setColor(hex) {
    this.mat.color.setHex(hex).multiplyScalar(2.4);
  }

  update(scene) {
    if (!this.anchor || !scene) return;
    if (!this.mesh.parent) scene.add(this.mesh);
    this.anchor.getWorldPosition(this._tmp);

    if (!this._hasLast) {
      this._last.copy(this._tmp);
      this._hasLast = true;
    }

    const moved = this._tmp.distanceTo(this._last);
    this._last.copy(this._tmp);

    // Push current sample
    this.points.unshift({ pos: this._tmp.clone(), width: moved > 0.025 ? 0.09 : 0.02 });
    if (this.points.length > this.maxPts) this.points.pop();

    const arr = this.positions;
    const count = this.points.length;
    for (let i = 0; i < this.maxPts; i++) {
      const idx = Math.min(i, Math.max(0, count - 1));
      const p = count ? this.points[idx] : { pos: this._tmp, width: 0 };
      const taper = (1 - i / this.maxPts) * p.width;
      const base = i * 6;
      arr[base] = p.pos.x;
      arr[base + 1] = p.pos.y + taper;
      arr[base + 2] = p.pos.z;
      arr[base + 3] = p.pos.x;
      arr[base + 4] = p.pos.y - taper;
      arr[base + 5] = p.pos.z;
    }
    this.geo.attributes.position.needsUpdate = true;
  }

  dispose() {
    this.mesh.parent?.remove(this.mesh);
    this.geo.dispose();
    this.mat.dispose();
  }
}

export class FighterRig {
  constructor(opts = {}) {
    const isEnemy = opts.isEnemy !== undefined ? !!opts.isEnemy : opts.isPlayer === false;
    this.isPlayer = !isEnemy;
    this.isEnemy = isEnemy;
    this.archetype = opts.archetype || (this.isPlayer ? 'minato' : 'ronin');

    this.accentHex = this.isPlayer
      ? (CONST.COLORS?.PLAYER_ACCENT ?? 0x00e5ff)
      : (CONST.COLORS?.ENEMY_ACCENT ?? 0xff3b5c);
    const initColor = opts.elementColor ?? (this.isPlayer ? 0x00e5ff : 0xff3b5c);
    this.elementHex = initColor;
    this.elementColor = new THREE.Color(initColor);
    this.formId = 'basic';

    this.root = new THREE.Group();
    this.root.name = 'FighterRig';
    this.modelGroup = new THREE.Group();
    this.root.add(this.modelGroup);

    this.modelGroup.rotation.y = this.isPlayer ? Math.PI * 0.5 : Math.PI;

    this.materials = this._createMaterials();
    this.parts = {
      cloakPanels: [],
      scarfPanels: [],
      auraLight: new THREE.PointLight(this.elementColor, 1.3, 3.6, 2)
    };

    this.proceduralGroup = new THREE.Group();
    this.proceduralGroup.visible = false; // <-- Bas yeh 1 line add karo!
    this.modelGroup.add(this.proceduralGroup);

    this.fbxReady = false;
    this.fbxRoot = null;
    this.fbxMixer = null;
    this.fbxClips = {};
    this._onFBXReadyCallbacks = [];

    this._boneAnchors = {};
    this._limbTrails = [];
    this._afterimages = [];
    this._afterimageCooldown = 0;

    this.weaponGroup = null;
    this.twinBladeGroup = null;
    this.kunaiAnchor = null;
    this.auraGroup = null;
    this.cloakMesh = null;
    this.floatingOrbs = [];
    this.headbandTails = [];
    this._enemyParts = {};

    this._lastWorldPos = new THREE.Vector3();
    this._hasLastPos = false;
    this._flowVel = 0;
    this._clock = 0;

    this._buildSkeletonAndBody();
    if (this.isPlayer) {
      this._buildMinatoDetails(this.parts.torso, this.parts.head, this.parts.rightArm.hand, this.parts.leftArm.hand);
    } else {
      this._buildRoninDetails(this.archetype);
    }
    this._buildAura();

    this.modelGroup.add(this.parts.auraLight);
    this.parts.auraLight.position.set(0, 1.18, 0.35);

    this.setElementColor(this.elementHex);
    this._initMixamoFBX();
  }

  onFBXReady(cb) {
    if (this.fbxReady) cb(this);
    else this._onFBXReadyCallbacks.push(cb);
  }

  async _initMixamoFBX() {
    const data = await loadSharedMixamoAssets();
    if (!data || !data.base) return;

    const cloneFn = SkeletonUtils.clone || SkeletonUtils.default?.clone;
    if (typeof cloneFn !== 'function') return;

    const fbxClone = cloneFn(data.base);
    fbxClone.updateMatrixWorld(true);

    // Apply custom GLSL Fresnel Rim-Light Shader (#04060a jet-black silhouette)
    fbxClone.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        child.frustumCulled = false;
        child.material = this.materials.silhouetteShader;
      }
    });

    this.modelGroup.add(fbxClone);
    this.fbxRoot = fbxClone;
    this.fbxClips = data.clips;
    this.fbxMixer = new THREE.AnimationMixer(fbxClone);

    fbxClone.updateMatrixWorld(true);
    const headBone = findBone(fbxClone, 'mixamorigHead', 'Head');
    const rightHandBone = findBone(fbxClone, 'mixamorigRightHand', 'RightHand');
    const leftHandBone = findBone(fbxClone, 'mixamorigLeftHand', 'LeftHand');
    const rightFootBone = findBone(fbxClone, 'mixamorigRightFoot', 'RightFoot');
    const spine2Bone = findBone(fbxClone, 'mixamorigSpine2', 'Spine2', 'mixamorigNeck', 'Neck');
    const hipsBone = findBone(fbxClone, 'mixamorigHips', 'Hips');

    this._boneAnchors = { headBone, rightHandBone, leftHandBone, rightFootBone, spine2Bone, hipsBone };

    const getInvScale = (bone) => {
      if (!bone) return 1;
      const ws = new THREE.Vector3();
      bone.getWorldScale(ws);
      return ws.y > 0.0001 ? 1 / ws.y : 1;
    };

    // 1. Head: Glowing Anime Eyes + Layered Spiky Hair Silhouette
    if (headBone) {
      const inv = getInvScale(headBone);
      const headRig = new THREE.Group();
      headRig.scale.setScalar(inv);
      headBone.add(headRig);

      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.018, 0.025), this.materials.eyeGlow);
        eye.position.set(side * 0.043, 0.085, 0.118);
        eye.rotation.z = -side * 0.16;
        eye.rotation.y = side * 0.18;
        headRig.add(eye);
      }

      if (this.isPlayer) {
        const hairCap = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), this.materials.hairDark);
        hairCap.scale.set(0.125, 0.088, 0.116);
        hairCap.position.set(0, 0.165, -0.01);
        headRig.add(hairCap);

        const spikes = [
          [[-0.08, 0.20, 0.01], [-0.82, 0.58, 0.1], 0.19],
          [[-0.025, 0.225, 0.015], [-0.22, 1.0, 0.1], 0.21],
          [[0.035, 0.225, 0.015], [0.28, 0.98, 0.1], 0.21],
          [[0.085, 0.195, 0.01], [0.82, 0.58, 0.1], 0.19],
          [[-0.095, 0.155, -0.05], [-0.95, 0.2, -0.15], 0.17],
          [[0.095, 0.155, -0.05], [0.95, 0.2, -0.15], 0.17],
          [[0, 0.21, -0.075], [0, 0.85, -0.55], 0.20],
          [[-0.11, 0.055, 0.082], [-0.15, -1.0, 0.24], 0.16],
          [[0.11, 0.055, 0.082], [0.15, -1.0, 0.24], 0.16]
        ];
        spikes.forEach(([pos, dir, h]) => {
          const sp = new THREE.Mesh(new THREE.ConeGeometry(0.054, h, 7), this.materials.hairDark);
          sp.position.set(pos[0], pos[1], pos[2]);
          sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir).normalize());
          headRig.add(sp);
        });
      } else if (this.archetype !== 'boss') {
        const kasa = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.15, 22), this.materials.cloth);
        kasa.position.set(0, 0.22, 0);
        headRig.add(kasa);
      }
    }

    // 2. Right Hand: Curved Energy Katana + Elemental Aura Orb & Trail
    if (rightHandBone) {
      const inv = getInvScale(rightHandBone);
      const handRig = new THREE.Group();
      handRig.scale.setScalar(inv);
      handRig.rotation.set(Math.PI * 0.5, 0, -Math.PI * 0.1);
      rightHandBone.add(handRig);

      const katana = this._buildKatana(0.92, true);
      handRig.add(katana);
      this.weaponGroup = katana;
      this.parts.sword = katana;

      const rOrb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), this.materials.eyeGlow);
      rOrb.position.set(0, 0.02, 0.04);
      handRig.add(rOrb);
      this._limbTrails.push(new LimbEnergyTrail(rOrb, this.elementHex, 12));
    }

    // 3. Left Hand: Hiraishin Kunai + Aura Orb & Trail
    if (leftHandBone) {
      const inv = getInvScale(leftHandBone);
      const leftRig = new THREE.Group();
      leftRig.scale.setScalar(inv);
      leftRig.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.1);
      leftHandBone.add(leftRig);

      if (this.isPlayer) {
        const kunai = this._buildHiraishinKunai();
        leftRig.add(kunai);
        this.leftKunai = kunai;

        const twin = this._buildKatana(0.82, true);
        twin.visible = this.formId === 'ultimate';
        leftRig.add(twin);
        this.twinBladeGroup = twin;
      } else {
        const twin = this._buildKatana(0.74, true);
        leftRig.add(twin);
        this.twinBladeGroup = twin;
      }

      const lOrb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), this.materials.eyeGlow);
      leftRig.add(lOrb);
      this._limbTrails.push(new LimbEnergyTrail(lOrb, this.elementHex, 10));
    }

    // 4. Right Foot (mixamorigRightFoot): Elemental Kick Energy Orb & Streak Trail
    if (rightFootBone) {
      const inv = getInvScale(rightFootBone);
      const footRig = new THREE.Group();
      footRig.scale.setScalar(inv);
      rightFootBone.add(footRig);

      const footOrb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), this.materials.eyeGlow);
      footOrb.position.set(0, 0, 0.08);
      footRig.add(footOrb);
      this._limbTrails.push(new LimbEnergyTrail(footOrb, this.elementHex, 14));
    }

    // 5. Spine2 (mixamorigSpine2): 5-Segment Flowing Hokage Battle Cloak with Flame-Hem Trim
    if (spine2Bone) {
      const inv = getInvScale(spine2Bone);
      const spineRig = new THREE.Group();
      spineRig.scale.setScalar(inv);
      spine2Bone.add(spineRig);

      if (this.isPlayer) {
        this.parts.cloakPanels = [];
        this.parts.scarfPanels = [];
        this._buildSpringCloak(spineRig, [0, 0.14, -0.10]);
        const collar = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), this.materials.cloak);
        collar.scale.set(0.23, 0.075, 0.105);
        collar.position.set(0, 0.16, -0.08);
        spineRig.add(collar);
      } else {
        this.parts.cloakPanels = [];
        this._buildRoninFlowMantle(spineRig);
      }
    }

    this.proceduralGroup.visible = false;
    this.fbxReady = true;

    for (const cb of this._onFBXReadyCallbacks) cb(this);
    this._onFBXReadyCallbacks.length = 0;
  }

  _createMaterials() {
    const silhouetteShader = createSilhouetteShaderMaterial(this.elementHex);

    const cloth = new THREE.MeshStandardMaterial({
      color: 0x07090e,
      roughness: 0.9,
      metalness: 0.04
    });

    const metal = new THREE.MeshStandardMaterial({
      color: 0x202633,
      metalness: 0.78,
      roughness: 0.34
    });

    const eyeGlow = new THREE.MeshBasicMaterial({
      color: this.elementColor.clone().multiplyScalar(2.8)
    });

    const glow = new THREE.MeshStandardMaterial({
      color: this.elementColor,
      emissive: this.elementColor,
      emissiveIntensity: 3.0,
      metalness: 0.35,
      roughness: 0.2
    });

    const cloak = new THREE.MeshStandardMaterial({
      color: 0xdce6ee,
      roughness: 0.82,
      metalness: 0.05,
      side: THREE.DoubleSide
    });

    // Glowing red-orange flame hem trim
    const flame = new THREE.MeshStandardMaterial({
      color: 0xd91c2b,
      emissive: 0xff4d00,
      emissiveIntensity: 1.35,
      roughness: 0.65,
      side: THREE.DoubleSide
    });

    const hairDark = new THREE.MeshStandardMaterial({
      color: 0x04060a,
      roughness: 0.92
    });

    return {
      body: silhouetteShader,
      silhouette: silhouetteShader,
      silhouetteShader,
      cloth,
      metal,
      eyeGlow,
      glow,
      cloak,
      flame,
      hairDark
    };
  }

  _mesh(geometry, material, parent, name, pos = [0, 0, 0]) {
    const obj = new THREE.Mesh(geometry, material);
    obj.name = name;
    obj.position.set(pos[0], pos[1], pos[2]);
    obj.castShadow = true;
    obj.receiveShadow = true;
    parent.add(obj);
    return obj;
  }

  _sphere(parent, name, pos, scale, mat = this.materials.silhouetteShader) {
    const obj = this._mesh(new THREE.SphereGeometry(1, 18, 12), mat, parent, name, pos);
    obj.scale.set(scale[0], scale[1], scale[2]);
    return obj;
  }

  _capsuleBetween(parent, name, start, end, radius, mat = this.materials.silhouetteShader) {
    const a = new THREE.Vector3(start[0], start[1], start[2]);
    const b = new THREE.Vector3(end[0], end[1], end[2]);
    const delta = new THREE.Vector3().subVectors(b, a);
    const len = Math.max(0.002, delta.length() - radius * 1.1);
    const geo = new THREE.CapsuleGeometry(radius, len, 6, 14);
    const obj = this._mesh(geo, mat, parent, name, a.clone().add(b).multiplyScalar(0.5).toArray());
    obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    return obj;
  }

  _buildSkeletonAndBody() {
    const m = this.materials;
    const pelvis = new THREE.Group();
    pelvis.position.set(0, 0.91, 0);
    this.proceduralGroup.add(pelvis);
    this.parts.pelvis = pelvis;
    this.parts.hips = pelvis;

    this._sphere(pelvis, 'PelvisCore', [0, 0, 0], [0.195, 0.145, 0.12]);

    const torso = new THREE.Group();
    torso.position.set(0, 0.23, 0);
    pelvis.add(torso);
    this.parts.torso = torso;

    const chestPoints = [
      [0.105, -0.24], [0.145, -0.18], [0.18, -0.08], [0.21, 0.03],
      [0.225, 0.12], [0.185, 0.21], [0.125, 0.25], [0.075, 0.265]
    ].map(([r, y]) => new THREE.Vector2(r, y));

    const chestMesh = this._mesh(new THREE.LatheGeometry(chestPoints, 24), m.silhouetteShader, torso, 'AthleticTorso');
    chestMesh.scale.set(1.04, 1.0, 0.78);

    const head = new THREE.Group();
    head.position.set(0, 0.38, 0);
    torso.add(head);
    this.parts.head = head;

    this._capsuleBetween(head, 'Neck', [0, -0.13, 0], [0, -0.01, 0], 0.064);
    this._sphere(head, 'Skull', [0, 0.065, 0], [0.11, 0.145, 0.105]);

    for (const side of [-1, 1]) {
      const eye = this._mesh(
        new THREE.BoxGeometry(0.05, 0.017, 0.02),
        m.eyeGlow,
        head,
        `Eye_${side < 0 ? 'L' : 'R'}`,
        [side * 0.045, 0.085, 0.098]
      );
      eye.rotation.z = -side * 0.16;
      eye.rotation.y = side * 0.2;
    }

    const buildArm = (side) => {
      const s = side < 0 ? 'L' : 'R';
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.245, 0.19, 0);
      torso.add(shoulder);
      this._sphere(shoulder, `ShoulderCap_${s}`, [0, 0, 0], [0.09, 0.095, 0.09]);
      this._capsuleBetween(shoulder, `UpperArm_${s}`, [0, -0.01, 0], [0, -0.26, 0], 0.066);
      this._sphere(shoulder, `ElbowJoint_${s}`, [0, -0.26, 0], [0.066, 0.068, 0.066]);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.26, 0);
      shoulder.add(elbow);
      this._capsuleBetween(elbow, `Forearm_${s}`, [0, 0.01, 0], [0, -0.25, 0], 0.052);
      const hand = new THREE.Group();
      hand.position.set(0, -0.26, 0);
      elbow.add(hand);
      this._sphere(hand, `Hand_${s}`, [0, -0.02, 0.012], [0.048, 0.062, 0.045]);
      return { shoulder, elbow, hand };
    };
    this.parts.leftArm = buildArm(-1);
    this.parts.rightArm = buildArm(1);
    this.parts.armL = this.parts.leftArm.shoulder;
    this.parts.armR = this.parts.rightArm.shoulder;
    this.parts.forearmL = this.parts.leftArm.elbow;
    this.parts.forearmR = this.parts.rightArm.elbow;

    const buildLeg = (side) => {
      const s = side < 0 ? 'L' : 'R';
      const hip = new THREE.Group();
      hip.position.set(side * 0.11, -0.04, 0);
      pelvis.add(hip);
      this._sphere(hip, `HipSocket_${s}`, [0, 0, 0], [0.092, 0.10, 0.092]);
      this._capsuleBetween(hip, `Thigh_${s}`, [0, 0, 0], [0, -0.42, 0], 0.086);
      this._sphere(hip, `KneeJoint_${s}`, [0, -0.42, 0], [0.075, 0.078, 0.074]);

      const knee = new THREE.Group();
      knee.position.set(0, -0.42, 0);
      hip.add(knee);
      this._capsuleBetween(knee, `Calf_${s}`, [0, 0.02, 0], [0, -0.41, 0], 0.064);
      const foot = this._sphere(knee, `Foot_${s}`, [0, -0.435, 0.058], [0.072, 0.044, 0.12]);
      return { hip, knee, foot };
    };
    this.parts.leftLeg = buildLeg(-1);
    this.parts.rightLeg = buildLeg(1);
    this.parts.legL = this.parts.leftLeg.hip;
    this.parts.legR = this.parts.rightLeg.hip;
    this.parts.shinL = this.parts.leftLeg.knee;
    this.parts.shinR = this.parts.rightLeg.knee;
  }

  _buildMinatoDetails(torso, head, rightHand, leftHand) {
    const m = this.materials;
    this._sphere(head, 'HairCap', [0, 0.165, -0.012], [0.124, 0.09, 0.114], m.hairDark);
    const spikes = [
      [[-0.075, 0.205, 0.005], [-0.8, 0.55, 0.08], 0.18],
      [[-0.025, 0.225, 0.005], [-0.25, 0.96, 0.04], 0.19],
      [[0.035, 0.225, 0.005], [0.30, 0.95, 0.04], 0.19],
      [[0.09, 0.195, 0.0], [0.82, 0.55, 0.08], 0.17],
      [[0, 0.215, -0.065], [0.02, 0.95, -0.35], 0.18]
    ];
    spikes.forEach(([pos, dir, length], idx) => {
      const cone = this._mesh(new THREE.ConeGeometry(0.054, length, 8), m.hairDark, head, `HairSpike_${idx}`, pos);
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir).normalize());
    });

    this._buildSpringCloak(torso, [0, 0.22, -0.11]);
    this._sphere(torso, 'CloakCollar', [0, 0.23, -0.09], [0.23, 0.075, 0.10], m.cloak);

    this.weaponGroup = this._buildKatana(0.88, true);
    this.weaponGroup.position.set(0, -0.02, 0.02);
    this.weaponGroup.rotation.x = Math.PI * 0.5;
    rightHand.add(this.weaponGroup);
    this.parts.sword = this.weaponGroup;

    this.twinBladeGroup = this._buildKatana(0.78, true);
    this.twinBladeGroup.position.set(0, -0.02, 0.02);
    this.twinBladeGroup.rotation.x = Math.PI * 0.5;
    leftHand.add(this.twinBladeGroup);
    this.twinBladeGroup.visible = false;

    this.kunaiAnchor = new THREE.Group();
    this.kunaiAnchor.position.set(-0.19, 0.01, 0.08);
    this.kunaiAnchor.rotation.set(0.55, 0, -0.3);
    this.parts.pelvis.add(this.kunaiAnchor);
    this.kunaiAnchor.add(this._buildHiraishinKunai());

    this.leftKunai = this._buildHiraishinKunai();
    this.leftKunai.position.set(0, -0.02, 0.02);
    this.leftKunai.rotation.x = Math.PI * 0.5;
    leftHand.add(this.leftKunai);
  }

  _makeClothPanel(name, width, length, material, index, total, isScarf = false) {
    const rows = isScarf ? 9 : 8;
    const cols = isScarf ? 3 : 5;
    const positions = [];
    const indices = [];

    const center = total === 1 ? 0 : (index - (total - 1) / 2) / ((total - 1) / 2);
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      for (let c = 0; c <= cols; c++) {
        const u = c / cols - 0.5;
        const taper = isScarf ? 1 : 1 - 0.16 * v;
        positions.push(
          center * (isScarf ? 0.0 : 0.13) + u * width * taper,
          -v * length,
          -0.012 - 0.03 * Math.sin(v * Math.PI)
        );
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * (cols + 1) + c;
        const b = a + cols + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.base = new Float32Array(positions);
    mesh.userData.rows = rows;
    mesh.userData.cols = cols;
    mesh.userData.phase = index * 0.63;
    mesh.userData.isScarf = isScarf;
    mesh.userData.offsets = new Float32Array((rows + 1) * (cols + 1));
    mesh.userData.velocities = new Float32Array((rows + 1) * (cols + 1));
    return mesh;
  }

  _buildSpringCloak(parent, offset = [0, 0.22, -0.11]) {
    const cloakRoot = new THREE.Group();
    cloakRoot.name = 'HokageCloakRoot';
    cloakRoot.position.set(offset[0], offset[1], offset[2]);
    parent.add(cloakRoot);
    this.parts.cloakRoot = cloakRoot;
    this.cloakMesh = cloakRoot;

    const count = 5;
    for (let i = 0; i < count; i++) {
      const panel = this._makeClothPanel(`CloakPanel_${i}`, 0.36, 0.74, this.materials.cloak, i, count);
      cloakRoot.add(panel);
      this.parts.cloakPanels.push(panel);

      const hem = new THREE.Group();
      hem.name = `FlameHem_${i}`;
      const center = (i - 2) / 2;
      for (let j = 0; j < 4; j++) {
        const tongue = this._mesh(
          new THREE.ConeGeometry(0.028, 0.11 + (j % 2) * 0.03, 6),
          this.materials.flame,
          hem,
          `HemFlame_${i}_${j}`,
          [center * 0.13 + (j - 1.5) * 0.072, -0.70, 0.012]
        );
        tongue.rotation.z = Math.PI;
      }
      cloakRoot.add(hem);
      panel.userData.hem = hem;
    }

    const scarfRoot = new THREE.Group();
    scarfRoot.name = 'TrailingScarfRoot';
    scarfRoot.position.set(offset[0], offset[1] + 0.04, offset[2] - 0.04);
    parent.add(scarfRoot);
    this.parts.scarfRoot = scarfRoot;

    for (let i = 0; i < 2; i++) {
      const scarf = this._makeClothPanel(`ScarfTail_${i}`, 0.12, 0.86, this.materials.cloak, i, 2, true);
      scarf.position.x = (i - 0.5) * 0.07;
      scarf.rotation.z = (i - 0.5) * 0.1;
      scarfRoot.add(scarf);
      this.parts.scarfPanels.push(scarf);
    }
  }

  _buildRoninFlowMantle(parent) {
    const mantleRoot = new THREE.Group();
    mantleRoot.position.set(0, 0.14, -0.10);
    parent.add(mantleRoot);
    this.parts.cloakRoot = mantleRoot;
    this.cloakMesh = mantleRoot;

    const count = 3;
    for (let i = 0; i < count; i++) {
      const panel = this._makeClothPanel(`RoninMantle_${i}`, 0.34, 0.68, this.materials.cloth, i, count);
      mantleRoot.add(panel);
      this.parts.cloakPanels.push(panel);
    }
  }

  _buildKatana(length = 0.88, glowingEdge = true) {
    const g = new THREE.Group();
    this._capsuleBetween(g, 'KatanaGrip', [0, -0.10, 0], [0, 0.09, 0], 0.017, this.materials.metal);
    this._mesh(new THREE.BoxGeometry(0.11, 0.018, 0.024), this.materials.metal, g, 'KatanaGuard', [0, 0.095, 0]);

    // Sleek curved Katana silhouette + glowing energy edge
    const curveSpine = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.10, 0),
      new THREE.Vector3(0, 0.10 + length * 0.52, -0.018),
      new THREE.Vector3(0, 0.10 + length, -0.065)
    ]);
    this._mesh(new THREE.TubeGeometry(curveSpine, 12, 0.014, 6, false), this.materials.hairDark, g, 'KatanaSpine');

    if (glowingEdge) {
      const curveEdge = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.10, 0.012),
        new THREE.Vector3(0, 0.10 + length * 0.52, -0.004),
        new THREE.Vector3(0, 0.10 + length, -0.052)
      ]);
      this._mesh(new THREE.TubeGeometry(curveEdge, 12, 0.009, 6, false), this.materials.glow, g, 'KatanaEdge');
    }
    return g;
  }

  _buildHiraishinKunai() {
    const k = new THREE.Group();
    this._capsuleBetween(k, 'KunaiHandle', [0, -0.08, 0], [0, 0.06, 0], 0.014, this.materials.metal);
    this._capsuleBetween(k, 'KunaiPoint', [0, 0.06, 0], [0, 0.19, 0], 0.013, this.materials.glow);
    for (const s of [-1, 1]) {
      this._capsuleBetween(k, 'KunaiProng', [0, 0.09, 0], [s * 0.048, 0.15, 0], 0.008, this.materials.metal);
    }
    return k;
  }

  _buildRoninDetails(archetype = 'ronin') {
    const m = this.materials;
    const head = this.parts.head;
    const torso = this.parts.torso;

    const hat = this._mesh(new THREE.ConeGeometry(0.36, 0.15, 22), m.cloth, head, 'SamuraiKasa', [0, 0.21, 0]);
    hat.scale.z = 0.88;
    this._enemyParts.kasa = hat;

    for (const side of [-1, 1]) {
      const sh = side < 0 ? this.parts.leftArm.shoulder : this.parts.rightArm.shoulder;
      this._sphere(sh, 'ShoulderPlateTop', [side * 0.03, 0.04, 0], [0.145, 0.065, 0.125], m.metal);
    }

    this.weaponGroup = this._buildKatana(0.76, true);
    this.weaponGroup.position.set(0, -0.02, 0.02);
    this.weaponGroup.rotation.x = Math.PI * 0.5;
    this.parts.rightArm.hand.add(this.weaponGroup);
    this.parts.sword = this.weaponGroup;

    this.twinBladeGroup = this._buildKatana(0.68, true);
    this.twinBladeGroup.position.set(0, -0.02, 0.02);
    this.twinBladeGroup.rotation.x = Math.PI * 0.5;
    this.parts.leftArm.hand.add(this.twinBladeGroup);

    this._buildRoninFlowMantle(torso);
    if (archetype === 'boss') hat.visible = false;
  }

  _buildAura() {
    this.auraGroup = new THREE.Group();
    this.modelGroup.add(this.auraGroup);
    this.auraGroup.visible = false;

    this.auraMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const auraCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 1.95, 14, 1, true), this.auraMat);
    auraCyl.position.y = 0.98;
    this.auraGroup.add(auraCyl);

    for (let i = 0; i < 4; i++) {
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), this.auraMat);
      orb.position.set(Math.cos(i * 1.57) * 0.92, 1.3 + (i % 2) * 0.3, Math.sin(i * 1.57) * 0.92);
      orb.visible = false;
      this.modelGroup.add(orb);
      this.floatingOrbs.push(orb);
    }
  }

  // Spawn brief translucent afterimage speed-ghost during dashes or teleports
  spawnAfterimage(colorHex = null) {
    const parent = this.root.parent;
    if (!parent) return;
    const col = colorHex ?? this.elementHex;

    const ghostGroup = new THREE.Group();
    ghostGroup.position.copy(this.root.position);
    ghostGroup.rotation.copy(this.root.rotation);

    const ghostMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(col).multiplyScalar(1.35),
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    // Core silhouette torso + head + limbs snapshot
    const bodySnap = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.65, 4, 10), ghostMat);
    bodySnap.position.y = 1.15;
    ghostGroup.add(bodySnap);

    const headSnap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), ghostMat);
    headSnap.position.y = 1.72;
    ghostGroup.add(headSnap);

    const legSnap = new THREE.Mesh(new THREE.CapsuleGeometry(0.10, 0.55, 4, 8), ghostMat);
    legSnap.position.set(0, 0.45, 0);
    ghostGroup.add(legSnap);

    parent.add(ghostGroup);
    this._afterimages.push({ group: ghostGroup, mat: ghostMat, life: 0.28, maxLife: 0.28 });
  }

  _simulateCloth(panel, dt, wind, velY = 0) {
    const attr = panel.geometry.getAttribute('position');
    const base = panel.userData.base;
    const rows = panel.userData.rows;
    const cols = panel.userData.cols;
    const offsets = panel.userData.offsets;
    const velocities = panel.userData.velocities;
    const phase = this._clock * (2.4 + wind * 0.65) + panel.userData.phase;

    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      for (let c = 0; c <= cols; c++) {
        const n = r * (cols + 1) + c;
        if (r === 0) {
          offsets[n] = 0;
          velocities[n] = 0;
          continue;
        }
        const u = c / cols - 0.5;
        const desired = Math.sin(phase - v * 2.6 + u * 2.2) * (0.022 + wind * 0.025) * v;
        const accel = (desired - offsets[n]) * 38 - velocities[n] * 8.5;
        velocities[n] += accel * dt;
        offsets[n] += velocities[n] * dt;

        const trailBack = -v * (0.04 + Math.min(1.5, wind * 0.09) * 0.28 - Math.min(0, velY) * 0.14);
        const i = n * 3;
        attr.array[i] = base[i] + offsets[n] * (panel.userData.isScarf ? 0.9 : 0.6);
        attr.array[i + 1] = base[i + 1] + v * Math.min(0.15, wind * 0.022) - Math.abs(offsets[n]) * 0.08;
        attr.array[i + 2] = base[i + 2] + trailBack + offsets[n] * 0.85;
      }
    }
    attr.needsUpdate = true;
    panel.geometry.computeVertexNormals();

    if (panel.userData.hem) {
      panel.userData.hem.position.z = -(0.04 + Math.min(1.5, wind * 0.09) * 0.28);
      panel.userData.hem.position.y = Math.min(0.15, wind * 0.022);
      panel.userData.hem.position.x = Math.sin(phase) * 0.012;
    }
  }

  setFormVisual(formId, elementHex = null) {
    this.formId = formId;
    const form = FORM_STATS[formId] || FORM_STATS.basic;
    if (elementHex !== null) this.elementHex = elementHex;

    const accent = this.isPlayer ? (form.stage >= 3 ? 0xffd166 : this.elementHex) : this.accentHex;
    this.setElementColor(accent);
    this.materials.silhouetteShader.uniforms.uRimStrength.value = form.stage >= 3 ? 2.1 : (form.stage >= 2 ? 1.8 : 1.6);

    this.auraGroup.visible = form.stage >= 2;
    this.auraMat.color.setHex(form.auraColor);
    this.auraMat.opacity = form.stage >= 3 ? 0.32 : 0.16;

    const isUlt = form.stage >= 3;
    if (this.parts.cloakRoot) this.parts.cloakRoot.visible = this.isPlayer || isUlt;
    if (this.materials.cloak) {
      this.materials.cloak.emissive.setHex(isUlt ? 0xffa630 : 0x000000);
      this.materials.cloak.emissiveIntensity = isUlt ? 0.42 : 0.0;
    }
    if (this.twinBladeGroup && this.isPlayer) this.twinBladeGroup.visible = isUlt;
    if (this.leftKunai) this.leftKunai.visible = !isUlt;
    for (const orb of this.floatingOrbs) orb.visible = isUlt;
  }

  setElementColor(hex) {
    this.elementHex = hex;
    if (this.elementColor.setHex && typeof hex === 'number') this.elementColor.setHex(hex);
    else this.elementColor.set(hex);

    this.materials.glow.color.copy(this.elementColor);
    this.materials.glow.emissive.copy(this.elementColor);
    this.materials.eyeGlow.color.copy(this.elementColor).multiplyScalar(2.8);
    this.parts.auraLight.color.copy(this.elementColor);
    this.materials.silhouetteShader.uniforms.uRimColor.value.copy(this.elementColor);

    for (const trail of this._limbTrails) trail.setColor(this.elementHex);
    return this;
  }

  flashHit(hex = 0xff2a4c) {
    this.materials.glow.color.setHex(hex);
    this.materials.glow.emissive.setHex(hex);
    this.materials.eyeGlow.color.setHex(hex).multiplyScalar(2.8);
    this.materials.silhouetteShader.uniforms.uRimColor.value.setHex(hex);
    this.materials.silhouetteShader.uniforms.uRimStrength.value = 2.6;
    setTimeout(() => {
      const form = FORM_STATS[this.formId] || FORM_STATS.basic;
      const normal = this.isPlayer ? (form.stage >= 3 ? 0xffd166 : this.elementHex) : this.elementHex;
      if (this.materials?.glow) {
        this.materials.glow.color.setHex(normal);
        this.materials.glow.emissive.setHex(normal);
        this.materials.eyeGlow.color.setHex(normal).multiplyScalar(2.8);
      }
      if (this.materials?.silhouetteShader) {
        this.materials.silhouetteShader.uniforms.uRimColor.value.setHex(normal);
        this.materials.silhouetteShader.uniforms.uRimStrength.value = form.stage >= 3 ? 2.1 : 1.6;
      }
    }, 115);
  }

  updateVisuals(dt, time, speedNorm = 0) {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    this._clock = time || (this._clock + safeDt);

    let horizSpeed = speedNorm;
    let velY = 0;
    if (this._hasLastPos && safeDt > 0.0001) {
      const dx = (this.root.position.x - this._lastWorldPos.x) / safeDt;
      const dy = (this.root.position.y - this._lastWorldPos.y) / safeDt;
      horizSpeed = Math.max(speedNorm, Math.min(1.6, Math.abs(dx) / 6.5));
      velY = THREE.MathUtils.clamp(dy / 9.0, -1, 1);
    }
    this._lastWorldPos.copy(this.root.position);
    this._hasLastPos = true;

    this._flowVel += (horizSpeed - this._flowVel) * Math.min(1, safeDt * 11);
    const wind = this._flowVel * 5.8;

    // Auto-spawn afterimage ghost during high-speed dash/teleport
    this._afterimageCooldown = Math.max(0, this._afterimageCooldown - safeDt);
    if (this._flowVel > 1.05 && this._afterimageCooldown <= 0) {
      this._afterimageCooldown = 0.075;
      this.spawnAfterimage();
    }

    // Update & fade afterimages
    for (let i = this._afterimages.length - 1; i >= 0; i--) {
      const g = this._afterimages[i];
      g.life -= safeDt;
      if (g.life <= 0) {
        g.group.parent?.remove(g.group);
        g.group.traverse((o) => o.geometry?.dispose?.());
        g.mat.dispose();
        this._afterimages.splice(i, 1);
      } else {
        g.mat.opacity = 0.45 * (g.life / g.maxLife);
      }
    }

    this.parts.auraLight.intensity = 1.05 + Math.sin(this._clock * 3.0) * 0.2 + wind * 0.04;

    for (let i = 0; i < this.parts.cloakPanels.length; i++) {
      this._simulateCloth(this.parts.cloakPanels[i], safeDt, wind, velY);
    }
    for (let i = 0; i < this.parts.scarfPanels.length; i++) {
      this._simulateCloth(this.parts.scarfPanels[i], safeDt, wind + 0.8, velY);
    }

    if (this.parts.cloakRoot) {
      this.parts.cloakRoot.rotation.x = -0.04 - this._flowVel * 0.24;
      this.parts.cloakRoot.rotation.z = Math.sin(this._clock * 1.5) * 0.018;
    }

    // Update hand & foot anime energy trails
    const sceneParent = this.root.parent;
    if (sceneParent) {
      for (const trail of this._limbTrails) trail.update(sceneParent);
    }

    if (this.floatingOrbs.length && this.floatingOrbs[0].visible) {
      this.auraMat.opacity = 0.26 + Math.sin(this._clock * 6) * 0.06;
      for (let i = 0; i < this.floatingOrbs.length; i++) {
        const a = this._clock * 2.3 + (i / this.floatingOrbs.length) * Math.PI * 2;
        const orb = this.floatingOrbs[i];
        orb.position.set(Math.cos(a) * 0.92, 1.32 + Math.sin(this._clock * 3 + i) * 0.15, Math.sin(a) * 0.92);
        orb.rotation.y += safeDt * 4;
      }
    }
  }

  update(dt, velocityX = 0) {
    if (typeof velocityX === 'object') velocityX = velocityX.velocityX ?? 0;
    this.updateVisuals(dt, this._clock + dt, Math.min(1.5, Math.abs(velocityX) / 6.5));
    return this;
  }

  getHandWorldPos(side = 'right', out = new THREE.Vector3()) {
    if (this.fbxReady && this.weaponGroup && side === 'right') {
      return this.weaponGroup.getWorldPosition(out);
    }
    const arm = side === 'left' ? this.parts.leftArm : this.parts.rightArm;
    return arm.hand.getWorldPosition(out);
  }

  dispose() {
    this.fbxMixer?.stopAllAction?.();
    for (const trail of this._limbTrails) trail.dispose();
    this._limbTrails.length = 0;
    for (const g of this._afterimages) {
      g.group.parent?.remove(g.group);
      g.group.traverse((o) => o.geometry?.dispose?.());
      g.mat.dispose();
    }
    this._afterimages.length = 0;
    this.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose?.();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) m.dispose?.();
      }
    });
  }
}

export default FighterRig;