import { describe, expect, it } from 'vitest';
import {
  confidenceForScore,
  describeTarget,
  isAutofillableField,
  matchFields,
  ruleKeyForField,
} from '../matcher';
import {
  createEmptyProfile,
  getHostKey,
  getProfileCompletion,
  getTargetValue,
  normalizeProfile,
  normalizeSettings,
  normalizeSiteRules,
  resolveFieldValue,
} from '../profile';
import {
  DEFAULT_SETTINGS,
  type Profile,
  type ScannedField,
  type Settings,
  type SiteRules,
} from '../types';

function makeField(partial: Partial<ScannedField> & { id: string }): ScannedField {
  return {
    kind: 'text',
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

function makeProfile(partial: Partial<Profile> = {}): Profile {
  return { ...createEmptyProfile(), ...partial };
}

function makeSettings(partial: Partial<Settings> = {}): Settings {
  return { ...DEFAULT_SETTINGS, ...partial };
}

describe('confidence thresholds', () => {
  it('maps scores to confidence levels', () => {
    expect(confidenceForScore(105)).toBe('high');
    expect(confidenceForScore(104)).toBe('medium');
    expect(confidenceForScore(60)).toBe('medium');
    expect(confidenceForScore(59)).toBe('low');
    expect(confidenceForScore(38)).toBe('low');
    expect(confidenceForScore(37)).toBeNull();
    expect(confidenceForScore(0)).toBeNull();
  });
});

describe('matchFields - text fields', () => {
  it('matches name, email and phone fields by autocomplete, label and input type', () => {
    const profile = makeProfile({
      firstName: 'Alex',
      lastName: 'Morgan',
      email: 'alex@example.com',
      phone: '+1 555 0100',
    });
    const fields = [
      makeField({ id: 'f1', label: 'First name', autocomplete: 'given-name' }),
      makeField({ id: 'f2', label: 'Last name' }),
      makeField({ id: 'f3', label: 'Email', inputType: 'email', autocomplete: 'email' }),
      makeField({ id: 'f4', label: 'Mobile phone', inputType: 'tel', autocomplete: 'tel' }),
      makeField({ id: 'f5', label: 'Preferred name', autocomplete: 'nickname' }),
    ];
    const matches = matchFields(fields, profile, makeSettings(), {}, 'jobs.example.com');
    const byId = new Map(matches.map((match) => [match.fieldId, match]));

    expect(byId.get('f1')).toMatchObject({
      target: { type: 'profile', key: 'firstName' },
      confidence: 'high',
      source: 'autocomplete',
      selectedByDefault: true,
    });
    expect(byId.get('f2')).toMatchObject({
      target: { type: 'profile', key: 'lastName' },
      confidence: 'high',
      source: 'pattern',
    });
    expect(byId.get('f3')).toMatchObject({
      target: { type: 'profile', key: 'email' },
      confidence: 'high',
      source: 'autocomplete',
    });
    expect(byId.get('f4')).toMatchObject({
      target: { type: 'profile', key: 'phone' },
      confidence: 'high',
    });
    // No preferredName saved yet, so nothing may be suggested for that field.
    expect(byId.has('f5')).toBe(false);
  });

  it('sends "Full Name" to the combined name but keeps company names separate', () => {
    const profile = makeProfile({
      firstName: 'Alex',
      lastName: 'Morgan',
      currentCompany: 'Acme Corp',
      school: 'State University',
    });
    const fields = [
      makeField({ id: 'name', label: 'Full Name' }),
      makeField({ id: 'company', label: 'Company Name' }),
      makeField({ id: 'company2', label: 'Employer' }),
      makeField({ id: 'school', label: 'School / University' }),
    ];
    const matches = matchFields(fields, profile, makeSettings());
    const byId = new Map(matches.map((match) => [match.fieldId, match]));

    expect(byId.get('name')).toMatchObject({
      target: { type: 'profile', key: 'fullName' },
      confidence: 'high',
    });
    expect(byId.get('company')?.target).toEqual({ type: 'profile', key: 'currentCompany' });
    expect(byId.get('company2')?.target).toEqual({ type: 'profile', key: 'currentCompany' });
    expect(byId.get('school')?.target).toEqual({ type: 'profile', key: 'school' });
    expect(getTargetValue(profile, { type: 'profile', key: 'fullName' })).toEqual({
      raw: 'Alex Morgan',
      display: 'Alex Morgan',
    });
  });

  it('never guesses on emergency contact fields', () => {
    const profile = makeProfile({ firstName: 'Alex', lastName: 'Morgan', phone: '+1 555 0100' });
    const fields = [
      makeField({ id: 'emergencyName', label: 'Emergency contact name' }),
      makeField({ id: 'emergencyPhone', label: 'Emergency contact phone' }),
    ];
    expect(matchFields(fields, profile, makeSettings())).toEqual([]);
  });

  it('uses low confidence and leaves low matches unchecked by default', () => {
    const profile = makeProfile({ city: 'San Francisco' });
    const field = makeField({ id: 'city', label: 'City (optional)' });
    const [match] = matchFields([field], profile, makeSettings());
    expect(match).toMatchObject({
      target: { type: 'profile', key: 'city' },
      confidence: 'low',
      selectedByDefault: false,
    });
  });

  it('matches exact city labels with higher confidence', () => {
    const profile = makeProfile({ city: 'San Francisco' });
    const field = makeField({ id: 'city', label: 'City' });
    const [match] = matchFields([field], profile, makeSettings());
    expect(match).toMatchObject({
      target: { type: 'profile', key: 'city' },
      confidence: 'high',
      selectedByDefault: true,
    });
  });

  it('matches address, links and long-form fields', () => {
    const profile = makeProfile({
      addressLine1: '123 Market Street',
      addressLine2: 'Apt 4',
      city: 'San Francisco',
      state: 'California',
      postalCode: '94103',
      country: 'United States',
      linkedinUrl: 'https://linkedin.com/in/alex',
      portfolioUrl: 'https://alex.dev',
      skills: 'TypeScript, React',
      jobDescription: 'Built web applications.',
    });
    const fields = [
      makeField({ id: 'addr1', label: 'Address Line 1' }),
      makeField({ id: 'addr2', label: 'Address Line 2' }),
      makeField({ id: 'zip', label: 'ZIP / Postal Code' }),
      makeField({ id: 'state', label: 'State' }),
      makeField({ id: 'country', label: 'Country' }),
      makeField({ id: 'linkedin', label: 'LinkedIn Profile URL' }),
      makeField({ id: 'portfolio', label: 'Portfolio Website' }),
      makeField({ id: 'skills', kind: 'textarea', inputType: 'textarea', label: 'Key Skills' }),
      makeField({ id: 'desc', kind: 'textarea', inputType: 'textarea', label: 'Describe your responsibilities' }),
    ];
    const matches = matchFields(fields, profile, makeSettings());
    const byId = new Map(matches.map((match) => [match.fieldId, match]));

    expect(byId.get('addr1')?.target).toEqual({ type: 'profile', key: 'addressLine1' });
    expect(byId.get('addr2')?.target).toEqual({ type: 'profile', key: 'addressLine2' });
    expect(byId.get('zip')?.target).toEqual({ type: 'profile', key: 'postalCode' });
    expect(byId.get('state')?.target).toEqual({ type: 'profile', key: 'state' });
    expect(byId.get('country')?.target).toEqual({ type: 'profile', key: 'country' });
    expect(byId.get('linkedin')?.target).toEqual({ type: 'profile', key: 'linkedinUrl' });
    expect(byId.get('portfolio')?.target).toEqual({ type: 'profile', key: 'portfolioUrl' });
    expect(byId.get('skills')?.target).toEqual({ type: 'profile', key: 'skills' });
    expect(byId.get('desc')?.target).toEqual({ type: 'profile', key: 'jobDescription' });
  });
});

describe('matchFields - choice fields', () => {
  it('suggests remote preference when the options are Remote / Hybrid / On-site', () => {
    const profile = makeProfile({ remotePreference: 'Remote' });
    const field = makeField({
      id: 'setup',
      kind: 'select',
      inputType: 'select',
      label: 'Preferred setup',
      options: [
        { text: 'Select…', value: '', checked: false },
        { text: 'Remote', value: 'remote', checked: false },
        { text: 'Hybrid', value: 'hybrid', checked: false },
        { text: 'On-site', value: 'onsite', checked: false },
      ],
    });
    const matches = matchFields([field], profile, makeSettings());
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      target: { type: 'profile', key: 'remotePreference' },
      confidence: 'high',
      selectedByDefault: true,
    });
  });

  it('suggests employment type from Full-time / Part-time options', () => {
    const profile = makeProfile({ employmentType: 'Full-time' });
    const field = makeField({
      id: 'type',
      kind: 'select',
      inputType: 'select',
      label: 'Choose one',
      options: [
        { text: 'Full-time', value: 'full-time', checked: false },
        { text: 'Part-time', value: 'part-time', checked: false },
        { text: 'Contract', value: 'contract', checked: false },
      ],
    });
    const matches = matchFields([field], profile, makeSettings());
    expect(matches[0]).toMatchObject({
      target: { type: 'profile', key: 'employmentType' },
      confidence: 'high',
    });
  });

  it('suggests a degree from education options even when the label is generic', () => {
    const profile = makeProfile({ degree: 'Bachelor of Science' });
    const field = makeField({
      id: 'degree',
      kind: 'select',
      inputType: 'select',
      label: 'Choose one',
      options: [
        { text: 'High School Diploma', value: 'hs', checked: false },
        { text: "Bachelor's Degree", value: 'ba', checked: false },
        { text: "Master's Degree", value: 'ma', checked: false },
      ],
    });
    const [match] = matchFields([field], profile, makeSettings());
    expect(match?.target).toEqual({ type: 'profile', key: 'degree' });
    expect(match?.confidence).toBe('medium');
    expect(match?.selectedByDefault).toBe(true);
  });

  it('recognises salary period and currency dropdowns from their options', () => {
    const periodField = makeField({
      id: 'period',
      kind: 'select',
      inputType: 'select',
      label: 'Choose one',
      options: [
        { text: 'Per year', value: 'annual', checked: false },
        { text: 'Per month', value: 'monthly', checked: false },
        { text: 'Per hour', value: 'hourly', checked: false },
      ],
    });
    const periodMatches = matchFields([periodField], makeProfile({ salaryPeriod: 'year' }), makeSettings());
    expect(periodMatches[0]).toMatchObject({
      target: { type: 'profile', key: 'salaryPeriod' },
      confidence: 'high',
    });

    const currencyField = makeField({
      id: 'currency',
      kind: 'select',
      inputType: 'select',
      label: 'Choose one',
      options: [
        { text: 'USD', value: 'USD', checked: false },
        { text: 'EUR', value: 'EUR', checked: false },
        { text: 'GBP', value: 'GBP', checked: false },
      ],
    });
    const currencyMatches = matchFields([currencyField], makeProfile({ salaryCurrency: 'USD' }), makeSettings());
    expect(currencyMatches[0]).toMatchObject({
      target: { type: 'profile', key: 'salaryCurrency' },
      confidence: 'medium',
    });

    const namedCurrencyField = makeField({
      id: 'currency2',
      kind: 'select',
      inputType: 'select',
      label: 'Choose one',
      options: [
        { text: 'US Dollar', value: '840', checked: false },
        { text: 'Euro', value: '978', checked: false },
      ],
    });
    const namedMatches = matchFields([namedCurrencyField], makeProfile({ salaryCurrency: 'EUR' }), makeSettings());
    expect(namedMatches[0]).toMatchObject({
      target: { type: 'profile', key: 'salaryCurrency' },
      confidence: 'medium',
    });
  });

  it('recognises source dropdowns such as LinkedIn / Indeed / Glassdoor', () => {
    const profile = makeProfile({ howDidYouHear: 'LinkedIn' });
    const field = makeField({
      id: 'source',
      kind: 'select',
      inputType: 'select',
      label: 'Choose one',
      options: [
        { text: 'LinkedIn', value: 'linkedin', checked: false },
        { text: 'Indeed', value: 'indeed', checked: false },
        { text: 'Glassdoor', value: 'glassdoor', checked: false },
      ],
    });
    const [match] = matchFields([field], profile, makeSettings());
    expect(match).toMatchObject({
      target: { type: 'profile', key: 'howDidYouHear' },
      confidence: 'medium',
    });
  });

  it('matches yes/no radio groups and checkboxes with the eligibility answers', () => {
    const profile = makeProfile({
      authorizedToWork: 'yes',
      needsSponsorship: 'no',
      willingToRelocate: 'yes',
    });
    const radio = makeField({
      id: 'auth',
      kind: 'radio',
      inputType: 'radio',
      label: 'Are you authorized to work in the United States?',
      options: [
        { text: 'Yes', value: 'yes', checked: false },
        { text: 'No', value: 'no', checked: false },
      ],
    });
    const sponsor = makeField({
      id: 'sponsor',
      kind: 'select',
      inputType: 'select',
      label: 'Will you now or in the future require visa sponsorship?',
      options: [
        { text: 'Yes', value: 'yes', checked: false },
        { text: 'No', value: 'no', checked: false },
      ],
    });
    const relocate = makeField({
      id: 'relocate',
      kind: 'checkbox',
      inputType: 'checkbox',
      label: 'I am willing to relocate',
    });
    const matches = matchFields([radio, sponsor, relocate], profile, makeSettings());
    const byId = new Map(matches.map((match) => [match.fieldId, match]));
    expect(byId.get('auth')?.target).toEqual({ type: 'profile', key: 'authorizedToWork' });
    expect(byId.get('sponsor')?.target).toEqual({ type: 'profile', key: 'needsSponsorship' });
    expect(byId.get('relocate')?.target).toEqual({ type: 'profile', key: 'willingToRelocate' });
  });

  it('handles descriptions that mention sponsorship in the negative sense', () => {
    const profile = makeProfile({ needsSponsorship: 'no', authorizedToWork: 'yes' });
    const field = makeField({
      id: 'noSponsor',
      kind: 'radio',
      inputType: 'radio',
      label: 'I do not require visa sponsorship',
    });
    const matches = matchFields([field], profile, makeSettings());
    // The "do not require" wording blocks needsSponsorship; it must not be guessed.
    expect(matches.find((match) => match.target.type === 'profile' && match.target.key === 'needsSponsorship')).toBeUndefined();
    // authorizedToWork is blocked by the "sponsor" negative keyword as well.
    expect(matches).toEqual([]);
  });
});

