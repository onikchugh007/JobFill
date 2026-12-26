/** Text helpers shared by the matcher, scanner and side panel. */

/** Splits camelCase, removes accents/punctuation, lowercases and collapses spaces. */
export function normalizeText(input: string): string {
  return input
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanLabelText(input: string): string {
  return input
    .replace(/\s+/g, ' ')
    .replace(/^[\s*:]+/, '')
    .replace(/[\s*:]+$/, '')
    .trim();
}

function titleCaseWord(word: string): string {
  if (!word) return word;
  // Keep common acronyms readable.
  if (/^(url|id|api|cv|gpa|ssn|dob)$/i.test(word)) return word.toUpperCase();
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/** Turns `firstName`, `first_name` or `first-name` into "First Name". */
export function humanizeName(input: string): string {
  const spaced = input.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_\-.]+/g, ' ');
  return spaced
    .split(/\s+/)
    .filter(Boolean)
    .map(titleCaseWord)
    .join(' ')
    .slice(0, 100);
}

/** Value used in `<input type="text">` and similar fields. */
export function clampText(value: string, maxLength: number): string {
  if (maxLength > 0 && value.length > maxLength) return value.slice(0, maxLength);
  return value;
}

export function truncate(value: string, max = 80): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function isUrl(value: string): boolean {
  return /^https?:\/\/\S+$/i.test(value.trim());
}

export function isBlankProfileValue(value: unknown): boolean {
  if (Array.isArray(value)) return value.length === 0;
  return typeof value !== 'string' || value.trim() === '';
}
