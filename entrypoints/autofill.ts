import { browser } from 'wxt/browser';
import { createFillSession, fillFields, sessionSummary, undoAll } from '@/lib/dom/fill';
import { canRemember, reusable } from '@/lib/memory';
import { scanDocument, type ScanState } from '@/lib/dom/scan';
import type {
  AutofillMessage,
  ContentStateResponse,
  FillResponse,
  PageChangedMessage,
  ScanResponse,
  UndoResponse,
} from '@/lib/types';

declare global {
  // eslint-disable-next-line no-var
  var __jobfillAutofillLoaded: boolean | undefined;
}

const CONTROL_SELECTOR =
  'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="password"]),textarea,select,[role="combobox"]:not(input):not(select),[contenteditable="true"],[contenteditable=""]';

function countControls(doc: Document): number {
  return doc.querySelectorAll(CONTROL_SELECTOR).length;
}

function isOrContainsControl(node: Node): boolean {
  if (!(node instanceof Element)) return false;
  if (node.matches('input,textarea,select,[role="combobox"],[contenteditable="true"],[contenteditable=""]')) return true;
  return node.querySelector('input,textarea,select,[role="combobox"],[contenteditable="true"],[contenteditable=""]') !== null;
}

export default defineUnlistedScript(() => {
  // Guard against multiple injections into the same frame.
  if (globalThis.__jobfillAutofillLoaded) return;
  globalThis.__jobfillAutofillLoaded = true;

  const session = createFillSession();
  let currentScan: ScanState | null = null;
  let allowPersonal = false;
  let hasScanned = false;
  let lastControlCount = -1;
  let controlsTouched = false;
  let mutationTimer: ReturnType<typeof setTimeout> | null = null;

  const scan = (): ScanState => {
    currentScan = scanDocument(document, allowPersonal);
    hasScanned = true;
    lastControlCount = countControls(document);
    controlsTouched = false;
    return currentScan;
  };

  // Send an identifier only, never keystrokes or form values. The active panel
  // requests a fresh read after checking the application, frame and settings.
  document.addEventListener('change', event => {
    if (!event.isTrusted || !currentScan || !(event.target instanceof HTMLElement)) return;
    for (const [id, control] of currentScan.elements) {
      const matches = Array.isArray(control) ? control.some(el=>el === event.target) : control === event.target;
      if (!matches) continue;
      const field = currentScan.fieldById.get(id);
      if (field && reusable(field) && !event.target.matches(':invalid')) {
        browser.runtime.sendMessage({type:'JOBFILL_EDIT', id, url:location.href}).catch(()=>undefined);
      }
      break;
    }
  }, true);

  const notifyPageChanged = (): void => {
    if (!hasScanned) return;
    lastControlCount = countControls(document);
    controlsTouched = false;
    // Only the side panel listens for this. Ignore errors when it is closed.
    browser.runtime
      .sendMessage({
        type: 'JOBFILL_PAGE_CHANGED',
        controlCount: lastControlCount,
        url: location.href,
      } satisfies PageChangedMessage)
      .catch(() => undefined);
  };

  try {
    const observer = new MutationObserver((records) => {
      let touched = false;
      for (const record of records) {
        for (const node of [...record.addedNodes, ...record.removedNodes]) {
          if (isOrContainsControl(node)) {
            touched = true;
            break;
          }
        }
        if (touched) break;
      }
      // Ignore unrelated DOM churn (timers, animations, text updates) so it
      // cannot keep postponing a pending notification.
      if (!touched) return;
      controlsTouched = true;
      if (mutationTimer) clearTimeout(mutationTimer);
      mutationTimer = setTimeout(() => {
        mutationTimer = null;
        // If no scan has happened yet, do not announce half-rendered forms.
        if (!hasScanned) {
          controlsTouched = false;
          return;
        }
        const count = countControls(document);
        if (controlsTouched || count !== lastControlCount) {
          notifyPageChanged();
        }
      }, 750);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  } catch {
    // Observer is a convenience for multi-step forms; manual scanning still works.
  }

  browser.runtime.onMessage.addListener((message: AutofillMessage, _sender, sendResponse) => {
    if (!message || typeof message !== 'object' || typeof message.type !== 'string') return false;

    void (async () => {
      switch (message.type) {
        case 'JOBFILL_PING': {
          sendResponse({ ok: true, version: '0.4.1' });
          return;
        }
        case 'JOBFILL_SCAN': {
          allowPersonal = message.allowPersonal === true;
          const state = scan();
          const response: ScanResponse = {
            ok: true,
            url: location.href,
            title: document.title,
            host: location.hostname,
            fields: state.fields,
          };
          sendResponse(response);
          return;
        }
        case 'JOBFILL_READ': {
          // Read only on a panel request. Revalidate identity after dynamic form changes.
          const fresh = scanDocument(document, allowPersonal);
          const field = fresh.fieldById.get(message.fieldId);
          const before = currentScan?.elements.get(message.fieldId);
          const after = fresh.elements.get(message.fieldId);
          const sameControl = Array.isArray(before) && Array.isArray(after)
            ? before.length === after.length && before.every((el, i) => el === after[i])
            : before === after;
          if (location.href !== message.url || !field || field.label !== message.label ||
              !canRemember(field) || (message.automatic && !reusable(field)) || !sameControl) {
            sendResponse({ ok: false });
            return;
          }
          const value = field.kind === 'select'
            ? field.options.find(option => option.checked && option.value)?.text
            : field.currentValue;
          sendResponse({ ok: true, value: value ?? '' });
          return;
        }
        case 'JOBFILL_FILL': {
          const state = currentScan ?? scan();
          if (message.items.some(item=>item.verify)) {
            const fresh = scanDocument(document, allowPersonal);
            for (const item of message.items) {
              if (!item.verify) continue;
              const field = fresh.fieldById.get(item.fieldId);
              const before = state.elements.get(item.fieldId);
              const after = fresh.elements.get(item.fieldId);
              const same = Array.isArray(before) && Array.isArray(after)
                ? before.length === after.length && before.every((el,i)=>el===after[i])
                : before === after;
              if (!same || !field || field.currentValue || field.sensitive || field.manualReason ||
                  field.label !== item.verify.label || item.verify.url !== location.href) {
                throw new Error('Form changed. Scan again.');
              }
            }
          }
          const response: FillResponse = await fillFields(session, state, message.items);
          sendResponse(response);
          return;
        }
        case 'JOBFILL_UNDO': {
          const response: UndoResponse = undoAll(session);
          sendResponse(response);
          return;
        }
        case 'JOBFILL_GET_STATE': {
          const response: ContentStateResponse = { ok: true, ...sessionSummary(session) };
          sendResponse(response);
          return;
        }
        default: {
          sendResponse({ ok: false, error: 'Unknown message' });
        }
      }
    })().catch((error: unknown) => {
      try {
        sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) });
      } catch {
        // The side panel may have closed while the message was being handled.
      }
    });

    return true;
  });
});
