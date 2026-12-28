import { FIELD_BY_KEY } from './catalog';
import {
  DEFAULT_SETTINGS,
  type CustomAnswer,
  type FieldKey,
  type Profile,
  type ProfileKey,
  type Settings,
  type SiteRules,
  type Target,
} from './types';

export interface EditorOption {
  value: string;
  label: string;
}

export interface EditorField {
  key: ProfileKey;
  label: string;
  type: 'text' | 'email' | 'tel' | 'url' | 'date' | 'textarea' | 'select';
  placeholder?: string;
  hint?: string;
  options?: EditorOption[];
  datalist?: string[];
  half?: boolean;
  optional?: boolean;
  inputMode?: 'text' | 'numeric' | 'decimal' | 'tel' | 'email' | 'url';
}

export interface EditorSection {
  id: string;
  title: string;
  blurb: string;
  fields: EditorField[];
}

const YES_NO_OPTIONS: EditorOption[] = [
  { value: '', label: 'Not specified' },
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];

export const PROFILE_EDITOR_SECTIONS: EditorSection[] = [
  {
    id: 'basics',
    title: 'Basics',
    blurb: 'Your name and how employers can reach you.',
    fields: [
      { key: 'firstName', label: 'First name', type: 'text', placeholder: 'Alex', half: true },
      { key: 'lastName', label: 'Last name', type: 'text', placeholder: 'Morgan', half: true },
      { key: 'middleName', label: 'Middle name', type: 'text', placeholder: 'Optional', half: true, optional: true },
      { key: 'preferredName', label: 'Preferred name', type: 'text', placeholder: 'Optional', half: true, optional: true },
      { key: 'email', label: 'Email address', type: 'email', placeholder: 'alex@example.com' },
      { key: 'phone', label: 'Phone number', type: 'tel', placeholder: '+1 555 123 4567' },
    ],
  },
  {
    id: 'address',
    title: 'Address',
    blurb: 'Used for location and address fields. Only the first line is usually required.',
    fields: [
      { key: 'addressLine1', label: 'Street address', type: 'text', placeholder: '123 Market Street' },
      { key: 'addressLine2', label: 'Address line 2', type: 'text', placeholder: 'Apt, suite, unit (optional)', optional: true },
      { key: 'city', label: 'City', type: 'text', placeholder: 'San Francisco', half: true },
      { key: 'state', label: 'State / Province', type: 'text', placeholder: 'California', half: true },
      { key: 'postalCode', label: 'ZIP / Postal code', type: 'text', placeholder: '94103', half: true },
      { key: 'country', label: 'Country', type: 'text', placeholder: 'United States', half: true },
    ],
  },
  {
    id: 'links',
    title: 'Links',
    blurb: 'Paste full URLs, including https://.',
    fields: [
      { key: 'linkedinUrl', label: 'LinkedIn profile', type: 'url', placeholder: 'https://linkedin.com/in/you' },
      { key: 'githubUrl', label: 'GitHub profile', type: 'url', placeholder: 'https://github.com/you', optional: true },
      { key: 'portfolioUrl', label: 'Portfolio / Website', type: 'url', placeholder: 'https://your-site.com', optional: true },
    ],
  },
  {
    id: 'work',
    title: 'Work eligibility',
    blurb: 'Answers to the questions almost every application asks.',
    fields: [
      { key: 'authorizedToWork', label: 'Authorized to work?', type: 'select', options: YES_NO_OPTIONS, half: true },
      { key: 'needsSponsorship', label: 'Need visa sponsorship?', type: 'select', options: YES_NO_OPTIONS, half: true },
      { key: 'willingToRelocate', label: 'Willing to relocate?', type: 'select', options: YES_NO_OPTIONS, half: true },
      { key: 'employmentType', label: 'Employment type', type: 'select', half: true, options: [
        { value: '', label: 'Not specified' },
        { value: 'Full-time', label: 'Full-time' },
        { value: 'Part-time', label: 'Part-time' },
        { value: 'Contract', label: 'Contract' },
        { value: 'Internship', label: 'Internship' },
        { value: 'Temporary', label: 'Temporary' },
      ] },
      { key: 'availableStartDate', label: 'Available start date', type: 'date', half: true },
      { key: 'noticePeriod', label: 'Notice period', type: 'text', placeholder: '2 weeks', half: true, optional: true },
    ],
  },
  {
    id: 'preferences',
    title: 'Job preferences',
    blurb: 'Salary and location details. Leave anything blank you would rather answer per application.',
    fields: [
      { key: 'desiredSalary', label: 'Desired salary (number)', type: 'text', placeholder: '120000', half: true, inputMode: 'decimal' },
      { key: 'salaryCurrency', label: 'Currency', type: 'text', placeholder: 'USD', half: true, datalist: ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'INR', 'PKR', 'AED', 'SGD', 'JPY'] },
      { key: 'salaryPeriod', label: 'Salary period', type: 'select', half: true, options: [
        { value: '', label: 'Not specified' },
        { value: 'year', label: 'Per year' },
        { value: 'month', label: 'Per month' },
        { value: 'hour', label: 'Per hour' },
      ] },
      { key: 'remotePreference', label: 'Work style', type: 'select', half: true, options: [
        { value: '', label: 'Not specified' },
        { value: 'Remote', label: 'Remote' },
        { value: 'Hybrid', label: 'Hybrid' },
        { value: 'On-site', label: 'On-site' },
        { value: 'Flexible', label: 'Flexible / open' },
      ] },
      { key: 'preferredLocations', label: 'Preferred locations', type: 'text', placeholder: 'New York, Remote, London', hint: 'Separate multiple locations with commas.' },
      { key: 'howDidYouHear', label: 'How did you hear about us?', type: 'text', placeholder: 'LinkedIn', optional: true },
    ],
  },
  {
    id: 'education',
    title: 'Education',
    blurb: 'Your most recent or highest qualification.',
    fields: [
      { key: 'school', label: 'School / University', type: 'text', placeholder: 'State University' },
      { key: 'degree', label: 'Degree', type: 'text', placeholder: 'Bachelor of Science', datalist: ['High School Diploma', "Associate's Degree", "Bachelor's Degree", 'Bachelor of Science', 'Bachelor of Arts', "Master's Degree", 'Master of Science', 'Master of Business Administration (MBA)', 'Doctorate (PhD)', 'Other'] },
      { key: 'fieldOfStudy', label: 'Field of study', type: 'text', placeholder: 'Computer Science', half: true },
      { key: 'gpa', label: 'GPA', type: 'text', placeholder: '3.8 / 4.0', half: true, optional: true },
      { key: 'educationStartYear', label: 'Start date', type: 'text', placeholder: 'MM/YYYY or YYYY', half: true, optional: true },
      { key: 'educationEndYear', label: 'End date', type: 'text', placeholder: 'MM/YYYY or YYYY', half: true, optional: true },
    ],
  },
  {
    id: 'experience',
    title: 'Experience',
    blurb: 'Your current or most recent role.',
    fields: [
      { key: 'currentCompany', label: 'Current company', type: 'text', placeholder: 'Acme Corp' },
      { key: 'jobTitle', label: 'Job title', type: 'text', placeholder: 'Software Engineer' },
      { key: 'experienceStartDate', label: 'Start date', type: 'text', placeholder: 'MM/YYYY or YYYY', half: true },
      { key: 'experienceEndDate', label: 'End date', type: 'text', placeholder: 'MM/YYYY or Present', half: true, optional: true },
      { key: 'currentlyEmployed', label: 'Currently employed here?', type: 'select', options: YES_NO_OPTIONS, half: true },
      { key: 'jobDescription', label: 'Role description', type: 'textarea', placeholder: 'A short summary of your responsibilities and achievements.', optional: true },
    ],
  },
  {
    id: 'skills',
    title: 'Skills',
    blurb: 'Comma-separated lists work best for autofill.',
    fields: [
      { key: 'skills', label: 'Skills', type: 'textarea', placeholder: 'JavaScript, React, TypeScript, SQL' },
      { key: 'languages', label: 'Languages', type: 'text', placeholder: 'English (native), Spanish (conversational)', optional: true },
      { key: 'certifications', label: 'Certifications', type: 'textarea', placeholder: 'AWS Certified Developer, Scrum Master', optional: true },
    ],
  },
  {
    id: 'additional',
    title: 'Open-ended',
    blurb: 'A reusable note for cover letter or “anything else” boxes.',
    fields: [
      { key: 'additionalInfo', label: 'Cover letter / Additional info', type: 'textarea', placeholder: 'A short reusable introduction or additional information for employers.', optional: true },
    ],
  },
];

