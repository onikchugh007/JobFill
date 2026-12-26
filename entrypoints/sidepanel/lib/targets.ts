import { FIELD_DEFS, SECTION_META } from '@/lib/catalog';
import { resolveFieldValue, targetLabel } from '@/lib/profile';
import type { FieldKey, Profile, Target } from '@/lib/types';

export interface TargetOption {
  value: string;
  label: string;
}

export interface TargetOptionGroup {
  label: string;
  options: TargetOption[];
}

export function encodeTarget(target: Target | null): string {
  if (!target) return '';
  if (target.type === 'skip') return 'skip';
  if (target.type === 'profile') return `profile:${target.key}`;
  return `custom:${target.id}`;
}

export function decodeTarget(value: string): Target | null {
  if (!value) return null;
  if (value === 'skip') return { type: 'skip' };
  if (value.startsWith('profile:')) {
    const key = value.slice('profile:'.length);
    return key ? { type: 'profile', key: key as FieldKey } : null;
  }
  if (value.startsWith('custom:')) {
    const id = value.slice('custom:'.length);
    return id ? { type: 'custom', id } : null;
  }
  return null;
}

/** Saved profile values and custom answers that can be selected in the review list. */
export function getSavedTargetGroups(profile: Profile): TargetOptionGroup[] {
  const groups: TargetOptionGroup[] = [];
  for (const section of SECTION_META) {
    const options = FIELD_DEFS.filter(
      (def) => def.section === section.id && resolveFieldValue(profile, def.key) !== '',
    ).map((def) => ({ value: `profile:${def.key}`, label: def.label }));
    if (options.length > 0) groups.push({ label: section.title, options });
  }
  const custom = profile.customAnswers
    .filter((answer) => answer.question.trim() !== '' && answer.answer.trim() !== '')
    .map((answer) => ({ value: `custom:${answer.id}`, label: answer.question.trim() }));
  if (custom.length > 0) groups.push({ label: 'Custom answers', options: custom });
  return groups;
}

/** Label for a target that is selected but no longer has a saved value. */
export function missingTargetLabel(profile: Profile, target: Target): string {
  return `${targetLabel(profile, target)} — no saved value`;
}
