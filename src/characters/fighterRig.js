// KAGE FLASH — Mixamo Trimmed FBX Rig + Stage 3 Floating 6 Chakra Orbs + Clean Teleport (No Dup dashGhost)
// Removes duplicate dashGhost() inside player:teleport_request (kunaiTeleport owns it),
// adds 6 orbiting Six-Paths chakra orbs in Stage 3 Ultimate form, and keeps all exports intact.

import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { gsap } from 'gsap';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';
import { FORM_STATS } from '../config/formStats.js';
import { inputManager } from '../input/inputManager.js';

export const ARMORY_STORAGE_KEY = 'kage_flash_armory_weapon';

export const ARMORY_WEAPONS = {
  shadow_katana: {
    id: 'shadow_katana',
    name: 'Shadow Katana',
    desc: 'Balanced speed & 1.15m dark-cyan beveled edge',
    color: 0x00e5ff,
    speedBonus: 1.0,
    heavyBonus: 1.0,
    tpCostReduction: 0
  },
  halilintar: {
    id: 'halilintar',
    name: 'Halilintar Lightning Blade',
    desc: '+10% attack speed + yellow lightning sparks',
    color: 0xffe066,
    speedBonus: 1.10,
    heavyBonus: 1.0,
    tpCostReduction: 0
  },
  flying_raijin: {
    id: 'flying_raijin',
    name: 'Flying Raijin Dual Kunai',
    desc: '-3 Teleport energy cost + twin 3-pronged kunai',
    color: 0xffb703,
    speedBonus: 1.04,
    heavyBonus: 1.0,
    tpCostReduction: 3
  },
  sovereign_great: {
    id: 'sovereign_great',
    name: 'Sovereign Chakra Great-Blade',
    desc: '+12% heavy damage + wide golden aura',
    color: 0xffd166,
    speedBonus: 0.98,
    heavyBonus: 1.12,
    tpCostReduction: 0
  }
};

export function getEquippedWeapon() {
  try {
    const id = localStorage.getItem(ARMORY_STORAGE_KEY);
    if (id && ARMORY_WEAPONS[id]) return ARMORY_WEAPONS[id];
  } catch (_) {}
  return ARMORY_WEAPONS.shadow_katana;
}

export function setEquippedWeapon(id) {
  const w = ARMORY_WEAPONS[id] || ARMORY_WEAPONS.shadow_katana;
  try {
    localStorage.setItem(ARMORY_STORAGE_KEY, w.id);
  } catch (_) {}
  bus.emit('armory:weapon_changed', { weaponId: w.id, weapon: w });
  return w;
}

export function createWeapon(type = 'katana', opts = {}) {
  const g = new THREE.Group();
  const edgeColor = opts.edgeColor ?? 0x32cfff;
  const bladeScale = opts.scale ?? 1.0;

  const metalMat = new THREE.MeshStandardMaterial({
    color: opts.metalColor ?? 0x161c24,
    metalness: 0.85,
    roughness: 0.22
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: edgeColor
  });

  const blade = new THREE.Shape();
  if (type === 'katana' || type === 'great') {
    const w = type === 'great' ? 0.14 : 0.09;
    const len = type === 'great' ? 1.28 : 1.15;
    blade.moveTo(0, 0);
    blade.quadraticCurveTo(w, len * 0.48, w * 0.4, len);
    blade.lineTo(-w * 0.35, len);
    blade.quadraticCurveTo(-w * 0.85, len * 0.48, 0, 0);
  } else {
    blade.moveTo(0, 0);
    blade.lineTo(0.18, 0.7);
    blade.lineTo(0.09, 0.64);
    blade.lineTo(0, 0.84);
    blade.lineTo(-0.09, 0.64);
    blade.lineTo(-0.18, 0.7);
    blade.closePath();
  }

  const extrude = new THREE.ExtrudeGeometry(blade, {
    depth: type === 'great' ? 0.026 : 0.018,
    bevelEnabled: true,
    bevelSize: 0.008,
    bevelThickness: 0.006,
    bevelSegments: 2
  });
  const mesh = new THREE.Mesh(extrude, type === 'great' ? glowMat : metalMat);
  mesh.castShadow = true;
  mesh.scale.setScalar(bladeScale);
  g.add(mesh);

  if (type !== 'kunai') {
    const edgeMesh = new THREE.Mesh(extrude, glowMat);
    edgeMesh.scale.set(bladeScale * 1.04, bladeScale * 1.01, 0.45);
    edgeMesh.position.set(0.012, 0.01, 0.004);
    g.add(edgeMesh);
  }

  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 0.28, 10),
    type === 'kunai' ? metalMat : glowMat
  );
  handle.position.y = -0.14;
  g.add(handle);

  const guard = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.022, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xd6a63d, metalness: 0.85, roughness: 0.2 })
  );
  guard.position.y = 0.01;
  g.add(guard);

  return g;
}

export function attachMixamoWeapon(
  model,
  type = 'katana',
  side = 'Right',
  gripRotation = new THREE.Euler(Math.PI / 2, 0, 0),
  opts = {}
) {
  let hand = null;
  const targetName = `mixamorig${side}Hand`.toLowerCase();
  model.traverse((o) => {
    if (hand) return;
    const n = (o.name || '').replace(/mixamorig:/gi, 'mixamorig').toLowerCase();
    if (n === targetName || n.endsWith(`${side.toLowerCase()}hand`)) {
      hand = o;
    }
  });
  if (!hand) return null;

  hand.updateWorldMatrix(true, false);
  const worldScale = new THREE.Vector3();
  hand.getWorldScale(worldScale);

  const weapon = createWeapon(type, opts);
  hand.add(weapon);
  weapon.scale.setScalar(1 / Math.max(worldScale.y, 0.0001));
  weapon.position.set(0, 0, 0);
  weapon.rotation.copy(gripRotation);
  return weapon;
}