const PROFILE_STRING_KEYS: ProfileKey[] = [
  'firstName', 'middleName', 'lastName', 'preferredName', 'email', 'phone',
  'addressLine1', 'addressLine2', 'city', 'state', 'postalCode', 'country',
  'linkedinUrl', 'githubUrl', 'portfolioUrl',
  'authorizedToWork', 'needsSponsorship', 'willingToRelocate',
  'noticePeriod', 'availableStartDate', 'employmentType', 'remotePreference',
  'preferredLocations', 'desiredSalary', 'salaryCurrency', 'salaryPeriod', 'howDidYouHear',
  'school', 'degree', 'fieldOfStudy', 'educationStartYear', 'educationEndYear', 'gpa',
  'currentCompany', 'jobTitle', 'experienceStartDate', 'experienceEndDate', 'currentlyEmployed', 'jobDescription',
  'skills', 'languages', 'certifications', 'additionalInfo',
];

const YES_NO_KEYS: ProfileKey[] = ['authorizedToWork', 'needsSponsorship', 'willingToRelocate', 'currentlyEmployed'];
const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Contract', 'Internship', 'Temporary'];
const REMOTE_PREFERENCES = ['Remote', 'Hybrid', 'On-site', 'Flexible'];
const SALARY_PERIODS = ['year', 'month', 'hour'];

