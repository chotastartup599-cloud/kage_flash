// KAGE FLASH — Stage 3 Form: ULTIMATE (Six-Paths Sovereign Mode)
// No cylinder/cone lampshade mesh! Updates HUD badge to "STAGE 3 — ULTIMATE",
// gives Hokage cloak radiant Golden-Cyan Six-Paths glow, spawns 3 orbiting golden chakra orbs
// behind shoulders (Math.cos(a)*0.48, 1.45+Math.sin(a)*0.25, -0.48-Math.sin(a)*0.12),
// equips Dual Energy Blades + swirling mini-Rasengan on left hand, and calls dashGhost() on dashes.

import * as THREE from 'three';
import { FORM_STATS } from '../config/formStats.js';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';

const MINI_RASENGAN_VERT = /* glsl */ `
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

const MINI_RASENGAN_FRAG = /* glsl */ `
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

export default {
  id: 'ultimate',
  stage: 3,
  order: 3,
  name: 'ULTIMATE',
  title: FORM_STATS.ultimate.title,
  description: FORM_STATS.ultimate.description,
  stats: FORM_STATS.ultimate,

  _mirrorAssistCd: 0,
  _orbsGroup: null,
  _orbs: [],
  _rasenganGroup: null,
  _groundRing: null,
  _t: 0,

  _updateHudBadge() {
    const badge = typeof document !== 'undefined' && document.querySelector('[data-form-badge]');
    if (badge) badge.textContent = 'STAGE 3 — ULTIMATE';
  },

  _attachSixPathsVisuals(ctx) {
    const player = ctx?.player;
    const rig = player?.rig;
    if (!rig) return;

    // 1. Radiant Golden-Cyan Six-Paths Chakra Cloak & Rim Glow
    if (rig.materials?.cloak) {
      rig.materials.cloak.color.setHex(0xffe680);
      rig.materials.cloak.emissive.setHex(0xffae00);
      rig.materials.cloak.emissiveIntensity = 0.72;
    }
    if (rig.materials?.flame) {
      rig.materials.flame.color.setHex(0x00e5ff);
      rig.materials.flame.emissive.setHex(0x00b4d8);
      rig.materials.flame.emissiveIntensity = 0.95;
    }
    if (rig.materials?.silhouetteShader?.uniforms) {
      rig.materials.silhouetteShader.uniforms.uEdgeColor.value.setHex(0xffd75a);
      rig.materials.silhouetteShader.uniforms.uEdgeStrength.value = 3.2;
    }
    if (rig.parts?.auraLight) {
      rig.parts.auraLight.color.setHex(0xffd166);
      rig.parts.auraLight.intensity = 2.4;
    }

    // Equip Dual Energy Blades
    if (rig.twinBladeGroup) rig.twinBladeGroup.visible = true;
    if (rig.leftKunai) rig.leftKunai.visible = false;

    // 2. 3 Orbiting Golden Chakra Orbs behind shoulders (exact orbital coordinates)
    if (!this._orbsGroup) {
      const grp = new THREE.Group();
      grp.name = 'Stage3ChakraOrbs';
      const orbMat = new THREE.MeshBasicMaterial({ color: 0xffd75a });
      this._orbs = Array.from({ length: 3 }, (_, i) => {
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 20), orbMat);
        orb.userData.index = i;
        grp.add(orb);
        return orb;
      });
      grp.userData.mat = orbMat;
      this._orbsGroup = grp;
    }
    if (this._orbsGroup.parent !== rig.modelGroup) {
      rig.modelGroup.add(this._orbsGroup);
    }
    this._orbsGroup.visible = true;

    // 3. Swirling Mini-Rasengan on Left Hand (Mixamo LeftHand compensated)
    const leftHandAnchor = rig._boneAnchors?.leftHandBone || rig.parts?.leftArm?.hand;
    if (leftHandAnchor) {
      if (!this._rasenganGroup) {
        const rGrp = new THREE.Group();
        rGrp.name = 'Stage3LeftHandMiniRasengan';

        const ballMat = new THREE.ShaderMaterial({
          uniforms: { time: { value: 0 } },
          vertexShader: MINI_RASENGAN_VERT,
          fragmentShader: MINI_RASENGAN_FRAG
        });
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 18), ballMat);

        const ringMat = new THREE.MeshBasicMaterial({
          color: 0x35bfff,
          transparent: true,
          opacity: 0.78,
          depthWrite: false
        });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.012, 8, 32), ringMat);
        rGrp.add(core, ring);
        rGrp.userData = { ballMat, ring, ringMat };
        this._rasenganGroup = rGrp;
      }

      if (this._rasenganGroup.parent !== leftHandAnchor) {
        leftHandAnchor.add(this._rasenganGroup);
        if (rig._boneAnchors?.leftHandBone) {
          leftHandAnchor.updateWorldMatrix(true, false);
          const ws = new THREE.Vector3();
          leftHandAnchor.getWorldScale(ws);
          const inv = 1 / Math.max(ws.y, 0.0001);
          this._rasenganGroup.scale.setScalar(inv);
          this._rasenganGroup.position.set(0, 0.06 * inv, 0.05 * inv);
        } else {
          this._rasenganGroup.scale.setScalar(1);
          this._rasenganGroup.position.set(0, -0.05, 0.05);
        }
      }
      this._rasenganGroup.visible = true;
    }

    // 4. Golden-Cyan Ground Ring
    if (!this._groundRing) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffd75a,
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.88, 1.0, 40), ringMat);
      ring.rotation.x = -Math.PI * 0.5;
      ring.position.y = 0.03;
      ring.userData.mat = ringMat;
      this._groundRing = ring;
    }
    if (this._groundRing.parent !== rig.modelGroup) {
      rig.modelGroup.add(this._groundRing);
    }
    this._groundRing.visible = true;
  },

  _cleanupVisuals(ctx) {
    const rig = ctx?.player?.rig;
    if (rig?.materials?.cloak) {
      rig.materials.cloak.color.setHex(0xdce6ee);
      rig.materials.cloak.emissive.setHex(0x000000);
      rig.materials.cloak.emissiveIntensity = 0;
    }
    if (rig?.materials?.flame) {
      rig.materials.flame.color.setHex(0xd91c2b);
      rig.materials.flame.emissive.setHex(0xff4d00);
      rig.materials.flame.emissiveIntensity = 0.85;
    }
    if (this._orbsGroup) {
      this._orbsGroup.parent?.remove(this._orbsGroup);
      this._orbsGroup.traverse((o) => o.geometry?.dispose?.());
      this._orbsGroup.userData.mat?.dispose?.();
      this._orbsGroup = null;
      this._orbs = [];
    }
    if (this._rasenganGroup) {
      this._rasenganGroup.parent?.remove(this._rasenganGroup);
      this._rasenganGroup.traverse((o) => o.geometry?.dispose?.());
      this._rasenganGroup.userData.ballMat?.dispose?.();
      this._rasenganGroup.userData.ringMat?.dispose?.();
      this._rasenganGroup = null;
    }
    if (this._groundRing) {
      this._groundRing.parent?.remove(this._groundRing);
      this._groundRing.geometry?.dispose?.();
      this._groundRing.userData.mat?.dispose?.();
      this._groundRing = null;
    }
  },

  onEnter(ctx) {
    const { player } = ctx || {};
    player?.setForm?.('ultimate', 0xffd166);
    this._mirrorAssistCd = 0;
    this._attachSixPathsVisuals(ctx);
    this._updateHudBadge();

    bus.emit('form:visual_update', { formId: 'ultimate', stage: 3, auraColor: 0xffd166 });
    bus.emit('silhouette:pulse', { seconds: 4.5 });
    bus.emit('camera:finisher', { duration: 1.2, tiltDeg: 18 });
    bus.emit('sfx:play', { id: 'ultimate_awaken' });
    bus.emit('banner:show', { title: 'SOVEREIGN MODE', sub: 'STAGE 3 — ULTIMATE', ms: 1600 });
  },

  onExit(ctx) {
    this._cleanupVisuals(ctx);
  },

  onMeleeHit(ctx, info) {
    const player = ctx?.player;
    const target = info?.target || ctx?.target;

    if (this._mirrorAssistCd <= 0 && target && target.alive !== false && target.isEnemy) {
      this._mirrorAssistCd = 0.45;
      const facing = player?.facing || 1;
      const mirrorDmg = Math.max(10, (info?.damage || 28) * 0.35);

      player?.rig?.dashGhost?.(0xffc84a);
      const hitPos = target.position.clone().setY(1.45);
      bus.emit('slash:spawn', {
        position: hitPos,
        facing: -facing,
        tiltZ: 0.65,
        color: 0xffd166,
        scale: 1.15,
        life: 0.2,
        spin: facing * 5.2
      });
      bus.emit('enemy:damage', {
        enemy: target,
        attacker: player,
        amount: mirrorDmg,
        heavy: false,
        element: 'tejas'
      });
      bus.emit('form:mirror_clone_assist', {
        target,
        position: player?.position?.clone?.() || null,
        damage: mirrorDmg,
        element: info?.element || 'tejas',
        isMirror: true
      });
    }

    return {
      ...info,
      extendedCombo: true,
      omniCombo: true,
      superArmor: true
    };
  },

  onDodge(ctx) {
    ctx?.player?.rig?.dashGhost?.(0xffc84a);
    bus.emit('form:auto_kunai_dodge', {
      position: ctx?.player?.position?.clone?.() || null,
      target: ctx?.target || null
    });
    return { airDashUnlocked: true, autoKunai: true };
  },

  canUseSuperArmorFinisher() {
    return true;
  },

  getKunaiMarkDuration() {
    return FORM_STATS.ultimate.kunaiMarkDuration;
  },

  getTeleportCost() {
    return FORM_STATS.ultimate.teleportCostOverride ?? 10;
  },

  getRankSAoeMultiplier() {
    return 1 + (FORM_STATS.ultimate.rankSAoeBonus || 0.2);
  },

  update(dt, ctx) {
    this._t += dt;
    this._updateHudBadge();

    if (this._mirrorAssistCd > 0) {
      this._mirrorAssistCd = Math.max(0, this._mirrorAssistCd - dt);
    }

    const player = ctx?.player;
    // +30% Movement Speed boost + +5 Energy regen/sec
    if (player && Math.abs(player.velocity?.x || 0) > 0.3 && player.attackLock <= 0) {
      const boundX = CONST.ARENA?.BOUNDARY_X ?? 9.0;
      player.position.x = THREE.MathUtils.clamp(
        player.position.x + player.velocity.x * 0.30 * dt,
        -boundX,
        boundX
      );
    }
    if (Math.floor(this._t * 2) !== Math.floor((this._t - dt) * 2)) {
      bus.emit('energy:gain', { amount: 2.5, reason: 'ultimate_regen' });
    }

    if (player?.rig && (!this._orbsGroup || !this._rasenganGroup)) {
      this._attachSixPathsVisuals(ctx);
    }

    // Exact orbital formula behind shoulders
    if (this._orbs.length) {
      this._orbs.forEach((orb, i) => {
        const a = this._t * 1.5 + (i * Math.PI * 2) / 3;
        orb.position.set(
          Math.cos(a) * 0.48,
          1.45 + Math.sin(a) * 0.25,
          -0.48 - Math.sin(a) * 0.12
        );
      });
    }

    if (this._rasenganGroup?.userData) {
      const { ballMat, ring } = this._rasenganGroup.userData;
      if (ballMat?.uniforms?.time) ballMat.uniforms.time.value = this._t * 3.5;
      if (ring) {
        ring.rotation.z -= dt * 14;
        ring.rotation.x = Math.sin(this._t * 6) * 0.8;
      }
    }

    if (this._groundRing) {
      this._groundRing.rotation.z += dt * 2.4;
      const p = 1 + Math.sin(this._t * 6) * 0.08;
      this._groundRing.scale.set(p, p, 1);
    }
  }
};
