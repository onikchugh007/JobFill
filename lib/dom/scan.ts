import { cleanLabelText, humanizeName, normalizeText } from '../text';
import type { ScanKind, ScanOption, ScannedField } from '../types';

export type ScannableElement = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLElement;
export type FieldElement = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLInputElement[] | HTMLElement;

export interface ScanState {
  fields: ScannedField[];
  elements: Map<string, FieldElement>;
  fieldById: Map<string, ScannedField>;
}

const SKIPPED_INPUT_TYPES = new Set([
  'hidden', 'submit', 'button', 'reset', 'image', 'password', 'search',
  'color', 'range', 'time', 'week',
]);

// Evaluate evidence belonging to this control. Nearby headings often describe
// the entire application and can include an equal-opportunity disclaimer.
const PROTECTED = /\b(otp|otpcode|one time (password|code)|verification code|passcode|password|current password|new password|api key|access token|captcha|aadha?ar|pan (number|card)|social security|ssn|social insurance|sin number|credit card|card number|debit card|cvv|cvc|cc (number|csc|exp)|security code|bank account|routing number|iban|swift code|passport|driver(?: s|s)? licen[cs]e|national id|tax id|fingerprint)\b/i;
const PERSONAL = /\b(date of birth|dob|birth date|bday|gender|race|ethnicity|hispanic|latino|veteran|disability|disabled|sexual orientation|lgbtq|pronouns|marital status|religion|political affiliation|background check)\b/i;

function classify(field: ScannedField, allowPersonal: boolean) {
  if (field.manualReason || field.kind === 'custom' || field.kind === 'file') return;
  const hints = [field.label, field.name, field.idAttr, field.autocomplete, field.placeholder]
    .map(normalizeText);
  const protectedField = hints.some(hint => PROTECTED.test(hint));
  field.personal = hints.some(hint => PERSONAL.test(hint));
  field.sensitive = protectedField || (field.personal && !allowPersonal);
  if (!field.sensitive) return;
  field.manualReason = protectedField ? 'Enter this code, credential, ID or payment detail manually'
    : 'Enable Personal questions in Settings to remember this answer';
  field.currentValue = '';
  field.options = [];
}

const HEADING_SELECTOR =
  'h1,h2,h3,h4,h5,h6,legend,[role="heading"],[class*="heading" i],[class*="section-title" i],[class*="sectionTitle" i],[class*="title" i]';

function textOf(node: Element | null | undefined): string {
  if (!node) return '';
  return cleanLabelText((node.textContent ?? '').replace(/\s+/g, ' '));
}

function cloneForText(el: Element): Element {
  const clone = el.cloneNode(true) as Element;
  clone.querySelectorAll('input,select,textarea,button,script,style,noscript,option').forEach((node) => node.remove());
  return clone;
}

function labelTextWithoutControls(label: Element): string {
  return textOf(cloneForText(label));
}

function getTextFromIds(doc: Document, ids: string | null | undefined): string {
  if (!ids) return '';
  const parts: string[] = [];
  for (const id of ids.split(/\s+/)) {
    if (!id) continue;
    const node = doc.getElementById(id);
    const text = labelTextWithoutControls(node ?? doc.createElement('span'));
    if (text) parts.push(text);
  }
  return cleanLabelText(parts.join(' '));
}

function getNativeLabelText(el: Element): string {
  const control = el as HTMLInputElement;
  const labels = control.labels;
  if (labels && labels.length > 0) {
    const texts = Array.from(labels)
      .map((label) => labelTextWithoutControls(label))
      .filter(Boolean);
    if (texts.length > 0) return cleanLabelText(Array.from(new Set(texts)).join(' '));
  }
  return '';
}

