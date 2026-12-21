// KAGE FLASH — Minato-Inspired Original Ninja Silhouette Rig
// Procedural dark silhouette + glowing eyes/scarf/blade/aura + optional .glb hook
// 3-Step Form visuals (Basic / Advanced / Ultimate) + Element color infusion.

import * as THREE from 'three';
import { CONST } from '../core/constants.js';
import { FORM_STATS } from '../config/formStats.js';

export class FighterRig {
  constructor(opts = {}) {
    this.isPlayer = !!opts.isPlayer;
    this.accentHex = this.isPlayer ? CONST.COLORS.PLAYER_ACCENT : CONST.COLORS.ENEMY_ACCENT;
    this.elementHex = 0x00e5ff;
    this.formId = 'basic';

    this.root = new THREE.Group();
    this.modelGroup = new THREE.Group();
    this.root.add(this.modelGroup);

    // Hinged procedural body parts (so AnimationMixer can animate cleanly)
    this.parts = {};
    this.eyeMat = null;
    this.bladeMat = null;
    this.auraMat = null;
    this.cloakMat = null;
    this.weaponGroup = null;
    this.auraGroup = null;
    this.floatingOrbs = [];

    this._buildProceduralNinja();
    this._buildAuraAndCloak();
    this._buildWeapons();
  }

