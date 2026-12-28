import { MountainSnow, LoaderCircle, Moon, Sun } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { applicationPage } from '@/lib/memory';
import { getActiveTab } from '@/lib/chrome';
import { hasAnyProfileData } from '@/lib/profile';
import {
  loadAll,
  parseImport,
  resetAllData,
  saveAll,
  saveProfile,
  saveSettings,
  saveSiteRules,
} from '@/lib/storage';
import { applyTheme, DEFAULT_THEME, loadTheme, saveTheme, type Theme } from '@/lib/theme';
import type { Profile, Settings as SettingsType, SiteRules, StoredData } from '@/lib/types';
import { FillPanel } from './components/FillPanel';
import { ProfileEditor } from './components/ProfileEditor';
import { SettingsPanel } from './components/SettingsPanel';
import { Toast, type ToastMessage, type ToastTone } from './components/ui';

type Tab = 'profile' | 'fill' | 'settings';
type SaveState = 'idle' | 'saving' | 'saved';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'profile', label: 'Profile' },
  { id: 'fill', label: 'Fill' },
  { id: 'settings', label: 'Settings' },
];

export function App(): ReactNode {
  const [data, setData] = useState<StoredData | null>(null);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState<Tab>('fill');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [profileSaveState, setProfileSaveState] = useState<SaveState>('idle');
  const [fillSessionKey, setFillSessionKey] = useState(0);
  const [theme, setTheme] = useState<Theme>(DEFAULT_THEME);

  const dataRef = useRef<StoredData | null>(null);
  const themeRef = useRef<Theme>(DEFAULT_THEME);
  const toastIdRef = useRef(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const profileSaveSeqRef = useRef(0);

  const dismissToast = useCallback((): void => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback((message: string, tone: ToastTone = 'success'): void => {
    toastIdRef.current += 1;
    setToast({ id: toastIdRef.current, message, tone });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(
      () => {
        toastTimerRef.current = null;
        setToast(null);
      },
      tone === 'error' ? 7000 : 4800,
    );
  }, []);

  const applyData = useCallback((next: StoredData): void => {
    dataRef.current = next;
    setData(next);
  }, []);

  const load = useCallback(async (): Promise<void> => {
    setLoadError('');
    try {
      const [all, storedTheme] = await Promise.all([loadAll(), loadTheme()]);
      themeRef.current = storedTheme;
      applyTheme(storedTheme);
      setTheme(storedTheme);
      const tab = await getActiveTab().catch(()=>null);
      applyData(all);
      setTab(hasAnyProfileData(all.profile) || (tab && applicationPage(tab.url,tab.title)) ? 'fill' : 'profile');
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Unknown storage error');
    }
  }, [applyData]);

  const changeTheme = useCallback(
    (next: Theme): void => {
      if (themeRef.current === next) return;
      themeRef.current = next;
      applyTheme(next);
      setTheme(next);
      void saveTheme(next).catch(() => {
        showToast('Could not save the theme choice. It will apply until you close the panel.', 'error');
      });
    },
    [showToast],
  );

  useEffect(() => {
    void load();
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [load]);

  const updateProfile = useCallback(
    (next: Profile): void => {
      const prev = dataRef.current;
      if (!prev) return;
      applyData({ ...prev, profile: next });
      const seq = (profileSaveSeqRef.current += 1);
      setProfileSaveState('saving');
      void saveProfile(next)
        .then(() => {
          if (seq === profileSaveSeqRef.current) setProfileSaveState('saved');
        })
        .catch(() => {
          if (seq === profileSaveSeqRef.current) setProfileSaveState('idle');
          showToast('Could not save your profile. Browser storage may be full.', 'error');
        });
    },
    [applyData, showToast],
  );

  const updateSettings = useCallback(
    (next: SettingsType): void => {
      const prev = dataRef.current;
      if (!prev) return;
      applyData({ ...prev, settings: next });
      void saveSettings(next).catch(() => {
        showToast('Could not save that setting. Please try again.', 'error');
      });
    },
    [applyData, showToast],
  );

  const updateSiteRules = useCallback(
    (next: SiteRules): void => {
      const prev = dataRef.current;
      if (!prev) return;
      applyData({ ...prev, siteRules: next });
      void saveSiteRules(next).catch(() => {
        showToast('Could not save that field choice for this site.', 'error');
      });
    },
    [applyData, showToast],
  );

  const handleClearRules = useCallback((): void => {
    const prev = dataRef.current;
    if (!prev) return;
    updateSiteRules({});
    setFillSessionKey((key) => key + 1);
    showToast('Remembered field choices cleared.', 'success');
  }, [showToast, updateSiteRules]);

  const handleExport = useCallback((): void => {
    const current = dataRef.current;
    if (!current) return;
    try {
      const payload = JSON.stringify(
        {
          app: 'JobFill',
          exportedAt: new Date().toISOString(),
          version: 1,
          profile: current.profile,
          settings: current.settings,
          siteRules: current.siteRules,
        },
        null,
        2,
      );
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const date = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `jobfill-backup-${date}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      showToast('Backup downloaded. Keep the file private — it contains your profile.', 'success');
    } catch {
      showToast('Could not create the backup file.', 'error');
    }
  }, [showToast]);

  const handleImportFile = useCallback(
    async (file: File): Promise<void> => {
      let summary;
      try {
        const text = await file.text();
        summary = parseImport(text);
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'That backup file could not be read.', 'error');
        return;
      }
      const confirmed = window.confirm(
        'Import this JobFill backup? It will replace your current profile, settings and remembered site choices.',
      );
      if (!confirmed) return;
      try {
        await saveAll(summary);
        profileSaveSeqRef.current += 1;
        applyData(summary);
        setProfileSaveState('saved');
        setFillSessionKey((key) => key + 1);
        showToast('Backup imported. Your profile, settings and site choices were replaced.', 'success');
      } catch {
        showToast('Could not save the imported backup to browser storage.', 'error');
      }
    },
    [applyData, showToast],
  );

  const handleResetAll = useCallback(async (): Promise<void> => {
    try {
      const fresh = await resetAllData();
      for (const key of Object.keys(localStorage)) if (key.startsWith('jobfill.model.')) localStorage.removeItem(key);
      profileSaveSeqRef.current += 1;
      applyData(fresh);
      setProfileSaveState('idle');
      setFillSessionKey((key) => key + 1);
      showToast('All JobFill data was erased from this browser.', 'success');
    } catch {
      showToast('Could not erase your data. Please try again.', 'error');
    }
  }, [applyData, showToast]);

  if (!data) {
    return (
      <div className="loading">
        {loadError ? (
          <div className="loading-box">
            <div className="brand-mark" aria-hidden="true">
              <MountainSnow size={23}/>
            </div>
            <div className="empty-title">JobFill could not open its local storage</div>
            <div className="empty-text">{loadError}</div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void load()}>
              Try again
            </button>
          </div>
        ) : (
          <div className="loading-box">
            <div className="brand-mark" aria-hidden="true">
              <MountainSnow size={23}/>
            </div>
            <LoaderCircle className="spin" size={18} aria-hidden="true" />
            <span>Opening JobFill…</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="masthead">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <MountainSnow size={23}/>
            </div>
            <div className="brand-text">
              <div className="brand-name">
                JobFill<span className="brand-dot">.</span>
              </div>
              <div className="brand-tag" title="Application assistant — you review every value and submit yourself">
                Application assistant
              </div>
            </div>
          </div>
          <div className="theme-toggle" role="group" aria-label="Color theme">
            <button
              type="button"
              className={`theme-opt ${theme === 'light' ? 'active' : ''}`}
              aria-pressed={theme === 'light'}
              aria-label="Light theme"
              title="Light theme"
              onClick={() => changeTheme('light')}
            >
              <Sun size={13} strokeWidth={2.2} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`theme-opt ${theme === 'dark' ? 'active' : ''}`}
              aria-pressed={theme === 'dark'}
              aria-label="Dark theme"
              title="Dark theme"
              onClick={() => changeTheme('dark')}
            >
              <Moon size={13} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
        </div>
        <nav className="tabs" role="tablist" aria-label="JobFill sections">
          {TABS.map(({ id, label }, index) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              className={`tab-btn ${tab === id ? 'active' : ''}`}
              onClick={() => setTab(id)}
            >
              <span className="tab-no" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="app-main">
        <section
          role="tabpanel"
          id="panel-profile"
          aria-labelledby="tab-profile"
          className="tab-panel"
          hidden={tab !== 'profile'}
        >
          <ProfileEditor profile={data.profile} onChange={updateProfile} saveState={profileSaveState} />
        </section>

        <section
          role="tabpanel"
          id="panel-fill"
          aria-labelledby="tab-fill"
          className="tab-panel tab-panel-fill"
          hidden={tab !== 'fill'}
        >
          <FillPanel
            onProfileChange={updateProfile}
            key={fillSessionKey}
            active={tab === 'fill'}
            profileOpen={tab === 'profile'}
            profile={data.profile}
            settings={data.settings}
            siteRules={data.siteRules}
            onRulesChange={updateSiteRules}
            showToast={showToast}
          />
        </section>

        <section
          role="tabpanel"
          id="panel-settings"
          aria-labelledby="tab-settings"
          className="tab-panel"
          hidden={tab !== 'settings'}
        >
          <SettingsPanel
            active={tab === 'settings'}
            settings={data.settings}
            onSettingsChange={updateSettings}
            siteRules={data.siteRules}
            onClearRules={handleClearRules}
            onExport={handleExport}
            onImportFile={handleImportFile}
            onResetAll={handleResetAll}
            showToast={showToast}
          />
        </section>
      </main>

      {toast ? <Toast toast={toast} onDismiss={dismissToast} /> : null}
    </div>
  );
}