describe('matchFields - date fields and ambiguity', () => {
  it('prefers the education start date when the section context says Education', () => {
    const profile = makeProfile({
      educationStartYear: '2020',
      experienceStartDate: '01/2022',
      availableStartDate: '2026-01-05',
    });
    const field = makeField({ id: 'start', label: 'Start date', context: 'Education' });
    const [match] = matchFields([field], profile, makeSettings());
    expect(match).toMatchObject({
      target: { type: 'profile', key: 'educationStartYear' },
      confidence: 'high',
      selectedByDefault: true,
    });
  });

  it('downgrades a near tie between two different saved answers', () => {
    const profile = makeProfile({
      educationStartYear: '2020',
      experienceStartDate: '01/2022',
      availableStartDate: '2026-01-05',
    });
    const field = makeField({ id: 'start', label: 'Start date', context: 'Education | Work Experience' });
    const [match] = matchFields([field], profile, makeSettings());
    expect(match?.target).toEqual({ type: 'profile', key: 'educationStartYear' });
    expect(match?.confidence).toBe('medium');
  });

  it('marks a generic "Start date" as low confidence when several dates are close', () => {
    const profile = makeProfile({
      educationStartYear: '2020',
      experienceStartDate: '01/2022',
      availableStartDate: '2026-01-05',
    });
    const field = makeField({ id: 'start', label: 'Start date', context: 'Application' });
    const [match] = matchFields([field], profile, makeSettings());
    expect(match).toMatchObject({
      target: { type: 'profile', key: 'availableStartDate' },
      confidence: 'low',
      selectedByDefault: false,
    });
  });

  it('understands availability questions phrased in full sentences', () => {
    const profile = makeProfile({ availableStartDate: '2026-01-05' });
    const field = makeField({ id: 'avail', label: 'When can you start?' });
    const [match] = matchFields([field], profile, makeSettings());
    expect(match?.target).toEqual({ type: 'profile', key: 'availableStartDate' });
    expect(match?.confidence).toBe('high');
  });
});

