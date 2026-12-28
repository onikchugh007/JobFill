import {
  CircleCheck,
  Download,
  Globe,
  HardDrive,
  Lock,
  ShieldCheck,
  Trash,
  TriangleExclamationPoint,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  hasAllSitesPermission,
  removeAllSitesPermission,
  requestAllSitesPermission,
} from '@/lib/chrome';
import type { Settings, SiteRules } from '@/lib/types';
import { Toggle, type ToastTone } from './ui';

interface SettingsPanelProps {
  active: boolean;
  settings: Settings;
  onSettingsChange: (next: Settings) => void;
  siteRules: SiteRules;
  onClearRules: () => void;
  onExport: () => void;
  onImportFile: (file: File) => Promise<void> | void;
  onResetAll: () => Promise<void> | void;
  showToast: (message: string, tone?: ToastTone) => void;
}

interface ToggleSetting {
  key: keyof Settings;
  title: string;
  description: string;
}

const AUTOFILL_TOGGLES: ToggleSetting[] = [
  {
    key: 'fillWorkEligibility',
    title: 'Work eligibility & availability',
    description: 'Authorized to work, visa sponsorship, willingness to relocate, start date and notice period.',
  },
  {
    key: 'fillPreferences',
    title: 'Job preferences',
    description: 'Employment type, work style (remote / hybrid / on-site), preferred locations and “how did you hear about us”.',
  },
  {
    key: 'fillSalary',
    title: 'Salary details',
    description: 'Desired salary, currency and pay period.',
  },
  {
    key: 'fillCustomAnswers',
    title: 'Custom answers',
    description: 'Your own saved answers, suggested only when the question keywords match a field label.',
  },
];

const BEHAVIOR_TOGGLES: ToggleSetting[] = [
  {
    key: 'allowPersonal',
    title: 'Personal questions',
    description: 'Learn and reuse your own answers for birth date, gender and demographic questions. Saved locally, included in backups and excluded from AI drafts.',
  },
  {
    key: 'autoLearn',
    title: 'Learn and fill automatically',
    description: 'On recognized applications, learn completed edits and reuse them on the next form while Fill is open. Manage answers in Profile.',
  },
  {
    key: 'rememberCorrections',
    title: 'Remember my corrections',
    description: 'When you remap or skip a field on a site, reuse that choice next time you apply there.',
  },
  {
    key: 'autoRescan',
    title: 'Rescan when the page changes',
    description: 'Look for new fields automatically on multi-step forms. Turn off to rescan with the button only.',
  },
];

