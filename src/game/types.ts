export type TileKind = 'buildable' | 'lane' | 'spire' | 'decor';

export type TowerTypeId = 'dart' | 'pulse' | 'mortar' | 'frost' | 'prism';

export type TargetMode = 'first' | 'strong' | 'close';

export type EnemyTypeId = 'cube' | 'octa' | 'dodeca' | 'cache' | 'boss';

export type MetaUpgradeId =
  | 'spirePower'
  | 'startGold'
  | 'turretDamage'
  | 'fireRate'
  | 'goldGain'
  | 'maxHearts'
  | 'shardGain';

export interface GridCoord {
  x: number;
  z: number;
}

export interface TowerDefinition {
  id: TowerTypeId;
  name: string;
  role: string;
  tagline: string;
  cost: number;
  upgradeBaseCost: number;
  damage: number;
  range: number; // in grid tiles
  fireRate: number; // shots per second
  pulseAoe?: boolean; // true = 360-degree shockwave hitting all enemies in range
  splashRadius: number; // 0 for single target
  slowFactor: number; // 0 = no slow, e.g. 0.42 = 42% slow
  slowDuration: number; // seconds
  projectileSpeed: number;
  arcHeight: number;
  color: string;
  accentColor: string;
}

export interface TowerInstance {
  id: number;
  type: TowerTypeId;
  x: number;
  z: number;
  level: number;
  cooldown: number;
  targetMode: TargetMode;
  aimAngle: number;
  recoil: number;
  totalInvested: number;
  kills: number;
}

export interface EnemyInstance {
  id: number;
  type: EnemyTypeId;
  laneIndex: number;
  waypointIndex: number;
  progress: number; // 0..1 between current and next waypoint
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  speed: number;
  goldValue: number;
  shardValue: number;
  heartDamage: number;
  slowTimer: number;
  slowFactor: number;
  hitFlash: number;
  distanceTraveled: number;
  rotation: number;
}

export interface ProjectileInstance {
  id: number;
  sourceTowerId: number | null;
  fromX: number;
  fromY: number;
  fromZ: number;
  targetId: number;
  targetX: number;
  targetZ: number;
  progress: number; // 0..1
  duration: number;
  arcHeight: number;
  damage: number;
  splashRadius: number;
  slowFactor: number;
  slowDuration: number;
  color: string;
  fromSpire: boolean;
}

export interface ParticleEvent {
  x: number;
  y: number;
  z: number;
  color: string;
  count: number;
  scale?: number;
}

export interface MetaUpgradeDef {
  id: MetaUpgradeId;
  name: string;
  description: string;
  baseCost: number;
  costGrowth: number;
  maxLevel: number;
  formatEffect: (level: number) => string;
}

export interface MetaState {
  shards: number;
  totalShardsEarned: number;
  bestWave: number;
  totalRuns: number;
  upgrades: Record<MetaUpgradeId, number>;
}

export interface SavedData {
  version: number;
  meta: MetaState;
  settings: {
    autoWave: boolean;
    speed: 1 | 2 | 3;
    sound: boolean;
  };
}
