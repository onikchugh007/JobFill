# JobFill — Job Application Autofill

**Fill job applications in seconds from a profile that never leaves your computer.**

JobFill is a Chrome (Manifest V3) side-panel extension that fills job application forms from a profile saved on your own machine. It works on any website — no job board is hardcoded — and it **never submits a form for you**. You review every field, press Fill, check the page, and click Submit yourself.

[![Chrome MV3](https://img.shields.io/badge/Chrome-MV3%20%C2%B7%20116%2B-3b5875)](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
[![Version](https://img.shields.io/badge/version-0.1.0-d0482a)](package.json)
[![Tests](https://img.shields.io/badge/tests-82%20passing-2b6a4b)](lib/__tests__)
[![License](https://img.shields.io/badge/license-MIT-1c1a16)](LICENSE)

- **You stay in control.** JobFill scans the page, shows every field it found and the exact value it would use, and only fills the fields you leave ticked.
- **No account, no server, no analytics.** Your profile, settings and remembered site choices live in `chrome.storage.local` on this device.
- **Safe by default.** Passwords, payment details, government IDs, demographic / equal-opportunity questions, file uploads and custom dropdowns are never filled. They are listed in the review with a **Manual** badge.

---

## Contents

- [Screenshots](#screenshots)
- [Download and install](#download-and-install)
- [Quick start](#quick-start)
- [Using JobFill](#using-jobfill)
- [Permissions and privacy](#permissions-and-privacy)
- [What JobFill never fills automatically](#what-jobfill-never-fills-automatically)
- [How matching works](#how-matching-works)
- [Known limitations](#known-limitations)
- [Troubleshooting and FAQ](#troubleshooting-and-faq)
- [Development](#development)
- [Contributing](#contributing)
- [License](#license)

---

## Screenshots

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/fill-light.png" width="210" alt="Fill tab showing scanned fields, confidence badges and value previews" /><br /><sub><b>Fill</b> — review every field before anything is typed</sub></td>
    <td align="center"><img src="docs/screenshots/fill-filled.png" width="210" alt="Fill tab after filling, with green filled fields and an Undo action" /><br /><sub><b>Filled</b> — green rows, per-field status and Undo</sub></td>
    <td align="center"><img src="docs/screenshots/profile-light.png" width="210" alt="Profile tab with completeness bar and collapsible sections" /><br /><sub><b>Profile</b> — sectioned details with a completeness bar</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/settings-light.png" width="210" alt="Settings tab with fill toggles, site access and backup options" /><br /><sub><b>Settings</b> — toggles, site access, backup and privacy</sub></td>
    <td align="center"><img src="docs/screenshots/fill-dark.png" width="210" alt="Fill tab in dark theme" /><br /><sub><b>Dark theme</b> — one click from the header toggle</sub></td>
    <td align="center"><img src="docs/screenshots/fill-mobile.png" width="210" alt="Fill tab at a narrow 320px side panel width" /><br /><sub><b>Narrow panel</b> — holds up at 320&nbsp;px wide</sub></td>
  </tr>
</table>

---

## Download and install

JobFill is not on the Chrome Web Store. You install it as an **unpacked extension** in developer mode — either from the ready-made zip (no coding, no Node.js) or by building it from source.

**Requirements:** Google Chrome or a Chromium-based browser **version 116 or newer** on Windows, macOS or Linux. (Built and tested on Chrome; the manifest sets `minimum_chrome_version: 116`.)

### Option A — Install the ready-built zip (recommended)

1. **Download the extension zip.**
   [Download `JobFill-0.1.0-chrome.zip`](release/JobFill-0.1.0-chrome.zip) — open the link, then click the **Download** button on GitHub. (You can also open [`release/JobFill-0.1.0-chrome.zip`](release/JobFill-0.1.0-chrome.zip) in the repository and click the download icon.)
2. **Unzip it to a permanent folder** that you will not delete or move, for example:
   - Windows: `C:\Users\<you>\JobFill`
   - macOS / Linux: `~/JobFill`

   After unzipping, `manifest.json` must sit **directly inside** that folder (next to `background.js`, `autofill.js`, `sidepanel.html`, `chunks/`, `assets/` and `icon/`). On Windows, "Extract All" may create a folder named `JobFill-0.1.0-chrome` — use that folder, or rename it.
3. **Open Chrome's extensions page.** Type `chrome://extensions` in the address bar and press Enter.
4. **Turn on Developer mode** (the switch in the top-right corner).
5. **Click Load unpacked** (top-left) and select the folder that contains `manifest.json`.
6. **Pin JobFill.** Click the puzzle-piece icon in Chrome's toolbar and press the pin next to **JobFill** so its icon stays visible.
7. **Open a job application** and click the **JobFill** icon while you are on that tab. The side panel opens on the right.

> Chrome keeps the extension loaded from that folder, so don't delete it afterwards. To update later, download the newer zip, replace the files in the same folder, and press the reload icon on the JobFill card in `chrome://extensions`.
>
> Chrome may mention "Developer mode extensions" on startup. That is normal for any unpacked extension; keep it enabled.

### Option B — Build from source

**Requirements:** [Node.js](https://nodejs.org/) **20 or newer** (built with Node 22) and npm, plus Chrome 116+.

```bash
git clone https://github.com/onikchugh007/JobFill.git
cd JobFill
npm install
npm run build
```

`npm run build` creates the unpacked extension in `.output/chrome-mv3` (Windows: `.output\chrome-mv3`).

Then follow steps 3–7 above, choosing `.output/chrome-mv3` in **Load unpacked**.

Useful extra commands:

```bash
npm run zip       # build + zip -> .output/jobfill-0.1.0-chrome.zip
npm run dev       # WXT dev server with live reload
npm run compile   # TypeScript type-check
npm test          # 82 unit + smoke tests, no browser needed
```

> **Windows PowerShell note:** if you see `npm.ps1 cannot be loaded because running scripts is disabled`, use `npm.cmd install`, `npm.cmd run build` (and similarly `npm.cmd test`), or run the commands from Git Bash / Command Prompt.

Without cloning, you can also press **Code → Download ZIP** on the GitHub repository page, extract it, open a terminal in that folder and run `npm install` then `npm run build`.

---

## Quick start

1. **Open the side panel on the application tab** — click the JobFill icon in the toolbar while you are on the application page.
2. **First time only: open the Profile tab** and enter the details you want JobFill to use. Only enter what you are comfortable storing on this computer. Everything saves as you type.
3. **Open the Fill tab.** JobFill scans the page automatically and lists every field it understands.
4. **Review the list.** Each row shows where the value comes from and exactly what will be typed. Untick anything you want to handle yourself, or pick a different saved value from the dropdown.
5. **Press Fill N selected.** Only ticked fields are touched.
6. **Check the page**, complete anything marked **Manual**, and click the website's Submit button yourself. JobFill never clicks Submit, Next, or any other page button.
7. **Changed your mind?** Press **Undo** to put the previous values back.

---

## Using JobFill

### Header and theme toggle

The top-right corner has a two-part sun / moon switch. **White is the default theme** (even if your system is in dark mode); click the moon for a warm dark theme. Your choice is saved locally under `jobfill.theme.v1` and restored next time.

The three numbered tabs are **01 Profile**, **02 Fill** and **03 Settings**. Returning users (with profile data saved) land on **Fill**; first-time users start on **Profile**.

### Profile tab

Your saved details, grouped into collapsible sections:

| Section | What you can save |
| --- | --- |
| **Basics** | First / last name, optional middle and preferred name, email, phone |
| **Address** | Street address (plus optional line 2), city, state / province, ZIP / postal code, country |
| **Links** | LinkedIn, GitHub, portfolio / website |
| **Work eligibility** | Authorized to work, visa sponsorship needed, willing to relocate, employment type, available start date, notice period |
| **Job preferences** | Desired salary, currency, salary period, work style (remote / hybrid / on-site / flexible), preferred locations, "How did you hear about us?" |
| **Education** | School / university, degree, field of study, GPA, start and end dates |
| **Experience** | Current company, job title, start and end dates, currently employed there?, role description |
| **Skills** | Skills, languages, certifications |
| **Open-ended** | Reusable cover letter / additional information |
| **Custom answers** | Up to 40 of your own question + answer pairs |

- Changes **save immediately** — there is no Save button.
- Invalid email or URL entries show a small inline warning.
- The **Profile completeness** card shows how much of the key information is filled in.
- **Custom answers** match a field when the question keywords (comma-separated) appear in the field's label. A dedicated profile field always wins over a custom answer.

### Fill tab

- **Page card** — shows the current hostname, page title, frame type and how many fields were found, with a **Scan page** button.
- **Automatic scanning** — scans when the panel opens on a page, when the active tab changes (if Chrome lets JobFill read the new tab), and (by default) when the page adds or removes form fields on multi-step forms.
- **Summary and filters** — the bar shows how many fields were found and how many are marked to fill. Use the **All / Selected / Review / Manual** chips to focus.
- **Review rows** — each row shows:
  - a checkbox (tick / untick what gets filled);
  - the field label and a **Required** marker where applicable;
  - a confidence badge — **High**, **Medium** or **Low** — plus **Remembered** (a site rule you saved earlier), **Your choice** (a manual remap), **Missing value** (nothing in your profile for it) or **Manual**;
  - a dropdown to pick a different saved value or **Do not fill**;
  - a preview of the exact value that will be typed;
  - the section context from the page.
- **Confidence defaults** — High and Medium matches are ticked; Low matches are listed but unticked for you to review.
- **Fill N selected** — fills only the ticked fields using native setters and `input` / `change` events, so React, Vue and Angular controlled inputs pick up the value. Filled fields are outlined green with a status under the row; fields that failed or were reverted are outlined amber and flagged.
- **Undo** — restores the values that were on the page before JobFill filled them and removes the highlights.
- **Multi-step forms and iframes** — when the page changes, JobFill rescans automatically (or offers a rescan if you turned that off). Application forms embedded in cross-domain iframes are scanned when all-sites access is allowed.
- **If the panel says it cannot read the page**, see [Troubleshooting](#troubleshooting-and-faq).

### Settings tab

| Group | What it controls |
| --- | --- |
| **What JobFill may fill** | Turn whole categories on or off without deleting data: *Work eligibility & availability*, *Job preferences*, *Salary details*, *Custom answers*. |
| **Behavior** | *Remember my corrections* — save per-site remaps/skips when you change a field in Fill. *Rescan when the page changes* — automatic rescans on multi-step forms. |
| **Site access** | Explains the permission model and lets you grant or remove the optional all-sites permission. |
| **Remembered field choices** | Shows how many rules are saved and on which hosts; lets you clear them. |
| **Backup & data** | **Export backup** (JSON file), **Import backup** (replaces everything after a confirmation prompt), **Erase all JobFill data**. |
| **Privacy & safety** | A reminder of what is never filled automatically, where data lives, and the version number. |

### Remembered site choices

When **Remember my corrections** is on and you remap a field or choose **Do not fill** in the Fill tab, JobFill saves that choice for that site only. Rules are keyed by the hostname (lowercase, without `www.`), the field's normalized label and its section context, so generic labels like "Start date" stay specific to the right section. A remembered rule that points to a profile value you later cleared falls back to normal matching.

---

## Permissions and privacy

| Permission | Why it is needed |
| --- | --- |
| `storage` | Save your profile, settings, site rules and theme in `chrome.storage.local`. |
| `sidePanel` | Show the JobFill interface in Chrome's side panel. |
| `scripting` | Inject the small `autofill.js` script into the tab when you scan or fill. |
| `activeTab` | Chrome's minimal, on-demand grant: when you click the JobFill toolbar icon, Chrome lets JobFill read that one tab — no install-time warning about browsing data. |
| `http://*/*`, `https://*/*` (**optional**) | Only requested if you click **Allow on all sites** in Settings. Lets JobFill scan automatically when you switch tabs and reach application forms embedded in iframes from other domains. |

- **No data leaves your device.** There is no network code, no account and no telemetry. The only host access is injecting `autofill.js` into pages you explicitly scan or fill.
- **Storage** uses four keys in `chrome.storage.local`:
  - `jobfill.profile.v1` — your profile
  - `jobfill.settings.v1` — fill and behavior toggles
  - `jobfill.siteRules.v1` — remembered per-site choices
  - `jobfill.theme.v1` — your light / dark theme choice

  **Erase all JobFill data** resets the profile, settings and site rules to their defaults; the theme preference is kept.
- **Backups are not encrypted.** The exported JSON file contains your profile and settings in plain text — keep it somewhere private. Importing replaces your profile, settings and remembered choices (after a confirmation prompt).
- **Without all-sites access**, JobFill can only read the tab where you opened it from the toolbar icon, and only the main frame (not cross-origin iframes). It tells you when it needs that access: either click the JobFill icon on the application tab or allow all sites in Settings.

---

## What JobFill never fills automatically

These are still shown in the review list with a **Manual** badge so you know they exist, but JobFill leaves them untouched:

- **Passwords, hidden inputs and login fields** — the scanner skips them entirely.
- **Government and financial identifiers** — Social Security / national ID / tax ID, passport, driver's license, date of birth, credit card / bank account details, CVV and similar.
- **Demographic and equal-opportunity questions** — gender, race, ethnicity, veteran or disability status, sexual orientation, pronouns, marital status, religion, political affiliation, etc.
- **File uploads** (resume, cover letter, attachments) — JobFill does not attach files. Upload them yourself.
- **Custom widgets it cannot safely operate** — custom dropdowns (`role="combobox"`), rich-text editors (`contenteditable`), multi-select `<select multiple>` lists, and non-native controls.

And of course: **JobFill never clicks Submit, Next, or any other button on the page.**

---

## How matching works

The matcher (`lib/matcher.ts`) is a pure function that scores every fillable field against the profile catalog (`lib/catalog.ts`):

1. **Site rules first.** A remembered mapping for this host + label (+ section context) wins; **Do not fill** rules hide the suggestion.
2. **Autocomplete hints** (`autocomplete="given-name"`, `email`, `tel`, …) are the strongest signal.
3. **Label patterns** look at the field's label, placeholder, name, id and surrounding section context. Negative patterns prevent dangerous guesses — for example "Emergency contact name" is never filled with your own name, and "I do not require sponsorship" is never treated as needing sponsorship.
4. **Choice fields** (selects, radios) also get a bonus when their *options* look like a known set: Remote / Hybrid / On-site, Full-time / Part-time / Contract, degree names, salary periods (per year / month / hour), currency codes or names, and common "How did you hear about us?" sources.
5. **Custom answers** match by comma-separated keywords against the question label; a dedicated profile field wins over a custom answer.
6. **Ambiguity is downgraded.** If the top two different answers score within 12 points (and the best score is below 160), confidence drops a level, so near-ties are either left unticked or flagged for review instead of guessed.

Thresholds: high ≥ 105, medium ≥ 60, low ≥ 38. High and medium matches are ticked by default; low matches are listed but unticked.

When filling, the value is matched against the live options with exact, then word-boundary alias matching (`Bachelor's Degree` ↔ `Bachelor of Science`, `On-site` ↔ `onsite`, `CA` ↔ `California`, `USD` ↔ `US Dollar`, and so on). Number inputs get commas stripped; date/month inputs accept `YYYY-MM(-DD)`, `MM/YYYY`, `Mon YYYY` and `YYYY`.

---

## Known limitations

- **Resume / cover letter upload:** not attached automatically. File inputs are listed as **Manual** for you to upload. (This build does not store file bytes.)
- **Non-native forms:** sites that build their forms entirely out of div-based dropdowns, shadow DOM components, or cross-origin iframes (without all-sites access) may show zero fields or only their native inputs.
- **Supported pages:** JobFill only works on regular `http(s)://` pages — not on `chrome://` pages, the Chrome Web Store, local `file://` pages or PDFs.
- **Verification is short:** success is checked with a quick post-fill read of the field; always give the whole form a final look before submitting.
- **Single profile:** one profile per browser profile; use **Export backup** / **Import backup** to move it.

---

## Troubleshooting and FAQ

**The Fill tab says it can't read the page, or shows "No readable page".**
Chrome only reveals a tab's address to the extension after you grant access. Open the side panel by clicking the **JobFill toolbar icon while on the application tab**, or go to **Settings → Site access → Allow on all sites**. Also make sure the page is a normal `http(s)://` site, not `chrome://`, a PDF or the Chrome Web Store.

**I just installed or reloaded the extension and scanning does nothing.**
Refresh the application tab once, then click **Scan page**. Tabs that were already open before the extension was installed/reloaded need a refresh.

**The panel opens on Profile instead of Fill.**
That happens until you save at least some profile data. Once anything is filled in, the panel opens on Fill.

**Some fields are missing from the list.**
Those controls may be non-native widgets (custom dropdowns, rich-text editors, multi-select lists) — they show as **Manual** when detected and are never auto-filled. Cross-domain iframes need all-sites access. Try **Scan page** after the form finishes loading; on multi-step forms check that **Rescan when the page changes** is on.

**A field is unticked or shows "Missing value".**
Low-confidence matches start unticked, and fields with no matching profile value have nothing to fill. Add the value in **Profile**, or choose a different value from the row's dropdown. If a category toggle is off in **Settings** (for example Salary details), those fields won't be suggested.

**A field is always skipped or mapped to the wrong thing.**
Choose the right value from the dropdown, or **Do not fill**. With **Remember my corrections** on, JobFill remembers that choice for this site. To start over, open **Settings → Remembered field choices → Clear**.

**The website rejected or cleared a filled value.**
Some sites use custom validation or widgets that ignore programmatic input. JobFill runs a short check after filling and marks those fields amber. Fill them by hand; **Undo** restores the previous values.

**Can it upload my resume?**
No. Resume, cover letter and all file inputs are intentionally manual-only and listed as **Manual**. Upload them yourself.

**Does JobFill ever submit the form?**
Never. It only sets values on individual form controls. You review the page and click Submit yourself.

**Where is my data stored? Is it synced between computers?**
Only in this Chrome profile's local extension storage (`chrome.storage.local`). Nothing is synced or sent anywhere. Use **Export backup** and **Import backup** to move your data.

**How do I update JobFill?**
Build-from-source: `git pull`, `npm install`, `npm run build`, then press reload on the JobFill card in `chrome://extensions`. Zip install: replace the files in your unpacked folder with the newer release and press reload. If you use a newer release zip, extract it into the same folder so old hashed assets are replaced.

**How do I completely remove it and my data?**
**Settings → Erase all JobFill data**, then remove the extension from `chrome://extensions` and delete the unpacked folder. Export a backup first if you want to keep your profile.

**Does it work in Edge, Brave or other Chromium browsers?**
It is built and tested for Chrome 116+. Other Chromium browsers may work if they support Manifest V3 side panels (`chrome.sidePanel`), but they are not officially supported.

---

## Development

Requirements: Node.js 20+ (built with Node 22.17), npm 10+, Chrome 116+ for manual testing.

```bash
npm install       # install dependencies (postinstall runs wxt prepare)
npm run dev       # WXT dev server with live reload
npm run compile   # TypeScript type-check (tsc --noEmit)
npm test          # Vitest: 82 tests in 7 files (unit + side panel smoke test)
npm run build     # production build -> .output/chrome-mv3
npm run zip       # build + zip -> .output/jobfill-0.1.0-chrome.zip
```

> Re-run `npx wxt prepare` whenever you add or rename an entrypoint; it regenerates `.wxt/` types.

### Project structure

```
entrypoints/
  background.ts               Opens the side panel on toolbar click
  autofill.ts                 Unlisted content script -> /autofill.js (scan, fill, undo, page-change notifications)
  sidepanel/
    index.html, main.tsx      Side panel entry
    App.tsx                   Tabs, theme, in-memory data, immediate saves, export/import/reset, toasts
    app.css                   "Paper form" theme (white default, dark via :root[data-theme='dark'])
    components/
      ProfileEditor.tsx       Profile form, completeness card, custom answers
      FillPanel.tsx           Page context, scan, review list, remaps, fill, undo
      SettingsPanel.tsx       Autofill toggles, behavior, site access, backup, privacy
      ui.tsx                  Toast and Toggle primitives
    lib/targets.ts            Encode/decode targets, dropdown option groups
  __tests__/
    App.smoke.test.tsx        Renders the side panel in jsdom against mocked Chrome APIs
lib/
  types.ts                    Shared contracts and defaults
  catalog.ts                  Field definitions, label patterns, sections, autocomplete aliases
  text.ts                     Text normalization helpers
  profile.ts                  Profile/settings/rules normalization, value resolution, completion
  matcher.ts                  Pure matching engine
  storage.ts                  chrome.storage.local load/save/export/import/reset
  theme.ts                    Light/dark theme type, storage and <html data-theme> helpers
  chrome.ts                   Tabs, permissions, scripting injection, messaging helpers
  dom/scan.ts                 DOM scanner (produces ScannedField + live element map)
  dom/fill.ts                 Native setters, choice matching, highlights, verification, undo
  __tests__/                  Vitest suites (matcher, scanner, filler, storage, targets, theme)
public/icon/                  Extension icons (16, 32, 48, 96, 128 px)
docs/screenshots/             Screenshots used in this README
release/                      Prebuilt JobFill-0.1.0-chrome.zip
.github/workflows/ci.yml      CI: compile, test, build + zip, upload artifact
```

### Architecture notes

- The side panel is a normal Chrome page; the web page itself is only touched by `autofill.js`, injected on demand with `chrome.scripting.executeScript`. The content script keeps the latest scan state and the fill session (original values, highlights) in memory per frame.
- Messages are `JOBFILL_PING`, `JOBFILL_SCAN`, `JOBFILL_FILL`, `JOBFILL_UNDO`, `JOBFILL_GET_STATE` (panel → frame) and `JOBFILL_PAGE_CHANGED` (frame → panel).
- Fill instructions carry the exact `{ raw, display }` value shown in the review list, and the content script re-checks safety (never fills sensitive / manual / file / custom fields) regardless of what the panel asks.
- Site rules are keyed by lowercase host without `www.` and by a normalized label (plus section context for generic labels like "Start date").
- The theme is applied via `document.documentElement.dataset.theme` (`light` or `dark`) and saved under `jobfill.theme.v1`; `index.html` declares `color-scheme: light` so white is the default regardless of OS settings.
- The `autofill.js` MutationObserver only notifies the panel about page changes when an added or removed node is (or contains) a form control.

### Tests

`npm test` runs 82 tests across 7 files — no browser required:

- `lib/__tests__/matcher.test.ts` — matching rules, aliases, ambiguity handling
- `lib/__tests__/scan.test.ts` — DOM scanning, labels, autocomplete hints, skipped inputs
- `lib/__tests__/fill.test.ts` — native setters, choice matching, events, verification, undo
- `lib/__tests__/storage.test.ts` — load/save, export/import validation, reset
- `lib/__tests__/targets.test.ts` — target encoding/decoding and option groups
- `lib/__tests__/theme.test.ts` — light default, dark persistence, `<html data-theme>`
- `entrypoints/__tests__/App.smoke.test.tsx` — side panel in jsdom: first-run tab, scan → fill → undo, theme toggle and saved theme

GitHub Actions (`.github/workflows/ci.yml`) runs compile, tests and the zip build on every push and pull request to `main`, and uploads the zip as a workflow artifact.

### Manual test checklist

1. `npm run build`, load `.output/chrome-mv3` unpacked, open a job application form (for example any Greenhouse / Lever style form) in a tab and click the JobFill icon.
2. Without all-sites permission, confirm the warning banner appears if Chrome hides the tab URL; click the toolbar icon on the tab to grant on-demand access, or click **Allow on all sites**.
3. Fill in the Profile tab (name, email, phone, a degree, work style) and return to Fill → **Scan page**.
4. Confirm fields are listed with badges and value previews; remap one field and confirm it becomes "Your choice" (and "Remembered" after rescan); choose **Do not fill** on another and confirm it is unticked.
5. Click **Fill N selected**; confirm fields are filled and outlined green, statuses appear, and nothing was submitted or clicked besides form controls.
6. Click **Undo**; confirm original values and highlights are restored.
7. Confirm sensitive fields (SSN, date of birth, gender), file uploads and custom dropdowns show **Manual** and are never modified.
8. Export a backup, erase all data, then import the backup and confirm the profile returns.
9. In Settings, toggle a category off and rescan; confirm those fields are no longer suggested.
10. Toggle the sun / moon switch in the header; confirm the theme changes instantly and is still selected after closing and reopening the side panel.

---

## Contributing

Issues and pull requests are welcome on [github.com/onikchugh007/JobFill](https://github.com/onikchugh007/JobFill).

Before opening a pull request:

```bash
npm run compile
npm test
npm run build
```

- Keep the matcher generic — no site-specific hardcoding.
- Never add code that submits a form, uploads files, or sends profile data off the device.
- New fillable fields belong in `lib/catalog.ts`, with tests in `lib/__tests__/matcher.test.ts`.

---

## License

[MIT](LICENSE) © 2026 onikchugh007

JobFill is an independent tool and is not affiliated with any job board or applicant tracking system. Always review the filled form before submitting.
