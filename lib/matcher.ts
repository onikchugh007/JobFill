import { canRemember, categoryEnabled, questionKey } from './memory';
import { AUTOCOMPLETE_ALIASES, FIELD_DEFS, FIELD_BY_KEY, OPTION_HINTS, type FieldDef } from './catalog';
import { getTargetValue, resolveFieldValue } from './profile';
import { normalizeText } from './text';
import type {
  Confidence,
  FieldMatch,
  MatchSource,
  Profile,
  ScanOption,
  ScannedField,
  Settings,
  SiteRules,
  Target,
} from './types';

const HIGH_THRESHOLD = 105;
const MEDIUM_THRESHOLD = 60;
const LOW_THRESHOLD = 38;
const AMBIGUITY_GAP = 12;
const MAX_REVIEW_SCORE = 240;

const OPTION_BONUS: Record<string, number> = {
  remotePreference: 175,
  employmentType: 135,
  degree: 100,
  salaryPeriod: 140,
  salaryCurrency: 95,
  howDidYouHear: 70,
};

const CURRENCY_NAME_HINT =
  /\b(us\s+dollar|euros?|british\s+pound|canadian\s+dollar|australian\s+dollar|indian\s+rupee|pakistani\s+rupee|uae\s+dirham|swiss\s+franc|japanese\s+yen|singapore\s+dollar)\b/;

interface Candidate {
  target: Target;
  score: number;
  confidence: Confidence | null;
  source: MatchSource;
  order: number;
}

/**
 * Stable key used to remember a manual mapping for a site. Generic labels
 * ("Start date") are scoped by their section context so remapping one does
 * not silently remap a same-named field in another section.
 */
export function ruleKeyForField(field: ScannedField): string {
  const label = normalizeText(field.label).slice(0, 80);
  const fallback = normalizeText([field.name, field.idAttr, field.placeholder, field.autocomplete].filter(Boolean).join(' ')).slice(0, 110);
  const base = label || (fallback ? `${field.kind}:${fallback}` : `${field.kind}:unnamed`);
  const context = normalizeText(field.context).slice(0, 80);
  return context ? `${base}::${context}` : base;
}

export function confidenceForScore(score: number): Confidence | null {
  if (score >= HIGH_THRESHOLD) return 'high';
  if (score >= MEDIUM_THRESHOLD) return 'medium';
  if (score >= LOW_THRESHOLD) return 'low';
  return null;
}

function downgrade(confidence: Confidence): Confidence {
  if (confidence === 'high') return 'medium';
  if (confidence === 'medium') return 'low';
  return 'low';
}

function isSettingEnabled(def: FieldDef, settings: Settings): boolean {
  if (def.key === 'authorizedToWork' || def.key === 'needsSponsorship' || def.key === 'willingToRelocate' || def.key === 'noticePeriod' || def.key === 'availableStartDate') {
    return settings.fillWorkEligibility;
  }
  if (def.key === 'desiredSalary' || def.key === 'salaryCurrency' || def.key === 'salaryPeriod') {
    return settings.fillSalary;
  }
  if (def.key === 'employmentType' || def.key === 'remotePreference' || def.key === 'preferredLocations' || def.key === 'howDidYouHear') {
    return settings.fillPreferences;
  }
  return true;
}

function getAutocompleteTokens(field: ScannedField): string[] {
  return field.autocomplete
    .toLowerCase()
    .split(/\s+/)
    .map((token) => AUTOCOMPLETE_ALIASES[token] ?? token)
    .filter(Boolean);
}

function optionHintMatches(def: FieldDef, options: ScanOption[]): boolean {
  if (options.length === 0) return false;
  const hint = OPTION_HINTS[def.key];
  for (const option of options) {
    // Check the visible text and the value separately (an option's value is
    // often a code like "USD") as well as the combined pair.
    const parts = [normalizeText(option.text), normalizeText(option.value)].filter(Boolean);
    const combined = normalizeText(`${option.text} ${option.value}`);
    if (combined) parts.push(combined);
    for (const part of parts) {
      if (hint && hint.test(part)) return true;
      if (def.key === 'salaryCurrency' && CURRENCY_NAME_HINT.test(part)) return true;
      if (def.key === 'remotePreference' && /\bremote\b|\bhybrid\b|\bon\s*site\b|\bonsite\b/.test(part)) {
        return true;
      }
    }
  }
  return false;
}