describe('matchFields - safety and settings', () => {
  it('never matches sensitive fields, file uploads or custom widgets', () => {
    const profile = makeProfile({
      firstName: 'Alex',
      email: 'alex@example.com',
      additionalInfo: 'I would love to join your team.',
      skills: 'TypeScript',
    });
    const fields = [
      makeField({
        id: 'ssn',
        label: 'Social Security Number',
        sensitive: true,
        manualReason: 'Left blank for your privacy',
      }),
      makeField({ id: 'file', kind: 'file', inputType: 'file', label: 'Resume', manualReason: 'Upload manually' }),
      makeField({
        id: 'combo',
        kind: 'custom',
        inputType: 'combobox',
        label: 'How did you hear about us?',
        manualReason: 'Custom dropdown — choose manually',
      }),
      makeField({ id: 'ok', label: 'First name' }),
    ];
    const matches = matchFields(fields, profile, makeSettings());
    expect(matches.map((match) => match.fieldId)).toEqual(['ok']);
    expect(isAutofillableField(fields[0]!)).toBe(false);
    expect(isAutofillableField(fields[1]!)).toBe(false);
    expect(isAutofillableField(fields[2]!)).toBe(false);
    expect(isAutofillableField(fields[3]!)).toBe(true);
  });

  it('respects the autofill category toggles', () => {
    const profile = makeProfile({
      desiredSalary: '120000',
      remotePreference: 'Remote',
      authorizedToWork: 'yes',
      customAnswers: [{ id: 'c1', question: 'security clearance', answer: 'Active' }],
    });
    const salary = makeField({ id: 'salary', label: 'Desired salary' });
    const remote = makeField({
      id: 'remote',
      kind: 'select',
      inputType: 'select',
      label: 'Preferred setup',
      options: [{ text: 'Remote', value: 'remote', checked: false }],
    });
    const work = makeField({
      id: 'work',
      kind: 'radio',
      inputType: 'radio',
      label: 'Are you authorized to work?',
      options: [],
    });
    const custom = makeField({ id: 'clearance', kind: 'textarea', inputType: 'textarea', label: 'Security clearance' });
    const fields = [salary, remote, work, custom];

    const all = matchFields(fields, profile, makeSettings());
    expect(all.map((match) => match.fieldId).sort()).toEqual(['clearance', 'remote', 'salary', 'work']);

    const noSalary = matchFields(fields, profile, makeSettings({ fillSalary: false }));
    expect(noSalary.some((match) => match.target.type === 'profile' && match.target.key === 'desiredSalary')).toBe(false);

    const noPreferences = matchFields(fields, profile, makeSettings({ fillPreferences: false }));
    expect(noPreferences.some((match) => match.target.type === 'profile' && match.target.key === 'remotePreference')).toBe(false);

    const noWork = matchFields(fields, profile, makeSettings({ fillWorkEligibility: false }));
    expect(noWork.some((match) => match.target.type === 'profile' && match.target.key === 'authorizedToWork')).toBe(false);

    const noCustom = matchFields(fields, profile, makeSettings({ fillCustomAnswers: false }));
    expect(noCustom.some((match) => match.target.type === 'custom')).toBe(false);
  });
});

