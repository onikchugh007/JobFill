import { createPortal } from 'react-dom';
import { browser } from 'wxt/browser';
import {
  Check,
  CircleCheck,
  CircleQuestionMark,
  CircleX,
  Eye,
  Globe,
  Info,
  LoaderCircle,
  Lock,
  ScanSearch,
  ShieldCheck,
  TriangleExclamationPoint,
  Undo2,
  WandSparkles,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  collectScan,
  sendToFrame,
  fillFrame,
  getActiveTab,
  hasAllSitesPermission,
  isRestrictedPage,
  requestAllSitesPermission,
  undoFrame,
} from '@/lib/chrome';
import { isAutofillableField, matchFields, ruleKeyForField } from '@/lib/matcher';
import { AiPanel } from './AiPanel';
import { AnswerEditor } from './AnswerEditor';
import { canRemember, categoryEnabled, applicationFields, applicationPage, questionKey, reusable } from '@/lib/memory';
import { generateCustomAnswerId, getHostKey, getTargetValue, targetLabel } from '@/lib/profile';
import { truncate } from '@/lib/text';
import type {
  FieldMatch,
  FillInstruction,
  FillStatus,
  MatchSource,
  PageChangedMessage,
  Profile,
  ScanResponse,
  ScannedField,
  Settings,
  SiteRules,
  Target,
} from '@/lib/types';
import {
  decodeTarget,
  encodeTarget,
  getSavedTargetGroups,
  missingTargetLabel,
  type TargetOptionGroup,
} from '../lib/targets';
import type { ToastTone } from './ui';

interface FillPanelProps {
  active: boolean;
  profileOpen: boolean;
  profile: Profile;
  settings: Settings;
  siteRules: SiteRules;
  onProfileChange: (next: Profile) => void;
  onRulesChange: (next: SiteRules) => void;
  showToast: (message: string, tone?: ToastTone) => void;
}

type ScanPhase = 'idle' | 'scanning' | 'done' | 'error';
type Filter = 'all' | 'selected' | 'review' | 'manual';

interface PageContext {
  tabId: number;
  windowId: number;
  url: string;
  title: string;
  host: string;
  supported: boolean;
  allSites: boolean;
}

interface ReviewItem {
  key: string;
  frameId: number;
  frameHost: string;
  frameUrl: string;
  field: ScannedField;
  autoMatch: FieldMatch | null;
  target: Target | null;
  include: boolean;
  overridden: boolean;
  source: MatchSource | null;
  status?: FillStatus;
  message?: string;
}

interface ItemOverride {
  target: Target | null;
  include: boolean;
}

interface ScanInfo {
  at: number;
  frameCount: number;
  pageHost: string;
  pageTitle: string;
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

function kindLabel(field: ScannedField): string {
  switch (field.kind) {
    case 'select':
      return 'Dropdown';
    case 'radio':
      return 'Radio group';
    case 'checkbox':
      return 'Checkbox';
    case 'textarea':
      return 'Long answer';
    case 'file':
      return 'File upload';
    case 'custom':
      return field.inputType === 'combobox' ? 'Custom dropdown' : 'Rich text';
    default: {
      const type = field.inputType || 'text';
      if (type === 'email') return 'Email';
      if (type === 'tel') return 'Phone';
      if (type === 'url') return 'URL';
      if (type === 'number') return 'Number';
      if (type === 'date' || type === 'month') return 'Date';
      return type === 'text' ? 'Text' : type;
    }
  }
}

function resolveItemValue(item: ReviewItem, profile: Profile): { raw: string; display: string } | null {
  if (!item.target || item.target.type === 'skip') return null;
  return getTargetValue(profile, item.target);
}

function isFillable(item: ReviewItem, profile: Profile): boolean {
  return isAutofillableField(item.field) && resolveItemValue(item, profile) !== null;
}

function needsAttention(item: ReviewItem, profile: Profile): boolean {
  if (!isAutofillableField(item.field)) return false;
  if (item.status === 'failed') return true;
  if (!item.target) return true;
  if (item.target.type === 'skip') return false;
  if (getTargetValue(profile, item.target) === null) return true;
  return !item.overridden && item.autoMatch?.confidence === 'low';
}

function matchesFilter(item: ReviewItem, filter: Filter, profile: Profile): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'manual':
      return !isAutofillableField(item.field);
    case 'selected':
      return item.include && isFillable(item, profile);
    case 'review':
      return needsAttention(item, profile);
    default:
      return true;
  }
}

function buildReviewItems(
  responses: Array<{ frameId: number; response: ScanResponse }>,
  profile: Profile,
  settings: Settings,
  siteRules: SiteRules,
  overrides: Map<string, ItemOverride>,
): ReviewItem[] {
  const items: ReviewItem[] = [];
  for (const { frameId, response } of responses) {
    const matches = matchFields(response.fields, profile, settings, siteRules, response.host);
    const matchById = new Map(matches.map((match) => [match.fieldId, match]));
    for (const field of response.fields) {
      const key = `${frameId}:${field.id}`;
      const autoMatch = matchById.get(field.id) ?? null;
      if (!isAutofillableField(field)) {
        items.push({
          key,
          frameId,
          frameHost: response.host,
          frameUrl: response.url,
          field,
          autoMatch: null,
          target: null,
          include: false,
          overridden: false,
          source: null,
        });
        continue;
      }

      let target: Target | null = autoMatch?.target ?? null;
      let include = autoMatch?.selectedByDefault === true && target !== null && target.type !== 'skip';
      let overridden = false;
      let source: MatchSource | null = autoMatch?.source ?? null;

      const override = overrides.get(`${frameId}|${ruleKeyForField(field)}`);
      if (override) {
        target = override.target;
        include = override.include;
        overridden = true;
        source = null;
      }

      if (target && target.type !== 'skip' && getTargetValue(profile, target) === null) {
        include = false;
      }

      items.push({
        key,
        frameId,
        frameHost: response.host,
        frameUrl: response.url,
        field,
        autoMatch,
        target,
        include,
        overridden,
        source,
      });
    }
  }
  return items;
}

function describeScanError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  if (/cannot be scripted|cannot access|permission|not allowed|missing host/i.test(raw)) {
    return 'JobFill does not have permission to read this page. Open JobFill from the toolbar icon on this tab, or allow access on all sites in Settings.';
  }
  if (/no tab with id|frame.*removed|receiving end does not exist/i.test(raw)) {
    return 'The page changed while scanning. Reload the page and try again.';
  }
  return `JobFill could not scan this page${raw ? `: ${truncate(raw, 140)}` : '.'}`;
}

