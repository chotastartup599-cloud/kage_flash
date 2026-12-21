// KAGE FLASH — Shadow Fight 2 Dark Silhouette Mode
// Ultimate form / Rank S GREAT combo / Clash me background dark-purple/black hokar rim glow badh jata hai.

import * as THREE from 'three';
import { bus } from '../core/eventBus.js';
import { CONST } from '../core/constants.js';

export class SilhouetteMode {
  constructor() {
    this.scene = null;
    this.arenaRef = null;
    this.active = false;
    this.blend = 0;         // 0 = normal, 1 = silhouette dark
    this.target = 0;
    this.autoTimer = 0;
    this._initialized = false;

    this._normalBg = new THREE.Color(0x0b1016);
    this._silBg = new THREE.Color(CONST.COLORS.SILHOUETTE_BG);
    this._normalFog = new THREE.Color(CONST.COLORS.FOG);
    this._silFog = new THREE.Color(0x1a0628);
    this._tmp = new THREE.Color();
  }

  init(scene, arenaRef = null) {
    if (this._initialized) return;
    this._initialized = true;
    this.scene = scene;
    this.arenaRef = arenaRef;

    const E = CONST.EVENTS;
    bus.on(E.FORM_EVOLVE, (d) => {
      if (d?.stage >= 3) this.pulse(4.5);
    });
    bus.on(E.GREAT_START, () => this.pulse(3.8));
    bus.on(E.CLASH_START, () => this.pulse(4.0));
    bus.on(E.CLASH_END, () => this.pulse(1.4));
    bus.on(E.GREAT_END, () => {
      if (this.autoTimer > 1.5) this.autoTimer = Math.min(this.autoTimer, 0.6);
    });
    bus.on(CONST.EVENTS.STATE_CHANGE, (d) => {
      if (d.state === 'title' || d.state === 'vs_loadout' || d.state === 'match_end') {
        this.set(false);
      }
    });
  }

  pulse(seconds = 3.5) {
    this.autoTimer = Math.max(this.autoTimer, seconds);
    this.target = 1;
  }

  set(active) {
    this.target = active ? 1 : 0;
    if (!active) this.autoTimer = 0;
  }

  update(dt) {
    if (this.autoTimer > 0) {
      this.autoTimer -= dt;
      if (this.autoTimer <= 0) this.target = 0;
    }

    const speed = this.target > this.blend ? 6.0 : 2.5;
    this.blend += (this.target - this.blend) * Math.min(1, dt * speed);
    if (Math.abs(this.target - this.blend) < 0.002) this.blend = this.target;

    if (!this.scene) return;

    // Scene background & fog interpolation
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this._normalBg).lerp(this._silBg, this.blend);
    }
    if (this.scene.fog) {
      this.scene.fog.color.copy(this._normalFog).lerp(this._silFog, this.blend);
      this.scene.fog.density = THREE.MathUtils.lerp(0.018, 0.032, this.blend);
    }

    if (this.arenaRef && this.arenaRef.applySilhouetteBlend) {
      this.arenaRef.applySilhouetteBlend(this.blend);
    }
  }
}

export const silhouetteMode = new SilhouetteMode();