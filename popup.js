import { icon, verdictIcon } from './lib/icons.js';
import { VERDICTS, VERDICT_ORDER, VERDICT_COPY, fmtDate, yearOf, safeUrl } from './lib/verdicts.js';
import * as D from './lib/derive.js';
import { SAMPLE } from './lib/sample.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const params = new URLSearchParams(location.hash.slice(1));
const hasChrome = typeof chrome !== 'undefined' && !!chrome.runtime?.id;
const send = msg => (hasChrome ? chrome.runtime.sendMessage(msg).catch(() => null) : Promise.resolve(null));

/* ---------- screens, tabs, menu ---------- */
const SCREENS = {
  verdict:    { title: '',                     tab: 'home',    menu: 'Verdict',              mi: 'homeOutline' },
  compare:    { title: 'Compare sources',      tab: 'home',    menu: 'Compare sources',      mi: 'scale' },
  source:     { title: 'Source review',        tab: 'home',    menu: 'Source review',        mi: 'newspaper' },
  evidence:   { title: 'Evidence review',      tab: 'check',   menu: 'Evidence review',      mi: 'list' },
  set:        { title: 'Set verdict',          tab: 'home',    menu: 'Set verdict',          mi: 'check' },
  complexity: { title: 'Claim complexity',     tab: 'home',    menu: 'Claim complexity',     mi: 'gauge' },
  correction: { title: 'Correction',           tab: 'home',    menu: 'Correction',           mi: 'doc' },
  settings:   { title: 'Sensitivity settings', tab: 'profile', menu: 'Sensitivity settings', mi: 'settings' },
  explore:    { title: 'Explore',              tab: 'explore' },
};
const TABS = [
  { id: 'home',    label: 'Home',    root: 'verdict',  on: 'home',    off: 'homeOutline' },
  { id: 'explore', label: 'Explore', root: 'explore',  on: 'search',  off: 'search' },
  { id: 'check',   label: 'Check',   root: 'evidence', on: 'shield',  off: 'shield' },
  { id: 'profile', label: 'Profile', root: 'settings', on: 'user',    off: 'user' },
];
const MENU_ORDER = ['verdict', 'compare', 'source', 'evidence', 'set', 'complexity', 'correction', 'settings'];

const S = {
  screen: params.get('screen') || 'verdict',
  stack: [],
  data: { enabled: true, configured: false, online: null, claims: [], scanning: false },
  claims: [SAMPLE],
  claim: SAMPLE,
  verdicts: {},
  pick: null,
  closed: new Set(),
  menu: false,
  tabId: null,
  poll: null,
};

const effective = c => S.verdicts[c.id] || c.verdict;
const explorerUrl = c => 'https://toolbox.google.com/factcheck/explorer/search/' + encodeURIComponent(c.text || c.pageText || '');

/* ---------- screen renderers ---------- */
function vVerdict(c) {
  const v = effective(c);
  const r = c.reviews[0];
  const url = safeUrl(r?.url);
  const sample = c.demo
    ? (S.data.scanning
        ? `<p class="sample-note"><span class="spin" style="display:inline-block;vertical-align:-3px;margin-right:8px"></span>Checking this page for fact-checked claims…</p>`
        : `<p class="sample-note">Sample claim from the design prototype. Click the icon on a page with fact-checked claims to see live results.</p>`)
    : '';
  const mine = S.verdicts[c.id] && S.verdicts[c.id] !== c.verdict
    ? `<p class="sample-note">You set this verdict. Fact-checkers rated it “${esc(r?.rating || VERDICTS[c.verdict].label)}”.</p>` : '';
  return `
    <div class="banner v-${v}">${verdictIcon(v, 38)}<span class="vl">${VERDICTS[v].label}</span></div>
    <h2 class="headline">${esc(D.headline(c))}</h2>
    <p class="expl">${esc(D.explanation(c))}</p>
    <div class="photo-card">
      ${c.image ? `<img src="${esc(c.image)}" alt="Image shown with the claim" referrerpolicy="no-referrer" data-hide-on-error>` : ''}
      <button class="photo-meta" data-action="open" data-url="${esc(url)}" aria-label="Open source">
        <span>Source: ${esc(r?.publisher || '')}<span class="dot">·</span>${esc(fmtDate(r?.reviewDate))}</span>${icon('external', 20)}
      </button>
    </div>
    <button class="row-btn" data-action="open" data-url="${esc(url)}">${icon('external', 24)}<span class="grow">View source link</span>${icon('chevron', 22)}</button>
    ${mine || sample}`;
}

