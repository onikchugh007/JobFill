import type { FieldKey, ScanKind } from './types';

export interface Pattern {
  w: number;
  re: RegExp;
}

export type FieldValueKind =
  | 'text'
  | 'email'
  | 'tel'
  | 'url'
  | 'longtext'
  | 'yesno'
  | 'salary'
  | 'choice'
  | 'date';

export interface FieldDef {
  key: FieldKey;
  label: string;
  section: string;
  valueKind: FieldValueKind;
  /** DOM field kinds this definition may fill. */
  accepts: ScanKind[];
  autocomplete?: string[];
  patterns: Pattern[];
  contextPatterns?: Pattern[];
  negative?: RegExp[];
}

export const SECTION_META = [
  { id: 'basics', title: 'Basics', blurb: 'Who you are and how to reach you' },
  { id: 'address', title: 'Address', blurb: 'Where you live' },
  { id: 'links', title: 'Links', blurb: 'Profiles and portfolio' },
  { id: 'work', title: 'Work eligibility', blurb: 'Authorization, sponsorship and availability' },
  { id: 'preferences', title: 'Job preferences', blurb: 'Salary, location and work style' },
  { id: 'education', title: 'Education', blurb: 'Most recent degree' },
  { id: 'experience', title: 'Experience', blurb: 'Current or most recent role' },
  { id: 'skills', title: 'Skills', blurb: 'Skills, languages and certifications' },
  { id: 'additional', title: 'Open-ended', blurb: 'Reusable long-form answers' },
] as const;

export const SECTION_IDS = SECTION_META.map((s) => s.id);

const TEXT_ONLY: ScanKind[] = ['text'];
const TEXTISH: ScanKind[] = ['text', 'select', 'radio'];
const LONG: ScanKind[] = ['textarea', 'text'];
const YESNO: ScanKind[] = ['radio', 'select', 'checkbox'];

const P = (w: number, re: RegExp): Pattern => ({ w, re });

