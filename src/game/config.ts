import type { MetaUpgradeDef, MetaUpgradeId, TowerDefinition, TowerTypeId } from './types';

export const PALETTE = {
  bg: '#F7F1E7',
  tileTop: '#FCF8F0',
  tileAlt: '#F8F2E6',
  tileSide: '#E4D9C7',
  laneTop: '#E8DEC9',
  laneBorder: '#D8CBB4',
  spireIvory: '#FFFBF3',
  spireTerracotta: '#DF957E',
  spireSage: '#AEC7B1',
  spireGold: '#E8C57B',
  treeSage: '#A7C1A6',
  treeClay: '#DDA08D',
  treeTrunk: '#C4B09A',
  enemyCube: '#E59582',
  enemyOcta: '#B89BC7',
  enemyDodeca: '#8BA2B9',
  enemyBoss: '#D67B64',
  highlightValid: '#A7C1A6',
  highlightInvalid: '#DF957E',
};

export const TOWER_LIST: TowerDefinition[] = [
  {
    id: 'dart',
    name: 'Ivory Dart',
    tagline: 'Rapid ceramic bolts',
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
    color: '#FAF5EB',
    accentColor: '#DBB782',
  },
  {
    id: 'mortar',
    name: 'Clay Mortar',
    tagline: 'High-arc splash AoE',
    cost: 220,
    upgradeBaseCost: 150,
    damage: 34,
    range: 3.6,
    fireRate: 0.72,
    splashRadius: 1.55,
    slowFactor: 0,
    slowDuration: 0,
    projectileSpeed: 6.2,
    arcHeight: 2.25,
    color: '#DF957E',
    accentColor: '#F6E2DA',
  },
  {
    id: 'frost',
    name: 'Mist Spire',
    tagline: 'Area slow & chill',
    cost: 280,
    upgradeBaseCost: 180,
    damage: 14,
    range: 3.25,
    fireRate: 1.05,
    splashRadius: 1.4,
    slowFactor: 0.45,
    slowDuration: 2.7,
    projectileSpeed: 8.5,
    arcHeight: 0.85,
    color: '#95AEC2',
    accentColor: '#DDE8F0',
  },
  {
    id: 'prism',
    name: 'Sage Prism',
    tagline: 'Sniper · +15% neighbor buff',
    cost: 420,
    upgradeBaseCost: 260,
    damage: 80,
    range: 4.95,
    fireRate: 0.64,
    splashRadius: 0,
    slowFactor: 0,
    slowDuration: 0,
    projectileSpeed: 16,
    arcHeight: 0.32,
    color: '#9EB9A1',
    accentColor: '#E5F0E6',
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
    formatEffect: (lv) => `${350 + lv * 75} starting gold`,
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
