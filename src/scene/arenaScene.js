// KAGE FLASH — Shadow Fight 2 Multi-Theme Silhouette Dojo Arena (Pro Upgrade)
// Features: Deduplicated single-switch theme triggers (zero 2x sky flicker),
// deepened dark silhouette domain mode during GREAT combos, etched obsidian dojo floor,
// dual counter-rotating arcane seals, atmospheric horizon mist, and glowing Toro lanterns.

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';

const THEMES = [
  {
    id: 'golden_sunset',
    name: 'Golden Sunset Dojo',
    skyTop: '#160908',
    skyMid: '#9e3b17',
    skyHorizon: '#ffcf6e',
    fogColor: 0x3b170b,
    fogDensity: 0.017,
    rimColor: 0xffb347,
    rimIntensity: 3.4,
    fillColor: 0x7098b8,
    fillIntensity: 0.52,
    hemiSky: 0xffb86b,
    hemiGround: 0x0b0706,
    runeColor: 0xffd166,
    particleColor: 0xffbe55,
    mistColor: 0xff9a44
  },
  {
    id: 'crimson_blood_moon',
    name: 'Crimson Blood Moon',
    skyTop: '#080205',
    skyMid: '#520814',
    skyHorizon: '#c9182b',
    fogColor: 0x240409,
    fogDensity: 0.021,
    rimColor: 0xff2e4c,
    rimIntensity: 3.6,
    fillColor: 0x4b5370,
    fillIntensity: 0.45,
    hemiSky: 0xff4764,
    hemiGround: 0x090204,
    runeColor: 0xff3b5c,
    particleColor: 0xff5a36,
    mistColor: 0xa61224
  },
  {
    id: 'emerald_bamboo_mist',
    name: 'Emerald Bamboo Mist',
    skyTop: '#041212',
    skyMid: '#124e4b',
    skyHorizon: '#6de3c3',
    fogColor: 0x0b2a29,
    fogDensity: 0.022,
    rimColor: 0x7fffd4,
    rimIntensity: 3.1,
    fillColor: 0x6ba6a8,
    fillIntensity: 0.52,
    hemiSky: 0x8ef5d4,
    hemiGround: 0x040d0c,
    runeColor: 0x38f2b8,
    particleColor: 0xa6ffcb,
    mistColor: 0x2bc49f
  },
  {
    id: 'midnight_storm_temple',
    name: 'Midnight Storm Temple',
    skyTop: '#050712',
    skyMid: '#152042',
    skyHorizon: '#4e6fa8',
    fogColor: 0x0a1024,
    fogDensity: 0.02,
    rimColor: 0x70b5ff,
    rimIntensity: 3.2,
    fillColor: 0x5c7399,
    fillIntensity: 0.5,
    hemiSky: 0x85a9e6,
    hemiGround: 0x05070e,
    runeColor: 0x4dd2ff,
    particleColor: 0x99ccff,
    mistColor: 0x335c99
  },
  {
    id: 'sacred_sakura_twilight',
    name: 'Sacred Sakura Twilight',
    skyTop: '#0d0618',
    skyMid: '#5a2254',
    skyHorizon: '#f28cb1',
    fogColor: 0x260f29,
    fogDensity: 0.018,
    rimColor: 0xff9ec7,
    rimIntensity: 3.3,
    fillColor: 0x786899,
    fillIntensity: 0.5,
    hemiSky: 0xffb3d4,
    hemiGround: 0x0b050f,
    runeColor: 0xff7eb9,
    particleColor: 0xffb7d5,
    mistColor: 0xc2548a
  }
];

