import type { MetaUpgradeDef, MetaUpgradeId, TowerDefinition, TowerTypeId } from './types';

export const PALETTE = {
  bg: '#F4EFE6',
  tileTop: '#F8F4EC',
  tileAlt: '#F2ECE1',
  tileSide: '#E5DDD0',
  laneTop: '#EAE2D4',
  laneBorder: '#DDD3C2',
  spireIvory: '#FAF6EE',
  spireTerracotta: '#DF9B86',
  spireSage: '#B6C9B8',
  spireGold: '#E6C78A',
  treeSage: '#B4C7B2',
  treeClay: '#D9A796',
  treeTrunk: '#C8B8A6',
  enemyCube: '#E2A294',
  enemyOcta: '#BFA9C9',
  enemyDodeca: '#98A8B8',
  enemyBoss: '#D78A76',
  highlightValid: '#B6C9B8',
  highlightInvalid: '#DF9B86',
};

export const TOWER_LIST: TowerDefinition[] = [
  {
    id: 'dart',
    name: 'Ivory Dart',
    tagline: 'Rapid-fire ceramic bolt turret',
    cost: 120,
    upgradeBaseCost: 90,
    damage: 16,
    range: 3.1,
    fireRate: 2.1,
    splashRadius: 0,
    slowFactor: 0,
    slowDuration: 0,
    projectileSpeed: 12,
    arcHeight: 0.45,
    color: '#F5EFE4',
    accentColor: '#D6B88D',
  },
  {
    id: 'mortar',
    name: 'Clay Mortar',
    tagline: 'High-arc splash shell for crowds',
    cost: 220,
    upgradeBaseCost: 150,
    damage: 34,
    range: 3.6,
    fireRate: 0.72,
    splashRadius: 1.55,
    slowFactor: 0,
    slowDuration: 0,
    projectileSpeed: 6.2,
    arcHeight: 2.2,
    color: '#DF9B86',
    accentColor: '#F3DFD6',
  },
  {
    id: 'frost',
    name: 'Mist Spire',
    tagline: 'Chills & slows enemies in an area',
    cost: 280,
    upgradeBaseCost: 180,
    damage: 14,
    range: 3.2,
    fireRate: 1.05,
    splashRadius: 1.35,
    slowFactor: 0.44,
    slowDuration: 2.6,
    projectileSpeed: 8.5,
    arcHeight: 0.85,
    color: '#9CB3C5',
    accentColor: '#DCE6EE',
  },
  {
    id: 'prism',
    name: 'Sage Prism',
    tagline: 'Long-range sniper · +15% dmg per neighbor',
    cost: 420,
    upgradeBaseCost: 260,
    damage: 78,
    range: 4.9,
    fireRate: 0.62,
    splashRadius: 0,
    slowFactor: 0,
    slowDuration: 0,
    projectileSpeed: 16,
    arcHeight: 0.3,
    color: '#A5BEA8',
    accentColor: '#E5EFE6',
  },
];

export const TOWERS_BY_ID: Record<TowerTypeId, TowerDefinition> = Object.fromEntries(
  TOWER_LIST.map((t) => [t.id, t])
) as Record<TowerTypeId, TowerDefinition>;

export const META_UPGRADES: MetaUpgradeDef[] = [
  {
    id: 'spirePower',
    name: 'Spire Monolith',
    description: 'Raises the central Spire physically and boosts its prism bolts.',
    baseCost: 5,
    costGrowth: 1.55,
    maxLevel: 12,
    formatEffect: (lv) => `Tier ${lv + 1} · ${Math.round(24 * (1 + lv * 0.45))} dmg`,
  },
  {
    id: 'startGold',
    name: 'Ceramic Treasury',
    description: 'Start every run with extra Gold to deploy your opening setup.',
    baseCost: 4,
    costGrowth: 1.5,
    maxLevel: 15,
    formatEffect: (lv) => `${320 + lv * 75} starting gold`,
  },
  {
    id: 'turretDamage',
    name: 'Turret Craft',
    description: 'Permanent damage multiplier for all placed turrets.',
    baseCost: 6,
    costGrowth: 1.6,
    maxLevel: 20,
    formatEffect: (lv) => `+${lv * 14}% damage`,
  },
  {
    id: 'fireRate',
    name: 'Clockwork Grace',
    description: 'Permanent attack speed bonus for all turrets and the Spire.',
    baseCost: 7,
    costGrowth: 1.65,
    maxLevel: 15,
    formatEffect: (lv) => `+${lv * 8}% fire rate`,
  },
  {
    id: 'goldGain',
    name: 'Golden Harvest',
    description: 'Earn more Gold from defeated polyhedra and wave clears.',
    baseCost: 6,
    costGrowth: 1.55,
    maxLevel: 15,
    formatEffect: (lv) => `+${lv * 12}% gold`,
  },
  {
    id: 'maxHearts',
    name: 'Reinforced Steps',
    description: 'Increase maximum Spire integrity hearts per run.',
    baseCost: 5,
    costGrowth: 1.55,
    maxLevel: 10,
    formatEffect: (lv) => `${20 + lv * 4} max hearts`,
  },
  {
    id: 'shardGain',
    name: 'Shard Resonance',
    description: 'Amplify permanent Shards earned from waves and bosses.',
    baseCost: 10,
    costGrowth: 1.75,
    maxLevel: 12,
    formatEffect: (lv) => `+${lv * 20}% shards`,
  },
];

export function getMetaUpgradeCost(id: MetaUpgradeId, currentLevel: number): number {
  const def = META_UPGRADES.find((u) => u.id === id)!;
  return Math.round(def.baseCost * Math.pow(def.costGrowth, currentLevel));
}

export function getTowerUpgradeCost(type: TowerTypeId, currentLevel: number): number {
  const def = TOWERS_BY_ID[type];
  return Math.round(def.upgradeBaseCost * Math.pow(1.62, currentLevel - 1));
}
