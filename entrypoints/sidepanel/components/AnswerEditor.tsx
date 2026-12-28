import { BookmarkPlus, BookmarkCheck } from 'lucide-react';
import { useState } from 'react';
import { sendToFrame } from '@/lib/chrome';
import { questionKey } from '@/lib/memory';
import type { Profile, ScannedField } from '@/lib/types';

interface Props {
  field: ScannedField;
  tabId: number;
  frameId: number;
  url: string;
  profile: Profile;
  disabled: boolean;
  onSave: (answer: string, id?: string) => void;
}

export function AnswerEditor({ field, tabId, frameId, url, profile, disabled, onSave }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [warning, setWarning] = useState('');
  const existing = profile.customAnswers.find(a => a.exact && questionKey(a.question) === questionKey(field.label));

  async function open() {
    setReading(true);
    setWarning('');
    try {
      const result = await sendToFrame<{ ok: boolean; value: string }>(tabId, frameId, {
        type: 'JOBFILL_READ', fieldId: field.id, label: field.label, url,
      });
      if (!result?.ok) throw new Error();
      setDraft(result.value || existing?.answer || '');
    } catch {
      setWarning('Could not read this field. Type an answer here or scan again.');
      setDraft(existing?.answer || '');
    } finally {
      setReading(false);
    }
  }

  if (!existing && profile.customAnswers.length >= 250) return <small>Remove a custom answer in Profile to save another.</small>;
  if (draft === null) return (
    <button className="memory-link" type="button" disabled={disabled || reading} onClick={open}>
      {existing ? <BookmarkCheck size={14} /> : <BookmarkPlus size={14} />}
      {reading ? 'Reading…' : existing ? 'Edit remembered answer' : 'Remember answer'}
    </button>
  );

  return (
    <div className="memory-editor">
      <strong>Reuse on other applications</strong>
      <span>Stored in this browser for the same question. Leave company-specific answers unsaved.</span>
      {warning && <span role="alert">{warning}</span>}
      <textarea className="input" aria-label={'Answer for ' + field.label} rows={3}
        placeholder="Type your answer…" value={draft} maxLength={4000}
        onChange={event => setDraft(event.target.value)} />
      {draft.length > 4000 && <span>Shorten to 4,000 characters.</span>}
      <div>
        <button type="button" className="btn btn-primary btn-sm"
          disabled={disabled || !draft.trim() || draft.length > 4000}
          onClick={() => { onSave(draft.trim(), existing?.id); setDraft(null); }}>
          {existing ? 'Update answer' : 'Save answer'}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDraft(null)}>Cancel</button>
      </div>
    </div>
  );
}
