import { normalizeText } from '../text';
import type { FillInstruction, FillItemResult, FillResponse, ScanOption, ScannedField, Target, UndoResponse } from '../types';
import type { ScanState } from './scan';

type NativeField = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

type FillRecord =
  | { kind: 'text'; element: HTMLInputElement | HTMLTextAreaElement; previousValue: string }
  | { kind: 'select'; element: HTMLSelectElement; previousValue: string }
  | { kind: 'checkbox'; element: HTMLInputElement; previousChecked: boolean }
  | { kind: 'radio'; radios: HTMLInputElement[]; previous: HTMLInputElement | null };

type HighlightTone = 'success' | 'warning';

interface SavedHighlight {
  tone: HighlightTone;
  props: Array<{ name: string; value: string; priority: string }>;
}

export interface FillSession {
  records: FillRecord[];
  highlights: Map<HTMLElement, SavedHighlight>;
}

export function createFillSession(): FillSession {
  return { records: [], highlights: new Map() };
}

const HIGHLIGHT_PROPS = ['outline', 'outline-offset', 'box-shadow'] as const;

const HIGHLIGHT_STYLES: Record<HighlightTone, Record<(typeof HIGHLIGHT_PROPS)[number], string>> = {
  success: {
    outline: '2px solid #0f9d76',
    'outline-offset': '2px',
    'box-shadow': '0 0 0 4px rgba(15, 157, 118, 0.14)',
  },
  warning: {
    outline: '2px solid #d97706',
    'outline-offset': '2px',
    'box-shadow': '0 0 0 4px rgba(217, 119, 6, 0.16)',
  },
};

function applyHighlight(el: HTMLElement, tone: HighlightTone): void {
  for (const name of HIGHLIGHT_PROPS) {
    el.style.setProperty(name, HIGHLIGHT_STYLES[tone][name], 'important');
  }
}

export function highlightElement(session: FillSession, el: HTMLElement, tone: HighlightTone): void {
  if (!(el instanceof HTMLElement)) return;
  const existing = session.highlights.get(el);
  if (existing) {
    if (existing.tone === tone) return;
    existing.tone = tone;
    applyHighlight(el, tone);
    return;
  }
  const props = HIGHLIGHT_PROPS.map((name) => ({
    name,
    value: el.style.getPropertyValue(name),
    priority: el.style.getPropertyPriority(name),
  }));
  session.highlights.set(el, { tone, props });
  applyHighlight(el, tone);
}

export function restoreHighlights(session: FillSession): void {
  for (const [el, saved] of session.highlights) {
    for (const prop of saved.props) {
      if (prop.value) el.style.setProperty(prop.name, prop.value, prop.priority);
      else el.style.removeProperty(prop.name);
    }
  }
  session.highlights.clear();
}

function highlightTargetFor(el: HTMLElement): HTMLElement {
  const tag = el.tagName.toLowerCase();
  if (tag === 'input') {
    const type = (el as HTMLInputElement).type;
    if (type === 'radio' || type === 'checkbox') {
      const wrapping = el.closest('label');
      if (wrapping instanceof HTMLElement) return wrapping;
      const labels = (el as HTMLInputElement).labels;
      if (labels && labels[0] instanceof HTMLElement) return labels[0];
    }
  }
  return el;
}

function isFieldElement(el: unknown): el is NativeField {
  if (!el || Array.isArray(el) || !(el instanceof HTMLElement)) return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select';
}

// ---------------------------------------------------------------------------
// Native setters and events (work with React/Vue/Angular controlled inputs)
// ---------------------------------------------------------------------------

function setNativeInputValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = el.tagName.toLowerCase() === 'textarea' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
}

function setNativeChecked(el: HTMLInputElement, checked: boolean): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked')?.set;
  if (setter) setter.call(el, checked);
  else el.checked = checked;
}

function setNativeSelectValue(el: HTMLSelectElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
}

