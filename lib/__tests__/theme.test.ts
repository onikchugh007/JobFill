// @vitest-environment jsdom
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

import {
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  applyTheme,
  loadTheme,
  normalizeTheme,
  saveTheme,
} from '../theme';

beforeEach(() => {
  store.clear();
  delete document.documentElement.dataset.theme;
});

describe('theme', () => {
  it('defaults to the white light theme when nothing is stored', async () => {
    expect(DEFAULT_THEME).toBe('light');
    expect(await loadTheme()).toBe('light');
  });

  it('saves and reloads the dark theme', async () => {
    await saveTheme('dark');
    expect(store.get(THEME_STORAGE_KEY)).toBe('dark');
    expect(await loadTheme()).toBe('dark');
  });

  it('falls back to light for unknown stored values', async () => {
    store.set(THEME_STORAGE_KEY, 'neon');
    expect(normalizeTheme('neon')).toBe('light');
    expect(await loadTheme()).toBe('light');
  });

  it('mirrors the chosen theme onto the html element', () => {
    applyTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    applyTheme('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
