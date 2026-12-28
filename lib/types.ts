export type YesNo = '' | 'yes' | 'no';

export type EmploymentType =
  | ''
  | 'Full-time'
  | 'Part-time'
  | 'Contract'
  | 'Internship'
  | 'Temporary';

export type RemotePreference = '' | 'Remote' | 'Hybrid' | 'On-site' | 'Flexible';

export type SalaryPeriod = '' | 'year' | 'month' | 'hour';

export interface CustomAnswer {
  exact?: boolean;
  learned?: boolean;
  id: string;
  /** Comma-separated keywords or a short phrase that identifies the question. */
  question: string;
  answer: string;
}

export interface Profile {
  // Basics
  firstName: string;
  middleName: string;
  lastName: string;
  preferredName: string;
  email: string;
  phone: string;

  // Address
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;

  // Links
  linkedinUrl: string;
  githubUrl: string;
  portfolioUrl: string;

  // Work eligibility & preferences
  authorizedToWork: YesNo;
  needsSponsorship: YesNo;
  willingToRelocate: YesNo;
  noticePeriod: string;
  availableStartDate: string;
  employmentType: EmploymentType;
  remotePreference: RemotePreference;
  preferredLocations: string;
  desiredSalary: string;
  salaryCurrency: string;
  salaryPeriod: SalaryPeriod;
  howDidYouHear: string;

  // Education (most recent)
  school: string;
  degree: string;
  fieldOfStudy: string;
  educationStartYear: string;
  educationEndYear: string;
  gpa: string;

  // Experience (current / most recent)
  currentCompany: string;
  jobTitle: string;
  experienceStartDate: string;
  experienceEndDate: string;
  currentlyEmployed: YesNo;
  jobDescription: string;

  // Skills
  skills: string;
  languages: string;
  certifications: string;

  // Open-ended
  additionalInfo: string;

  customAnswers: CustomAnswer[];
}

export type ProfileKey = Exclude<keyof Profile, 'customAnswers'>;
export type VirtualFieldKey = 'fullName';
export type FieldKey = ProfileKey | VirtualFieldKey;

export type Target =
  | { type: 'profile'; key: FieldKey }
  | { type: 'custom'; id: string }
  | { type: 'skip' };

export type SiteRules = Record<string, Record<string, Target>>;

export interface Settings {
  fillWorkEligibility: boolean;
  fillPreferences: boolean;
  fillSalary: boolean;
  fillCustomAnswers: boolean;
  rememberCorrections: boolean;
  allowPersonal: boolean;
  autoLearn: boolean;
  autoRescan: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  fillWorkEligibility: true,
  fillPreferences: true,
  fillSalary: true,
  fillCustomAnswers: true,
  rememberCorrections: true,
  allowPersonal: false,
  autoLearn: true,
  autoRescan: true,
};

export interface StoredData {
  profile: Profile;
  settings: Settings;
  siteRules: SiteRules;
}

// ---------------------------------------------------------------------------
// Page scanning / matching / filling contracts
// ---------------------------------------------------------------------------

export type ScanKind = 'text' | 'textarea' | 'select' | 'radio' | 'checkbox' | 'file' | 'custom';

export interface ScanOption {
  text: string;
  value: string;
  checked: boolean;
}

export interface ScannedField {
  /** Unique only inside the frame that produced this field. */
  id: string;
  kind: ScanKind;
  inputType: string;
  label: string;
  context: string;
  placeholder: string;
  name: string;
  idAttr: string;
  autocomplete: string;
  required: boolean;
  options: ScanOption[];
  currentValue: string;
  personal?: boolean;
  sensitive: boolean;
  /** Set when the field is intentionally not autofilled (file, custom widget, etc.). */
  manualReason?: string;
}

export type Confidence = 'high' | 'medium' | 'low';

export type MatchSource = 'rule' | 'autocomplete' | 'pattern' | 'custom';

export interface FieldMatch {
  fieldId: string;
  target: Target;
  score: number;
  confidence: Confidence;
  selectedByDefault: boolean;
  source: MatchSource;
}

export interface ScanResponse {
  ok: true;
  url: string;
  title: string;
  host: string;
  fields: ScannedField[];
}

export interface FillInstruction {
  verify?: {url:string; label:string};
  fieldId: string;
  target: Target;
  /** The value that was shown to the user in the review list. */
  value: string;
}

export type FillStatus = 'filled' | 'already' | 'failed' | 'skipped';

export interface FillItemResult {
  fieldId: string;
  status: FillStatus;
  message?: string;
}

export interface FillResponse {
  ok: true;
  results: FillItemResult[];
  filledCount: number;
  alreadyCount: number;
  failedCount: number;
}

export interface UndoResponse {
  ok: true;
  restoredCount: number;
}

export interface PageChangedMessage {
  type: 'JOBFILL_PAGE_CHANGED';
  controlCount: number;
  url: string;
}

export type AutofillMessage =
  | { type: 'JOBFILL_PING' }
  | { type: 'JOBFILL_SCAN'; allowPersonal?:boolean }
  | { type: 'JOBFILL_ANSWERS'; url:string; review:boolean }
  | { type: 'JOBFILL_CHOICES'; url:string; edit?:number }
  | { type: 'JOBFILL_READ'; automatic?: boolean; fieldId: string; label: string; url: string }
  | { type: 'JOBFILL_FILL'; items: FillInstruction[] }
  | { type: 'JOBFILL_UNDO' }
  | { type: 'JOBFILL_GET_STATE' };

export interface ContentStateResponse {
  ok: true;
  filledCount: number;
  canUndo: boolean;
}
