// Service worker: talks to the Google Fact Check Tools API, regulates request traffic,
// matches page statements to published fact-checks, and keeps per-tab results for the popup.
import { normalizeRating, consensus, truncate, hostOf, safeUrl, fmtDate, VERDICTS } from './lib/verdicts.js';
import * as D from './lib/derive.js';

const ENDPOINT = 'https://factchecktools.googleapis.com/v1alpha1/claims:search';
const DEFAULTS = {
  enabled: true,
  apiKey: '',          // your own Fact Check Tools API key (direct mode)
  apiBase: '',         // OR the URL of your backend proxy (see backend/proxy.js)
  strictness: 0.45,    // how closely a page statement must match a fact-checked claim (0.3 loose - 0.7 strict)
  lang: 'en',
  ignored: ['mail.google.com', 'outlook.live.com', 'outlook.office.com', 'docs.google.com', 'drive.google.com',
            'calendar.google.com', 'accounts.google.com', 'web.whatsapp.com', 'messenger.com'],
  dailyLimit: 800,     // hard cap on network requests per day (Google's default quota is 10,000)
};

const settings = async () => ({ ...DEFAULTS, ...(await chrome.storage.local.get(Object.keys(DEFAULTS))) });
const isConfigured = s => Boolean(s.apiBase || s.apiKey);

/* =====================  Request regulation  ===================== */
// "My backend regulates request traffic so checking doesn't slow the browser."
// Here that means: a small queue (2 at a time), a minimum gap between requests, a per-minute cap,
// a daily cap, a cache, de-duplication of in-flight identical queries, and a circuit breaker.
class Limiter {
  constructor({ concurrency = 2, minGap = 250, perMinute = 60 } = {}) {
    Object.assign(this, { concurrency, minGap, perMinute, q: [], active: 0, last: 0, stamps: [], timer: null, pausedUntil: 0 });
  }
  run(fn) { return new Promise((resolve, reject) => { this.q.push({ fn, resolve, reject }); this.pump(); }); }
  pause(ms) { this.pausedUntil = Math.max(this.pausedUntil, Date.now() + ms); }
  pump() {
    if (this.timer) return;
    while (this.q.length && this.active < this.concurrency) {
      const now = Date.now();
      this.stamps = this.stamps.filter(t => now - t < 60000);
      let wait = Math.max(0, this.last + this.minGap - now, this.pausedUntil - now);
      if (this.stamps.length >= this.perMinute) wait = Math.max(wait, 60000 - (now - this.stamps[0]));
      if (wait > 0) { this.timer = setTimeout(() => { this.timer = null; this.pump(); }, wait); return; }
      const job = this.q.shift();
      this.active++; this.last = now; this.stamps.push(now);
      Promise.resolve().then(job.fn).then(job.resolve, job.reject).finally(() => { this.active--; this.pump(); });
    }
  }
}
const limiter = new Limiter();
const net = { online: null, fails: 0, lastError: '' };
const netOk = () => { net.online = true; net.fails = 0; net.lastError = ''; };
const netFail = reason => {
  net.lastError = reason;
  if (reason === 'network' || reason === 'server') { net.online = false; if (++net.fails >= 3) limiter.pause(60000); }   // circuit breaker
};

class ApiError extends Error { constructor(kind) { super(kind); this.kind = kind; } }

// cache (memory + chrome.storage.local, 24h for hits, 1h for misses)
const HIT_TTL = 24 * 3600e3, MISS_TTL = 3600e3, CACHE_MAX = 400;
let cache = null, cacheTimer = null;
const inflight = new Map();
async function loadCache() { if (!cache) cache = (await chrome.storage.local.get('fcCache')).fcCache || {}; return cache; }
function saveCacheSoon() {
  clearTimeout(cacheTimer);
  cacheTimer = setTimeout(() => {
    const keys = Object.keys(cache);
    if (keys.length > CACHE_MAX) keys.sort((a, b) => cache[a].t - cache[b].t).slice(0, keys.length - CACHE_MAX).forEach(k => delete cache[k]);
    chrome.storage.local.set({ fcCache: cache });
  }, 2000);
}
async function underQuota(s) {
  const day = new Date().toISOString().slice(0, 10);
  const u = (await chrome.storage.local.get('usage')).usage || {};
  const n = u.d === day ? u.n : 0;
  if (n >= s.dailyLimit) return false;
  await chrome.storage.local.set({ usage: { d: day, n: n + 1 } });
  return true;
}

