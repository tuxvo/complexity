// Content script: finds statements on the page, asks the service worker whether fact-checkers have
// rated them, and marks the ones that match (underline + icon + word badge + hover card).
(() => {
  if (window.__fcLoaded) return;
  window.__fcLoaded = true;

  const BUILTIN_IGNORED = ['mail.google.com', 'outlook.live.com', 'outlook.office.com', 'docs.google.com', 'drive.google.com',
    'calendar.google.com', 'accounts.google.com', 'web.whatsapp.com', 'messenger.com'];
  const MAX_PER_PASS = 25;
  const cfg = { enabled: true, ignored: BUILTIN_IGNORED };
  const st = { cands: new Map(), sent: new Set(), pass: 0, url: location.href, started: false };

  const send = msg => { try { return chrome.runtime.sendMessage(msg).catch(() => null); } catch { return Promise.resolve(null); } };

  /* ---------------- settings ---------------- */
  const ignoredHere = () => cfg.ignored.some(h => location.hostname === h || location.hostname.endsWith('.' + h));
  const blocked = () => !/^https?:$/.test(location.protocol) || ignoredHere() || !!document.querySelector('input[type="password"]');

  async function loadCfg() {
    try {
      const s = await chrome.storage.local.get(['enabled', 'ignored']);
      if (s.enabled !== undefined) cfg.enabled = !!s.enabled;
      if (Array.isArray(s.ignored)) cfg.ignored = s.ignored;
    } catch { /* extension reloaded */ }
  }

  /* ---------------- finding statements ---------------- */
  const hash = t => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return 'c' + (h >>> 0).toString(16); };
  const SKIP = 'nav, footer, aside, form, script, style, noscript, textarea, input, select, button, code, pre, [contenteditable=""], [contenteditable="true"], [aria-hidden="true"], [role="navigation"], [role="banner"], [role="search"], [role="dialog"], .fc-badge, #fc-tip-host';

  function sentences(text) {
    const out = []; const re = /\S[\s\S]*?(?:[.!?…]+["”’')\]]*(?=\s|$)|$)/g; let m;
    while ((m = re.exec(text)) && m[0]) {
      out.push({ text: m[0].replace(/\s+/g, ' ').trim(), start: m.index, end: m.index + m[0].length });
      if (re.lastIndex === m.index) re.lastIndex++;
    }
    return out;
  }
  const CLAIMISH = /\b(is|are|was|were|will|has|have|had|says?|said|claims?|claimed|shows?|showed|proves?|causes?|cures?|kills?|found|according to|reports?|confirmed)\b/i;
  function score(s) {
    let n = 1;
    if (/\d/.test(s)) n += 2;
    if (CLAIMISH.test(s)) n += 2;
    if (/[A-Z][a-z]+/.test(s.slice(1))) n += 1;
    if (/\?$/.test(s)) n -= 2;
    return n;
  }
  function visible(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }
  function imageFor(el) {
    const pick = img => {
      if (!img) return '';
      const w = img.naturalWidth || img.width || 0;
      const src = img.currentSrc || img.src;
      return w >= 200 && /^https?:/.test(src) ? src : '';
    };
    const r = pick(el.closest('figure')?.querySelector('img')) || pick(el.closest('article')?.querySelector('img'));
    if (r) return r;
    const og = document.querySelector('meta[property="og:image"]')?.content;
    try { return og ? new URL(og, location.href).href : ''; } catch { return ''; }
  }

  function gather() {
    const found = [];
    const els = document.querySelectorAll('p, h1, h2, h3, li, blockquote, figcaption');
    let seen = 0;
    for (const el of els) {
      if (++seen > 1500) break;
      if (el.closest(SKIP) || el.querySelector('p, li, blockquote, h1, h2, h3') || el.dataset.fcDone) continue;
      if (!visible(el)) continue;
      const text = el.textContent;
      if (!text || text.length < 40) continue;
      let k = 0;
      for (const s of sentences(text)) {
        const words = s.text.split(' ').length;
        if (words < 6 || words > 45 || s.text.length > 280) continue;
        const id = hash(s.text.toLowerCase());
        if (st.cands.has(id) && st.cands.get(id).spans.length) continue;
        found.push({ id, text: s.text, start: s.start, end: s.end, el, score: score(s.text) });
        if (++k >= 2) break;
      }
    }
    // best-scoring first; keep page order for ties
    return found.map((c, i) => ({ ...c, i })).sort((a, b) => b.score - a.score || a.i - b.i);
  }

  function scan({ fresh = false, rescan = false } = {}) {
    if (!cfg.enabled || blocked()) return;
    const all = gather();
    let batch;
    if (rescan) {
      if (st.started) st.pass += 1;            // the first manual scan starts at the top of the page; later ones go deeper
      st.started = true;
      batch = all.slice(st.pass * MAX_PER_PASS, (st.pass + 1) * MAX_PER_PASS);
      if (!batch.length) { st.pass = 0; batch = all.slice(0, MAX_PER_PASS); }
      st.sent.clear();
    } else {
      batch = all.filter(c => !st.sent.has(c.id)).slice(0, MAX_PER_PASS);
    }
    batch.forEach(c => {
      st.sent.add(c.id);
      const prev = st.cands.get(c.id);
      st.cands.set(c.id, { id: c.id, el: c.el, start: c.start, end: c.end, spans: prev?.spans || [], badge: prev?.badge || null, tip: prev?.tip || null, text: c.text });
    });
    st.started = true;
    send({
      type: 'scan', fresh, url: location.href,
      candidates: batch.map(c => ({ id: c.id, text: c.text, image: imageFor(c.el) })),
    });
  }

  /* ---------------- marking statements ---------------- */
  function wrap(el, start, end) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const parts = []; let pos = 0;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const len = n.nodeValue.length;
      const s = Math.max(start, pos), e = Math.min(end, pos + len);
      if (s < e) parts.push({ n, from: s - pos, to: e - pos });
      pos += len;
      if (pos >= end) break;
    }
    const spans = [];
    for (const { n, from, to } of parts) {
      if (!n.nodeValue.slice(from, to).trim()) continue;
      let target = n;
      if (from > 0) target = n.splitText(from);
      if (to - from < target.nodeValue.length) target.splitText(to - from);
      const sp = document.createElement('span');
      sp.className = 'fc-flag';
      target.parentNode.insertBefore(sp, target);
      sp.appendChild(target);
      spans.push(sp);
    }
    return spans;
  }

  function mark(candId, tip) {
    const c = st.cands.get(candId);
    if (!c) return;
    c.tip = tip;
    if (!c.spans.length) {
      try { c.spans = wrap(c.el, c.start, c.end); } catch { c.spans = []; }
      if (!c.spans.length) return;
      c.el.dataset.fcDone = '1';
      st.mo?.takeRecords();          // our own DOM edits shouldn't trigger another scan
      const last = c.spans[c.spans.length - 1];
      const b = document.createElement('span');
      b.className = 'fc-badge';
      b.innerHTML = '<span class="fc-sr">Fact-check rating: </span>';
      b.append(document.createTextNode(''));
      last.after(b);
      c.badge = b;
      const first = c.spans[0];
      first.tabIndex = 0;
      first.setAttribute('role', 'mark');
      first.setAttribute('aria-roledescription', 'fact-checked claim');
      [...c.spans, b].forEach(el => {
        el.addEventListener('mouseenter', () => showTipSoon(candId));
        el.addEventListener('mouseleave', hideTipSoon);
        el.addEventListener('click', e => { if (e.target.closest('a')) return; showTip(candId); });
      });
      first.addEventListener('focus', () => showTip(candId));
      first.addEventListener('blur', hideTipSoon);
    }
    c.spans.forEach(s => (s.dataset.v = tip.verdict));
    c.badge.dataset.v = tip.verdict;
    c.badge.lastChild.nodeValue = tip.label;
    st.mo?.takeRecords();
  }

  function clearAll() {
    hideTip();
    st.cands.forEach(c => {
      c.spans.forEach(s => { const p = s.parentNode; if (!p) return; while (s.firstChild) p.insertBefore(s.firstChild, s); s.remove(); p.normalize(); });
      c.badge?.remove();
      delete c.el.dataset.fcDone;
    });
    st.cands.clear(); st.sent.clear(); st.pass = 0;
  }

  /* ---------------- hover card (shadow DOM so page CSS can't touch it) ---------------- */
  let host = null, root = null, showT = 0, hideT = 0, curId = null;
  const COLORS = { 'false': '#ed5d5d', 'misleading': '#f5a524', 'unverified': '#5d7eae', 'mostly-true': '#039c9f' };
  const GLYPH = { 'false': '!', 'misleading': '~', 'unverified': '?', 'mostly-true': '✓' };
  const TEXT = { 'false': '#cb0d14', 'misleading': '#a85d00', 'unverified': '#3d5a87', 'mostly-true': '#0a7378' };
  const BG = { 'false': '#fceaea', 'misleading': '#fff3dc', 'unverified': '#eaf0f9', 'mostly-true': '#e4f6f6' };

  function ensureHost() {
    if (host) return;
    host = document.createElement('div');
    host.id = 'fc-tip-host';
    host.style.cssText = 'all:initial;position:fixed;top:0;left:0;z-index:2147483647;';
    root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `<style>
      .tip{position:fixed;width:320px;box-sizing:border-box;background:#fff;border:1px solid #d4e3fa;border-radius:14px;padding:12px;
        box-shadow:0 12px 32px rgba(10,20,102,.22);font:14px/1.4 -apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#0a1466;display:none}
      .tip.on{display:block}
      .v{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:10px}
      .g{width:26px;height:26px;border-radius:50%;color:#fff;display:grid;place-items:center;font-weight:800;font-size:15px}
      .l{font-size:19px;font-weight:700}
      h3{margin:10px 0 4px;font-size:15.5px;line-height:1.3;font-weight:700;color:#0a1466}
      p{margin:0;color:#2a3f87;font-size:13.5px}
      .by{margin-top:8px;font-size:12.5px;color:#5a70ad}
      .a{display:flex;gap:8px;margin-top:12px}
      a,button{flex:1;box-sizing:border-box;height:38px;border-radius:10px;font:600 14px/1 inherit;display:flex;align-items:center;justify-content:center;text-decoration:none;cursor:pointer}
      a{background:#1b79fd;color:#fff;border:0}
      button{background:#fff;color:#0f5fe6;border:1.5px solid #1b79fd}
      a:focus-visible,button:focus-visible{outline:2px solid #0a1466;outline-offset:2px}
    </style><div class="tip" role="dialog" aria-label="Fact-check details"></div>`;
    root.querySelector('.tip').addEventListener('mouseenter', () => clearTimeout(hideT));
    root.querySelector('.tip').addEventListener('mouseleave', hideTipSoon);
    document.documentElement.appendChild(host);
  }

  function showTipSoon(id) { clearTimeout(hideT); clearTimeout(showT); showT = setTimeout(() => showTip(id), 140); }
  function hideTipSoon() { clearTimeout(showT); clearTimeout(hideT); hideT = setTimeout(hideTip, 260); }
  function hideTip() { if (root) root.querySelector('.tip').classList.remove('on'); curId = null; }

  function showTip(id) {
    const c = st.cands.get(id);
    if (!c?.tip || !c.spans.length) return;
    ensureHost();
    clearTimeout(hideT);
    const t = c.tip, el = root.querySelector('.tip');
    const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    el.replaceChildren();
    const v = mk('div', 'v'); v.style.background = BG[t.verdict];
    const g = mk('span', 'g', GLYPH[t.verdict]); g.style.background = COLORS[t.verdict];
    const l = mk('span', 'l', t.label); l.style.color = TEXT[t.verdict];
    v.append(g, l);
    const by = mk('div', 'by', ['Rated by ' + t.by, t.date].filter(Boolean).join(' · '));
    const a = mk('div', 'a');
    const link = mk('a', '', 'View source link'); link.href = t.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    const det = mk('button', '', 'Details'); det.type = 'button';
    det.addEventListener('click', () => { send({ type: 'selectFromPage', claimId: t.claimId }); hideTip(); });
    a.append(link, det);
    el.append(v, mk('h3', '', t.headline), mk('p', '', t.explanation), by, a);
    el.classList.add('on');
    const r = (c.spans[0].getClientRects()[0]) || c.spans[0].getBoundingClientRect();
    const h = el.offsetHeight, vw = innerWidth, vh = innerHeight;
    let top = r.bottom + 8; if (top + h > vh - 8) top = Math.max(8, r.top - h - 8);
    el.style.left = Math.min(Math.max(8, r.left), vw - 328) + 'px';
    el.style.top = top + 'px';
    curId = id;
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hideTip(); });
  addEventListener('scroll', () => { if (curId) hideTip(); }, { passive: true });
  document.addEventListener('click', e => { if (curId && !e.target.closest?.('.fc-flag, .fc-badge')) hideTip(); }, true);

  /* ---------------- messages + lifecycle ---------------- */
  try {
    chrome.runtime.onMessage.addListener((msg, _sender, respond) => {
      if (msg.type === 'flag') mark(msg.candidateId, msg.tip);
      else if (msg.type === 'rescan') {
        if (!cfg.enabled) return respond({ ok: false, reason: 'Checking is turned off.' });
        if (blocked()) return respond({ ok: false, reason: 'This page can’t be scanned (password field or ignored site).' });
        scan({ rescan: true });
        return respond({ ok: true });
      }
      else if (msg.type === 'showOriginal') {
        const c = st.cands.get(msg.candidateId);
        if (!c?.spans.length) return;
        c.spans[0].scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        c.spans.forEach(s => { s.classList.remove('fc-pulse'); void s.offsetWidth; s.classList.add('fc-pulse'); });
        setTimeout(() => { showTip(msg.candidateId); c.spans.forEach(s => s.classList.remove('fc-pulse')); }, 700);
      }
    });
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== 'local') return;
      if (ch.enabled) { cfg.enabled = !!ch.enabled.newValue; if (!cfg.enabled) clearAll(); }
      if (ch.ignored) { cfg.ignored = ch.ignored.newValue || BUILTIN_IGNORED; if (blocked()) clearAll(); }
    });
  } catch { /* extension context gone */ }

  // Single-page apps change the address without reloading: drop highlights that belonged to the old view.
  setInterval(() => {
    if (location.href !== st.url) { st.url = location.href; clearAll(); }
  }, 1500);

  loadCfg();
})();
