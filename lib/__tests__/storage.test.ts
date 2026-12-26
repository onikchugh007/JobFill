import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();

vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: vi.fn(async (key: string) => ({ [key]: store.has(key) ? store.get(key) : undefined })),
        set: vi.fn(async (items: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(items)) store.set(key, value);
        }),
      },
    },
  },
}));

import { createEmptyProfile } from '../profile';
import {
  clearProfile,
  exportAll,
  loadAll,
  loadProfile,
  loadSettings,
  loadSiteRules,
  parseImport,
  resetAllData,
  saveAll,
  saveProfile,
  saveSettings,
  saveSiteRules,
} from '../storage';
import { DEFAULT_SETTINGS, type Profile, type SiteRules } from '../types';

beforeEach(() => {
  store.clear();
});

function jsonResponse(body: unknown): string {
  return JSON.stringify({ app: 'JobFill', exportedAt: '2026-01-01T00:00:00.000Z', version: 1, ...(body as object) });
}

describe('storage - defaults', () => {
  it('returns clean defaults when nothing is stored', async () => {
    expect(await loadProfile()).toEqual(createEmptyProfile());
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(await loadSiteRules()).toEqual({});
    expect(await loadAll()).toEqual({
      profile: createEmptyProfile(),
      settings: DEFAULT_SETTINGS,
      siteRules: {},
    });
  });
});

describe('storage - profile', () => {
  it('saves and loads normalized profile values', async () => {
    const profile: Profile = { ...createEmptyProfile(), firstName: '  Alex  ', email: 'alex@example.com' };
    await saveProfile(profile);
    const stored = store.get('jobfill.profile.v1') as Profile;
    expect(stored.firstName).toBe('Alex');
    expect(await loadProfile()).toEqual(stored);
  });

  it('normalizes full names and invalid values on load', async () => {
    store.set('jobfill.profile.v1', {
      firstName: 'Alex',
      lastName: 'Morgan',
      needsSponsorship: 'maybe',
      remotePreference: 'Mars',
      customAnswers: [{ question: 'clearance', answer: 'Active' }],
    });
    const profile = await loadProfile();
    expect(profile.firstName).toBe('Alex');
    expect(profile.needsSponsorship).toBe('');
    expect(profile.remotePreference).toBe('');
    expect(profile.customAnswers).toHaveLength(1);
    expect(profile.customAnswers[0]!.id).toBeTruthy();
  });

  it('clearProfile resets only the profile', async () => {
    await saveProfile({ ...createEmptyProfile(), firstName: 'Alex' });
    await saveSettings({ ...DEFAULT_SETTINGS, autoRescan: false });
    await clearProfile();
    expect(await loadProfile()).toEqual(createEmptyProfile());
    expect(await loadSettings()).toEqual({ ...DEFAULT_SETTINGS, autoRescan: false });
  });
});

describe('storage - settings and site rules', () => {
  it('saves and normalizes settings', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, fillSalary: false, rememberCorrections: false });
    expect(await loadSettings()).toEqual({
      ...DEFAULT_SETTINGS,
      fillSalary: false,
      rememberCorrections: false,
    });
  });

  it('saves and normalizes site rules', async () => {
    const rules: SiteRules = {
      'example.com': {
        'first name': { type: 'profile', key: 'firstName' },
        'skip me': { type: 'skip' },
        'custom': { type: 'custom', id: 'c1' },
      },
      'empty.example.org': {},
      '': { broken: { type: 'skip' } },
    };
    await saveSiteRules(rules);
    expect(await loadSiteRules()).toEqual({
      'example.com': {
        'first name': { type: 'profile', key: 'firstName' },
        'skip me': { type: 'skip' },
        custom: { type: 'custom', id: 'c1' },
      },
    });
  });
});

describe('storage - backup and reset', () => {
  it('exports all data as a labeled JSON backup', async () => {
    await saveProfile({ ...createEmptyProfile(), firstName: 'Alex' });
    await saveSettings({ ...DEFAULT_SETTINGS, autoRescan: false });
    await saveSiteRules({ 'example.com': { 'first name': { type: 'profile', key: 'firstName' } } });

    const exported = JSON.parse(await exportAll());
    expect(exported).toMatchObject({
      app: 'JobFill',
      version: 1,
      profile: { firstName: 'Alex' },
      settings: { ...DEFAULT_SETTINGS, autoRescan: false },
      siteRules: { 'example.com': { 'first name': { type: 'profile', key: 'firstName' } } },
    });
    expect(typeof exported.exportedAt).toBe('string');
  });

  it('parses valid backups and fills in missing settings or rules', () => {
    const summary = parseImport(
      JSON.stringify({
        app: 'JobFill',
        profile: { firstName: ' Alex ', lastName: 'Morgan' },
        settings: { fillSalary: false },
        siteRules: { 'example.com': { 'first name': { type: 'profile', key: 'firstName' } } },
      }),
    );
    expect(summary).toEqual({
      profile: { ...createEmptyProfile(), firstName: 'Alex', lastName: 'Morgan' },
      settings: { ...DEFAULT_SETTINGS, fillSalary: false },
      siteRules: { 'example.com': { 'first name': { type: 'profile', key: 'firstName' } } },
    });

    const minimal = parseImport(jsonResponse({ profile: { firstName: 'Sam' } }));
    expect(minimal.profile.firstName).toBe('Sam');
    expect(minimal.settings).toEqual(DEFAULT_SETTINGS);
    expect(minimal.siteRules).toEqual({});
  });

  it('rejects invalid backup files with helpful messages', () => {
    expect(() => parseImport('{not json')).toThrow('not valid JSON');
    expect(() => parseImport('[]')).toThrow('does not contain JobFill data');
    expect(() => parseImport('"hello"')).toThrow('does not contain JobFill data');
    expect(() => parseImport(jsonResponse({ app: 'OtherApp', profile: {} }))).toThrow('not created by JobFill');
    expect(() => parseImport(jsonResponse({ settings: {} }))).toThrow('missing profile data');
  });

  it('imports a backup into storage, replacing existing data', async () => {
    await saveProfile({ ...createEmptyProfile(), firstName: 'Old' });
    await saveSiteRules({ 'old.example': { x: { type: 'skip' } } });

    const summary = parseImport(
      JSON.stringify({
        app: 'JobFill',
        profile: { firstName: 'New' },
        settings: { fillPreferences: false },
        siteRules: { 'new.example': { y: { type: 'skip' } } },
      }),
    );
    await saveAll(summary);

    expect(await loadAll()).toEqual({
      profile: { ...createEmptyProfile(), firstName: 'New' },
      settings: { ...DEFAULT_SETTINGS, fillPreferences: false },
      siteRules: { 'new.example': { y: { type: 'skip' } } },
    });
  });

  it('resetAllData erases everything back to defaults', async () => {
    await saveProfile({ ...createEmptyProfile(), firstName: 'Alex', customAnswers: [{ id: 'c1', question: 'q', answer: 'a' }] });
    await saveSettings({ ...DEFAULT_SETTINGS, fillCustomAnswers: false });
    await saveSiteRules({ 'example.com': { a: { type: 'skip' } } });

    const fresh = await resetAllData();
    expect(fresh).toEqual({
      profile: createEmptyProfile(),
      settings: DEFAULT_SETTINGS,
      siteRules: {},
    });
    expect(await loadAll()).toEqual(fresh);
  });
});
