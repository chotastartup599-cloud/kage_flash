// KAGE FLASH — Final Bootstrap & Assembly
// Threshold = 0.90, Intensity = 0.65 selective BloomEffect (Zero Whiteout),
// await loadSharedMixamoAssets() before splash removal, and mobileUI.css integration.

import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, BloomEffect } from 'postprocessing';
import './styles/master.css';
import './styles/mobileUI.css';
import { loadSharedMixamoAssets } from './characters/fighterRig.js';
import { CONST } from './core/constants.js';
import { bus } from './core/eventBus.js';
import { gameLoop } from './core/gameLoop.js';
import { stateMachine, STATES } from './core/stateMachine.js';
import { registry } from './core/registry.js';
import { COMBAT_BALANCE } from './config/combatBalance.js';

import { arenaScene } from './scene/arenaScene.js';
import { arenaDecals } from './scene/arenaDecals.js';
import { silhouetteMode } from './scene/silhouetteMode.js';
import { cameraShake } from './scene/cameraShake.js';
import { cameraRig } from './scene/cameraRig.js';

import { inputManager } from './input/inputManager.js';
import { touchControls } from './ui/touchControls.js';
import { hud } from './ui/hud.js';
import { titleScreen } from './ui/titleScreen.js';
import { comboLabUI } from './ui/comboLabUI.js';
import { dojoUI } from './ui/dojoUI.js';
import { scrollRulebookUI } from './ui/scrollRulebookUI.js';
import { victoryScreen } from './ui/victoryScreen.js';

import { PlayerController } from './characters/playerController.js';
import { ShadowCloneManager } from './characters/shadowClone.js';

import { matchRules } from './stats/matchRules.js';
import { healthSystem } from './stats/healthSystem.js';
import { energySystem } from './stats/energySystem.js';
import { awakeningSystem } from './stats/awakeningSystem.js';
import { formManager } from './forms/formManager.js';

import { slashTrails } from './fx/slashTrails.js';
import { particleBursts } from './fx/particleBursts.js';
import { rasenganFX } from './fx/shaderRasengan.js';
import { lightningBolts } from './fx/lightningBolts.js';
import { fireConeFX } from './fx/fireCone.js';
import { stoneHandsFX } from './fx/stoneHands.js';

import meleeCombos from './moves/meleeCombos.js';
import bladeCombos from './moves/bladeCombos.js';
import kunaiTeleport, { setKunaiCtx } from './moves/kunaiTeleport.js';
import shadowStep from './moves/shadowStep.js';

import { elementManager } from './powers/elementManager.js';
import agni from './powers/agni.js';
import prithvi from './powers/prithvi.js';
import jal from './powers/jal.js';
import vayu from './powers/vayu.js';
import tejas from './powers/tejas.js';
import elementFusion from './powers/elementFusion.js';

import naag from './animals/naag.js';
import simha from './animals/simha.js';
import garuda from './animals/garuda.js';
import vyaghra from './animals/vyaghra.js';

import greatRasgan from './specialMoves/greatRasgan.js';
import comboExecutor from './specialMoves/comboExecutor.js';
import clashStruggle from './specialMoves/clashStruggle.js';

import { copyNinjaMemory } from './ai/copyNinjaMemory.js';
import { enemyBrain } from './ai/enemyBrain.js';
import { createMatchConfigFromStage } from './ai/ladderData.js';
import { soundManager } from './audio/soundManager.js';

function createBannerAndToastLayers() {
  if (!document.getElementById('kf-banner-layer')) {
    const b = document.createElement('div');
    b.id = 'kf-banner-layer';
    document.body.appendChild(b);
  }
  if (!document.getElementById('kf-toast-layer')) {
    const t = document.createElement('div');
    t.id = 'kf-toast-layer';
    document.body.appendChild(t);
  }
}

