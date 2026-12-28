# JobFill

A Chrome side panel for job applications. Fill from a local profile, learn recurring answers as you type and draft open-ended responses with an optional AI provider. You submit the application yourself.

**[Download JobFill 0.4.4 for Chrome](https://github.com/onikchugh007/JobFill/raw/refs/heads/main/release/JobFill-0.4.4-chrome.zip)** · [Installation](#installation) · [Automatic learning](#automatic-learning) · [AI autofill](#ai-autofill) · [Development](#development)

<table>
<tr>
<td><img src="docs/screenshots/auto-fill.png" width="320" alt="JobFill automatically filled two remembered answers with Undo available"></td>
<td><img src="docs/screenshots/models.png" width="320" alt="Gemini provider and model dropdowns in the dark theme"></td>
</tr>
<tr><td>Automatic answers and Undo</td><td>Provider and model selection</td></tr>
</table>

## Installation

Chrome asks for **a folder**, not a file. The right folder has `manifest.json`, `background.js`, `autofill.js` and `sidepanel.html` directly inside it. You do not need to open or write a manifest. Windows may hide the .json extension and show just **manifest**.

### Option 1 — Download the extension ZIP

1. [Download JobFill-0.4.4-chrome.zip](https://github.com/onikchugh007/JobFill/raw/refs/heads/main/release/JobFill-0.4.4-chrome.zip).
2. In Windows File Explorer, open **Downloads**, right-click the ZIP and choose **Extract All**. Choose a permanent folder such as `Documents\JobFill-0.4.4-chrome`.
3. Open Chrome and type `chrome://extensions/` in the address bar. Turn on **Developer mode** at the top right.
4. Click **Load unpacked**. Select the extracted **JobFill-0.4.4-chrome** folder and click **Select Folder**. Chrome's folder picker can hide all files. Check the contents in File Explorer if unsure.
5. Open the puzzle icon in Chrome, pin JobFill and click it on your job application. Enter details in **Profile** and keep **Fill** or **Profile** open while applying.

### Option 2 — If you clicked GitHub Code → Download ZIP

Extract **JobFill-main.zip**. Open **JobFill-main** and find the [install-chrome folder](install-chrome). Its [manifest.json](install-chrome/manifest.json) is already built. Select **install-chrome** in Chrome's **Load unpacked** dialog. The path usually ends in `JobFill-main\install-chrome` or `JobFill-main\JobFill-main\install-chrome` if Windows added an extra folder. The repository root, public and release folders are not loadable extensions.

### Updating without losing your profile

First export a backup in **Settings**. Copy the contents of the new extension folder into the existing unpacked folder, replacing the old files. Go to `chrome://extensions/`, click **Reload** on JobFill and refresh any open application pages. A separate install can have a different extension ID and empty storage. Import your backup if needed. Keep the extracted folder on disk.

## Automatic learning

Automatic learning is on by default. In **Settings**, keep **Learn and fill automatically** and **Custom answers** enabled. Turn on **Personal questions** to learn demographic and birth-date answers. These use your own exact answers, are saved in local backups and are excluded from AI drafting. Passwords, OTPs, payment details and government ID numbers remain manual.

If the panel does not recognize an HTTPS application, click **Enable learning on this application** in Fill. This applies only to the current page. Each completed eligible edit adds or updates an entry in **Profile → Custom answers**. A heading that mentions privacy or demographics no longer blocks unrelated fields.

Look for **Auto learning on** in Fill. JobFill checks for application-related terms in the HTTPS page title, hostname, path or form labels. On recognized application URLs the panel opens on Fill even with an empty profile. Detection is approximate. Keep the panel open only on pages you trust.

1. Answer a supported question, such as “Internship duration”, on the site. Pause for about one second or tab out of the field. Native dropdowns and radio buttons save on selection. Fill shows **Added to Profile → Custom answers** with the question. No save button is needed.
2. Open another recognized application with the same question. JobFill fills the blank automatically when it scans the form. There is no need to click **Remember answer** or **Fill** for these learned matches.
3. Edit the value yourself to update it for future applications. **Undo** restores values on the current page. To forget an answer, delete it in **Profile → Custom answers**.

JobFill reads the field after a typing pause or a committed change. Further edits update the same entry. It remembers the visible text of native choices. Matching ignores capitalization, common prompt wording and some punctuation. It keeps qualifiers such as a programming language or unit. It skips repeated questions, populated fields during automatic reuse, manual controls, sensitive prompts it recognizes and fields with site-specific rules. Typing a new value can replace a previously learned answer.

- **Settings → Learn and fill automatically** disables automatic capture and reuse. Turn this off before entering confidential or employer-specific responses. The extension cannot identify every sensitive prompt. Sites can read any value inserted into their forms before submission.
- **Settings → Custom answers** also controls matching of saved answers. The profile holds up to 250 entries, each up to 4,000 characters. Manual **Remember answer** remains available for supported fields.
- Automatic learning covers the active application and accessible application frames with site permission while **Fill** or **Profile** is open. Open Fill to reuse answers. It excludes checkboxes, files, unsupported widgets and certain legal, financial and personal questions. Some multi-step forms require **Scan page**. Use normal review for unrecognized pages and embedded forms.
- **Profile matches** and manually saved answers are shown for review. Pick the correct source, untick unwanted fields and click **Fill selected**. Site corrections take priority. Review the website before submitting.

### Dropdowns and radio buttons

JobFill can learn visible selections from native controls and supported accessible dropdowns and radio groups. Some custom controls expose a readable selection but require manual interaction to fill. A saved choice is shown beside matching manual dropdowns when available.

Already chose your answers? Open **Profile → Find answers on this page**, check the labels and values, and choose **Add to Custom answers** for each selection you want to keep. This reads supported text and choice fields in accessible application frames. If a widget has no accessible label or selected value, add the question manually in Profile.

### If Custom answers is empty

Open **Profile**. Answer memory shows the current connection, field count and frame count. If access is missing, click the extension icon on the application tab. For embedded job forms, inspect **Settings → Site access**. Grant access only on sites you trust. JobFill checks for missed edits after typing stops, including dropdowns that replace their controls.

Use **Find answers on this page** to review eligible existing answers. **Import answers only** merges an array of JSON objects containing `question` and `answer` strings, without replacing existing entries or profile fields. Use only trusted files because imported answers can be reused automatically. This is separate from the full backup import in Settings.

## AI autofill

Open **Fill → AI autofill**. AI is optional and separate from automatic answer memory.

1. Choose OpenAI, Gemini, Claude, OpenRouter or a custom OpenAI-compatible HTTPS chat completions endpoint.
2. Pick a model from the dropdown. Each built-in provider remembers your last selection locally. Preset availability varies by account. After entering a key, **Load provider models** requests the provider’s model list. For custom providers this requires a compatible `/models` route. Select a chat-capable model.
3. Enter your own key in the panel. Only use a trusted endpoint. Your key stays in panel memory, is excluded from backups and clears when the panel closes or the provider changes.
4. Check eligible unanswered questions and open **Preview shared data**. Click **Generate answers** to send the selected questions, options and career details to the provider. Fees and provider data policies may apply.
5. Review the drafts, correct mistakes and clear unwanted responses. Click **Fill AI answers**. Verify all facts before submission.

Ordinary matching and learning work locally. Loading models and generating drafts require network access. Provider browser restrictions, quotas or unsupported models may prevent requests. Never commit API keys or profile backups.

## Privacy and controls

Profile data, answers, settings and site rules live in Chrome extension local storage. Built-in model selections use panel local storage. Use **Settings** to export or import a backup, clear site rules, toggle automatic rescanning or erase saved data. Backups contain personal information. Keep them private.

JobFill uses Manifest V3 with storage, activeTab, scripting and sidePanel permissions. By default click the toolbar icon on each application to grant access. Optional all-sites access supports switching tabs and scanning permitted frames. Restricted browser pages cannot be scanned. JobFill never submits applications.

## Development

Use Node.js 24 and npm. Run these commands from the repository root.

```sh
npm ci
npm run dev
npm run compile
npm test
npm run build
npm run zip
```

Load `.output/chrome-mv3` unpacked for development. The packaged build appears in `.output/jobfill-0.4.4-chrome.zip`.

| Location | Responsibility |
| --- | --- |
| entrypoints/sidepanel | React UI, profile, memory, model selection and settings |
| entrypoints/autofill.ts | Form change notifications, field validation, fill and undo |
| lib/dom | Scanning and native controls |
| lib/memory.ts and lib/matcher.ts | Application detection, reusable questions and matching |
| lib/ai.ts | Provider requests, model lists and draft validation |
| lib/storage.ts and lib/profile.ts | Storage, import, normalization and backup |

The 0.4.4 suite includes 108 tests. Provider requests are mocked. For a browser smoke test, answer a text field and native dropdown on one sample application, then visit a second form with the same questions. Confirm automatic reuse, Undo, sensitive-field exclusions and model switching.

## License

[MIT](LICENSE)
