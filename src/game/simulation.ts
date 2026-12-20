import {
  PALETTE,
  TOWERS_BY_ID,
  getMetaUpgradeCost,
  getTowerUpgradeCost,
  META_UPGRADES,
} from './config';
import { GRID_CENTER, LANES, getTileKind } from './map';
import type {
  EnemyInstance,
  EnemyTypeId,
  MetaState,
  MetaUpgradeId,
  ParticleEvent,
  ProjectileInstance,
  TargetMode,
  TowerInstance,
  TowerTypeId,
} from './types';

export type SoundEvent =
  | 'shoot'
  | 'pulse'
  | 'mortar'
  | 'frost'
  | 'prism'
  | 'kill'
  | 'build'
  | 'upgrade'
  | 'wave'
  | 'hurt';

interface SpawnEntry {
  delay: number;
  type: EnemyTypeId;
  laneIndex: number;
}

export interface SplashRingEvent {
  x: number;
  z: number;
  radius: number;
  color: string;
}

export class GameSimulation {
  public meta: MetaState;
  public gold = 350;
  public hearts = 20;
  public maxHearts = 20;
  public wave = 0;
  public waveActive = false;
  public autoWave = true;
  public autoWaveCooldown = 0;
  public speed: 1 | 2 | 3 = 1;
  public gameOver = false;
  public runShardsEarned = 0;

  public towers: TowerInstance[] = [];
  public enemies: EnemyInstance[] = [];
  public projectiles: ProjectileInstance[] = [];
  public particleQueue: ParticleEvent[] = [];
  public splashQueue: SplashRingEvent[] = [];
  public soundQueue: SoundEvent[] = [];

  public spireCooldown = 0;
  public spireRecoil = 0;

  private nextId = 1;
  private spawnQueue: SpawnEntry[] = [];
  private spawnTimer = 0;
  private onStateChanged: () => void;
  private onMetaChanged: () => void;
  private onGameOver: () => void;

  constructor(
    meta: MetaState,
    callbacks: {
      onStateChanged: () => void;
      onMetaChanged: () => void;
      onGameOver: () => void;
    }
  ) {
    this.meta = meta;
    this.onStateChanged = callbacks.onStateChanged;
    this.onMetaChanged = callbacks.onMetaChanged;
    this.onGameOver = callbacks.onGameOver;
    this.startNewRun(false);
  }

  public startNewRun(countAsRun = true): void {
    if (countAsRun) {
      this.meta.totalRuns += 1;
      this.onMetaChanged();
    }
    this.maxHearts = 20 + this.meta.upgrades.maxHearts * 4;
    this.hearts = this.maxHearts;
    this.gold = 350 + this.meta.upgrades.startGold * 75;
    this.wave = 0;
    this.waveActive = false;
    this.autoWaveCooldown = 0;
    this.gameOver = false;
    this.runShardsEarned = 0;
    this.towers = [];
    this.enemies = [];
    this.projectiles = [];
    this.splashQueue = [];
    this.spawnQueue = [];
    this.spawnTimer = 0;
    this.spireCooldown = 0;
    this.spireRecoil = 0;
    this.onStateChanged();
  }

  public getSpireTier(): number {
    return this.meta.upgrades.spirePower + 1;
  }

  public getSpireDamage(): number {
    return Math.round(24 * (1 + this.meta.upgrades.spirePower * 0.45));
  }

  public getSpireFireRate(): number {
    return 1.15 * (1 + this.meta.upgrades.fireRate * 0.08);
  }

  public getSpireRange(): number {
    return 4.6 + Math.min(1.6, this.meta.upgrades.spirePower * 0.14);
  }

  public getNeighborCount(x: number, z: number, excludeId?: number): number {
    let count = 0;
    for (const t of this.towers) {
      if (t.id === excludeId) continue;
      if (Math.abs(t.x - x) <= 1 && Math.abs(t.z - z) <= 1) {
        count++;
      }
    }
    return count;
  }

  public getSynergyMultiplier(tower: TowerInstance): number {
    const neighbors = this.getNeighborCount(tower.x, tower.z, tower.id);
    const perNeighbor = tower.type === 'prism' ? 0.15 : tower.type === 'pulse' ? 0.1 : 0.08;
    return 1 + neighbors * perNeighbor;
  }

