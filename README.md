# JobFill

A Chrome side panel for job applications. Fill from a local profile, learn recurring answers as you type and draft open-ended responses with an optional AI provider. You submit the application yourself.

**[Download JobFill 0.4.0 for Chrome](https://github.com/onikchugh007/JobFill/raw/refs/heads/main/release/JobFill-0.4.0-chrome.zip)** · [Installation](#installation) · [Automatic learning](#automatic-learning) · [AI autofill](#ai-autofill) · [Development](#development)

<table>
<tr>
<td><img src="docs/screenshots/auto-fill.png" width="320" alt="JobFill automatically filled two remembered answers with Undo available"></td>
<td><img src="docs/screenshots/models.png" width="320" alt="Gemini provider and model dropdowns in the dark theme"></td>
</tr>
<tr><td>Automatic answers and Undo</td><td>Provider and model selection</td></tr>
</table>

## Installation

1. Download the [Chrome ZIP](release/JobFill-0.4.0-chrome.zip) and extract it to a permanent folder.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Choose **Load unpacked** and select the folder containing `manifest.json`.
4. Pin JobFill, open an application and click the extension icon.
5. Add your details in **Profile**. Switch to **Fill** and leave it open while completing applications.

**Updating an existing installation** — Export a backup from Settings first. Replace the files inside the same unpacked folder, click **Reload** on the JobFill extension card and refresh open application tabs. Loading a separate folder may create an independent profile.

## Automatic learning

Automatic learning is on by default. Look for **Auto learning on** in Fill. JobFill checks for application-related terms in the HTTPS page title, hostname or path. Detection is approximate. Keep the panel open only on pages you trust.

1. Answer a supported question, such as “Internship duration”, on the site. Tab out of the field or choose a dropdown option. The panel shows a learning notification.
2. Open another recognized application with the same question. JobFill fills the blank automatically when it scans the form. There is no need to click **Remember answer** or **Fill** for these learned matches.
3. Edit the value yourself to update it for future applications. **Undo** restores values on the current page. To forget an answer, delete it in **Profile → Custom answers**.

JobFill listens for completed user changes, not individual keystrokes. It remembers the visible text of native choices. Matching ignores capitalization, common prompt wording and some punctuation. It keeps qualifiers such as a programming language or unit. It skips repeated questions, populated fields during automatic reuse, manual controls, sensitive prompts it recognizes and fields with site-specific rules. Typing a new value can replace a previously learned answer.

- **Settings → Learn and fill automatically** disables automatic capture and reuse. Turn this off before entering confidential or employer-specific responses. The extension cannot identify every sensitive prompt. Sites can read any value inserted into their forms before submission.
- **Settings → Custom answers** also controls matching of saved answers. The profile holds up to 250 entries, each up to 4,000 characters. Manual **Remember answer** remains available for supported fields.
- Automatic learning is limited to the main frame of the active application while **Fill** is open. It excludes checkboxes, files, custom widgets and certain legal, financial and personal questions. Some multi-step forms require **Scan page**. Use normal review for unrecognized pages and embedded forms.
- **Profile matches** and manually saved answers are shown for review. Pick the correct source, untick unwanted fields and click **Fill selected**. Site corrections take priority. Review the website before submitting.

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

Load `.output/chrome-mv3` unpacked for development. The packaged build appears in `.output/jobfill-0.4.0-chrome.zip`.

| Location | Responsibility |
| --- | --- |
| entrypoints/sidepanel | React UI, profile, memory, model selection and settings |
| entrypoints/autofill.ts | Form change notifications, field validation, fill and undo |
| lib/dom | Scanning and native controls |
| lib/memory.ts and lib/matcher.ts | Application detection, reusable questions and matching |
| lib/ai.ts | Provider requests, model lists and draft validation |
| lib/storage.ts and lib/profile.ts | Storage, import, normalization and backup |

The 0.4.0 suite includes 100 tests. Provider requests are mocked. For a browser smoke test, answer a text field and native dropdown on one sample application, then visit a second form with the same questions. Confirm automatic reuse, Undo, sensitive-field exclusions and model switching.

## License

[MIT](LICENSE)
