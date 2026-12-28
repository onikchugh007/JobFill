// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyProfile } from '@/lib/profile';
import type { ScannedField } from '@/lib/types';

const mocks = vi.hoisted(() => {
  const store = new Map<string, unknown>();
  const state = { scanFields: [] as unknown[], filledCount: 0 };
  const calls = {
    scan: 0,
    fills: [] as Array<{ tabId: number; frameId?: number; items: Array<{ fieldId: string; value: string }> }>,
    undos: [] as number[],
  };

  const browser = {
    storage: {
      local: {
        get: async (keys: string | string[] | Record<string, unknown>): Promise<Record<string, unknown>> => {
          const list = Array.isArray(keys) ? keys : typeof keys === 'string' ? [keys] : Object.keys(keys);
          const result: Record<string, unknown> = {};
          for (const key of list) {
            if (store.has(key)) result[key] = store.get(key);
          }
          return result;
        },
        set: async (items: Record<string, unknown>): Promise<void> => {
          for (const [key, value] of Object.entries(items)) store.set(key, value);
        },
      },
    },
    tabs: {
      query: async (): Promise<Array<{ id: number; windowId: number; url: string; title: string }>> => [
        { id: 7, windowId: 1, url: 'https://jobs.example.com/apply', title: 'Apply — Example' },
      ],
      sendMessage: async (
        tabId: number,
        message: { type: string; items?: Array<{ fieldId: string; value: string }> },
        options?: { frameId?: number },
      ): Promise<unknown> => {
        switch (message.type) {
          case 'JOBFILL_READ': return { ok: true, value: '30 days' };
          case 'JOBFILL_SCAN':
            calls.scan += 1;
            return {
              ok: true,
              url: 'https://jobs.example.com/apply',
              title: 'Apply — Example',
              host: 'jobs.example.com',
              fields: state.scanFields,
            };
          case 'JOBFILL_FILL': {
            const items = message.items ?? [];
            calls.fills.push({ tabId, frameId: options?.frameId, items });
            state.filledCount = items.length;
            return {
              ok: true,
              results: items.map((item) => ({ fieldId: item.fieldId, status: 'filled' })),
              filledCount: items.length,
              alreadyCount: 0,
              failedCount: 0,
            };
          }
          case 'JOBFILL_UNDO': {
            calls.undos.push(tabId);
            const restoredCount = state.filledCount;
            state.filledCount = 0;
            return { ok: true, restoredCount };
          }
          default:
            return undefined;
        }
      },
      onActivated: { addListener: () => undefined, removeListener: () => undefined },
      onUpdated: { addListener: () => undefined, removeListener: () => undefined },
    },
    runtime: {
      onMessage: { addListener: () => undefined, removeListener: () => undefined },
      getManifest: () => ({ version: '0.1.0' }),
    },
    permissions: {
      contains: async (): Promise<boolean> => false,
      request: async (): Promise<boolean> => true,
      remove: async (): Promise<boolean> => true,
    },
    scripting: {
      executeScript: async (): Promise<Array<{ frameId: number }>> => [{ frameId: 0 }],
    },
  };

  return { store, state, calls, browser };
});

vi.mock('wxt/browser', () => ({ browser: mocks.browser }));

import { App } from '../sidepanel/App';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

async function settle(ms = 30): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

function findButton(text: string): HTMLButtonElement {
  const button = Array.from(container.querySelectorAll('button')).find((el) =>
    (el.textContent ?? '').replace(/\s+/g, ' ').includes(text),
  );
  if (!button) throw new Error(`No button containing "${text}" was rendered.`);
  return button;
}

function field(partial: Partial<ScannedField> & { id: string }): ScannedField {
  return {
    kind: 'text',
    inputType: 'text',
    label: '',
    context: '',
    placeholder: '',
    name: '',
    idAttr: '',
    autocomplete: '',
    required: false,
    options: [],
    currentValue: '',
    sensitive: false,
    ...partial,
  };
}

beforeEach(() => {
  mocks.store.clear();
  mocks.state.scanFields = [];
  mocks.state.filledCount = 0;
  mocks.calls.scan = 0;
  mocks.calls.fills = [];
  mocks.calls.undos = [];
  delete document.documentElement.dataset.theme;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
});

