# Complexity

**A Chrome extension that checks statements on a web page against published fact-checks, highlights matches inline, and links directly to the original fact-check.**

![License: AGPLv3](https://img.shields.io/badge/license-AGPLv3-blue.svg)
![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285f4.svg)
![Chrome 116+](https://img.shields.io/badge/Chrome-116%2B-brightgreen.svg)
![No build step](https://img.shields.io/badge/build-none-lightgrey.svg)

<p align="center">
  <img src="docs/on-page.png" alt="A highlighted sentence on a news page with a False badge and a hover card showing who rated it and a link to the fact-check" width="760">
</p>

<p align="center"><sub>Illustrative mock-up. The page, claim, and fact-checking outlet are fictional.</sub></p>

> **Independent project.** Complexity is not affiliated with, endorsed by, or sponsored by Google or Perplexity AI, and is unrelated to the third-party "Complexity" extension for Perplexity AI. Here, "complexity" refers to *how much sourcing and context a claim requires to verify* (see [Claim complexity](#claim-complexity)). It is not a truth score.

---

## Contents

- [What it does](#what-it-does)
- [How it works](#how-it-works)
- [Install](#install)
- [Set up your API key](#set-up-your-api-key)
- [Using it](#using-it)
- [Reading the results](#reading-the-results)
- [Settings](#settings)
- [Privacy](#privacy)
- [Permissions](#permissions)
- [How requests are regulated](#how-requests-are-regulated)
- [Limitations](#limitations)
- [Project structure](#project-structure)
- [Development](#development)
- [Credits](#credits)
- [License](#license)

---

## What it does

- **Finds checkable statements** on the page you're reading and queries [Google's Fact Check Tools API](https://developers.google.com/fact-check/tools/api) to see if independent fact-checkers have already reviewed a matching claim.
- **Marks matches directly on the page** with an underline, a compact verdict badge (**False**, **Misleading**, **Unverified**, **Mostly true**), and a hover card showing who rated it, when, and a direct link to their review.
- **Gives you the full breakdown in the popup:** every flagged claim on the page, the underlying reviews, a side-by-side comparison of up to two sources, and a gauge showing how complex the claim is to verify.
- **Lets you override verdicts.** You can set your own verdict on any claim, saved locally in your browser.
- **Runs only on demand.** Nothing is scanned until you click the toolbar icon.
- **Sends minimal data.** Only short sentences leave your browser. No URLs, no cookies, and no account data. See [Privacy](#privacy).

<p align="center">
  <img src="docs/popup-screens.png" alt="Four popup screens: the Explore list of flagged claims, the verdict screen, the evidence review, and the claim complexity gauge" width="900">
</p>

<p align="center"><sub>Popup screens, left to right: Explore, Verdict, Evidence review, Claim complexity. Fictional data.</sub></p>

## How it works

```mermaid
flowchart LR
    A["You click the<br>toolbar icon"] --> B["Content script picks<br>up to 25 statements"]
    B --> C["Service worker:<br>cache, queue, daily cap"]
    C -->|"short sentence + your key"| D["Google Fact Check<br>Tools API<br>(or your own proxy)"]
    D --> C
    C --> E["Match by word similarity<br>against your strictness setting"]
    E --> F["Underline + badge<br>on the page"]
    E --> G["Popup shows<br>reviews and sources"]
```

1. **You click the toolbar icon.** The extension injects its scanner into the active tab via the `activeTab` permission and kicks off a scan.
2. **Statements are extracted.** The scanner walks paragraphs, headings, list items, blockquotes, and captions looking for sentences between 6 and 45 words (up to 280 characters). It prioritizes sentences with numbers, claim-oriented verbs ("says", "found", "causes", etc.), and proper nouns, ranks questions lower, and caps extraction at two sentences per paragraph. Navigation, footers, sidebars, forms, code blocks, and hidden elements are ignored.
3. **Each sentence is queried.** The service worker sends the sentence (trimmed to 200 characters) to the Fact Check Tools API through a rate-limited queue backed by a local cache and a daily request cap.
4. **Matches are scored.** The API returns published fact-checks related to the query. The extension compares the page sentence against each returned claim using word overlap (a Dice / overlap coefficient on lowercased tokens with English stop words stripped) and keeps the top match that passes your **strictness** threshold.
5. **Ratings are normalized.** Fact-checkers use all kinds of rating labels ("Pants on Fire", "Half True", "Mostly False", etc.). Complexity maps them onto four standardized verdicts and picks an overall verdict based on majority consensus (ties break toward the more severe rating).
6. **Results render inline and in the popup.** Matched sentences get underlined and badged on the page, the toolbar badge shows the total count colored by the most severe finding, and the popup lays out all the details.

## Install

Complexity is not published on the Chrome Web Store yet, so you load it as an unpacked extension. Requires **Chrome 116 or newer**.

1. Clone or download this repository and unzip it so you have the folder containing `manifest.json`.
2. Open `chrome://extensions` in Chrome.
3. Toggle **Developer mode** on in the top-right corner.
4. Click **Load unpacked** and select the folder containing `manifest.json`.
5. The options page opens automatically on install. Follow [Set up your API key](#set-up-your-api-key) next.
6. Optional: click the puzzle-piece icon in Chrome's toolbar and pin **Complexity**.

No build step, no bundler, and no dependencies to install.

## Set up your API key

Complexity uses **your own** Google API key so requests count against your own quota without routing through a middleman server.

1. Open the [Google Cloud console](https://console.cloud.google.com/apis/library/factchecktools.googleapis.com) and create or select a project.
2. Enable the **Fact Check Tools API** on that project.
3. Go to **APIs & Services -> Credentials** and create an **API key**.
4. **Restrict the key** to the Fact Check Tools API only so it cannot be abused for other Google services if leaked.
5. Paste the key into Complexity's setup page, click **Save**, and hit **Test connection**.

API usage is governed by [Google's API Terms of Service](https://developers.google.com/fact-check/tools/api), and quotas/pricing are managed by Google. Complexity also enforces its own local [daily request cap](#how-requests-are-regulated) (800 requests/day by default).

<p align="center">
  <img src="docs/options.png" alt="The Complexity setup page with fields for an API key, an optional backend URL, match strictness, fact-check language, ignored sites and a daily request limit" width="420">
</p>

**Using a custom backend instead of an API key:** The setup page includes an optional *Backend URL* field. If configured, Complexity sends the same parameters (`query`, `languageCode`, `pageSize`) to your endpoint **without** attaching an API key, expecting JSON matching Google's `claims:search` schema. The URL must use `https://` (`http://` is permitted only for `localhost` / `127.0.0.1`), and your server must return valid CORS headers for the extension origin. A reference proxy is **not included in this repo**.

## Using it

- **Click the toolbar icon** to scan the current page. Matches appear inline as underlined text with small verdict badges.
- **Hover or focus a highlight** to open the hover card showing the verdict, claim summary, reviewer name and date, a **View source link** button, and **Details** (which attempts to open the popup directly to that claim; if Chrome blocks programmatic popup opening, click the toolbar icon instead). Press `Esc` to dismiss the card.
- **Explore tab -> Scan this page again** scans the next batch of up to 25 statements (sorted by claim likelihood) so you can inspect longer articles deeper.
- **Check tab** lists every returned fact-check review as an evidence card.
- **Profile tab** contains the master enable/disable toggle, API connection status, and a shortcut to the full setup page.
- **⋮ menu** jumps directly to any view: Verdict, Compare sources, Source review, Evidence review, Set verdict, Claim complexity, Correction, or Sensitivity settings.
- **Correction -> Show original** scrolls back to the highlighted sentence on the page and pulses it.

Highlights are keyboard-navigable (the leading span of each flagged sentence is focusable and announced as a "fact-checked claim"), badges include screen-reader labels, and `prefers-reduced-motion` switches the "show original" pulse to a static outline.

## Reading the results

### Verdicts

Status is never conveyed by color alone. Every verdict pairs a distinct underline style, symbol, and text label:

| Verdict | Underline | Glyph | Mapped ratings |
|---|---|---|---|
| **False** | solid | `!` | Rated false, fake, hoax, fabricated, baseless, "pants on fire", and similar. |
| **Misleading** | wavy | `~` | Mostly false, half true, partly true, mixed, missing context, exaggerated, outdated, manipulated, miscaptioned, and similar. |
| **Unverified** | dotted | `?` | Missing rating text, or phrasing the keyword mapper doesn't recognize. |
| **Mostly true** | dashed | `✓` | Rated true, correct, accurate, mostly true, and similar. |

Verdict mapping is handled by keyword rules in `lib/verdicts.js`. Treat it as a quick triage label rather than a final judgment, and always read the linked fact-check.

### The popup screens

| Screen | What it shows | Data source |
|---|---|---|
| **Verdict** | Overall verdict, normalized claim wording, reviewing outlet, page image (if available), and link to the review. | The first returned review. |
| **Compare sources** | Up to two reviews side by side. *Matches headline* checks whether both ratings map to the same verdict. *Same date* checks whether both reviews were published within 3 days. *Same image* is always N/A since the API does not return image metadata. *Reliability* shows **High** only if the domain matches a small built-in list of established fact-checkers and newsrooms (`lib/sources.js`), otherwise **Not rated**. | The returned reviews. |
| **Source review** | A brief note about the claim's source. | Generated from a **verdict-based template** (plus the claimant field if returned by the API). It does not audit the hosting website. |
| **Evidence review** | Individual cards for each returned fact-check review. | The returned reviews. |
| **Set verdict** | Lets you assign your own verdict override. | Saved locally in your browser; updates the on-page badge immediately. |
| **Claim complexity** | A 0 to 100 gauge estimating verification difficulty. | Calculated locally (see below). |
| **Correction** | Corrected context alongside the original sentence from the page. | Built from the review's rating and title. |

When a page has zero flagged claims, the popup loads a built-in **sample claim** (badged *Sample*) so you can still explore every screen.

### Claim complexity

Claim complexity estimates **how much sourcing and context it takes to verify a claim**. It is **not** a truthfulness score. The 0 to 100 score combines three signals:

- **Multiple sources:** how many distinct outlets reviewed the claim.
- **Context needed:** increases when verdicts conflict, include "misleading", or involve longer claim text.
- **Expert input:** increases when reviewers appear on the built-in list of established outlets.

Scores of 66+ display as High, 33 to 65 as Medium, and under 33 as Low.

## Settings

Open settings from the popup (**Profile -> Advanced options**) or via `chrome://extensions -> Complexity -> Details -> Extension options`.

| Setting | Default | Description |
|---|---|---|
| **Fact Check Tools API key** | none | Your personal Google API key, stored locally in this browser profile only. |
| **Backend URL** | none | Optional custom proxy endpoint instead of a direct API key. See [Set up your API key](#set-up-your-api-key). |
| **Match strictness** | Balanced (0.45) | Minimum word-overlap score required to flag a sentence. Adjustable from 0.30 (Loose, more matches) to 0.70 (Strict, fewer matches). |
| **Language of fact-checks** | `en` | ISO language code sent to the API. |
| **Never scan these sites** | Gmail, Outlook (live and office), Google Docs, Drive and Calendar, Google Accounts, WhatsApp Web, Messenger | One domain per line; subdomains are excluded automatically. |
| **Daily request limit** | 800 | Hard daily ceiling on outbound API calls (50 to 9000). |
| **Test connection** | | Fires a single test request to verify your API key or backend URL. |
| **Clear cached results** | | Purges all cached fact-check lookups from local storage. |
| **Enabled** (popup -> Profile) | on | Master switch. Toggling off immediately clears all highlights from the page. |

## Privacy

Complexity has no user accounts, no analytics, and no telemetry. The extension makes only one type of outbound network request: looking up scanned sentences.

**What leaves your browser**

- Each extracted sentence (capped at 200 characters), sent over HTTPS to `factchecktools.googleapis.com` or your custom backend URL.
- Your API key in the query string (direct mode only).
- Your IP address, as with any standard HTTPS request.
- All requests use `credentials: 'omit'` and `referrerPolicy: 'no-referrer'`, so cookies and the current page URL are never sent.
- Up to 25 statements per scan (running additional scans sends subsequent batches).

**What is never scanned**

- Any page containing a password input (`input[type="password"]`).
- Non-HTTP(S) schemes (`chrome://`, `file://`, extension pages, etc.).
- Domains on your ignore list.
- Navigation menus, footers, sidebars, forms, code blocks, and hidden DOM nodes.
- Any tab before you explicitly click the toolbar icon.

**What stays on your device** (`chrome.storage`, never synced to your Google account)

| Data | Storage area | Retention |
|---|---|---|
| API key, strictness, language, ignore list, daily limit, enabled state | `storage.local` | Until modified or uninstalled |
| Cached lookups (up to 400 entries) | `storage.local` | 24 hours for matches, 1 hour for non-matches |
| Daily request counter | `storage.local` | Resets every 24 hours |
| Manual verdict overrides | `storage.local` | Until the extension is removed |
| Active tab scan results | `storage.session` | Cleared when the tab or browser closes |

Two additional privacy notes:

- Your API key is saved in plain local extension storage (`chrome.storage.local`), so make sure you restrict it solely to the Fact Check Tools API in Google Cloud.
- When a flagged page exposes an image (`og:image` or a figure image), the popup renders it directly from the hosting origin with no referrer. Clicking **Source review -> View more details** opens Google's Fact Check Explorer in a new tab with the claim query in the URL, and only on explicit click.

## Permissions

| Permission | Why it is required |
|---|---|
| `activeTab` | Grants temporary access to the current tab only after you click the extension icon. |
| `scripting` | Injects `content.js` and `content.css` into the active tab on demand. |
| `storage` | Persists settings, manual verdict overrides, and the lookup cache locally. |
| `https://factchecktools.googleapis.com/*` | Host permission for direct Fact Check Tools API requests. |

No static content scripts are injected across pages, no broad `<all_urls>` host permissions are requested, and no remotely hosted code is ever loaded.

## How requests are regulated

To keep page scans fast and protect your daily API quota, the background service worker enforces several safeguards:

- **Concurrency & pacing:** max 2 concurrent requests, spaced at least 250 ms apart, capped at 60 requests per minute.
- **Daily cap:** stops all outbound calls once your configured daily limit (default 800) is reached.
- **Local cache:** caches up to 400 lookups (24 hours for hits, 1 hour for misses).
- **In-flight deduplication:** identical concurrent queries share one request.
- **Timeouts:** 8-second abort timeout per request.
- **Adaptive backoff:** pauses the queue on HTTP `429` or `5xx` responses (respecting `Retry-After` headers when given).
- **Circuit breaker:** trips for 60 seconds after 3 consecutive network or server errors.
- **Navigation cleanup:** drops pending queued jobs for a tab immediately if you navigate away mid-scan.

## Limitations

Keep these constraints in mind when interpreting highlights:

- **Coverage depends on published fact-checks.** If no outlet has published a review for a claim, nothing gets flagged. Zero highlights does not mean every statement on a page is accurate.
- **Matching is lexical, not semantic.** Word-overlap matching can miss paraphrased claims or surface false positives. It also cannot distinguish whether an article is **promoting** a false claim or **quoting it to debunk it**, so debunking articles may still get highlighted. Bump up the strictness slider if you see noisy matches.
- **Verdicts are simplified summaries.** Labels are normalized from fact-checker rating strings using keyword rules (`lib/verdicts.js`). Always click through to read the actual review.
- **Source reliability and complexity scores are heuristics.** Both rely on simple rule-based checks over API metadata rather than independent editorial audits.
- **English stop-word tuning.** You can query other languages via settings, but stop-word filtering and matching thresholds are tuned primarily for English.
- **Bring your own API key** (or host your own proxy endpoint).
- **Chrome only.** Built and tested for Chrome 116+ (Manifest V3). Other Chromium browsers may work, though they have not been tested.

## Project structure

```text
complexity/
├── manifest.json               Manifest V3 config: permissions, popup, options page, service worker
├── background.js               Service worker: API requests, queue, cache, quota, matching, tab state
├── content.js                  Page scanner: sentence extraction, highlights, hover card (closed shadow DOM)
├── content.css                 Inline highlight and verdict badge styles
├── popup.html / .css / .js     Popup UI: Verdict, Compare, Source, Evidence, Set verdict, Complexity, Correction, Explore, Settings
├── options.html / .css / .js   Setup page: API key, backend URL, strictness, language, ignore list, daily cap
├── lib/
│   ├── verdicts.js             Rating string -> four verdicts; consensus verdict; date and URL helpers
│   ├── derive.js               Maps API claim payloads into popup screen view-models and complexity scores
│   ├── sources.js              Built-in domain list of established fact-checking and news organizations
│   ├── icons.js                Inline SVG icons
│   └── sample.js               Built-in sample claim displayed when a page has nothing flagged
├── fonts/                      DM Sans (SIL Open Font License 1.1) and license text
├── icons/                      Toolbar and store icons (16, 32, 48, 128 px)
└── assets/                     Sample claim image asset
```

## Development

Written in vanilla ES modules, HTML, and CSS, with no bundler, no `node_modules`, and no build step.

- **Edit and reload:** After modifying files, click the reload button on the extension card in `chrome://extensions` and refresh your test tab.
- **Inspect the service worker:** Click the **service worker** link on the extension card in `chrome://extensions` to open its DevTools console.
- **Inspect the popup:** Right-click the extension popup and choose **Inspect**.
- **Preview popup screens in a regular tab:** Serve the directory over HTTP (`python3 -m http.server`, since ES modules won't load over `file://`) and open `popup.html#screen=compare`. Outside an extension context, it automatically loads the built-in sample claim. Supported URL hash parameters: `screen` (`verdict`, `compare`, `source`, `evidence`, `set`, `complexity`, `correction`, `settings`, `explore`), `state=offline`, `pick=<verdict>`, `tab=<tab id>`, and `noscan=1`.
- **Package for distribution:** Zip the **contents** of the project folder so `manifest.json` sits at the root of the archive.
- **Tests:** No automated test suite is included yet. PRs adding tests are welcome.

Issues and pull requests are welcome. If a PR changes any data leaving the browser, please document the privacy impact clearly in the description.

## Credits

- Fact-check data powered by [Google Fact Check Tools API](https://developers.google.com/fact-check/tools/api), indexing published reviews from independent fact-checking organizations. Every highlight reflects their reporting, not this extension's own judgment.
- Typography uses [DM Sans](https://github.com/googlefonts/dm-fonts), licensed under the [SIL Open Font License 1.1](fonts/DMSans-OFL.txt).

## License

Source code is licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPLv3).

DM Sans (in `fonts/`) remains licensed under the SIL Open Font License 1.1.