describe('matchFields - saved site rules', () => {
  it('applies a remembered mapping and skip choice for the matching host only', () => {
    const profile = makeProfile({
      linkedinUrl: 'https://linkedin.com/in/alex',
      email: 'alex@example.com',
      portfolioUrl: 'https://alex.dev',
      githubUrl: '',
    });
    const website = makeField({ id: 'web', label: 'Website' });
    const email = makeField({ id: 'email', label: 'Email address' });
    const github = makeField({ id: 'gh', label: 'GitHub' });
    const rules: SiteRules = {
      'example.com': {
        [ruleKeyForField(website)]: { type: 'profile', key: 'linkedinUrl' },
        [ruleKeyForField(email)]: { type: 'skip' },
        [ruleKeyForField(github)]: { type: 'profile', key: 'githubUrl' },
      },
    };

    const matches = matchFields([website, email, github], profile, makeSettings(), rules, 'www.example.com');
    const byId = new Map(matches.map((match) => [match.fieldId, match]));

    expect(byId.get('web')).toMatchObject({
      target: { type: 'profile', key: 'linkedinUrl' },
      source: 'rule',
      confidence: 'high',
      selectedByDefault: true,
    });
    expect(byId.get('email')).toMatchObject({
      target: { type: 'skip' },
      source: 'rule',
      selectedByDefault: false,
    });
    // The rule points at an empty profile value, so normal matching runs; with no
    // GitHub URL saved there is nothing to suggest.
    expect(byId.has('gh')).toBe(false);

    // Rules are per host: another site keeps automatic matching.
    const otherHost = matchFields([website, email], profile, makeSettings(), rules, 'other.example.org');
    const otherById = new Map(otherHost.map((match) => [match.fieldId, match]));
    expect(otherById.get('web')?.target).toEqual({ type: 'profile', key: 'portfolioUrl' });
    expect(otherById.get('email')?.target).toEqual({ type: 'profile', key: 'email' });
  });

  it('scopes rule keys for generic labels by section context', () => {
    const education = makeField({ id: 'a', label: 'Start date', context: 'Education' });
    const work = makeField({ id: 'b', label: 'Start date', context: 'Work Experience' });
    const bare = makeField({ id: 'c', label: 'Start date' });
    expect(ruleKeyForField(education)).not.toBe(ruleKeyForField(work));
    expect(ruleKeyForField(education)).toContain('start date::education');
    expect(ruleKeyForField(bare)).toBe('start date');
  });
});