function dispatchInputEvents(el: HTMLElement, inputValue?: string): void {
  try {
    if (typeof InputEvent === 'function') {
      el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: inputValue ?? null }));
    } else {
      el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    }
  } catch {
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

// ---------------------------------------------------------------------------
// Value preparation
// ---------------------------------------------------------------------------

const MONTH_NAMES: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9,
  september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** Converts loose saved values (YYYY-MM, MM/YYYY, Jan 2024, YYYY) to a date/month input value. */
export function normalizeDateValue(raw: string, type: 'date' | 'month'): string | null {
  const text = raw.trim().toLowerCase();
  if (!text) return null;
  let year: number | null = null;
  let month: number | null = null;
  let day: number | null = null;

  let match = text.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/);
  if (match) {
    year = Number(match[1]);
    month = Number(match[2]);
    if (match[3]) day = Number(match[3]);
  }
  if (year === null) {
    match = text.match(/^(\d{1,2})[/-](\d{4})$/);
    if (match) {
      month = Number(match[1]);
      year = Number(match[2]);
    }
  }
  if (year === null) {
    match = text.match(/^([a-z]+)\.?\s+(\d{4})$/);
    if (match) {
      month = MONTH_NAMES[match[1] ?? ''] ?? null;
      year = Number(match[2]);
    }
  }
  if (year === null) {
    match = text.match(/^(\d{4})$/);
    if (match) {
      year = Number(match[1]);
      month = 1;
    }
  }
  if (year === null || month === null) return null;
  if (month < 1 || month > 12) return null;
  if (day !== null && (day < 1 || day > 31)) return null;

  if (type === 'month') return `${year}-${pad2(month)}`;
  return `${year}-${pad2(month)}-${pad2(day ?? 1)}`;
}

function prepareTextValue(el: HTMLInputElement | HTMLTextAreaElement, raw: string): { ok: true; value: string } | { ok: false; message: string } {
  const tag = el.tagName.toLowerCase();
  if (tag === 'textarea') {
    const max = el.maxLength;
    const value = max > 0 ? raw.slice(0, max) : raw;
    return { ok: true, value };
  }
  const input = el as HTMLInputElement;
  const type = (input.type || 'text').toLowerCase();

  if (type === 'number') {
    const numeric = raw.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
    if (!numeric) return { ok: false, message: 'That saved value is not a number.' };
    return { ok: true, value: numeric[0] ?? '' };
  }

  if (type === 'date' || type === 'month') {
    const normalized = normalizeDateValue(raw, type);
    if (!normalized) {
      return { ok: false, message: `Could not fit “${raw}” into a ${type} field. Use YYYY-MM or MM/YYYY in your profile.` };
    }
    return { ok: true, value: normalized };
  }

  const max = input.maxLength;
  const value = max > 0 ? raw.slice(0, max) : raw;
  return { ok: true, value };
}

// ---------------------------------------------------------------------------
// Choice matching
// ---------------------------------------------------------------------------

const YES_ALIASES = ['yes', 'y', 'true'];
const NO_ALIASES = ['no', 'n', 'false'];

const COUNTRY_GROUPS: string[][] = [
  ['united states', 'united states of america', 'usa', 'us', 'u s', 'u s a', 'america'],
  ['united kingdom', 'uk', 'u k', 'great britain', 'britain'],
  ['united arab emirates', 'uae', 'u a e'],
  ['south korea', 'republic of korea', 'korea south'],
  ['north korea', 'democratic peoples republic of korea'],
  ['russia', 'russian federation'],
  ['czech republic', 'czechia'],
  ['vietnam', 'viet nam'],
  ['hong kong', 'hong kong sar', 'hong kong sar china'],
  ['taiwan', 'taiwan region', 'republic of china'],
  ['turkey', 'turkiye'],
  ['ivory coast', 'cote d ivoire'],
  ['netherlands', 'the netherlands'],
  ['germany', 'deutschland'],
  ['spain', 'espana'],
  ['switzerland', 'swiss confederation'],
  ['china', 'peoples republic of china', 'mainland china'],
];