function vCompare(c) {
  const { sources, checks } = D.compare(c);
  const cards = sources.map((s, i) => {
    const high = s.reliability === 'High';
    const url = c.demo ? '' : safeUrl(c.reviews[i]?.url);
    return `
      <button class="src ${i ? 'b' : ''}" data-action="open" data-url="${esc(url)}" ${url ? '' : 'tabindex="-1" style="cursor:default"'}>
        <div class="top">
          <div class="who"><span class="tile" aria-hidden="true">${esc((s.name || '?').replace(/^the\s+/i, '').charAt(0).toUpperCase())}</span><span class="lab">${esc(s.label)}</span></div>
          <div class="name">${esc(s.name)}</div>
        </div>
        <div class="hl">${esc(s.headline)}</div>
        <div class="rel ${high ? '' : 'na'}"><div class="k">Reliability</div>
          <div class="v"><span class="ck">${icon(high ? 'check' : 'question', 15)}</span>${high ? 'High' : 'Not rated'}</div></div>
        <div class="meta">${esc(s.domain)}<br>${esc(fmtDate(s.date))}</div>
      </button>`;
  }).join('');
  const rows = checks.map(k => `
    <div class="r ${k.state}"><span class="ck-dot">${icon(k.state === 'yes' ? 'check' : k.state === 'no' ? 'x' : 'minus', 14)}</span>
      <span class="l">${esc(k.label)}</span>
      <span class="ck-chip">${k.state === 'yes' ? icon('check', 15) : k.state === 'no' ? 'No' : 'N/A'}</span></div>`).join('');
  return `
    <h2 class="sec">${sources.length} source${sources.length === 1 ? '' : 's'} compared</h2>
    <div class="src-grid ${sources.length === 1 ? 'one' : ''}">${cards}</div>
    <div class="checks">${rows}</div>
    ${c.demo ? '<p class="sample-note">Sample data</p>' : ''}`;
}

function vSource(c) {
  const s = D.sourceReview(c);
  return `
    <div class="src-hero">
      <div class="halo"><span>${icon('newspaper', 50)}</span></div>
      <h2>${esc(s.title)}</h2>
      <p>${s.lines.map(esc).join('<br>')}</p>
    </div>
    <div class="about">
      <div class="in"><span class="q">${icon('question', 22)}</span><div><h3>About this source</h3><p>${esc(s.about)}</p></div></div>
      <button class="more" data-action="open" data-url="${esc(explorerUrl(c))}"><span>View more details</span>${icon('chevron', 20)}</button>
    </div>
    ${c.demo ? '<p class="sample-note">Sample data</p>' : ''}`;
}

function vEvidence(c) {
  const ev = D.evidence(c);
  const cards = ev.cards.map((k, i) => {
    const closed = S.closed.has(i);
    const url = c.demo ? '' : safeUrl(k.url);
    return `
      <section class="ev ${closed ? 'closed' : ''}">
        <span class="ico">${icon(k.icon, 24)}</span>
        <div class="bd">
          <div class="hd"><h3>${esc(k.title)}</h3>
            <button class="tgl" data-action="toggle-ev" data-i="${i}" aria-expanded="${!closed}" aria-label="${closed ? 'Expand' : 'Collapse'} ${esc(k.title)}">${icon(closed ? 'plus' : 'minus', 18)}</button></div>
          <p class="tx">${esc(k.text)}</p>
          <div class="tagrow">${url ? `<button class="tag" data-action="open" data-url="${esc(url)}">${esc(k.tag)}</button>` : `<span class="tag">${esc(k.tag)}</span>`}</div>
        </div>
      </section>`;
  }).join('');
  return `
    <div class="chip-disputed"><span class="qd">${icon('question', 18)}</span>${ev.disputed ? `${ev.disputed} disputed` : 'Nothing disputed'}</div>
    ${cards}
    ${c.demo ? '<p class="sample-note">Sample data</p>' : ''}`;
}