function getGenericLabel(el: Element, doc: Document, fallbackPlaceholder = ''): string {
  const native = getNativeLabelText(el);
  if (native) return native;

  const labelledBy = getTextFromIds(doc, el.getAttribute('aria-labelledby'));
  if (labelledBy) return labelledBy;

  const ariaLabel = cleanLabelText(el.getAttribute('aria-label') ?? '');
  if (ariaLabel) return ariaLabel;

  // Many ATS forms render a visual prompt above a nested control without a for attribute.
  if (!el.matches('input[type=radio],input[type=checkbox]')) {
    let node: Element | null = el;
    for (let depth = 0; node && depth < 3; depth++, node = node.parentElement) {
      const prompt = node.previousElementSibling;
      if (!prompt?.matches('label:not([for]),[role=heading],[data-question],.question-title,.field-label')) continue;
      if (prompt.querySelector('input,select,textarea') || node.querySelectorAll('input,select,textarea').length > 1) continue;
      const text = textOf(prompt);
      if (text && text.length <= 400) return text;
    }
  }
  if (fallbackPlaceholder) return fallbackPlaceholder;

  const dataPlaceholder = (el.getAttribute('data-placeholder') ?? '').trim();
  if (dataPlaceholder) return dataPlaceholder;

  // A wrapping label that is not associated via `for`.
  const wrapping = el.closest('label');
  if (wrapping) {
    const text = labelTextWithoutControls(wrapping);
    if (text) return text;
  }

  const id = el.getAttribute('id');
  if (id) {
    for (const label of Array.from(doc.querySelectorAll('label[for]'))) {
      if (label.getAttribute('for') === id) {
        const text = labelTextWithoutControls(label);
        if (text) return text;
      }
    }
  }

  const name = el.getAttribute('name') ?? '';
  return humanizeName(name || id || '');
}

function isHiddenByAncestor(el: Element): boolean {
  return el.closest('[hidden],[aria-hidden="true"],[inert]') !== null;
}

function hasUsableRect(el: Element, minSize: number): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width < minSize || rect.height < minSize) return false;
  // Honeypot fields are commonly positioned off-screen to the left or top.
  if (rect.right <= 0 || rect.bottom <= 0) return false;
  return true;
}

function isVisibleField(el: Element): boolean {
  if (isHiddenByAncestor(el)) return false;
  const view = el.ownerDocument.defaultView ?? window;
  const style = view.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || style.opacity === '0') {
    return false;
  }
  return hasUsableRect(el, 6);
}

function isVisibleChoiceInput(el: HTMLInputElement): boolean {
  if (isHiddenByAncestor(el)) return false;
  const view = el.ownerDocument.defaultView ?? window;
  const style = view.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    // Custom-styled radio/checkbox inputs are often visually hidden while their
    // label is visible. Treat them as usable when the label is on screen.
    const labels = el.labels ? Array.from(el.labels) : [];
    return labels.some((label) => {
      const labelStyle = view.getComputedStyle(label);
      return labelStyle.display !== 'none' && labelStyle.visibility !== 'hidden' && hasUsableRect(label, 2);
    });
  }
  if (hasUsableRect(el, 2)) return true;
  const labels = el.labels ? Array.from(el.labels) : [];
  return labels.some((label) => hasUsableRect(label, 2));
}

function isDisabled(el: Element): boolean {
  if ((el as HTMLInputElement).disabled) return true;
  if (el.closest('fieldset:disabled')) return true;
  return false;
}

