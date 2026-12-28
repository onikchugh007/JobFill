import { browser } from 'wxt/browser';
import { createFillSession, fillFields, sessionSummary, undoAll } from '@/lib/dom/fill';
import { canRemember, reusable } from '@/lib/memory';
import { currentAnswers, selectedChoices, scanDocument, type ScanState } from '@/lib/dom/scan';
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

  // A panel request can recover a missed event, even when the page replaces
  // the original control before the asynchronous response arrives.
  let revision = 0;
  let delivered = 0;
  let changedAt = 0;
  const touched = new Set<string>();
  let beforeChoices: Map<string,string> | null = null;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  function clearPending() {
    delivered=revision;
    touched.clear();
    beforeChoices=null;
    clearTimeout(expiry);
  }
  function markEdit(target:Element) {
    clearTimeout(expiry);
    expiry=setTimeout(clearPending,8000);
    if (target.closest('select,[role=combobox],[role=option],[role=radio],input[type=radio],[aria-haspopup=listbox],[class*="-option"]')) {
      beforeChoices ??= new Map(selectedChoices(document,allowPersonal).map(f=>[f.label,f.currentValue]));
    } else if (target.matches('textarea,input')) {
      const lookup = (state:ScanState) => state.fields.find(field=>state.elements.get(field.id)===target);
      const field = (currentScan && lookup(currentScan)) || lookup(scanDocument(document,allowPersonal));
      if (field && reusable(field)) touched.add(field.label);
    }
    revision++;
    changedAt = Date.now();
  }
  const scan = (): ScanState => {
    currentScan = scanDocument(document, allowPersonal);
    hasScanned = true;
    lastControlCount = countControls(document);
    controlsTouched = false;
    return currentScan;
  };

  // Debounce a control reference only. Values are read on demand by the active
  // application panel, after validating the live control against the last scan.
  const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
  function notifyEdit(target: HTMLElement) {
    timers.delete(target);
    if (!currentScan || !target.isConnected || target.matches(':invalid')) return;
    for (const [id, control] of currentScan.elements) {
      if (Array.isArray(control) ? !control.some(el => el === target) : control !== target) continue;
      const field = currentScan.fieldById.get(id);
      if (field && reusable(field)) {
        browser.runtime.sendMessage({type:'JOBFILL_EDIT', id, url:location.href}).catch(()=>undefined);
      }
      return;
    }
  }
  function edited(event: Event) {
    const target = event.target;
    if (!event.isTrusted || !currentScan || !(target instanceof HTMLElement)) return;
    if (target.matches('[type=password],[type=hidden],[type=file],[type=checkbox]')) return;
    markEdit(target);
    if (target.closest('[role=combobox],[aria-haspopup=listbox]')) return;
    clearTimeout(timers.get(target));
    if (event.type === 'input') {
      if (!(target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) ||
          target.matches('[type=password],[type=checkbox],[type=radio],[type=file]') ||
          (event as InputEvent).isComposing) return;
      timers.set(target, setTimeout(()=>notifyEdit(target), 900));
    } else {
      notifyEdit(target);
    }
  }
  document.addEventListener('input',edited,true);
  document.addEventListener('change',edited,true);

  // React dropdowns can mount the menu outside the question and destroy it
  // before click. Resolve the owning control first, then read its committed label.
  const choices = new Map<number,Element>();
  let choiceId = 0;
  const pendingChoices = new WeakMap<Element,ReturnType<typeof setTimeout>>();
  function choiceEvent(event:Event) {
    if (!event.isTrusted || !currentScan || !(event.target instanceof Element)) return;
    const target = event.target;
    const radio = target.closest('[role=radio],input[type=radio],select');
    const option = target.closest('[role=option],[class*="-option"]');
    let owner:Element|null = radio;
    if (option) {
      const menu = option.closest('[role=listbox]');
      const expanded = Array.from(document.querySelectorAll('[role=combobox][aria-expanded=true],[aria-haspopup=listbox][aria-expanded=true]'));
      owner = expanded.find(control=>menu?.id && [control.getAttribute('aria-controls'),control.getAttribute('aria-owns')].includes(menu.id))
        || (expanded.length===1 ? expanded[0]! : null);
    }
    if (event instanceof KeyboardEvent) {
      if (!['Enter',' ','ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Tab'].includes(event.key)) return;
      owner = owner || target.closest('[role=combobox],[aria-haspopup=listbox]');
    }
    if (owner || option || target.closest('[role=radio],[role=listbox],[class*="singleValue"]')) markEdit(target);
    if (!owner) return;
    const id = ++choiceId;
    const control = owner;
    clearTimeout(pendingChoices.get(control));
    pendingChoices.set(control,setTimeout(()=>{
      pendingChoices.delete(control);
      if (!control.isConnected) return;
      choices.set(id,control);
      setTimeout(()=>choices.delete(id),2000);
      browser.runtime.sendMessage({type:'JOBFILL_CHOICE',edit:id,url:location.href}).catch(()=>undefined);
    },140));
  }
  for (const event of ['pointerdown','click','keydown','change']) document.addEventListener(event,choiceEvent,true);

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
          sendResponse({ ok: true, version: '0.4.4' });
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
        case 'JOBFILL_ANSWERS': {
          if (message.url !== location.href || !hasScanned) {
            sendResponse({ok:false});
            return;
          }
          if (!message.review && (revision===delivered || Date.now()-changedAt<950)) {
            sendResponse({ok:true});
            return;
          }
          const fields = currentAnswers(document,allowPersonal).filter(reusable);
          const changed=fields.filter(f=>touched.has(f.label) ||
            (beforeChoices && (f.kind==='select'||f.kind==='radio') && beforeChoices.get(f.label)!==f.currentValue));
          if (!message.review) {
            clearPending();
          }
          sendResponse({ok:true,fields:message.review ? fields : changed});
          return;
        }
        case 'JOBFILL_CHOICES': {
          const control = message.edit === undefined ? undefined : choices.get(message.edit);
          if (message.url !== location.href || (message.edit !== undefined && !control)) {
            sendResponse([]);
            return;
          }
          sendResponse(selectedChoices(document,allowPersonal,control).filter(reusable));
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
          clearPending();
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
