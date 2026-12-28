import { browser } from 'wxt/browser';
import type {
  AutofillMessage,
  ContentStateResponse,
  FillInstruction,
  FillResponse,
  ScanResponse,
  UndoResponse,
} from './types';

export const ALL_SITE_ORIGINS = ['http://*/*', 'https://*/*'];
const AUTOFILL_SCRIPT_FILE = '/autofill.js' as const;

export interface ActiveTabInfo {
  id: number;
  windowId: number;
  url: string;
  title: string;
  host: string;
}

export async function getActiveTab(): Promise<ActiveTabInfo | null> {
  // `currentWindow` resolves to the window this side panel belongs to. Fall
  // back to the last focused window for contexts where that is unavailable.
  let tabs = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tabs[0]) tabs = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  const tab = tabs[0];
  if (!tab || typeof tab.id !== 'number') return null;
  let host = '';
  try {
    host = tab.url ? new URL(tab.url).hostname : '';
  } catch {
    host = '';
  }
  return {
    id: tab.id,
    windowId: tab.windowId,
    url: tab.url ?? '',
    title: tab.title ?? '',
    host,
  };
}

export function isRestrictedPage(url: string): boolean {
  if (!url) return true;
  return /^(chrome|edge|brave|opera|vivaldi|about|devtools|view-source|chrome-extension|moz-extension):/i.test(url) ||
    url.startsWith('https://chrome.google.com/webstore') ||
    url.startsWith('https://chromewebstore.google.com');
}

export async function hasAllSitesPermission(): Promise<boolean> {
  try {
    return await browser.permissions.contains({ origins: ALL_SITE_ORIGINS });
  } catch {
    return false;
  }
}

export async function requestAllSitesPermission(): Promise<boolean> {
  try {
    return await browser.permissions.request({ origins: ALL_SITE_ORIGINS });
  } catch {
    return false;
  }
}

export async function removeAllSitesPermission(): Promise<void> {
  try {
    await browser.permissions.remove({ origins: ALL_SITE_ORIGINS });
  } catch {
    // Ignore: permission may not have been granted.
  }
}

/**
 * Inject the autofill script into the tab. When `includeAllFrames` is true the
 * caller must have host access to the page (activeTab or optional all-sites
 * permission). Returns the frame ids where the script is now present.
 */
export async function injectAutofill(tabId: number, includeAllFrames: boolean): Promise<number[]> {
  const target = includeAllFrames ? { tabId, allFrames: true } : { tabId };
  const results = await browser.scripting.executeScript({
    target,
    files: [AUTOFILL_SCRIPT_FILE],
  });
  const frameIds = new Set<number>();
  for (const result of results) {
    if (typeof result.frameId === 'number') frameIds.add(result.frameId);
  }
  if (frameIds.size === 0) frameIds.add(0);
  return Array.from(frameIds).sort((a, b) => a - b);
}

export async function sendToFrame<T>(tabId: number, frameId: number, message: AutofillMessage): Promise<T> {
  return (await browser.tabs.sendMessage(tabId, message, { frameId })) as T;
}

export async function collectScan(tabId: number, allFrames: boolean, allowPersonal = false): Promise<{ frameIds: number[]; responses: Array<{ frameId: number; response: ScanResponse }> }> {
  const frameIds = await injectAutofill(tabId, allFrames);
  const responses: Array<{ frameId: number; response: ScanResponse }> = [];
  for (const frameId of frameIds) {
    try {
      const response = await sendToFrame<ScanResponse>(tabId, frameId, { type: 'JOBFILL_SCAN', allowPersonal });
      if (response?.ok) responses.push({ frameId, response });
    } catch {
      // Some frames (sandboxed, detached or restricted) do not respond. Skip them.
    }
  }
  return { frameIds, responses };
}

export async function fillFrame(tabId: number, frameId: number, items: FillInstruction[]): Promise<FillResponse> {
  return sendToFrame<FillResponse>(tabId, frameId, { type: 'JOBFILL_FILL', items });
}

export async function undoFrame(tabId: number, frameId: number): Promise<UndoResponse> {
  return sendToFrame<UndoResponse>(tabId, frameId, { type: 'JOBFILL_UNDO' });
}

export async function getFrameState(tabId: number, frameId: number): Promise<ContentStateResponse | null> {
  try {
    return await sendToFrame<ContentStateResponse>(tabId, frameId, { type: 'JOBFILL_GET_STATE' });
  } catch {
    return null;
  }
}
