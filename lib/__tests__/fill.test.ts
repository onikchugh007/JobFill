// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import { scanDocument } from '../dom/scan';
import {
  __test,
  createFillSession,
  fillFields,
  findMatchingOptionIndex,
  normalizeDateValue,
  undoAll,
} from '../dom/fill';
import type { FillInstruction, ScannedField, Target } from '../types';
import { installLayoutStubs, renderHtml } from './dom-helpers';

beforeAll(() => {
  installLayoutStubs();
});

function profileTarget(key: Extract<Target, { type: 'profile' }>['key']): Target {
  return { type: 'profile', key };
}

function fieldByLabel(fields: ScannedField[], label: string): ScannedField {
  const field = fields.find((entry) => entry.label === label);
  if (!field) throw new Error(`Test field "${label}" was not scanned.`);
  return field;
}

describe('normalizeDateValue', () => {
  it('converts loose saved dates for date and month inputs', () => {
    expect(normalizeDateValue('2026-01-05', 'date')).toBe('2026-01-05');
    expect(normalizeDateValue('2026-01-05', 'month')).toBe('2026-01');
    expect(normalizeDateValue('2026-1-5', 'date')).toBe('2026-01-05');
    expect(normalizeDateValue('01/2026', 'date')).toBe('2026-01-01');
    expect(normalizeDateValue('01/2026', 'month')).toBe('2026-01');
    expect(normalizeDateValue('Jan 2026', 'month')).toBe('2026-01');
    expect(normalizeDateValue('September 2026', 'month')).toBe('2026-09');
    expect(normalizeDateValue('2026', 'month')).toBe('2026-01');
  });

  it('rejects values it cannot fit', () => {
    expect(normalizeDateValue('', 'date')).toBeNull();
    expect(normalizeDateValue('next week', 'date')).toBeNull();
    expect(normalizeDateValue('2026-13', 'month')).toBeNull();
    expect(normalizeDateValue('13/2026', 'date')).toBeNull();
    expect(normalizeDateValue('2026-01-45', 'date')).toBeNull();
  });
});

describe('prepareTextValue', () => {
  it('cleans numbers and truncates to maxlength', () => {
    const numberInput = document.createElement('input');
    numberInput.type = 'number';
    expect(__test.prepareTextValue(numberInput, '120,000')).toEqual({ ok: true, value: '120000' });
    expect(__test.prepareTextValue(numberInput, '$95,500.50')).toEqual({ ok: true, value: '95500.50' });
    expect(__test.prepareTextValue(numberInput, 'negotiable')).toMatchObject({ ok: false });

    const textInput = document.createElement('input');
    textInput.maxLength = 5;
    expect(__test.prepareTextValue(textInput, 'Alexander')).toEqual({ ok: true, value: 'Alexa' });

    const textarea = document.createElement('textarea');
    textarea.maxLength = 4;
    expect(__test.prepareTextValue(textarea, 'Hello world')).toEqual({ ok: true, value: 'Hell' });
  });

  it('prepares date and month inputs', () => {
    const dateInput = document.createElement('input');
    dateInput.type = 'date';
    expect(__test.prepareTextValue(dateInput, '01/2026')).toEqual({ ok: true, value: '2026-01-01' });
    expect(__test.prepareTextValue(dateInput, 'soon')).toMatchObject({ ok: false });

    const monthInput = document.createElement('input');
    monthInput.type = 'month';
    expect(__test.prepareTextValue(monthInput, 'March 2024')).toEqual({ ok: true, value: '2024-03' });
  });
});

describe('findMatchingOptionIndex', () => {
  it('prefers exact text or value matches over partial ones', () => {
    const options = [
      { text: 'Select…', value: '' },
      { text: 'Remote', value: 'remote' },
      { text: 'Hybrid', value: 'hybrid' },
      { text: 'On-site', value: 'onsite' },
    ];
    expect(findMatchingOptionIndex(options, ['hybrid'])).toBe(2);
    expect(findMatchingOptionIndex(options, ['onsite'])).toBe(3);
    expect(findMatchingOptionIndex(options, ['on site'])).toBe(3);
    expect(findMatchingOptionIndex(options, ['mars'])).toBe(-1);
  });

  it('never picks placeholder options by partial match', () => {
    const options = [
      { text: 'Select an option', value: '' },
      { text: 'Yes', value: 'yes' },
      { text: 'No', value: 'no' },
    ];
    expect(findMatchingOptionIndex(options, ['select'])).toBe(-1);
    expect(findMatchingOptionIndex(options, ['no'])).toBe(2);
    expect(findMatchingOptionIndex(options, ['option'])).toBe(-1);
  });

  it('matches longer option labels containing the alias at word boundaries', () => {
    const options = [
      { text: 'Please choose', value: '' },
      { text: "Bachelor's Degree", value: 'ba' },
      { text: 'Master of Business Administration', value: 'mba' },
    ];
    expect(findMatchingOptionIndex(options, ['bachelor'])).toBe(1);
    expect(findMatchingOptionIndex(options, ['mba'])).toBe(2);
    // Not a whole word inside "Bachelor's".
    expect(findMatchingOptionIndex(options, ['chelor'])).toBe(-1);
  });

  it('matches when the alias is longer than the option text', () => {
    const options = [
      { text: 'Select', value: '' },
      { text: 'United States', value: 'US' },
      { text: 'Canada', value: 'CA' },
    ];
    expect(findMatchingOptionIndex(options, ['united states of america'])).toBe(1);
  });
});