function vSet(c) {
  const cur = S.pick || effective(c);
  const opts = VERDICT_ORDER.map(k => `
    <button class="opt" role="radio" aria-checked="${k === cur}" data-action="pick" data-v="${k}">
      ${verdictIcon(k, 46)}<span class="grow">${VERDICTS[k].label}</span><span class="radio">${icon('check', 16)}</span>
    </button>`).join('');
  return `
    <div role="radiogroup" aria-label="Verdict">${opts}</div>
    <p class="desc" aria-live="polite">${esc(VERDICT_COPY[cur])}</p>
    <button class="btn primary" data-action="save-verdict">Save verdict</button>`;
}

function vComplexity(c) {
  const k = D.complexity(c);
  const R = 62, L = 2 * Math.PI * R;
  const cls = k.level === 'High' ? '' : k.level === 'Medium' ? 'med' : 'low';
  const factors = k.factors.map(f => `
    <div class="f"><span>${esc(f.label)}</span><span class="bar" role="img" aria-label="${esc(f.label)}: ${f.level}"><i style="width:${Math.round(f.value * 100)}%"></i></span><span class="lv">${f.level}</span></div>`).join('');
  return `
    <div class="score-card">
      <div class="ring">
        <svg viewBox="0 0 150 150" role="img" aria-label="Complexity ${k.score} out of 100">
          <defs><linearGradient id="rg" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="150" y2="0"><stop offset="0" stop-color="#1b78fc"/><stop offset="1" stop-color="#039fab"/></linearGradient></defs>
          <circle cx="75" cy="75" r="${R}" fill="none" stroke="#d5e4fc" stroke-width="13"/>
          <circle cx="75" cy="75" r="${R}" fill="none" stroke="url(#rg)" stroke-width="13" stroke-linecap="round" stroke-dasharray="${(L * k.score / 100).toFixed(1)} ${L.toFixed(1)}"/>
        </svg>
        <div class="num"><b>${k.score}</b><span>/ 100</span></div>
      </div>
      <h3>Complexity</h3>
      <div class="lvl ${cls}"><span class="dots"><i></i><i></i><i></i></span>${k.level}</div>
    </div>
    <div class="factors"><h3>Key factors</h3>${factors}</div>
    <div class="note"><span class="ii">${icon('info', 16)}</span><span>${esc(k.note)}</span></div>
    ${c.demo ? '<p class="sample-note">Sample data</p>' : ''}`;
}

function vCorrection(c) {
  const k = D.correction(c);
  const r = c.reviews[0];
  return `
    <div class="corr-top">
      ${c.image ? `<div class="th"><img src="${esc(c.image)}" alt="" referrerpolicy="no-referrer" data-hide-on-error></div>` : ''}
      <div><h2>${esc(k.title)}</h2>
        <div class="m"><span class="tag">${esc(k.publisher)}</span>${k.date ? `<span>·</span><span>${esc(k.date)}</span>` : ''}</div></div>
    </div>
    <section class="ctx"><span class="ci">${icon('check', 20)}</span><div><h3>Corrected context</h3><p>${esc(k.context)}</p></div></section>
    <section class="orig" id="orig"><span class="oi">${icon('info', 20)}</span><div><h3>Original claim</h3><p>${esc(c.pageText || c.text)}</p></div></section>
    <div class="actions">
      <button class="btn primary" data-action="open" data-url="${esc(safeUrl(r?.url))}">View correction</button>
      <button class="btn outline" data-action="show-original">Show original</button>
    </div>
    ${c.demo ? '<p class="sample-note">Sample data</p>' : ''}`;
}