const MODEL_PATHS = {
  base: '/models/fighter.fbx',
  anims: {
    idle: '/models/idle.fbx',
    walk_forward: '/models/walk_forward.fbx',
    walk_back: '/models/walk_back.fbx',
    punch: '/models/punch.fbx',
    kick_high: '/models/kick_high.fbx',
    kick_low: '/models/kick_low.fbx',
    slash: '/models/slash.fbx',
    block: '/models/block.fbx',
    hit: '/models/hit.fbx',
    magic_agni: '/models/magic_agni.fbx',
    magic_summon: '/models/magic_summon.fbx',
    magic_area: '/models/magic_area.fbx',
    magic_beam: '/models/magic_beam.fbx',
    sprint_dash: '/models/sprint_dash.fbx',
    hit_heavy: '/models/hit_heavy.fbx',
    ko_fall: '/models/ko_fall.fbx',
    jump: '/models/jump.fbx',
    flying_kick: '/models/flying_kick.fbx',
    uppercut: '/models/uppercut.fbx',
    punch_hit: '/models/punch_hit.fbx',
    kick_hit: '/models/kick_hit.fbx',
    hit_combo: '/models/hit_combo.fbx',
    get_up: '/models/get_up.fbx',
    backflip: '/models/backflip.fbx',
    victory_pose: '/models/victory_pose.fbx'
  }
};

export const CLIP_TRIM_SPECS = {
  punch:        [6,  27, 1.8],
  uppercut:     [15, 36, 1.6],
  kick_high:    [18, 54, 2.0],
  kick_low:     [6,  33, 2.0],
  flying_kick:  [0,  33, 1.6],
  slash:        [6,  33, 2.0],
  punch_hit:    [0,  27, 2.2],
  kick_hit:     [6,  33, 2.0],
  hit:          [6,  27, 1.75],
  hit_heavy:    [3,  27, 1.6],
  hit_combo:    [6,  60, 2.0],
  get_up:       [75, 177, 3.4],
  backflip:     [9,  51, 2.2],
  jump:         [12, 36, 1.1],
  magic_agni:   [9,  51, 2.0],
  magic_summon: [6,  51, 2.0],
  magic_area:   [12, 69, 2.4],
  magic_beam:   [9,  57, 2.0]
};

export const CLIP_SPEEDS = {
  idle: 1.0,
  walk_forward: 1.4,
  walk_back: 1.4,
  punch: 1.8,
  punch_cross: 1.7,
  uppercut: 1.6,
  kick_high: 2.0,
  kick_low: 2.0,
  flying_kick: 1.6,
  slash: 2.0,
  punch_hit: 2.2,
  kick_hit: 2.0,
  hit: 1.75,
  hit_heavy: 1.6,
  hit_combo: 2.0,
  get_up: 3.4,
  backflip: 2.2,
  jump: 1.1,
  magic_agni: 2.0,
  magic_summon: 2.0,
  magic_area: 2.4,
  magic_beam: 2.0,
  sprint_dash: 1.8,
  block: 1.2,
  ko_fall: 1.0,
  victory_pose: 1.0
};

const LOOP_CLIPS = new Set(['idle', 'walk_forward', 'walk_back']);

const CLIP_FALLBACKS = {
  walk_forward: 'idle',
  walk_back: 'idle',
  jump: 'idle',
  flying_kick: 'kick_high',
  uppercut: 'punch',
  punch_cross: 'punch',
  backflip: 'sprint_dash',
  punch_hit: 'hit',
  kick_hit: 'hit',
  hit_combo: 'hit_heavy',
  get_up: 'idle',
  victory_pose: 'idle'
};

let _sharedFBXPromise = null;
let _sharedFBXData = null;
const _sharedFBXGeometries = new Set();

