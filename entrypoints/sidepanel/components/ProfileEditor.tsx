import { Check, ChevronDown, CircleAlert, Plus, ShieldCheck, Trash, TriangleExclamationPoint } from 'lucide-react';
import { mergeAnswers } from '@/lib/memory';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  PROFILE_EDITOR_SECTIONS,
  generateCustomAnswerId,
  getProfileCompletion,
  type EditorField,
  type EditorSection,
} from '@/lib/profile';
import { isEmail, isUrl, truncate } from '@/lib/text';
import type { Profile, ProfileKey } from '@/lib/types';

interface ProfileEditorProps {
  profile: Profile;
  onChange: (next: Profile) => void;
  saveState: 'idle' | 'saving' | 'saved';
}

const SECTION_ICON_LABEL: Record<string, string> = {
  basics: 'Me',
  address: 'Addr',
  links: 'Link',
  work: 'Work',
  preferences: 'Prefs',
  education: 'Edu',
  experience: 'Exp',
  skills: 'Skill',
  additional: 'Note',
};

function fieldWarning(field: EditorField, value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (field.type === 'email' && !isEmail(trimmed)) return 'That does not look like an email address.';
  if (field.type === 'url' && !isUrl(trimmed)) return 'Include the full link, starting with https://';
  return '';
}

function fieldFilled(field: EditorField, profile: Profile): boolean {
  return String(profile[field.key] ?? '').trim() !== '';
}

function sectionFilledCount(section: EditorSection, profile: Profile): number {
  return section.fields.filter((field) => fieldFilled(field, profile)).length;
}

