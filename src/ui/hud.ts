import {
  META_UPGRADES,
  TOWER_LIST,
  TOWERS_BY_ID,
  getMetaUpgradeCost,
  getTowerUpgradeCost,
} from '../game/config';
import type { GameSimulation } from '../game/simulation';
import type { MetaUpgradeId, TowerTypeId } from '../game/types';

export interface HudCallbacks {
  onSelectBuildType: (type: TowerTypeId | null) => void;
  onSendWave: () => void;
  onToggleSpeed: () => void;
  onToggleAuto: () => void;
  onToggleSound: () => void;
  onResetCam: () => void;
  onUpgradeTower: (towerId: number) => void;
  onCycleTarget: (towerId: number) => void;
  onSellTower: (towerId: number) => void;
  onCloseInspector: () => void;
  onConfirmBuild: () => void;
  onCancelBuild: () => void;
  onBuyMeta: (id: MetaUpgradeId) => void;
  onNewRun: () => void;
  onExportSave: () => void;
  onImportSave: () => void;
}

const TOWER_ICONS: Record<TowerTypeId, string> = {
  dart: `<svg viewBox="0 0 36 36" width="30" height="30" aria-hidden="true">
    <rect x="7" y="25" width="22" height="6" rx="2" fill="#E5DAC8"/>
    <rect x="10" y="13" width="16" height="13" rx="2" fill="#FAF5EB" stroke="#D8CCB9" stroke-width="1.2"/>
    <rect x="10" y="20" width="16" height="3" fill="#DF957E"/>
    <rect x="13" y="8" width="10" height="6" rx="1.5" fill="#DBB782"/>
    <rect x="20" y="9.5" width="9" height="3" rx="1.5" fill="#DF957E"/>
  </svg>`,
  pulse: `<svg viewBox="0 0 36 36" width="30" height="30" aria-hidden="true">
    <rect x="7" y="25" width="22" height="6" rx="2" fill="#E5DAC8"/>
    <rect x="11" y="16" width="14" height="10" rx="2" fill="#E6C27A"/>
    <polygon points="18,6 25,14 11,14" fill="#D8AD5C"/>
    <ellipse cx="18" cy="18" rx="12" ry="4" fill="none" stroke="#DF957E" stroke-width="2"/>
  </svg>`,
  mortar: `<svg viewBox="0 0 36 36" width="30" height="30" aria-hidden="true">
    <rect x="7" y="25" width="22" height="6" rx="2" fill="#E5DAC8"/>
    <rect x="10" y="14" width="16" height="12" rx="2" fill="#DF957E"/>
    <rect x="10" y="11" width="4" height="4" rx="1" fill="#DF957E"/>
    <rect x="22" y="11" width="4" height="4" rx="1" fill="#DF957E"/>
    <path d="M16 15 L24 7 L28 11 L20 19 Z" fill="#C97D67"/>
    <circle cx="26" cy="9" r="2.2" fill="#F6E2DA"/>
  </svg>`,
  frost: `<svg viewBox="0 0 36 36" width="30" height="30" aria-hidden="true">
    <rect x="7" y="25" width="22" height="6" rx="2" fill="#E5DAC8"/>
    <rect x="11" y="15" width="14" height="11" rx="2" fill="#95AEC2"/>
    <polygon points="18,4 24,11 18,17 12,11" fill="#DDE8F0" stroke="#7F9CB3" stroke-width="1.2"/>
  </svg>`,
  prism: `<svg viewBox="0 0 36 36" width="30" height="30" aria-hidden="true">
    <rect x="7" y="25" width="22" height="6" rx="2" fill="#E5DAC8"/>
    <polygon points="18,9 25,26 11,26" fill="#9EB9A1"/>
    <polygon points="18,3 22,8 18,12 14,8" fill="#E5F0E6" stroke="#7C9A80" stroke-width="1.1"/>
  </svg>`,
};

