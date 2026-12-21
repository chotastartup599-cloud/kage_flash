// KAGE FLASH — Fixed Small Shadow Fight Style Dojo/Temple Arena
// Dark stone platform, bamboo/temple silhouettes, giant sun/moon rim light, fog, floating embers.

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';

export class ArenaScene {
  constructor() {
    this.scene = null;
    this.renderer = null;
    this.root = new THREE.Group();
    this.bgGroup = new THREE.Group();
    this.moonMesh = null;
    this.rimLight = null;
    this.backLight = null;
    this.hemiLight = null;
    this.ambientLight = null;
    this.emberPoints = null;
    this.runeRing = null;
    this._embersData = [];
    this._t = 0;
    this._initialized = false;

    this._baseRimIntensity = 2.8;
    this._baseHemiIntensity = 0.42;
    this._baseAmbientIntensity = 0.28;
  }

  init(scene, renderer) {
    if (this._initialized) return;
    this._initialized = true;
    this.scene = scene;
    this.renderer = renderer;

    this.scene.background = new THREE.Color(0x0b1016);
    this.scene.fog = new THREE.FogExp2(CONST.COLORS.FOG, 0.018);

    scene.add(this.root);
    this.root.add(this.bgGroup);

    this._buildLights();
    this._buildFloor();
    this._buildBoundary();
    this._buildBackground();
    this._buildEmbers();

    // Finisher / Great impact pe light flash pulse
    bus.on('finisher:impact', () => this._flashRim());
    bus.on(CONST.EVENTS.CLASH_START, () => this._flashRim());
  }

  _buildLights() {
    this.hemiLight = new THREE.HemisphereLight(0x9bb8d3, 0x1a1410, this._baseHemiIntensity);
    this.scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight(0xffffff, this._baseAmbientIntensity);
    this.scene.add(this.ambientLight);

    // Strong warm/gold back-rim light (Shadow Fight silhouette look)
    this.rimLight = new THREE.DirectionalLight(0xff8c42, this._baseRimIntensity);
    this.rimLight.position.set(-6, 10, -14);
    this.rimLight.castShadow = true;
    this.rimLight.shadow.mapSize.set(1024, 1024);
    this.rimLight.shadow.camera.near = 1;
    this.rimLight.shadow.camera.far = 40;
    const d = 14;
    this.rimLight.shadow.camera.left = -d;
    this.rimLight.shadow.camera.right = d;
    this.rimLight.shadow.camera.top = d;
    this.rimLight.shadow.camera.bottom = -d;
    this.rimLight.shadow.bias = -0.0005;
    this.scene.add(this.rimLight);

    // Front-side cool fill light so characters stay readable
    this.backLight = new THREE.DirectionalLight(0x7ad7f0, 0.9);
    this.backLight.position.set(8, 6, 12);
    this.scene.add(this.backLight);
  }

