import './style.css';
import { CeramicSynth } from './audio/synth';
import { getTileKind } from './game/map';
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
let pendingBuild: { x: number; z: number; type: TowerTypeId } | null = null;
let hud: GameHud | null = null;
let sceneRef: PastelScene | null = null;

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
  onStateChanged: () => {
    hud?.update(sim, synth.enabled);
    if (pendingBuild) {
      if (!sim.getTowerAt(pendingBuild.x, pendingBuild.z)) {
        const canBuild = sim.canPlaceTower(pendingBuild.x, pendingBuild.z, pendingBuild.type);
        sceneRef?.setHover(pendingBuild, pendingBuild.type, canBuild);
        hud?.setBuildPreview(pendingBuild, sim);
      } else {
        clearPendingBuild();
      }
    }
  },
  onMetaChanged: () => persistAll(),
  onGameOver: () => {
    clearPendingBuild();
    hud?.showGameOver(sim);
  },
});

sim.autoWave = saved.settings.autoWave;
sim.speed = saved.settings.speed;

const canvasWrap = document.getElementById('canvas-wrap')!;

const scene = new PastelScene(canvasWrap, {
  onTileTap: (coord: GridCoord, pointerType: string) => handleTileTap(coord, pointerType),
  onTileHover: (coord: GridCoord | null) => {
    if (pendingBuild) return;
    if (!coord) {
      scene.setHover(null, null, false);
      if (inspectedTowerId === null) scene.hideRangeRing();
      return;
    }
    if (selectedBuildType && !sim.getTowerAt(coord.x, coord.z) && getTileKind(coord.x, coord.z) === 'buildable') {
      const ok = sim.canPlaceTower(coord.x, coord.z, selectedBuildType);
      scene.setHover(coord, selectedBuildType, ok);
    } else {
      scene.setHover(null, null, false);
      if (inspectedTowerId === null) scene.hideRangeRing();
    }
  },
});
sceneRef = scene;

function clearPendingBuild(): void {
  pendingBuild = null;
  sceneRef?.setHover(null, null, false);
  if (inspectedTowerId === null) sceneRef?.hideRangeRing();
  hud?.setBuildPreview(null, sim);
}

function confirmPendingBuild(): void {
  if (!pendingBuild) return;
  const { x, z, type } = pendingBuild;
  const placed = sim.placeTower(x, z, type);
  if (placed) {
    clearPendingBuild();
    inspectedTowerId = placed.id;
    scene.setSelectedTile({ x, z });
    scene.showRangeRing(placed.x, placed.z, sim.getTowerRange(placed));
    hudInstance.setInspectedTower(placed.id, sim);
  }
}

const hudInstance = new GameHud({
  onSelectBuildType: (type) => {
    selectedBuildType = type;
    if (type) {
      inspectedTowerId = null;
      scene.setSelectedTile(null);
      hudInstance.setInspectedTower(null, sim);
      if (pendingBuild) {
        pendingBuild = { ...pendingBuild, type };
        const canBuild = sim.canPlaceTower(pendingBuild.x, pendingBuild.z, type);
        scene.setHover(pendingBuild, type, canBuild);
        hudInstance.setBuildPreview(pendingBuild, sim);
      } else {
        scene.hideRangeRing();
      }
    } else {
      clearPendingBuild();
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
  onConfirmBuild: () => confirmPendingBuild(),
  onCancelBuild: () => clearPendingBuild(),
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

function handleTileTap(coord: GridCoord, pointerType: string): void {
  const existing = sim.getTowerAt(coord.x, coord.z);
  if (existing) {
    clearPendingBuild();
    inspectedTowerId = existing.id;
    scene.setSelectedTile(coord);
    scene.showRangeRing(existing.x, existing.z, sim.getTowerRange(existing));
    hudInstance.setInspectedTower(existing.id, sim);
    return;
  }

  if (selectedBuildType && getTileKind(coord.x, coord.z) === 'buildable') {
    const isTouch = pointerType !== 'mouse';
    if (isTouch) {
      // Touch: 1st tap previews ghost turret + range + confirm bar; 2nd tap on same tile confirms!
      if (
        pendingBuild &&
        pendingBuild.x === coord.x &&
        pendingBuild.z === coord.z &&
        pendingBuild.type === selectedBuildType
      ) {
        confirmPendingBuild();
        return;
      }
      inspectedTowerId = null;
      scene.setSelectedTile(null);
      hudInstance.setInspectedTower(null, sim);

      pendingBuild = { x: coord.x, z: coord.z, type: selectedBuildType };
      const canBuild = sim.canPlaceTower(coord.x, coord.z, selectedBuildType);
      scene.setHover(coord, selectedBuildType, canBuild);
      hudInstance.setBuildPreview(pendingBuild, sim);
      return;
    }

    // Desktop mouse: 1-click placement (since hover already previewed the ghost + range)
    clearPendingBuild();
    const placed = sim.placeTower(coord.x, coord.z, selectedBuildType);
    if (placed) {
      inspectedTowerId = placed.id;
      scene.setSelectedTile(coord);
      scene.showRangeRing(placed.x, placed.z, sim.getTowerRange(placed));
      hudInstance.setInspectedTower(placed.id, sim);
      return;
    }
  }

  // Clicked lane/spire/decor tile: dismiss preview & inspector
  clearPendingBuild();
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