function setupBannerToast() {
  createBannerAndToastLayers();
  const bLayer = document.getElementById('kf-banner-layer');
  const tLayer = document.getElementById('kf-toast-layer');

  bus.on('banner:show', ({ title, sub, ms = 1400 } = {}) => {
    if (!bLayer || !title) return;
    // Keep only latest compact banner so fighters stay 100% clear
    bLayer.innerHTML = '';
    const el = document.createElement('div');
    el.className = 'kf-banner';
    el.style.animationDuration = `${ms}ms`;
    el.innerHTML = `<b>${title}</b>${sub ? `<span>${sub}</span>` : ''}`;
    bLayer.appendChild(el);
    setTimeout(() => el.remove(), ms + 80);
  });

  bus.on('ui:toast', ({ text, ms = 1600 } = {}) => {
    if (!tLayer || !text) return;
    const el = document.createElement('div');
    el.className = 'kf-toast';
    el.textContent = text;
    tLayer.appendChild(el);
    setTimeout(() => el.remove(), ms);
  });
}

async function boot() {
  const app = document.getElementById('app');
  if (!app) throw new Error('#app missing');

  setupBannerToast();

  // 1. Renderer, Scene, Camera, Zero-Whiteout Selective Bloom Composer
  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    powerPreference: 'high-performance',
    stencil: false,
    depth: true
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  app.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    CONST.CAMERA.FOV_BASE,
    window.innerWidth / window.innerHeight,
    0.1,
    200
  );
  camera.position.set(0, CONST.CAMERA.HEIGHT, CONST.CAMERA.DIST_BASE);

  const composer = new EffectComposer(renderer, {
    frameBufferType: THREE.HalfFloatType
  });
  composer.addPass(new RenderPass(scene, camera));

  // Threshold = 0.90, Intensity = 0.65 prevents glowing chakra from washing out the screen into white
  const bloomEffect = new BloomEffect({
    intensity: 0.65,
    luminanceThreshold: 0.90,
    luminanceSmoothing: 0.25,
    mipmapBlur: true
  });
  composer.addPass(new EffectPass(camera, bloomEffect));
  composer.setSize(window.innerWidth, window.innerHeight);

  // 2. Init Core Scene & Systems
  inputManager.init();
  soundManager.init();
  cameraShake.init();

  arenaScene.init(scene, renderer);
  arenaDecals.init(scene);
  silhouetteMode.init(scene, arenaScene);
  cameraRig.init(camera);

  slashTrails.init(scene);
  particleBursts.init(scene);
  rasenganFX.init(scene);
  lightningBolts.init(scene);
  fireConeFX.init(scene);
  stoneHandsFX.init(scene);

  matchRules.init();
  healthSystem.init();
  energySystem.init();
  awakeningSystem.init();
  formManager.init();

  touchControls.init(document.body);
  hud.init(document.body);
  titleScreen.init(document.body);
  comboLabUI.init(document.body);
  dojoUI.init(document.body);
  scrollRulebookUI.init(document.body);
  victoryScreen.init(document.body);

  // 3. Player & Clone Manager
  const player = new PlayerController(scene);
  player.loadGLBModel?.('/models/fighter.glb').catch(() => {});

  const cloneManager = new ShadowCloneManager(scene);

  enemyBrain.init({ scene });
  enemyBrain.attachPlayer(player);

  let activeElementId = 'tejas';
  let activeElementColor = 0x00e5ff;

  const moveCtx = {
    scene,
    player,
    enemies: [],
    getFormStats: () => formManager.getFormStats(),
    getActiveElement: () => activeElementId,
    getElementColor: () => activeElementColor,
    getTeleportCost: () => formManager.getTeleportCost(),
    getKunaiMarkDuration: () => formManager.getKunaiMarkDuration(),
    getTarget: () => player.target || enemyBrain.getAlive()[0] || null
  };

  // 4. Init independent content modules
  elementManager.init();
  meleeCombos.init(moveCtx);
  bladeCombos.init(moveCtx);
  kunaiTeleport.init(moveCtx);
  shadowStep.init(moveCtx);
  setKunaiCtx(moveCtx);

  agni.init(moveCtx);
  prithvi.init(moveCtx);
  jal.init(moveCtx);
  vayu.init(moveCtx);
  tejas.init(moveCtx);
  elementFusion.init(moveCtx);

  naag.init(moveCtx);
  simha.init(moveCtx);
  garuda.init(moveCtx);
  vyaghra.init(moveCtx);

  greatRasgan.init(moveCtx);
  comboExecutor.init(moveCtx);
  clashStruggle.init(moveCtx);

  // 5. Connect element:changed to local state + player + HUD
  bus.on('element:changed', (d) => {
    if (!d) return;
    activeElementId = d.id || 'tejas';
    activeElementColor = d.color ?? 0x00e5ff;
    player.setElement?.(activeElementColor);
  });

  bus.emit('element:changed', {
    id: 'tejas',
    name: CONST.ELEMENTS.TEJAS.name,
    color: CONST.ELEMENTS.TEJAS.color,
    reason: 'boot'
  });

  // 6. Block state bridge + enemy refs sync
  let lastBlocking = false;
  bus.on('loop:tick', () => {
    if (player && player.blocking !== lastBlocking) {
      lastBlocking = !!player.blocking;
      bus.emit('player:block_state', { blocking: lastBlocking });
    }
    const alive = enemyBrain.entities;
    moveCtx.enemies = alive;
    player.setEnemies(alive);
    cloneManager.attachRefs(player, alive);
  });

  // 7. Match / Ladder / Dojo lifecycle handlers
  let currentMode = '1v1';
  let currentStageNum = null;

  function clearArenaEntities() {
    enemyBrain.clearAll();
    cloneManager.clearAll();
    arenaDecals.clear();
    slashTrails.clear();
    particleBursts.clear();
    lightningBolts.clear();
    fireConeFX.clear();
    stoneHandsFX.clear();
    rasenganFX.clear();
  }

  function setupMatchEntities(mode, stageConfig = null) {
    clearArenaEntities();
    awakeningSystem.resetForMatch();
    formManager._forceForm('basic');

    const is1v2 = mode === '1v2';
    const enemyIds = stageConfig?.enemies || (is1v2 ? ['shadow_guard_a', 'shadow_guard_b'] : ['dojo_disciple']);
    const hpList = stageConfig?.enemyHp || (is1v2 ? [650, 650] : [1000]);

    enemyIds.forEach((defId, i) => {
      const startX = enemyIds.length === 1 ? CONST.ARENA.ENEMY_START_X : (i === 0 ? 3.6 : 6.0);
      const opts = {
        maxHp: hpList[i] || (is1v2 ? 650 : 1000),
        z: i === 0 ? 0 : 1.8,
        role: i === 0 ? 'attacker' : 'flanker'
      };
      enemyBrain.spawn(defId, startX, opts);
    });

    const entities = enemyBrain.entities;
    player.setEnemies(entities);
    healthSystem.attachEntities(player, entities);
    cloneManager.attachRefs(player, entities);
    cameraRig.setEntities(player, entities);
    formManager.attachPlayer(player);
    moveCtx.enemies = entities;

    bus.emit('match:mode', {
      mode,
      energyGainMul: is1v2 ? COMBAT_BALANCE.MATCH.MODES.DUEL_1V2.energyGainMul : 1.0
    });
  }

  bus.on('game:start_match', ({ mode = '1v1' } = {}) => {
    currentMode = mode;
    currentStageNum = null;
    setupMatchEntities(mode);
    stateMachine.set(STATES.PLAYING, { startMatch: true, mode }, true);
    matchRules.startMatch(mode);
    bus.emit('sfx:play', { id: 'round_start' });
  });

  bus.on('game:start_ladder_stage', ({ stage = 1 } = {}) => {
    currentStageNum = stage;
    const cfg = createMatchConfigFromStage(stage);
    currentMode = cfg.mode;
    setupMatchEntities(cfg.mode, cfg);
    stateMachine.set(STATES.PLAYING, { startMatch: true, mode: cfg.mode, stage }, true);
    matchRules.startMatch(cfg.mode, { stage });
    bus.emit('sfx:play', { id: 'round_start' });
  });

  bus.on('game:rematch', () => {
    if (currentStageNum) bus.emit('game:start_ladder_stage', { stage: currentStageNum });
    else bus.emit('game:start_match', { mode: currentMode });
  });

  bus.on('game:to_menu', () => {
    clearArenaEntities();
    stateMachine.set(STATES.TITLE, null, true);
    titleScreen.show();
  });

  bus.on('game:enter_dojo', () => {
    clearArenaEntities();
    currentMode = 'dojo';
    awakeningSystem.resetForMatch();
    enemyBrain.spawn('dojo_disciple', CONST.ARENA.ENEMY_START_X, { maxHp: 1000 });
    const entities = enemyBrain.entities;
    player.setEnemies(entities);
    healthSystem.attachEntities(player, entities);
    cloneManager.attachRefs(player, entities);
    cameraRig.setEntities(player, entities);
    formManager.attachPlayer(player);
    moveCtx.enemies = entities;

    stateMachine.set(STATES.DOJO, null, true);
    dojoUI.forceShow(true);
    player.reset(CONST.ARENA.PLAYER_START_X);
    entities.forEach((e) => e.reset(CONST.ARENA.ENEMY_START_X));
    healthSystem.resetForRound();
    energySystem.reset();
    bus.emit('banner:show', { title: 'PRACTICE DOJO', sub: 'TEST COMBOS & FORMS', ms: 1400 });
  });

  bus.on('dojo:set_form', ({ formId }) => {
    if (!formId) return;
    awakeningSystem.formId = formId;
    awakeningSystem.formIndex = ['basic', 'advanced', 'ultimate'].indexOf(formId);
    awakeningSystem.value = formId === 'ultimate' ? 100 : 0;
    formManager._forceForm(formId);
  });

  bus.on('dojo:infinite_toggle', ({ enabled }) => {
    bus.emit('dojo:infinite_flag', { enabled });
  });

  // 8. Copy-Ninja Memory Tracking
  bus.on('player:melee_hit', (d) => {
    if (d?.type) copyNinjaMemory.learnMove(d.type);
    if (d?.type === 'air_kick') copyNinjaMemory.recordAction('air_attack');
    else copyNinjaMemory.recordAction('attack');
  });
  bus.on('great:step', (d) => {
    if (d?.blockId) copyNinjaMemory.learnMove(d.blockId);
  });
  bus.on('animal:summon', (d) => {
    if (d?.id && !['none', undefined].includes(d.id)) copyNinjaMemory.learnMove(d.id);
  });
  bus.on('player:block_state', ({ blocking }) => {
    if (blocking) copyNinjaMemory.recordAction('block');
  });
  bus.on('player:teleport_request', () => {
    copyNinjaMemory.recordAction('teleport');
  });

  let lastElementPress = 0;
  bus.on('ui:click', (act) => {
    if (act === 'element') {
      const now = performance.now();
      if (now - lastElementPress <= 320) {
        bus.emit('player:element_cast_request');
      }
      lastElementPress = now;
    }
  });

  bus.on('enemy:signature_cast', ({ enemy, abilityId }) => {
    if (!enemy) return;
    bus.emit('banner:show', { title: enemy.name.toUpperCase(), sub: `CASTS ${abilityId.toUpperCase()}`, ms: 900 });
    const block = registry.get('blocks', abilityId) || registry.get('animals', abilityId);
    if (block) {
      const dmg = (block.damage || 40) * 0.85;
      healthSystem.takeDamage(player, {
        attacker: enemy,
        amount: dmg,
        source: 'enemy_signature',
        heavy: true
      });
      bus.emit('slash:spawn', {
        position: player.position.clone().setY(1.2),
        facing: enemy.position.x >= player.position.x ? -1 : 1,
        color: block.color || 0xff3b5c,
        scale: 1.2,
        life: 0.24
      });
    }
  });

  bus.on('enemy:copied_attack', ({ enemy }) => {
    if (!enemy) return;
    healthSystem.takeDamage(player, { attacker: enemy, amount: 34, source: 'enemy_copied', heavy: true });
    bus.emit('slash:spawn', {
      position: player.position.clone().setY(1.2),
      facing: enemy.position.x >= player.position.x ? -1 : 1,
      color: 0xffd166,
      scale: 1.25,
      life: 0.25,
      spin: 3.5
    });
    bus.emit('camera:shake_request', { amount: 0.35 });
  });

  bus.on('enemy:ranged_attack', ({ enemy, damage }) => {
    healthSystem.takeDamage(player, { attacker: enemy || null, amount: damage * 0.6, source: 'enemy_ranged', isChip: false });
    bus.emit('sfx:play', { id: 'hit' });
  });

  bus.on(CONST.EVENTS.GREAT_START, () => {
    const alive = enemyBrain.getAlive();
    const boss = alive.find((e) => e.isBoss);
    if (boss && !clashStruggle.isActive() && Math.random() < 0.35) {
      clashStruggle.trigger({
        enemy: boss,
        pos: new THREE.Vector3(CONST.ARENA.CLASH_CENTER_X, 1.4, 0),
        playerColor: activeElementColor,
        enemyColor: 0xff3b5c
      });
    }
  });

  // 9. Register GameLoop Updaters (Ordered by Priority)
  gameLoop.addUpdater((dt) => {
    matchRules.update(dt);
  }, 10);

  gameLoop.addUpdater((dt) => {
    const scale = greatRasgan.gameClock ? greatRasgan.gameClock.value : 1;
    const scaledDt = dt * scale;
    player.update(scaledDt);
    enemyBrain.update(scaledDt, player.position);
    for (const e of enemyBrain.entities) {
      e.update(scaledDt, player.position, enemyBrain);
    }
  }, 20);

  gameLoop.addUpdater((dt) => {
    const scale = greatRasgan.gameClock ? greatRasgan.gameClock.value : 1;
    const scaledDt = dt * scale;
    meleeCombos.update(scaledDt);
    bladeCombos.update(scaledDt);
    kunaiTeleport.update(scaledDt);
    shadowStep.update(scaledDt, moveCtx);
    elementManager.update(scaledDt);
    agni.update(scaledDt);
    prithvi.update(scaledDt);
    jal.update(scaledDt);
    vayu.update(scaledDt);
    tejas.update(scaledDt);
    elementFusion.update(scaledDt);
  }, 35);

  gameLoop.addUpdater((dt) => {
    const scale = greatRasgan.gameClock ? greatRasgan.gameClock.value : 1;
    const scaledDt = dt * scale;
    cloneManager.update(scaledDt);
    healthSystem.update(scaledDt);
    energySystem.update(scaledDt);
    awakeningSystem.update(scaledDt);
    formManager.update(scaledDt);
    slashTrails.update(scaledDt);
    lightningBolts.update(scaledDt);
  }, 40);

  gameLoop.addUpdater((rawDt) => {
    cameraRig.update(rawDt);
  }, 50, true);

  gameLoop.addUpdater((dt, rawDt) => {
    arenaScene.update(dt, rawDt);
    arenaDecals.update(dt);
    silhouetteMode.update(dt);
  }, 60);

  gameLoop.addUpdater((dt, rawDt) => {
    if (stateMachine.is(STATES.PLAYING, STATES.CLASH, STATES.DOJO)) {
      touchControls.setVisible(true);
    } else {
      touchControls.setVisible(false);
    }
    if (stateMachine.is(STATES.DOJO) && player) {
      player.hp = player.maxHp;
      player.energy = player.maxEnergy;
    }
    composer.render(rawDt);
    inputManager.endFrame();
  }, 100, true);

  // 10. Resize & Cleanup
  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
  });

  // 11. Boot -> Load Mixamo Assets -> Title -> Start Loop
  await loadSharedMixamoAssets();
  document.getElementById('boot-splash')?.remove();
  stateMachine.set(STATES.TITLE, null, true);
  titleScreen.show();
  gameLoop.start();

  console.log(`[KAGE FLASH] Final assembly booted (Bloom threshold=0.90, strength=0.65) | Registry kinds: ${registry.kinds().join(', ')}`);
}

boot().catch((err) => {
  console.error('[KAGE FLASH] Boot error:', err);
  const splash = document.getElementById('boot-splash');
  if (splash) {
    splash.innerHTML = `<h1 style="color:#ff4d6d">ERROR</h1><small>${String(err?.message || err)}</small>`;
  }
});