function gatherContext(el: Element): string {
  const parts: string[] = [];
  let node: Element | null = el;

  for (let depth = 0; node && depth < 7; depth += 1) {
    const parent: Element | null = node.parentElement;
    if (!parent) break;

    if (parent.tagName === 'FIELDSET') {
      const legend = parent.querySelector(':scope > legend');
      const legendText = textOf(legend);
      if (legendText && legendText.length <= 160) parts.push(legendText);
    }

    const groupLabelledBy = getTextFromIds(el.ownerDocument, parent.getAttribute('aria-labelledby'));
    if (groupLabelledBy && groupLabelledBy.length <= 160) parts.push(groupLabelledBy);
    const groupAria = cleanLabelText(parent.getAttribute('aria-label') ?? '');
    if (groupAria && groupAria.length <= 160) parts.push(groupAria);

    let sibling = node.previousElementSibling;
    let seen = 0;
    while (sibling && seen < 4) {
      if (sibling.matches(HEADING_SELECTOR) && !sibling.querySelector('input,select,textarea')) {
        const text = textOf(sibling);
        if (text.length >= 2 && text.length <= 120) parts.push(text);
      }
      sibling = sibling.previousElementSibling;
      seen += 1;
    }

    // A section wrapper can carry a heading as its first child rather than as
    // a previous sibling of the field's own wrapper.
    if (depth >= 2) {
      const firstChild = parent.firstElementChild;
      if (firstChild && firstChild !== node && firstChild.matches(HEADING_SELECTOR)) {
        const text = textOf(firstChild);
        if (text.length >= 2 && text.length <= 120) parts.push(text);
      }
    }

    node = parent;
    if (node.matches('body')) break;
  }

  return Array.from(new Set(parts.filter(Boolean))).slice(0, 5).join(' | ').slice(0, 320);
}

function buildFieldLabel(el: HTMLElement, doc: Document, placeholder: string): string {
  const generic = getGenericLabel(el, doc, placeholder);
  if (generic) return generic;
  return el.tagName === 'SELECT' ? 'Dropdown' : 'Field';
}

function safeAutocomplete(el: Element): string {
  return (el.getAttribute('autocomplete') ?? '').trim().toLowerCase().slice(0, 80);
}