  public getTowerDamage(tower: TowerInstance, levelOverride?: number): number {
    const def = TOWERS_BY_ID[tower.type];
    const lv = levelOverride ?? tower.level;
    const levelMult = Math.pow(1.42, lv - 1);
    const metaMult = 1 + this.meta.upgrades.turretDamage * 0.14;
    const synMult = this.getSynergyMultiplier(tower);
    return Math.round(def.damage * levelMult * metaMult * synMult);
  }

  public getTowerFireRate(tower: TowerInstance, levelOverride?: number): number {
    const def = TOWERS_BY_ID[tower.type];
    const lv = levelOverride ?? tower.level;
    const levelMult = 1 + (lv - 1) * 0.12;
    const metaMult = 1 + this.meta.upgrades.fireRate * 0.08;
    return def.fireRate * levelMult * metaMult;
  }

  public getTowerRange(tower: TowerInstance, levelOverride?: number): number {
    const def = TOWERS_BY_ID[tower.type];
    const lv = levelOverride ?? tower.level;
    return def.range + (lv - 1) * 0.22;
  }

  public getPreviewDamage(type: TowerTypeId, x: number, z: number): { damage: number; synPct: number } {
    const def = TOWERS_BY_ID[type];
    const neighbors = this.getNeighborCount(x, z);
    const perNeighbor = type === 'prism' ? 0.15 : type === 'pulse' ? 0.1 : 0.08;
    const synMult = 1 + neighbors * perNeighbor;
    const metaMult = 1 + this.meta.upgrades.turretDamage * 0.14;
    return {
      damage: Math.round(def.damage * metaMult * synMult),
      synPct: Math.round((synMult - 1) * 100),
    };
  }

  public getTowerAt(x: number, z: number): TowerInstance | undefined {
    return this.towers.find((t) => t.x === x && t.z === z);
  }

  public canPlaceTower(x: number, z: number, type: TowerTypeId): boolean {
    if (this.gameOver) return false;
    if (getTileKind(x, z) !== 'buildable') return false;
    if (this.getTowerAt(x, z)) return false;
    const def = TOWERS_BY_ID[type];
    return this.gold >= def.cost;
  }

  public placeTower(x: number, z: number, type: TowerTypeId): TowerInstance | null {
    if (!this.canPlaceTower(x, z, type)) return null;
    const def = TOWERS_BY_ID[type];
    this.gold -= def.cost;
    const tower: TowerInstance = {
      id: this.nextId++,
      type,
      x,
      z,
      level: 1,
      cooldown: 0.15,
      targetMode: 'first',
      aimAngle: 0,
      recoil: 0,
      totalInvested: def.cost,
      kills: 0,
    };
    this.towers.push(tower);
    this.particleQueue.push({
      x,
      y: 0.35,
      z,
      color: def.color,
      count: 10,
      scale: 0.9,
    });
    this.soundQueue.push('build');
    this.onStateChanged();
    return tower;
  }

  public upgradeTower(towerId: number): boolean {
    const tower = this.towers.find((t) => t.id === towerId);
    if (!tower || this.gameOver) return false;
    const cost = getTowerUpgradeCost(tower.type, tower.level);
    if (this.gold < cost) return false;
    this.gold -= cost;
    tower.level += 1;
    tower.totalInvested += cost;
    const def = TOWERS_BY_ID[tower.type];
    this.particleQueue.push({
      x: tower.x,
      y: 0.55 + tower.level * 0.1,
      z: tower.z,
      color: def.accentColor,
      count: 12,
      scale: 1.0,
    });
    this.soundQueue.push('upgrade');
    this.onStateChanged();
    return true;
  }

  public cycleTargetMode(towerId: number): TargetMode | null {
    const tower = this.towers.find((t) => t.id === towerId);
    if (!tower) return null;
    const order: TargetMode[] = ['first', 'strong', 'close'];
    const idx = order.indexOf(tower.targetMode);
    tower.targetMode = order[(idx + 1) % order.length];
    this.onStateChanged();
    return tower.targetMode;
  }

