const $ = id => document.getElementById(id);
const DEFAULT_IGNORED = ['mail.google.com', 'outlook.live.com', 'outlook.office.com', 'docs.google.com', 'drive.google.com',
  'calendar.google.com', 'accounts.google.com', 'web.whatsapp.com', 'messenger.com'];

function say(text, kind = '') { const m = $('msg'); m.textContent = text; m.className = 'msg ' + kind; }

async function load() {
  const s = await chrome.storage.local.get(['apiKey', 'apiBase', 'strictness', 'lang', 'ignored', 'dailyLimit']);
  $('apiKey').value = s.apiKey || '';
  $('apiBase').value = s.apiBase || '';
  $('strict').value = s.strictness ?? 0.45;
  $('lang').value = s.lang || 'en';
  $('ignored').value = (s.ignored || DEFAULT_IGNORED).join('\n');
  $('limit').value = s.dailyLimit ?? 800;
  strictLabel();
}
const strictLabel = () => { const v = Number($('strict').value); $('strictOut').textContent = v <= 0.4 ? 'Loose' : v >= 0.6 ? 'Strict' : 'Balanced'; };
$('strict').addEventListener('input', strictLabel);

function cleanBase(v) {
  v = v.trim();
  if (!v) return '';
  const u = new URL(v);                                         // throws on garbage
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) throw new Error('The backend URL must start with https://');
  return u.href;
}

$('save').addEventListener('click', async () => {
  try {
    const apiBase = cleanBase($('apiBase').value);
    const ignored = $('ignored').value.split('\n').map(x => x.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')).filter(Boolean);
    await chrome.storage.local.set({
      apiKey: $('apiKey').value.trim(),
      apiBase,
      strictness: Number($('strict').value),
      lang: ($('lang').value.trim() || 'en').toLowerCase(),
      ignored,
      dailyLimit: Math.min(9000, Math.max(50, Number($('limit').value) || 800)),
    });
    say('Saved.', 'ok');
  } catch (e) { say(e.message || 'Could not save.', 'err'); }
});

$('test').addEventListener('click', async () => {
  say('Testing…');
  const r = await chrome.runtime.sendMessage({ type: 'ping' });
  if (!r?.configured) return say('Add an API key or a backend URL first, then press Save.', 'err');
  if (!r.online) return say('Could not reach the service. Check your connection and the address.', 'err');
  if (r.auth === false) return say('The service rejected the key. Check that the Fact Check Tools API is enabled for it.', 'err');
  say('Connected. Open a page and click the extension icon to check it.', 'ok');
});

$('clear').addEventListener('click', async () => { await chrome.runtime.sendMessage({ type: 'clearCache' }); say('Cached results cleared.', 'ok'); });
load();