describe('aliasesForChoice', () => {
  it('expands yes/no and profile-specific answers into readable option aliases', () => {
    expect(__test.aliasesForChoice(profileTarget('authorizedToWork'), 'yes')).toEqual(
      expect.arrayContaining(['yes', 'y', 'true']),
    );
    expect(__test.aliasesForChoice(profileTarget('needsSponsorship'), 'no')).toEqual(
      expect.arrayContaining(['no', 'n', 'false']),
    );
    expect(__test.aliasesForChoice(profileTarget('state'), 'California')).toEqual(
      expect.arrayContaining(['california', 'ca']),
    );
    expect(__test.aliasesForChoice(profileTarget('degree'), "Bachelor's Degree")).toEqual(
      expect.arrayContaining(['bachelor', 'bachelors', 'bachelor s degree', 'bs', 'ba']),
    );
    expect(__test.aliasesForChoice(profileTarget('employmentType'), 'Full-time')).toEqual(
      expect.arrayContaining(['full time', 'fulltime', 'full time employment', 'permanent']),
    );
    expect(__test.aliasesForChoice(profileTarget('salaryPeriod'), 'year')).toEqual(
      expect.arrayContaining(['yearly', 'annual', 'per annum']),
    );
    expect(__test.aliasesForChoice(profileTarget('remotePreference'), 'On-site')).toEqual(
      expect.arrayContaining(['onsite', 'in office', 'in person']),
    );
    expect(__test.aliasesForChoice(profileTarget('howDidYouHear'), 'LinkedIn')).toEqual(
      expect.arrayContaining(['linkedin', 'linked in']),
    );
    expect(__test.aliasesForChoice(profileTarget('preferredLocations'), 'New York, Remote')).toEqual(
      expect.arrayContaining(['new york', 'remote']),
    );
  });
});