  public sellTower(towerId: number): number {
    const idx = this.towers.findIndex((t) => t.id === towerId);
    if (idx === -1) return 0;
    const tower = this.towers[idx];
    const refund = Math.round(tower.totalInvested * 0.75);
    this.gold += refund;
    this.towers.splice(idx, 1);
    this.particleQueue.push({
      x: tower.x,
      y: 0.3,
      z: tower.z,
      color: PALETTE.tileSide,
      count: 8,
    });
    this.onStateChanged();
    return refund;
  }

  public buyMetaUpgrade(id: MetaUpgradeId): boolean {
    const def = META_UPGRADES.find((u) => u.id === id);
    if (!def) return false;
    const cur = this.meta.upgrades[id];
    if (cur >= def.maxLevel) return false;
    const cost = getMetaUpgradeCost(id, cur);
    if (this.meta.shards < cost) return false;
    this.meta.shards -= cost;
    this.meta.upgrades[id] = cur + 1;
    if (id === 'maxHearts') {
      this.maxHearts += 4;
      this.hearts = Math.min(this.maxHearts, this.hearts + 4);
    }
    this.soundQueue.push('upgrade');
    this.onMetaChanged();
    this.onStateChanged();
    return true;
  }

  public startNextWave(): void {
    if (this.waveActive || this.gameOver) return;
    this.wave += 1;
    this.waveActive = true;
    this.autoWaveCooldown = 0;
    this.spawnQueue = this.buildWaveQueue(this.wave);
    this.spawnTimer = 0.25;
    this.soundQueue.push('wave');
    this.onStateChanged();
  }

  private buildWaveQueue(waveNum: number): SpawnEntry[] {
    const queue: SpawnEntry[] = [];
    const activeLanes =
      waveNum === 1 ? [0] : waveNum === 2 ? [0, 2] : waveNum === 3 ? [0, 1, 2] : [0, 1, 2, 3];

    const isBossWave = waveNum % 5 === 0;
    const count = Math.round(7 + waveNum * 2.6);
    const baseDelay = Math.max(0.28, 0.92 - waveNum * 0.025);

    for (let i = 0; i < count; i++) {
      const laneIndex = activeLanes[i % activeLanes.length];
      let type: EnemyTypeId = 'cube';
      if (waveNum >= 3 && i % 3 === 1) type = 'octa';
      if (waveNum >= 4 && i % 5 === 4) type = 'dodeca';
      queue.push({
        delay: i === 0 ? 0.1 : baseDelay * (type === 'octa' ? 0.72 : 1),
        type,
        laneIndex,
      });
    }

    if (waveNum >= 3 && waveNum % 3 === 0) {
      queue.push({
        delay: 0.9,
        type: 'cache',
        laneIndex: waveNum % activeLanes.length,
      });
    }

    if (isBossWave) {
      queue.push({
        delay: 1.1,
        type: 'boss',
        laneIndex: (waveNum / 5 - 1) % 4,
      });
    }

    return queue;
  }

  private spawnEnemy(type: EnemyTypeId, laneIndex: number): void {
    const lane = LANES[laneIndex];
    const start = lane[0];
    const hpScale = Math.pow(1.23, this.wave - 1);
    const goldMult = 1 + this.meta.upgrades.goldGain * 0.12;
    const shardMult = 1 + this.meta.upgrades.shardGain * 0.2;

    const specs: Record<
      EnemyTypeId,
      { hp: number; speed: number; gold: number; shards: number; hearts: number }
    > = {
      cube: { hp: 36, speed: 1.35, gold: 13, shards: 0, hearts: 1 },
      octa: { hp: 23, speed: 2.05, gold: 11, shards: 0, hearts: 1 },
      dodeca: { hp: 96, speed: 0.88, gold: 28, shards: 0, hearts: 2 },
      cache: {
        hp: 68,
        speed: 1.85,
        gold: 85,
        shards: Math.max(1, Math.round(1.5 * shardMult)),
        hearts: 1,
      },
      boss: {
        hp: 380,
        speed: 0.72,
        gold: 120,
        shards: Math.max(3, Math.round((3 + this.wave * 0.45) * shardMult)),
        hearts: 5,
      },
    };

    const s = specs[type];
    const maxHp = Math.round(s.hp * hpScale);
    this.enemies.push({
      id: this.nextId++,
      type,
      laneIndex,
      waypointIndex: 0,
      progress: 0,
      x: start.x,
      z: start.z,
      hp: maxHp,
      maxHp,
      speed: s.speed * (1 + Math.min(0.45, this.wave * 0.012)),
      goldValue: Math.max(1, Math.round(s.gold * goldMult)),
      shardValue: s.shards,
      heartDamage: s.hearts,
      slowTimer: 0,
      slowFactor: 0,
      hitFlash: 0,
      distanceTraveled: 0,
      rotation: Math.random() * Math.PI * 2,
    });
  }