export function createEmptyProfile(): Profile {
  const profile = {
    customAnswers: [],
  } as unknown as Profile;
  for (const key of PROFILE_STRING_KEYS) {
    (profile as unknown as Record<string, string>)[key] = '';
  }
  return profile;
}

export function createId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function asString(value: unknown, max = 8000): string {
  if (typeof value === 'string') return value.trim().slice(0, max);
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

/** Coerces unknown imported data into a valid Profile. Never throws. */
export function normalizeProfile(raw: unknown): Profile {
  const profile = createEmptyProfile();
  if (!raw || typeof raw !== 'object') return profile;
  const source = raw as Record<string, unknown>;

  for (const key of PROFILE_STRING_KEYS) {
    let value = asString(source[key]);
    if (YES_NO_KEYS.includes(key)) value = value === 'yes' || value === 'no' ? value : '';
    if (key === 'employmentType' && !EMPLOYMENT_TYPES.includes(value)) value = '';
    if (key === 'remotePreference' && !REMOTE_PREFERENCES.includes(value)) value = '';
    if (key === 'salaryPeriod' && !SALARY_PERIODS.includes(value)) value = '';
    (profile as unknown as Record<string, string>)[key] = value;
  }

  const answers = Array.isArray(source.customAnswers) ? source.customAnswers : [];
  profile.customAnswers = answers
    .slice(0, 250)
    .map((entry): CustomAnswer | null => {
      if (!entry || typeof entry !== 'object') return null;
      const item = entry as Record<string, unknown>;
      const question = asString(item.question, 400);
      const answer = asString(item.answer, 4000);
      if (!question && !answer) return null;
      return { id: asString(item.id, 80) || createId(), question, answer, ...(item.learned === true ? { learned:true } : {}), ...(item.exact === true ? { exact: true } : {}) };
    })
    .filter((entry): entry is CustomAnswer => entry !== null);

  return profile;
}

export function normalizeSettings(raw: unknown): Settings {
  const settings = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== 'object') return settings;
  const source = raw as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    if (typeof source[key] === 'boolean') settings[key] = source[key];
  }
  return settings;
}