const US_STATE_NAMES: Record<string, string> = {
  alabama: 'al', alaska: 'ak', arizona: 'az', arkansas: 'ar', california: 'ca', colorado: 'co',
  connecticut: 'ct', delaware: 'de', florida: 'fl', georgia: 'ga', hawaii: 'hi', idaho: 'id',
  illinois: 'il', indiana: 'in', iowa: 'ia', kansas: 'ks', kentucky: 'ky', louisiana: 'la',
  maine: 'me', maryland: 'md', massachusetts: 'ma', michigan: 'mi', minnesota: 'mn',
  mississippi: 'ms', missouri: 'mo', montana: 'mt', nebraska: 'ne', nevada: 'nv',
  'new hampshire': 'nh', 'new jersey': 'nj', 'new mexico': 'nm', 'new york': 'ny',
  'north carolina': 'nc', 'north dakota': 'nd', ohio: 'oh', oklahoma: 'ok', oregon: 'or',
  pennsylvania: 'pa', 'rhode island': 'ri', 'south carolina': 'sc', 'south dakota': 'sd',
  tennessee: 'tn', texas: 'tx', utah: 'ut', vermont: 'vt', virginia: 'va', washington: 'wa',
  'west virginia': 'wv', wisconsin: 'wi', wyoming: 'wy', 'district of columbia': 'dc',
  'washington dc': 'dc', 'washington d c': 'dc',
};
const US_STATE_NAME_BY_ABBR: Record<string, string> = Object.fromEntries(
  Object.entries(US_STATE_NAMES).map(([name, abbr]) => [abbr, name]),
);

const DEGREE_GROUPS: Array<{ test: RegExp; aliases: string[] }> = [
  {
    test: /\b(doctor|doctorate|doctoral|phd|ph d|md|m d|jd|j d|edd|ed d|dba|dba)\b/,
    aliases: ['doctorate', 'doctoral degree', 'doctorate degree', 'doctor of philosophy', 'phd', 'ph d', 'doctor of medicine', 'md', 'm d', 'juris doctor', 'jd', 'j d', 'doctor of education', 'doctor of business administration'],
  },
  {
    test: /\b(master|masters|master s|mba|m b a|msc|m sc|ms|m s|ma|m a|meng|m eng)\b/,
    aliases: ['master', 'masters', 'master s', 'master s degree', 'masters degree', 'master of science', 'master of arts', 'master of business administration', 'mba', 'm b a', 'msc', 'm sc', 'ms', 'm s', 'ma', 'm a', 'meng', 'm eng', 'graduate degree'],
  },
  {
    test: /\b(bachelor|bachelors|bachelor s|bsc|b sc|bs|b s|ba|b a|beng|b eng|undergraduate)\b/,
    aliases: ['bachelor', 'bachelors', 'bachelor s', 'bachelor s degree', 'bachelors degree', 'bachelor of science', 'bachelor of arts', 'bachelor of engineering', 'bsc', 'b sc', 'bs', 'b s', 'ba', 'b a', 'beng', 'b eng', 'undergraduate degree'],
  },
  {
    test: /\b(associate|associates|associate s|aa|a a|as|a s)\b/,
    aliases: ['associate', 'associates', 'associate s', 'associate s degree', 'associate degree', 'aa', 'a a', 'as', 'a s'],
  },
  {
    test: /\b(high school|secondary|ged|high school diploma)\b/,
    aliases: ['high school', 'high school diploma', 'high school graduate', 'secondary school', 'ged'],
  },
];

const EMPLOYMENT_GROUPS: Array<{ test: RegExp; aliases: string[] }> = [
  { test: /\b(full time|fulltime)\b/, aliases: ['full time', 'fulltime', 'full time employment', 'permanent'] },
  { test: /\b(part time|parttime)\b/, aliases: ['part time', 'parttime', 'part time employment'] },
  { test: /\b(contract|contractor|freelance|consulting)\b/, aliases: ['contract', 'contractor', 'contract work', 'freelance', 'freelance contract', 'consulting'] },
  { test: /\b(intern|internship)\b/, aliases: ['intern', 'internship', 'intern position', 'internship position'] },
  { test: /\b(temporary|temp)\b/, aliases: ['temporary', 'temp', 'temporary employment'] },
];

function addGroupAliases(set: Set<string>, base: string, groups: Array<{ test: RegExp; aliases: string[] }>): void {
  for (const group of groups) {
    if (group.test.test(base)) {
      for (const alias of group.aliases) set.add(alias);
    }
  }
}

