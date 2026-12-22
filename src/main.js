// KAGE FLASH — Final Bootstrap & Assembly (2400 HP / 3600 Boss, Chakra Wheel, C1-C3 Quick-Switch, Infinite Survival)
// BloomEffect (threshold 0.90, strength 0.65), distance-checked enemy ranged/copied hits,
// Dojo Infinite HP/Energy toggle respected, await loadSharedMixamoAssets(), and mobileUI.css import.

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

  const bloomEffect = new BloomEffect({
    intensity: 0.65,
    luminanceThreshold: 0.90,
    luminanceSmoothing: 0.25,
    mipmapBlur: true
  });
  composer.addPass(new EffectPass(camera, bloomEffect));
  composer.setSize(window.innerWidth, window.innerHeight);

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

  const player = new PlayerController(scene);
  rasenganFX.attachPlayer(player);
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

  elementManager.init(moveCtx);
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

  // Sync HUD [ C1 | C2 | C3 ] quick-switcher with comboExecutor safely
  bus.on('combo:select_preset', ({ index } = {}) => {
    if (index === undefined) return;
    if (typeof comboExecutor.setPreset === 'function') comboExecutor.setPreset(index);
    else if (typeof comboExecutor.selectPreset === 'function') comboExecutor.selectPreset(index);
    else if ('activePresetIndex' in comboExecutor) comboExecutor.activePresetIndex = index;
    else if ('activePreset' in comboExecutor) comboExecutor.activePreset = index;
    else if ('presetIndex' in comboExecutor) comboExecutor.presetIndex = index;
  });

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

  let currentMode = '1v1';
  let currentStageNum = null;
  let dojoInfiniteEnabled = true;
  let survivalWave = 1;
  let survivalKills = 0;
  let survivalNextTimeout = null;

  function clearSurvivalTimers() {
    if (survivalNextTimeout) {
      clearTimeout(survivalNextTimeout);
      survivalNextTimeout = null;
    }
  }

  function clearArenaEntities() {
    clearSurvivalTimers();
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
    const isBossMode = mode === 'boss';
    const enemyIds = stageConfig?.enemies || (
      isBossMode
        ? ['boss_sovereign']
        : (is1v2 ? ['shadow_guard_a', 'shadow_guard_b'] : ['dojo_disciple'])
    );
    const hpList = stageConfig?.enemyHp || (
      isBossMode ? [3600] : (is1v2 ? [2400, 2400] : [2400])
    );

    enemyIds.forEach((defId, i) => {
      const startX = enemyIds.length === 1 ? CONST.ARENA.ENEMY_START_X : (i === 0 ? 3.6 : 6.0);
      const opts = {
        maxHp: hpList[i] || (isBossMode ? 3600 : 2400),
        isBoss: isBossMode || String(defId).includes('boss'),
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

  function startSurvivalWave(wave, isFirstWave = false) {
    clearSurvivalTimers();
    enemyBrain.spawnSurvivalWave(wave);
    const allEntities = [...enemyBrain.entities, ...enemyBrain.enemyClones];

    player.setEnemies(allEntities);
    healthSystem.attachEntities(player, allEntities, { preservePlayerHp: !isFirstWave });
    cloneManager.attachRefs(player, allEntities);
    cameraRig.setEntities(player, allEntities);
    formManager.attachPlayer(player);
    moveCtx.enemies = allEntities;

    if (isFirstWave) {
      player.reset(CONST.ARENA.PLAYER_START_X);
      energySystem.reset();
    } else {
      healthSystem.healPlayerPct(0.35);
      energySystem.gain(100, 'survival_wave_clear');
      if (wave === 2 && awakeningSystem.formIndex < 1) {
        bus.emit('dojo:set_form', { formId: 'advanced' });
      } else if (wave >= 4 && awakeningSystem.formIndex < 2) {
        bus.emit('dojo:set_form', { formId: 'ultimate' });
      }
    }

    const cloneCount = wave >= 3 ? Math.min(wave - 2, 3) : 0;
    const sub = cloneCount > 0
      ? `WARNING: ${cloneCount} DARK-CRIMSON CLONE${cloneCount > 1 ? 'S' : ''}!`
      : 'ENDLESS SHINOBI WAVES';

    bus.emit('survival:wave_start', { wave, kills: survivalKills });
    bus.emit('banner:show', { title: `WAVE ${wave}`, sub, ms: 1350 });
    bus.emit('sfx:play', { id: 'round_start' });
  }

  bus.on('game:start_match', ({ mode = '1v1' } = {}) => {
    currentMode = mode;
    currentStageNum = null;
    setupMatchEntities(mode);
    stateMachine.set(STATES.PLAYING, { startMatch: true, mode }, true);
    matchRules.startMatch(mode);
    bus.emit('sfx:play', { id: 'round_start' });
  });

  bus.on('game:start_survival', () => {
    clearArenaEntities();
    currentMode = 'survival';
    currentStageNum = null;
    survivalWave = 1;
    survivalKills = 0;

    awakeningSystem.resetForMatch();
    formManager._forceForm('basic');

    // Suspend Best-of-3 matchRules during Infinite Survival
    matchRules.resetAll();
    matchRules.mode = 'survival';
    matchRules.matchEnded = true;
    matchRules.roundActive = false;

    stateMachine.set(STATES.PLAYING, { startMatch: false, mode: 'survival' }, true);
    arenaScene.setRandomTheme();
    startSurvivalWave(1, true);
  });

  bus.on('enemy:all_ko', () => {
    if (currentMode !== 'survival' || !stateMachine.is(STATES.PLAYING)) return;
    survivalKills += 1;
    bus.emit('survival:stats_update', { wave: survivalWave, kills: survivalKills });
    bus.emit('banner:show', {
      title: `WAVE ${survivalWave} CLEARED!`,
      sub: '+35% HP & FULL ENERGY',
      ms: 1200
    });
    const nextWave = survivalWave + 1;
    survivalNextTimeout = setTimeout(() => {
      if (currentMode !== 'survival' || stateMachine.current === STATES.TITLE) return;
      survivalWave = nextWave;
      arenaScene.setRandomTheme();
      startSurvivalWave(survivalWave, false);
    }, 1350);
  });

  bus.on('player:ko', () => {
    if (currentMode !== 'survival') return;
    clearSurvivalTimers();
    setTimeout(() => {
      if (currentMode !== 'survival') return;
      bus.emit(CONST.EVENTS.MATCH_END, {
        winner: 'enemy',
        mode: 'survival',
        wave: survivalWave,
        kills: survivalKills,
        roundWins: { player: survivalKills, enemy: 1 }
      });
    }, 2400);
  });

  bus.on('game:start_boss', () => {
    currentMode = 'boss';
    currentStageNum = 6;
    setupMatchEntities('boss');
    stateMachine.set(STATES.PLAYING, { startMatch: true, mode: 'boss', stage: 6 }, true);
    matchRules.startMatch('boss', { stage: 6 });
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
    if (currentMode === 'survival') bus.emit('game:start_survival');
    else if (currentMode === 'boss') bus.emit('game:start_boss');
    else if (currentStageNum) bus.emit('game:start_ladder_stage', { stage: currentStageNum });
    else bus.emit('game:start_match', { mode: currentMode });
  });

  bus.on('game:to_menu', () => {
    clearArenaEntities();
    currentMode = '1v1';
    stateMachine.set(STATES.TITLE, null, true);
    titleScreen.show();
  });

  bus.on('game:enter_dojo', () => {
    clearArenaEntities();
    currentMode = 'dojo';
    awakeningSystem.resetForMatch();
    enemyBrain.spawn('dojo_disciple', CONST.ARENA.ENEMY_START_X, { maxHp: 2400 });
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
    dojoInfiniteEnabled = !!enabled;
    bus.emit('dojo:infinite_flag', { enabled: dojoInfiniteEnabled });
  });

  bus.on('player:melee_hit', (d) => {
    if (d?.type) copyNinjaMemory.learnMove(d.type);
    if (d?.type === 'air_kick' || d?.type === 'flying_kick') copyNinjaMemory.recordAction('air_attack');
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

  bus.on('enemy:signature_cast', ({ enemy, abilityId }) => {
    if (!enemy) return;
    const dist = Math.hypot(player.position.x - enemy.position.x, (player.position.z || 0) - (enemy.position.z || 0));
    const dodging = player.iFrames > 0 || !player.grounded;
    bus.emit('banner:show', { title: enemy.name.toUpperCase(), sub: `CASTS ${abilityId.toUpperCase()}`, ms: 900 });
    const block = registry.get('blocks', abilityId) || registry.get('animals', abilityId);
    if (block && dist <= 3.8 && !dodging) {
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
    const dist = Math.hypot(player.position.x - enemy.position.x, (player.position.z || 0) - (enemy.position.z || 0));
    if (dist > 3.8 || player.iFrames > 0) return;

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
    if (!enemy) return;
    const dist = Math.hypot(player.position.x - enemy.position.x, (player.position.z || 0) - (enemy.position.z || 0));
    const dodging = player.iFrames > 0 || !player.grounded;
    if (dist > 3.8 || dodging) return;

    healthSystem.takeDamage(player, { attacker: enemy, amount: damage * 0.6, source: 'enemy_ranged', isChip: false });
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

  let lastTouchVis = null;

  gameLoop.addUpdater((dt) => {
    if (currentMode !== 'survival') {
      matchRules.update(dt);
    }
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
    const shouldShowTouch = stateMachine.is(STATES.PLAYING, STATES.CLASH, STATES.DOJO);
    if (shouldShowTouch !== lastTouchVis) {
      lastTouchVis = shouldShowTouch;
      touchControls.setVisible(shouldShowTouch);
    }

    if (stateMachine.is(STATES.DOJO) && dojoInfiniteEnabled && player) {
      player.hp = player.maxHp;
      player.energy = player.maxEnergy;
    }

    if (currentMode === 'survival' && enemyBrain.enemyClones.length) {
      const merged = [...enemyBrain.entities, ...enemyBrain.enemyClones];
      moveCtx.enemies = merged;
      player.setEnemies(merged);
      cloneManager.attachRefs(player, merged);
    }

    composer.render(rawDt);
    inputManager.endFrame();
  }, 100, true);

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
  });

  await loadSharedMixamoAssets();
  document.getElementById('boot-splash')?.remove();
  stateMachine.set(STATES.TITLE, null, true);
  titleScreen.show();
  gameLoop.start();

  console.log(`[KAGE FLASH] Final assembly booted (2400 HP / 3600 Boss, Chakra Wheel, Infinite Survival) | Registry kinds: ${registry.kinds().join(', ')}`);
}

boot().catch((err) => {
  console.error('[KAGE FLASH] Boot error:', err);
  const splash = document.getElementById('boot-splash');
  if (splash) {
    splash.innerHTML = `<h1 style="color:#ff4d6d">ERROR</h1><small>${String(err?.message || err)}</small>`;
  }
});