async function queryApi(text, s, { fresh = false } = {}) {
  const q = text.replace(/\s+/g, ' ').trim().slice(0, 200);
  const key = `${s.lang}|${q.toLowerCase()}`;
  await loadCache();
  const hit = cache[key];
  if (!fresh && hit && Date.now() - hit.t < (hit.c.length ? HIT_TTL : MISS_TTL)) return hit.c;
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    if (!(await underQuota(s))) throw new ApiError('limit');
    const url = new URL(s.apiBase || ENDPOINT);
    url.searchParams.set('query', q);
    url.searchParams.set('languageCode', s.lang);
    url.searchParams.set('pageSize', '3');
    if (!s.apiBase) url.searchParams.set('key', s.apiKey);
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 8000);
    let res;
    try { res = await fetch(url, { signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); }
    catch { netFail('network'); throw new ApiError('network'); }
    finally { clearTimeout(to); }
    if (res.status === 429) {                                  // rate limited: reachable, but back off
      limiter.pause(Number(res.headers.get('retry-after')) * 1000 || 30000);
      netFail('busy'); throw new ApiError('busy');
    }
    if (res.status >= 500) {                                   // service down: treat like offline
      limiter.pause(Number(res.headers.get('retry-after')) * 1000 || 15000);
      netFail('server'); throw new ApiError('server');
    }
    if (res.status === 400 || res.status === 401 || res.status === 403) { netOk(); net.lastError = 'auth'; throw new ApiError('auth'); }
    if (!res.ok) { netFail('error'); throw new ApiError('error'); }
    netOk();
    const json = await res.json().catch(() => ({}));
    const claims = (Array.isArray(json.claims) ? json.claims : []).map(c => ({
      text: c.text, claimant: c.claimant, claimDate: c.claimDate,
      claimReview: (c.claimReview || []).map(r => ({
        publisher: { name: r.publisher?.name, site: r.publisher?.site }, url: r.url, title: r.title,
        reviewDate: r.reviewDate, textualRating: r.textualRating, languageCode: r.languageCode,
      })),
    }));
    cache[key] = { t: Date.now(), c: claims };
    saveCacheSoon();
    return claims;
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/* =====================  Matching  ===================== */
const STOP = new Set('the and for with from that this these those are was were been being has have had not but you your our their they them his her its who what when where which while will would can could should may might about after before into over under than then there also just said says say more most very any all one two out new'.split(' '));
const tokens = s => new Set(String(s).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)));
function similarity(a, b) {
  if (!a.size || !b.size) return 0;
  let n = 0; for (const w of a) if (b.has(w)) n++;
  const dice = (2 * n) / (a.size + b.size);
  const overlap = Math.min(a.size, b.size) >= 4 ? (n / Math.min(a.size, b.size)) * 0.85 : 0;
  return Math.max(dice, overlap);
}
function bestMatch(text, claims, threshold) {
  const t = tokens(text);
  let best = null, score = 0;
  for (const c of claims) {
    if (!c.text || !c.claimReview?.length) continue;
    const sc = similarity(t, tokens(c.text));
    if (sc > score) { best = c; score = sc; }
  }
  return best && score >= threshold ? { claim: best, score } : null;
}

function buildClaim(cand, api, score) {
  const reviews = (api.claimReview || []).map(r => {
    const site = r.publisher?.site || hostOf(r.url);
    return { publisher: r.publisher?.name || site, site, url: safeUrl(r.url), title: r.title || '', rating: r.textualRating || '',
      verdict: normalizeRating(r.textualRating), reviewDate: r.reviewDate || '' };
  }).filter(r => r.url);
  if (!reviews.length) return null;
  return {
    id: cand.id, candidateIds: [cand.id], pageText: truncate(cand.text, 260), text: api.text || cand.text,
    claimant: api.claimant || '', claimDate: api.claimDate || '', reviews,
    verdict: consensus(reviews.map(r => r.verdict)), image: safeUrl(cand.image) || null, score: Math.round(score * 100) / 100,
  };
}