function currencyAliases(base: string): string[] {
  const map: Record<string, string[]> = {
    usd: ['usd', 'us dollar', 'united states dollar', 'us dollars', 'dollar', 'dollars'],
    eur: ['eur', 'euro', 'euros'],
    gbp: ['gbp', 'british pound', 'pound sterling', 'pounds', 'sterling'],
    cad: ['cad', 'canadian dollar', 'canadian dollars'],
    aud: ['aud', 'australian dollar', 'australian dollars'],
    inr: ['inr', 'indian rupee', 'indian rupees', 'rupee', 'rupees'],
    pkr: ['pkr', 'pakistani rupee', 'pakistani rupees'],
    aed: ['aed', 'uae dirham', 'uae dirhams', 'dirham'],
    sgd: ['sgd', 'singapore dollar', 'singapore dollars'],
    jpy: ['jpy', 'japanese yen', 'yen'],
    chf: ['chf', 'swiss franc', 'swiss francs'],
    cny: ['cny', 'chinese yuan', 'yuan', 'renminbi'],
    nzd: ['nzd', 'new zealand dollar'],
    zar: ['zar', 'south african rand', 'rand'],
  };
  return map[base] ?? [base];
}

function aliasesForChoice(target: Target, raw: string): string[] {
  const base = normalizeText(raw);
  const aliases = new Set<string>();
  if (base) aliases.add(base);
  if (!base) return [];

  if (base === 'yes' || base === 'no') {
    for (const alias of base === 'yes' ? YES_ALIASES : NO_ALIASES) aliases.add(alias);
    return Array.from(aliases);
  }

  if (target.type !== 'profile') return Array.from(aliases);

  switch (target.key) {
    case 'authorizedToWork':
    case 'needsSponsorship':
    case 'willingToRelocate':
    case 'currentlyEmployed':
      for (const alias of base === 'yes' ? YES_ALIASES : NO_ALIASES) aliases.add(alias);
      break;
    case 'country': {
      for (const group of COUNTRY_GROUPS) {
        if (group.includes(base)) for (const alias of group) aliases.add(alias);
      }
      break;
    }
    case 'state': {
      const abbr = US_STATE_NAMES[base];
      if (abbr) {
        aliases.add(abbr);
        const fullName = US_STATE_NAME_BY_ABBR[abbr];
        if (fullName) aliases.add(fullName);
      } else if (base.length === 2) {
        const fullName = US_STATE_NAME_BY_ABBR[base];
        if (fullName) aliases.add(fullName);
      }
      break;
    }
    case 'degree':
      addGroupAliases(aliases, base, DEGREE_GROUPS);
      break;
    case 'employmentType':
      addGroupAliases(aliases, base, EMPLOYMENT_GROUPS);
      break;
    case 'remotePreference':
      if (base === 'remote') ['remote', 'remote work', 'work from home', 'wfh', 'fully remote'].forEach((a) => aliases.add(a));
      if (base === 'hybrid') ['hybrid', 'hybrid remote', 'partially remote', 'flexible hybrid'].forEach((a) => aliases.add(a));
      if (base === 'on site') ['on site', 'onsite', 'in office', 'in person', 'in person work'].forEach((a) => aliases.add(a));
      if (base === 'flexible') ['flexible', 'any', 'open', 'no preference', 'flexible work arrangement'].forEach((a) => aliases.add(a));
      break;
    case 'salaryPeriod':
      if (base === 'year') ['year', 'yearly', 'annual', 'annually', 'per year', 'per annum', 'yr'].forEach((a) => aliases.add(a));
      if (base === 'month') ['month', 'monthly', 'per month', 'mo'].forEach((a) => aliases.add(a));
      if (base === 'hour') ['hour', 'hourly', 'per hour', 'hr'].forEach((a) => aliases.add(a));
      break;
    case 'salaryCurrency':
      currencyAliases(base).forEach((a) => aliases.add(a));
      break;
    case 'preferredLocations':
      for (const part of raw.split(/[,;|/]+/)) {
        const normalized = normalizeText(part);
        if (normalized) aliases.add(normalized);
      }
      break;
    case 'howDidYouHear': {
      const map: Record<string, string[]> = {
        linkedin: ['linkedin', 'linked in'],
        'linked in': ['linkedin', 'linked in'],
        indeed: ['indeed'],
        glassdoor: ['glassdoor'],
        handshake: ['handshake'],
        referral: ['referral', 'employee referral', 'referred', 'referral from employee', 'friend', 'colleague'],
        website: ['company website', 'careers page', 'career site', 'company site', 'website', 'company careers page'],
        'company website': ['company website', 'careers page', 'career site', 'company site', 'website', 'company careers page'],
        'job board': ['job board', 'job boards', 'online job board', 'job posting site'],
        'social media': ['social media', 'linkedin', 'facebook', 'twitter', 'instagram'],
      };
      (map[base] ?? []).forEach((a) => aliases.add(a));
      break;
    }
    default:
      break;
  }
  return Array.from(aliases);
}

