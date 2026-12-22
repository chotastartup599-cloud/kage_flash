// KAGE FLASH — Stage 2 Form: ADVANCED (Standalone Export Default)
// Boosts uEdgeStrength = 3.2, preserves Hokage cloak red flame hem (materials.flame),
// permanent pulsing Elemental Ground Chakra Ring (Y=0.06), +15% attack/jump/move speed,
// and silent reattachVisuals() on ROUND_START carry-over.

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
  stats: { ...FORM_STATS.advanced, attackSpeedMul: 1.15, speedMul: 1.15, jumpMul: 1.15 },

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
    const shader = rig.materials?.silhouetteShader;
    if (shader?.uniforms) {
      if (shader.uniforms.uEdgeColor) shader.uniforms.uEdgeColor.value.set(col);
      if (shader.uniforms.uEdgeStrength) shader.uniforms.uEdgeStrength.value = 3.2;
    }

    rig.root.traverse((o) => {
      if (
        o.isMesh &&
        o.material &&
        o.material.emissive &&
        o.material !== rig.materials?.cloak &&
        o.material !== rig.materials?.flame
      ) {
        o.material.emissive.set(col);
        o.material.emissiveIntensity = 0.65;
      }
    });

    if (rig.parts?.auraLight) {
      rig.parts.auraLight.color.setHex(col);
      rig.parts.auraLight.intensity = 2.1;
    }

    if (!this._groundRing) {
      const ringGroup = new THREE.Group();
      ringGroup.name = 'Stage2GroundChakraRing';

      const ringMat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        side: THREE.DoubleSide,
        depthWrite: false
      });

      const outer = new THREE.Mesh(new THREE.RingGeometry(0.74, 0.88, 40), ringMat);
      outer.rotation.x = -Math.PI * 0.5;
      outer.position.y = 0.06;
      outer.renderOrder = 5;
      ringGroup.add(outer);

      const inner = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.54, 6), ringMat);
      inner.rotation.x = -Math.PI * 0.5;
      inner.position.y = 0.065;
      inner.renderOrder = 5;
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

  reattachVisuals(ctx) {
    this._attachVisuals(ctx);
    this._updateHudBadge();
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
      rig.materials.silhouetteShader.uniforms.uEdgeStrength.value = 2.4;
    }
  },

  onEnter(ctx, opts = {}) {
    const { player } = ctx || {};
    const col = this._getElementColor(ctx);
    player?.setForm?.('advanced', col);
    this._attachVisuals(ctx);
    this._updateHudBadge();
    if (!opts.silent) {
      this._infusionTimer = 5.0;
      bus.emit('form:visual_update', { formId: 'advanced', stage: 2, auraColor: col });
      bus.emit('sfx:play', { id: 'form_evolve' });
    }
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

    if (player && player.attackLock <= 0) {
      if (Math.abs(player.velocity?.x || 0) > 0.3) {
        const boundX = CONST.ARENA?.BOUNDARY_X ?? 9.0;
        player.position.x = THREE.MathUtils.clamp(
          player.position.x + player.velocity.x * 0.15 * dt,
          -boundX,
          boundX
        );
      }
      if (!player.grounded && (player.velocity?.y || 0) > 0.5) {
        player.position.y += player.velocity.y * 0.15 * dt;
      }
    }

    if (player?.rig && !this._groundRing) {
      this._attachVisuals(ctx);
    }

    if (this._groundRing) {
      this._groundRing.rotation.y += dt * 1.8;
      if (this._groundRing.userData.inner) {
        this._groundRing.userData.inner.rotation.z -= dt * 3.2;
      }
      const pulse = 1 + Math.sin(this._t * 5.0) * 0.08;
      this._groundRing.scale.set(pulse, 1, pulse);
      this._groundRing.userData.mat.color.setHex(col);
    }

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