function makeBaseField(partial: Partial<ScannedField> & { id: string; kind: ScanKind }): ScannedField {
  return {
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

function radioOptionText(radio: HTMLInputElement, doc: Document): string {
  const text = getGenericLabel(radio, doc);
  return cleanLabelText(text || radio.value || 'Option');
}

function findRadioGroupLabel(radios: HTMLInputElement[], doc: Document): string {
  const first = radios[0];
  if (!first) return '';

  const fieldset = first.closest('fieldset');
  if (fieldset) {
    const legend = fieldset.querySelector(':scope > legend');
    const legendText = textOf(legend);
    if (legendText) return legendText.slice(0, 160);
  }

  const roleGroup = first.closest('[role="radiogroup"],[role="group"]');
  if (roleGroup) {
    const by = getTextFromIds(doc, roleGroup.getAttribute('aria-labelledby'));
    if (by) return by.slice(0, 160);
    const aria = cleanLabelText(roleGroup.getAttribute('aria-label') ?? '');
    if (aria) return aria.slice(0, 160);
  }

  // Closest ancestor that contains every radio in the group.
  let common: Element | null = first.parentElement;
  while (common && !radios.every((radio) => common?.contains(radio))) {
    common = common.parentElement;
  }

  let node: Element | null = common ? common.parentElement : first.parentElement;
  for (let depth = 0; node && depth < 5; depth += 1) {
    const clone = node.cloneNode(true) as Element;
    clone.querySelectorAll('input,select,textarea,button,script,style,noscript,option,label,[role="radio"]').forEach((child) => child.remove());
    const text = cleanLabelText((clone.textContent ?? '').replace(/\s+/g, ' '));
    if (text.length >= 2 && text.length <= 400) {
      // Keep the question, not a whole section of text.
      const clipped = text.length > 160 ? text.slice(0, 160).trim() : text;
      if (!/^(yes|no|true|false)$/i.test(clipped)) return clipped;
    }
    node = node.parentElement;
    if (node?.matches('body')) break;
  }

  // Fall back to the nearest preceding label/legend-like text.
  if (common) {
    let sibling = common.previousElementSibling;
    let seen = 0;
    while (sibling && seen < 3) {
      if (sibling.matches('label,legend,h1,h2,h3,h4,h5,h6,[role="heading"]')) {
        const text = textOf(sibling);
        if (text) return text.slice(0, 160);
      }
      sibling = sibling.previousElementSibling;
      seen += 1;
    }
  }

  return humanizeName(first.name || '');
}

function fieldFromSelect(el: HTMLSelectElement, id: string, doc: Document): ScannedField {
  const label = buildFieldLabel(el, doc, '');
  const options: ScanOption[] = Array.from(el.options).map((option) => ({
    text: cleanLabelText(option.textContent ?? '') || option.value,
    value: option.value,
    checked: option.selected,
  }));
  const base = makeBaseField({
    id,
    kind: 'select',
    inputType: 'select',
    label,
    context: gatherContext(el),
    name: el.name ?? '',
    idAttr: el.id ?? '',
    autocomplete: safeAutocomplete(el),
    required: el.required || el.getAttribute('aria-required') === 'true',
    options,
    currentValue: el.value ?? '',
  });
  if (el.multiple) {
    return {
      ...base,
      kind: 'custom',
      manualReason: 'Multi-select — choose manually',
      inputType: 'select-multiple',
    };
  }
  return base;
}

function scanNativeFields(doc: Document): { fields: ScannedField[]; elements: Map<string, FieldElement> } {
  const fields: ScannedField[] = [];
  const elements = new Map<string, FieldElement>();
  const radioGroups = new Map<string, HTMLInputElement[]>();
  const radioOrder: string[] = [];
  const processedRadioGroups = new Set<string>();
  const formIds = new WeakMap<HTMLFormElement, number>();
  let nextFormId = 1;
  let counter = 0;
  const nextId = () => `f${(counter += 1)}`;

  const formKeyFor = (el: Element): string => {
    const form = el.closest('form') as HTMLFormElement | null;
    if (!form) return 'noform';
    let formId = formIds.get(form);
    if (!formId) {
      formId = nextFormId;
      nextFormId += 1;
      formIds.set(form, formId);
    }
    return `form${formId}`;
  };

  const all = Array.from(doc.querySelectorAll<HTMLElement>('input,textarea,select'));
  for (const el of all) {
    if (el.closest('[data-jobfill-ui]')) continue;
    const tag = el.tagName.toLowerCase();

    if (tag === 'input') {
      const input = el as HTMLInputElement;
      const type = (input.type || 'text').toLowerCase();

      if (type === 'radio') {
        if (isDisabled(input)) continue;
        if (!isVisibleChoiceInput(input)) continue;
        const groupName = input.name || '';
        const groupKey = groupName ? `${formKeyFor(input)}:${groupName}` : `${formKeyFor(input)}:__unnamed_${nextId()}`;
        const group = radioGroups.get(groupKey);
        if (group) group.push(input);
        else {
          radioGroups.set(groupKey, [input]);
          radioOrder.push(groupKey);
        }
        continue;
      }

      if (type === 'file') {
        if (isDisabled(input) || isHiddenByAncestor(input)) continue;
        const id = nextId();
        const label = buildFieldLabel(input, doc, '') || humanizeName(input.name || input.id || '') || 'File upload';
        const field = makeBaseField({
          id,
          kind: 'file',
          inputType: 'file',
          label: label.slice(0, 140) || 'File upload',
          context: gatherContext(input),
          name: input.name ?? '',
          idAttr: input.id ?? '',
          required: input.required,
          manualReason: 'Upload manually',
        });
        fields.push(field);
        elements.set(id, input);
        continue;
      }

      if (SKIPPED_INPUT_TYPES.has(type)) continue;
      if (isDisabled(input) || input.readOnly) continue;
      if (!isVisibleField(input)) continue;

      if (type === 'checkbox') {
        const id = nextId();
        const placeholder = '';
        const label = buildFieldLabel(input, doc, placeholder) || 'Checkbox';
        const base = makeBaseField({
          id,
          kind: 'checkbox',
          inputType: 'checkbox',
          label,
          context: gatherContext(input),
          name: input.name ?? '',
          idAttr: input.id ?? '',
          autocomplete: safeAutocomplete(input),
          required: input.required || input.getAttribute('aria-required') === 'true',
          options: [{ text: label, value: input.value ?? 'on', checked: input.checked }],
          currentValue: input.checked ? input.value || 'on' : '',
        });
        fields.push(base);
        elements.set(id, input);
        continue;
      }

      // Text-like inputs (text, email, tel, url, number, date, month, etc.).
      const id = nextId();
      const placeholder = cleanLabelText(input.getAttribute('placeholder') ?? '').slice(0, 140);
      const label = buildFieldLabel(input, doc, placeholder) || 'Field';
      const base = makeBaseField({
        id,
        kind: 'text',
        inputType: type,
        label,
        context: gatherContext(input),
        placeholder,
        name: input.name ?? '',
        idAttr: input.id ?? '',
        autocomplete: safeAutocomplete(input),
        required: input.required || input.getAttribute('aria-required') === 'true',
        currentValue: input.value ?? '',
      });
      fields.push(base);
      elements.set(id, input);
      continue;
    }

    if (tag === 'textarea') {
      const textarea = el as HTMLTextAreaElement;
      if (isDisabled(textarea) || textarea.readOnly) continue;
      if (!isVisibleField(textarea)) continue;
      const id = nextId();
      const placeholder = cleanLabelText(textarea.getAttribute('placeholder') ?? '').slice(0, 140);
      const label = buildFieldLabel(textarea, doc, placeholder) || 'Text area';
      const base = makeBaseField({
        id,
        kind: 'textarea',
        inputType: 'textarea',
        label,
        context: gatherContext(textarea),
        placeholder,
        name: textarea.name ?? '',
        idAttr: textarea.id ?? '',
        autocomplete: safeAutocomplete(textarea),
        required: textarea.required || textarea.getAttribute('aria-required') === 'true',
        currentValue: textarea.value ?? '',
      });
      fields.push(base);
      elements.set(id, textarea);
      continue;
    }

    if (tag === 'select') {
      const select = el as HTMLSelectElement;
      if (isDisabled(select)) continue;
      if (!isVisibleField(select)) continue;
      const id = nextId();
      const field = fieldFromSelect(select, id, doc);
      fields.push(field);
      elements.set(id, select);
    }
  }

  // Append radio groups in DOM discovery order.
  for (const groupKey of radioOrder) {
    if (processedRadioGroups.has(groupKey)) continue;
    processedRadioGroups.add(groupKey);
    const radios = radioGroups.get(groupKey) ?? [];
    const first = radios[0];
    if (!first) continue;
    const id = nextId();
    const question = findRadioGroupLabel(radios, doc) || humanizeName(first.name || '') || 'Choose an option';
    const options: ScanOption[] = radios.map((radio) => ({
      text: radioOptionText(radio, doc),
      value: radio.value,
      checked: radio.checked,
    }));
    const checkedRadio = radios.find((radio) => radio.checked);
    const base = makeBaseField({
      id,
      kind: 'radio',
      inputType: 'radio',
      label: question,
      context: gatherContext(first),
      name: first.name ?? '',
      idAttr: first.id ?? '',
      required: radios.some((radio) => radio.required || radio.getAttribute('aria-required') === 'true'),
      options,
      currentValue: checkedRadio ? radioOptionText(checkedRadio, doc) : '',
    });
    fields.push(base);
    elements.set(id, radios);
  }

  return { fields, elements };
}

function scanCustomControls(doc: Document): { fields: ScannedField[]; elements: Map<string, FieldElement> } {
  const fields: ScannedField[] = [];
  const elements = new Map<string, FieldElement>();
  let counter = 5000;
  const nextId = () => `f${(counter += 1)}`;

  const candidates = Array.from(
    doc.querySelectorAll<HTMLElement>('[role="combobox"]:not(input):not(select),[contenteditable="true"],[contenteditable=""]'),
  );

  for (const el of candidates) {
    if (el.closest('[data-jobfill-ui]')) continue;
    const isCombobox = el.getAttribute('role') === 'combobox';
    if (isCombobox) {
      if (el.parentElement?.closest('[role="combobox"]')) continue;
      const nestedControl = el.querySelector('input,select,textarea');
      if (nestedControl) continue; // Native control is scanned separately.
    } else {
      const editableParent = el.parentElement?.closest('[contenteditable="true"],[contenteditable=""]');
      if (editableParent) continue;
    }
    if (!isVisibleField(el)) continue;
    const id = nextId();
    const label = getGenericLabel(el, doc) || (isCombobox ? 'Custom dropdown' : 'Rich text field');
    const field = makeBaseField({
      id,
      kind: 'custom',
      inputType: isCombobox ? 'combobox' : 'contenteditable',
      label: label.slice(0, 140),
      context: gatherContext(el),
      name: el.getAttribute('name') ?? '',
      idAttr: el.id ?? '',
      required: el.getAttribute('aria-required') === 'true',
      manualReason: isCombobox ? 'Custom dropdown — choose manually' : 'Rich text editor — fill manually',
    });
    fields.push(field);
    elements.set(id, el);
  }

  return { fields, elements };
}

/** Scans a document and returns field descriptors plus a map back to the live elements. */
export function scanDocument(doc: Document = document, allowPersonal = false): ScanState {
  const native = scanNativeFields(doc);
  const custom = scanCustomControls(doc);
  const fields = [...native.fields, ...custom.fields];
  const elements = new Map<string, FieldElement>([...native.elements, ...custom.elements]);
  fields.forEach(field => classify(field, allowPersonal));
  const fieldById = new Map(fields.map((field) => [field.id, field]));

  // Radio groups are discovered while walking inputs and appended afterwards;
  // sort all fields back into document order for the review list.
  const representative = (fieldId: string): Element | undefined => {
    const el = elements.get(fieldId);
    return Array.isArray(el) ? el[0] : el;
  };
  fields.sort((a, b) => {
    const ea = representative(a.id);
    const eb = representative(b.id);
    if (!ea || !eb || ea === eb) return 0;
    const position = ea.compareDocumentPosition(eb);
    if (position & 4) return -1; // DOCUMENT_POSITION_FOLLOWING
    if (position & 2) return 1; // DOCUMENT_POSITION_PRECEDING
    return 0;
  });

  return { fields, elements, fieldById };
}

/** Exposed for tests. */
export function buildNormalizedPrimary(field: ScannedField): string {
  return normalizeText([field.label, field.placeholder].filter(Boolean).join(' '));
}

// Read displayed choices independently of the native fill engine. Custom
// widgets can expose a selected label without supporting native setters.
const COMBO = '[role="combobox"],[aria-haspopup="listbox"]';
const VALUE = '[class*="single_value"],[class*="selectedValue"],[class*="selected_value"],[class*="singleValue"],[class*="single-value"],[class*="selected-value"],[data-selected-value]';
const GROUP = '[role="radiogroup"],[role="group"],fieldset';

function choiceQuestion(control: HTMLElement) {
  const doc = control.ownerDocument;
  const label = getTextFromIds(doc, control.getAttribute('aria-labelledby')) ||
    getNativeLabelText(control) || cleanLabelText(control.getAttribute('aria-label') || '');
  if (label && !/^select( an option)?$/i.test(label)) return label;
  let node: Element | null = control;
  for (let depth=0; node && depth<5; depth++, node=node.parentElement) {
    const prompt = node.previousElementSibling;
    if (prompt && !prompt.querySelector('input,textarea,select,[role=radio],[role=combobox]') &&
        !prompt.matches('input,textarea,select,[role=radio],[role=combobox]')) {
      const text = textOf(prompt);
      if (text && text.length<=260 && (prompt.matches('label,legend,[role=heading],h3,h4,[class*="label" i]') ||
          /[?*]/.test(prompt.textContent || ''))) return text;
    }
    if (node.matches('form,body')) break;
  }
  return '';
}

export function selectedChoices(doc:Document, allowPersonal=false, edited?:Element):ScannedField[] {
  const results: ScannedField[]=[];
  function add(control:HTMLElement, label:string, answer:string, kind:'select'|'radio') {
    const value=cleanLabelText(answer);
    if (!label || !value || /^(select( one| an option)?|choose|please select)[.…]*$/i.test(value)) return;
    const field=makeBaseField({id:'choice',kind,inputType:kind,label,currentValue:value,
      name:control.getAttribute('name') || '',idAttr:control.id,autocomplete:safeAutocomplete(control)});
    classify(field,allowPersonal);
    if (!field.sensitive) results.push(field);
  }
  for (const el of doc.querySelectorAll<HTMLElement>('select,input[type=radio]:checked,[role=radio][aria-checked=true]')) {
    if (edited && el!==edited && !el.contains(edited)) continue;
    if (isDisabled(el) || isHiddenByAncestor(el)) continue;
    if (el instanceof HTMLSelectElement) {
      if (el.value && !el.multiple && isVisibleField(el)) add(el,buildFieldLabel(el,doc,''),el.selectedOptions[0]?.text || '','select');
      continue;
    }
    const group=el.closest<HTMLElement>(GROUP);
    if (el instanceof HTMLInputElement) {
      if (!isVisibleChoiceInput(el)) continue;
      const radios=Array.from(doc.querySelectorAll<HTMLInputElement>('input[type=radio]')).filter(r=>
        el.name ? r.name===el.name && r.form===el.form : group ? group.contains(r) : r===el);
      const question=(group && (textOf(group.querySelector('legend')) || choiceQuestion(group))) ||
        findRadioGroupLabel(radios,doc) || humanizeName(el.name);
      add(el,question,radioOptionText(el,doc),'radio');
    } else if (group && isVisibleField(el)) {
      add(el,textOf(group.querySelector('legend')) || choiceQuestion(group),
        getTextFromIds(doc,el.getAttribute('aria-labelledby')) || el.getAttribute('aria-label') || textOf(el),'radio');
    }
  }
  for (const el of doc.querySelectorAll<HTMLElement>(COMBO)) {
    if (el.matches('select,[type=password],[type=hidden]') || isDisabled(el) || isHiddenByAncestor(el) ||
        el.parentElement?.closest(COMBO) || el.getAttribute('aria-expanded')==='true') continue;
    if (edited && el!==edited && !el.contains(edited)) continue;
    const wrapper = el.closest<HTMLElement>('[class*="control" i]') || el.parentElement;
    const display=el.querySelector(VALUE) ||
      (wrapper?.querySelectorAll(COMBO).length===1 ? wrapper.querySelector(VALUE) : null);
    if (!isVisibleField(el) && !(display && isVisibleField(display))) continue;
    const value=el.getAttribute('aria-valuetext') || textOf(display) ||
      (el instanceof HTMLInputElement ? (el.readOnly ? el.value : '') : labelTextWithoutControls(el));
    add(el,choiceQuestion(el),value,'select');
  }
  return results;
}


// Re-read the live form, including controls that have been replaced since the last
// scan. Prefer displayed choices over option codes and combobox search inputs.
export function currentAnswers(doc:Document, allowPersonal:boolean) {
  const state=scanDocument(doc,allowPersonal);
  const fields=state.fields.filter(field=>{
    if (!['text','textarea'].includes(field.kind) || !field.currentValue.trim()) return false;
    const el=state.elements.get(field.id);
    return el instanceof HTMLElement && !el.closest(COMBO) && !el.matches(':invalid');
  });
  return [...fields,...selectedChoices(doc,allowPersonal)].filter(field=>!field.sensitive && !field.manualReason);
}