  public update(rawDt: number): void {
    if (this.gameOver) return;
    const dt = Math.min(rawDt, 0.05) * this.speed;

    // Auto-wave trigger only after Wave 1 has begun (gives player calm setup time at start)
    if (!this.waveActive && this.autoWave && this.wave > 0 && this.enemies.length === 0) {
      const prevSec = Math.ceil(this.autoWaveCooldown);
      this.autoWaveCooldown -= dt;
      if (this.autoWaveCooldown <= 0) {
        this.startNextWave();
      } else if (Math.ceil(this.autoWaveCooldown) !== prevSec) {
        this.onStateChanged();
      }
    }

    // Spawning
    if (this.spawnQueue.length > 0) {
      this.spawnTimer -= dt;
      while (this.spawnQueue.length > 0 && this.spawnTimer <= 0) {
        const next = this.spawnQueue.shift()!;
        this.spawnEnemy(next.type, next.laneIndex);
        this.spawnTimer += this.spawnQueue[0]?.delay ?? 0;
      }
    }

    // Update enemies along waypoints
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.slowTimer > 0) {
        e.slowTimer = Math.max(0, e.slowTimer - dt);
        if (e.slowTimer === 0) e.slowFactor = 0;
      }
      if (e.hitFlash > 0) {
        e.hitFlash = Math.max(0, e.hitFlash - dt * 5);
      }

      const lane = LANES[e.laneIndex];
      const curWp = lane[e.waypointIndex];
      const nextWp = lane[e.waypointIndex + 1];
      if (!nextWp) {
        // Reached Spire!
        this.hearts = Math.max(0, this.hearts - e.heartDamage);
        this.enemies.splice(i, 1);
        this.soundQueue.push('hurt');
        this.particleQueue.push({
          x: GRID_CENTER,
          y: 0.7,
          z: GRID_CENTER,
          color: PALETTE.spireTerracotta,
          count: 14,
          scale: 1.2,
        });
        this.onStateChanged();
        if (this.hearts <= 0) {
          this.triggerGameOver();
          return;
        }
        continue;
      }

      const segLen = Math.hypot(nextWp.x - curWp.x, nextWp.z - curWp.z);
      const effectiveSpeed = e.speed * (1 - e.slowFactor);
      const step = effectiveSpeed * dt;
      e.distanceTraveled += step;
      e.progress += step / Math.max(0.001, segLen);
      e.rotation += dt * (e.type === 'octa' ? 3.2 : 1.7);

      while (e.progress >= 1 && e.waypointIndex < lane.length - 1) {
        e.progress -= 1;
        e.waypointIndex += 1;
      }