describe('matchFields - custom answers', () => {
  const profile = makeProfile({
    additionalInfo: 'I am excited about the role.',
    customAnswers: [
      { id: 'c1', question: 'why do you want to work here, cover letter', answer: 'Your mission matches my skills.' },
      { id: 'c2', question: 'security clearance', answer: 'Yes, active clearance.' },
      { id: 'c3', question: 'empty answer', answer: '' },
    ],
  });

  it('suggests a custom answer for a matching question', () => {
    const field = makeField({
      id: 'why',
      kind: 'textarea',
      inputType: 'textarea',
      label: 'Why do you want to work here?',
    });
    const [match] = matchFields([field], profile, makeSettings());
    expect(match).toMatchObject({
      target: { type: 'custom', id: 'c1' },
      source: 'custom',
      confidence: 'medium',
      selectedByDefault: true,
    });
  });

  it('suggests a strongly matching custom answer with high confidence', () => {
    const field = makeField({
      id: 'clearance',
      kind: 'textarea',
      inputType: 'textarea',
      label: 'Do you hold an active security clearance?',
    });
    const [match] = matchFields([field], profile, makeSettings());
    expect(match).toMatchObject({
      target: { type: 'custom', id: 'c2' },
      confidence: 'high',
    });
  });

  it('prefers a dedicated profile field when both match', () => {
    const field = makeField({
      id: 'cover',
      kind: 'textarea',
      inputType: 'textarea',
      label: 'Cover letter',
    });
    const [match] = matchFields([field], profile, makeSettings());
    expect(match?.target).toEqual({ type: 'profile', key: 'additionalInfo' });
  });

  it('does not offer a custom answer when its answer is empty or matching is disabled', () => {
    const field = makeField({ id: 'clearance', kind: 'textarea', inputType: 'textarea', label: 'Security clearance' });
    const withoutCustom = makeProfile({ customAnswers: [{ id: 'c3', question: 'security clearance', answer: '' }] });
    expect(matchFields([field], withoutCustom, makeSettings())).toEqual([]);
    expect(matchFields([field], profile, makeSettings({ fillCustomAnswers: false }))).toEqual([]);
  });

  it('does not match partial words inside other words', () => {
    const field = makeField({
      id: 'other',
      kind: 'textarea',
      inputType: 'textarea',
      label: 'Tell us about a security consultant you admire',
    });
    expect(matchFields([field], profile, makeSettings())).toEqual([]);
  });
});

