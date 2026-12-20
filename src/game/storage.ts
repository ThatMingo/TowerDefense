import type { MetaState, MetaUpgradeId, SavedData } from './types';

const STORAGE_KEY = 'prism_spire_save_v1';

export function createDefaultMeta(): MetaState {
  return {
    shards: 0,
    totalShardsEarned: 0,
    bestWave: 0,
    totalRuns: 0,
    upgrades: {
      spirePower: 0,
      startGold: 0,
      turretDamage: 0,
      fireRate: 0,
      goldGain: 0,
      maxHearts: 0,
      shardGain: 0,
    },
  };
}

export function createDefaultSave(): SavedData {
  return {
    version: 1,
    meta: createDefaultMeta(),
    settings: {
      autoWave: true,
      speed: 1,
      sound: true,
    },
  };
}

export function loadSave(): SavedData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<SavedData>;
    return mergeSave(parsed);
  } catch {
    return createDefaultSave();
  }
}

export function writeSave(data: SavedData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export function exportSaveCode(data: SavedData): string {
  const json = JSON.stringify(data);
  return btoa(unescape(encodeURIComponent(json)));
}

export function importSaveCode(code: string): SavedData | null {
  try {
    const json = decodeURIComponent(escape(atob(code.trim())));
    const parsed = JSON.parse(json) as Partial<SavedData>;
    if (!parsed || typeof parsed !== 'object' || !parsed.meta) return null;
    return mergeSave(parsed);
  } catch {
    return null;
  }
}

function mergeSave(parsed: Partial<SavedData>): SavedData {
  const def = createDefaultSave();
  const upgKeys: MetaUpgradeId[] = [
    'spirePower',
    'startGold',
    'turretDamage',
    'fireRate',
    'goldGain',
    'maxHearts',
    'shardGain',
  ];
  const mergedUpgrades = { ...def.meta.upgrades };
  for (const k of upgKeys) {
    const v = parsed.meta?.upgrades?.[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      mergedUpgrades[k] = Math.floor(v);
    }
  }
  return {
    version: 1,
    meta: {
      shards: Math.max(0, Math.floor(parsed.meta?.shards ?? 0)),
      totalShardsEarned: Math.max(0, Math.floor(parsed.meta?.totalShardsEarned ?? 0)),
      bestWave: Math.max(0, Math.floor(parsed.meta?.bestWave ?? 0)),
      totalRuns: Math.max(0, Math.floor(parsed.meta?.totalRuns ?? 0)),
      upgrades: mergedUpgrades,
    },
    settings: {
      autoWave: parsed.settings?.autoWave ?? true,
      speed:
        parsed.settings?.speed === 2 || parsed.settings?.speed === 3
          ? parsed.settings.speed
          : 1,
      sound: parsed.settings?.sound ?? true,
    },
  };
}