export class ArenaScene {
  constructor() {
    this.scene = null;
    this.renderer = null;
    this.root = new THREE.Group();
    this.bgGroup = new THREE.Group();

    this.themeIndex = 0;
    this.themeGroups = [];
    this.skyBackdrop = null;
    this.skyCanvas = null;
    this.skyCtx = null;
    this.skyTex = null;

    this.rimLight = null;
    this.backLight = null;
    this.hemiLight = null;
    this.ambientLight = null;

    this.runeLineMat = null;
    this.runeEdgeGlowMat = null;
    this.floorEmblem = null;
    this.floorEmblemOuter = null;
    this.mistMat = null;
    this._mistMesh = null;

    this._swayItems = [];
    this._lanternCores = [];
    this._emberPoints = null;
    this._embersData = [];
    this._rainLines = null;
    this._rainData = [];
    this._lightningTimer = 2.5;
    this._lightningFlash = 0;
    this._rimFlash = 0;
    this._silhouetteBlend = 0;
    this._greatDomainTarget = 0;
    this._greatDomainBlend = 0;
    this._lastThemeSwitchAt = 0;
    this._t = 0;
    this._initialized = false;

    this._baseRimIntensity = 3.2;
    this._baseFillIntensity = 0.5;
    this._baseHemiIntensity = 0.45;
    this._baseAmbientIntensity = 0.22;
  }

  init(scene, renderer) {
    if (this._initialized) return;
    this._initialized = true;
    this.scene = scene;
    this.renderer = renderer;

    this.scene.background = new THREE.Color(0x090c10);
    this.scene.fog = new THREE.FogExp2(THEMES[0].fogColor, THEMES[0].fogDensity);

    scene.add(this.root);
    this.root.add(this.bgGroup);

    this._buildLights();
    this._buildSkyBackdrop();
    this._buildFlatSilhouetteGround();
    this._buildAllThemes();
    this._buildHorizonMist();
    this._buildAtmosphericParticles();

    this.setTheme(0);

    bus.on('finisher:impact', () => this._flashRim());
    bus.on(CONST.EVENTS.CLASH_START, () => this._flashRim());

    bus.on(CONST.EVENTS.GREAT_START, () => {
      this._greatDomainTarget = 1.0;
    });
    bus.on(CONST.EVENTS.GREAT_END || 'great:end', () => {
      this._greatDomainTarget = 0;
    });
    bus.on(CONST.EVENTS.ROUND_END, () => {
      this._greatDomainTarget = 0;
    });

    // Deduplicated single-switch theme triggers (450ms guard eliminates 2x sky flicker)
    const onRoundOrDojoSwitch = () => {
      const now = performance.now();
      if (now - this._lastThemeSwitchAt < 450) return;
      this._lastThemeSwitchAt = now;
      this.setRandomTheme();
    };
    bus.on(CONST.EVENTS.ROUND_START || 'round:start', onRoundOrDojoSwitch);
    bus.on('game:enter_dojo', onRoundOrDojoSwitch);
  }

  _buildLights() {
    this.hemiLight = new THREE.HemisphereLight(0xffb86b, 0x0b0706, this._baseHemiIntensity);
    this.scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight(0xffffff, this._baseAmbientIntensity);
    this.scene.add(this.ambientLight);

    this.rimLight = new THREE.DirectionalLight(0xffb347, this._baseRimIntensity);
    this.rimLight.position.set(0, 8.5, -14);
    this.rimLight.castShadow = true;
    this.rimLight.shadow.mapSize.set(1024, 1024);
    this.rimLight.shadow.camera.near = 1;
    this.rimLight.shadow.camera.far = 42;
    const d = 14;
    this.rimLight.shadow.camera.left = -d;
    this.rimLight.shadow.camera.right = d;
    this.rimLight.shadow.camera.top = d;
    this.rimLight.shadow.camera.bottom = -d;
    this.rimLight.shadow.bias = -0.0005;
    this.scene.add(this.rimLight);

    this.backLight = new THREE.DirectionalLight(0x7098b8, this._baseFillIntensity);
    this.backLight.position.set(4, 4, 14);
    this.scene.add(this.backLight);
  }