export function isProfileFieldKey(key: string): key is ProfileKey {
  return (PROFILE_STRING_KEYS as string[]).includes(key);
}

export function normalizeTarget(raw: unknown): Target | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  if (source.type === 'skip') return { type: 'skip' };
  if (source.type === 'profile') {
    const key = typeof source.key === 'string' ? source.key : '';
    if (key === 'fullName' || isProfileFieldKey(key)) return { type: 'profile', key: key as FieldKey };
    return null;
  }
  if (source.type === 'custom') {
    const id = asString(source.id, 80);
    return id ? { type: 'custom', id } : null;
  }
  return null;
}

export function normalizeSiteRules(raw: unknown): SiteRules {
  const rules: SiteRules = {};
  if (!raw || typeof raw !== 'object') return rules;
  for (const [host, hostRules] of Object.entries(raw as Record<string, unknown>)) {
    if (!host || !hostRules || typeof hostRules !== 'object') continue;
    const cleanHostRules: Record<string, Target> = {};
    for (const [key, target] of Object.entries(hostRules as Record<string, unknown>)) {
      const normalized = normalizeTarget(target);
      if (key && normalized) cleanHostRules[key] = normalized;
    }
    if (Object.keys(cleanHostRules).length > 0) rules[host] = cleanHostRules;
  }
  return rules;
}

/** Resolves a catalog key (including the virtual `fullName`) to a raw string. */
export function resolveFieldValue(profile: Profile, key: FieldKey): string {
  if (key === 'fullName') {
    return [profile.firstName, profile.lastName].map((part) => part.trim()).filter(Boolean).join(' ');
  }
  return String(profile[key] ?? '').trim();
}

export function getValueKindLabel(key: FieldKey): 'profile' | 'virtual' {
  return key === 'fullName' ? 'virtual' : 'profile';
}

/** Returns null when the target has no saved value yet. */
export function getTargetValue(profile: Profile, target: Target): { raw: string; display: string } | null {
  if (target.type === 'skip') return null;
  if (target.type === 'custom') {
    const answer = profile.customAnswers.find((entry) => entry.id === target.id);
    const raw = answer?.answer.trim() ?? '';
    return raw ? { raw, display: raw } : null;
  }
  const raw = resolveFieldValue(profile, target.key);
  if (!raw) return null;
  if (target.key === 'authorizedToWork' || target.key === 'needsSponsorship' || target.key === 'willingToRelocate' || target.key === 'currentlyEmployed') {
    return { raw, display: raw === 'yes' ? 'Yes' : 'No' };
  }
  return { raw, display: raw };
}

/** Short human-readable target label for review rows and dropdowns. */
export function targetLabel(profile: Profile, target: Target): string {
  if (target.type === 'skip') return 'Do not fill';
  if (target.type === 'custom') {
    const answer = profile.customAnswers.find((entry) => entry.id === target.id);
    return answer ? `Custom: ${answer.question || 'Saved answer'}` : 'Custom answer';
  }
  if (target.key === 'fullName') return FIELD_BY_KEY.fullName?.label ?? 'Full name';
  return FIELD_BY_KEY[target.key]?.label ?? target.key;
}

const COMPLETION_KEYS: ProfileKey[] = [
  'firstName', 'lastName', 'email', 'phone',
  'city', 'state', 'country',
  'school', 'jobTitle', 'currentCompany', 'skills',
];

export function getProfileCompletion(profile: Profile): { filled: number; total: number; percent: number } {
  const filled = COMPLETION_KEYS.filter((key) => resolveFieldValue(profile, key).trim().length > 0).length;
  return { filled, total: COMPLETION_KEYS.length, percent: Math.round((filled / COMPLETION_KEYS.length) * 100) };
}

export function hasAnyProfileData(profile: Profile): boolean {
  return PROFILE_STRING_KEYS.some((key) => resolveFieldValue(profile, key).trim() !== '') || profile.customAnswers.length > 0;
}

export function getHostKey(hostname: string): string {
  return hostname.toLowerCase().replace(/^www\./, '');
}

export function generateCustomAnswerId(): string {
  return `custom-${createId()}`;
}
