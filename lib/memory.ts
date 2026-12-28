import type { ScannedField, Settings } from './types';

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
  const info = [field.label, field.name, field.idAttr, field.autocomplete, field.placeholder]
    .join(' ').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ');
  return canRemember(field) &&
    !/token|secret|password|passcode|verification code|captcha|one time code|security code|payment|card number|account number|bank|credit card|cc number|cc csc|consent|signature|certify|agree|\breferr|passport|aadhaar|pan card|\b(otp|pin(?! code)|ssn|cvv|id number|api key|tax id)\b/i.test(info) &&
    !/^(yes|no|select one|please select|enter text|response|comments?|message)$/i.test(field.label.trim());
}

export function categoryEnabled(field:ScannedField, settings:Settings) {
  if (field.personal && !settings.allowPersonal) return false;
  if (!settings.fillSalary && /salary|compensation|ctc|expected pay/i.test(field.label)) return false;
  if (!settings.fillWorkEligibility && /sponsor|visa|authori[sz]|notice period|relocate/i.test(field.label)) return false;
  return true;
}

// Detect hiring forms hosted on general-purpose form builders without relying
// on an employer's domain. A generic contact form alone is insufficient.
export function applicationFields(fields: ScannedField[]) {
  const labels = fields.map(field=>field.label).join(' ');
  return fields.length >= 2 && /\b(resume|résumé|curriculum vitae|cover letter|expected ctc|notice period|work authorization|years of experience|position applied for|job application)\b/i.test(labels);
}

// Merge user-provided questions without replacing profile data or existing answers.
export function mergeAnswers(profile:import('./types').Profile, data: unknown, makeId:()=>string) {
  if (!Array.isArray(data) || data.length>250) throw new Error('Choose an answers-only JSON list of up to 250 entries.');
  const known = new Set(profile.customAnswers.map(a=>questionKey(a.question)));
  const customAnswers = [...profile.customAnswers];
  for (const item of data) {
    if (typeof item?.question!=='string' || typeof item.answer!=='string') throw new Error('Expected a question and an answer in each entry.');
    const question = item.question.trim();
    const answer = item.answer.trim();
    const key=questionKey(question);
    if (!key || !answer || answer.length>4000 || known.has(key)) continue;
    if (customAnswers.length>=250) throw new Error('Not enough free answer slots. Nothing was imported.');
    customAnswers.push({id:makeId(),question,answer,exact:true,learned:true});
    known.add(key);
  }
  return {...profile,customAnswers};
}
