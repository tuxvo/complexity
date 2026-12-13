# Complexity

**A Chrome extension that checks the statements on a web page against published fact-checks, highlights the ones that match, and links you straight to the original fact-check.**

![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)
![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285f4.svg)
![Chrome 116+](https://img.shields.io/badge/Chrome-116%2B-brightgreen.svg)
![No build step](https://img.shields.io/badge/build-none-lightgrey.svg)

<p align="center">
  <img src="docs/on-page.png" alt="A highlighted sentence on a news page with a False badge and a hover card showing who rated it and a link to the fact-check" width="760">
</p>

<p align="center"><sub>Illustrative mock-up. The page, claim and fact-checking outlet are fictional.</sub></p>

> **Independent project.** Complexity is not affiliated with, endorsed by, or sponsored by Google or Perplexity AI. It is also unrelated to the third-party "Complexity" extension for Perplexity AI. Here, "complexity" means *how much sourcing and context a claim needs to check* (see [Claim complexity](#claim-complexity)). It is not a truth score.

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

- **Finds checkable statements** in the article you're reading and asks [Google's Fact Check Tools API](https://developers.google.com/fact-check/tools/api) whether independent fact-checkers have already reviewed a matching claim.
- **Marks matches in the page** with an underline, a small word badge (**False**, **Misleading**, **Unverified**, **Mostly true**) and a hover card showing who rated it, when, and a link to their article.
- **Opens a popup** with the full picture: every flagged claim on the page, the reviews behind it, a side-by-side comparison of up to two reviews, and a "how hard is this to check" gauge.
- **Lets you disagree.** You can set your own verdict for any claim. It is stored only in your browser.
- **Runs only when you ask.** Nothing is scanned until you click the toolbar icon.
- **Keeps what it sends small.** Only short sentences leave your browser. No page address, no cookies, no account details. [Details](#privacy).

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

1. **You click the icon.** The extension injects its scanner into the current tab (using the `activeTab` permission) and the popup starts a scan.
2. **Statements are picked.** The scanner looks through paragraphs, headings, list items, quotes and captions for sentences of 6–45 words (up to 280 characters). It favours sentences that contain numbers, claim-like verbs ("says", "found", "causes"…) and proper names, ranks questions lower, and takes at most two per paragraph. It skips navigation, footers, sidebars, forms, code and hidden elements.
3. **Each sentence is looked up.** The service worker sends the sentence (trimmed to 200 characters) to the Fact Check Tools API, through a small queue with a cache and a daily cap.
4. **Results are matched.** The API returns fact-checked claims that resemble the query. The extension compares the page sentence with each returned claim using word overlap (a Dice / overlap score on lower-cased words, ignoring common stop words) and keeps the best one that clears your **strictness** threshold.
5. **Ratings are normalised.** Fact-checkers use their own wording ("Pants on Fire", "Half True", "Mostly False"…). The extension maps each rating onto four verdicts and picks an overall verdict for the claim (the most common one; ties go to the more severe).
6. **You see the result.** The sentence is underlined and badged, the toolbar icon shows the count, coloured by the most severe verdict on the page, and the popup lists everything.

## Install

Complexity isn't on the Chrome Web Store, so you load it as an unpacked extension. It needs **Chrome 116 or newer**.

1. Clone or download this repository and unzip it. You should end up with a folder that contains `manifest.json`.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the folder that contains `manifest.json`.
5. The setup page opens automatically on first install. Continue with [Set up your API key](#set-up-your-api-key).
6. Optional: click the puzzle-piece icon in the toolbar and pin **Complexity**.

There is no build step and no dependencies to install.

## Set up your API key

Complexity uses **your own** Google API key, so your requests are counted against your own project, and no one else's server sits in the middle.

1. Go to the [Google Cloud console](https://console.cloud.google.com/apis/library/factchecktools.googleapis.com) and create or choose a project.
2. Enable the **Fact Check Tools API** for that project.
3. Under **APIs & Services → Credentials**, create an **API key**.
4. **Restrict the key** to the Fact Check Tools API only, so it is useless for anything else if it ever leaks.
5. Paste the key into the extension's setup page and click **Save**, then **Test connection**.

Use of the API is subject to [Google's API Terms of Service](https://developers.google.com/fact-check/tools/api), and quotas and pricing are set by Google, so check your project's quota page for the current limits. Complexity also enforces its own [daily request cap](#how-requests-are-regulated) (800 by default).

<p align="center">
  <img src="docs/options.png" alt="The Complexity setup page with fields for an API key, an optional backend URL, match strictness, fact-check language, ignored sites and a daily request limit" width="420">
</p>

**Using a backend instead of a key.** The setup page also accepts an optional *backend URL*. When it is set, the extension sends the same request (`query`, `languageCode`, `pageSize`) to that URL, **without** an API key, and expects a response in the same JSON shape as Google's `claims:search`. The URL must use `https://` (plain `http://` is accepted only for `localhost` / `127.0.0.1`), and the server must allow cross-origin requests from the extension. A reference proxy is **not included in this repository**.

## Using it

- **Click the toolbar icon.** The page is scanned straight away, and matches appear as underlines with badges.
- **Hover or focus a highlight** to open the hover card. It shows the verdict, a headline, who rated it and when, a **View source link** button, and **Details**, which tries to open the popup on that claim (if Chrome won't open it from a page, click the toolbar icon instead). Press `Esc` to close it.
- **Explore tab → Scan this page again** moves on to the next batch of 25 statements (best-scoring first), so you can go deeper into a long article.
- **Check tab** shows the evidence cards: one per fact-check review.
- **Profile tab** has the on/off switch, the connection status and a link to the full setup page.
- **⋮ menu** jumps to any screen: Verdict, Compare sources, Source review, Evidence review, Set verdict, Claim complexity, Correction, Sensitivity settings.
- **Correction → Show original** scrolls to the flagged sentence on the page and pulses it.

Highlights are keyboard-accessible (the first part of each flagged sentence is focusable and announced as a "fact-checked claim"), the badge has screen-reader text, and if you have reduced motion turned on, the "show original" pulse becomes a static outline.

## Reading the results

### Verdicts

Meaning never depends on colour alone. Each verdict has its own underline style, glyph and written label.

| Verdict | Underline | Glyph | What it means here |
|---|---|---|---|
| **False** | solid | `!` | Rated false, fake, a hoax, fabricated, baseless, "pants on fire" and similar. |
| **Misleading** | wavy | `~` | Mostly false, half true, partly true, mixed, missing or lacking context, exaggerated, outdated, manipulated, miscaptioned and similar. |
| **Unverified** | dotted | `?` | No rating text, or wording the extension doesn't recognise. |
| **Mostly true** | dashed | `✓` | Rated true, correct, accurate, mostly true and similar. |

The mapping is keyword-based (see `lib/verdicts.js`). It is a convenience layer, not a judgement. Always read the fact-check itself.

### The popup screens

| Screen | What it shows | Where the content comes from |
|---|---|---|
| **Verdict** | The overall verdict, the claim as fact-checkers worded it, who rated it, the page's image if there is one, and a link to the review. | The first returned review. |
| **Compare sources** | Up to two reviews side by side. | The returned reviews. *Matches headline* means "do the two ratings agree". *Same date* means the two reviews were published within 3 days. *Same image* is always N/A, because the API has no image data. *Reliability* reads **High** only when the outlet's domain is on a small built-in list of well-known fact-checkers and news organisations (`lib/sources.js`), otherwise **Not rated**. |
| **Source review** | A short note about the claim's source. | A **template chosen from the verdict** (and the claimant, if the API gives one). It does not investigate the publisher. |
| **Evidence review** | One card per fact-check review. | The returned reviews. |
| **Set verdict** | Lets you pick your own verdict. | Stored locally as your override; the on-page badge updates immediately. |
| **Claim complexity** | A 0–100 gauge. | See below. |
| **Correction** | The corrected context and the original sentence. | Composed from the review's rating and title. |

When a page has nothing flagged, the popup shows a built-in **sample claim** (labelled *Sample*) so you can look around every screen.

### Claim complexity

Complexity estimates **how much sourcing and context it takes to check a claim**. It is **not** a measure of whether the claim is true. The score combines three factors:

- **Multiple sources:** how many distinct outlets reviewed the claim.
- **Context needed:** higher when verdicts disagree, include "misleading", or the claim text is long.
- **Expert input:** higher when the reviewers are on the built-in list of established outlets.

Scores of 66+ are shown as High, 33–65 as Medium and below 33 as Low.

## Settings

Open the setup page from the popup (**Profile → Advanced options**) or from `chrome://extensions → Complexity → Details → Extension options`.

| Setting | Default | What it does |
|---|---|---|
| **Fact Check Tools API key** | none | Your own key. Stored in this browser only. |
| **Backend URL** | none | Optional alternative to a key. See [above](#set-up-your-api-key). |
| **Match strictness** | Balanced (0.45) | How closely a page sentence must resemble a fact-checked claim. Range 0.30 (Loose, more flags) to 0.70 (Strict, fewer flags). |
| **Language of fact-checks** | `en` | Language code passed to the API. |
| **Never scan these sites** | Gmail, Outlook (live and office), Google Docs, Drive and Calendar, Google Accounts, WhatsApp Web, Messenger | One domain per line. Subdomains are included. |
| **Daily request limit** | 800 | A hard cap on network requests per day. Allowed range 50–9000. |
| **Test connection** | | Sends one test query and reports whether the key works. |
| **Clear cached results** | | Empties the local result cache. |
| **Enabled** (popup → Profile) | on | Master switch. Turning it off removes all highlights. |

## Privacy

There is no account, no analytics and no telemetry. The extension makes exactly one kind of network request from its own code: the fact-check lookup.

**What leaves your browser**

- Each scanned sentence, trimmed to 200 characters, sent over HTTPS to `factchecktools.googleapis.com`, or to your backend URL if you set one.
- Your API key, as part of that request (direct mode only).
- Like any web request, Google also sees your IP address.
- Requests are sent without cookies (`credentials: 'omit'`) and without a referrer (`referrerPolicy: 'no-referrer'`). The page address is never included.
- Up to 25 statements per scan. Scanning further batches sends further statements.

**What is never scanned**

- Pages that contain a password field.
- Anything that isn't `http` or `https` (so `chrome://` pages, local files, and so on).
- The sites in your ignore list.
- Navigation, footers, sidebars, forms, code blocks and hidden elements.
- Any page, until you click the icon.

**What stays on your device** (`chrome.storage`, never synced)

| Data | Where | Lifetime |
|---|---|---|
| API key, strictness, language, ignore list, daily limit, on/off | `storage.local` | Until you change or remove it |
| Cached lookups (up to 400 entries) | `storage.local` | 24 hours for matches, 1 hour for no-match |
| Daily request counter | `storage.local` | Resets daily |
| Verdicts you set yourself | `storage.local` | Until you remove the extension |
| Per-tab results shown in the popup | `storage.session` | Until the browser closes or the tab does |

Two things worth knowing:

- Your API key is stored in the browser profile as plain extension storage. It isn't encrypted, so restrict it to the Fact Check Tools API as described above.
- When a flagged page has an image (a figure image or the page's `og:image`), the popup shows it by loading it from the site that hosts it, with no referrer. That is the same image your browser already loaded when you opened the page. Opening **Source review → View more details** takes you to Google's Fact Check Explorer with the claim text in the address, and only when you click it.

## Permissions

| Permission | Why it's needed |
|---|---|
| `activeTab` | Lets the extension run on the tab you are looking at, only after you click its icon. |
| `scripting` | Injects the scanner (`content.js`) and its styles into that tab. |
| `storage` | Saves your settings, your own verdicts and the cache locally. |
| `https://factchecktools.googleapis.com/*` | The one server the extension is allowed to call directly. |

No content scripts are declared in the manifest, there are no broad host permissions, and no remotely hosted code is loaded.

## How requests are regulated

Checking shouldn't slow your browser or burn through your quota, so the service worker puts a few safeguards between the page and the API:

- **Queue:** two requests at a time, at least 250 ms apart, no more than 60 per minute.
- **Daily cap:** a hard stop at your configured limit (default 800).
- **Cache:** results are reused for 24 hours (1 hour when nothing matched), up to 400 entries.
- **De-duplication:** identical in-flight queries share one request.
- **Timeout:** 8 seconds per request.
- **Back-off:** on HTTP 429 or 5xx the queue pauses (honouring `Retry-After` when given).
- **Circuit breaker:** after three network or server failures in a row, requests pause for 60 seconds.
- **Navigation:** if you leave the page mid-scan, its queued jobs are dropped.

## Limitations

Please read these before trusting a highlight:

- **It only finds claims someone has already fact-checked.** If nothing was published about a statement, nothing is flagged. A page with no highlights is not a page with no problems.
- **Matching is word overlap, not understanding.** It can miss paraphrases and it can match the wrong claim. It also cannot tell whether a sentence **repeats** a claim or **debunks** it, so an article that quotes a false claim in order to correct it may have that sentence highlighted. Use the strictness slider if you see too many false matches.
- **A verdict is a fact-checker's opinion at a point in time**, normalised into four labels by keyword rules. Open the linked review for the real reasoning.
- **Reliability, source review and complexity are heuristics.** They are built from the data the API returns, with simple rules, and not from an independent assessment of the outlet or claim.
- **The stop-word list is English.** Other languages can be requested with the language setting, but matching quality has not been tuned for them.
- **You need your own API key** (or a backend that has one).
- **Chrome only.** It targets Chrome 116+ (Manifest V3). Other Chromium-based browsers may load it but have not been tested.

## Project structure

```text
complexity/
├── manifest.json        Manifest V3: permissions, popup, options page, service worker
├── background.js        Service worker: API calls, queue, cache, quota, matching, per-tab state
├── content.js           Scanner: picks statements, underlines matches, hover card (closed shadow DOM)
├── content.css          On-page highlight and badge styles
├── popup.html / .css / .js     Popup UI: Verdict, Compare, Source, Evidence, Set verdict, Complexity, Correction, Explore, Settings
├── options.html / .css / .js   Setup page: key, backend URL, strictness, language, ignore list, limit
├── lib/
│   ├── verdicts.js      Rating text → four verdicts; overall verdict; date and URL helpers
│   ├── derive.js        Turns a claim into the data each popup screen shows (incl. complexity score)
│   ├── sources.js       Built-in list of well-known fact-checkers and news outlets
│   ├── icons.js         Inline SVG icons
│   └── sample.js        The sample claim shown when a page has nothing flagged
├── fonts/               DM Sans (SIL Open Font License 1.1) and its licence text
├── icons/               Toolbar and store icons (16, 32, 48, 128 px)
└── assets/              Image used by the sample claim
```

## Development

It's plain JavaScript (ES modules), HTML and CSS. There is no bundler, no package manager and no build step.

- **Edit, then reload.** After changing a file, click the reload icon on the extension's card at `chrome://extensions`. Reload the page you're testing on as well.
- **Debug the service worker.** Click the **service worker** link on the extension's card to open its DevTools.
- **Debug the popup.** Right-click the popup and choose **Inspect**.
- **Preview screens without Chrome.** Serve the folder (`python3 -m http.server`; ES modules don't load from `file://`) and open `popup.html#screen=compare`. Outside the extension it falls back to the sample claim. Supported hash parameters: `screen` (`verdict`, `compare`, `source`, `evidence`, `set`, `complexity`, `correction`, `settings`, `explore`), `state=offline`, `pick=<verdict>`, `tab=<tab id>` and `noscan=1`.
- **Package.** Zip the **contents** of the folder, so that `manifest.json` is at the top level of the archive.
- **Tests.** There isn't an automated test suite yet. Contributions that add one are welcome.

Issues and pull requests are welcome. For anything that changes what leaves the browser, please explain the privacy impact in the description.

## Credits

- Fact-check data: [Google Fact Check Tools API](https://developers.google.com/fact-check/tools/api), built on the published work of independent fact-checkers. Every highlight is their work, not this extension's.
- Typeface: [DM Sans](https://github.com/googlefonts/dm-fonts), licensed under the [SIL Open Font License 1.1](fonts/DMSans-OFL.txt).

## License

The source code is released under the [MIT License](LICENSE).

DM Sans (in `fonts/`) remains under its own licence, the SIL Open Font License 1.1.