// ---------------------------------------------------------------------------
// Small presentational components
// ---------------------------------------------------------------------------

function MatchBadge({ item, profile }: { item: ReviewItem; profile: Profile }): ReactNode {
  if (!isAutofillableField(item.field)) {
    return (
      <span className="badge badge-neutral">
        <Lock size={9} /> Manual
      </span>
    );
  }
  if (!item.target) return <span className="badge badge-low">Needs a match</span>;
  if (item.target.type === 'skip') return <span className="badge badge-neutral">Do not fill</span>;
  if (getTargetValue(profile, item.target) === null) return <span className="badge badge-low">Missing value</span>;
  if (item.overridden || !item.autoMatch) return <span className="badge badge-violet">Your choice</span>;
  if (item.autoMatch.source === 'rule') return <span className="badge badge-violet">Remembered</span>;
  if (item.autoMatch.confidence === 'high') return <span className="badge badge-high">High match</span>;
  if (item.autoMatch.confidence === 'medium') return <span className="badge badge-medium">Medium match</span>;
  return <span className="badge badge-low">Low confidence</span>;
}

function ResultNote({ item }: { item: ReviewItem }): ReactNode {
  if (!item.status) return null;
  const Icon =
    item.status === 'filled'
      ? CircleCheck
      : item.status === 'already'
        ? Check
        : item.status === 'failed'
          ? TriangleExclamationPoint
          : CircleX;
  const text =
    item.status === 'filled'
      ? 'Filled on the page'
      : item.status === 'already'
        ? 'Already had this value'
        : item.status === 'failed'
          ? item.message || 'Could not fill this field — check it by hand.'
          : item.message || 'Skipped';
  return (
    <div className={`fill-result fill-result-${item.status}`}>
      <Icon size={13} aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}

function ValuePreview({ item, profile }: { item: ReviewItem; profile: Profile }): ReactNode {
  if (!isAutofillableField(item.field)) return null;
  if (!item.target) {
    return (
      <div className="value-chip empty">
        <CircleQuestionMark size={13} className="value-icon" aria-hidden="true" />
        <span>No match yet. Choose a saved field or leave blank.</span>
      </div>
    );
  }
  if (item.target.type === 'skip') {
    return <div className="value-chip empty"><span>Left untouched — do not fill this field.</span></div>;
  }
  const resolved = getTargetValue(profile, item.target);
  if (!resolved) {
    return (
      <div className="value-chip missing">
        <TriangleExclamationPoint size={13} className="value-icon" aria-hidden="true" />
        <span>No saved value yet. Add it in the Profile tab, then scan again.</span>
      </div>
    );
  }
  return (
    <div className="value-chip" title={resolved.raw}>
      <Eye size={13} className="value-icon" aria-hidden="true" />
      <span>{truncate(resolved.display.replace(/\s+/g, ' '), 160)}</span>
    </div>
  );
}

function TargetSelect({
  item,
  profile,
  groups,
  disabled,
  onChange,
}: {
  item: ReviewItem;
  profile: Profile;
  groups: TargetOptionGroup[];
  disabled: boolean;
  onChange: (encoded: string) => void;
}): ReactNode {
  const encoded = encodeTarget(item.target);
  const target = item.target;
  const isMissing =
    target !== null &&
    target.type !== 'skip' &&
    (target.type === 'custom' && !profile.customAnswers.some((answer) => answer.id === target.id) ||
      getTargetValue(profile, target) === null);
  const listed = groups.some((group) => group.options.some((option) => option.value === encoded));

  return (
    <select
      className="select target-select"
      value={encoded}
      disabled={disabled}
      aria-label={`Fill ${item.field.label} with`}
      onChange={(event) => onChange(event.target.value)}
    >
      {target === null ? (
        <option value="" disabled>
          Choose a saved field…
        </option>
      ) : null}
      <option value="skip">Do not fill</option>
      {groups.map((group) => (
        <optgroup key={group.label} label={group.label}>
          {group.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </optgroup>
      ))}
      {isMissing && !listed && target ? (
        <optgroup label="Not saved">
          <option value={encoded}>{missingTargetLabel(profile, target)}</option>
        </optgroup>
      ) : null}
    </select>
  );
}

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

export function FillPanel({
  active,
  profileOpen,
  profile,
  settings,
  siteRules,
  onProfileChange,
  onRulesChange,
  showToast,
}: FillPanelProps): ReactNode {
  const [context, setContext] = useState<PageContext | null>(null);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [scanPhase, setScanPhase] = useState<ScanPhase>('idle');
  const [scanError, setScanError] = useState('');
  const [scanInfo, setScanInfo] = useState<ScanInfo | null>(null);
  const [filling, setFilling] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [undoFrames, setUndoFrames] = useState<number[]>([]);
  const [pageChanged, setPageChanged] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');

  const activeRef = useRef(active);
  const learningRef = useRef(active || profileOpen);
  const contextRef = useRef<PageContext | null>(null);
  const itemsRef = useRef<ReviewItem[]>([]);
  const profileRef = useRef(profile);
  const settingsRef = useRef(settings);
  const rulesRef = useRef(siteRules);
  const overridesRef = useRef<Map<string, ItemOverride>>(new Map());
  const [connection,setConnection] = useState('');
  const [recover,setRecover] = useState<ScannedField[]>([]);
  const [lastLearned, setLastLearned] = useState('');
  const [manualApplication, setManualApplication] = useState(false);
  const handled = useRef(new Set<string>());
  const editVersions = useRef(new Map<string,number>());
  const scanIdRef = useRef(0);
  const scanPhaseRef = useRef<ScanPhase>('idle');
  const lastScanRef = useRef<Array<{ frameId: number; response: ScanResponse }>>([]);
  const hasAttemptedScanRef = useRef(false);
  const fillingRef = useRef(false);
  const autoRescanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);
  useEffect(() => {
    if (settingsRef.current.allowPersonal !== settings.allowPersonal) hasAttemptedScanRef.current = false;
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    rulesRef.current = siteRules;
  }, [siteRules]);

  const commitItems = useCallback((next: ReviewItem[]): void => {
    itemsRef.current = next;
    setItems(next);
  }, []);

  const setPhase = useCallback((phase: ScanPhase): void => {
    scanPhaseRef.current = phase;
    setScanPhase(phase);
  }, []);

  /** Reads the active tab and resets per-page review state when the tab or URL changed. */
  const syncContext = useCallback(async (): Promise<{ ctx: PageContext | null; changed: boolean }> => {
    let tab: Awaited<ReturnType<typeof getActiveTab>> = null;
    try {
      tab = await getActiveTab();
    } catch {
      tab = null;
    }
    const allSites = await hasAllSitesPermission();
    const prev = contextRef.current;

    const resetPageState = (): void => {
      scanIdRef.current += 1;
      overridesRef.current = new Map();
      setManualApplication(false);
      setLastLearned('');
      setRecover([]);
      setConnection('');
      handled.current.clear();
      editVersions.current.clear();
      lastScanRef.current = [];
      commitItems([]);
      hasAttemptedScanRef.current = false;
      setPhase('idle');
      setScanError('');
      setScanInfo(null);
      setFilter('all');
      setPageChanged(false);
      setUndoFrames([]);
    };

    if (!tab) {
      contextRef.current = null;
      setContext(null);
      if (prev) resetPageState();
      return { ctx: null, changed: prev !== null };
    }

    let host = '';
    try {
      host = tab.url ? new URL(tab.url).hostname : '';
    } catch {
      host = '';
    }
    const supported = /^https?:\/\//i.test(tab.url) && !isRestrictedPage(tab.url);
    const next: PageContext = {
      tabId: tab.id,
      windowId: tab.windowId,
      url: tab.url,
      title: tab.title,
      host,
      supported,
      allSites,
    };
    const changed = !prev || prev.tabId !== next.tabId || prev.url !== next.url;
    contextRef.current = next;
    setContext(next);
    if (changed) resetPageState();
    return { ctx: next, changed };
  }, [commitItems, setPhase]);

  const performScan = useCallback(async (ctx: PageContext, silent = false): Promise<void> => {
    if (!ctx.supported) {
      if (!silent) setScanError('This page cannot be scanned.');
      return;
    }
    hasAttemptedScanRef.current = true;
    const requestId = ++scanIdRef.current;
    setPhase('scanning');
    setScanError('');
    try {
      const { responses } = await collectScan(ctx.tabId, ctx.allSites, settingsRef.current.allowPersonal);
      if (requestId !== scanIdRef.current) return;
      const valid = responses.filter((entry) => entry.response && entry.response.ok);
      lastScanRef.current = [];
      if (valid.length === 0) {
        commitItems([]);
        setScanInfo(null);
        setPhase('error');
        setScanError(
          'JobFill could not reach this page. Reload it and try again. If the application form is inside an embedded frame, allow JobFill on all sites in Settings.',
        );
        return;
      }
      lastScanRef.current = valid;
      const nextItems = buildReviewItems(
        valid,
        profileRef.current,
        settingsRef.current,
        rulesRef.current,
        overridesRef.current,
      );
      if (ctx.url.startsWith('https://') && applicationFields(nextItems.filter(i=>i.frameId===0).map(i=>i.field))) {
        setManualApplication(true);
      }
      commitItems(nextItems);
      const main = valid.find((entry) => entry.frameId === 0) ?? valid[0];
      setScanInfo({
        at: Date.now(),
        frameCount: valid.length,
        pageHost: main?.response.host || ctx.host,
        pageTitle: main?.response.title || ctx.title,
      });
      setPageChanged(false);
      setPhase('done');
    } catch (error) {
      if (requestId !== scanIdRef.current) return;
      setPhase('error');
      setScanError(describeScanError(error));
    }
  }, [commitItems, setPhase]);

  const scanNow = useCallback(async (): Promise<void> => {
    if (scanPhaseRef.current === 'scanning' || fillingRef.current) return;
    const { ctx } = await syncContext();
    if (!ctx) {
      showToast('Open a browser tab first.', 'info');
      return;
    }
    if (!ctx.supported) {
      setScanError('');
      return;
    }
    await performScan(ctx, false);
  }, [performScan, showToast, syncContext]);

  const grantAllSites = useCallback(async (): Promise<void> => {
    let granted = false;
    try {
      granted = await requestAllSitesPermission();
    } catch {
      granted = false;
    }
    const { ctx } = await syncContext();
    if (granted) {
      showToast('Access allowed on all sites, including embedded application forms.', 'success');
      if (ctx?.supported) await performScan(ctx, true);
    } else {
      showToast('Permission was not granted. You can still scan the tab this panel was opened from.', 'info');
    }
  }, [performScan, showToast, syncContext]);

  // When the Fill tab becomes visible, refresh the page context and auto-scan once
  // for a new tab or URL. Coming back to an already-scanned page keeps the review.
  useEffect(() => {
    activeRef.current = active;
    learningRef.current = active || profileOpen;
    if (!learningRef.current) return;
    let cancelled = false;
    void (async () => {
      const { ctx } = await syncContext();
      if (cancelled || !ctx || !ctx.supported || hasAttemptedScanRef.current) return;
      if (!active && (!settings.autoLearn || !applicationPage(ctx.url,ctx.title))) return;
      await performScan(ctx, true);
    })();
    return () => {
      cancelled = true;
    };
  }, [active, profileOpen, syncContext, performScan, settings.allowPersonal, settings.autoLearn]);

  // React to switching tabs or navigating while the panel stays open.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = (): void => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        if (!learningRef.current) return;
        void (async () => {
          const { ctx, changed } = await syncContext();
          if (changed && ctx?.supported && (activeRef.current || (settingsRef.current.autoLearn && applicationPage(ctx.url,ctx.title)))) await performScan(ctx, true);
        })();
      }, 160);
    };
    const onActivated = (): void => schedule();
    const onUpdated = (
      _tabId: number,
      changeInfo: { status?: string; url?: string; title?: string },
    ): void => {
      if (changeInfo.status === 'complete' || changeInfo.url || changeInfo.title) schedule();
    };
    const onFocus = (): void => schedule();
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') schedule();
    };

    browser.tabs.onActivated.addListener(onActivated);
    browser.tabs.onUpdated.addListener(onUpdated);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (timer) clearTimeout(timer);
      browser.tabs.onActivated.removeListener(onActivated);
      browser.tabs.onUpdated.removeListener(onUpdated);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [syncContext, performScan]);

  const remember = useCallback((field:ScannedField, answer:string) => {
      if (!answer.trim() || answer.length>4000 || !reusable(field) || !categoryEnabled(field,settingsRef.current)) return;
      const question=field.label;
      const key=questionKey(question);
      if (itemsRef.current.some(row=>questionKey(row.field.label)===key && row.target?.type==='skip')) return;
      handled.current.add(key);
      const current = profileRef.current;
      const old = current.customAnswers.find(a=>a.exact && questionKey(a.question)===key);
      if (old?.answer===answer && old.learned) return;
      if (!old && current.customAnswers.length>=250) {
        showToast('Answer memory full. Delete an answer in Profile.', 'info');
        return;
      }
      const entry = {id:old?.id ?? generateCustomAnswerId(), question, answer, exact:true, learned:true};
      const next = {...current,customAnswers:old ? current.customAnswers.map(a=>a.id===old.id?entry:a)
        : [entry,...current.customAnswers]};
      profileRef.current = next;
      onProfileChange(next);
      setLastLearned(question);
      if (learningRef.current && !activeRef.current) showToast('Added to Custom answers · '+truncate(question,45),'success');
  },[onProfileChange,showToast]);

  // Pull committed edits as a fallback when a page replaces controls or
  // runtime notifications never reach the panel. Never learn untouched inputs.
  const readAnswers = useCallback(async (review:boolean) => {
    const ctx = contextRef.current;
    if (!ctx?.supported || !learningRef.current || fillingRef.current || scanPhaseRef.current!=='done') return;
    const scanId = scanIdRef.current;
    const frames = lastScanRef.current.filter(({frameId,response})=>frameId===0 ||
      (response.url.startsWith('https://') && (response.host===ctx.host || applicationPage(response.url,response.title) || applicationFields(response.fields))));
    const replies = await Promise.all(frames.map(({frameId,response})=>
      sendToFrame<{ok:boolean;fields?:ScannedField[]}>(ctx.tabId,frameId,{
        type:'JOBFILL_ANSWERS',url:response.url,review,
      }).catch(()=>null)));
    if (scanId!==scanIdRef.current || !learningRef.current || contextRef.current?.tabId!==ctx.tabId) return;
    if (!replies.some(reply=>reply?.ok)) {
      setConnection('Page connection lost. Click the JobFill toolbar icon on the application, then Scan page.');
      return;
    }
    setConnection('');
    const fields=replies.flatMap(reply=>reply?.fields || []).filter(field=>
      reusable(field) && categoryEnabled(field,settingsRef.current) &&
      !itemsRef.current.some(row=>questionKey(row.field.label)===questionKey(field.label) && row.target?.type==='skip'));
    if (review) {
      setRecover(fields);
      if (!fields.length) showToast('No readable answers found. Check site access or use the answer import in Profile.', 'info');
      return;
    }
    if (!settingsRef.current.autoLearn || !settingsRef.current.fillCustomAnswers) return;
    for (const field of fields) {
      const key=questionKey(field.label);
      if (fields.filter(f=>questionKey(f.label)===key).length!==1 ||
          itemsRef.current.filter(i=>questionKey(i.field.label)===key).length>1) continue;
      remember(field,field.currentValue);
    }
  },[remember,showToast]);

  useEffect(()=>{
    if (!(active||profileOpen) || !settings.autoLearn || !settings.fillCustomAnswers ||
        !context?.supported || scanPhase!=='done' || (!manualApplication && !applicationPage(context.url,context.title))) return;
    let pending=false;
    const timer=setInterval(()=>{
      if (pending) return;
      pending=true;
      void readAnswers(false).finally(()=>{pending=false});
    },1100);
    return ()=>clearInterval(timer);
  },[active,profileOpen,settings.autoLearn,settings.fillCustomAnswers,context?.url,context?.title,context?.supported,manualApplication,scanPhase,readAnswers]);

  useEffect(() => {
    async function learn(message: unknown, sender: {tab?:{id?:number};frameId?:number}) {
      const ctx = contextRef.current;
      const msg = message as {type?:string; id?:string; url?:string; edit?:number};
      if (!ctx || !learningRef.current || !settingsRef.current.autoLearn || !settingsRef.current.fillCustomAnswers ||
          (msg?.type !== 'JOBFILL_EDIT' && msg?.type !== 'JOBFILL_CHOICE') || sender.tab?.id !== ctx.tabId || sender.frameId !== 0 ||
          msg.url !== ctx.url || (!manualApplication && !applicationPage(ctx.url,ctx.title))) return;
      if (msg.type==='JOBFILL_CHOICE' && typeof msg.edit==='number') {
        const fields=await sendToFrame<ScannedField[]>(ctx.tabId,0,{type:'JOBFILL_CHOICES',url:ctx.url,edit:msg.edit}).catch(()=>[]);
        if (!learningRef.current || !settingsRef.current.autoLearn || !settingsRef.current.fillCustomAnswers ||
            contextRef.current?.tabId!==ctx.tabId || contextRef.current.url!==ctx.url || fields?.length!==1) return;
        const field=fields[0]!;
        if (itemsRef.current.filter(i=>i.frameId===0 && questionKey(i.field.label)===questionKey(field.label)).length>1) return;
        remember(field,field.currentValue);
        return;
      }
      const item = itemsRef.current.find(i=>i.frameId===0 && i.field.id===msg.id);
      if (!item || !reusable(item.field) || !categoryEnabled(item.field,settingsRef.current) || item.target?.type==='skip') return;
      const question = item.field.label;
      const key = questionKey(question);
      if (itemsRef.current.filter(i=>i.frameId===0 && questionKey(i.field.label)===key).length !== 1) return;
      const version = (editVersions.current.get(key) ?? 0)+1;
      editVersions.current.set(key,version);
      handled.current.add(key);
      const response = await sendToFrame<{ok:boolean;value:string}>(ctx.tabId,0,{
        type:'JOBFILL_READ', automatic:true, fieldId:item.field.id, label:question, url:ctx.url,
      }).catch(()=>null);
      const answer = response?.value?.trim();
      if (!response?.ok || !answer || answer.length>4000 || editVersions.current.get(key)!==version ||
          !settingsRef.current.autoLearn || !settingsRef.current.fillCustomAnswers ||
          contextRef.current?.url!==ctx.url || contextRef.current.tabId!==ctx.tabId) return;
      remember(item.field,answer);
    }
    const listener = (msg:unknown, sender:Parameters<typeof learn>[1]) => { void learn(msg,sender); };
    browser.runtime.onMessage.addListener(listener);
    return ()=>browser.runtime.onMessage.removeListener(listener);
  },[remember,manualApplication]);

  // Multi-step forms: rescan when the content script reports new or removed controls.
  useEffect(() => {
    const listener = (message: unknown, sender: { tab?: { id?: number } }): void => {
      if (!message || typeof message !== 'object') return;
      const msg = message as Partial<PageChangedMessage>;
      if (msg.type !== 'JOBFILL_PAGE_CHANGED') return;
      if (!learningRef.current) return;
      const ctx = contextRef.current;
      const senderTabId = sender?.tab?.id;
      if (!ctx || senderTabId === undefined || senderTabId !== ctx.tabId) return;

      if (autoRescanTimerRef.current) clearTimeout(autoRescanTimerRef.current);
      autoRescanTimerRef.current = setTimeout(() => {
        autoRescanTimerRef.current = null;
        const current = contextRef.current;
        if (!current || !current.supported || !learningRef.current) return;
        if (!settingsRef.current.autoRescan || fillingRef.current) {
          setPageChanged(true);
          return;
        }
        void performScan(current, true);
      }, 400);
    };
    browser.runtime.onMessage.addListener(listener);
    return () => {
      browser.runtime.onMessage.removeListener(listener);
      if (autoRescanTimerRef.current) {
        clearTimeout(autoRescanTimerRef.current);
        autoRescanTimerRef.current = null;
      }
    };
  }, [performScan]);

  // Keep the review list in step with profile edits, settings toggles and
  // remembered choices without asking the user to scan the page again.
  useEffect(() => {
    if (scanPhaseRef.current !== 'done' || fillingRef.current) return;
    const responses = lastScanRef.current;
    if (responses.length === 0) return;
    commitItems(buildReviewItems(responses, profile, settings, siteRules, overridesRef.current));
  }, [profile, settings, siteRules, commitItems]);

  const changeTarget = useCallback(
    (key: string, encoded: string): void => {
      const item = itemsRef.current.find((entry) => entry.key === key);
      if (!item || !isAutofillableField(item.field)) return;
      const target = decodeTarget(encoded);
      const resolved = target && target.type !== 'skip' ? getTargetValue(profileRef.current, target) : null;
      const includes = resolved !== null;

      overridesRef.current.set(`${item.frameId}|${ruleKeyForField(item.field)}`, {
        target,
        include: includes,
      });
      commitItems(
        itemsRef.current.map((entry) =>
          entry.key === key
            ? {
                ...entry,
                target,
                include: includes,
                overridden: true,
                source: null,
                status: undefined,
                message: undefined,
              }
            : entry,
        ),
      );

      const ctx = contextRef.current;
      if (!ctx || !settingsRef.current.rememberCorrections) return;
      const hostKey = getHostKey(item.frameHost || ctx.host);
      if (!hostKey) return;
      const ruleKey = ruleKeyForField(item.field);
      const currentRules = rulesRef.current;
      const hostRules: Record<string, Target> = { ...(currentRules[hostKey] ?? {}) };
      // Only choices that can actually be applied next time are worth
      // remembering; a target without a saved value is treated as "no rule".
      const canRemember = target !== null && (target.type === 'skip' || resolved !== null);
      if (!canRemember) {
        if (!(ruleKey in hostRules)) return;
        delete hostRules[ruleKey];
      } else {
        hostRules[ruleKey] = target;
      }
      const nextRules: SiteRules = { ...currentRules };
      if (Object.keys(hostRules).length === 0) delete nextRules[hostKey];
      else nextRules[hostKey] = hostRules;
      rulesRef.current = nextRules;
      onRulesChange(nextRules);
    },
    [commitItems, onRulesChange],
  );

  const toggleInclude = useCallback(
    (key: string): void => {
      const item = itemsRef.current.find((entry) => entry.key === key);
      if (!item || !isAutofillableField(item.field)) return;
      const value = resolveItemValue(item, profileRef.current);
      if (!value) return;
      const include = !item.include;
      overridesRef.current.set(`${item.frameId}|${ruleKeyForField(item.field)}`, {
        target: item.target,
        include,
      });
      commitItems(
        itemsRef.current.map((entry) =>
          entry.key === key ? { ...entry, include, status: undefined, message: undefined } : entry,
        ),
      );
    },
    [commitItems],
  );

  const fillNow = useCallback(async (drafts?: Record<string,string>): Promise<void> => {
    if (fillingRef.current) return;
    const ctx = contextRef.current;
    if (!ctx) return;
    const planned = itemsRef.current.filter(
      (item) => drafts ? !!drafts[item.key] && isAutofillableField(item.field) : item.include && isAutofillableField(item.field) && item.target !== null && item.target.type !== 'skip',
    );
    const frames = new Map<number, FillInstruction[]>();
    let missing = 0;
    for (const item of planned) {
      const target: Target | null = drafts ? {type:'custom', id:'panel-draft'} : item.target;
      const resolved = drafts ? {raw:drafts[item.key]!} : target && target.type !== 'skip' ? getTargetValue(profileRef.current, target) : null;
      if (!target || !resolved) {
        missing += 1;
        continue;
      }
      const list = frames.get(item.frameId) ?? [];
      list.push({ fieldId: item.field.id, target, value: resolved.raw, ...(drafts ? {verify: {url:item.frameUrl, label:item.field.label}} : {}) });
      frames.set(item.frameId, list);
    }
    if (frames.size === 0) {
      showToast('Tick at least one field with a saved value before filling.', 'info');
      return;
    }

    fillingRef.current = true;
    setFilling(true);
    const results = new Map<string, { status: FillStatus; message?: string }>();
    const usedFrames: number[] = [];
    let filledTotal = 0;
    let alreadyTotal = 0;
    let failedTotal = 0;

    for (const [frameId, instructions] of frames) {
      try {
        const response = await fillFrame(ctx.tabId, frameId, instructions);
        usedFrames.push(frameId);
        for (const result of response.results) {
          results.set(`${frameId}:${result.fieldId}`, { status: result.status, message: result.message });
        }
        filledTotal += response.filledCount;
        alreadyTotal += response.alreadyCount;
        failedTotal += response.failedCount;
      } catch {
        for (const instruction of instructions) {
          results.set(`${frameId}:${instruction.fieldId}`, {
            status: 'failed',
            message: 'Could not reach this part of the page. Reload it and scan again.',
          });
        }
        failedTotal += instructions.length;
      }
    }

    // Let fillFields finish its short verification delay before clearing the busy state.
    fillingRef.current = false;
    setFilling(false);
    commitItems(
      itemsRef.current.map((item) => {
        const result = results.get(item.key);
        return result ? { ...item, status: result.status, message: result.message } : item;
      }),
    );
    if (usedFrames.length > 0) {
      setUndoFrames((previous) => Array.from(new Set([...previous, ...usedFrames])).sort((a, b) => a - b));
    }

    const parts: string[] = [];
    if (filledTotal > 0) parts.push(`${filledTotal} filled`);
    if (alreadyTotal > 0) parts.push(`${alreadyTotal} already set`);
    if (failedTotal > 0) parts.push(`${failedTotal} need attention`);
    const missingNote = missing > 0 ? ` ${missing} without a saved value were skipped.` : '';
    if (failedTotal > 0) {
      showToast(`Done: ${parts.join(', ')}.${missingNote} Check the highlighted fields.`, 'info');
    } else {
      showToast(
        `${parts.length > 0 ? `Done: ${parts.join(', ')}.` : 'Nothing changed.'}${missingNote} Review the page, then submit the form yourself.`,
        'success',
      );
    }
  }, [commitItems, showToast]);

  useEffect(() => {
    const ctx = contextRef.current;
    if (!scanInfo || !ctx || !activeRef.current || !settingsRef.current.autoLearn ||
        !settingsRef.current.fillCustomAnswers || (!manualApplication && !applicationPage(ctx.url,ctx.title))) return;
    const drafts: Record<string,string> = {};
    const rows = itemsRef.current.filter(i=>i.frameId===0);
    for (const item of rows) {
      const key = questionKey(item.field.label);
      const target = item.target;
      if (!key || handled.current.has(key) || !reusable(item.field) || !categoryEnabled(item.field,settingsRef.current) || item.field.currentValue ||
          item.overridden || !item.include || item.source!=='custom' || target?.type!=='custom' ||
          rows.filter(i=>questionKey(i.field.label)===key).length!==1) continue;
      const saved = profileRef.current.customAnswers.find(a=>a.id===target.id && a.exact && a.learned);
      if (!saved || questionKey(saved.question)!==key) continue;
      drafts[item.key]=saved.answer;
      handled.current.add(key);
    }
    if (Object.keys(drafts).length) void fillNow(drafts);
  },[scanInfo,fillNow,manualApplication,active]);

  const undoNow = useCallback(async (): Promise<void> => {
    const ctx = contextRef.current;
    if (!ctx || undoFrames.length === 0 || undoing) return;
    setUndoing(true);
    let restored = 0;
    for (const frameId of undoFrames) {
      try {
        const response = await undoFrame(ctx.tabId, frameId);
        restored += response.restoredCount;
      } catch {
        // That frame is gone (navigation, closed iframe); nothing to restore there.
      }
    }
    setUndoing(false);
    setUndoFrames([]);
    commitItems(
      itemsRef.current.map((item) =>
        item.status ? { ...item, status: undefined, message: undefined } : item,
      ),
    );
    if (restored > 0) {
      showToast(
        `Restored ${restored} field${restored === 1 ? '' : 's'} to the previous value${restored === 1 ? '' : 's'}.`,
        'success',
      );
    } else {
      showToast('Nothing could be restored — the page may have changed or been reloaded.', 'info');
    }
  }, [commitItems, showToast, undoFrames, undoing]);

  // -------------------------------------------------------------------------
  // Derived view data
  // -------------------------------------------------------------------------

  const groups = useMemo(() => getSavedTargetGroups(profile), [profile]);

  const stats = useMemo(() => {
    let selected = 0;
    let manual = 0;
    let review = 0;
    for (const item of items) {
      if (!isAutofillableField(item.field)) {
        manual += 1;
        continue;
      }
      if (item.include && isFillable(item, profile)) selected += 1;
      if (needsAttention(item, profile)) review += 1;
    }
    return { selected, manual, review, total: items.length };
  }, [items, profile]);

  const visibleItems = useMemo(
    () => items.filter((item) => matchesFilter(item, filter, profile)),
    [items, filter, profile],
  );

  const pageUrl = context?.url ?? '';
  const isHttpUrl = /^https?:\/\//i.test(pageUrl);
  const restricted = pageUrl !== '' && isRestrictedPage(pageUrl);
  const needsAccess = context !== null && pageUrl === '';
  const unsupportedScheme = pageUrl !== '' && !isHttpUrl && !restricted;
  const supported = context?.supported === true;
  const scanning = scanPhase === 'scanning';
  const canUndo = undoFrames.length > 0;
  const busy = filling || undoing;

  const filterChips: Array<{ id: Filter; label: string; count: number }> = [
    { id: 'all', label: 'All', count: stats.total },
    { id: 'selected', label: 'Selected', count: stats.selected },
    { id: 'review', label: 'Review', count: stats.review },
    { id: 'manual', label: 'Manual', count: stats.manual },
  ];

  const displayHost = scanInfo?.pageHost || context?.host || '';
  const displayTitle =
    (scanInfo?.pageTitle || context?.title || '').trim() || pageUrl || 'Current tab';

  const memoryTools = <div className="card" style={{overflowWrap:'anywhere'}}>
      <strong>Answer memory · {profile.customAnswers.filter(a=>a.answer.trim()).length} answers</strong>
      <div role="status">{!settings.autoLearn || !settings.fillCustomAnswers
        ? 'Paused. Enable Custom answers and Learn and fill automatically in Settings.'
        : !context ? 'Checking the current tab…'
        : !supported ? 'No access. Click the JobFill toolbar icon on your application tab.'
        : connection || scanError || (scanPhase!=='done' ? 'Connecting to form…'
        : !manualApplication && !applicationPage(context.url,context.title)
        ? 'Paused. Open Fill and enable learning for this application.'
        : 'Connected to '+displayHost+' · '+stats.total+' fields · '+(scanInfo?.frameCount || 1)+' frame(s)')}</div>
      {supported && (connection || scanError) && <button className="memory-link" onClick={()=>void scanNow()}>Scan page again</button>}
      {supported && !context?.allSites && <small>Embedded application? Check site access in Settings.</small>}
      {supported && context && settings.fillCustomAnswers && (manualApplication || applicationPage(context.url,context.title)) &&
        <div className="choice-recovery">
          <button className="memory-link" type="button" onClick={()=>void readAnswers(true)}>Find answers on this page</button>
          {recover.map((field,index)=><div key={index} className="card">
            <strong>{field.label}</strong><p>{field.currentValue}</p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={()=>{
              remember(field,field.currentValue);setRecover(recover.filter(f=>f!==field));
            }}>Add to Custom answers</button>
          </div>)}
          {!!recover.length && <button className="memory-link" onClick={()=>setRecover([])}>Close review</button>}
        </div>}
    </div>;

  return (
    <div className="fill-root">
      <div className={`card page-card ${supported ? '' : 'page-card-muted'}`}>
        <div className="page-icon" aria-hidden="true">
          {supported ? <Globe size={17} /> : <Lock size={16} />}
        </div>
        <div className="page-info">
          <div className="page-eyebrow">{supported ? 'Current page' : 'No readable page'}</div>
          <div className="page-host">
            <span className="page-host-name">{supported ? displayHost : 'Current tab'}</span>
            {supported && context?.allSites ? (
              <span className="badge badge-high" title="JobFill can read pages on every site, including embedded frames">
                <ShieldCheck size={10} /> All sites
              </span>
            ) : null}
            {!supported && context ? <span className="badge badge-neutral">Not accessible</span> : null}
          </div>
          <div className="page-title" title={displayTitle}>
            {displayTitle}
          </div>
          {scanInfo && supported && !scanning ? (
            <div className="page-sub">
              {scanInfo.frameCount > 1 ? `${scanInfo.frameCount} frames` : 'Main frame'} ·{' '}
              {stats.total} field{stats.total === 1 ? '' : 's'} found
            </div>
          ) : null}
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void scanNow()}
            disabled={!supported || scanning || filling}
            title="Look for form fields on this page"
          >
            {scanning ? (
              <LoaderCircle className="spin" size={14} aria-hidden="true" />
            ) : (
              <ScanSearch size={14} aria-hidden="true" />
            )}
            {scanning ? 'Scanning' : 'Scan page'}
          </button>
        </div>
      </div>

      {supported && context && settings.autoLearn && settings.fillCustomAnswers && (manualApplication || applicationPage(context.url,context.title)) &&
        <small className="learn-status">● Auto learning on · Reuses answers on future forms · Manage in Settings</small>}
      {supported && context && settings.autoLearn && settings.fillCustomAnswers && context.url.startsWith('https://') &&
        !manualApplication && !applicationPage(context.url,context.title) &&
        <button className="btn btn-secondary" onClick={()=>setManualApplication(true)}>
          Enable learning on this application
        </button>}
      {lastLearned && profile.customAnswers.some(a=>a.learned && a.question===lastLearned) &&
        <div className="learn-status" role="status">✓ Added to Profile → Custom answers · {truncate(lastLearned,60)}</div>}
      {profileOpen && document.getElementById('profile-learning') ?
        createPortal(memoryTools,document.getElementById('profile-learning')!) : memoryTools}
      {supported && context && <AiPanel key={context.tabId + pageUrl} profile={profile}
        busy={busy || scanning} rows={items.filter(item=>!item.target && !item.overridden && !item.status)}
        apply={drafts=>void fillNow(drafts)} />}

      {!context ? (
        <div className="notice notice-info">
          <Info className="notice-icon" size={15} aria-hidden="true" />
          <div>
            <div className="notice-title">No active tab found</div>
            Open the job application in a browser tab, then press <strong>Scan page</strong> again.
          </div>
        </div>
      ) : null}

      {needsAccess ? (
        <div className="notice notice-warning">
          <Globe className="notice-icon" size={15} aria-hidden="true" />
          <div>
            <div className="notice-title">Let JobFill read this tab</div>
            Chrome hides a tab&apos;s address until JobFill has permission. Click the JobFill icon in the toolbar
            while on the application tab, or allow access on all sites. All-sites access also scans automatically
            when you switch tabs and reaches application forms embedded in iframes.
            <div className="notice-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void grantAllSites()}>
                Allow on all sites
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void scanNow()}>
                Check again
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {restricted ? (
        <div className="notice notice-info">
          <Lock className="notice-icon" size={15} aria-hidden="true" />
          <div>
            <div className="notice-title">This page is off-limits to extensions</div>
            Chrome does not let extensions read browser settings, the Chrome Web Store or similar pages. Switch to
            the job application tab and JobFill will pick it up.
          </div>
        </div>
      ) : null}

      {unsupportedScheme ? (
        <div className="notice notice-info">
          <Info className="notice-icon" size={15} aria-hidden="true" />
          <div>
            <div className="notice-title">This type of page cannot be filled</div>
            JobFill works on regular <strong>http://</strong> and <strong>https://</strong> pages. Local files,
            PDFs and browser pages are not supported.
          </div>
        </div>
      ) : null}

      {supported && pageChanged ? (
        <div className="notice notice-info">
          <Info className="notice-icon" size={15} aria-hidden="true" />
          <div className="notice-grow">
            <div className="notice-title">The page changed</div>
            New form fields may be on screen. Rescan to refresh the list.
            <div className="notice-actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void scanNow()} disabled={scanning || filling}>
                Rescan now
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {supported && scanPhase === 'error' && scanError ? (
        <div className="notice notice-warning">
          <TriangleExclamationPoint className="notice-icon" size={15} aria-hidden="true" />
          <div>
            <div className="notice-title">Scanning did not finish</div>
            {scanError}
            <div className="notice-actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void scanNow()} disabled={scanning || filling}>
                Try again
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {supported && scanning ? (
        <div className="empty-card">
          <LoaderCircle className="spin empty-icon" size={22} aria-hidden="true" />
          <div className="empty-title">Looking for form fields…</div>
          <div className="empty-text">Reading labels, dropdowns and radio groups on this page. Nothing is filled yet.</div>
        </div>
      ) : null}

      {supported && !scanning && scanPhase === 'idle' ? (
        <div className="empty-card">
          <ScanSearch className="empty-icon" size={22} aria-hidden="true" />
          <div className="empty-title">Ready when you are</div>
          <div className="empty-text">
            Press <strong>Scan page</strong> to list every field on this page. JobFill shows what it would fill and
            lets you change anything before touching the page.
          </div>
        </div>
      ) : null}

      {supported && !scanning && scanPhase === 'done' && items.length === 0 ? (
        <div className="empty-card">
          <ScanSearch className="empty-icon" size={22} aria-hidden="true" />
          <div className="empty-title">No form fields found here</div>
          <ul className="empty-list">
            <li>Wait for the application form to finish loading, then press <strong>Scan page</strong> again.</li>
            <li>
              If the form is embedded in an iframe from another domain, JobFill needs access on all sites to reach
              it.
            </li>
            <li>JobFill lists standard inputs, text areas, dropdowns, radio groups, checkboxes and file uploads. Custom widgets appear as manual items.</li>
          </ul>
          <div className="notice-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void scanNow()} disabled={scanning || filling}>
              <ScanSearch size={14} aria-hidden="true" /> Scan again
            </button>
            {!context?.allSites ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void grantAllSites()}>
                Allow on all sites
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {supported && !scanning && items.length > 0 ? (
        <>
          <div className="match-card">
          <div className="summary-bar">
            <div className="summary-text">
              <span className="summary-count">{stats.total}</span>{' '}
              <span className="summary-label">
                field{stats.total === 1 ? '' : 's'} found
              </span>
            </div>
            <span className="summary-sub">{stats.selected} marked to fill</span>
          </div>

          <progress aria-label="Selected fields" value={stats.selected} max={stats.total} />
          <div className="match-caption">{stats.review} to review · {stats.manual} manual · {profile.customAnswers.filter(a => a.exact).length} remembered</div>
          </div>
          <div className="filters" role="tablist" aria-label="Filter fields">
            {filterChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                role="tab"
                aria-selected={filter === chip.id}
                className={`filter-chip ${filter === chip.id ? 'active' : ''}`}
                onClick={() => setFilter(chip.id)}
              >
                {chip.label} <span className="filter-count">{chip.count}</span>
              </button>
            ))}
          </div>

          {visibleItems.length === 0 ? (
            <div className="empty-card empty-card-small">
              <div className="empty-title">Nothing in this view</div>
              <div className="empty-text">Switch back to “All” to see every field on the page.</div>
            </div>
          ) : (
            <ul className="review-list">
              {visibleItems.map((item) => {
                const autofillable = isAutofillableField(item.field);
                const fillable = autofillable && isFillable(item, profile);
                const checked = autofillable && item.include && fillable;
                const lowConfidence =
                  autofillable &&
                  !item.overridden &&
                  item.autoMatch?.confidence === 'low' &&
                  item.target !== null &&
                  item.target.type !== 'skip';
                const rowClass = [
                  'field-row',
                  checked ? 'included' : '',
                  item.status === 'filled' ? 'row-filled' : '',
                  item.status === 'failed' ? 'row-failed' : '',
                  lowConfidence ? 'row-low' : '',
                  !autofillable ? 'row-manual' : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <li key={item.key} className={rowClass}>
                    <div className="field-row-head">
                      <label className="row-check" title={fillable ? 'Include this field when filling' : 'Nothing to fill'}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!fillable || busy}
                          aria-label={`Include ${item.field.label} when filling`}
                          onChange={() => toggleInclude(item.key)}
                        />
                      </label>
                      <div className="field-main">
                        <div className="field-title-line">
                          <span className="field-label" title={item.field.label}>
                            {item.field.label}
                          </span>
                          {item.field.required ? <span className="required-tag">Required</span> : null}
                        </div>
                        <div className="field-meta">
                          <MatchBadge item={item} profile={profile} />
                          <span className="meta-kind">{kindLabel(item.field)}</span>
                          {item.frameId !== 0 ? <span className="meta-kind">Embedded frame</span> : null}
                          {item.field.autocomplete ? (
                            <span className="meta-kind" title="The page marks this field with an autocomplete hint">
                              {item.field.autocomplete}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {autofillable ? (
                      <div className="field-row-body">
                        <TargetSelect
                          item={item}
                          profile={profile}
                          groups={groups}
                          disabled={busy}
                          onChange={(encoded) => changeTarget(item.key, encoded)}
                        />
                        <ValuePreview item={item} profile={profile} />
                        {settings.fillCustomAnswers && context && canRemember(item.field) &&
                          item.source !== 'rule' && item.target?.type !== 'skip' && (
                          <AnswerEditor key={item.field.label} field={item.field} profile={profile}
                            tabId={context.tabId} frameId={item.frameId} url={item.frameUrl} disabled={busy}
                            onSave={(answer, id) => {
                              const customAnswers = id
                                ? profile.customAnswers.map(a => a.id === id ? { ...a, answer } : a)
                                : [...profile.customAnswers, {
                                    id: generateCustomAnswerId(), question: item.field.label, answer, exact: true,
                                  }];
                              overridesRef.current.delete(`${item.frameId}|${ruleKeyForField(item.field)}`);
                              onProfileChange({ ...profile, customAnswers });
                              showToast('Answer added to Profile · Custom answers', 'info');
                            }}
                          />
                        )}
                      </div>
                    ) : (
                      <div className="field-row-body">
                        {item.field.inputType==='combobox' && settings.fillCustomAnswers && !item.field.sensitive &&
                          profile.customAnswers.filter(a=>a.learned && questionKey(a.question)===questionKey(item.field.label)).slice(0,1)
                            .map(a=><div className="value-chip" key={a.id}>Saved choice · {a.answer}</div>)}
                        <div className="manual-note">
                          <Lock size={13} aria-hidden="true" />
                          <span>{item.field.manualReason || 'Complete this field by hand.'}</span>
                        </div>
                      </div>
                    )}

                    {item.field.context ? (
                      <div className="field-context" title={item.field.context}>
                        Section: {truncate(item.field.context, 80)}
                      </div>
                    ) : null}

                    <ResultNote item={item} />
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : null}

      <div className="safety-note">
        <ShieldCheck size={13} aria-hidden="true" />
        <span>
          Passwords, payment details, government IDs, one-time codes, custom dropdowns and file uploads are
          never filled automatically.
        </span>
      </div>

      {items.length > 0 || canUndo ? (
        <div className="fill-footer">
          <div className="fill-footer-row">
            {canUndo ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void undoNow()}
                disabled={busy}
                title="Restore the values that were on the page before JobFill filled them"
              >
                {undoing ? <LoaderCircle className="spin" size={14} aria-hidden="true" /> : <Undo2 size={14} aria-hidden="true" />}
                Undo
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void fillNow()}
              disabled={busy || scanning || stats.selected === 0}
            >
              {filling ? (
                <LoaderCircle className="spin" size={15} aria-hidden="true" />
              ) : (
                <WandSparkles size={15} aria-hidden="true" />
              )}
              {filling ? 'Filling…' : `Fill ${stats.selected} selected`}
            </button>
          </div>
          <div className="fill-footer-note">
            <ShieldCheck size={12} aria-hidden="true" />
            JobFill never clicks Submit. Review the highlighted fields, then submit the form yourself.
          </div>
        </div>
      ) : null}
    </div>
  );
}
