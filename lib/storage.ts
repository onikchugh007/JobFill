import { browser } from 'wxt/browser';
import {
  createEmptyProfile,
  normalizeProfile,
  normalizeSettings,
  normalizeSiteRules,
} from './profile';
import { DEFAULT_SETTINGS, type Profile, type Settings, type SiteRules, type StoredData } from './types';

const KEYS = {
  profile: 'jobfill.profile.v1',
  settings: 'jobfill.settings.v1',
  siteRules: 'jobfill.siteRules.v1',
} as const;

async function getValue<T>(key: string): Promise<T | undefined> {
  const result = await browser.storage.local.get(key);
  return result[key] as T | undefined;
}

export async function loadProfile(): Promise<Profile> {
  try {
    const raw = await getValue<unknown>(KEYS.profile);
    return raw === undefined ? createEmptyProfile() : normalizeProfile(raw);
  } catch {
    return createEmptyProfile();
  }
}

export async function saveProfile(profile: Profile): Promise<void> {
  await browser.storage.local.set({ [KEYS.profile]: normalizeProfile(profile) });
}

export async function loadSettings(): Promise<Settings> {
  try {
    const raw = await getValue<unknown>(KEYS.settings);
    return raw === undefined ? { ...DEFAULT_SETTINGS } : normalizeSettings(raw);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(settings: Settings): Promise<void> {
  await browser.storage.local.set({ [KEYS.settings]: normalizeSettings(settings) });
}

export async function loadSiteRules(): Promise<SiteRules> {
  try {
    const raw = await getValue<unknown>(KEYS.siteRules);
    return raw === undefined ? {} : normalizeSiteRules(raw);
  } catch {
    return {};
  }
}

export async function saveSiteRules(rules: SiteRules): Promise<void> {
  await browser.storage.local.set({ [KEYS.siteRules]: normalizeSiteRules(rules) });
}

export async function loadAll(): Promise<StoredData> {
  const [profile, settings, siteRules] = await Promise.all([loadProfile(), loadSettings(), loadSiteRules()]);
  return { profile, settings, siteRules };
}

export async function exportAll(): Promise<string> {
  const data = await loadAll();
  return JSON.stringify(
    {
      app: 'JobFill',
      exportedAt: new Date().toISOString(),
      version: 1,
      ...data,
    },
    null,
    2,
  );
}

export interface ImportSummary {
  profile: Profile;
  settings: Settings;
  siteRules: SiteRules;
}

export function parseImport(text: string): ImportSummary {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('That backup file does not contain JobFill data.');
  }
  const source = raw as Record<string, unknown>;
  if (source.app !== undefined && source.app !== 'JobFill') {
    throw new Error('That backup was not created by JobFill.');
  }
  if (source.profile === undefined) {
    throw new Error('That backup file is missing profile data.');
  }
  return {
    profile: normalizeProfile(source.profile),
    settings: normalizeSettings(source.settings),
    siteRules: normalizeSiteRules(source.siteRules),
  };
}

export async function saveAll(data: ImportSummary): Promise<void> {
  await Promise.all([saveProfile(data.profile), saveSettings(data.settings), saveSiteRules(data.siteRules)]);
}

export async function clearProfile(): Promise<void> {
  await browser.storage.local.set({ [KEYS.profile]: createEmptyProfile() });
}

/** Erases every JobFill key and returns the fresh defaults written to storage. */
export async function resetAllData(): Promise<StoredData> {
  const fresh: StoredData = {
    profile: createEmptyProfile(),
    settings: { ...DEFAULT_SETTINGS },
    siteRules: {},
  };
  await saveAll(fresh);
  return fresh;
}