interface ScoreContext {
  primary: string;
  secondary: string;
  context: string;
  autocompleteTokens: string[];
}

function scoreDefinition(def: FieldDef, field: ScannedField, ctx: ScoreContext): { score: number; autocomplete: boolean } | null {
  if (!def.accepts.includes(field.kind)) return null;

  if (def.negative && def.negative.some((re) => re.test(ctx.primary) || re.test(ctx.secondary))) {
    return null;
  }

  let score = 0;
  let autocomplete = false;

  if (def.autocomplete && def.autocomplete.some((token) => ctx.autocompleteTokens.includes(token))) {
    score += 170;
    autocomplete = true;
  }

  for (const pattern of def.patterns) {
    if (pattern.re.test(ctx.primary)) score += pattern.w;
    else if (pattern.re.test(ctx.secondary)) score += Math.round(pattern.w * 0.65);
  }

  if (def.contextPatterns) {
    for (const pattern of def.contextPatterns) {
      if (pattern.re.test(ctx.context)) score += pattern.w;
    }
  }

  if (field.kind === 'select' || field.kind === 'radio') {
    if (optionHintMatches(def, field.options)) score += OPTION_BONUS[def.key] ?? 60;
  }

  // Input-type corroboration and small structural boosts.
  if (def.valueKind === 'email' && field.inputType === 'email') score += 25;
  if (def.valueKind === 'tel' && field.inputType === 'tel') score += 20;
  if (def.valueKind === 'url' && field.inputType === 'url') score += 8;
  if (def.valueKind === 'date' && (field.inputType === 'date' || field.inputType === 'month')) score += 15;
  if (def.valueKind === 'longtext' && field.kind === 'textarea') score += 15;
  if (def.valueKind === 'yesno' && (field.kind === 'radio' || field.kind === 'select')) score += 5;

  if (score <= 0) return null;
  return { score: Math.min(score, MAX_REVIEW_SCORE), autocomplete };
}

