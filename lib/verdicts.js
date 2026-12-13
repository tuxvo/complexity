// Shared by the service worker and the popup (ES module).
// Maps the free-text ratings fact-checkers publish ("Mostly False", "Half True",
// "Pants on Fire"…) onto the four verdicts used in the design.

export const VERDICT_ORDER = ['false', 'misleading', 'unverified', 'mostly-true'];

export const VERDICTS = {
  'false':       { key: 'false',       label: 'False',       rank: 3, color: '#cb0d14' },
  'misleading':  { key: 'misleading',  label: 'Misleading',  rank: 2, color: '#d07405' },
  'unverified':  { key: 'unverified',  label: 'Unverified',  rank: 1, color: '#5d7eae' },
  'mostly-true': { key: 'mostly-true', label: 'Mostly true', rank: 0, color: '#039c9f' },
};

// Text under the options on the "Set verdict" screen.
export const VERDICT_COPY = {
  'false':       'This claim contains false information and is not supported by credible sources.',
  'misleading':  'This claim has some truth in it but leaves out context or leads to a misleading conclusion.',
  'unverified':  'This claim could not be confirmed with the sources available.',
  'mostly-true': 'This claim is largely accurate, with only minor errors or omissions.',
};

const RX_MISLEADING = /mostly (false|untrue|incorrect|inaccurate)|half|partly|partially|part true|barely true|mixed|mixture|mislead|missing context|out of context|(lacks?|needs?) context|exaggerat|distort|outdated|out-of-date|altered|manipulat|miscaption|misattribut|some truth|cherry|two pinocchios|three pinocchios/;
const RX_FALSE = /false|fake|hoax|fabricat|pants on fire|incorrect|untrue|not (true|accurate|correct)|wrong|bogus|scam|inaccurate|four pinocchios|debunk|no evidence|baseless|made[- ]up/;
const RX_TRUE = /mostly true|largely true|mostly accurate|true|correct|accurate|legit|one pinocchio|geppetto/;

export function normalizeRating(text) {
  const s = String(text || '').toLowerCase().trim();
  if (!s) return 'unverified';
  if (RX_MISLEADING.test(s)) return 'misleading';
  if (RX_FALSE.test(s)) return 'false';
  if (RX_TRUE.test(s)) return 'mostly-true';
  return 'unverified';
}

// Overall verdict for a claim with several reviews: most common, ties go to the more severe.
export function consensus(verdicts) {
  if (!verdicts.length) return 'unverified';
  const n = {};
  verdicts.forEach(v => (n[v] = (n[v] || 0) + 1));
  return Object.keys(n).sort((a, b) => n[b] - n[a] || VERDICTS[b].rank - VERDICTS[a].rank)[0];
}

export function fmtDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (isNaN(d)) return '';
  return new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(d);
}

export function yearOf(value) {
  const d = new Date(value);
  return isNaN(d) ? '' : String(d.getUTCFullYear());
}

export function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

export function safeUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
  } catch { return ''; }
}

export function truncate(s, n) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
}