export const FIELD_DEFS: FieldDef[] = [
  // ---------------------------------------------------------------- Basics
  {
    key: 'fullName',
    label: 'Full name',
    section: 'basics',
    valueKind: 'text',
    accepts: TEXT_ONLY,
    autocomplete: ['name'],
    patterns: [
      P(150, /\bfull\s+(legal\s+)?name\b/),
      P(110, /\b(applicant|candidate)\s+name\b/),
      P(85, /\b(complete|your)\s+name\b/),
      P(75, /^name$/),
      P(12, /\bname\b/),
    ],
    negative: [
      /\b(first|last|middle|preferred|nick|company|employer|organization|school|university|college|job|position|role|user|file|reference|emergency|linkedin|github|portfolio|degree|major|field|street|city|country|bank|card|mother|father)\b/,
    ],
  },
  {
    key: 'firstName',
    label: 'First name',
    section: 'basics',
    valueKind: 'text',
    accepts: TEXT_ONLY,
    autocomplete: ['given-name'],
    patterns: [
      P(135, /\bfirst\s+name\b/),
      P(135, /\bgiven\s+name\b/),
      P(120, /\bfirstname\b|\bfname\b/),
      P(85, /^first$/),
      P(28, /\bfirst\b/),
      P(35, /\bgiven\b/),
    ],
    negative: [
      /\b(last|middle|full|preferred|nick|surname|family|company|school|employer|organization|user|reference|emergency|street|city|country|language|date|day|time|available|start|job|position|role|degree|major)\b/,
    ],
  },
  {
    key: 'middleName',
    label: 'Middle name',
    section: 'basics',
    valueKind: 'text',
    accepts: TEXT_ONLY,
    autocomplete: ['additional-name'],
    patterns: [
      P(140, /\bmiddle\s+name\b/),
      P(140, /\bmiddle\s+initial\b/),
      P(60, /\bmiddle\b/),
      P(50, /\binitial\b/),
    ],
    negative: [
      /\b(first|last|full|preferred|school|company|employer|reference|emergency)\b/,
    ],
  },
  {
    key: 'lastName',
    label: 'Last name',
    section: 'basics',
    valueKind: 'text',
    accepts: TEXT_ONLY,
    autocomplete: ['family-name'],
    patterns: [
      P(135, /\blast\s+name\b/),
      P(135, /\bsur\s*name\b/),
      P(135, /\bfamily\s+name\b/),
      P(120, /\blastname\b|\blname\b/),
      P(85, /^last$/),
      P(28, /\blast\b/),
      P(35, /\bfamily\b/),
    ],
    negative: [
      /\b(first|middle|full|preferred|company|school|employer|organization|user|reference|emergency|street|city|country|language|date|available|start|given)\b/,
    ],
  },
  {
    key: 'preferredName',
    label: 'Preferred name',
    section: 'basics',
    valueKind: 'text',
    accepts: TEXT_ONLY,
    autocomplete: ['nickname'],
    patterns: [
      P(150, /\bpreferred\s+(first\s+)?name\b/),
      P(130, /\bchosen\s+name\b/),
      P(125, /\bnick\s*name\b/),
      P(130, /\bname\s+you\s+(prefer|go\s+by|would\s+like)\b/),
      P(130, /\bwhat\s+should\s+we\s+call\s+you\b/),
      P(115, /\bhow\s+should\s+we\s+address\s+you\b/),
      P(110, /\bname\s+you\s+(are|d)\s+known\s+by\b/),
      P(95, /\bname\s+.*\b(called|go\s+by|prefer)\b/),
      P(50, /\bpreferred\b/),
    ],
    negative: [
      /\b(first|last|middle|full|company|school|employer|organization|location|job|position|salary|start|date)\b/,
    ],
  },
  {
    key: 'email',
    label: 'Email address',
    section: 'basics',
    valueKind: 'email',
    accepts: TEXT_ONLY,
    autocomplete: ['email'],
    patterns: [
      P(140, /\be\s*mail\s+address\b/),
      P(125, /\be\s*mail\b/),
      P(80, /^email$/),
    ],
    negative: [
      /\b(newsletter|marketing|subscribe|subscription|referral|reference|emergency|manager|supervisor|website|linkedin|twitter|github|portfolio|school|company|employer|domain)\b/,
    ],
  },
  {
    key: 'phone',
    label: 'Phone number',
    section: 'basics',
    valueKind: 'tel',
    accepts: TEXT_ONLY,
    autocomplete: ['tel'],
    patterns: [
      P(140, /\btele\s*phone\b/),
      P(135, /\bphone\s+number\b/),
      P(115, /\bphone\b/),
      P(100, /\bcontact\s+number\b/),
      P(95, /\bmobile\b/),
      P(80, /\bcell\b/),
      P(75, /\bwhats\s*app\b/),
      P(70, /\bmob\b/),
    ],
    negative: [
      /\b(country\s+code|extension|ext|type|device|kind|company|employer|school|reference|emergency|fax|alternate|secondary|other)\b/,
    ],
  },

  // --------------------------------------------------------------- Address
  {
    key: 'addressLine1',
    label: 'Street address',
    section: 'address',
    valueKind: 'text',
    accepts: TEXT_ONLY,
    autocomplete: ['address-line1'],
    patterns: [
      P(160, /\baddress\s+line\s*(1|one)\b/),
      P(150, /\baddress\s*1\b/),
      P(140, /\bstreet\s+address\b/),
      P(125, /\bmailing\s+address\b/),
      P(115, /\bhome\s+address\b/),
      P(95, /^address$/),
      P(70, /\bstreet\b/),
      P(35, /\baddress\b/),
    ],
    negative: [
      /\b(line\s*2|line\s*two|address\s*2|apt|apartment|suite|unit|city|state|province|zip|postal|country|email|e\s*mail|web|url|ip|mac|type|address\s+line\s*2)\b/,
    ],
  },
  {
    key: 'addressLine2',
    label: 'Address line 2',
    section: 'address',
    valueKind: 'text',
    accepts: TEXT_ONLY,
    autocomplete: ['address-line2'],
    patterns: [
      P(160, /\baddress\s+line\s*(2|two)\b/),
      P(150, /\baddress\s*2\b/),
      P(110, /\bapt\b|\bapartment\b/),
      P(100, /\bsuite\b/),
      P(80, /\bunit\b/),
      P(60, /\bbuilding\b/),
      P(45, /\bfloor\b/),
    ],
    negative: [/\b(city|state|country|zip|postal)\b/],
  },
  {
    key: 'city',
    label: 'City',
    section: 'address',
    valueKind: 'text',
    accepts: TEXTISH,
    autocomplete: ['address-level2'],
    patterns: [
      P(130, /\bcity\s*\/?\s*town\b/),
      P(95, /^city$/),
      P(90, /\btown\b/),
      P(100, /\blocality\b/),
      P(55, /\bcity\b/),
    ],
    negative: [/\b(state|country|zip|postal|company|school|employer|birth|job|work)\b/],
  },
  {
    key: 'state',
    label: 'State / Province',
    section: 'address',
    valueKind: 'text',
    accepts: TEXTISH,
    autocomplete: ['address-level1'],
    patterns: [
      P(150, /\bstate\s*\/?\s*province\b/),
      P(95, /^state$/),
      P(120, /\bprovince\b/),
      P(85, /\bregion\b/),
      P(80, /\bterritory\b/),
      P(45, /\bstate\b/),
    ],
    negative: [/\b(statement|status|united\s+states|estate|citizenship|country)\b/],
  },
  {
    key: 'postalCode',
    label: 'ZIP / Postal code',
    section: 'address',
    valueKind: 'text',
    accepts: TEXT_ONLY,
    autocomplete: ['postal-code'],
    patterns: [
      P(150, /\bzip\s*\/?\s*postal\s*code\b/),
      P(145, /\bpin\s*code\b/),
      P(140, /\bzip\s*code\b|\bzipcode\b|\bpostal\s*code\b|\bpost\s*code\b/),
      P(125, /\bpostcode\b/),
      P(115, /\bpin\s*code\b/),
      P(100, /^zip$/),
      P(100, /\bzip\b/),
      P(60, /\bpostal\b/),
    ],
    negative: [/\b(country|phone|city|state)\b/],
  },
  {
    key: 'country',
    label: 'Country',
    section: 'address',
    valueKind: 'text',
    accepts: TEXTISH,
    autocomplete: ['country', 'country-name'],
    patterns: [
      P(160, /\bcountry\s+of\s+(residence|residency)\b/),
      P(140, /\bcountry\s+name\b/),
      P(95, /^country$/),
      P(45, /\bcountry\b/),
    ],
    negative: [/\b(phone|dial|code|citizenship|birth|authorization|authorisation|work|permit|visa)\b/],
  },

  // ----------------------------------------------------------------- Links
  {
    key: 'linkedinUrl',
    label: 'LinkedIn URL',
    section: 'links',
    valueKind: 'url',
    accepts: TEXT_ONLY,
    patterns: [P(160, /\blinked\s*in\b/)],
    negative: [/\b(company|employer|school|post|job)\b/],
  },
  {
    key: 'githubUrl',
    label: 'GitHub URL',
    section: 'links',
    valueKind: 'url',
    accepts: TEXT_ONLY,
    patterns: [P(160, /\bgit\s*hub\b/)],
    negative: [/\b(company|employer|school)\b/],
  },
  {
    key: 'portfolioUrl',
    label: 'Portfolio / Website',
    section: 'links',
    valueKind: 'url',
    accepts: TEXT_ONLY,
    autocomplete: ['url'],
    patterns: [
      P(150, /\bportfolio\s*(url|link|website)?\b/),
      P(130, /\bpersonal\s+(web\s*site|site|web\s*page)\b/),
      P(90, /\bweb\s*site\b/),
      P(85, /\bportfolio\b/),
    ],
    negative: [
      /\b(company|employer|organization|linkedin|github|twitter|x\s+com|job|apply|career|blog|work\s+sample|other)\b/,
    ],
  },

  // ------------------------------------------------------ Work eligibility
  {
    key: 'authorizedToWork',
    label: 'Authorized to work',
    section: 'work',
    valueKind: 'yesno',
    accepts: YESNO,
    patterns: [
      P(170, /\b(authori[sz]ed|eligible|permitted)\s+to\s+work\b/),
      P(160, /\bwork\s+authori[sz]ation\b/),
      P(150, /\bright\s+to\s+work\b/),
      P(130, /\blegally\s+(authori[sz]ed|eligible|allowed|permitted)\b/),
      P(110, /\bwork\s+eligib(le|ility)\b/),
      P(100, /\bauthori[sz]ed\s+to\s+be\s+employed\b/),
    ],
    negative: [
      /\b(status|type|visa|citizen|permanent\s+resident|document|proof|expire|expiry|date|number|details|explain|describe|which|what\s+kind)\b/,
    ],
  },
  {
    key: 'needsSponsorship',
    label: 'Needs visa sponsorship',
    section: 'work',
    valueKind: 'yesno',
    accepts: YESNO,
    patterns: [
      P(170, /\bvisa\s+sponsor(?:ship)?\b/),
      P(165, /\b(require|need|needs|required|requiring)\s+(visa\s+)?sponsor(?:ship)?\b/),
      P(160, /\bsponsor(?:ship)?\s+(be\s+)?(required|needed)\b/),
      P(115, /\bsponsor(?:ship|ed|ing)?\b/),
    ],
    negative: [
      /\b(authori[sz]ed|eligible|legally|right\s+to\s+work|without|no\s+sponsor|do\s+not\s+require|don\s*t\s+require|not\s+require|have\s+you\s+received|type|kind|details|explain|describe)\b/,
    ],
  },
  {
    key: 'willingToRelocate',
    label: 'Willing to relocate',
    section: 'work',
    valueKind: 'yesno',
    accepts: YESNO,
    patterns: [
      P(160, /\bwilling\s+to\s+(relocate|move)\b/),
      P(140, /\b(open\s+to|considering)\s+(relocat(ing|ion)|moving)\b/),
      P(125, /\brelocat(e|ing|ion)\b/),
      P(105, /\bwould\s+you\s+(relocate|move)\b/),
      P(95, /\b(willing|able)\s+to\s+move\b/),
    ],
    negative: [
      /\b(assistance|package|bonus|reimburse|expenses?|support|benefit|date|when|where|preference|location)\b/,
    ],
  },
  {
    key: 'noticePeriod',
    label: 'Notice period',
    section: 'work',
    valueKind: 'text',
    accepts: ['text', 'select'],
    patterns: [
      P(170, /\bnotice\s+period\b/),
      P(150, /\bnotice\s+(required|needed|time)\b/),
      P(130, /\bhow\s+much\s+notice\b/),
      P(65, /\bnotice\b/),
    ],
    negative: [/\b(give|given|receive|received|written|date|email|address|form)\b/],
  },
  {
    key: 'availableStartDate',
    label: 'Available start date',
    section: 'work',
    valueKind: 'date',
    accepts: TEXT_ONLY,
    patterns: [
      P(170, /\bavailable\s+start\s+date\b/),
      P(160, /\b(date\s+available|available\s+(from|date|to\s+start))\b/),
      P(160, /\bwhen\s+(can|could|would)\s+you\s+(start|begin)\b/),
      P(160, /\bearliest\s+(start|available|availability)\b/),
      P(150, /\bstart\s+availability\b|\bavailability\s+date\b/),
      P(145, /\bhow\s+soon\s+can\s+you\s+start\b/),
      P(140, /\bwhen\s+are\s+you\s+available\b/),
      P(120, /\bavailable\s+to\s+start\b/),
      P(75, /^start\s+date$/),
    ],
    contextPatterns: [
      P(35, /\b(when\s+can\s+you\s+start|availability|available\s+to\s+start|date\s+available)\b/),
    ],
    negative: [
      /\b(education|school|college|university|degree|employment\s+start|job\s+start|work\s+start|previous|former|company|employer|internship\s+start|program\s+start)\b/,
    ],
  },

  // ----------------------------------------------------------- Preferences
  {
    key: 'employmentType',
    label: 'Employment type',
    section: 'preferences',
    valueKind: 'choice',
    accepts: TEXTISH,
    patterns: [
      P(170, /\bemployment\s+type\b/),
      P(160, /\btype\s+of\s+employment\b/),
      P(145, /\bemployment\s+category\b/),
      P(135, /\bposition\s+type\b/),
      P(130, /\bjob\s+type\b/),
      P(120, /\bwork\s+type\b/),
      P(115, /\b(seeking|looking\s+for|desired)\s+(full\s+time|part\s+time)\b/),
      P(90, /\b(are\s+you\s+looking\s+for|what\s+kind\s+of)\s+(work|employment|position)\b/),
    ],
    negative: [
      /\b(remote|hybrid|on\s*site|location|visa|authorization|authorisation|sponsor|disability|veteran|gender|race|ethnicity|salary|pay|shift|schedule)\b/,
    ],
  },
  {
    key: 'remotePreference',
    label: 'Remote / Hybrid preference',
    section: 'preferences',
    valueKind: 'choice',
    accepts: TEXTISH,
    patterns: [
      P(150, /\bwork\s+(arrangement|setting|environment|mode)\b/),
      P(140, /\b(workplace|work)\s+(type|style)\b/),
      P(135, /\bremote\s*\/?\s*hybrid\b/),
      P(120, /\bhybrid\s*\/?\s*(remote|on\s*site|onsite)\b/),
      P(110, /\bhybrid\b/),
      P(110, /\bon\s*[-\s]?site\b|\bonsite\b/),
      P(100, /\bin\s+office\b/),
      P(95, /\bremote\b/),
    ],
    negative: [
      /\b(company|job|position|description|location|city|state|country|salary|date|time|interest|why|cover)\b/,
    ],
  },
  {
    key: 'preferredLocations',
    label: 'Preferred locations',
    section: 'preferences',
    valueKind: 'choice',
    accepts: ['text', 'textarea', 'select', 'radio'],
    patterns: [
      P(150, /\bpreferred\s+(work\s+)?locations?\b/),
      P(160, /\b(office|work|job)\s+location\s+preferences?\b/),
      P(150, /\b(desired|location)\s+preferences?\b/),
      P(150, /\bpreferred\s+(cities|offices|markets)\b/),
      P(145, /\blocations?\s+you\s+(are|would\s+be)\s+(open|willing|interested)\b/),
      P(140, /\bwhere\s+(would|do)\s+you\s+(like|want)\s+to\s+work\b/),
      P(130, /\bcities?\s+you\s+(are|would|want)\b/),
      P(125, /\bopen\s+to\s+(working|relocating)\s+(in|to)\b/),
      P(115, /\bdesired\s+locations?\b/),
    ],
    negative: [/\b(how\s+did\s+you\s+hear|current\s+location|your\s+location|address)\b/],
  },
  {
    key: 'desiredSalary',
    label: 'Desired salary',
    section: 'preferences',
    valueKind: 'salary',
    accepts: TEXTISH,
    patterns: [
      P(170, /\b(desired|expected|target)\s+(salary|compensation|pay|base|ctc)\b/),
      P(160, /\b(salary|compensation|pay)\s+(expectation|expectations|requirement|requirements|range|target)\b/),
      P(150, /\bexpected\s+(annual|yearly|base)?\s*(salary|compensation|pay)\b/),
      P(145, /\bdesired\s+(annual|yearly|base)?\s*(salary|compensation|pay)\b/),
      P(140, /\b(hourly|annual|yearly)\s+(rate|salary|pay)\b/),
      P(130, /\bsalary\s+requirement\b/),
      P(85, /\bsalary\b/),
      P(65, /\bcompensation\b/),
      P(50, /\b(expected|desired|target)\s+pay\b/),
    ],
    negative: [/\b(currency|period|frequency|type|history|review|increase|raise|structure)\b/],
  },
  {
    key: 'salaryPeriod',
    label: 'Salary period',
    section: 'preferences',
    valueKind: 'choice',
    accepts: TEXTISH,
    patterns: [
      P(170, /\bsalary\s+(period|frequency)\b/),
      P(160, /\b(pay|compensation)\s+(period|frequency)\b/),
      P(150, /\bpaid\s+(per|by)\b/),
    ],
    negative: [/\b(amount|range|expectation|expectations|desired|expected|currency|history)\b/],
  },
  {
    key: 'salaryCurrency',
    label: 'Salary currency',
    section: 'preferences',
    valueKind: 'choice',
    accepts: TEXTISH,
    patterns: [
      P(170, /\b(salary|compensation|pay)\s+currency\b/),
      P(120, /\bcurrency\s+code\b/),
      P(85, /\bcurrency\b/),
    ],
    negative: [/\b(crypto|exchange|conversion|convert|rate|type|period|frequency)\b/],
  },
  {
    key: 'howDidYouHear',
    label: 'How you heard about us',
    section: 'preferences',
    valueKind: 'text',
    accepts: TEXTISH,
    patterns: [
      P(175, /\bhow\s+did\s+you\s+(hear|find|learn|come\s+across)\b/),
      P(160, /\b(hear|heard|learn|learned|find|found)\s+about\s+(us|this|the\s+(job|role|position|opening|opportunity))\b/),
      P(150, /\bwhere\s+did\s+you\s+(hear|find|see|learn)\b/),
      P(140, /\breferral\s+source\b|\bsource\s+of\s+referral\b/),
      P(110, /\bhow\s+were\s+you\s+referred\b/),
      P(95, /\bwhat\s+(brought|led)\s+you\s+(here|to\s+(us|this))\b/),
      P(60, /\bhow\s+did\s+you\s+hear\s+about\s+us\b/),
    ],
  },

  // ------------------------------------------------------------- Education
  {
    key: 'school',
    label: 'School / University',
    section: 'education',
    valueKind: 'text',
    accepts: TEXTISH,
    patterns: [
      P(165, /\bname\s+of\s+(your\s+)?(school|college|university|institution)\b/),
      P(150, /\b(school|college|university|institution)\s+name\b/),
      P(145, /\beducational\s+institution\b/),
      P(140, /\bwhich\s+(school|college|university)\b/),
      P(125, /\balma\s+mater\b/),
      P(95, /^school$/),
      P(90, /^university$/),
      P(80, /^college$/),
      P(85, /\binstitution\b/),
      P(75, /\buniversity\b/),
      P(70, /\bcollege\b/),
      P(45, /\bschool\b/),
    ],
    contextPatterns: [P(20, /\b(education|academic)\b/)],
    negative: [
      /\b(start|end|graduation|grad|year|date|location|city|state|country|degree|major|minor|gpa|grade|from|to|type|student|email|e\s*mail|address|phone)\b/,
    ],
  },
  {
    key: 'degree',
    label: 'Degree',
    section: 'education',
    valueKind: 'choice',
    accepts: TEXTISH,
    patterns: [
      P(160, /\b(highest|level\s+of|academic)\s+(degree|education)\b/),
      P(150, /\bdegree\s+(earned|obtained|completed|awarded|held|type)\b/),
      P(140, /\beducation\s+level\b/),
      P(130, /\bwhat\s+degree\b/),
      P(100, /\bqualification\b/),
      P(95, /\bdegree\b/),
    ],
    negative: [
      /\b(field\s+of\s+study|major|minor|school|college|university|institution|date|year|gpa|grade|start|end|status|in\s+progress|pursuing|expected)\b/,
    ],
  },
  {
    key: 'fieldOfStudy',
    label: 'Field of study',
    section: 'education',
    valueKind: 'text',
    accepts: TEXTISH,
    patterns: [
      P(175, /\bfield\s+of\s+study\b/),
      P(150, /\barea\s+of\s+study\b/),
      P(135, /\bwhat\s+did\s+you\s+study\b/),
      P(110, /\bdiscipline\b/),
      P(95, /\bconcentration\b/),
      P(90, /\bmajor\b/),
      P(65, /\bstudy\s+field\b/),
    ],
    negative: [
      /\b(degree|school|college|university|institution|start|end|date|year|gpa|grade|email|subject|position|job)\b/,
    ],
  },
  {
    key: 'educationStartYear',
    label: 'Education start date',
    section: 'education',
    valueKind: 'date',
    accepts: TEXT_ONLY,
    patterns: [
      P(170, /\b(education|school|college|university)\s+start\b/),
      P(130, /\b(enrollment|enrolment|matriculation)\s+(date|year)\b/),
      P(70, /\bstart\s+(year|date|month)\b/),
      P(60, /^(from|start|since)$/),
    ],
    contextPatterns: [
      P(65, /\b(education|school|college|university|academic|degree|diploma|study)\b/),
    ],
    negative: [/\b(employment|work\s+experience|job|company|employer|position|availability|available|notice|when\s+can)\b/],
  },
  {
    key: 'educationEndYear',
    label: 'Education end date',
    section: 'education',
    valueKind: 'date',
    accepts: TEXT_ONLY,
    patterns: [
      P(170, /\b(education|school|college|university)\s+end\b/),
      P(160, /\b(expected\s+)?graduation\s+(date|year|month)\b/),
      P(145, /\bgrad\s+(date|year)\b/),
      P(110, /\bcompletion\s+(date|year)\b/),
      P(70, /\bend\s+(year|date|month)\b/),
      P(60, /^(to|end|until)$/),
    ],
    contextPatterns: [
      P(65, /\b(education|school|college|university|academic|degree|diploma|study)\b/),
    ],
    negative: [/\b(employment|work\s+experience|job|company|employer|availability|available|notice|start)\b/],
  },
  {
    key: 'gpa',
    label: 'GPA',
    section: 'education',
    valueKind: 'text',
    accepts: TEXT_ONLY,
    patterns: [
      P(175, /\bcumulative\s+gpa\b/),
      P(165, /\bgrade\s+point\s+average\b/),
      P(150, /\bc?gpa\b/),
      P(110, /\bgrade\s+average\b|\bacademic\s+average\b/),
    ],
  },

  // ------------------------------------------------------------ Experience
  {
    key: 'currentCompany',
    label: 'Current company',
    section: 'experience',
    valueKind: 'text',
    accepts: TEXTISH,
    autocomplete: ['organization'],
    patterns: [
      P(175, /\bcurrent\s+(company|employer|organization)\b/),
      P(170, /\b(most\s+recent|latest|present)\s+(employer|company)\b/),
      P(150, /\b(employer|company|organization)\s+name\b/),
      P(160, /\bwhere\s+do\s+you\s+(currently\s+)?work\b/),
      P(95, /^company$/),
      P(95, /^employer$/),
      P(60, /\bemployer\b/),
      P(50, /\bcompany\b/),
      P(45, /\borganization\b/),
    ],
    contextPatterns: [P(20, /\b(work|employment|experience|professional)\b/)],
    negative: [
      /\b(previous|prior|former|next|website|url|address|location|size|industry|revenue|phone|email|e\s*mail|why|interested|cover|reference|school|university|college|desired|applying|type|name\s+of\s+reference)\b/,
    ],
  },
  {
    key: 'jobTitle',
    label: 'Job title',
    section: 'experience',
    valueKind: 'text',
    accepts: TEXTISH,
    autocomplete: ['organization-title'],
    patterns: [
      P(160, /\bjob\s+title\b/),
      P(150, /\bposition\s+title\b/),
      P(170, /\b(current|present)\s+(job\s+)?(title|position|role)\b/),
      P(100, /\boccupation\b/),
      P(80, /^title$/),
      P(65, /^position$/),
      P(60, /\brole\b/),
      P(50, /\btitle\b/),
      P(25, /\bposition\b/),
    ],
    contextPatterns: [P(20, /\b(work|employment|experience|professional)\b/)],
    negative: [
      /\b(applying|desired|preferred|interested|seeking|want|hear|mr|mrs|ms|dr|title\s+of\s+the\s+position|job\s+you|role\s+you)\b/,
    ],
  },
  {
    key: 'experienceStartDate',
    label: 'Experience start date',
    section: 'experience',
    valueKind: 'date',
    accepts: TEXT_ONLY,
    patterns: [
      P(175, /\b(employment|work|job|position)\s+start\b/),
      P(70, /\bstart\s+(date|month|year)\b/),
      P(60, /^(from|start)$/),
      P(65, /^since$/),
    ],
    contextPatterns: [
      P(65, /\b(work|employment|experience|professional|company|employer)\b/),
    ],
    negative: [/\b(education|school|college|university|academic|degree|graduation|availability|available|notice|when\s+can)\b/],
  },
  {
    key: 'experienceEndDate',
    label: 'Experience end date',
    section: 'experience',
    valueKind: 'date',
    accepts: TEXT_ONLY,
    patterns: [
      P(175, /\b(employment|work|job|position)\s+end\b/),
      P(70, /\bend\s+(date|month|year)\b/),
      P(60, /^(to|end|present|current)$/),
    ],
    contextPatterns: [
      P(65, /\b(work|employment|experience|professional|company|employer)\b/),
    ],
    negative: [/\b(education|school|college|university|academic|degree|graduation|availability|available|notice|start)\b/],
  },
  {
    key: 'currentlyEmployed',
    label: 'Currently employed',
    section: 'experience',
    valueKind: 'yesno',
    accepts: YESNO,
    patterns: [
      P(185, /\b(are\s+you\s+)?currently\s+(employed|working)\b/),
      P(170, /\b(still|presently)\s+(employed|working)\b/),
      P(160, /\bdo\s+you\s+currently\s+work\b/),
      P(150, /\bi\s+currently\s+work\s+(here|at|for)\b/),
      P(140, /\bcurrent\s+employment\b/),
      P(135, /\bcurrently\s+work\s+here\b/),
    ],
    negative: [
      /\b(title|company|employer|position|role|salary|location|date|start|end|duties|description|industry|address)\b/,
    ],
  },
  {
    key: 'jobDescription',
    label: 'Role description',
    section: 'experience',
    valueKind: 'longtext',
    accepts: LONG,
    patterns: [
      P(170, /\bjob\s+description\b/),
      P(155, /\brole\s+description\b/),
      P(155, /\b(work|professional)\s+experience\s+description\b/),
      P(165, /\bdescribe\s+your\s+(current|most\s+recent|last|present)\s+(role|position|job)\b/),
      P(150, /\bsummary\s+of\s+your\s+(work\s+)?experience\b/),
      P(140, /\b(responsibilities|duties)\b/),
      P(135, /\bdescribe\s+your\s+(work\s+experience|responsibilities|duties)\b/),
    ],
    negative: [
      /\b(with|using|python|java|javascript|sql|project|why|cover|additional|other|salary|authorized|sponsor)\b/,
    ],
  },

  // ----------------------------------------------------------------- Skills
  {
    key: 'skills',
    label: 'Skills',
    section: 'skills',
    valueKind: 'longtext',
    accepts: LONG,
    patterns: [
      P(170, /\b(key|technical|relevant|professional|top)\s+skills\b/),
      P(160, /\b(list\s+(your\s+)?skills|skills\s+list|skill\s+set|skills?\s+summary)\b/),
      P(145, /\bareas?\s+of\s+expertise\b/),
      P(130, /\bcompetenc(ies|y)\b/),
      P(120, /\bskills?\b/),
    ],
    negative: [/\b(level|years?|rate|rating|proficiency|type|category|language)\b/],
  },
  {
    key: 'languages',
    label: 'Languages',
    section: 'skills',
    valueKind: 'longtext',
    accepts: LONG,
    patterns: [
      P(170, /\b(language\s+skills|spoken\s+languages?|languages?\s+spoken)\b/),
      P(130, /\blanguages?\b/),
    ],
    negative: [/\b(programming|coding|code|proficiency|level|rating)\b/],
  },
  {
    key: 'certifications',
    label: 'Certifications',
    section: 'skills',
    valueKind: 'longtext',
    accepts: LONG,
    patterns: [
      P(175, /\b(licenses?\s+(and|&)\s+certifications?|certifications?\s+(and|&)\s+licenses?)\b/),
      P(165, /\bprofessional\s+certifications?\b/),
      P(155, /\blist\s+(your\s+)?certifications?\b/),
      P(150, /\bcertifications?\s+name\b/),
      P(125, /\bcertifications?\b/),
      P(115, /\blicen[cs]es?\b/),
    ],
    negative: [/\b(number|id|expiry|expiration|date|issuing|authority|type|state)\b/],
  },

  // ------------------------------------------------------------ Open-ended
  {
    key: 'additionalInfo',
    label: 'Cover letter / Additional info',
    section: 'additional',
    valueKind: 'longtext',
    accepts: LONG,
    patterns: [
      P(170, /\bcover\s+letter\b/),
      P(165, /\badditional\s+(information|info)\b/),
      P(160, /\b(anything\s+else|is\s+there\s+anything)\b/),
      P(160, /\bmessage\s+to\s+(the\s+)?(hiring\s+manager|recruiter|employer|team)\b/),
      P(155, /\bnote\s+to\s+(the\s+)?(hiring\s+manager|recruiter|employer|team)\b/),
      P(150, /\btell\s+us\s+anything\b/),
      P(140, /\badditional\s+comments?\b/),
      P(95, /^comments?$/),
    ],
    negative: [
      /\b(why\s+(do|are|would|did)|salary|authorized|sponsor|relocat|disability|veteran|gender|race|ethnicity|pronoun|how\s+did\s+you\s+hear|available|start\s+date|notice|referral|emergency)\b/,
    ],
  },
];