const PLACEHOLDER_OPTION = /^(select|choose|please select|select one|select an option|select option|pick one|choose one|none|not selected|--+|—+|-+)$/;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWords(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  return new RegExp(`(?:^|\\s)${escapeRegExp(needle)}(?:\\s|$)`).test(haystack);
}

/**
 * Finds the option that best matches one of the candidate aliases.
 * Exact matches win; then whole-word/prefix matches in alias priority order.
 */
export function findMatchingOptionIndex(options: Array<{ text: string; value?: string }>, aliases: string[]): number {
  const prepared = options.map((option, index) => ({
    index,
    text: normalizeText(option.text),
    value: normalizeText(option.value ?? ''),
  }));

  for (const alias of aliases) {
    if (!alias) continue;
    for (const option of prepared) {
      if (PLACEHOLDER_OPTION.test(option.text) || PLACEHOLDER_OPTION.test(option.value)) {
        if (option.text !== alias && option.value !== alias) continue;
      }
      if (option.text === alias || option.value === alias) return option.index;
    }
  }

  for (const alias of aliases) {
    if (alias.length < 3) continue;
    for (const option of prepared) {
      if (PLACEHOLDER_OPTION.test(option.text) || PLACEHOLDER_OPTION.test(option.value)) continue;
      if (hasWords(option.text, alias) || hasWords(option.value, alias)) return option.index;
    }
  }

  // Option text can be longer than the saved value, e.g. "Bachelor's Degree"
  // vs "Bachelor". Check the reverse direction for reasonably long tokens.
  for (const alias of aliases) {
    if (alias.length < 5) continue;
    for (const option of prepared) {
      if (PLACEHOLDER_OPTION.test(option.text)) continue;
      if (option.text.length >= 5 && hasWords(alias, option.text)) return option.index;
    }
  }

  return -1;
}

function yesNoOptionIndexes(options: ScanOption[]): { yes: number; no: number } | null {
  let yes = -1;
  let no = -1;
  options.forEach((option, index) => {
    const text = normalizeText(option.text);
    const value = normalizeText(option.value);
    const isYes = YES_ALIASES.some((alias) => text === alias || value === alias || (alias.length > 1 && (text.startsWith(`${alias} `) || value.startsWith(`${alias} `))));
    const isNo = NO_ALIASES.some((alias) => text === alias || value === alias || (alias.length > 1 && (text.startsWith(`${alias} `) || value.startsWith(`${alias} `))));
    if (isYes && yes === -1) yes = index;
    if (isNo && no === -1) no = index;
  });
  return yes !== -1 && no !== -1 ? { yes, no } : null;
}

/** Derives a yes/no answer for choice fields when the page asks a yes/no question. */
function deriveYesNoChoice(target: Target, raw: string, field: ScannedField, options: ScanOption[]): boolean | null {
  if (target.type !== 'profile') return null;
  const pair = yesNoOptionIndexes(options);
  if (!pair) return null;
  const value = normalizeText(raw);
  const label = normalizeText(`${field.label} ${field.placeholder}`);

  if (target.key === 'remotePreference') {
    if (/\bon\s*site\b|\bonsite\b|\bin\s+office\b|\bin\s+person\b/.test(label)) {
      return value === 'on site' || value === 'flexible';
    }
    if (/\bhybrid\b/.test(label)) {
      return value === 'hybrid' || value === 'flexible';
    }
    if (/\bremote\b|\bwork\s+from\s+home\b|\bwfh\b/.test(label)) {
      return value === 'remote' || value === 'hybrid' || value === 'flexible';
    }
    return null;
  }

  if (target.key === 'employmentType') {
    const groupsForLabel = EMPLOYMENT_GROUPS.filter((group) => group.test.test(label));
    if (groupsForLabel.length === 0) return null;
    return groupsForLabel.some((group) => group.test.test(value));
  }

  return null;
}