/* =====================  Per-tab state  ===================== */
const tabs = new Map();
const fresh = url => ({ url, claims: [], seen: [], selectedId: null, scanning: false, scanned: false, checked: 0, total: 0, gen: Date.now(), status: 'idle' });
async function getTab(id) {
  if (tabs.has(id)) return tabs.get(id);
  const k = 'tab:' + id;
  const t = (await chrome.storage.session.get(k))[k] || fresh('');
  t.scanning = false;                      // a restarted worker has no queue, so nothing is still scanning
  tabs.set(id, t);
  return t;
}
const saveTab = id => chrome.storage.session.set({ ['tab:' + id]: tabs.get(id) }).catch(() => {});
const dropTab = id => { tabs.delete(id); chrome.storage.session.remove('tab:' + id).catch(() => {}); };

async function updateBadge(tabId) {
  const t = await getTab(tabId);
  const verdicts = (await chrome.storage.local.get('userVerdicts')).userVerdicts || {};
  const vs = t.claims.map(c => verdicts[c.id] || c.verdict);
  const worst = vs.sort((a, b) => VERDICTS[b].rank - VERDICTS[a].rank)[0];
  try {
    await chrome.action.setBadgeText({ tabId, text: vs.length ? String(vs.length) : '' });
    if (worst) await chrome.action.setBadgeBackgroundColor({ tabId, color: VERDICTS[worst].color });
  } catch { /* tab may be gone */ }
}

function tip(claim, verdict) {
  const r = claim.reviews[0];
  return { claimId: claim.id, verdict, label: VERDICTS[verdict].label, headline: D.headline(claim), explanation: D.explanation(claim),
    by: r.publisher, date: fmtDate(r.reviewDate), url: r.url, rating: r.rating };
}

async function addFlag(tabId, t, cand, match) {
  const claim = buildClaim(cand, match.claim, match.score);
  if (!claim) return;
  const dup = t.claims.find(c => c.reviews[0].url === claim.reviews[0].url);
  const target = dup || claim;
  if (dup) dup.candidateIds.push(cand.id); else t.claims.push(claim);
  t.claims.sort((a, b) => VERDICTS[b.verdict].rank - VERDICTS[a.verdict].rank);
  if (!t.selectedId) t.selectedId = t.claims[0].id;
  const verdicts = (await chrome.storage.local.get('userVerdicts')).userVerdicts || {};
  const v = verdicts[target.id] || target.verdict;
  chrome.tabs.sendMessage(tabId, { type: 'flag', candidateId: cand.id, tip: tip(target, v) }).catch(() => {});
  updateBadge(tabId);
  saveTab(tabId);
}

async function handleScan(tabId, msg) {
  const s = await settings();
  let t = await getTab(tabId);
  if (msg.fresh) { t = fresh(msg.url); tabs.set(tabId, t); try { await chrome.action.setBadgeText({ tabId, text: '' }); } catch {} }
  if (!s.enabled || !isConfigured(s)) { t.status = s.enabled ? 'nokey' : 'off'; saveTab(tabId); return; }
  const list = (msg.candidates || []).filter(c => !t.seen.includes(c.id)).slice(0, 25);
  list.forEach(c => t.seen.push(c.id));
  t.scanned = true;
  t.total += list.length; t.scanning = list.length > 0; t.status = 'scanning';
  const gen = t.gen;
  await Promise.all(list.map(c => limiter.run(async () => {
    if (t.gen !== gen) return;                               // tab navigated away: drop the job
    try {
      const claims = await queryApi(c.text, s);
      const m = bestMatch(c.text, claims, s.strictness);
      if (m && t.gen === gen) await addFlag(tabId, t, c, m);
    } catch (e) { t.status = e.kind || 'error'; t.seen = t.seen.filter(x => x !== c.id); }   // allow a retry later
    finally { t.checked++; }
  })));
  if (t.gen === gen) { t.scanning = false; if (t.status === 'scanning') t.status = 'done'; }
  saveTab(tabId);
}