function FieldControl({
  field,
  value,
  onChange,
}: {
  field: EditorField;
  value: string;
  onChange: (value: string) => void;
}): ReactNode {
  const listId = field.datalist ? `profile-list-${field.key}` : undefined;

  if (field.type === 'textarea') {
    return (
      <textarea
        id={`profile-${field.key}`}
        className="input textarea"
        rows={3}
        value={value}
        placeholder={field.placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }

  if (field.type === 'select') {
    return (
      <select
        id={`profile-${field.key}`}
        className="select"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {(field.options ?? []).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  }

  return (
    <>
      <input
        id={`profile-${field.key}`}
        className="input"
        type={field.type === 'date' ? 'date' : field.type}
        value={value}
        placeholder={field.placeholder}
        list={listId}
        inputMode={field.inputMode}
        autoComplete="off"
        spellCheck={field.type === 'text' && field.key !== 'email' ? true : false}
        onChange={(event) => onChange(event.target.value)}
      />
      {field.datalist && listId ? (
        <datalist id={listId}>
          {field.datalist.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>
      ) : null}
    </>
  );
}

export function ProfileEditor({ profile, onChange, saveState }: ProfileEditorProps): ReactNode {
  const [openSections, setOpenSections] = useState<Set<string>>(() => {
    const initial = new Set<string>(['basics']);
    if (profile.customAnswers.length > 0) initial.add('custom');
    return initial;
  });
  useEffect(() => {
    if (profile.customAnswers.length) setOpenSections(prev=>new Set(prev).add('custom'));
  },[profile.customAnswers.length]);
  const upload = useRef<HTMLInputElement>(null);
  const latest=useRef(profile);
  latest.current=profile;
  const [importStatus,setImportStatus]=useState('');
  async function importAnswers(file:File) {
    try {
      if (file.size>2000000) throw new Error('Choose an answers file smaller than 2 MB.');
      const data=JSON.parse(await file.text());
      const current=latest.current;
      const next=mergeAnswers(current,data,generateCustomAnswerId);
      const count=next.customAnswers.length-current.customAnswers.length;
      if (count) { onChange(next); openCustom(); }
      setImportStatus(count ? 'Added '+count+' answers. Existing entries were kept.' : 'No new questions found.');
    } catch (error) {
      setImportStatus(error instanceof SyntaxError ? 'Invalid JSON.' : String(error));
    }
  }
  const completion = getProfileCompletion(profile);
  const validCustomCount = profile.customAnswers.filter(
    (answer) => answer.question.trim() !== '' && answer.answer.trim() !== '',
  ).length;

  const toggleSection = (id: string): void => {
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const setProfileValue = (key: ProfileKey, value: string): void => {
    onChange({ ...profile, [key]: value });
  };

  const openCustom = (): void => {
    setOpenSections((prev) => new Set(prev).add('custom'));
  };

  const addAnswer = (): void => {
    if (profile.customAnswers.length >= 250) return;
    openCustom();
    onChange({
      ...profile,
      customAnswers: [
        ...profile.customAnswers,
        { id: generateCustomAnswerId(), question: '', answer: '' },
      ],
    });
  };

  const updateAnswer = (id: string, patch: Partial<{ question: string; answer: string }>): void => {
    onChange({
      ...profile,
      customAnswers: profile.customAnswers.map((answer) =>
        answer.id === id ? { ...answer, ...patch } : answer,
      ),
    });
  };

  const removeAnswer = (id: string): void => {
    onChange({
      ...profile,
      customAnswers: profile.customAnswers.filter((answer) => answer.id !== id),
    });
  };

  return (
    <div className="profile-root">
      <div id="profile-learning" />
      <div>
        <input ref={upload} type="file" hidden accept=".json" onChange={e=>{
          const file=e.target.files?.[0];
          e.target.value='';
          if (file) void importAnswers(file);
        }}/>
        <button className="memory-link" type="button" onClick={()=>upload.current?.click()}>Import answers only</button>
        {importStatus && <div role="status">{importStatus}</div>}
      </div>
      <div className="card completion-card">
        <div className="completion-top">
          <span className="completion-title">Profile completeness</span>
          <span className="completion-pct">{completion.percent}%</span>
        </div>
        <div
          className="progress"
          role="progressbar"
          aria-label="Profile completeness"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={completion.percent}
        >
          <div className="progress-bar" style={{ width: `${completion.percent}%` }} />
        </div>
        <div className="completion-foot">
          <span>
            {completion.filled} of {completion.total} key details filled
          </span>
          <span className={`save-state ${saveState === 'saved' ? 'saved' : saveState === 'saving' ? 'saving' : ''}`}>
            {saveState === 'saved' ? (
              <>
                <Check size={12} strokeWidth={2.6} /> Saved locally
              </>
            ) : saveState === 'saving' ? (
              'Saving…'
            ) : (
              'Stored only in this browser'
            )}
          </span>
        </div>
      </div>

      <div className="notice notice-info">
        <ShieldCheck className="notice-icon" size={15} aria-hidden="true" />
        <div>
          Your profile is saved locally. AI generation shares only the previewed data with your chosen provider.
          JobFill never fills passwords, payment details, government IDs or one-time codes.
        </div>
      </div>

      {PROFILE_EDITOR_SECTIONS.map((section) => {
        const isOpen = openSections.has(section.id);
        const filled = sectionFilledCount(section, profile);
        const total = section.fields.length;
        const isComplete = filled === total;
        return (
          <section key={section.id} className={`section ${isOpen ? 'section-open' : ''}`}>
            <button
              type="button"
              className="section-head"
              aria-expanded={isOpen}
              aria-controls={`section-body-${section.id}`}
              onClick={() => toggleSection(section.id)}
            >
              <span className="section-icon" aria-hidden="true">
                {SECTION_ICON_LABEL[section.id] ?? '•'}
              </span>
              <span className="section-heading">
                <span className="section-title">{section.title}</span>
                <span className="section-blurb">{section.blurb}</span>
              </span>
              <span className={`section-count ${isComplete ? 'complete' : ''}`}>
                {filled}/{total}
              </span>
              <ChevronDown
                className={`section-chevron ${isOpen ? 'section-chevron-open' : ''}`}
                size={16}
                aria-hidden="true"
              />
            </button>
            {isOpen ? (
              <div className="section-body" id={`section-body-${section.id}`}>
                <div className="fields-grid">
                  {section.fields.map((field) => {
                    const value = String(profile[field.key] ?? '');
                    const warning = fieldWarning(field, value);
                    const fullWidth = !field.half || field.type === 'textarea';
                    return (
                      <div key={field.key} className={`field ${fullWidth ? 'span-2' : ''}`}>
                        <label className="form-label" htmlFor={`profile-${field.key}`}>
                          <span>
                            {field.label}
                            {field.optional ? <span className="optional-tag"> · optional</span> : null}
                          </span>
                        </label>
                        <FieldControl
                          field={field}
                          value={value}
                          onChange={(next) => setProfileValue(field.key, next)}
                        />
                        {field.hint && !warning ? <div className="field-hint">{field.hint}</div> : null}
                        {warning ? (
                          <div className="field-warning" role="status">
                            <TriangleExclamationPoint size={12} aria-hidden="true" />
                            <span>{warning}</span>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </section>
        );
      })}

      <section className={`section ${openSections.has('custom') ? 'section-open' : ''}`}>
        <button
          type="button"
          className="section-head"
          aria-expanded={openSections.has('custom')}
          aria-controls="section-body-custom"
          onClick={() => toggleSection('custom')}
        >
          <span className="section-icon" aria-hidden="true">
            Ans
          </span>
          <span className="section-heading">
            <span className="section-title">Custom answers</span>
            <span className="section-blurb">Answers learned on forms and added by you</span>
          </span>
          <span className={`section-count ${validCustomCount > 0 ? 'complete' : ''}`}>
            {validCustomCount}
          </span>
          <ChevronDown
            className={`section-chevron ${openSections.has('custom') ? 'section-chevron-open' : ''}`}
            size={16}
            aria-hidden="true"
          />
        </button>
        {openSections.has('custom') ? (
          <div className="section-body" id="section-body-custom">
            <p className="section-help">
              Add an answer for questions that are not covered above, such as “Why do you want to work here?”.
              In <strong>Question keywords</strong>, list the words that appear in the question, separated by
              commas. When a field label contains one of them and the relevant custom-answers setting is on,
              JobFill suggests your answer in the Fill tab for you to confirm.
            </p>

            {profile.customAnswers.length === 0 ? (
              <div className="empty-inline">
                <CircleAlert size={15} aria-hidden="true" />
                <span>No custom answers yet. You can add up to 250.</span>
              </div>
            ) : null}

            {profile.customAnswers.map((answer, index) => (
              <div key={answer.id} className="custom-card">
                <div className="custom-head">
                  <span className="custom-title">Answer {index + 1}</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    aria-label={`Delete custom answer ${index + 1}`}
                    title="Delete this answer"
                    onClick={() => removeAnswer(answer.id)}
                  >
                    <Trash size={14} />
                  </button>
                </div>
                <div className="field">
                  <label className="form-label" htmlFor={`custom-q-${answer.id}`}>
                    <span>{answer.exact ? 'Remembered question · exact match' : 'Question keywords'}</span>
                  </label>
                  <input
                    id={`custom-q-${answer.id}`}
                    className="input"
                    type="text"
                    value={answer.question}
                    placeholder="e.g. why do you want to work, cover letter"
                    onChange={(event) => updateAnswer(answer.id, { question: event.target.value })}
                  />
                </div>
                <div className="field">
                  <label className="form-label" htmlFor={`custom-a-${answer.id}`}>
                    <span>Your answer</span>
                  </label>
                  <textarea
                    id={`custom-a-${answer.id}`}
                    className="input textarea"
                    rows={3}
                    value={answer.answer}
                    placeholder="The answer JobFill should suggest"
                    onChange={(event) => updateAnswer(answer.id, { answer: event.target.value })}
                  />
                </div>
              </div>
            ))}

            <button
              type="button"
              className="btn btn-secondary btn-block"
              onClick={addAnswer}
              disabled={profile.customAnswers.length >= 250}
            >
              <Plus size={14} /> Add custom answer
            </button>
            <p className="section-help muted">
              Match preview: {profile.customAnswers.length === 0
                ? 'add keywords above to see them here.'
                : truncate(
                    profile.customAnswers
                      .filter((answer) => answer.question.trim())
                      .map((answer) => answer.question.trim())
                      .join(' · '),
                    160,
                  ) || 'add keywords above to see them here.'}
            </p>
          </div>
        ) : null}
      </section>
    </div>
  );
}
