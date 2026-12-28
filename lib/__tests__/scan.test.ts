// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import { scanDocument, selectedChoices } from '../dom/scan';
import { installLayoutStubs, renderHtml } from './dom-helpers';

beforeAll(() => {
  installLayoutStubs();
});

describe('scanDocument - native inputs', () => {
  it('reads labels, fallbacks, autocomplete hints and skips non-fillable inputs', () => {
    renderHtml(`
      <form>
        <label for="first">First Name *</label>
        <input id="first" name="firstName" placeholder="Alex" autocomplete="given-name" required />
        <label>Email Address <input type="email" name="email" /></label>
        <span id="phone-label">Mobile Phone</span>
        <input type="tel" name="phone" aria-labelledby="phone-label" />
        <input name="website" placeholder="Portfolio URL" aria-label="Your website" />
        <textarea name="skills" aria-label="Key skills"></textarea>
        <select name="country" aria-label="Country">
          <option value="">Select…</option>
          <option value="US">United States</option>
        </select>
        <input type="hidden" name="csrf" value="token" />
        <input type="password" name="password" />
        <input type="text" name="disabledField" disabled aria-label="Disabled" />
        <input type="text" name="readonlyField" readonly aria-label="Read only" />
        <input type="text" name="hiddenOne" aria-label="Hidden by style" style="display:none" />
        <input type="text" name="ariaHidden" aria-label="Aria hidden" aria-hidden="true" />
        <input type="text" name="firstNameOnly" id="firstNameOnly" />
        <button type="submit">Submit</button>
      </form>
    `);
    const { fields } = scanDocument(document);

    expect(fields.map((field) => field.label)).toEqual([
      'First Name',
      'Email Address',
      'Mobile Phone',
      'Your website',
      'Key skills',
      'Country',
      'First Name Only',
    ]);

    const first = fields[0]!;
    expect(first).toMatchObject({
      kind: 'text',
      inputType: 'text',
      label: 'First Name',
      placeholder: 'Alex',
      name: 'firstName',
      idAttr: 'first',
      autocomplete: 'given-name',
      required: true,
      sensitive: false,
    });
    expect(first.manualReason).toBeUndefined();

    const email = fields[1]!;
    expect(email).toMatchObject({ kind: 'text', inputType: 'email', label: 'Email Address' });

    const website = fields[3]!;
    expect(website).toMatchObject({ label: 'Your website', placeholder: 'Portfolio URL' });

    const skills = fields[4]!;
    expect(skills).toMatchObject({ kind: 'textarea', inputType: 'textarea', label: 'Key skills' });

    const country = fields[5]!;
    expect(country.kind).toBe('select');
    expect(country.inputType).toBe('select');
    expect(country.options).toEqual([
      { text: 'Select…', value: '', checked: true },
      { text: 'United States', value: 'US', checked: false },
    ]);
    expect(country.currentValue).toBe('');
    // No label/placeholder/id hints: falls back to a humanized name attribute.
    expect(fields[6]!.label).toBe('First Name Only');
  });

  it('captures placeholders, current values and form section context', () => {
    renderHtml(`
      <form>
        <h3>Work Experience</h3>
        <label for="company">Company</label>
        <input id="company" name="companyName" autocomplete="organization" />
        <fieldset>
          <legend>Education</legend>
          <label for="eduStart">Start date</label>
          <input id="eduStart" name="eduStart" placeholder="MM/YYYY" />
        </fieldset>
        <label for="multi">Languages</label>
        <select id="multi" multiple>
          <option selected>English</option>
          <option>Spanish</option>
        </select>
        <label for="notes">Message to the hiring manager</label>
        <textarea id="notes" maxlength="500">Existing text</textarea>
      </form>
    `);
    const { fields, elements } = scanDocument(document);
    const byLabel = new Map(fields.map((field) => [field.label, field]));

    const company = byLabel.get('Company')!;
    expect(company.context).toContain('Work Experience');
    expect(company.autocomplete).toBe('organization');
    expect(company.placeholder).toBe('');

    const eduStart = byLabel.get('Start date')!;
    expect(eduStart.context).toContain('Education');
    expect(eduStart.placeholder).toBe('MM/YYYY');

    const multi = byLabel.get('Languages')!;
    expect(multi.kind).toBe('custom');
    expect(multi.inputType).toBe('select-multiple');
    expect(multi.manualReason).toBe('Multi-select — choose manually');
    expect(multi.options.map((option) => option.checked)).toEqual([true, false]);

    const notes = byLabel.get('Message to the hiring manager')!;
    expect(notes).toMatchObject({ kind: 'textarea', currentValue: 'Existing text' });

    // The element map round-trips to the live controls.
    expect(elements.get(company.id)).toBe(document.getElementById('company'));
    expect(elements.get(notes.id)).toBe(document.getElementById('notes'));
  });
});