describe('side panel smoke test', () => {
  it('starts learning on an application even with an empty profile',async()=>{
    await act(async()=>{root.render(<App />)});
    await settle(60);
    expect(findButton('Fill').getAttribute('aria-selected')).toBe('true');
    expect(mocks.calls.scan).toBe(1);
  });

  it('opens on the Profile tab away from applications for a first-time user', async () => {
    const query = vi.spyOn(mocks.browser.tabs,'query').mockResolvedValue([{ id:7,windowId:1,url:'https://example.com',title:'Home' }]);
    await act(async () => {
      root.render(<App />);
    });
    await settle();

    expect(container.textContent).toContain('JobFill');
    expect(container.textContent).toContain('Profile completeness');
    expect(container.textContent).toContain('0%');
    expect(container.textContent).toContain('Stored only in this browser');
    expect(findButton('Profile').getAttribute('aria-selected')).toBe('true');
    expect(mocks.calls.scan).toBe(0);
    query.mockRestore();
  });

  it('scans the active tab, fills only selected fields, and undoes the changes', async () => {
    mocks.store.set('jobfill.profile.v1', { ...createEmptyProfile(), firstName: 'Alex', email: 'alex@example.com' });
    mocks.state.scanFields = [
      field({ id: 'fn', label: 'First name', autocomplete: 'given-name' }),
      field({
        id: 'ssn',
        label: 'Social Security Number',
        sensitive: true,
        manualReason: 'Left blank for your privacy',
      }),
    ];

    await act(async () => {
      root.render(<App />);
    });
    await settle(60);

    // Returning users land on the Fill tab, which scans the page automatically.
    expect(findButton('Fill').getAttribute('aria-selected')).toBe('true');
    expect(mocks.calls.scan).toBe(1);
    expect(container.textContent).toContain('First name');
    expect(container.textContent).toContain('High match');
    expect(container.textContent).toContain('Alex');
    // Sensitive fields are listed as manual and never selected.
    expect(container.textContent).toContain('Social Security Number');
    expect(container.textContent).toContain('Left blank for your privacy');
    expect(container.textContent).toContain('2 fields found');

    const fillButton = findButton('Fill 1 selected');
    await act(async () => {
      fillButton.click();
    });
    await settle(60);

    expect(mocks.calls.fills).toHaveLength(1);
    expect(mocks.calls.fills[0]).toEqual({
      tabId: 7,
      frameId: 0,
      items: [{ fieldId: 'fn', target: { type: 'profile', key: 'firstName' }, value: 'Alex' }],
    });
    expect(container.textContent).toContain('Filled on the page');
    expect(container.textContent).toContain('Done: 1 filled.');
    expect(container.textContent).toContain('submit the form yourself');

    const undoButton = findButton('Undo');
    await act(async () => {
      undoButton.click();
    });
    await settle(60);

    expect(mocks.calls.undos).toEqual([7]);
    expect(container.textContent).toContain('Restored 1 field to the previous value.');
    expect(container.textContent).not.toContain('Filled on the page');
    expect(Array.from(container.querySelectorAll('button')).some((el) => (el.textContent ?? '').trim() === 'Undo')).toBe(
      false,
    );
  });

  it('remembers a live answer and fills it on a later scan', async () => {
    mocks.store.set('jobfill.profile.v1', { ...createEmptyProfile(), firstName: 'Alex' });
    mocks.state.scanFields = [field({ id: 'one', label: 'Internship duration?' })];
    await act(async () => { root.render(<App />); });
    await settle(60);
    await act(async () => { findButton('Remember answer').click(); });
    expect(container.querySelector<HTMLTextAreaElement>('.memory-editor textarea')?.value).toBe('30 days');
    await act(async () => { findButton('Save answer').click(); });
    await settle();
    expect(mocks.store.get('jobfill.profile.v1')).toMatchObject({
      customAnswers: [{ exact: true, answer: '30 days' }],
    });
    mocks.state.scanFields = [field({ id: 'two', label: 'Internship duration *' })];
    await act(async () => { findButton('Scan page').click(); });
    await settle();
    await act(async () => { findButton('Fill 1 selected').click(); });
    expect(mocks.calls.fills[0]?.items[0]).toMatchObject({ fieldId: 'two', value: '30 days' });
  });

  it('uses the white light theme by default and switches theme from the header', async () => {
    await act(async () => {
      root.render(<App />);
    });
    await settle();

    // The old "On device" tag is gone; the theme toggle sits in its place.
    expect(container.textContent).not.toContain('On device');
    expect(document.documentElement.dataset.theme).toBe('light');

    const darkButton = container.querySelector<HTMLButtonElement>('button[aria-label="Dark theme"]');
    const lightButton = container.querySelector<HTMLButtonElement>('button[aria-label="Light theme"]');
    expect(darkButton).not.toBeNull();
    expect(lightButton).not.toBeNull();
    expect(lightButton?.getAttribute('aria-pressed')).toBe('true');
    expect(darkButton?.getAttribute('aria-pressed')).toBe('false');

    await act(async () => {
      darkButton?.click();
    });
    await settle();

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(mocks.store.get('jobfill.theme.v1')).toBe('dark');
    expect(darkButton?.getAttribute('aria-pressed')).toBe('true');
    expect(lightButton?.getAttribute('aria-pressed')).toBe('false');

    await act(async () => {
      lightButton?.click();
    });
    await settle();

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(mocks.store.get('jobfill.theme.v1')).toBe('light');
    expect(lightButton?.getAttribute('aria-pressed')).toBe('true');
  });

  it('restores a saved dark theme from local storage', async () => {
    mocks.store.set('jobfill.theme.v1', 'dark');
    await act(async () => {
      root.render(<App />);
    });
    await settle();

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(container.querySelector('button[aria-label="Dark theme"]')?.getAttribute('aria-pressed')).toBe('true');
  });
});