function connState() {
  if (!navigator.onLine || S.data.online === false) return 'offline';
  if (!S.data.configured) return 'setup';
  return 'ok';
}

function vSettings() {
  const st = connState();
  const card = {
    offline: { cls: '', t: 'Offline. Retry', s: 'Unable to connect to verification services.', b: ['Retry connection', 'retry'] },
    setup:   { cls: 'warn', t: 'Setup needed', s: 'Add a Fact Check API key or backend URL so live claims can be checked.', b: ['Open setup', 'setup'] },
    ok:      { cls: 'ok', t: 'Online', s: 'Connected to verification services.', b: ['Check connection', 'retry'] },
  }[st];
  const note = {
    offline: 'You may still browse, but some verification features may be limited.',
    setup: 'Until then, the sample claim lets you explore every screen.',
    ok: 'Claims are checked against published fact-checks as you browse.',
  }[st];
  return `
    <div class="card">
      <div class="toggle-row"><span class="l" id="en-l">${S.data.enabled ? 'Enabled' : 'Disabled'}</span>
        <button class="switch" role="switch" aria-checked="${S.data.enabled}" aria-labelledby="en-l" data-action="toggle-enabled"></button></div>
      <h3 class="s">Sensitivity checking</h3>
      <p class="d">Analyzes claims for potential misinformation, bias and low credibility indicators.</p>
    </div>
    <div class="card status ${card.cls}">
      <div class="hd"><span class="cl">${icon('cloud', 26)}</span>
        <div><div class="t"><span class="dot"></span>${card.t}</div><p class="s">${card.s}</p></div></div>
      <button class="btn outline" data-action="${card.b[1]}">${card.b[0]}</button>
    </div>
    <div class="note slate"><span class="ii">${icon('info', 16)}</span><span>${note}</span></div>
    ${hasChrome ? `<div class="link-row"><button data-action="setup">Advanced options</button></div>` : ''}`;
}

function claimCard(c) {
  const v = effective(c), r = c.reviews[0];
  const tag = [r?.publisher, yearOf(r?.reviewDate)].filter(Boolean).join(' · ');
  return `
    <button class="claim" data-action="select-claim" data-id="${esc(c.id)}">
      ${verdictIcon(v, 40)}
      <div class="b"><h3>${esc(D.headline(c))}</h3><p>${esc(D.explanation(c))}</p>
        <div class="tagrow"><span class="tag v">${VERDICTS[v].label}</span>${tag ? `<span class="tag">${esc(tag)}</span>` : ''}${c.demo ? '<span class="tag">Sample</span>' : ''}</div></div>
    </button>`;
}

function vExplore() {
  const live = S.data.claims || [];
  const scanning = S.data.scanning ? `<div class="scanning"><span class="spin"></span>Checking ${S.data.checked || 0} of ${S.data.total || 0} statements…</div>` : '';
  if (live.length) {
    return `${scanning}<h2 class="sec">Flagged on this page</h2>${live.map(claimCard).join('')}
      <div class="link-row"><button data-action="scan">Scan this page again</button></div>`;
  }
  return `${scanning}
    <div class="empty"><div class="halo"><span>${icon('search', 40)}</span></div>
      <h2>No flagged claims</h2>
      <p>${S.data.enabled ? 'Nothing on this page matches a published fact-check yet.' : 'Checking is turned off. Turn it on in Profile.'}</p>
      ${S.data.enabled ? '<button class="btn outline" data-action="scan">Scan this page</button>' : ''}</div>
    <h2 class="sec" style="margin-top:26px;font-size:15px;color:var(--ink-4)">Try the sample claim</h2>${claimCard(SAMPLE)}`;
}