describe('scanDocument - radios and checkboxes', () => {
  it('groups radios by name into one field with an accessible question label', () => {
    renderHtml(`
      <form>
        <fieldset>
          <legend>Are you authorized to work? *</legend>
          <label><input type="radio" name="auth" value="yes" /> Yes</label>
          <label><input type="radio" name="auth" value="no" checked /> No</label>
        </fieldset>
        <label><input type="checkbox" name="relocate" /> I am willing to relocate</label>
        <label for="remote">Open to remote work</label>
        <input id="remote" type="checkbox" name="remote" checked />
      </form>
    `);
    const { fields, elements } = scanDocument(document);

    expect(fields.map((field) => field.label)).toEqual([
      'Are you authorized to work?',
      'I am willing to relocate',
      'Open to remote work',
    ]);

    const auth = fields[0]!;
    expect(auth).toMatchObject({
      kind: 'radio',
      inputType: 'radio',
      label: 'Are you authorized to work?',
      name: 'auth',
      required: false,
      currentValue: 'No',
    });
    expect(auth.options).toEqual([
      { text: 'Yes', value: 'yes', checked: false },
      { text: 'No', value: 'no', checked: true },
    ]);
    expect(Array.isArray(elements.get(auth.id))).toBe(true);
    expect(elements.get(auth.id)).toHaveLength(2);

    const relocate = fields[1]!;
    expect(relocate).toMatchObject({
      kind: 'checkbox',
      inputType: 'checkbox',
      label: 'I am willing to relocate',
      currentValue: '',
      required: false,
    });
    expect(relocate.options).toEqual([{ text: 'I am willing to relocate', value: 'on', checked: false }]);

    const remote = fields[2]!;
    expect(remote).toMatchObject({ kind: 'checkbox', label: 'Open to remote work', currentValue: 'on' });
    expect(remote.options[0]?.checked).toBe(true);
  });

  it('uses a radiogroup aria-label when there is no fieldset legend', () => {
    renderHtml(`
      <div role="radiogroup" aria-label="Will you need visa sponsorship?">
        <label><input type="radio" name="sponsor" value="y" /> Yes</label>
        <label><input type="radio" name="sponsor" value="n" /> No</label>
      </div>
    `);
    const [field] = scanDocument(document).fields;
    expect(field).toMatchObject({ kind: 'radio', label: 'Will you need visa sponsorship?' });
  });
});

describe('scanDocument - manual and sensitive fields', () => {
  it('flags file uploads and sensitive questions, but leaves ordinary questions alone', () => {
    renderHtml(`
      <form>
        <label for="resume">Resume/CV</label>
        <input id="resume" type="file" name="resume" required />
        <label for="ssn">Social Security Number</label>
        <input id="ssn" type="text" name="ssn" />
        <label for="dob">Date of Birth</label>
        <input id="dob" type="text" name="dob" />
        <label for="gender">Gender</label>
        <select id="gender" name="gender">
          <option value="">Select</option>
          <option value="f">Female</option>
        </select>
        <label for="clearance">Do you have a security clearance?</label>
        <input id="clearance" type="text" />
        <label for="card">Credit card number</label>
        <input id="card" type="text" inputmode="numeric" />
        <label for="letter">Cover letter</label>
        <textarea id="letter"></textarea>
      </form>
    `);
    const { fields } = scanDocument(document);
    const byLabel = new Map(fields.map((field) => [field.label, field]));

    const resume = byLabel.get('Resume/CV')!;
    expect(resume.kind).toBe('file');
    expect(resume.inputType).toBe('file');
    expect(resume.manualReason).toBe('Upload manually');
    expect(resume.required).toBe(true);
    expect(resume.sensitive).toBe(false);

    for (const label of ['Social Security Number', 'Date of Birth', 'Gender', 'Credit card number']) {
      const field = byLabel.get(label)!;
      expect(field.sensitive, label).toBe(true);
      expect(field.manualReason, label).toBeTruthy();
    }

    const clearance = byLabel.get('Do you have a security clearance?')!;
    expect(clearance.sensitive).toBe(false);
    expect(clearance.manualReason).toBeUndefined();

    const letter = byLabel.get('Cover letter')!;
    expect(letter).toMatchObject({ kind: 'textarea', sensitive: false });
    expect(letter.manualReason).toBeUndefined();
  });
});

