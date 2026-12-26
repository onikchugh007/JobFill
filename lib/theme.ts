import { browser } from 'wxt/browser';

export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'jobfill.theme.v1';

/** White is the default look; dark is opt-in from the header toggle. */
export const DEFAULT_THEME: Theme = 'light';

export function normalizeTheme(raw: unknown): Theme {
  return raw === 'dark' ? 'dark' : 'light';
}

/** Mirrors the chosen theme onto <html data-theme="…"> so the stylesheet can switch tokens. */
export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
}

export async function loadTheme(): Promise<Theme> {
  try {
    const stored = await browser.storage.local.get(THEME_STORAGE_KEY);
    return normalizeTheme(stored[THEME_STORAGE_KEY]);
  } catch {
    return DEFAULT_THEME;
  }
}

export async function saveTheme(theme: Theme): Promise<void> {
  await browser.storage.local.set({ [THEME_STORAGE_KEY]: theme });
}