export const FIELD_BY_KEY: Record<string, FieldDef> = Object.fromEntries(
  FIELD_DEFS.map((def) => [def.key, def]),
);

export function getFieldDef(key: FieldKey): FieldDef | undefined {
  return FIELD_BY_KEY[key];
}

/** Autocomplete values that should be treated as equivalent to a token. */
export const AUTOCOMPLETE_ALIASES: Record<string, string> = {
  'given-name': 'given-name',
  'additional-name': 'additional-name',
  'family-name': 'family-name',
  name: 'name',
  nickname: 'nickname',
  email: 'email',
  tel: 'tel',
  'address-line1': 'address-line1',
  'address-line2': 'address-line2',
  'address-level2': 'address-level2',
  'address-level1': 'address-level1',
  'postal-code': 'postal-code',
  country: 'country',
  'country-name': 'country',
  organization: 'organization',
  'organization-title': 'organization-title',
  url: 'url',
};

/** Values that trigger an options-based bonus in the matcher. */
export const OPTION_HINTS: Record<string, RegExp> = {
  remotePreference: /\b(remote|hybrid|on\s*site|onsite|in\s*office)\b/,
  employmentType: /\b(full\s*time|part\s*time|contract|internship|temporary|freelance)\b/,
  degree: /\b(bachelor|master|doctor|phd|associate|high\s+school|diploma|mba|b\s*s|m\s*s|b\s*a|m\s*a)\b/,
  salaryPeriod: /\b(per\s+year|per\s+hour|per\s+month|annual|hourly|monthly|yearly)\b/,
  salaryCurrency: /^(usd|eur|gbp|cad|aud|inr|pkr|aed|chf|jpy|sgd|cny|nzd|zar|ngn|php|myr|bdt|egp|sar)$/,
  howDidYouHear: /\b(linkedin|indeed|referral|company\s+website|job\s+board|friend|glassdoor|handshake)\b/,
};