// ---------------------------------------------------------------------------
// Fill implementation
// ---------------------------------------------------------------------------

interface PendingCheck {
  index: number;
  kind: 'text' | 'select' | 'checkbox' | 'radio';
  element?: HTMLElement;
  expectedText?: string;
  expectedChecked?: boolean;
  targetRadio?: HTMLInputElement;
  fieldLabel: string;
}

interface FillOneOutcome {
  result: FillItemResult;
  pending?: PendingCheck;
}

function fail(fieldId: string, message: string): FillOneOutcome {
  return { result: { fieldId, status: 'failed', message } };
}

function skipped(fieldId: string, message?: string): FillOneOutcome {
  return { result: { fieldId, status: 'skipped', message } };
}

function fillCheckbox(session: FillSession, field: ScannedField, el: HTMLInputElement, raw: string, index: number): FillOneOutcome {
  const value = normalizeText(raw);
  if (value !== 'yes' && value !== 'no') {
    return fail(field.id, 'This checkbox needs a Yes or No answer in your profile.');
  }
  const desired = value === 'yes';
  if (el.checked === desired) {
    return { result: { fieldId: field.id, status: 'already' } };
  }
  session.records.push({ kind: 'checkbox', element: el, previousChecked: el.checked });
  el.click();
  highlightElement(session, highlightTargetFor(el), 'success');
  return {
    result: { fieldId: field.id, status: 'filled' },
    pending: { index, kind: 'checkbox', element: el, expectedChecked: desired, fieldLabel: field.label },
  };
}

function fillRadioGroup(session: FillSession, field: ScannedField, radios: HTMLInputElement[], raw: string, target: Target, index: number): FillOneOutcome {
  const options: ScanOption[] = field.options.length === radios.length
    ? field.options
    : radios.map((radio) => ({
        text: radio.labels?.[0]?.textContent?.trim() || radio.value,
        value: radio.value,
        checked: radio.checked,
      }));

  let optionIndex = findMatchingOptionIndex(options, aliasesForChoice(target, raw));
  if (optionIndex === -1) {
    const derived = deriveYesNoChoice(target, raw, field, options);
    if (derived !== null) optionIndex = derived ? (yesNoOptionIndexes(options)?.yes ?? -1) : (yesNoOptionIndexes(options)?.no ?? -1);
  }
  if (optionIndex === -1) {
    return fail(field.id, `No answer option matches “${raw}”.`);
  }
  const chosen = radios[optionIndex];
  if (!chosen) return fail(field.id, 'The saved option is missing from the page.');
  if (chosen.checked) return { result: { fieldId: field.id, status: 'already' } };

  const previous = radios.find((radio) => radio.checked) ?? null;
  session.records.push({ kind: 'radio', radios, previous });
  chosen.click();
  highlightElement(session, highlightTargetFor(chosen), 'success');
  return {
    result: { fieldId: field.id, status: 'filled' },
    pending: { index, kind: 'radio', element: chosen, targetRadio: chosen, fieldLabel: field.label },
  };
}

function fillSelect(session: FillSession, field: ScannedField, el: HTMLSelectElement, raw: string, target: Target, index: number): FillOneOutcome {
  const liveOptions: ScanOption[] = Array.from(el.options).map((option) => ({
    text: (option.textContent ?? '').trim() || option.value,
    value: option.value,
    checked: option.selected,
  }));
  let optionIndex = findMatchingOptionIndex(liveOptions, aliasesForChoice(target, raw));
  if (optionIndex === -1) {
    const derived = deriveYesNoChoice(target, raw, field, liveOptions);
    if (derived !== null) optionIndex = derived ? (yesNoOptionIndexes(liveOptions)?.yes ?? -1) : (yesNoOptionIndexes(liveOptions)?.no ?? -1);
  }
  if (optionIndex === -1) return fail(field.id, `No dropdown option matches “${raw}”.`);
  const option = liveOptions[optionIndex];
  if (!option) return fail(field.id, 'The matching dropdown option is missing.');

  if (el.selectedIndex === optionIndex) return { result: { fieldId: field.id, status: 'already' } };

  const previousValue = el.value;
  session.records.push({ kind: 'select', element: el, previousValue });
  setNativeSelectValue(el, option.value);
  dispatchInputEvents(el);
  highlightElement(session, highlightTargetFor(el), 'success');
  return {
    result: { fieldId: field.id, status: 'filled' },
    pending: { index, kind: 'select', element: el, expectedText: option.value, fieldLabel: field.label },
  };
}