/* =====================  Messages  ===================== */
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    switch (msg.type) {
      case 'scan': {
        if (sender.tab) handleScan(sender.tab.id, msg);        // fire and forget; results stream back
        return { ok: true };
      }
      case 'getState': {
        const s = await settings();
        const t = msg.tabId != null ? await getTab(msg.tabId) : fresh('');
        const userVerdicts = (await chrome.storage.local.get('userVerdicts')).userVerdicts || {};
        return { enabled: s.enabled, configured: isConfigured(s), online: net.online, error: net.lastError, claims: t.claims,
          selectedId: t.selectedId, scanning: t.scanning, scanned: !!t.scanned, checked: t.checked, total: t.total, status: t.status, userVerdicts };
      }
      case 'select': {
        if (msg.tabId != null) { const t = await getTab(msg.tabId); t.selectedId = msg.claimId; saveTab(msg.tabId); }
        return { ok: true };
      }
      case 'selectFromPage': {                                 // user clicked "Details" in the on-page tooltip
        const id = sender.tab?.id;
        if (id != null) { const t = await getTab(id); t.selectedId = msg.claimId; saveTab(id); }
        try { await chrome.action.openPopup(); } catch { /* needs a recent Chrome + user gesture; the badge still points the way */ }
        return { ok: true };
      }
      case 'setVerdict': {
        const all = (await chrome.storage.local.get('userVerdicts')).userVerdicts || {};
        all[msg.claimId] = msg.verdict;
        await chrome.storage.local.set({ userVerdicts: all });
        if (msg.tabId != null) {
          const t = await getTab(msg.tabId);
          const c = t.claims.find(x => x.id === msg.claimId);
          if (c) c.candidateIds.forEach(cid => chrome.tabs.sendMessage(msg.tabId, { type: 'flag', candidateId: cid, tip: tip(c, msg.verdict) }).catch(() => {}));
          updateBadge(msg.tabId);
        }
        return { ok: true };
      }
      case 'setEnabled': {
        await chrome.storage.local.set({ enabled: !!msg.enabled });
        return { ok: true };
      }
      case 'ping': {
        const s = await settings();
        if (!isConfigured(s)) return { online: navigator.onLine, configured: false };
        limiter.pausedUntil = 0; net.fails = 0;                  // a manual retry skips the back-off
        try { await queryApi('test', s, { fresh: true }); } catch (e) { if (e.kind === 'auth') return { online: true, configured: true, auth: false }; }
        return { online: net.online !== false, configured: true, auth: net.lastError !== 'auth' };
      }
      case 'rescan': {
        const id = msg.tabId;
        if (id == null) return { ok: false, reason: 'No page to scan.' };
        const ask = () => chrome.tabs.sendMessage(id, { type: 'rescan' });
        try { const r = await ask(); return r && r.ok === false ? r : { ok: true }; }
        catch {
          // The scanner isn't in this tab yet: inject our own bundled files. Works because the user just
          // clicked the extension icon (activeTab).
          try {
            await chrome.scripting.insertCSS({ target: { tabId: id }, files: ['content.css'] });
            await chrome.scripting.executeScript({ target: { tabId: id }, files: ['content.js'] });
            await new Promise(r => setTimeout(r, 150));
            const r = await ask();
            return r && r.ok === false ? r : { ok: true };
          } catch { return { ok: false, reason: 'This page can’t be scanned.' }; }
        }
      }
      case 'showOriginal': {
        const t = await getTab(msg.tabId);
        const c = t.claims.find(x => x.id === msg.claimId);
        if (c) chrome.tabs.sendMessage(msg.tabId, { type: 'showOriginal', candidateId: c.candidateIds[0] }).catch(() => {});
        return { ok: true };
      }
      case 'clearCache': { cache = {}; await chrome.storage.local.remove('fcCache'); return { ok: true }; }
    }
    return null;
  })().then(reply);
  return true;
});

chrome.tabs.onRemoved.addListener(dropTab);
chrome.tabs.onUpdated.addListener((id, info) => {
  if (info.status === 'loading') { tabs.set(id, fresh('')); saveTab(id); chrome.action.setBadgeText({ tabId: id, text: '' }).catch(() => {}); }
});
chrome.runtime.onInstalled.addListener(({ reason }) => { if (reason === 'install') chrome.runtime.openOptionsPage(); });
