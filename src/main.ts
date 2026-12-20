import './style.css';
import { CeramicSynth } from './audio/synth';
import { GameSimulation } from './game/simulation';
import { exportSaveCode, importSaveCode, loadSave, writeSave } from './game/storage';
import type { GridCoord, TowerTypeId } from './game/types';
import { PastelScene } from './render/scene';
import { GameHud } from './ui/hud';

const saved = loadSave();
const synth = new CeramicSynth();
synth.enabled = saved.settings.sound;

let selectedBuildType: TowerTypeId | null = 'dart';
let inspectedTowerId: number | null = null;
let hud: GameHud | null = null;

function persistAll(): void {
  writeSave({
    version: 1,
    meta: sim.meta,
    settings: {
      autoWave: sim.autoWave,
      speed: sim.speed,
      sound: synth.enabled,
    },
  });
}

const sim = new GameSimulation(saved.meta, {
  onStateChanged: () => hud?.update(sim, synth.enabled),
  onMetaChanged: () => persistAll(),
  onGameOver: () => {
    hud?.showGameOver(sim);
  },
});

sim.autoWave = saved.settings.autoWave;
sim.speed = saved.settings.speed;

const canvasWrap = document.getElementById('canvas-wrap')!;

const scene = new PastelScene(canvasWrap, {
  onTileTap: (coord: GridCoord) => handleTileTap(coord),
  onTileHover: (coord: GridCoord | null) => {
    if (!coord) {
      scene.setHover(null, null, false);
      if (inspectedTowerId === null) scene.hideRangeRing();
      return;
    }
    if (selectedBuildType) {
      const ok = sim.canPlaceTower(coord.x, coord.z, selectedBuildType);
      scene.setHover(coord, selectedBuildType, ok);
      if (!ok && inspectedTowerId === null) scene.hideRangeRing();
    } else {
      scene.setHover(null, null, false);
    }
  },
});

const hudInstance = new GameHud({
  onSelectBuildType: (type) => {
    selectedBuildType = type;
    if (type) {
      inspectedTowerId = null;
      scene.setSelectedTile(null);
      scene.hideRangeRing();
      hudInstance.setInspectedTower(null, sim);
    }
  },
  onSendWave: () => sim.startNextWave(),
  onToggleSpeed: () => {
    sim.speed = sim.speed === 1 ? 2 : sim.speed === 2 ? 3 : 1;
    persistAll();
    hudInstance.update(sim, synth.enabled);
  },
  onToggleAuto: () => {
    sim.autoWave = !sim.autoWave;
    persistAll();
    hudInstance.update(sim, synth.enabled);
  },
  onToggleSound: () => {
    synth.enabled = !synth.enabled;
    persistAll();
    hudInstance.update(sim, synth.enabled);
  },
  onResetCam: () => scene.resetCamera(),
  onUpgradeTower: (towerId) => {
    if (sim.upgradeTower(towerId)) {
      const t = sim.towers.find((x) => x.id === towerId);
      if (t) scene.showRangeRing(t.x, t.z, sim.getTowerRange(t));
    }
  },
  onCycleTarget: (towerId) => {
    sim.cycleTargetMode(towerId);
  },
  onSellTower: (towerId) => {
    sim.sellTower(towerId);
    inspectedTowerId = null;
    scene.setSelectedTile(null);
    scene.hideRangeRing();
    hudInstance.setInspectedTower(null, sim);
  },
  onCloseInspector: () => {
    inspectedTowerId = null;
    scene.setSelectedTile(null);
    scene.hideRangeRing();
    hudInstance.setInspectedTower(null, sim);
  },
  onBuyMeta: (id) => {
    sim.buyMetaUpgrade(id);
  },
  onNewRun: () => {
    inspectedTowerId = null;
    scene.setSelectedTile(null);
    scene.hideRangeRing();
    sim.startNewRun(true);
    hudInstance.setInspectedTower(null, sim);
    hudInstance.showToast('New run started');
  },
  onExportSave: () => {
    const code = exportSaveCode({
      version: 1,
      meta: sim.meta,
      settings: { autoWave: sim.autoWave, speed: sim.speed, sound: synth.enabled },
    });
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(code)
        .then(() => hudInstance.showToast('Save code copied to clipboard'))
        .catch(() => window.prompt('Copy your save code:', code));
    } else {
      window.prompt('Copy your save code:', code);
    }
  },
  onImportSave: () => {
    const raw = window.prompt('Paste your save code:');
    if (!raw) return;
    const loaded = importSaveCode(raw);
    if (!loaded) {
      hudInstance.showToast('Invalid save code');
      return;
    }
    sim.meta = loaded.meta;
    sim.autoWave = loaded.settings.autoWave;
    sim.speed = loaded.settings.speed;
    synth.enabled = loaded.settings.sound;
    persistAll();
    sim.startNewRun(false);
    hudInstance.showToast('Save imported!');
  },
});
hud = hudInstance;

function handleTileTap(coord: GridCoord): void {
  const existing = sim.getTowerAt(coord.x, coord.z);
  if (existing) {
    inspectedTowerId = existing.id;
    scene.setSelectedTile(coord);
    scene.showRangeRing(existing.x, existing.z, sim.getTowerRange(existing));
    hudInstance.setInspectedTower(existing.id, sim);
    return;
  }

  if (selectedBuildType) {
    const placed = sim.placeTower(coord.x, coord.z, selectedBuildType);
    if (placed) {
      inspectedTowerId = placed.id;
      scene.setSelectedTile(coord);
      scene.showRangeRing(placed.x, placed.z, sim.getTowerRange(placed));
      hudInstance.setInspectedTower(placed.id, sim);
      return;
    }
  }

  // Clicked empty/lane tile: close inspector
  inspectedTowerId = null;
  scene.setSelectedTile(null);
  scene.hideRangeRing();
  hudInstance.setInspectedTower(null, sim);
}

hudInstance.update(sim, synth.enabled);

// Main animation loop
let lastTime = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (!hudInstance.isModalOpen()) {
    sim.update(dt);
  }
  while (sim.soundQueue.length > 0) {
    synth.play(sim.soundQueue.shift()!);
  }
  scene.sync(sim, hudInstance.isModalOpen() ? 0 : dt, now / 1000);
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