export class GameHud {
  private hudHearts = document.getElementById('hud-hearts')!;
  private hudWave = document.getElementById('hud-wave')!;
  private hudGold = document.getElementById('hud-gold')!;
  private hudShards = document.getElementById('hud-shards')!;
  private btnWaveAction = document.getElementById('btn-wave-action') as HTMLButtonElement;
  private btnWorkshop = document.getElementById('btn-workshop') as HTMLButtonElement;
  private btnSpeed = document.getElementById('btn-speed') as HTMLButtonElement;
  private btnAuto = document.getElementById('btn-auto') as HTMLButtonElement;
  private btnSound = document.getElementById('btn-sound') as HTMLButtonElement;
  private btnResetCam = document.getElementById('btn-reset-cam') as HTMLButtonElement;

  private dockItems = document.getElementById('dock-items')!;
  private inspector = document.getElementById('inspector')!;
  private inspIcon = document.getElementById('insp-icon')!;
  private inspName = document.getElementById('insp-name')!;
  private inspRole = document.getElementById('insp-role')!;
  private inspMeta = document.getElementById('insp-meta')!;
  private inspStats = document.getElementById('insp-stats')!;
  private inspUpgrade = document.getElementById('insp-upgrade') as HTMLButtonElement;
  private inspTarget = document.getElementById('insp-target') as HTMLButtonElement;
  private inspSell = document.getElementById('insp-sell') as HTMLButtonElement;
  private inspClose = document.getElementById('insp-close') as HTMLButtonElement;

  private buildConfirmEl = document.getElementById('build-confirm')!;
  private bcIcon = document.getElementById('bc-icon')!;
  private bcName = document.getElementById('bc-name')!;
  private bcRole = document.getElementById('bc-role')!;
  private bcDesc = document.getElementById('bc-desc')!;
  private bcStats = document.getElementById('bc-stats')!;
  private bcPlace = document.getElementById('bc-place') as HTMLButtonElement;
  private bcCancel = document.getElementById('bc-cancel') as HTMLButtonElement;

  private workshopDialog = document.getElementById('workshop-dialog') as HTMLDialogElement;
  private workshopClose = document.getElementById('workshop-close') as HTMLButtonElement;
  private wsShards = document.getElementById('ws-shards')!;
  private wsBestWave = document.getElementById('ws-best-wave')!;
  private wsSpireTier = document.getElementById('ws-spire-tier')!;
  private wsUpgrades = document.getElementById('ws-upgrades')!;
  private btnExport = document.getElementById('btn-export') as HTMLButtonElement;
  private btnImport = document.getElementById('btn-import') as HTMLButtonElement;
  private btnAscend = document.getElementById('btn-ascend') as HTMLButtonElement;

  private gameoverDialog = document.getElementById('gameover-dialog') as HTMLDialogElement;
  private goSummary = document.getElementById('go-summary')!;
  private goWorkshop = document.getElementById('go-workshop') as HTMLButtonElement;
  private goRestart = document.getElementById('go-restart') as HTMLButtonElement;

  private toastEl = document.getElementById('toast')!;
  private toastTimer: number | null = null;

  private selectedBuildType: TowerTypeId | null = 'dart';
  private inspectedTowerId: number | null = null;
  private isGameOver = false;
  private callbacks: HudCallbacks;

  constructor(callbacks: HudCallbacks) {
    this.callbacks = callbacks;
    this.installLightDismissFallback();
    this.buildDock();
    this.bindEvents();
  }

