// KAGE FLASH — Stage 2 Form: ADVANCED (Elemental Resonator)
// No cylinder/cone lampshade mesh! Updates HUD badge to "STAGE 2 — ADVANCED",
// boosts Fresnel rim-light strength (uEdgeStrength = 3.0), ignites weapon blade with
// glowing elemental edge + ribbon sparks, and adds a pulsing ground chakra rune ring.

import * as THREE from 'three';
import { FORM_STATS } from '../config/formStats.js';
import { CONST } from '../core/constants.js';
import { bus } from '../core/eventBus.js';

export default {
  id: 'advanced',
  stage: 2,
  order: 2,
  name: 'ADVANCED',
  title: FORM_STATS.advanced.title,
  description: FORM_STATS.advanced.description,
  stats: FORM_STATS.advanced,

  _infusionTimer: 0,
  _activeElement: 'tejas',
  _groundRing: null,
  _sparkAccum: 0,
  _t: 0,

  _getElementColor(ctx) {
    return ctx?.elementColor ?? 0x00e5ff;
  },

  _updateHudBadge() {
    const badge = typeof document !== 'undefined' && document.querySelector('[data-form-badge]');
    if (badge) badge.textContent = 'STAGE 2 — ADVANCED';
  },

  _attachVisuals(ctx) {
    const player = ctx?.player;
    const rig = player?.rig;
    if (!rig) return;

    const col = this._getElementColor(ctx);

    // 1. Boost Fresnel rim-light strength to uEdgeStrength = 3.0
    const shader = rig.materials?.silhouetteShader;
    if (shader?.uniforms) {
      if (shader.uniforms.uEdgeColor) shader.uniforms.uEdgeColor.value.set(col);
      if (shader.uniforms.uEdgeStrength) shader.uniforms.uEdgeStrength.value = 3.0;
    }

    // Ignite meshes with subtle elemental emissive edge (zero whiteout)
    rig.root.traverse((o) => {
      if (o.isMesh && o.material && o.material.emissive && o.material !== rig.materials?.cloak) {
        o.material.emissive.set(col);
        o.material.emissiveIntensity = 0.65;
      }
    });

    if (rig.parts?.auraLight) {
      rig.parts.auraLight.color.setHex(col);
      rig.parts.auraLight.intensity = 2.0;
    }

    // 2. Pulsing Ground Chakra Rune Ring at feet (Y = 0.03)
    if (!this._groundRing) {
      const ringGroup = new THREE.Group();
      ringGroup.name = 'Stage2GroundRuneRing';

      const ringMat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false
      });

      const outer = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.82, 40), ringMat);
      outer.rotation.x = -Math.PI * 0.5;
      outer.position.y = 0.03;
      ringGroup.add(outer);

      const inner = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.51, 6), ringMat);
      inner.rotation.x = -Math.PI * 0.5;
      inner.position.y = 0.035;
      ringGroup.add(inner);

      ringGroup.userData.mat = ringMat;
      ringGroup.userData.inner = inner;
      this._groundRing = ringGroup;
    }

    if (this._groundRing.parent !== rig.modelGroup) {
      rig.modelGroup.add(this._groundRing);
    }
    this._groundRing.visible = true;
    this._groundRing.userData.mat.color.setHex(col);
  },

  _cleanupVisuals(ctx) {
    if (this._groundRing) {
      this._groundRing.parent?.remove(this._groundRing);
      this._groundRing.traverse((o) => o.geometry?.dispose?.());
      this._groundRing.userData.mat?.dispose?.();
      this._groundRing = null;
    }
    const rig = ctx?.player?.rig;
    if (rig?.materials?.silhouetteShader?.uniforms?.uEdgeStrength) {
      rig.materials.silhouetteShader.uniforms.uEdgeStrength.value = 1.55;
    }
  },

  onEnter(ctx) {
    const { player } = ctx || {};
    const col = this._getElementColor(ctx);
    player?.setForm?.('advanced', col);
    this._infusionTimer = 5.0;
    this._attachVisuals(ctx);
    this._updateHudBadge();
    bus.emit('form:visual_update', { formId: 'advanced', stage: 2, auraColor: col });
    bus.emit('sfx:play', { id: 'form_evolve' });
  },

  onExit(ctx) {
    this._cleanupVisuals(ctx);
  },

  onMeleeHit(ctx, info) {
    this._infusionTimer = FORM_STATS.advanced.elementalInfusionTime || 5.0;
    if (info?.element) this._activeElement = info.element;
    bus.emit('form:infusion_started', {
      element: this._activeElement,
      duration: this._infusionTimer
    });
    return {
      ...info,
      extendedCombo: true,
      infusionActive: true,
      infusionTime: this._infusionTimer
    };
  },

  onSlot4Finisher(ctx, info) {
    this._infusionTimer = FORM_STATS.advanced.elementalInfusionTime || 5.0;
    if (info?.element) this._activeElement = info.element;
    bus.emit('form:infusion_started', {
      element: this._activeElement,
      duration: this._infusionTimer
    });
  },

  onDodge() {
    return { airDashUnlocked: true, autoKunai: false };
  },

  canUseSuperArmorFinisher() {
    return false;
  },

  getKunaiMarkDuration() {
    return FORM_STATS.advanced.kunaiMarkDuration;
  },

  getTeleportCost() {
    return FORM_STATS.advanced.teleportCostOverride ?? 10;
  },

  update(dt, ctx) {
    this._t += dt;
    const player = ctx?.player;
    const col = this._getElementColor(ctx);

    this._updateHudBadge();

    // +15% Movement Speed boost
    if (player && Math.abs(player.velocity?.x || 0) > 0.3 && player.attackLock <= 0) {
      const boundX = CONST.ARENA?.BOUNDARY_X ?? 9.0;
      player.position.x = THREE.MathUtils.clamp(
        player.position.x + player.velocity.x * 0.15 * dt,
        -boundX,
        boundX
      );
    }

    if (player?.rig && !this._groundRing) {
      this._attachVisuals(ctx);
    }

    if (this._groundRing) {
      this._groundRing.rotation.y += dt * 1.8;
      if (this._groundRing.userData.inner) {
        this._groundRing.userData.inner.rotation.z -= dt * 3.2;
      }
      const pulse = 1 + Math.sin(this._t * 5.0) * 0.06;
      this._groundRing.scale.set(pulse, 1, pulse);
      this._groundRing.userData.mat.color.setHex(col);
    }

    // 5-second elemental weapon spark trail
    if (this._infusionTimer > 0) {
      this._infusionTimer = Math.max(0, this._infusionTimer - dt);
      this._sparkAccum += dt;
      if (this._sparkAccum >= 0.14 && player?.getHandPos) {
        this._sparkAccum = 0;
        const handPos = player.getHandPos('right');
        bus.emit('particle:burst', { position: handPos, color: col, count: 4, speed: 2.2 });
      }
      if (this._infusionTimer === 0) {
        bus.emit('form:infusion_ended');
      }
    }
  }
};