function phraseInText(phrase: string, text: string): boolean {
  if (!phrase || !text) return false;
  // Bound the phrase on both sides so short keywords do not match inside other words.
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`).test(text);
}

function scoreCustomAnswers(field: ScannedField, profile: Profile, ctx: ScoreContext): Candidate[] {
  const candidates: Candidate[] = [];
  profile.customAnswers.forEach((answer, index) => {
    const raw = answer.answer.trim();
    if (!raw) return;
    if (answer.exact) {
      if (canRemember(field) && questionKey(answer.question) === questionKey(field.label)) {
        candidates.push({ target: { type: 'custom', id: answer.id }, score: 300,
          confidence: 'high', source: 'custom', order: index });
      }
      return;
    }
    const phrases = answer.question
      .split(/[,;\n]+/)
      .map((part) => normalizeText(part))
      .filter((part) => part.length >= 2);
    if (phrases.length === 0) return;

    let matched = 0;
    let matchedInPrimary = 0;
    const primaryWithLabel = ctx.primary;
    for (const phrase of phrases) {
      if (phraseInText(phrase, primaryWithLabel) || phraseInText(phrase, ctx.secondary)) {
        matched += 1;
        if (phraseInText(phrase, primaryWithLabel)) matchedInPrimary += 1;
      }
    }
    if (matched === 0) return;

    const coverage = matched / phrases.length;
    let score = 30 + coverage * 85 + (matchedInPrimary > 0 ? 8 : 0);
    if (phrases.length > 1 && coverage === 1) score += 8;
    // Custom answers are intentionally a little conservative: a single generic
    // keyword in a long label should not beat a structured profile field.
    score = Math.min(Math.round(score), MAX_REVIEW_SCORE);
    const confidence = confidenceForScore(score);
    if (!confidence) return;

    candidates.push({
      target: { type: 'custom', id: answer.id },
      score,
      confidence,
      source: 'custom',
      order: 1000 + index,
    });
  });
  return candidates;
}

function normalizeHost(host: string): string {
  return host.trim().toLowerCase().replace(/^www\./, '');
}

/**
 * Matches scanned page fields against the saved profile and custom answers.
 * Pure function: no DOM or Chrome APIs, so it is easy to unit test.
 */
export function matchFields(
  fields: ScannedField[],
  profile: Profile,
  settings: Settings,
  siteRules: SiteRules = {},
  host = '',
): FieldMatch[] {
  const hostRules = siteRules[normalizeHost(host)] ?? {};
  const matches: FieldMatch[] = [];

  for (const field of fields) {
    // Never autofill sensitive fields, file uploads or custom widgets.
    if (field.sensitive || field.manualReason || field.kind === 'file' || field.kind === 'custom') continue;

    if (!categoryEnabled(field,settings)) continue;
    if (field.personal) {
      // Never guess a personal answer from generic keywords, options or profile fields.
      const saved = settings.allowPersonal && settings.fillCustomAnswers &&
        profile.customAnswers.find(a => a.exact && a.answer.trim() && questionKey(field.label) &&
          questionKey(a.question) === questionKey(field.label));
      if (saved && hostRules[ruleKeyForField(field)]?.type !== 'skip') {
        matches.push({ fieldId:field.id, target:{type:'custom',id:saved.id}, source:'custom',
          confidence:'high', score:300, selectedByDefault:true });
      }
      continue;
    }
    const ruleKey = ruleKeyForField(field);
    const rule = hostRules[ruleKey];
    if (rule && (rule.type !== 'custom' || settings.fillCustomAnswers)) {
      if (rule.type === 'skip') {
        matches.push({
          fieldId: field.id,
          target: { type: 'skip' },
          score: 999,
          confidence: 'high',
          selectedByDefault: false,
          source: 'rule',
        });
        continue;
      }
      const resolved = getTargetValue(profile, rule);
      if (resolved) {
        matches.push({
          fieldId: field.id,
          target: rule,
          score: 999,
          confidence: 'high',
          selectedByDefault: true,
          source: 'rule',
        });
        continue;
      }
      // A remembered field with no saved value falls through to normal matching.
    }

    const ctx: ScoreContext = {
      primary: normalizeText([field.label, field.placeholder].filter(Boolean).join(' ')),
      secondary: normalizeText(
        [field.name, field.idAttr, field.autocomplete.replace(/[-_]+/g, ' ')].filter(Boolean).join(' '),
      ),
      context: normalizeText(field.context),
      autocompleteTokens: getAutocompleteTokens(field),
    };

    const candidates: Candidate[] = [];

    FIELD_DEFS.forEach((def, order) => {
      if (!isSettingEnabled(def, settings)) return;
      const value = resolveFieldValue(profile, def.key);
      if (!value) return;
      const scored = scoreDefinition(def, field, ctx);
      if (!scored) return;
      const confidence = confidenceForScore(scored.score);
      if (!confidence) return;
      candidates.push({
        target: { type: 'profile', key: def.key },
        score: scored.score,
        confidence,
        source: scored.autocomplete ? 'autocomplete' : 'pattern',
        order,
      });
    });

    if (settings.fillCustomAnswers) {
      candidates.push(...scoreCustomAnswers(field, profile, ctx));
    }

    if (candidates.length === 0) continue;

    candidates.sort((a, b) => b.score - a.score || a.order - b.order);
    const best = candidates[0];
    if (!best) continue;
    const second = candidates[1];

    let confidence = best.confidence;
    let score = best.score;
    let source = best.source;

    // If two different answers are nearly tied, ask the user instead of guessing.
    if (
      second &&
      confidence &&
      best.score - second.score < AMBIGUITY_GAP &&
      best.score < 160 &&
      JSON.stringify(second.target) !== JSON.stringify(best.target)
    ) {
      confidence = downgrade(confidence);
    }

    if (!confidence) continue;

    matches.push({
      fieldId: field.id,
      target: best.target,
      score,
      confidence,
      selectedByDefault: confidence === 'high' || confidence === 'medium',
      source,
    });
  }

  return matches;
}

/** Fields a user may need to complete by hand after autofill. */
export function isAutofillableField(field: ScannedField): boolean {
  return !field.sensitive && !field.manualReason && field.kind !== 'file' && field.kind !== 'custom';
}

/** Human label for a match target, used by tests and the review UI. */
export function describeTarget(target: Target, profile?: Profile): string {
  if (target.type === 'skip') return 'Do not fill';
  if (target.type === 'custom') {
    if (!profile) return 'Custom answer';
    const answer = profile.customAnswers.find((entry) => entry.id === target.id);
    return answer ? `Custom: ${answer.question}` : 'Custom answer';
  }
  return FIELD_BY_KEY[target.key]?.label ?? target.key;
}