  _buildFloor() {
    const { WIDTH, DEPTH, BOUNDARY_X, BOUNDARY_Z } = CONST.ARENA;

    // Procedural dark stone/wood floor texture
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#151a20';
      ctx.fillRect(0, 0, 512, 256);
      // Subtle planks / stone bands
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#191f26' : '#12161b';
        ctx.fillRect(0, i * 16, 512, 16);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(0, i * 16, 512, 2);
      }
      // Slanted dojo markings
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.08)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 128);
      ctx.lineTo(512, 128);
      ctx.stroke();
    }
    const floorTex = new THREE.CanvasTexture(canvas);
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(3, 2);

    const floorGeo = new THREE.BoxGeometry(WIDTH, 0.5, DEPTH);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.25
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(0, -0.25, 0);
    floor.receiveShadow = true;
    this.root.add(floor);

    // Outer dark ground abyss
    const outerGeo = new THREE.PlaneGeometry(60, 40);
    outerGeo.rotateX(-Math.PI / 2);
    const outerMat = new THREE.MeshBasicMaterial({ color: 0x040609 });
    const outer = new THREE.Mesh(outerGeo, outerMat);
    outer.position.y = -0.52;
    this.root.add(outer);
  }

  _buildBoundary() {
    const { BOUNDARY_X, BOUNDARY_Z } = CONST.ARENA;
    const ringGeo = new THREE.EdgesGeometry(
      new THREE.BoxGeometry(BOUNDARY_X * 2, 0.06, BOUNDARY_Z * 2)
    );
    const ringMat = new THREE.LineBasicMaterial({
      color: CONST.COLORS.RUNE_GOLD,
      transparent: true,
      opacity: 0.55
    });
    this.runeRing = new THREE.LineSegments(ringGeo, ringMat);
    this.runeRing.position.y = 0.04;
    this.root.add(this.runeRing);

    // Glowing floor center emblem
    const emblemGeo = new THREE.RingGeometry(1.6, 1.78, 32);
    emblemGeo.rotateX(-Math.PI / 2);
    const emblemMat = new THREE.MeshBasicMaterial({
      color: CONST.COLORS.RUNE_GOLD,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.emblem = new THREE.Mesh(emblemGeo, emblemMat);
    this.emblem.position.y = 0.02;
    this.root.add(this.emblem);
  }

  _buildBackground() {
    // Giant glowing sunset/moon disc behind arena
    const moonGeo = new THREE.CircleGeometry(8.5, 48);
    const moonMat = new THREE.MeshBasicMaterial({
      color: 0xffb35c,
      transparent: true,
      opacity: 0.28,
      depthWrite: false
    });
    this.moonMesh = new THREE.Mesh(moonGeo, moonMat);
    this.moonMesh.position.set(0, 7.5, -18);
    this.bgGroup.add(this.moonMesh);

    const moonInnerGeo = new THREE.CircleGeometry(5.2, 40);
    const moonInnerMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.35,
      depthWrite: false
    });
    const moonInner = new THREE.Mesh(moonInnerGeo, moonInnerMat);
    moonInner.position.set(0, 7.5, -17.8);
    this.bgGroup.add(moonInner);

    // Distant pagoda / temple silhouette layers
    const silMat = new THREE.MeshBasicMaterial({ color: 0x070b0f });
    const midMat = new THREE.MeshBasicMaterial({ color: 0x0c1218 });

    // Distant mountains
    for (let i = -3; i <= 3; i++) {
      const mGeo = new THREE.ConeGeometry(5.5 + (i % 2) * 1.5, 11 + Math.abs(i) * 2, 5);
      const m = new THREE.Mesh(mGeo, silMat);
      m.position.set(i * 8.2, 2.5, -22 - Math.abs(i) * 2);
      m.rotation.y = i * 0.4;
      this.bgGroup.add(m);
    }

    // Bamboo stalks silhouettes left & right
    for (let side of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        const h = 11 + (i % 3) * 2.2;
        const stalkGeo = new THREE.CylinderGeometry(0.14, 0.18, h, 6);
        const stalk = new THREE.Mesh(stalkGeo, midMat);
        const x = side * (10.5 + i * 1.15);
        const z = -7.5 - (i % 2) * 3.5;
        stalk.position.set(x, h / 2 - 0.5, z);
        stalk.rotation.z = side * (0.04 + (i % 3) * 0.02);
        this.bgGroup.add(stalk);
      }
    }

    // Pagoda roof silhouettes on left/right foreground edges
    for (let side of [-1, 1]) {
      const roofGeo = new THREE.ConeGeometry(3.4, 2.2, 4);
      const roof = new THREE.Mesh(roofGeo, silMat);
      roof.position.set(side * 12.5, 5.2, -5);
      roof.rotation.y = Math.PI / 4;
      this.bgGroup.add(roof);

      const pillarGeo = new THREE.BoxGeometry(1.1, 6.4, 1.1);
      const pillar = new THREE.Mesh(pillarGeo, silMat);
      pillar.position.set(side * 12.5, 2.2, -5);
      this.bgGroup.add(pillar);
    }
  }

  _buildEmbers() {
    const COUNT = 48;
    const positions = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      const x = (Math.random() - 0.5) * 24;
      const y = 0.5 + Math.random() * 7;
      const z = -2 + (Math.random() - 0.5) * 10;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      this._embersData.push({
        x, y, z,
        speed: 0.25 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffb35c,
      size: 0.14,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.emberPoints = new THREE.Points(geo, mat);
    this.root.add(this.emberPoints);
  }

  _flashRim() {
    if (!this.rimLight) return;
    this._rimFlash = 1.0;
  }

  applySilhouetteBlend(blend) {
    const b = THREE.MathUtils.clamp(blend, 0, 1);
    if (this.rimLight) {
      this.rimLight.intensity = this._baseRimIntensity * (1 + b * 0.9);
      this.rimLight.color.setHex(0xff8c42).lerp(new THREE.Color(0xffd166), b);
    }
    if (this.hemiLight) {
      this.hemiLight.intensity = this._baseHemiIntensity * (1 - b * 0.65);
    }
    if (this.ambientLight) {
      this.ambientLight.intensity = this._baseAmbientIntensity * (1 - b * 0.75);
    }
    if (this.moonMesh) {
      this.moonMesh.material.opacity = THREE.MathUtils.lerp(0.28, 0.15, b);
    }
  }

  update(dt, rawDt = dt) {
    this._t += rawDt;
    if (this.emblem) {
      this.emblem.rotation.z += rawDt * 0.25;
    }
    if (this.moonMesh) {
      this.moonMesh.material.opacity = 0.26 + Math.sin(this._t * 1.2) * 0.03;
    }
    if (this._rimFlash > 0) {
      this._rimFlash = Math.max(0, this._rimFlash - rawDt * 3.5);
      if (this.rimLight) {
        this.rimLight.intensity += this._rimFlash * 2.2;
      }
    }

    // Animate rising embers
    if (this.emberPoints) {
      const attr = this.emberPoints.geometry.attributes.position;
      const arr = attr.array;
      for (let i = 0; i < this._embersData.length; i++) {
        const e = this._embersData[i];
        e.y += e.speed * rawDt;
        if (e.y > 8.5) e.y = 0.2;
        arr[i * 3] = e.x + Math.sin(this._t * 1.5 + e.phase) * 0.35;
        arr[i * 3 + 1] = e.y;
        arr[i * 3 + 2] = e.z;
      }
      attr.needsUpdate = true;
    }
  }
}

export const arenaScene = new ArenaScene();