describe('fillFields - native controls', () => {
  function renderForm(): void {
    renderHtml(`
      <form>
        <label for="first">First name</label>
        <input id="first" type="text" />
        <label for="email">Email</label>
        <input id="email" type="email" />
        <label for="notes">Notes</label>
        <textarea id="notes" maxlength="12"></textarea>
        <label for="salary">Desired salary</label>
        <input id="salary" type="number" />
        <label for="start">Start date</label>
        <input id="start" type="date" />
        <label for="country">Country</label>
        <select id="country">
          <option value="">Select…</option>
          <option value="us">United States</option>
          <option value="ca">Canada</option>
        </select>
        <label for="relocate">I am willing to relocate</label>
        <input id="relocate" type="checkbox" />
        <label for="remote">Open to remote work</label>
        <input id="remote" type="checkbox" checked />
        <fieldset>
          <legend>Are you authorized to work?</legend>
          <label><input type="radio" name="auth" value="yes" /> Yes</label>
          <label><input type="radio" name="auth" value="no" checked /> No</label>
        </fieldset>
        <fieldset>
          <legend>Are you willing to work on-site?</legend>
          <label><input type="radio" name="onsite" value="y" /> Yes</label>
          <label><input type="radio" name="onsite" value="n" /> No</label>
        </fieldset>
        <label for="resume">Resume</label>
        <input id="resume" type="file" />
        <label for="ssn">Social Security Number</label>
        <input id="ssn" type="text" />
      </form>
    `);
  }

  it('fills text, textarea, number, date, select, checkbox and radio controls', async () => {
    renderForm();
    const state = scanDocument(document);
    const session = createFillSession();
    const first = fieldByLabel(state.fields, 'First name');
    const email = fieldByLabel(state.fields, 'Email');
    const notes = fieldByLabel(state.fields, 'Notes');
    const salary = fieldByLabel(state.fields, 'Desired salary');
    const start = fieldByLabel(state.fields, 'Start date');
    const country = fieldByLabel(state.fields, 'Country');
    const relocate = fieldByLabel(state.fields, 'I am willing to relocate');
    const remote = fieldByLabel(state.fields, 'Open to remote work');
    const authorized = fieldByLabel(state.fields, 'Are you authorized to work?');
    const onsite = fieldByLabel(state.fields, 'Are you willing to work on-site?');

    const instructions: FillInstruction[] = [
      { fieldId: first.id, target: profileTarget('firstName'), value: 'Alex' },
      { fieldId: email.id, target: profileTarget('email'), value: 'alex@example.com' },
      { fieldId: notes.id, target: profileTarget('additionalInfo'), value: 'Hello there, hiring team!' },
      { fieldId: salary.id, target: profileTarget('desiredSalary'), value: '120,000' },
      { fieldId: start.id, target: profileTarget('availableStartDate'), value: '01/2026' },
      { fieldId: country.id, target: profileTarget('country'), value: 'United States' },
      { fieldId: relocate.id, target: profileTarget('willingToRelocate'), value: 'yes' },
      { fieldId: remote.id, target: profileTarget('remotePreference'), value: 'yes' },
      { fieldId: authorized.id, target: profileTarget('authorizedToWork'), value: 'yes' },
      { fieldId: onsite.id, target: profileTarget('remotePreference'), value: 'On-site' },
    ];

    const response = await fillFields(session, state, instructions);
    const byId = new Map(response.results.map((result) => [result.fieldId, result]));

    expect(response.ok).toBe(true);
    expect(byId.get(first.id)?.status).toBe('filled');
    expect(byId.get(email.id)?.status).toBe('filled');
    expect(byId.get(notes.id)?.status).toBe('filled');
    expect(byId.get(salary.id)?.status).toBe('filled');
    expect(byId.get(start.id)?.status).toBe('filled');
    expect(byId.get(country.id)?.status).toBe('filled');
    expect(byId.get(relocate.id)?.status).toBe('filled');
    // Already ticked with the same answer: nothing to change.
    expect(byId.get(remote.id)?.status).toBe('already');
    expect(byId.get(authorized.id)?.status).toBe('filled');
    // "Are you willing to work on-site?" with On-site preference answers Yes.
    expect(byId.get(onsite.id)?.status).toBe('filled');
    expect(response.filledCount).toBe(9);
    expect(response.alreadyCount).toBe(1);
    expect(response.failedCount).toBe(0);

    const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
    expect((el('first') as HTMLInputElement).value).toBe('Alex');
    expect((el('email') as HTMLInputElement).value).toBe('alex@example.com');
    expect((el('notes') as HTMLTextAreaElement).value).toBe('Hello there,');
    expect((el('salary') as HTMLInputElement).value).toBe('120000');
    expect((el('start') as HTMLInputElement).value).toBe('2026-01-01');
    expect((el('country') as HTMLSelectElement).value).toBe('us');
    expect((el('relocate') as HTMLInputElement).checked).toBe(true);
    expect((el('remote') as HTMLInputElement).checked).toBe(true);
    expect((document.querySelector('input[name="auth"][value="yes"]') as HTMLInputElement).checked).toBe(true);
    expect((document.querySelector('input[name="auth"][value="no"]') as HTMLInputElement).checked).toBe(false);
    expect((document.querySelector('input[name="onsite"][value="y"]') as HTMLInputElement).checked).toBe(true);
    expect((document.querySelector('input[name="onsite"][value="n"]') as HTMLInputElement).checked).toBe(false);

    // Highlights mark the fields JobFill changed.
    expect((el('first') as HTMLInputElement).style.getPropertyValue('outline')).toContain('#0f9d76');
    expect((el('remote') as HTMLInputElement).style.getPropertyValue('outline')).toBe('');
  });

  it('dispatches input and change events that bubble for framework-controlled inputs', async () => {
    renderForm();
    const state = scanDocument(document);
    const session = createFillSession();
    const first = fieldByLabel(state.fields, 'First name');
    const country = fieldByLabel(state.fields, 'Country');
    const relocate = fieldByLabel(state.fields, 'I am willing to relocate');
    const log: string[] = [];
    const form = document.querySelector('form')!;
    form.addEventListener('input', (event) => {
      const target = event.target as HTMLInputElement;
      log.push(`input:${target.id}:${target.type === 'checkbox' ? target.checked : target.value}`);
    });
    form.addEventListener('change', (event) => {
      const target = event.target as HTMLInputElement;
      log.push(`change:${target.id}:${target.type === 'checkbox' ? target.checked : target.value}`);
    });

    await fillFields(session, state, [
      { fieldId: first.id, target: profileTarget('firstName'), value: 'Alex' },
      { fieldId: country.id, target: profileTarget('country'), value: 'United States' },
      { fieldId: relocate.id, target: profileTarget('willingToRelocate'), value: 'yes' },
    ]);

    expect(log).toContain('input:first:Alex');
    expect(log).toContain('change:first:Alex');
    expect(log).toContain('input:country:us');
    expect(log).toContain('change:country:us');
    expect(log).toContain('input:relocate:true');
    expect(log).toContain('change:relocate:true');
  });

  it('reports already-filled fields, skipped empties, invalid values and manual fields', async () => {
    renderForm();
    const state = scanDocument(document);
    const session = createFillSession();
    const first = fieldByLabel(state.fields, 'First name');
    const email = fieldByLabel(state.fields, 'Email');
    const start = fieldByLabel(state.fields, 'Start date');
    const resume = fieldByLabel(state.fields, 'Resume');
    const ssn = fieldByLabel(state.fields, 'Social Security Number');
    (document.getElementById('email') as HTMLInputElement).value = 'alex@example.com';

    const response = await fillFields(session, state, [
      { fieldId: email.id, target: profileTarget('email'), value: 'alex@example.com' },
      { fieldId: first.id, target: profileTarget('firstName'), value: '   ' },
      { fieldId: start.id, target: profileTarget('availableStartDate'), value: 'sometime soon' },
      { fieldId: resume.id, target: profileTarget('firstName'), value: 'resume.pdf' },
      { fieldId: ssn.id, target: profileTarget('firstName'), value: '123-45-6789' },
      { fieldId: 'missing', target: profileTarget('firstName'), value: 'Alex' },
    ]);
    const byId = new Map(response.results.map((result) => [result.fieldId, result]));

    expect(byId.get(email.id)).toMatchObject({ status: 'already' });
    expect(byId.get(first.id)).toMatchObject({ status: 'skipped', message: 'No saved value.' });
    expect(byId.get(start.id)?.status).toBe('failed');
    expect(byId.get(start.id)?.message).toContain('Could not fit');
    expect(byId.get(resume.id)).toMatchObject({
      status: 'skipped',
      message: 'This field needs to be completed manually.',
    });
    expect(byId.get(ssn.id)).toMatchObject({
      status: 'skipped',
      message: 'This field needs to be completed manually.',
    });
    expect(byId.get('missing')).toMatchObject({
      status: 'failed',
      message: 'Field is no longer on the page. Scan again.',
    });
    expect(response.filledCount).toBe(0);
    expect(response.alreadyCount).toBe(1);
    expect(response.failedCount).toBe(2);

    // Manual and sensitive fields are untouched.
    expect((document.getElementById('ssn') as HTMLInputElement).value).toBe('');
    // A failed field is highlighted amber for attention.
    expect((document.getElementById('start') as HTMLInputElement).style.getPropertyValue('outline')).toContain('#d97706');
  });

  it('fails when a checkbox value is not a yes/no answer', async () => {
    renderForm();
    const state = scanDocument(document);
    const session = createFillSession();
    const relocate = fieldByLabel(state.fields, 'I am willing to relocate');
    const response = await fillFields(session, state, [
      { fieldId: relocate.id, target: profileTarget('willingToRelocate'), value: 'maybe' },
    ]);
    expect(response.results[0]).toMatchObject({ status: 'failed' });
    expect(response.results[0]?.message).toContain('Yes or No');
  });

  it('fails select fields when no option matches the saved answer', async () => {
    renderForm();
    const state = scanDocument(document);
    const session = createFillSession();
    const country = fieldByLabel(state.fields, 'Country');
    const response = await fillFields(session, state, [
      { fieldId: country.id, target: profileTarget('country'), value: 'Atlantis' },
    ]);
    expect(response.results[0]).toMatchObject({ status: 'failed' });
    expect(response.results[0]?.message).toContain('No dropdown option matches');
    expect((document.getElementById('country') as HTMLSelectElement).value).toBe('');
  });

  it('detects when a page script reverts a filled value', async () => {
    renderForm();
    const state = scanDocument(document);
    const session = createFillSession();
    const first = fieldByLabel(state.fields, 'First name');
    const input = document.getElementById('first') as HTMLInputElement;
    // Simulate a controlled component that rejects external changes.
    input.addEventListener('input', () => {
      input.value = '';
    });

    const response = await fillFields(session, state, [
      { fieldId: first.id, target: profileTarget('firstName'), value: 'Alex' },
    ]);
    expect(response.results[0]).toMatchObject({ status: 'failed' });
    expect(response.results[0]?.message).toContain('did not keep');
    expect(response.failedCount).toBe(1);
    expect(input.style.getPropertyValue('outline')).toContain('#d97706');
  });

  it('restores every change on undo, newest first, and clears highlights', async () => {
    renderForm();
    const state = scanDocument(document);
    const session = createFillSession();
    const first = fieldByLabel(state.fields, 'First name');
    const notes = fieldByLabel(state.fields, 'Notes');
    const country = fieldByLabel(state.fields, 'Country');
    const relocate = fieldByLabel(state.fields, 'I am willing to relocate');
    const authorized = fieldByLabel(state.fields, 'Are you authorized to work?');

    (document.getElementById('first') as HTMLInputElement).value = 'Original';
    (document.getElementById('notes') as HTMLTextAreaElement).value = 'Old notes';
    (document.getElementById('country') as HTMLSelectElement).value = 'ca';

    const fill = await fillFields(session, state, [
      { fieldId: first.id, target: profileTarget('firstName'), value: 'Alex' },
      { fieldId: notes.id, target: profileTarget('additionalInfo'), value: 'New notes' },
      { fieldId: country.id, target: profileTarget('country'), value: 'United States' },
      { fieldId: relocate.id, target: profileTarget('willingToRelocate'), value: 'yes' },
      { fieldId: authorized.id, target: profileTarget('authorizedToWork'), value: 'yes' },
    ]);
    expect(fill.filledCount).toBe(5);
    expect(first.id).toBeTruthy();

    expect((document.getElementById('first') as HTMLInputElement).value).toBe('Alex');
    expect((document.getElementById('country') as HTMLSelectElement).value).toBe('us');
    expect((document.getElementById('relocate') as HTMLInputElement).checked).toBe(true);
    expect((document.querySelector('input[name="auth"][value="yes"]') as HTMLInputElement).checked).toBe(true);

    // A change the user makes after filling is newer than JobFill's record, so
    // undo should not overwrite it.
    expect((document.getElementById('notes') as HTMLTextAreaElement).value).toBe('New notes');

    const undo = undoAll(session);
    expect(undo.ok).toBe(true);
    expect(undo.restoredCount).toBe(5);

    expect((document.getElementById('first') as HTMLInputElement).value).toBe('Original');
    expect((document.getElementById('notes') as HTMLTextAreaElement).value).toBe('Old notes');
    expect((document.getElementById('country') as HTMLSelectElement).value).toBe('ca');
    expect((document.getElementById('relocate') as HTMLInputElement).checked).toBe(false);
    expect((document.querySelector('input[name="auth"][value="no"]') as HTMLInputElement).checked).toBe(true);
    expect((document.querySelector('input[name="auth"][value="yes"]') as HTMLInputElement).checked).toBe(false);

    // Highlights are removed again.
    expect((document.getElementById('first') as HTMLInputElement).style.getPropertyValue('outline')).toBe('');
    expect((document.getElementById('country') as HTMLSelectElement).style.getPropertyValue('outline')).toBe('');
    // A second undo has nothing left to restore.
    expect(undoAll(session).restoredCount).toBe(0);
  });

  it('round-trips exact option labels with punctuation and casing', async () => {
    renderHtml(`
      <form>
        <label for="degree">Degree</label>
        <select id="degree">
          <option value="">Choose</option>
          <option value="hs">High School Diploma</option>
          <option value="ba">Bachelor's Degree</option>
          <option value="ma">Master's Degree</option>
        </select>
        <fieldset>
          <legend>Preferred setup</legend>
          <label><input type="radio" name="setup" value="remote" /> Remote</label>
          <label><input type="radio" name="setup" value="hybrid" /> Hybrid</label>
          <label><input type="radio" name="setup" value="onsite" /> On-site</label>
        </fieldset>
      </form>
    `);
    const state = scanDocument(document);
    const session = createFillSession();
    const degree = fieldByLabel(state.fields, 'Degree');
    const setup = fieldByLabel(state.fields, 'Preferred setup');

    const response = await fillFields(session, state, [
      { fieldId: degree.id, target: profileTarget('degree'), value: "Bachelor's Degree" },
      { fieldId: setup.id, target: profileTarget('remotePreference'), value: 'Hybrid' },
    ]);
    expect(response.failedCount).toBe(0);
    expect((document.getElementById('degree') as HTMLSelectElement).value).toBe('ba');
    expect((document.querySelector('input[name="setup"][value="hybrid"]') as HTMLInputElement).checked).toBe(true);
  });
});
