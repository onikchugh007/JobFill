import { describe, expect, it } from 'vitest';
import {
  decodeTarget,
  encodeTarget,
  getSavedTargetGroups,
  missingTargetLabel,
} from '../../entrypoints/sidepanel/lib/targets';
import { createEmptyProfile } from '../profile';
import type { Profile, Target } from '../types';

describe('targets encode/decode', () => {
  it('round-trips every target kind', () => {
    const targets: Target[] = [
      { type: 'skip' },
      { type: 'profile', key: 'firstName' },
      { type: 'profile', key: 'fullName' },
      { type: 'custom', id: 'c-1' },
    ];
    for (const target of targets) {
      expect(decodeTarget(encodeTarget(target))).toEqual(target);
    }
  });

  it('encodes null/invalid values safely', () => {
    expect(encodeTarget(null)).toBe('');
    expect(decodeTarget('')).toBeNull();
    expect(decodeTarget('unknown')).toBeNull();
    expect(decodeTarget('profile:')).toBeNull();
    expect(decodeTarget('custom:')).toBeNull();
  });
});

describe('getSavedTargetGroups', () => {
  it('lists only saved profile values and complete custom answers, grouped by section', () => {
    const profile: Profile = {
      ...createEmptyProfile(),
      firstName: 'Alex',
      lastName: 'Morgan',
      email: 'alex@example.com',
      skills: 'TypeScript',
      customAnswers: [
        { id: 'c1', question: 'security clearance', answer: 'Active' },
        { id: 'c2', question: 'no answer yet', answer: '' },
        { id: 'c3', question: '', answer: 'orphan' },
      ],
    };
    const groups = getSavedTargetGroups(profile);
    const byLabel = new Map(groups.map((group) => [group.label, group.options]));

    expect(groups.map((group) => group.label)).toEqual(['Basics', 'Skills', 'Custom answers']);
    expect(byLabel.get('Basics')).toEqual(
      expect.arrayContaining([
        { value: 'profile:firstName', label: 'First name' },
        { value: 'profile:lastName', label: 'Last name' },
        { value: 'profile:email', label: 'Email address' },
        { value: 'profile:fullName', label: 'Full name' },
      ]),
    );
    expect(byLabel.get('Skills')).toEqual([{ value: 'profile:skills', label: 'Skills' }]);
    expect(byLabel.get('Custom answers')).toEqual([{ value: 'custom:c1', label: 'security clearance' }]);
    expect(groups.flatMap((group) => group.options).some((option) => option.value === 'custom:c2')).toBe(false);
  });

  it('returns no groups for an empty profile', () => {
    expect(getSavedTargetGroups(createEmptyProfile())).toEqual([]);
  });
});

describe('missingTargetLabel', () => {
  it('explains that the selected target has no saved value', () => {
    const profile: Profile = {
      ...createEmptyProfile(),
      customAnswers: [{ id: 'c1', question: 'security clearance', answer: 'Active' }],
    };
    expect(missingTargetLabel(profile, { type: 'profile', key: 'githubUrl' })).toBe(
      'GitHub URL — no saved value',
    );
    expect(missingTargetLabel(profile, { type: 'custom', id: 'c1' })).toBe(
      'Custom: security clearance — no saved value',
    );
    expect(missingTargetLabel(profile, { type: 'skip' })).toBe('Do not fill — no saved value');
  });
});