const RENDER = { verdict: vVerdict, compare: vCompare, source: vSource, evidence: vEvidence, set: vSet, complexity: vComplexity, correction: vCorrection, settings: vSettings, explore: vExplore };

/* ---------- render + navigation ---------- */
function render() {
  const sc = SCREENS[S.screen] || SCREENS.verdict;
  const hdr = $('#hdr');
  hdr.classList.toggle('home', S.screen === 'verdict');
  $('#title').textContent = sc.title;
  $('#back').innerHTML = icon('back', 26);
  $('#menuBtn').innerHTML = icon('dots', 24);
  const main = $('#screen');
  main.className = S.screen === 'verdict' ? 'home-screen' : '';
  main.innerHTML = RENDER[S.screen](S.claim);
  $('#tabs').innerHTML = TABS.map(t => {
    const on = t.id === sc.tab;
    return `<button class="tab" data-action="tab" data-tab="${t.id}" ${on ? 'aria-current="page"' : ''}>${icon(on ? t.on : t.off, 26)}<span class="lbl">${t.label}</span></button>`;
  }).join('');
  renderMenu();
}

function renderMenu() {
  const m = $('#menu');
  m.hidden = !S.menu;
  $('#menuBtn').setAttribute('aria-expanded', String(S.menu));
  if (!S.menu) return;
  m.innerHTML = MENU_ORDER.map((id, i) => `${id === 'settings' ? '<hr>' : ''}
    <button role="menuitem" data-action="go" data-screen="${id}" ${S.screen === id ? 'aria-current="true"' : ''}>${icon(SCREENS[id].mi, 22)}<span>${SCREENS[id].menu}</span></button>`).join('');
}

// Re-draw in place, keeping scroll position and keyboard focus (so Tab/Enter users don't lose their place).
function rerender(focusSel) {
  const y = $('#screen').scrollTop;
  render();
  $('#screen').scrollTop = y;
  if (focusSel) $(focusSel)?.focus({ preventScroll: true });
}

function go(screen, { reset = false } = {}) {
  if (reset) S.stack = [];
  else if (screen !== S.screen) S.stack.push(S.screen);
  S.screen = screen; S.menu = false; S.pick = null;
  render();
  $('#screen').scrollTop = 0;
  $('#screen').focus({ preventScroll: true });
}
function back() {
  S.menu = false;
  if (S.stack.length) { S.screen = S.stack.pop(); render(); } else go('verdict', { reset: true });
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2600);
}

function open(url) {
  url = safeUrl(url);
  if (!url) return;
  if (hasChrome) chrome.tabs.create({ url }); else window.open(url, '_blank', 'noopener');
}