export function SettingsPanel({
  active,
  settings,
  onSettingsChange,
  siteRules,
  onClearRules,
  onExport,
  onImportFile,
  onResetAll,
  showToast,
}: SettingsPanelProps): ReactNode {
  const [hasAllSites, setHasAllSites] = useState<boolean | null>(null);
  const [permissionBusy, setPermissionBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    void hasAllSitesPermission().then((granted) => {
      if (!cancelled) setHasAllSites(granted);
    });
    return () => {
      cancelled = true;
    };
  }, [active]);

  const toggleSetting = (key: keyof Settings, value: boolean): void => {
    onSettingsChange({ ...settings, [key]: value });
  };

  const grantAccess = async (): Promise<void> => {
    setPermissionBusy(true);
    let granted = false;
    try {
      granted = await requestAllSitesPermission();
    } catch {
      granted = false;
    }
    setPermissionBusy(false);
    setHasAllSites(granted);
    showToast(
      granted
        ? 'Access allowed on all sites, including embedded application forms.'
        : 'Permission was not granted. JobFill still works on tabs you open it from.',
      granted ? 'success' : 'info',
    );
  };

  const removeAccess = async (): Promise<void> => {
    setPermissionBusy(true);
    try {
      await removeAllSitesPermission();
    } catch {
      // Ignore: permission may not have been granted.
    }
    setPermissionBusy(false);
    setHasAllSites(false);
    showToast('All-sites access removed. JobFill still works on tabs you open it from.', 'info');
  };

  const handleFile = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    await onImportFile(file);
  };

  const siteCount = Object.keys(siteRules).length;
  const ruleCount = Object.values(siteRules).reduce((sum, rules) => sum + Object.keys(rules).length, 0);

  const confirmClearRules = (): void => {
    if (siteCount === 0) return;
    const ok = window.confirm(
      `Clear all ${ruleCount} remembered field choice${ruleCount === 1 ? '' : 's'} on ${siteCount} site${siteCount === 1 ? '' : 's'}? JobFill will go back to automatic matching there.`,
    );
    if (ok) onClearRules();
  };

  const confirmReset = (): void => {
    const ok = window.confirm(
      'Erase your JobFill profile, settings and remembered choices from this browser? This cannot be undone. Export a backup first if you want to keep them.',
    );
    if (ok) void onResetAll();
  };

  return (
    <div className="settings-root">
      <div className="settings-group-title">What JobFill may fill</div>
      <div className="card">
        {AUTOFILL_TOGGLES.map((item) => (
          <div key={item.key} className="setting-row">
            <div className="setting-text">
              <div className="setting-title">{item.title}</div>
              <div className="setting-desc">{item.description}</div>
            </div>
            <Toggle
              checked={settings[item.key]}
              onChange={(next) => toggleSetting(item.key, next)}
              label={item.title}
            />
          </div>
        ))}
      </div>

      <div className="settings-group-title">Behavior</div>
      <div className="card">
        {BEHAVIOR_TOGGLES.map((item) => (
          <div key={item.key} className="setting-row">
            <div className="setting-text">
              <div className="setting-title">{item.title}</div>
              <div className="setting-desc">{item.description}</div>
            </div>
            <Toggle
              checked={settings[item.key]}
              onChange={(next) => toggleSetting(item.key, next)}
              label={item.title}
            />
          </div>
        ))}
      </div>

      <div className="settings-group-title">Site access</div>
      <div className="card stack">
        <div className="access-head">
          <span className={`access-icon ${hasAllSites ? 'access-icon-on' : ''}`} aria-hidden="true">
            {hasAllSites ? <Globe size={17} /> : <Lock size={16} />}
          </span>
          <div className="setting-text">
            <div className="setting-title">
              {hasAllSites === null
                ? 'Checking permission…'
                : hasAllSites
                  ? 'Allowed on all sites'
                  : 'On-demand access only'}
            </div>
            <div className="setting-desc">
              {hasAllSites
                ? 'JobFill can scan pages automatically when you switch tabs and can reach application forms embedded in iframes from other domains.'
                : 'JobFill can only read the tab where you opened it from the toolbar icon. That is enough for most applications on the main page.'}
            </div>
          </div>
        </div>
        {hasAllSites ? (
          <button
            type="button"
            className="btn btn-secondary btn-block"
            onClick={() => void removeAccess()}
            disabled={permissionBusy || hasAllSites === null}
          >
            Remove all-sites access
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => void grantAccess()}
            disabled={permissionBusy || hasAllSites === null}
          >
            <Globe size={14} aria-hidden="true" /> Allow on all sites
          </button>
        )}
        <p className="section-help muted">
          The minimal permission is <strong>activeTab</strong>: Chrome grants access to a tab only when you click the
          JobFill icon. Allowing all sites is optional and only adds automatic scanning and iframe support.
        </p>
      </div>

      <div className="settings-group-title">Remembered field choices</div>
      <div className="card stack">
        <div className="setting-row setting-row-tight">
          <div className="setting-text">
            <div className="setting-title">
              {ruleCount === 0
                ? 'No remembered choices'
                : `${ruleCount} remembered choice${ruleCount === 1 ? '' : 's'} on ${siteCount} site${siteCount === 1 ? '' : 's'}`}
            </div>
            <div className="setting-desc">
              {settings.rememberCorrections
                ? 'When you remap or skip a field in the Fill tab, JobFill stores that choice for this site only.'
                : '“Remember my corrections” is off, so new corrections are not saved.'}
            </div>
          </div>
          {ruleCount > 0 ? (
            <button type="button" className="btn btn-danger btn-sm" onClick={confirmClearRules}>
              <Trash size={13} aria-hidden="true" /> Clear
            </button>
          ) : null}
        </div>
        {siteCount > 0 ? (
          <div className="rule-hosts">
            {Object.entries(siteRules)
              .sort(([a], [b]) => a.localeCompare(b))
              .slice(0, 12)
              .map(([host, rules]) => (
                <span key={host} className="rule-host" title={`${Object.keys(rules).length} remembered field(s)`}>
                  {host} <span className="rule-host-count">{Object.keys(rules).length}</span>
                </span>
              ))}
            {siteCount > 12 ? <span className="small muted">+{siteCount - 12} more</span> : null}
          </div>
        ) : null}
      </div>

      <div className="settings-group-title">Backup &amp; data</div>
      <div className="card stack">
        <div className="btn-row">
          <button type="button" className="btn btn-secondary" onClick={onExport}>
            <Download size={14} aria-hidden="true" /> Export backup
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => fileInputRef.current?.click()}>
            <Upload size={14} aria-hidden="true" /> Import backup
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => void handleFile(event)}
          />
        </div>
        <p className="section-help muted">
          A backup is a JSON file with your profile, settings and remembered choices. It is not encrypted, so keep it
          somewhere private. Importing replaces everything currently saved in JobFill.
        </p>
        <button type="button" className="btn btn-danger btn-block" onClick={confirmReset}>
          <Trash size={14} aria-hidden="true" /> Erase all JobFill data
        </button>
      </div>

      <div className="settings-group-title">Privacy &amp; safety</div>
      <div className="card stack">
        <div className="privacy-row">
          <ShieldCheck size={15} aria-hidden="true" />
          <div>
            <div className="setting-title">Never filled automatically</div>
            <ul className="never-list">
              <li>Passwords, one-time codes and login fields</li>
              <li>Social Security, national ID, passport or driver&apos;s licence numbers</li>
              <li>Credit card, bank account and payment details</li>
              <li>File uploads (resume, cover letter) and custom dropdowns — these are flagged for you to complete by hand</li>
            </ul>
          </div>
        </div>
        <div className="privacy-row">
          <HardDrive size={15} aria-hidden="true" />
          <div>
            <div className="setting-title">Local storage & optional AI</div>
            <div className="setting-desc">
              AI generation shares the previewed details with your chosen provider. Your profile lives in Chrome&apos;s local extension storage until
              you erase it. JobFill never clicks Submit — you review every value on the page and submit yourself.
            </div>
          </div>
        </div>
        <div className="privacy-row">
          <CircleCheck size={15} aria-hidden="true" />
          <div>
            <div className="setting-title">JobFill 0.4.1</div>
            <div className="setting-desc">Works on any website; nothing is hardcoded to a particular job board.</div>
          </div>
        </div>
        <div className="notice notice-warning notice-tight">
          <TriangleExclamationPoint className="notice-icon" size={14} aria-hidden="true" />
          <div>
            Always double-check the filled form before submitting. JobFill can miss a field or pick the wrong option on
            unfamiliar forms.
          </div>
        </div>
      </div>
    </div>
  );
}