function fillText(session: FillSession, field: ScannedField, el: HTMLInputElement | HTMLTextAreaElement, raw: string, index: number): FillOneOutcome {
  const prepared = prepareTextValue(el, raw);
  if (!prepared.ok) return fail(field.id, prepared.message);
  if (el.value === prepared.value) return { result: { fieldId: field.id, status: 'already' } };

  const previousValue = el.value;
  session.records.push({ kind: 'text', element: el, previousValue });
  setNativeInputValue(el, prepared.value);
  dispatchInputEvents(el, prepared.value);
  highlightElement(session, highlightTargetFor(el), 'success');
  return {
    result: { fieldId: field.id, status: 'filled' },
    pending: { index, kind: 'text', element: el, expectedText: prepared.value, fieldLabel: field.label },
  };
}

function fillOne(session: FillSession, state: ScanState, instruction: FillInstruction, index: number): FillOneOutcome {
  if (instruction.target.type === 'skip') return skipped(instruction.fieldId, 'Skipped by choice.');
  const field = state.fieldById.get(instruction.fieldId);
  const element = state.elements.get(instruction.fieldId);
  if (!field || !element) return fail(instruction.fieldId, 'Field is no longer on the page. Scan again.');
  if (field.kind === 'file' || field.kind === 'custom' || field.sensitive) {
    return skipped(instruction.fieldId, 'This field needs to be completed manually.');
  }
  const raw = instruction.value.trim();
  if (!raw) return skipped(instruction.fieldId, 'No saved value.');

  if (Array.isArray(element)) {
    return fillRadioGroup(session, field, element, raw, instruction.target, index);
  }
  if (!isFieldElement(element)) return fail(instruction.fieldId, 'Unsupported field type.');
  const tag = element.tagName.toLowerCase();

  if (field.kind === 'checkbox') {
    return fillCheckbox(session, field, element as HTMLInputElement, raw, index);
  }
  if (field.kind === 'radio') {
    return fillRadioGroup(session, field, [element as HTMLInputElement], raw, instruction.target, index);
  }
  if (tag === 'select') {
    return fillSelect(session, field, element as HTMLSelectElement, raw, instruction.target, index);
  }
  if (tag === 'input') {
    const input = element as HTMLInputElement;
    const type = (input.type || 'text').toLowerCase();
    if (type === 'checkbox' || type === 'radio') {
      return fail(instruction.fieldId, 'Unexpected choice field. Scan again.');
    }
    return fillText(session, field, input, raw, index);
  }
  if (tag === 'textarea') {
    return fillText(session, field, element as HTMLTextAreaElement, raw, index);
  }
  return fail(instruction.fieldId, 'Unsupported field type.');
}