describe('describeTarget', () => {
  it('produces readable labels for profile, custom and skip targets', () => {
    const profile = makeProfile({ customAnswers: [{ id: 'c1', question: 'security clearance', answer: 'Active' }] });
    expect(describeTarget({ type: 'skip' })).toBe('Do not fill');
    expect(describeTarget({ type: 'profile', key: 'email' })).toBe('Email address');
    expect(describeTarget({ type: 'custom', id: 'c1' }, profile)).toBe('Custom: security clearance');
    expect(describeTarget({ type: 'custom', id: 'missing' }, profile)).toBe('Custom answer');
  });
});

describe('profile helpers', () => {
  it('normalizes imported profile data and drops invalid values', () => {
    const profile = normalizeProfile({
      firstName: '  Alex  ',
      email: { nope: true },
      desiredSalary: 120000,
      authorizedToWork: 'maybe',
      needsSponsorship: 'no',
      employmentType: 'Freelance',
      remotePreference: 'Hybrid',
      salaryPeriod: 'week',
      customAnswers: [
        { id: 'keep', question: ' notice period ', answer: ' 2 weeks ' },
        { question: '', answer: ' orphan answer ' },
        'not an object',
      ],
    });
    expect(profile.firstName).toBe('Alex');
    expect(profile.email).toBe('');
    expect(profile.desiredSalary).toBe('120000');
    expect(profile.authorizedToWork).toBe('');
    expect(profile.needsSponsorship).toBe('no');
    expect(profile.employmentType).toBe('');
    expect(profile.remotePreference).toBe('Hybrid');
    expect(profile.salaryPeriod).toBe('');
    // An answer with only one side filled in is still kept: the editor saves on
    // every keystroke, so a half-written answer must survive a reload.
    expect(profile.customAnswers).toHaveLength(2);
    expect(profile.customAnswers[0]).toEqual({ id: 'keep', question: 'notice period', answer: '2 weeks' });
    expect(profile.customAnswers[1]).toEqual({
      id: expect.any(String),
      question: '',
      answer: 'orphan answer',
    });
  });

  it('caps custom answers at 250 and generates ids when missing', () => {
    const many = Array.from({ length: 260 }, (_, index) => ({ question: `q${index}`, answer: `a${index}` }));
    const profile = normalizeProfile({ customAnswers: many });
    expect(profile.customAnswers).toHaveLength(250);
    expect(profile.customAnswers[0]?.id).toBeTruthy();
    expect(profile.customAnswers[0]?.question).toBe('q0');
    expect(profile.customAnswers[39]?.question).toBe('q39');
  });

  it('normalizes settings, keeping defaults for missing or malformed values', () => {
    const settings = normalizeSettings({
      fillSalary: false,
      fillPreferences: 'nope',
      rememberCorrections: false,
      unknownKey: true,
    });
    expect(settings).toEqual({
      ...DEFAULT_SETTINGS,
      fillSalary: false,
      rememberCorrections: false,
    });
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('normalizes site rules and removes malformed targets or hosts', () => {
    const rules = normalizeSiteRules({
      'example.com': {
        'first name::basics': { type: 'profile', key: 'firstName' },
        'full name': { type: 'profile', key: 'fullName' },
        'company': { type: 'profile', key: 'password' },
        'skip me': { type: 'skip' },
        'custom': { type: 'custom', id: 'c1' },
        'bad': 'nope',
      },
      'empty.example.org': { bad: { type: 'profile', key: 'unknown' } },
      '': { a: { type: 'skip' } },
    });
    expect(rules).toEqual({
      'example.com': {
        'first name::basics': { type: 'profile', key: 'firstName' },
        'full name': { type: 'profile', key: 'fullName' },
        'skip me': { type: 'skip' },
        custom: { type: 'custom', id: 'c1' },
      },
    });
  });

  it('resolves virtual and display values', () => {
    const profile = makeProfile({
      firstName: 'Alex',
      lastName: '',
      authorizedToWork: 'yes',
      needsSponsorship: 'no',
      desiredSalary: '120000',
      customAnswers: [{ id: 'c1', question: 'security clearance', answer: 'Active' }],
    });
    expect(resolveFieldValue(profile, 'fullName')).toBe('Alex');
    expect(getTargetValue(profile, { type: 'profile', key: 'fullName' })).toEqual({ raw: 'Alex', display: 'Alex' });
    expect(getTargetValue(profile, { type: 'profile', key: 'authorizedToWork' })).toEqual({ raw: 'yes', display: 'Yes' });
    expect(getTargetValue(profile, { type: 'profile', key: 'needsSponsorship' })).toEqual({ raw: 'no', display: 'No' });
    expect(getTargetValue(profile, { type: 'profile', key: 'desiredSalary' })?.display).toBe('120000');
    expect(getTargetValue(profile, { type: 'custom', id: 'c1' })?.raw).toBe('Active');
    expect(getTargetValue(profile, { type: 'custom', id: 'missing' })).toBeNull();
    expect(getTargetValue(profile, { type: 'profile', key: 'email' })).toBeNull();
    expect(getTargetValue(profile, { type: 'skip' })).toBeNull();
  });

  it('reports completion and strips www from hosts', () => {
    const empty = makeProfile();
    expect(getProfileCompletion(empty)).toEqual({ filled: 0, total: 11, percent: 0 });
    const partial = makeProfile({
      firstName: 'Alex',
      lastName: 'Morgan',
      email: 'alex@example.com',
      phone: '+1 555 0100',
      city: 'San Francisco',
      state: 'CA',
      country: 'USA',
    });
    expect(getProfileCompletion(partial)).toEqual({ filled: 7, total: 11, percent: 64 });
    expect(getHostKey('WWW.Example.COM')).toBe('example.com');
    expect(getHostKey('jobs.example.com')).toBe('jobs.example.com');
  });
});

describe('remembered answers', () => {
  const profile = normalizeProfile({ customAnswers: [
    { id: 'a', question: 'Years of experience in C++, including internships?', answer: '2', exact: true },
  ] });
  const match = (label: string, settings = DEFAULT_SETTINGS) =>
    matchFields([makeField({ id: 'other', label })], profile, settings, {}, 'another.example');

  it('survives storage normalization and selects the same question on a new site', () => {
    expect(match('Please enter your years of experience in C++ including internships *')[0])
      .toMatchObject({ target: { type: 'custom', id: 'a' }, selectedByDefault: true });
  });
  it('recognizes familiar phrasing while retaining the skill', () => {
    expect(match('How many years of experience in C++, including internships do you have?')[0]?.source).toBe('custom');
  });
  it('preserves qualifiers and technology names', () => {
    expect(match('Years of experience in C++')).toHaveLength(0);
    expect(match('Years of experience in C#, including internships?')).toHaveLength(0);
    expect(match('Years of experience in C++, excluding internships?')).toHaveLength(0);
    expect(match(profile.customAnswers[0]!.question, { ...DEFAULT_SETTINGS, fillCustomAnswers: false })).toHaveLength(0);
  });
  it('recognizes campus application fields', () => {
    const fields = ['CGPA','PIN code','Expected CTC'].map(label => makeField({ label, id: label }));
    expect(matchFields(fields, { ...createEmptyProfile(), gpa:'8.5', postalCode:'127021', desiredSalary:'500000' },
      DEFAULT_SETTINGS).map(m => m.target)).toEqual(['gpa','postalCode','desiredSalary'].map(key => ({type:'profile',key})));
  });
});

describe('automatic answer memory',()=>{
  it('recognizes applications and skips unrelated or insecure pages',async()=>{
    const {applicationPage}=await import('../memory');
    expect(applicationPage('https://jobs.example.com/apply','')).toBe(true);
    expect(applicationPage('http://jobs.example.com/apply','')).toBe(false);
    expect(applicationPage('https://example.com/account','Profile')).toBe(false);
  });
  it('accepts a preferred stack but excludes secrets and declarations',async()=>{
    const {reusable}=await import('../memory');
    expect(reusable(makeField({id:'a',label:'Preferred stack',kind:'select'}))).toBe(true);
    for(const label of ['OTP','API key','Account number','I agree','Password'])
      expect(reusable(makeField({id:'b',label}))).toBe(false);
  });
  it('keeps the learned marker across reloads',()=>{
    const profile=normalizeProfile({customAnswers:[{id:'x',exact:true,learned:true,question:'Preferred stack',answer:'Java'}]});
    expect(profile.customAnswers[0]?.learned).toBe(true);
  });
});

it('recognizes application fields on generic form builders', async()=>{
  const {applicationFields}=await import('../memory');
  const fields=['Email','First name'].map(label=>makeField({id:label,label}));
  expect(applicationFields(fields)).toBe(false);
  expect(applicationFields([...fields,makeField({id:'cv',label:'Upload resume'})])).toBe(true);
});

it('imports only new questions and leaves the profile and existing answers intact',async()=>{
  const {mergeAnswers}=await import('../memory');
  const profile={...createEmptyProfile(),firstName:'Example',customAnswers:[{question:'Source',answer:'Event',id:'a'}]};
  const next=mergeAnswers(profile,[{question:'Source?',answer:'Web'},{question:'Preferred shift',answer:'Day'}],()=> 'b');
  expect(next.firstName).toBe('Example');
  expect(next.customAnswers.map(a=>a.answer)).toEqual(['Event','Day']);
  expect(profile.customAnswers).toHaveLength(1);
  expect(mergeAnswers(next,next.customAnswers,()=> 'c')).toEqual(next);
});