  // Fallback for Safari where <dialog closedby="any"> is not yet supported
  private installLightDismissFallback(): void {
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e: PointerEvent, dialog: HTMLDialogElement) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[closedby="any"]')) {
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', (e) => {
          pressedOutside = outside(e, dialog);
        });
        dialog.addEventListener('pointerup', (e) => {
          if (pressedOutside && outside(e, dialog)) dialog.close();
        });
      }
    }
  }

  private buildDock(): void {
    this.dockItems.innerHTML = '';
    for (const def of TOWER_LIST) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dock-card';
      btn.dataset.tower = def.id;
      btn.title = `${def.name} (${def.role}) — ${def.tagline}`;
      btn.innerHTML = `
        <span class="dock-icon">${TOWER_ICONS[def.id]}</span>
        <span class="dock-name">${def.name}</span>
        <span class="dock-cost">◆ ${def.cost}</span>
      `;
      btn.addEventListener('click', () => {
        const next = this.selectedBuildType === def.id ? null : def.id;
        this.setSelectedBuildType(next);
        this.callbacks.onSelectBuildType(next);
      });
      this.dockItems.appendChild(btn);
    }
    this.setSelectedBuildType('dart');
  }

  private bindEvents(): void {
    this.btnWaveAction.addEventListener('click', () => {
      if (this.isGameOver) {
        if (this.gameoverDialog.open) this.gameoverDialog.close();
        this.callbacks.onNewRun();
      } else {
        this.callbacks.onSendWave();
      }
    });
    this.btnWorkshop.addEventListener('click', () => {
      if (!this.workshopDialog.open) this.workshopDialog.showModal();
    });
    this.workshopClose.addEventListener('click', () => this.workshopDialog.close());

    // If user opened Spire Workshop from Game Over and then closed it, return to Game Over modal so they're never stuck!
    this.workshopDialog.addEventListener('close', () => {
      if (this.isGameOver && !this.gameoverDialog.open) {
        this.gameoverDialog.showModal();
      }
    });

    // Prevent accidental Esc/back dismiss of Game Over dialog
    this.gameoverDialog.addEventListener('cancel', (e) => {
      e.preventDefault();
    });

    this.btnSpeed.addEventListener('click', () => this.callbacks.onToggleSpeed());
    this.btnAuto.addEventListener('click', () => this.callbacks.onToggleAuto());
    this.btnSound.addEventListener('click', () => this.callbacks.onToggleSound());
    this.btnResetCam.addEventListener('click', () => this.callbacks.onResetCam());

    this.inspClose.addEventListener('click', () => this.callbacks.onCloseInspector());
    this.inspUpgrade.addEventListener('click', () => {
      if (this.inspectedTowerId !== null) this.callbacks.onUpgradeTower(this.inspectedTowerId);
    });
    this.inspTarget.addEventListener('click', () => {
      if (this.inspectedTowerId !== null) this.callbacks.onCycleTarget(this.inspectedTowerId);
    });
    this.inspSell.addEventListener('click', () => {
      if (this.inspectedTowerId !== null) this.callbacks.onSellTower(this.inspectedTowerId);
    });
    this.bcPlace.addEventListener('click', () => this.callbacks.onConfirmBuild());
    this.bcCancel.addEventListener('click', () => this.callbacks.onCancelBuild());

    this.btnExport.addEventListener('click', () => this.callbacks.onExportSave());
    this.btnImport.addEventListener('click', () => this.callbacks.onImportSave());
    this.btnAscend.addEventListener('click', () => {
      this.isGameOver = false;
      this.workshopDialog.close();
      this.callbacks.onNewRun();
    });

    this.goWorkshop.addEventListener('click', () => {
      this.gameoverDialog.close();
      this.workshopDialog.showModal();
    });
    this.goRestart.addEventListener('click', () => {
      this.isGameOver = false;
      this.gameoverDialog.close();
      this.callbacks.onNewRun();
    });
  }

  public setSelectedBuildType(type: TowerTypeId | null): void {
    this.selectedBuildType = type;
    for (const el of this.dockItems.querySelectorAll<HTMLButtonElement>('.dock-card')) {
      el.classList.toggle('active', el.dataset.tower === type);
    }
  }

  public setInspectedTower(towerId: number | null, sim: GameSimulation): void {
    this.inspectedTowerId = towerId;
    this.renderInspector(sim);
  }

  public setBuildPreview(
    preview: { x: number; z: number; type: TowerTypeId } | null,
    sim: GameSimulation
  ): void {
    if (!preview) {
      this.buildConfirmEl.classList.add('hidden');
      return;
    }
    const def = TOWERS_BY_ID[preview.type];
    const { damage, synPct } = sim.getPreviewDamage(preview.type, preview.x, preview.z);
    const rate = def.fireRate * (1 + sim.meta.upgrades.fireRate * 0.08);
    const canAfford = sim.gold >= def.cost;

    this.bcIcon.innerHTML = TOWER_ICONS[preview.type];
    this.bcName.textContent = def.name;
    this.bcRole.textContent = def.role;
    this.bcDesc.textContent = def.tagline;

    const synBadge = synPct > 0 ? `<span class="stat-bonus">+${synPct}%</span>` : '';
    const extraStat = def.pulseAoe
      ? `<div class="stat-box"><span class="stat-k">AREA</span><span class="stat-v">360° All</span></div>`
      : def.slowFactor > 0
      ? `<div class="stat-box"><span class="stat-k">SLOW</span><span class="stat-v">${Math.round(def.slowFactor * 100)}%</span></div>`
      : def.splashRadius > 0
      ? `<div class="stat-box"><span class="stat-k">SPLASH</span><span class="stat-v">${def.splashRadius.toFixed(1)} tiles</span></div>`
      : `<div class="stat-box"><span class="stat-k">RANGE</span><span class="stat-v">${def.range.toFixed(1)} tiles</span></div>`;

    this.bcStats.innerHTML = `
      <div class="stat-box"><span class="stat-k">DAMAGE</span><span class="stat-v">${damage} ${synBadge}</span></div>
      <div class="stat-box"><span class="stat-k">SPEED</span><span class="stat-v">${rate.toFixed(2)}/s</span></div>
      ${extraStat}
    `;

    this.bcPlace.textContent = canAfford
      ? `Build ${def.name} · ◆ ${def.cost}`
      : `Need ◆ ${def.cost} Gold`;
    this.bcPlace.disabled = !canAfford;
    this.buildConfirmEl.classList.remove('hidden');
  }

  public isModalOpen(): boolean {
    return this.workshopDialog.open || this.gameoverDialog.open;
  }

  public showGameOver(sim: GameSimulation): void {
    this.isGameOver = true;
    this.goSummary.textContent = `Reached Wave ${sim.wave} · Earned ★ ${sim.runShardsEarned} Shards`;
    if (!this.gameoverDialog.open) this.gameoverDialog.showModal();
  }

  public showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.remove('hidden');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.add('hidden');
    }, 2400);
  }

  public update(sim: GameSimulation, soundEnabled: boolean): void {
    this.isGameOver = sim.gameOver;
    this.hudHearts.textContent = `${sim.hearts}`;
    this.hudWave.textContent = `${Math.max(1, sim.wave)}`;
    this.hudGold.textContent = `${sim.gold.toLocaleString()}`;
    this.hudShards.textContent = `${sim.meta.shards.toLocaleString()}`;

    if (sim.gameOver) {
      this.btnWaveAction.disabled = false;
      this.btnWaveAction.textContent = `Start New Run`;
    } else if (sim.waveActive) {
      this.btnWaveAction.disabled = true;
      this.btnWaveAction.textContent = `In Progress`;
    } else if (sim.wave === 0) {
      this.btnWaveAction.disabled = false;
      this.btnWaveAction.textContent = `Start Wave 1`;
    } else if (sim.autoWave && sim.autoWaveCooldown > 0) {
      this.btnWaveAction.disabled = false;
      this.btnWaveAction.textContent = `Wave ${sim.wave + 1} (${Math.ceil(sim.autoWaveCooldown)}s)`;
    } else {
      this.btnWaveAction.disabled = false;
      this.btnWaveAction.textContent = `Send Wave ${sim.wave + 1}`;
    }

    this.btnSpeed.textContent = `${sim.speed}×`;
    this.btnSpeed.classList.toggle('speed-2', sim.speed === 2);
    this.btnSpeed.classList.toggle('speed-3', sim.speed === 3);

    this.btnAuto.setAttribute('aria-pressed', String(sim.autoWave));
    this.btnAuto.classList.toggle('active', sim.autoWave);
    this.btnSound.setAttribute('aria-pressed', String(soundEnabled));
    this.btnSound.classList.toggle('active', soundEnabled);

    // Update affordability on dock
    for (const el of this.dockItems.querySelectorAll<HTMLButtonElement>('.dock-card')) {
      const id = el.dataset.tower as TowerTypeId;
      const affordable = sim.gold >= TOWERS_BY_ID[id].cost;
      el.classList.toggle('unaffordable', !affordable);
    }

    this.renderInspector(sim);
    this.renderWorkshop(sim);
  }

  private renderInspector(sim: GameSimulation): void {
    if (this.inspectedTowerId === null) {
      this.inspector.classList.add('hidden');
      return;
    }
    const tower = sim.towers.find((t) => t.id === this.inspectedTowerId);
    if (!tower) {
      this.inspectedTowerId = null;
      this.inspector.classList.add('hidden');
      return;
    }

    const def = TOWERS_BY_ID[tower.type];
    const dmg = sim.getTowerDamage(tower);
    const nextDmg = sim.getTowerDamage(tower, tower.level + 1);
    const rate = sim.getTowerFireRate(tower);
    const range = sim.getTowerRange(tower);
    const synPct = Math.round((sim.getSynergyMultiplier(tower) - 1) * 100);
    const upgCost = getTowerUpgradeCost(tower.type, tower.level);
    const refund = Math.round(tower.totalInvested * 0.75);

    this.inspIcon.innerHTML = TOWER_ICONS[tower.type];
    this.inspName.textContent = def.name;
    this.inspRole.textContent = def.role;
    this.inspMeta.textContent = `Lv ${tower.level} · Synergy +${synPct}% · ${tower.kills} kills`;

    this.inspStats.innerHTML = `
      <div class="stat-box"><span class="stat-k">DAMAGE</span><span class="stat-v">${dmg} <span class="stat-next">→${nextDmg}</span></span></div>
      <div class="stat-box"><span class="stat-k">SPEED</span><span class="stat-v">${rate.toFixed(2)}/s</span></div>
      <div class="stat-box"><span class="stat-k">RANGE</span><span class="stat-v">${range.toFixed(1)}</span></div>
    `;

    this.inspUpgrade.textContent = `Upgrade ◆${upgCost}`;
    this.inspUpgrade.disabled = sim.gold < upgCost;

    if (def.pulseAoe) {
      this.inspTarget.textContent = '360° All';
      this.inspTarget.disabled = true;
    } else {
      this.inspTarget.disabled = false;
      this.inspTarget.textContent =
        tower.targetMode === 'first' ? 'First' : tower.targetMode === 'strong' ? 'Strong' : 'Close';
    }
    this.inspSell.textContent = `Sell +${refund}`;

    this.inspector.classList.remove('hidden');
  }

  private renderWorkshop(sim: GameSimulation): void {
    this.wsShards.textContent = `★ ${sim.meta.shards.toLocaleString()}`;
    this.wsBestWave.textContent = `${sim.meta.bestWave}`;
    this.wsSpireTier.textContent = `Tier ${sim.getSpireTier()}`;

    this.wsUpgrades.innerHTML = '';
    for (const def of META_UPGRADES) {
      const lv = sim.meta.upgrades[def.id];
      const maxed = lv >= def.maxLevel;
      const cost = getMetaUpgradeCost(def.id, lv);
      const canBuy = !maxed && sim.meta.shards >= cost;

      const card = document.createElement('div');
      card.className = 'ws-card';
      card.innerHTML = `
        <div class="ws-card-top">
          <strong>${def.name}</strong>
          <span class="ws-lv">Lv ${lv}/${def.maxLevel}</span>
        </div>
        <p class="ws-desc">${def.description}</p>
        <div class="ws-card-bottom">
          <span class="ws-effect">${def.formatEffect(lv)}</span>
          <button type="button" class="btn-buy" ${canBuy ? '' : 'disabled'}>
            ${maxed ? 'Maxed' : `★ ${cost}`}
          </button>
        </div>
      `;
      const btn = card.querySelector<HTMLButtonElement>('.btn-buy')!;
      btn.addEventListener('click', () => this.callbacks.onBuyMeta(def.id));
      this.wsUpgrades.appendChild(card);
    }
  }
}