async function _fetchFBXSafe(loader, url) {
  try {
    const res = await fetch(url);
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || ct.includes('text/html')) return null;
    const buffer = await res.arrayBuffer();
    return loader.parse(buffer, '/models/');
  } catch (err) {
    console.warn(`[FighterRig] Failed loading ${url}:`, err?.message || err);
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

function _safeSubclip(rawClip, name, startFrame, endFrame, targetSpeed = 1.0) {
  if (!rawClip) return null;
  const totalFrames = Math.floor((rawClip.duration || 0) * 30);
  let trimmed = rawClip;
  let isTrimmed = false;

  if (totalFrames >= endFrame) {
    trimmed = THREE.AnimationUtils.subclip(rawClip, name, startFrame, endFrame, 30);
    isTrimmed = true;
  } else if (totalFrames > startFrame + 6) {
    trimmed = THREE.AnimationUtils.subclip(rawClip, name, startFrame, totalFrames, 30);
    isTrimmed = true;
  }

  trimmed.name = name;
  trimmed.trimmed = isTrimmed;
  trimmed.targetSpeed = targetSpeed;
  return trimmed;
}

export async function loadSharedMixamoAssets() {
  if (_sharedFBXData) return _sharedFBXData;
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
      if (obj.geometry) {
        _sharedFBXGeometries.add(obj.geometry);
      }
    });

    const entries = Object.entries(MODEL_PATHS.anims);
    const animResults = await Promise.all(
      entries.map(async ([clipName, url]) => {
        try {
          const fbxAnim = await _fetchFBXSafe(loader, url);
          const rawClip = fbxAnim?.animations?.[0] || null;
          return [clipName, _stripRootDriftAndNormalizeClip(rawClip, clipName)];
        } catch (err) {
          console.warn(`[FighterRig] Anim parse fallback for ${clipName}:`, err?.message || err);
          return [clipName, null];
        }
      })
    );

    const clips = {};
    for (const [clipName, rawNormClip] of animResults) {
      if (!rawNormClip) continue;

      if (clipName === 'uppercut') {
        const crossClip = _safeSubclip(rawNormClip, 'punch_cross', 36, 50, 1.7);
        if (crossClip) clips.punch_cross = crossClip;
      }

      const spec = CLIP_TRIM_SPECS[clipName];
      if (spec) {
        const trimmed = _safeSubclip(rawNormClip, clipName, spec[0], spec[1], spec[2]);
        if (trimmed) clips[clipName] = trimmed;
      } else {
        rawNormClip.trimmed = false;
        rawNormClip.targetSpeed = CLIP_SPEEDS[clipName] ?? 1.0;
        clips[clipName] = rawNormClip;
      }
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

function createSilhouetteShaderMaterial(rimColorHex = 0x00e5ff) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uEdgeColor: { value: new THREE.Color(rimColorHex) },
      uEdgeStrength: { value: 2.4 },
      uRimPower: { value: 2.2 },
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
      uniform vec3 uEdgeColor;
      uniform float uEdgeStrength;
      uniform float uRimPower;
      uniform vec3 uBaseColor;
      varying vec3 vNormalView;
      varying vec3 vViewPosition;
      void main() {
        vec3 viewDir = normalize(vViewPosition);
        float fresnel = pow(1.0 - max(dot(viewDir, normalize(vNormalView)), 0.0), uRimPower);
        vec3 finalColor = mix(uBaseColor, uEdgeColor * uEdgeStrength, fresnel);
        gl_FragColor = vec4(finalColor, 1.0);
      }
    `
  });
}

class LimbEnergyTrail {
  constructor(anchorObj, colorHex, maxPts = 12) {
    this.anchor = anchorObj;
    this.maxPts = maxPts;
    this.points = [];
    this.positions = new Float32Array(maxPts * 6);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));

    const indices = [];
    for (let i = 0; i < maxPts - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    this.geo.setIndex(indices);

    this.mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(1.35),
      transparent: true,
      opacity: 0.72,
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
    this.mat.color.setHex(hex).multiplyScalar(1.35);
  }

  update(scene) {
    if (!this.anchor || !scene) return;
    if (!this.mesh.parent) scene.add(this.mesh);
    this.anchor.getWorldPosition(this._tmp);

    if (!this._hasLast) {
      this._last.copy(this._tmp);
      this._hasLast = true;
      for (let i = 0; i < this.maxPts; i++) {
        this.points.push({ pos: this._tmp.clone(), width: 0.022 });
      }
    }

    const moved = this._tmp.distanceTo(this._last);
    this._last.copy(this._tmp);

    this.points.unshift({ pos: this._tmp.clone(), width: moved > 0.02 ? 0.11 : 0.022 });
    if (this.points.length > this.maxPts) this.points.pop();

    const arr = this.positions;
    for (let i = 0; i < this.maxPts; i++) {
      const p = this.points[Math.min(i, this.points.length - 1)];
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
    this.weaponId = this.isPlayer ? getEquippedWeapon().id : 'shadow_katana';

    this.root = new THREE.Group();
    this.root.name = 'FighterRig';
    this.modelGroup = new THREE.Group();
    this.root.add(this.modelGroup);

    this.modelGroup.rotation.y = this.isPlayer ? Math.PI * 0.5 : Math.PI;

    this.materials = this._createMaterials();
    this.parts = {
      cloakPanels: [],
      scarfPanels: [],
      auraLight: new THREE.PointLight(this.elementColor, 1.45, 3.8, 2)
    };

    this.proceduralGroup = new THREE.Group();
    this.proceduralGroup.visible = false;
    this.modelGroup.add(this.proceduralGroup);

    this.fbxReady = false;
    this.fbxRoot = null;
    this.fbxMixer = null;
    this.fbxClips = {};
    this._fbxActions = {};
    this._activeClipAction = null;
    this._animController = null;
    this._onFBXReadyCallbacks = [];
    this._unsubs = [];

    this._cinematicLock = false;
    this._isKO = false;
    this._recoveryTL = null;

    this._boneAnchors = {};
    this._limbTrails = [];
    this._chakraEmbers = null;
    this._chakraEmberData = [];

    this.weaponGroup = null;
    this.twinBladeGroup = null;
    this.leftKunai = null;
    this.auraGroup = new THREE.Group();
    this.modelGroup.add(this.auraGroup);
    this.cloakMesh = null;
    this.floatingOrbs = [];
    this.floatingOrbsGroup = new THREE.Group();
    this.floatingOrbsGroup.visible = false;
    this.modelGroup.add(this.floatingOrbsGroup);
    this.headbandTails = [];

    this._lastWorldPos = new THREE.Vector3();
    this._hasLastPos = false;
    this._flowVel = 0;
    this._clock = 0;

    this._buildSkeletonAndBody();
    this._buildStage1ChakraEmbers();
    this._buildStage3FloatingOrbs();
    this.modelGroup.add(this.parts.auraLight);
    this.parts.auraLight.position.set(0, 1.18, 0.35);

    this.setElementColor(this.elementHex);
    this._bindRigEvents();
    this._initMixamoFBX();
  }

  onFBXReady(cb) {
    if (this.fbxReady) cb(this);
    else this._onFBXReadyCallbacks.push(cb);
  }

  _buildStage3FloatingOrbs() {
    const geo = new THREE.SphereGeometry(0.085, 12, 10);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x090b10
    });
    const rimGeo = new THREE.TorusGeometry(0.115, 0.014, 6, 20);
    const rimMat = new THREE.MeshBasicMaterial({
      color: this.isPlayer ? 0xffd166 : 0xff3b5c,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending
    });

    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(geo, mat));
      const r = new THREE.Mesh(rimGeo, rimMat);
      g.add(r);
      this.floatingOrbsGroup.add(g);
      this.floatingOrbs.push({ group: g, ring: r, baseAng: (i / 6) * Math.PI * 2 });
    }
  }

  _buildStage1ChakraEmbers() {
    const COUNT = 20;
    const positions = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      const ang = (i / COUNT) * Math.PI * 2;
      const rad = 0.28 + Math.random() * 0.28;
      const y = 0.06 + Math.random() * 1.45;
      positions[i * 3] = Math.cos(ang) * rad;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(ang) * rad;
      this._chakraEmberData.push({
        ang,
        rad,
        y,
        speed: 0.75 + Math.random() * 0.85,
        spin: (i % 2 === 0 ? 1 : -1) * (1.2 + Math.random() * 1.1)
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: this.elementHex,
      size: 0.11,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this._chakraEmbers = new THREE.Points(geo, mat);
    this._chakraEmbers.name = 'Stage1ChakraEmbers';
    this.modelGroup.add(this._chakraEmbers);
  }

  _clearCinematicState() {
    if (this._recoveryTL) {
      this._recoveryTL.kill();
      this._recoveryTL = null;
    }
    this._cinematicLock = false;
    this._isKO = false;
    if (this.fbxReady) {
      this.playFBXClip('idle', { fade: 0.08, timeScale: 1.0, lock: false });
    }
    this._animController?.resetState?.();
  }

  playFailedRecovery() {
    this._cinematicLock = true;
    this._isKO = true;
    if (this._recoveryTL) {
      this._recoveryTL.kill();
      this._recoveryTL = null;
    }

    if (!this.fbxReady || !this.fbxMixer) return;

    const getUp = this._fbxActions.get_up || this._fbxActions.hit_heavy || this._fbxActions.idle;
    const koFall = this._fbxActions.ko_fall || this._fbxActions.hit_heavy;
    if (!getUp || !koFall) return;

    const tl = gsap.timeline();

    if (this._activeClipAction !== koFall) {
      koFall.reset();
      koFall.enabled = true;
      koFall.setLoop(THREE.LoopOnce, 1);
      koFall.clampWhenFinished = true;
      koFall.setEffectiveTimeScale(1.15);
      koFall.setEffectiveWeight(1);
      koFall.play();
      if (this._activeClipAction) {
        this._activeClipAction.crossFadeTo(koFall, 0.08, false);
      }
      this._activeClipAction = koFall;
      this._animController?.syncExternalPlay?.('ko_fall', true, 99.0);
    }

    const getUpScale = CLIP_SPEEDS.get_up || 3.4;
    const rawDuration = Math.max(0.8, getUp.getClip()?.duration || 1.5);
    const getUpStartDelay = 0.85;
    const riseSpan = THREE.MathUtils.clamp((rawDuration * 0.48) / (getUpScale * 0.35), 0.9, 1.85);

    tl.call(() => {
      if (!this._cinematicLock) return;
      getUp.reset();
      getUp.enabled = true;
      getUp.setLoop(THREE.LoopOnce, 1);
      getUp.clampWhenFinished = true;
      getUp.setEffectiveTimeScale(getUpScale);
      getUp.setEffectiveWeight(1);
      getUp.play();
      getUp.crossFadeFrom(koFall, 0.14, false);

      this._activeClipAction = getUp;
      this._animController?.syncExternalPlay?.('get_up', true, 99.0);
    }, null, getUpStartDelay);

    tl.call(() => {
      if (!this._cinematicLock) return;
      getUp.time = rawDuration * 0.48;

      koFall.reset();
      koFall.enabled = true;
      koFall.setLoop(THREE.LoopOnce, 1);
      koFall.clampWhenFinished = true;
      koFall.setEffectiveTimeScale(1.15);
      koFall.setEffectiveWeight(1);
      koFall.play();
      koFall.crossFadeFrom(getUp, 0.12, false);

      this._activeClipAction = koFall;
      this._animController?.syncExternalPlay?.('ko_fall', true, 99.0);

      const dustPos = this.root.position.clone().setY(0.15);
      bus.emit('particle:burst', { position: dustPos, color: 0xb8a99a, count: 26, speed: 5.5 });
      bus.emit('camera:shake_request', { amount: 0.55 });
      bus.emit('sfx:play', { id: 'heavy_hit' });
    }, null, getUpStartDelay + riseSpan);

    this._recoveryTL = tl;
  }

  _bindRigEvents() {
    this._unsubs.push(bus.on(CONST.EVENTS.ROUND_START, () => this._clearCinematicState()));
    this._unsubs.push(bus.on('round:reset', () => this._clearCinematicState()));
    this._unsubs.push(bus.on('game:to_menu', () => this._clearCinematicState()));

    this._unsubs.push(bus.on('match:round_cinematic', ({ winner, loser, matchOver } = {}) => {
      const amWinner = (winner === 'player' && this.isPlayer) || (winner === 'enemy' && this.isEnemy);
      const amLoser = (loser === 'player' && this.isPlayer) || (loser === 'enemy' && this.isEnemy);

      if (amWinner && !this._isKO) {
        this._cinematicLock = true;
        this.playFBXClip('victory_pose', { fade: 0.14, timeScale: 1.0, lock: true, clamp: true });
      } else if (amLoser) {
        if (matchOver) {
          this.playFailedRecovery();
        } else {
          this._cinematicLock = true;
          this._isKO = true;
          this.playFBXClip('ko_fall', { fade: 0.1, timeScale: 0.95, lock: true, clamp: true });
        }
      }
    }));

    if (this.isPlayer) {
      this._unsubs.push(bus.on('armory:weapon_changed', ({ weaponId }) => {
        if (weaponId) this.equipWeapon(weaponId);
      }));

      this._unsubs.push(bus.on('player:blade_input', () => {
        if (this._cinematicLock) return;
        const w = getEquippedWeapon();
        this.playFBXClip('slash', { timeScale: (CLIP_SPEEDS.slash || 2.0) * w.speedBonus, fade: 0.08, lock: true });
      }));

      // Removed duplicate dashGhost() here — kunaiTeleport owns the single teleport afterimage
      this._unsubs.push(bus.on('player:teleport_request', () => {
        if (this._cinematicLock) return;
        const facing = this.root.rotation.y === 0 ? 1 : -1;
        const sector = inputManager.get6SectorDirection?.(facing) || 'neutral';
        const isBackEvade = sector === 'back' || sector === 'down_back';
        this.playFBXClip(isBackEvade ? 'backflip' : 'sprint_dash', {
          timeScale: isBackEvade ? CLIP_SPEEDS.backflip : CLIP_SPEEDS.sprint_dash,
          fade: 0.06,
          lock: true
        });
      }));

      this._unsubs.push(bus.on('player:backflip', () => {
        if (this._cinematicLock) return;
        this.playFBXClip('backflip', { timeScale: CLIP_SPEEDS.backflip, fade: 0.06, lock: true });
        this.dashGhost();
      }));

      this._unsubs.push(bus.on('animal:summon', () => {
        if (this._cinematicLock) return;
        this.playFBXClip('magic_summon', { timeScale: CLIP_SPEEDS.magic_summon, fade: 0.08, lock: true });
      }));

      this._unsubs.push(bus.on(CONST.EVENTS.FORM_EVOLVE, () => {
        if (this._cinematicLock) return;
        this.playFBXClip('magic_summon', { timeScale: CLIP_SPEEDS.magic_summon, fade: 0.08, lock: true });
      }));

      this._unsubs.push(bus.on('great:step', ({ blockId } = {}) => {
        if (!blockId || this._cinematicLock) return;
        const id = String(blockId).toLowerCase();
        if (id.includes('rasgan') || id.includes('garuda') || id.includes('dive') || id.includes('blade') || id.includes('slash')) {
          this.playFBXClip('slash', { timeScale: CLIP_SPEEDS.slash, fade: 0.08, lock: true });
        } else if (id.includes('shadow') || id.includes('vyaghra') || id.includes('flash') || id.includes('pincer')) {
          this.playFBXClip('sprint_dash', { timeScale: CLIP_SPEEDS.sprint_dash, fade: 0.06, lock: true });
        } else if (id.includes('agni')) {
          this.playFBXClip('magic_agni', { timeScale: CLIP_SPEEDS.magic_agni, fade: 0.08, lock: true });
        } else if (id.includes('naag') || id.includes('simha')) {
          this.playFBXClip('magic_summon', { timeScale: CLIP_SPEEDS.magic_summon, fade: 0.08, lock: true });
        } else if (id.includes('jal') || id.includes('prithvi')) {
          this.playFBXClip('magic_beam', { timeScale: CLIP_SPEEDS.magic_beam, fade: 0.08, lock: true });
        } else if (id.includes('vayu') || id.includes('tejas') || id.includes('fusion')) {
          this.playFBXClip('magic_area', { timeScale: CLIP_SPEEDS.magic_area, fade: 0.08, lock: true });
        }
      }));

      this._unsubs.push(bus.on('player:ko', () => {
        this._isKO = true;
        bus.emit('hitstop:request', { duration: 0.4, scale: 0.22 });
        this.playFBXClip('ko_fall', { fade: 0.08, timeScale: 1.0, lock: true, clamp: true });
      }));
    } else {
      this._unsubs.push(bus.on('enemy:ko', ({ enemy } = {}) => {
        if (enemy?.rig === this) {
          this._isKO = true;
          bus.emit('hitstop:request', { duration: 0.4, scale: 0.22 });
          this.playFBXClip('ko_fall', { fade: 0.08, timeScale: 1.0, lock: true, clamp: true });
        }
      }));
    }
  }

  _resolveClipName(clipName) {
    if (this._fbxActions[clipName]) return clipName;
    const fb = CLIP_FALLBACKS[clipName];
    if (fb && this._fbxActions[fb]) return fb;
    if (this._fbxActions.slash) return 'slash';
    if (this._fbxActions.idle) return 'idle';
    return null;
  }

  playFBXClip(clipName, opts = {}) {
    if (!this.fbxReady || !this.fbxMixer) return false;
    const resolved = this._resolveClipName(clipName);
    if (!resolved) return false;

    const action = this._fbxActions[resolved];
    const isLoop = LOOP_CLIPS.has(resolved) && !opts.clamp;
    action.setLoop(isLoop ? THREE.LoopRepeat : THREE.LoopOnce, isLoop ? Infinity : 1);
    action.clampWhenFinished = !isLoop;

    const clipObj = this.fbxClips?.[resolved];
    const speed = opts.timeScale ?? clipObj?.targetSpeed ?? CLIP_SPEEDS[resolved] ?? 1.0;

    const prev = this._activeClipAction || this._animController?._activeFBXAction;
    action.reset();
    action.enabled = true;
    action.setEffectiveTimeScale(speed);
    action.setEffectiveWeight(1);
    action.play();

    if (prev && prev !== action) {
      prev.crossFadeTo(action, opts.fade ?? 0.09, false);
    }
    this._activeClipAction = action;

    const lockFlag = opts.lock !== undefined ? !!opts.lock : !isLoop;
    const lockDur = lockFlag && clipObj?.duration
      ? (clipObj.duration / Math.max(0.2, speed))
      : null;
    this._animController?.syncExternalPlay?.(resolved, lockFlag, lockDur);
    return true;
  }

  async _initMixamoFBX() {
    const data = await loadSharedMixamoAssets();
    if (!data || !data.base) return;

    const fbxClone = SkeletonUtils.clone(data.base);
    fbxClone.updateMatrixWorld(true);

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

    for (const [name, clip] of Object.entries(this.fbxClips)) {
      const act = this.fbxMixer.clipAction(clip);
      const isLoop = LOOP_CLIPS.has(name);
      act.setLoop(isLoop ? THREE.LoopRepeat : THREE.LoopOnce, isLoop ? Infinity : 1);
      act.clampWhenFinished = !isLoop;
      this._fbxActions[name] = act;
    }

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
      bone.updateWorldMatrix(true, false);
      const ws = new THREE.Vector3();
      bone.getWorldScale(ws);
      return 1 / Math.max(ws.y, 0.0001);
    };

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

    if (rightHandBone) {
      const inv = getInvScale(rightHandBone);
      const trailAnchor = new THREE.Group();
      trailAnchor.scale.setScalar(inv);
      rightHandBone.add(trailAnchor);

      const rOrb = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), this.materials.eyeGlow);
      rOrb.position.set(0, 0.02, 0.04);
      trailAnchor.add(rOrb);
      this._limbTrails.push(new LimbEnergyTrail(rOrb, this.elementHex, 12));
    }

    if (leftHandBone) {
      const inv = getInvScale(leftHandBone);
      const trailAnchor = new THREE.Group();
      trailAnchor.scale.setScalar(inv);
      leftHandBone.add(trailAnchor);

      const lOrb = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), this.materials.eyeGlow);
      trailAnchor.add(lOrb);
      this._limbTrails.push(new LimbEnergyTrail(lOrb, this.elementHex, 10));
    }

    this.equipWeapon(this.isPlayer ? getEquippedWeapon().id : 'shadow_katana');

    if (rightFootBone) {
      const inv = getInvScale(rightFootBone);
      const footRig = new THREE.Group();
      footRig.scale.setScalar(inv);
      rightFootBone.add(footRig);

      const footOrb = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), this.materials.eyeGlow);
      footOrb.position.set(0, 0, 0.08);
      footRig.add(footOrb);
      this._limbTrails.push(new LimbEnergyTrail(footOrb, this.elementHex, 14));
    }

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

  equipWeapon(weaponId = 'shadow_katana') {
    this.weaponId = weaponId;
    const def = ARMORY_WEAPONS[weaponId] || ARMORY_WEAPONS.shadow_katana;

    const cleanup = (obj) => {
      if (!obj) return;
      obj.parent?.remove(obj);
      obj.traverse((o) => {
        if (o.geometry && !_sharedFBXGeometries.has(o.geometry)) {
          o.geometry.dispose?.();
        }
      });
    };
    cleanup(this.weaponGroup);
    cleanup(this.twinBladeGroup);
    cleanup(this.leftKunai);
    this.weaponGroup = null;
    this.twinBladeGroup = null;
    this.leftKunai = null;

    if (!this.fbxRoot) return;

    if (this.isPlayer && weaponId === 'flying_raijin') {
      this.weaponGroup = attachMixamoWeapon(
        this.fbxRoot,
        'kunai',
        'Right',
        new THREE.Euler(Math.PI / 2, 0, 0),
        { edgeColor: def.color, scale: 0.72 }
      );
      this.leftKunai = attachMixamoWeapon(
        this.fbxRoot,
        'kunai',
        'Left',
        new THREE.Euler(0, 0, Math.PI / 2),
        { edgeColor: def.color, scale: 0.72 }
      );
    } else if (this.isPlayer && weaponId === 'halilintar') {
      this.weaponGroup = attachMixamoWeapon(
        this.fbxRoot,
        'katana',
        'Right',
        new THREE.Euler(Math.PI / 2, 0, 0),
        { edgeColor: 0xffe066, scale: 1.04 }
      );
      this.leftKunai = attachMixamoWeapon(
        this.fbxRoot,
        'kunai',
        'Left',
        new THREE.Euler(0, 0, Math.PI / 2),
        { edgeColor: 0xffe066, scale: 0.55 }
      );
    } else if (this.isPlayer && weaponId === 'sovereign_great') {
      this.weaponGroup = attachMixamoWeapon(
        this.fbxRoot,
        'great',
        'Right',
        new THREE.Euler(Math.PI / 2, 0, 0),
        { edgeColor: 0xffd166, scale: 1.08 }
      );
      this.twinBladeGroup = attachMixamoWeapon(
        this.fbxRoot,
        'great',
        'Left',
        new THREE.Euler(0, 0, Math.PI / 2),
        { edgeColor: 0xffd166, scale: 0.88 }
      );
      if (this.twinBladeGroup) this.twinBladeGroup.visible = this.formId === 'ultimate';
    } else {
      const edgeHex = this.isPlayer ? this.elementHex : 0xff3b5c;
      this.weaponGroup = attachMixamoWeapon(
        this.fbxRoot,
        'katana',
        'Right',
        new THREE.Euler(Math.PI / 2, 0, 0),
        { edgeColor: edgeHex, scale: 1.0 }
      );
      if (this.isPlayer) {
        this.leftKunai = attachMixamoWeapon(
          this.fbxRoot,
          'kunai',
          'Left',
          new THREE.Euler(0, 0, Math.PI / 2),
          { edgeColor: edgeHex, scale: 0.52 }
        );
        this.twinBladeGroup = attachMixamoWeapon(
          this.fbxRoot,
          'katana',
          'Left',
          new THREE.Euler(0, 0, Math.PI / 2),
          { edgeColor: 0xffd166, scale: 0.92 }
        );
        if (this.twinBladeGroup) this.twinBladeGroup.visible = this.formId === 'ultimate';
      } else {
        this.twinBladeGroup = attachMixamoWeapon(
          this.fbxRoot,
          'katana',
          'Left',
          new THREE.Euler(0, 0, Math.PI / 2),
          { edgeColor: 0xff3b5c, scale: 0.88 }
        );
      }
    }

    this.parts.sword = this.weaponGroup;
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
      color: this.elementColor.clone().multiplyScalar(1.45)
    });

    const glow = new THREE.MeshStandardMaterial({
      color: this.elementColor,
      emissive: this.elementColor,
      emissiveIntensity: 1.25,
      metalness: 0.35,
      roughness: 0.2
    });

    const cloak = new THREE.MeshStandardMaterial({
      color: 0xdce6ee,
      roughness: 0.82,
      metalness: 0.05,
      side: THREE.DoubleSide
    });

    const flame = new THREE.MeshStandardMaterial({
      color: 0xd91c2b,
      emissive: 0xff4d00,
      emissiveIntensity: 0.85,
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

  _buildSkeletonAndBody() {
    const m = this.materials;
    const pelvis = new THREE.Group();
    pelvis.position.set(0, 0.91, 0);
    this.proceduralGroup.add(pelvis);
    this.parts.pelvis = pelvis;
    this.parts.hips = pelvis;

    const torso = new THREE.Group();
    torso.position.set(0, 0.23, 0);
    pelvis.add(torso);
    this.parts.torso = torso;

    const head = new THREE.Group();
    head.position.set(0, 0.38, 0);
    torso.add(head);
    this.parts.head = head;

    const buildArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.245, 0.19, 0);
      torso.add(shoulder);
      const elbow = new THREE.Group();
      elbow.position.set(0, -0.26, 0);
      shoulder.add(elbow);
      const hand = new THREE.Group();
      hand.position.set(0, -0.26, 0);
      elbow.add(hand);
      return { shoulder, elbow, hand };
    };
    this.parts.leftArm = buildArm(-1);
    this.parts.rightArm = buildArm(1);
    this.parts.armL = this.parts.leftArm.shoulder;
    this.parts.armR = this.parts.rightArm.shoulder;
    this.parts.forearmL = this.parts.leftArm.elbow;
    this.parts.forearmR = this.parts.rightArm.elbow;

    const buildLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.11, -0.04, 0);
      pelvis.add(hip);
      const knee = new THREE.Group();
      knee.position.set(0, -0.42, 0);
      hip.add(knee);
      const foot = new THREE.Group();
      foot.position.set(0, -0.435, 0.058);
      knee.add(foot);
      return { hip, knee, foot };
    };
    this.parts.leftLeg = buildLeg(-1);
    this.parts.rightLeg = buildLeg(1);
    this.parts.legL = this.parts.leftLeg.hip;
    this.parts.legR = this.parts.rightLeg.hip;
    this.parts.shinL = this.parts.leftLeg.knee;
    this.parts.shinR = this.parts.rightLeg.knee;

    this._mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), m.cloth, pelvis, 'Anchor');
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

  dashGhost(colorHex = 0xffc84a) {
    const scene = this.root.parent;
    if (!scene) return;

    const source = this.fbxReady && this.fbxRoot ? this.fbxRoot : this.root;
    const ghost = SkeletonUtils.clone(source);

    const srcMap = new Map();
    source.traverse((o) => {
      if (o.name) srcMap.set(o.name, o);
    });
    ghost.traverse((o) => {
      const match = o.name ? srcMap.get(o.name) : null;
      if (match) {
        o.position.copy(match.position);
        o.quaternion.copy(match.quaternion);
        o.scale.copy(match.scale);
      }
    });

    this.root.updateMatrixWorld(true);
    const wp = new THREE.Vector3();
    const wq = new THREE.Quaternion();
    const ws = new THREE.Vector3();
    source.getWorldPosition(wp);
    source.getWorldQuaternion(wq);
    source.getWorldScale(ws);

    ghost.position.copy(wp);
    ghost.quaternion.copy(wq);
    ghost.scale.copy(ws);

    const ghostMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.28,
      depthWrite: false
    });

    ghost.traverse((o) => {
      if (o.isMesh) {
        o.frustumCulled = false;
        o.material = ghostMat;
      }
    });

    scene.add(ghost);

    const dirSign = this.root.rotation.y === 0 ? 1 : -1;
    gsap.to(ghost.position, {
      x: ghost.position.x - dirSign * 0.45,
      duration: 0.28,
      ease: 'power2.out'
    });
    gsap.to(ghostMat, {
      opacity: 0,
      duration: 0.3,
      ease: 'power2.in',
      onComplete: () => {
        scene.remove(ghost);
        ghostMat.dispose();
      }
    });
  }

  spawnAfterimage(colorHex = 0xffc84a) {
    this.dashGhost(colorHex);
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
    this.materials.silhouetteShader.uniforms.uEdgeStrength.value = form.stage >= 3 ? 3.2 : (form.stage >= 2 ? 3.0 : 2.4);

    const isUlt = form.stage >= 3;
    if (this.parts.cloakRoot) this.parts.cloakRoot.visible = this.isPlayer || isUlt;
    if (this.floatingOrbsGroup) this.floatingOrbsGroup.visible = isUlt;
    if (this.materials.cloak) {
      this.materials.cloak.emissive.setHex(isUlt ? 0xffa630 : 0x000000);
      this.materials.cloak.emissiveIntensity = isUlt ? 0.48 : 0.0;
    }
    if (this.twinBladeGroup && this.isPlayer) this.twinBladeGroup.visible = isUlt;
    if (this.leftKunai) this.leftKunai.visible = !isUlt;
  }

  setElementColor(hex) {
    this.elementHex = hex;
    if (this.elementColor.setHex && typeof hex === 'number') this.elementColor.setHex(hex);
    else this.elementColor.set(hex);

    this.materials.glow.color.copy(this.elementColor);
    this.materials.glow.emissive.copy(this.elementColor);
    this.materials.eyeGlow.color.copy(this.elementColor).multiplyScalar(1.45);
    this.parts.auraLight.color.copy(this.elementColor);
    this.materials.silhouetteShader.uniforms.uEdgeColor.value.copy(this.elementColor);

    if (this._chakraEmbers?.material) {
      this._chakraEmbers.material.color.copy(this.elementColor);
    }
    for (const trail of this._limbTrails) trail.setColor(this.elementHex);
    return this;
  }

  flashHit(hex = 0xff2a4c) {
    this.materials.silhouetteShader.uniforms.uEdgeColor.value.setHex(hex);
    setTimeout(() => {
      const form = FORM_STATS[this.formId] || FORM_STATS.basic;
      const normal = this.isPlayer ? (form.stage >= 3 ? 0xffd166 : this.elementHex) : this.elementHex;
      if (this.materials?.silhouetteShader) {
        this.materials.silhouetteShader.uniforms.uEdgeColor.value.setHex(normal);
      }
    }, 90);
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

    this.parts.auraLight.intensity = 1.15 + Math.sin(this._clock * 3.0) * 0.2 + wind * 0.04;

    if (this.floatingOrbsGroup?.visible) {
      for (let i = 0; i < this.floatingOrbs.length; i++) {
        const o = this.floatingOrbs[i];
        const a = o.baseAng + this._clock * 1.15;
        o.group.position.set(
          Math.cos(a) * 0.72,
          1.28 + Math.sin(a) * 0.56,
          -0.42
        );
        o.ring.rotation.y = this._clock * 2.5 + i;
      }
    }

    if (this._chakraEmbers) {
      const attr = this._chakraEmbers.geometry.attributes.position;
      const arr = attr.array;
      for (let i = 0; i < this._chakraEmberData.length; i++) {
        const p = this._chakraEmberData[i];
        p.y += p.speed * safeDt;
        p.ang += p.spin * safeDt;
        if (p.y > 1.65) p.y = 0.06;
        const spiralRad = p.rad * (1.0 - p.y * 0.22);
        arr[i * 3] = Math.cos(p.ang) * spiralRad;
        arr[i * 3 + 1] = p.y;
        arr[i * 3 + 2] = Math.sin(p.ang) * spiralRad;
      }
      attr.needsUpdate = true;
    }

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

    const sceneParent = this.root.parent;
    if (sceneParent) {
      for (const trail of this._limbTrails) trail.update(sceneParent);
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
    if (this._recoveryTL) {
      this._recoveryTL.kill();
      this._recoveryTL = null;
    }
    for (const u of this._unsubs) u?.();
    this._unsubs.length = 0;
    this.fbxMixer?.stopAllAction?.();
    for (const trail of this._limbTrails) trail.dispose();
    this._limbTrails.length = 0;

    this.root.traverse((o) => {
      if (o.geometry && !_sharedFBXGeometries.has(o.geometry)) {
        o.geometry.dispose?.();
      }
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) m.dispose?.();
      }
    });
  }
}

export default FighterRig;