  _buildSkyBackdrop() {
    this.skyCanvas = document.createElement('canvas');
    this.skyCanvas.width = 16;
    this.skyCanvas.height = 256;
    this.skyCtx = this.skyCanvas.getContext('2d');
    this.skyTex = new THREE.CanvasTexture(this.skyCanvas);
    this.skyTex.colorSpace = THREE.SRGBColorSpace;

    const skyGeo = new THREE.PlaneGeometry(118, 46);
    const skyMat = new THREE.MeshBasicMaterial({
      map: this.skyTex,
      fog: false,
      depthWrite: false
    });
    this.skyBackdrop = new THREE.Mesh(skyGeo, skyMat);
    this.skyBackdrop.position.set(0, 10.0, -36);
    this.bgGroup.add(this.skyBackdrop);
  }

  _paintSkyGradient(theme) {
    if (!this.skyCtx || !this.skyTex) return;
    const grad = this.skyCtx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, theme.skyTop);
    grad.addColorStop(0.55, theme.skyMid);
    grad.addColorStop(0.92, theme.skyHorizon);
    grad.addColorStop(1.0, '#06080c');
    this.skyCtx.fillStyle = grad;
    this.skyCtx.fillRect(0, 0, 16, 256);
    this.skyTex.needsUpdate = true;
  }

  _createDojoFloorTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#06080d';
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 2;
    const step = 64;
    for (let i = 0; i <= 512; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(16, 8);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _buildFlatSilhouetteGround() {
    const BOUNDARY_X = CONST.ARENA?.BOUNDARY_X || 9.0;
    const BOUNDARY_Z = CONST.ARENA?.BOUNDARY_Z || 3.6;

    const floorTex = this._createDojoFloorTexture();
    const groundGeo = new THREE.PlaneGeometry(96, 50);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x090c14,
      map: floorTex,
      roughness: 0.68,
      metalness: 0.25
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.position.set(0, 0, -4);
    ground.receiveShadow = true;
    this.root.add(ground);

    const horizonGeo = new THREE.PlaneGeometry(96, 3.2);
    const horizonMat = new THREE.MeshBasicMaterial({ color: 0x040608, fog: false });
    const horizonLip = new THREE.Mesh(horizonGeo, horizonMat);
    horizonLip.position.set(0, -1.62, 1.5);
    this.root.add(horizonLip);

    const lineGeo = new THREE.PlaneGeometry(BOUNDARY_X * 2, 0.05);
    lineGeo.rotateX(-Math.PI / 2);
    this.runeLineMat = new THREE.MeshBasicMaterial({
      color: CONST.COLORS?.RUNE_GOLD || 0xffd166,
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const frontRuneLine = new THREE.Mesh(lineGeo, this.runeLineMat);
    frontRuneLine.position.set(0, 0.012, BOUNDARY_Z);
    this.root.add(frontRuneLine);

    const backRuneLine = new THREE.Mesh(lineGeo, this.runeLineMat);
    backRuneLine.position.set(0, 0.012, -BOUNDARY_Z);
    this.root.add(backRuneLine);

    this.runeEdgeGlowMat = new THREE.MeshBasicMaterial({
      color: CONST.COLORS?.RUNE_GOLD || 0xffd166,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    for (const side of [-1, 1]) {
      const marker = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 1.05), this.runeEdgeGlowMat);
      marker.position.set(side * BOUNDARY_X, 0.52, -1.8);
      this.root.add(marker);

      const cap = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.19, 16), this.runeEdgeGlowMat);
      cap.position.set(side * BOUNDARY_X, 1.18, -1.8);
      this.root.add(cap);
    }

    const emblemGeo = new THREE.RingGeometry(1.65, 1.78, 48);
    emblemGeo.rotateX(-Math.PI / 2);
    this.floorEmblem = new THREE.Mesh(emblemGeo, this.runeLineMat);
    this.floorEmblem.position.set(0, 0.01, 0);
    this.root.add(this.floorEmblem);

    const outerGeo = new THREE.RingGeometry(2.35, 2.42, 6);
    outerGeo.rotateX(-Math.PI / 2);
    this.floorEmblemOuter = new THREE.Mesh(outerGeo, this.runeEdgeGlowMat);
    this.floorEmblemOuter.position.set(0, 0.009, 0);
    this.root.add(this.floorEmblemOuter);
  }

  _buildHorizonMist() {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 128;
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0.0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.22)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 16, 128);

    const mistTex = new THREE.CanvasTexture(c);
    this.mistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      color: 0xff9a44,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    });
    this._mistMesh = new THREE.Mesh(new THREE.PlaneGeometry(78, 5.5), this.mistMat);
    this._mistMesh.position.set(0, 1.4, -14.5);
    this.bgGroup.add(this._mistMesh);
  }

  _buildAllThemes() {
    const silDark = new THREE.MeshBasicMaterial({ color: 0x05070a });
    const silMid = new THREE.MeshBasicMaterial({ color: 0x0a0d13 });
    const silFar = new THREE.MeshBasicMaterial({ color: 0x121620 });

    const makeLantern = (x, z, glowHex = 0xffb35c) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.75, 0.32), silDark);
      stand.position.y = 0.875;
      g.add(stand);

      const coreMat = new THREE.MeshBasicMaterial({ color: glowHex });
      const core = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.24), coreMat);
      core.position.y = 1.92;
      g.add(core);
      this._lanternCores.push({ mat: coreMat, baseHex: glowHex, phase: x * 0.8 });

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.36, 4), silDark);
      cap.position.y = 2.24;
      cap.rotation.y = Math.PI / 4;
      g.add(cap);
      return g;
    };

    const makePagoda = (x, z, scale = 1, mat = silMid) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.scale.setScalar(scale);

      const base = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.8, 0.5), mat);
      base.position.y = 1.4;
      g.add(base);

      for (let tier = 0; tier < 3; tier++) {
        const w = 4.6 - tier * 0.95;
        const y = 2.9 + tier * 1.45;
        const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.65, 1.05, 4), mat);
        roof.position.y = y;
        roof.rotation.y = Math.PI / 4;
        g.add(roof);

        if (tier < 2) {
          const wall = new THREE.Mesh(new THREE.BoxGeometry(w * 0.55, 1.2, 0.4), mat);
          wall.position.y = y + 0.65;
          g.add(wall);
        }
      }
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.1, 1.4, 5), mat);
      spire.position.y = 6.9;
      g.add(spire);
      return g;
    };

    const makeTorii = (x, z, scale = 1, mat = silMid) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.scale.setScalar(scale);
      for (const s of [-1, 1]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 5.2, 6), mat);
        col.position.set(s * 1.65, 2.6, 0);
        g.add(col);
      }
      const topBeam = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.34, 0.36), mat);
      topBeam.position.y = 5.1;
      g.add(topBeam);
      const subBeam = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.24, 0.28), mat);
      subBeam.position.y = 4.25;
      g.add(subBeam);
      return g;
    };

    const makeBamboo = (x, z, height, radius, tilt, mat) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0, z);
      pivot.rotation.z = tilt;
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.72, radius, height, 6), mat);
      stalk.position.y = height * 0.5;
      pivot.add(stalk);

      for (let i = 0; i < 4; i++) {
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.85, 3), mat);
        const side = i % 2 === 0 ? 1 : -1;
        leaf.position.set(side * 0.35, height * (0.45 + i * 0.13), 0);
        leaf.rotation.z = -side * 1.05;
        pivot.add(leaf);
      }
      this._swayItems.push({ obj: pivot, baseRot: tilt, phase: x * 0.7 + z * 0.3 });
      return pivot;
    };

    const addMountains = (group, mat, z = -26, count = 7, heightBase = 7) => {
      for (let i = -Math.floor(count / 2); i <= Math.floor(count / 2); i++) {
        const h = heightBase + (Math.abs(i * 1.7) % 5);
        const m = new THREE.Mesh(new THREE.ConeGeometry(6.5, h, 4), mat);
        m.position.set(i * 8.5, h * 0.42, z - Math.abs(i) * 1.2);
        m.rotation.y = 0.4 + i * 0.3;
        group.add(m);
      }
    };

    // ---- THEME 0: GOLDEN SUNSET DOJO ----
    const g0 = new THREE.Group();
    const sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(7.2, 48),
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.75, fog: false, depthWrite: false })
    );
    sunDisc.position.set(0, 5.2, -31);
    g0.add(sunDisc);
    const sunHalo = new THREE.Mesh(
      new THREE.CircleGeometry(11.2, 48),
      new THREE.MeshBasicMaterial({ color: 0xff8c42, transparent: true, opacity: 0.25, fog: false, depthWrite: false })
    );
    sunHalo.position.set(0, 5.2, -31.5);
    g0.add(sunHalo);
    addMountains(g0, silFar, -27, 7, 6.2);
    g0.add(makePagoda(-11.5, -13, 1.15, silDark));
    g0.add(makePagoda(12.2, -16, 0.95, silMid));
    g0.add(makeLantern(-8.2, -5.2, 0xffc857));
    g0.add(makeLantern(8.2, -5.2, 0xffc857));
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        g0.add(makeBamboo(s * (8.5 + i * 1.25), -8 - (i % 3) * 3.5, 10 + (i % 3) * 2.2, 0.14, s * 0.04, silDark));
      }
    }
    this.bgGroup.add(g0);
    this.themeGroups.push(g0);

    // ---- THEME 1: CRIMSON BLOOD MOON ----
    const g1 = new THREE.Group();
    const bloodMoon = new THREE.Mesh(
      new THREE.CircleGeometry(7.8, 48),
      new THREE.MeshBasicMaterial({ color: 0xff1e38, transparent: true, opacity: 0.84, fog: false, depthWrite: false })
    );
    bloodMoon.position.set(0, 5.8, -31);
    g1.add(bloodMoon);
    const bloodCorona = new THREE.Mesh(
      new THREE.CircleGeometry(11.8, 48),
      new THREE.MeshBasicMaterial({ color: 0x9e0b1f, transparent: true, opacity: 0.35, fog: false, depthWrite: false })
    );
    bloodCorona.position.set(0, 5.8, -31.4);
    g1.add(bloodCorona);
    addMountains(g1, silFar, -26, 7, 7.5);
    g1.add(makeTorii(0, -14, 1.35, silMid));
    g1.add(makeTorii(-11.5, -10, 0.95, silDark));
    g1.add(makeTorii(11.5, -10, 0.95, silDark));
    g1.add(makeLantern(-7.6, -5.4, 0xff3b5c));
    g1.add(makeLantern(7.6, -5.4, 0xff3b5c));
    for (const side of [-1, 1]) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.42, 6.2, 6), silDark);
      trunk.position.set(side * 12.2, 3.0, -7.5);
      trunk.rotation.z = -side * 0.14;
      g1.add(trunk);
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.18, 4.2, 5), silDark);
      branch.position.set(side * 10.6, 5.1, -7.5);
      branch.rotation.z = side * 0.95;
      g1.add(branch);
    }
    this.bgGroup.add(g1);
    this.themeGroups.push(g1);

    // ---- THEME 2: EMERALD BAMBOO MIST ----
    const g2 = new THREE.Group();
    const jadeMoon = new THREE.Mesh(
      new THREE.CircleGeometry(6.2, 48),
      new THREE.MeshBasicMaterial({ color: 0xb8ffea, transparent: true, opacity: 0.56, fog: false, depthWrite: false })
    );
    jadeMoon.position.set(-2.5, 6.4, -31);
    g2.add(jadeMoon);
    addMountains(g2, silFar, -28, 6, 5.5);
    g2.add(makePagoda(9.5, -17, 1.05, silMid));
    for (let i = -12; i <= 12; i++) {
      if (Math.abs(i) < 2) continue;
      const z = -7 - (Math.abs(i * 3) % 12);
      const mat = z < -12 ? silMid : silDark;
      g2.add(makeBamboo(i * 1.45, z, 11 + (Math.abs(i) % 4) * 1.8, 0.13 + (Math.abs(i) % 2) * 0.04, (i % 3 - 1) * 0.04, mat));
    }
    this.bgGroup.add(g2);
    this.themeGroups.push(g2);

    // ---- THEME 3: MIDNIGHT STORM TEMPLE ----
    const g3 = new THREE.Group();
    const stormGlow = new THREE.Mesh(
      new THREE.CircleGeometry(9.2, 40),
      new THREE.MeshBasicMaterial({ color: 0x6ba6ff, transparent: true, opacity: 0.22, fog: false, depthWrite: false })
    );
    stormGlow.position.set(0, 6.5, -31);
    g3.add(stormGlow);
    addMountains(g3, silFar, -26, 7, 9.2);
    g3.add(makePagoda(0, -18, 1.35, silMid));
    g3.add(makeTorii(-10.5, -11, 1.05, silDark));
    g3.add(makeTorii(10.5, -11, 1.05, silDark));
    g3.add(makeLantern(-8.0, -5.2, 0x4dd2ff));
    g3.add(makeLantern(8.0, -5.2, 0x4dd2ff));
    for (let i = -7; i <= 7; i++) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.3, 0.32), silDark);
      post.position.set(i * 2.3, 0.65, -6.5);
      g3.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(34, 0.16, 0.22), silDark);
    rail.position.set(0, 1.1, -6.5);
    g3.add(rail);
    this.bgGroup.add(g3);
    this.themeGroups.push(g3);

    // ---- THEME 4: SACRED SAKURA TWILIGHT ----
    const g4 = new THREE.Group();
    const roseMoon = new THREE.Mesh(
      new THREE.CircleGeometry(6.8, 48),
      new THREE.MeshBasicMaterial({ color: 0xffc2dd, transparent: true, opacity: 0.7, fog: false, depthWrite: false })
    );
    roseMoon.position.set(2.2, 5.8, -31);
    g4.add(roseMoon);
    addMountains(g4, silFar, -27, 7, 6.4);
    g4.add(makeTorii(-8.5, -14, 1.1, silMid));
    for (const side of [-1, 1]) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.5, 5.4, 6), silDark);
      trunk.position.set(side * 11.2, 2.7, -8.5);
      trunk.rotation.z = -side * 0.12;
      g4.add(trunk);
      const canopyPositions = [
        [side * 9.5, 5.8, -8.2, 2.4],
        [side * 11.8, 6.4, -8.6, 2.6],
        [side * 7.6, 5.1, -8.0, 1.7]
      ];
      for (const [cx, cy, cz, r] of canopyPositions) {
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), silDark);
        puff.scale.set(1.25, 0.65, 0.6);
        puff.position.set(cx, cy, cz);
        g4.add(puff);
      }
      g4.add(makeLantern(side * 7.4, -5.2, 0xffb35c));
    }
    this.bgGroup.add(g4);
    this.themeGroups.push(g4);
  }

  _buildAtmosphericParticles() {
    const COUNT = 64;
    const positions = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      const x = (Math.random() - 0.5) * 26;
      const y = 0.4 + Math.random() * 7.5;
      const z = -1.5 + (Math.random() - 0.5) * 14;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      this._embersData.push({
        x, y, z,
        speed: 0.25 + Math.random() * 0.65,
        phase: Math.random() * Math.PI * 2
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffbe55,
      size: 0.14,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this._emberPoints = new THREE.Points(geo, mat);
    this.root.add(this._emberPoints);

    const RAIN_COUNT = 75;
    const rainPos = new Float32Array(RAIN_COUNT * 6);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const x = (Math.random() - 0.5) * 28;
      const y = Math.random() * 12;
      const z = -1 - Math.random() * 12;
      this._rainData.push({ x, y, z, speed: 15 + Math.random() * 7 });
      rainPos[i * 6] = x;
      rainPos[i * 6 + 1] = y;
      rainPos[i * 6 + 2] = z;
      rainPos[i * 6 + 3] = x - 0.18;
      rainPos[i * 6 + 4] = y + 0.65;
      rainPos[i * 6 + 5] = z;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0x99ccff,
      transparent: true,
      opacity: 0.36,
      depthWrite: false
    });
    this._rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this._rainLines.visible = false;
    this.root.add(this._rainLines);
  }

  setRandomTheme() {
    if (THEMES.length <= 1) return this.setTheme(0);
    let next = Math.floor(Math.random() * THEMES.length);
    if (next === this.themeIndex) {
      next = (next + 1 + Math.floor(Math.random() * (THEMES.length - 1))) % THEMES.length;
    }
    return this.setTheme(next);
  }

  setTheme(index = 0) {
    const safeIdx = ((index % THEMES.length) + THEMES.length) % THEMES.length;
    this.themeIndex = safeIdx;
    const theme = THEMES[safeIdx];

    this.themeGroups.forEach((g, i) => {
      g.visible = i === safeIdx;
    });

    this._paintSkyGradient(theme);

    if (this.scene?.fog) {
      this.scene.fog.color.setHex(theme.fogColor);
      this.scene.fog.density = theme.fogDensity;
    }

    this._baseRimIntensity = theme.rimIntensity;
    this._baseFillIntensity = theme.fillIntensity;
    this._baseHemiIntensity = 0.45;
    this._baseAmbientIntensity = 0.22;

    if (this.rimLight) {
      this.rimLight.color.setHex(theme.rimColor);
      this.rimLight.intensity = theme.rimIntensity;
    }
    if (this.backLight) {
      this.backLight.color.setHex(theme.fillColor);
      this.backLight.intensity = theme.fillIntensity;
    }
    if (this.hemiLight) {
      this.hemiLight.color.setHex(theme.hemiSky);
      this.hemiLight.groundColor.setHex(theme.hemiGround);
      this.hemiLight.intensity = this._baseHemiIntensity;
    }
    if (this.runeLineMat) this.runeLineMat.color.setHex(theme.runeColor);
    if (this.runeEdgeGlowMat) this.runeEdgeGlowMat.color.setHex(theme.runeColor);
    if (this.mistMat) this.mistMat.color.setHex(theme.mistColor || theme.runeColor);
    if (this._emberPoints) this._emberPoints.material.color.setHex(theme.particleColor);
    if (this._rainLines) this._rainLines.visible = theme.id === 'midnight_storm_temple';

    bus.emit('arena:theme_changed', { index: safeIdx, id: theme.id, name: theme.name });
    return theme;
  }

  _flashRim() {
    this._rimFlash = 1.0;
  }

  applySilhouetteBlend(blend) {
    this._silhouetteBlend = THREE.MathUtils.clamp(blend, 0, 1);
    const b = Math.max(this._silhouetteBlend, this._greatDomainBlend);
    const theme = THEMES[this.themeIndex];

    if (this.rimLight) {
      this.rimLight.intensity = this._baseRimIntensity * (1 + b * 1.15);
      this.rimLight.color.setHex(theme.rimColor).lerp(new THREE.Color(0xffd166), b);
    }
    if (this.backLight) {
      this.backLight.intensity = this._baseFillIntensity * (1 - b * 0.88);
    }
    if (this.hemiLight) {
      this.hemiLight.intensity = this._baseHemiIntensity * (1 - b * 0.88);
    }
    if (this.ambientLight) {
      this.ambientLight.intensity = this._baseAmbientIntensity * (1 - b * 0.92);
    }
    if (this.skyBackdrop) {
      this.skyBackdrop.material.color.setHex(0xffffff).lerp(new THREE.Color(0x070312), b * 0.96);
    }
    if (this.scene?.fog) {
      this.scene.fog.color.setHex(theme.fogColor).lerp(new THREE.Color(0x04010a), b * 0.94);
      this.scene.fog.density = theme.fogDensity * (1 + b * 0.45);
    }
    if (this.mistMat) {
      this.mistMat.opacity = 0.45 * (1 - b * 0.65);
    }
    if (this.runeLineMat) {
      this.runeLineMat.color.setHex(theme.runeColor).lerp(new THREE.Color(0xc77dff), b * 0.75);
      this.runeLineMat.opacity = 0.6 + b * 0.35;
    }
  }

  update(dt, rawDt = dt) {
    this._t += rawDt;
    const theme = THEMES[this.themeIndex];

    if (Math.abs(this._greatDomainTarget - this._greatDomainBlend) > 0.002) {
      this._greatDomainBlend += (this._greatDomainTarget - this._greatDomainBlend) * Math.min(1, rawDt * 8.5);
      this.applySilhouetteBlend(this._silhouetteBlend);
    }

    if (this.floorEmblem) {
      this.floorEmblem.rotation.z += rawDt * 0.22;
    }
    if (this.floorEmblemOuter) {
      this.floorEmblemOuter.rotation.z -= rawDt * 0.14;
    }

    if (this._mistMesh) {
      this._mistMesh.position.x = Math.sin(this._t * 0.18) * 3.5;
    }

    for (let i = 0; i < this._lanternCores.length; i++) {
      const l = this._lanternCores[i];
      const pulse = 0.85 + Math.sin(this._t * 5.2 + l.phase) * 0.15;
      l.mat.color.setHex(l.baseHex).multiplyScalar(pulse);
    }

    for (let i = 0; i < this._swayItems.length; i++) {
      const s = this._swayItems[i];
      if (!s.obj.parent?.visible) continue;
      s.obj.rotation.z = s.baseRot + Math.sin(this._t * 1.35 + s.phase) * 0.032;
    }

    if (theme.id === 'midnight_storm_temple') {
      this._lightningTimer -= rawDt;
      if (this._lightningTimer <= 0) {
        this._lightningTimer = 3.2 + Math.random() * 4.5;
        this._lightningFlash = 1.0;
      }
    }
    if (this._lightningFlash > 0) {
      this._lightningFlash = Math.max(0, this._lightningFlash - rawDt * 4.8);
    }
    if (this._rimFlash > 0) {
      this._rimFlash = Math.max(0, this._rimFlash - rawDt * 3.5);
    }

    if (this.rimLight) {
      const b = Math.max(this._silhouetteBlend, this._greatDomainBlend);
      const base = this._baseRimIntensity * (1 + b * 1.15);
      this.rimLight.intensity = base + this._rimFlash * 2.4 + this._lightningFlash * 3.2;
    }

    if (this._emberPoints) {
      const isSakura = theme.id === 'sacred_sakura_twilight';
      const attr = this._emberPoints.geometry.attributes.position;
      const arr = attr.array;
      for (let i = 0; i < this._embersData.length; i++) {
        const e = this._embersData[i];
        if (isSakura) {
          e.y -= e.speed * 0.65 * rawDt;
          e.x += Math.sin(this._t * 1.4 + e.phase) * 0.45 * rawDt;
          if (e.y < 0.2) e.y = 8.2;
        } else {
          e.y += e.speed * rawDt;
          if (e.y > 8.4) e.y = 0.2;
        }
        arr[i * 3] = e.x + Math.sin(this._t * 1.6 + e.phase) * 0.35;
        arr[i * 3 + 1] = e.y;
        arr[i * 3 + 2] = e.z;
      }
      attr.needsUpdate = true;
    }

    if (this._rainLines && this._rainLines.visible) {
      const attr = this._rainLines.geometry.attributes.position;
      const arr = attr.array;
      for (let i = 0; i < this._rainData.length; i++) {
        const r = this._rainData[i];
        r.y -= r.speed * rawDt;
        r.x -= r.speed * 0.26 * rawDt;
        if (r.y < 0) {
          r.y = 10.5 + Math.random() * 2;
          r.x = (Math.random() - 0.5) * 28;
        }
        arr[i * 6] = r.x;
        arr[i * 6 + 1] = r.y;
        arr[i * 6 + 2] = r.z;
        arr[i * 6 + 3] = r.x - 0.18;
        arr[i * 6 + 4] = r.y + 0.65;
        arr[i * 6 + 5] = r.z;
      }
      attr.needsUpdate = true;
    }
  }
}

export const arenaScene = new ArenaScene();