  _buildProceduralNinja() {
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x10141a,
      roughness: 0.55,
      metalness: 0.35
    });
    const clothMat = new THREE.MeshStandardMaterial({
      color: 0x0a0d12,
      roughness: 0.85
    });
    this.eyeMat = new THREE.MeshBasicMaterial({ color: this.accentHex });

    // Pelvis / Root pivot at feet y=0
    const pelvis = new THREE.Group();
    pelvis.position.y = 0.92;
    this.modelGroup.add(pelvis);
    this.parts.pelvis = pelvis;

    // Torso
    const torso = new THREE.Group();
    torso.position.y = 0.28;
    pelvis.add(torso);
    this.parts.torso = torso;

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.62, 0.34), bodyMat);
    chest.castShadow = true;
    torso.add(chest);

    // High collar / flak jacket style
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.18, 8), clothMat);
    collar.position.y = 0.32;
    torso.add(collar);

    // Glowing chest emblem (element / chakra core)
    this.coreMat = new THREE.MeshBasicMaterial({ color: this.accentHex });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), this.coreMat);
    core.position.set(0, 0.15, 0.19);
    torso.add(core);

    // Head + Spiky Minato-ish hair silhouette + glowing eyes
    const head = new THREE.Group();
    head.position.y = 0.54;
    torso.add(head);
    this.parts.head = head;

    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.36, 0.34), bodyMat);
    skull.castShadow = true;
    head.add(skull);

    // Spiky hair crown
    const spikeGeo = new THREE.ConeGeometry(0.1, 0.32, 4);
    const spikePositions = [
      [-0.12, 0.22, 0.02, 0.25],
      [0.0, 0.28, 0.0, 0.0],
      [0.12, 0.22, 0.02, -0.25],
      [-0.08, 0.2, -0.1, 0.3],
      [0.08, 0.2, -0.1, -0.3],
      [0.0, 0.18, 0.14, 0.1]
    ];
    for (const [x, y, z, rz] of spikePositions) {
      const sp = new THREE.Mesh(spikeGeo, clothMat);
      sp.position.set(x, y, z);
      sp.rotation.z = rz;
      sp.rotation.x = z * 1.2;
      head.add(sp);
    }

    // Side bangs
    for (const side of [-1, 1]) {
      const bang = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.08), clothMat);
      bang.position.set(side * 0.17, 0.02, 0.14);
      bang.rotation.z = side * 0.15;
      head.add(bang);
    }

    // Glowing eyes / visor
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.035, 0.03), this.eyeMat);
      eye.position.set(side * 0.08, 0.02, 0.175);
      head.add(eye);
    }

    // Headband plate
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.07, 0.36), new THREE.MeshStandardMaterial({
      color: 0x2b313a, metalness: 0.7, roughness: 0.3
    }));
    band.position.set(0, 0.12, 0.01);
    head.add(band);

    // Arms (Shoulder pivot -> Upper arm -> Forearm/Hand)
    const armBuilder = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.38, 0.18, 0);
      torso.add(shoulder);

      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.38, 0.16), bodyMat);
      upper.position.y = -0.18;
      upper.castShadow = true;
      shoulder.add(upper);

      const elbow = new THREE.Group();
      elbow.position.y = -0.36;
      shoulder.add(elbow);

      const fore = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.36, 0.14), clothMat);
      fore.position.y = -0.17;
      fore.castShadow = true;
      elbow.add(fore);

      const hand = new THREE.Group();
      hand.position.y = -0.38;
      elbow.add(hand);

      const fist = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.13), bodyMat);
      hand.add(fist);

      return { shoulder, elbow, hand };
    };
    this.parts.leftArm = armBuilder(-1);
    this.parts.rightArm = armBuilder(1);

    // Legs
    const legBuilder = (side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.16, -0.04, 0);
      pelvis.add(hip);

      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, 0.19), bodyMat);
      thigh.position.y = -0.21;
      thigh.castShadow = true;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.y = -0.42;
      hip.add(knee);

      const shin = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.42, 0.16), clothMat);
      shin.position.y = -0.20;
      shin.castShadow = true;
      knee.add(shin);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.28), bodyMat);
      foot.position.set(0, -0.42, 0.06);
      knee.add(foot);

      return { hip, knee, foot };
    };
    this.parts.leftLeg = legBuilder(-1);
    this.parts.rightLeg = legBuilder(1);

    // Long scarf tail behind neck
    this.scarfGroup = new THREE.Group();
    this.scarfGroup.position.set(0, 0.38, -0.18);
    torso.add(this.scarfGroup);
    this.scarfSegments = [];
    let prev = this.scarfGroup;
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Group();
      seg.position.set(0, i === 0 ? 0 : -0.18, i === 0 ? 0 : -0.16);
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.14 - i * 0.015, 0.2, 0.04),
        new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? 0xd90429 : 0x1b1f26,
          roughness: 0.7
        })
      );
      seg.add(mesh);
      prev.add(seg);
      this.scarfSegments.push(seg);
      prev = seg;
    }
  }

  _buildAuraAndCloak() {
    this.auraGroup = new THREE.Group();
    this.modelGroup.add(this.auraGroup);
    this.auraGroup.visible = false;

    this.auraMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const auraCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 2.1, 12, 1, true), this.auraMat);
    auraCyl.position.y = 1.05;
    this.auraGroup.add(auraCyl);

    // Golden cloak for Ultimate form
    this.cloakMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xff8c42,
      emissiveIntensity: 1.1,
      transparent: true,
      opacity: 0.72,
      roughness: 0.3
    });
    this.cloakMesh = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.45, 10, 1, true), this.cloakMat);
    this.cloakMesh.position.set(0, 1.15, -0.18);
    this.cloakMesh.visible = false;
    this.modelGroup.add(this.cloakMesh);

    // Floating chakra orbs for Ultimate
    for (let i = 0; i < 4; i++) {
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), this.auraMat);
      orb.position.set(Math.cos(i * 1.57) * 1.05, 1.3 + (i % 2) * 0.35, Math.sin(i * 1.57) * 1.05);
      orb.visible = false;
      this.modelGroup.add(orb);
      this.floatingOrbs.push(orb);
    }
  }

  _buildWeapons() {
    // Katana / Energy Blade in right hand
    this.weaponGroup = new THREE.Group();
    this.weaponGroup.position.set(0, 0, 0.05);
    this.parts.rightArm.hand.add(this.weaponGroup);

    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.24, 6), new THREE.MeshStandardMaterial({ color: 0x1a1d24 }));
    hilt.rotation.x = Math.PI / 2;
    this.weaponGroup.add(hilt);

    this.bladeMat = new THREE.MeshStandardMaterial({
      color: 0x00e5ff,
      emissive: 0x00e5ff,
      emissiveIntensity: 2.4,
      metalness: 0.6,
      roughness: 0.2
    });
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.16, 1.15), this.bladeMat);
    blade.position.set(0, 0, 0.75);
    blade.castShadow = true;
    this.weaponGroup.add(blade);
    this.bladeMesh = blade;

    // Twin blade for Ultimate
    this.twinBladeGroup = new THREE.Group();
    this.parts.leftArm.hand.add(this.twinBladeGroup);
    const tBlade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 1.0), this.bladeMat);
    tBlade.position.set(0, 0, 0.65);
    this.twinBladeGroup.add(tBlade);
    this.twinBladeGroup.visible = false;

    // Kunai holster marker
    this.kunaiAnchor = new THREE.Group();
    this.kunaiAnchor.position.set(-0.24, 0.05, 0.1);
    this.parts.pelvis.add(this.kunaiAnchor);
  }

  setFormVisual(formId, elementHex = null) {
    this.formId = formId;
    const form = FORM_STATS[formId] || FORM_STATS.basic;
    if (elementHex !== null) this.elementHex = elementHex;

    const accent = this.isPlayer ? (form.stage >= 3 ? 0xffd166 : this.elementHex) : this.accentHex;
    this.eyeMat.color.setHex(accent);
    this.coreMat.color.setHex(accent);
    this.bladeMat.color.setHex(form.bladeColor);
    this.bladeMat.emissive.setHex(form.bladeColor);

    // Stage 2/3 aura
    this.auraGroup.visible = form.stage >= 2;
    this.auraMat.color.setHex(form.auraColor);
    this.auraMat.opacity = form.stage >= 3 ? 0.32 : 0.16;

    // Stage 3 golden cloak + twin blade + floating orbs
    const isUlt = form.stage >= 3;
    this.cloakMesh.visible = isUlt;
    this.twinBladeGroup.visible = isUlt;
    for (const orb of this.floatingOrbs) orb.visible = isUlt;
  }

  setElementColor(hex) {
    this.elementHex = hex;
    if (this.formId === 'basic' || (this.formId === 'advanced' && this.isPlayer)) {
      this.eyeMat.color.setHex(hex);
      this.coreMat.color.setHex(hex);
      if (this.formId === 'advanced') {
        this.bladeMat.color.setHex(hex);
        this.bladeMat.emissive.setHex(hex);
      }
    }
  }

  flashHit(hex = 0xff2a4c) {
    this.eyeMat.color.setHex(hex);
    setTimeout(() => {
      const form = FORM_STATS[this.formId] || FORM_STATS.basic;
      const normal = this.isPlayer ? form.auraColor : this.accentHex;
      if (this.eyeMat) this.eyeMat.color.setHex(normal);
    }, 110);
  }

  updateVisuals(dt, time, speedNorm = 0) {
    // Scarf sway
    const t = time * (2.2 + speedNorm * 3.5);
    for (let i = 0; i < this.scarfSegments.length; i++) {
      const seg = this.scarfSegments[i];
      seg.rotation.x = Math.sin(t - i * 0.6) * (0.18 + speedNorm * 0.25);
      seg.rotation.y = Math.cos(t * 0.8 - i * 0.4) * 0.14;
    }

    // Floating orbs spin
    if (this.floatingOrbs.length && this.floatingOrbs[0].visible) {
      this.auraMat.opacity = 0.28 + Math.sin(time * 6) * 0.06;
      for (let i = 0; i < this.floatingOrbs.length; i++) {
        const a = time * 2.2 + (i / this.floatingOrbs.length) * Math.PI * 2;
        const orb = this.floatingOrbs[i];
        orb.position.set(Math.cos(a) * 1.05, 1.35 + Math.sin(time * 3 + i) * 0.18, Math.sin(a) * 1.05);
        orb.rotation.y += dt * 4;
      }
    }
  }

  getHandWorldPos(side = 'right', out = new THREE.Vector3()) {
    const arm = side === 'left' ? this.parts.leftArm : this.parts.rightArm;
    return arm.hand.getWorldPosition(out);
  }

  dispose() {
    this.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose?.();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) m.dispose?.();
      }
    });
  }
}