      const a = lane[e.waypointIndex];
      const b = lane[e.waypointIndex + 1];
      if (!b) {
        e.x = a.x;
        e.z = a.z;
      } else {
        e.x = a.x + (b.x - a.x) * e.progress;
        e.z = a.z + (b.z - a.z) * e.progress;
      }
    }

    // Central Spire combat
    this.spireCooldown = Math.max(0, this.spireCooldown - dt);
    this.spireRecoil = Math.max(0, this.spireRecoil - dt * 4);
    if (this.spireCooldown <= 0 && this.enemies.length > 0) {
      const target = this.pickTarget(GRID_CENTER, GRID_CENTER, this.getSpireRange(), 'first');
      if (target) {
        const tierHeight = 1.6 + this.getSpireTier() * 0.32;
        const dist = Math.hypot(target.x - GRID_CENTER, target.z - GRID_CENTER);
        this.projectiles.push({
          id: this.nextId++,
          sourceTowerId: null,
          fromX: GRID_CENTER,
          fromY: tierHeight,
          fromZ: GRID_CENTER,
          targetId: target.id,
          targetX: target.x,
          targetZ: target.z,
          progress: 0,
          duration: Math.max(0.14, dist / 13),
          arcHeight: 0.7,
          damage: this.getSpireDamage(),
          splashRadius: 0,
          slowFactor: 0,
          slowDuration: 0,
          color: PALETTE.spireGold,
          fromSpire: true,
        });
        this.spireCooldown = 1 / this.getSpireFireRate();
        this.spireRecoil = 1;
        this.soundQueue.push('prism');
      }
    }

    // Turrets fire
    for (const t of this.towers) {
      t.cooldown = Math.max(0, t.cooldown - dt);
      t.recoil = Math.max(0, t.recoil - dt * 5);
      const def = TOWERS_BY_ID[t.type];
      const range = this.getTowerRange(t);

      // True 360-degree Pulse AoE tower: hits ALL enemies in range simultaneously
      if (def.pulseAoe) {
        if (t.cooldown <= 0) {
          const r2 = range * range;
          const hits: EnemyInstance[] = [];
          for (const e of this.enemies) {
            const dx = e.x - t.x;
            const dz = e.z - t.z;
            if (dx * dx + dz * dz <= r2) hits.push(e);
          }
          if (hits.length > 0) {
            const dmg = this.getTowerDamage(t);
            for (const e of hits) {
              this.damageEnemy(e, dmg, 0, 0, t.id);
            }
            this.splashQueue.push({
              x: t.x,
              z: t.z,
              radius: range,
              color: def.color,
            });
            this.particleQueue.push({
              x: t.x,
              y: 0.55,
              z: t.z,
              color: def.accentColor,
              count: 8,
              scale: 0.85,
            });
            t.cooldown = 1 / this.getTowerFireRate(t);
            t.recoil = 1;
            this.soundQueue.push('pulse');
          }
        }
        continue;
      }

      const target = this.pickTarget(t.x, t.z, range, t.targetMode);
      if (target) {
        t.aimAngle = Math.atan2(target.x - t.x, target.z - t.z);
        if (t.cooldown <= 0) {
          const dist = Math.hypot(target.x - t.x, target.z - t.z);
          const dur = Math.max(0.1, dist / def.projectileSpeed);
          this.projectiles.push({
            id: this.nextId++,
            sourceTowerId: t.id,
            fromX: t.x,
            fromY: 0.65 + (t.level - 1) * 0.08,
            fromZ: t.z,
            targetId: target.id,
            targetX: target.x,
            targetZ: target.z,
            progress: 0,
            duration: dur,
            arcHeight: def.arcHeight,
            damage: this.getTowerDamage(t),
            splashRadius: def.splashRadius,
            slowFactor: def.slowFactor,
            slowDuration: def.slowDuration,
            color: def.color,
            fromSpire: false,
          });
          t.cooldown = 1 / this.getTowerFireRate(t);
          t.recoil = 1;
          this.soundQueue.push(
            t.type === 'mortar'
              ? 'mortar'
              : t.type === 'frost'
              ? 'frost'
              : t.type === 'prism'
              ? 'prism'
              : 'shoot'
          );
        }
      }
    }

    // Update projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      const liveTarget = this.enemies.find((e) => e.id === p.targetId);
      if (liveTarget) {
        p.targetX = liveTarget.x;
        p.targetZ = liveTarget.z;
      }
      p.progress += dt / p.duration;
      if (p.progress >= 1) {
        this.resolveImpact(p);
        this.projectiles.splice(i, 1);
      }
    }

    // Check wave completion
    if (this.waveActive && this.spawnQueue.length === 0 && this.enemies.length === 0) {
      this.waveActive = false;
      this.autoWaveCooldown = 3.0;

      // Wave clear bonus
      const goldMult = 1 + this.meta.upgrades.goldGain * 0.12;
      const shardMult = 1 + this.meta.upgrades.shardGain * 0.2;
      const waveGold = Math.round((30 + this.wave * 12) * goldMult);
      const waveShards = Math.max(1, Math.round((1 + Math.floor(this.wave / 2)) * shardMult));

      this.gold += waveGold;
      this.grantShards(waveShards);
      if (this.wave > this.meta.bestWave) {
        this.meta.bestWave = this.wave;
        this.onMetaChanged();
      }
      this.onStateChanged();
    }
  }

  private pickTarget(
    ox: number,
    oz: number,
    range: number,
    mode: TargetMode
  ): EnemyInstance | null {
    let best: EnemyInstance | null = null;
    let bestScore = -Infinity;
    const r2 = range * range;

    for (const e of this.enemies) {
      const dx = e.x - ox;
      const dz = e.z - oz;
      const d2 = dx * dx + dz * dz;
      if (d2 > r2) continue;

      let score = 0;
      if (mode === 'first') score = e.distanceTraveled;
      else if (mode === 'strong') score = e.hp;
      else score = -d2;

      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  private resolveImpact(p: ProjectileInstance): void {
    if (p.splashRadius > 0) {
      const r2 = p.splashRadius * p.splashRadius;
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        const dx = e.x - p.targetX;
        const dz = e.z - p.targetZ;
        if (dx * dx + dz * dz <= r2) {
          this.damageEnemy(e, p.damage, p.slowFactor, p.slowDuration, p.sourceTowerId);
        }
      }
      this.splashQueue.push({
        x: p.targetX,
        z: p.targetZ,
        radius: p.splashRadius,
        color: p.color,
      });
      this.particleQueue.push({
        x: p.targetX,
        y: 0.25,
        z: p.targetZ,
        color: p.color,
        count: 10,
        scale: 1.15,
      });
    } else {
      const target = this.enemies.find((e) => e.id === p.targetId);
      if (target) {
        this.damageEnemy(target, p.damage, p.slowFactor, p.slowDuration, p.sourceTowerId);
      }
      this.particleQueue.push({
        x: p.targetX,
        y: 0.28,
        z: p.targetZ,
        color: p.color,
        count: 5,
        scale: 0.75,
      });
    }
  }

  private damageEnemy(
    e: EnemyInstance,
    damage: number,
    slowFactor: number,
    slowDuration: number,
    sourceTowerId: number | null = null
  ): void {
    e.hp -= damage;
    e.hitFlash = 1;
    if (slowFactor > 0 && slowDuration > 0) {
      e.slowFactor = Math.max(e.slowFactor, slowFactor);
      e.slowTimer = Math.max(e.slowTimer, slowDuration);
    }
    if (e.hp <= 0) {
      const idx = this.enemies.indexOf(e);
      if (idx !== -1) {
        this.enemies.splice(idx, 1);
        if (sourceTowerId !== null) {
          const src = this.towers.find((t) => t.id === sourceTowerId);
          if (src) src.kills += 1;
        }
        this.gold += e.goldValue;
        if (e.shardValue > 0) {
          this.grantShards(e.shardValue);
        }
        this.particleQueue.push({
          x: e.x,
          y: 0.3,
          z: e.z,
          color:
            e.type === 'boss'
              ? PALETTE.enemyBoss
              : e.type === 'cache'
              ? PALETTE.enemyCache
              : e.type === 'dodeca'
              ? PALETTE.enemyDodeca
              : e.type === 'octa'
              ? PALETTE.enemyOcta
              : PALETTE.enemyCube,
          count: e.type === 'boss' ? 22 : e.type === 'cache' ? 16 : 9,
          scale: e.type === 'boss' ? 1.5 : e.type === 'cache' ? 1.2 : 0.9,
        });
        this.soundQueue.push('kill');
        this.onStateChanged();
      }
    }
  }

  private grantShards(amount: number): void {
    if (amount <= 0) return;
    this.runShardsEarned += amount;
    this.meta.shards += amount;
    this.meta.totalShardsEarned += amount;
    this.onMetaChanged();
  }

  private triggerGameOver(): void {
    this.gameOver = true;
    this.waveActive = false;
    if (this.wave > this.meta.bestWave) {
      this.meta.bestWave = this.wave;
    }
    this.onMetaChanged();
    this.onStateChanged();
    this.onGameOver();
  }
}