function verifyPending(pending: PendingCheck, state: ScanState): FillItemResult | null {
  const field = state.fieldById.get(state.fields[pending.index]?.id ?? '');
  const fieldId = field?.id ?? '';
  if (!fieldId) return null;
  const base = { fieldId, status: 'failed' as const, message: 'The page did not keep the filled value.' };

  if (pending.kind === 'text' && pending.element) {
    const el = pending.element as HTMLInputElement | HTMLTextAreaElement;
    if (el.isConnected && !el.value.trim()) return base;
    return null;
  }
  if (pending.kind === 'select' && pending.element) {
    const el = pending.element as HTMLSelectElement;
    if (el.isConnected && el.value !== pending.expectedText) return base;
    return null;
  }
  if (pending.kind === 'checkbox' && pending.element) {
    const el = pending.element as HTMLInputElement;
    if (el.isConnected && el.checked !== pending.expectedChecked) return base;
    return null;
  }
  if (pending.kind === 'radio' && pending.targetRadio) {
    if (pending.targetRadio.isConnected && !pending.targetRadio.checked) return base;
    return null;
  }
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Fills the instructed fields. Baseline values are stored in the session so
 * `undoAll` can restore the page. Never submits or focuses the form.
 */
export async function fillFields(session: FillSession, state: ScanState, instructions: FillInstruction[]): Promise<FillResponse> {
  const results: FillItemResult[] = [];
  const pendingChecks: PendingCheck[] = [];
  const pendingResultIndexes: number[] = [];

  for (const instruction of instructions) {
    const index = state.fields.findIndex((field) => field.id === instruction.fieldId);
    if (index === -1) {
      results.push({ fieldId: instruction.fieldId, status: 'failed', message: 'Field is no longer on the page. Scan again.' });
      continue;
    }
    const outcome = fillOne(session, state, instruction, index);
    results.push(outcome.result);
    if (outcome.pending) {
      pendingChecks.push(outcome.pending);
      pendingResultIndexes.push(results.length - 1);
    }
    if (outcome.result.status === 'failed') {
      const element = state.elements.get(instruction.fieldId);
      const targetEl = Array.isArray(element) ? element[0] : element;
      if (targetEl instanceof HTMLElement) {
        highlightElement(session, highlightTargetFor(targetEl), 'warning');
      }
    }
  }

  // Let framework re-renders settle, then make sure values did not revert.
  if (pendingChecks.length > 0) {
    await sleep(45);
    for (let i = 0; i < pendingChecks.length; i += 1) {
      const pending = pendingChecks[i];
      const resultIndex = pendingResultIndexes[i];
      if (!pending || resultIndex === undefined) continue;
      const failed = verifyPending(pending, state);
      if (failed) {
        results[resultIndex] = failed;
      }
    }
  }

  // For failed results that came from a pending check, mark them amber too.
  for (const result of results) {
    if (result.status !== 'failed') continue;
    const element = state.elements.get(result.fieldId);
    const targetEl = Array.isArray(element) ? element[0] : element;
    if (targetEl instanceof HTMLElement) highlightElement(session, highlightTargetFor(targetEl), 'warning');
  }

  const filledCount = results.filter((r) => r.status === 'filled').length;
  const alreadyCount = results.filter((r) => r.status === 'already').length;
  const failedCount = results.filter((r) => r.status === 'failed').length;
  return { ok: true, results, filledCount, alreadyCount, failedCount };
}

/** Restores every field changed since the last undo, newest change first. */
export function undoAll(session: FillSession): UndoResponse {
  let restoredCount = 0;
  for (let i = session.records.length - 1; i >= 0; i -= 1) {
    const record = session.records[i];
    if (!record) continue;
    try {
      if (record.kind === 'text') {
        if (!record.element.isConnected) continue;
        if (record.element.value === record.previousValue) continue;
        setNativeInputValue(record.element, record.previousValue);
        dispatchInputEvents(record.element, record.previousValue);
        restoredCount += 1;
      } else if (record.kind === 'select') {
        if (!record.element.isConnected) continue;
        if (record.element.value === record.previousValue) continue;
        setNativeSelectValue(record.element, record.previousValue);
        dispatchInputEvents(record.element);
        restoredCount += 1;
      } else if (record.kind === 'checkbox') {
        if (!record.element.isConnected) continue;
        if (record.element.checked === record.previousChecked) continue;
        record.element.click();
        restoredCount += 1;
      } else if (record.kind === 'radio') {
        const previous = record.previous;
        if (previous && previous.isConnected) {
          if (!previous.checked) {
            previous.click();
            restoredCount += 1;
          }
        } else {
          let changed = false;
          for (const radio of record.radios) {
            if (!radio.isConnected) continue;
            if (radio.checked) {
              setNativeChecked(radio, false);
              dispatchInputEvents(radio);
              changed = true;
            }
          }
          if (changed) restoredCount += 1;
        }
      }
    } catch {
      // Keep undoing the remaining fields even if one element misbehaves.
    }
  }
  session.records.length = 0;
  restoreHighlights(session);
  return { ok: true, restoredCount };
}

export function sessionSummary(session: FillSession): { filledCount: number; canUndo: boolean } {
  return { filledCount: session.records.length, canUndo: session.records.length > 0 };
}

/** Exposed for unit tests. */
export const __test = {
  aliasesForChoice,
  deriveYesNoChoice,
  prepareTextValue,
  yesNoOptionIndexes,
  highlightTargetFor,
};
