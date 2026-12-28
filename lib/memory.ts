import type { ScannedField } from './types';

// Keep qualifiers, units and language names (C++, C#, .NET) distinct.
export function questionKey(label: string): string {
  const key = label.normalize('NFKC').toLowerCase()
    .replace(/[?:*\s]+$/g, '')
    .replace(/\s*\((required|optional)\)$/g, '')
    .replace(/^(please\s+)?(enter|provide|specify)\s+(your\s+)?/, '')
    .replace(/^what (?:is|are) your /, '')
    .replace(/^how many years of (.+?) (?:do you have|have you had)$/, 'years of $1')
    .replace(/\b(?:yrs?|years) (?:of )?experience\b/g, 'years of experience')
    .replace(/[?,:*\s]+/g, ' ').trim();
  if (key.length < 3 || label.length > 400 ||
      /^(field|dropdown|text area|choose an option|select|select one|select an option|enter here|your answer|answer|yes or no|other|details|description|start date|end date|question\s*\d*|untitled.*)$/.test(key)) return '';
  return key;
}

export function canRemember(field: ScannedField): boolean {
  return !field.sensitive && !field.manualReason &&
    ['text', 'textarea', 'select', 'radio'].includes(field.kind) &&
    field.inputType !== 'password' && !!questionKey(field.label);
}

// Restrict unattended capture to application pages and reusable prompts.
export function applicationPage(url: string, title: string) {
  try {
    const page = new URL(url);
    return page.protocol === 'https:' &&
      /(?:^|[^a-z])(apply|applications?|jobs?|careers?|recruitment|greenhouse|lever|myworkdayjobs|ashbyhq|smartrecruiters|workable|naukri)(?:[^a-z]|$)/i
        .test(page.hostname + page.pathname + ' ' + title);
  } catch { return false; }
}

export function reusable(field: ScannedField) {
  const info = [field.label, field.name, field.idAttr, field.autocomplete, field.placeholder, field.context]
    .join(' ').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ');
  return canRemember(field) &&
    !/token|secret|password|passcode|verification|captcha|one time|security|payment|card number|account number|bank|credit card|cc number|cc csc|consent|signature|certify|agree|\breferr|government|passport|aadhaar|pan card|birth|gender|ethnic|disab|veteran|race|religion|sponsor|visa|authori[sz]|salary|compensation|ctc|why (this|our)|why .*company|\b(otp|pin|ssn|cvv|id number|api key|tax id)\b/i.test(info) &&
    !/^(name|yes|no|select one|please select|enter text|response|comments?|message|title|company)$/i.test(field.label.trim());
}