describe('scanDocument - custom widgets', () => {
  it('lists custom dropdowns and rich-text editors for manual entry only', () => {
    renderHtml(`
      <div>
        <label id="combo-label">How did you hear about us?</label>
        <div role="combobox" aria-labelledby="combo-label" aria-required="true"><span>Select one</span></div>
        <div role="combobox" aria-label="Location">
          <input type="text" aria-label="City" />
        </div>
        <div contenteditable="true" aria-label="Cover letter" role="textbox">Write here</div>
        <div contenteditable="true"><span contenteditable="true">Nested editor</span></div>
      </div>
    `);
    const { fields } = scanDocument(document);
    const byLabel = new Map(fields.map((field) => [field.label, field]));

    // Four entries: two custom dropdowns, the native input inside the second
    // one, and one editable region (the nested editable is not listed twice).
    expect(fields.map((field) => field.label)).toEqual([
      'How did you hear about us?',
      'City',
      'Cover letter',
      'Rich text field',
    ]);

    const combo = byLabel.get('How did you hear about us?')!;
    expect(combo).toMatchObject({
      kind: 'custom',
      inputType: 'combobox',
      required: true,
      manualReason: 'Custom dropdown — choose manually',
    });

    // The native input inside the second combobox is scanned as a normal text field.
    const city = byLabel.get('City')!;
    expect(city).toMatchObject({ kind: 'text', inputType: 'text' });
    expect(city.manualReason).toBeUndefined();

    // The outer contenteditable is listed once; the nested editable is skipped.
    const editor = byLabel.get('Cover letter')!;
    expect(editor).toMatchObject({
      kind: 'custom',
      inputType: 'contenteditable',
      manualReason: 'Rich text editor — fill manually',
    });

    const unnamed = byLabel.get('Rich text field')!;
    expect(unnamed).toMatchObject({
      kind: 'custom',
      inputType: 'contenteditable',
      manualReason: 'Rich text editor — fill manually',
    });
  });
});

describe('scanDocument - document order', () => {
  it('returns fields in the order they appear on the page', () => {
    renderHtml(`
      <form>
        <label for="a">First name</label>
        <input id="a" />
        <label><input type="radio" name="r" value="y" /> Yes</label>
        <label><input type="radio" name="r" value="n" /> No</label>
        <label for="b">Last name</label>
        <input id="b" />
        <label for="c">Email</label>
        <input id="c" type="email" />
      </form>
    `);
    const labels = scanDocument(document).fields.map((field) => field.label);
    // The two radios with the same name are grouped into one field placed where
    // the group first appears ("R" comes from the radio name).
    expect(labels).toEqual(['First name', 'R', 'Last name', 'Email']);
  });
});

it('uses adjacent prompts ahead of generic placeholders and protects Indian IDs and OTPs', () => {
  renderHtml('<label>CGPA</label><div><input placeholder="Enter here"></div><label>Aadhaar number<input></label><label>OTP<input></label>');
  const { fields } = scanDocument(document);
  expect(fields[0]!.label).toBe('CGPA');
  expect(fields.map(f => f.sensitive)).toEqual([false,true,true]);
});

it('does not propagate privacy warnings from an application heading', async () => {
  const {reusable} = await import('../memory');
  renderHtml(`<form aria-label="Job application including gender, race and disability">
    <label>Full name<input></label><label>Expected CTC<input></label>
    <label>Visa sponsorship<select><option>Yes</option></select></label>
    <label>Describe your strengths<textarea></textarea></label></form>`);
  const {fields}=scanDocument(document);
  expect(fields).toHaveLength(4);
  for (const field of fields) {
    expect(field.context).toContain('gender');
    expect(field.sensitive).toBe(false);
    expect(reusable(field)).toBe(true);
  }
});

it('permits local personal answers when enabled while excluding credentials and payment data', async () => {
  const {questionFor}=await import('../ai');
  const {reusable}=await import('../memory');
  renderHtml('<label>Gender<input></label><label>Date of birth<input type="date"></label><label>One-time code<input value="123456"></label><input autocomplete="cc-number">');
  const {fields}=scanDocument(document,true);
  expect(fields.map(reusable)).toEqual([true,true,false,false]);
  expect(fields.map(field=>questionFor(field.id,field))).toEqual([null,null,null,null]);
  expect(fields[2]?.currentValue).toBe('');
});

describe('visible application choices',()=>{
  it('reads the selected labels for an application with dependent questions',()=>{
    renderHtml(`<div id="source">How did you hear about us? *</div>
      <div role="combobox" aria-labelledby="source" aria-expanded="false"><button>Clear</button>Social Media</div>
      <div role="radiogroup" aria-label="Social Media">
        <span role="radio" aria-checked="false">Discord</span>
        <span role="radio" aria-checked="true">Example Network</span>
      </div>
      <label>Have you worked for Example Corp? *</label>
      <div class="select-control"><span class="singleValue">No</span><input role="combobox" aria-expanded="false"></div>`);
    expect(selectedChoices(document).map(f=>[f.label,f.currentValue])).toEqual([
      ['Social Media','Example Network'],['How did you hear about us?','Social Media'],
      ['Have you worked for Example Corp?','No'],
    ]);
  });
  it('does not capture search text, placeholders, or protected answers',()=>{
    renderHtml(`<input role="combobox" aria-label="Location" value="search">
      <div role="combobox" aria-label="City">Select one</div>
      <div role="combobox" aria-label="Password">hidden</div>
      <div role="combobox" aria-label="Gender">Prefer not to say</div>`);
    expect(selectedChoices(document)).toEqual([]);
    expect(selectedChoices(document,true).map(f=>f.label)).toEqual(['Gender']);
  });
  it('limits automatic learning to the edited choice',()=>{
    renderHtml('<label>Source<select><option value="1">Website</option></select></label><label>Country<select id="country"><option value="in">India</option></select></label>');
    expect(selectedChoices(document,false,document.getElementById('country')!).map(f=>f.currentValue)).toEqual(['India']);
  });
});