/* ---------- actions ---------- */
const ACTIONS = {
  back,
  menu: () => { S.menu = !S.menu; renderMenu(); },
  go: el => go(el.dataset.screen),
  tab: el => go(TABS.find(t => t.id === el.dataset.tab).root, { reset: true }),
  open: el => open(el.dataset.url),
  'toggle-ev': el => { const i = +el.dataset.i; S.closed.has(i) ? S.closed.delete(i) : S.closed.add(i); rerender(`[data-action="toggle-ev"][data-i="${i}"]`); },
  pick: el => { S.pick = el.dataset.v; rerender(`[data-action="pick"][data-v="${el.dataset.v}"]`); },
  'save-verdict': async () => {
    const v = S.pick || effective(S.claim);
    S.verdicts[S.claim.id] = v;
    await send({ type: 'setVerdict', tabId: S.tabId, claimId: S.claim.id, verdict: v });
    toast('Verdict saved');
    go('verdict', { reset: true });
  },
  'select-claim': el => {
    const c = [...S.data.claims, SAMPLE].find(x => x.id === el.dataset.id);
    if (c) { S.claim = c; send({ type: 'select', tabId: S.tabId, claimId: c.id }); go('verdict', { reset: true }); }
  },
  'show-original': async () => {
    if (S.claim.demo) {
      toast('This is the sample claim, so there is nothing to show on the page.');
      const o = $('#orig'); o.classList.remove('flash'); void o.offsetWidth; o.classList.add('flash');
      return;
    }
    await send({ type: 'showOriginal', tabId: S.tabId, claimId: S.claim.id });
    window.close();
  },
  'toggle-enabled': async () => {
    S.data.enabled = !S.data.enabled;
    await send({ type: 'setEnabled', enabled: S.data.enabled });
    rerender('[data-action="toggle-enabled"]');
  },
  retry: async () => {
    toast('Checking connection…');
    const r = await send({ type: 'ping' });
    if (r) { S.data.online = r.online; S.data.configured = r.configured; }
    else if (!hasChrome) S.data.online = navigator.onLine;
    render();
    toast(connState() === 'offline' ? 'Still offline. Try again in a moment.' : connState() === 'setup' ? 'Setup needed to check live claims.' : 'Connected.');
  },
  setup: () => (hasChrome ? chrome.runtime.openOptionsPage() : toast('Options open inside the installed extension.')),
  scan: async () => {
    if (!hasChrome) return toast('Scanning works inside the installed extension.');
    S.data.scanning = true; S.data.checked = 0; S.data.total = 0; render();
    const r = await send({ type: 'rescan', tabId: S.tabId });
    if (r && r.ok === false) { S.data.scanning = false; render(); toast(r.reason || 'This page can’t be scanned.'); return; }
    startPoll();
  },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (el) { ACTIONS[el.dataset.action]?.(el); return; }
  if (S.menu && !e.target.closest('.menu-wrap')) { S.menu = false; renderMenu(); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && S.menu) { S.menu = false; renderMenu(); $('#menuBtn').focus(); }
});
document.addEventListener('error', e => { if (e.target.matches?.('img[data-hide-on-error]')) e.target.remove(); }, true);
window.addEventListener('online', () => { if (S.screen === 'settings') render(); });
window.addEventListener('offline', () => { if (S.screen === 'settings') render(); });

/* ---------- data ---------- */
function apply(d) {
  S.data = { ...S.data, ...d };
  if (params.get('state') === 'offline') S.data.online = false;
  S.verdicts = d.userVerdicts || S.verdicts;
  const live = S.data.claims || [];
  S.claims = live.length ? live : [SAMPLE];
  const keep = S.claims.find(c => c.id === S.claim?.id);
  S.claim = keep || S.claims.find(c => c.id === d.selectedId) || S.claims[0];
}

function startPoll() {
  clearTimeout(S.poll);
  const tick = async () => {
    const d = await send({ type: 'getState', tabId: S.tabId });
    if (d) {
      const before = (S.data.claims || []).length, was = S.data.scanning;
      apply(d);
      if (['explore', 'verdict', 'evidence'].includes(S.screen) && (d.claims.length !== before || was !== d.scanning || d.scanning)) render();
      if (d.scanning) S.poll = setTimeout(tick, 900);
    }
  };
  S.poll = setTimeout(tick, 700);
}

(async function init() {
  if (params.get('tab')) S.tabId = Number(params.get('tab'));
  else if (hasChrome) { try { const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); S.tabId = t?.id ?? null; } catch {} }
  const d = await send({ type: 'getState', tabId: S.tabId });
  if (d) apply(d);
  else if (params.get('state') === 'offline') S.data.online = false;
  if (params.get('pick')) S.pick = params.get('pick');
  render();
  if (d?.scanning) startPoll();
  // Clicking the icon is the user's go-ahead (activeTab): scan this page once, right away.
  else if (hasChrome && d && d.enabled && d.configured && !d.scanned && !d.claims.length && S.tabId != null && params.get('noscan') !== '1') {
    S.data.scanning = true; render();
    const r = await send({ type: 'rescan', tabId: S.tabId });
    if (r && r.ok === false) { S.data.scanning = false; render(); } else startPoll();
  }
})();
