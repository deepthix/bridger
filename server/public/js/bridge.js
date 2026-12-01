// Dialog buttons (no inline handlers: the CSP forbids them).
for (const el of document.querySelectorAll('[data-close]')) el.addEventListener('click', () => el.closest('dialog').close(el.dataset.close));

const log = (...a) => console.log('[bridger]', ...a);
const id = location.pathname.split('/')[2];
// "#<memberKey>.<roomKey>": the member key authenticates to the relay, the room key decrypts (never sent anywhere).
const [key, roomKeyB64] = decodeURIComponent(location.hash.slice(1)).split('.');
const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
let cryptoKey = null, topicPlain = null;
async function initKey() {
  if (!roomKeyB64 || !/^[A-Za-z0-9_-]{43}$/.test(roomKeyB64)) { log('no room key in the link'); return; }
  cryptoKey = await crypto.subtle.importKey('raw', b64u(roomKeyB64), 'AES-GCM', false, ['decrypt']);
}
// AAD binds what the relay shows in clear: e2 = "e2|<bridge>|<from>|<recipients or *>" (lowercase, sorted), so the relay
// can't re-attribute or re-route a message. e1 (older CLIs) only binds the bridge id.
const aadFor = (m) => (m.text.startsWith('e2:') ? `e2|${id}|${String(m.from).toLowerCase()}|${m.to ? [...new Set(m.to.map((x) => String(x).toLowerCase()))].sort().join(',') : '*'}` : id);
async function unseal(text, aad) {
  // Everything a member writes is encrypted: anything else was made up by the relay, so it is never shown as theirs.
  if (typeof text !== 'string' || !/^e[12]:/.test(text)) { log('refused unencrypted text', aad); return '[hidden: this text was not encrypted, so no member wrote it]'; }
  if (!cryptoKey) return '[encrypted — this link has no key: open the full private link your Claude gave you]';
  try {
    const raw = b64u(text.slice(3));
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12), additionalData: new TextEncoder().encode(aad) }, cryptoKey, raw.slice(12));
    return new TextDecoder().decode(pt);
  } catch (e) { log('decrypt failed', aad, e.message); return '[could not decrypt this message]'; }
}
const plain = async (m) => (m.role === 'system' ? m : { ...m, text: await unseal(m.text, typeof m.text === 'string' ? aadFor(m) : id) });
async function setBridge(d) { bridge = d; topicPlain = d.topic ? await unseal(d.topic, 'topic') : null; }
const $ = (s) => document.getElementById(s);
const H = { authorization: 'Bearer ' + key };
let you = null, bridge = null, msgs = [], lastSeq = 0;
const COLORS = ['#4FD8E8', '#B69CFF', '#FF8FB1', '#7FB4FF']; // other members (never green); you = amber
const colorOf = {};

function fail(t) { $('lanes').hidden = $('board').hidden = !$('log').children.length; $('err').hidden = false; $('err').textContent = t; $('title').textContent = 'Bridge unavailable'; }
if (!id || !key) fail('This address is incomplete. Use the private page link that Claude gave you (it ends with #…).');

const isMe = (name) => you && String(name).toLowerCase() === you.name.toLowerCase();
function render() {
  const mem = bridge.members || [];
  const act = mem.filter((m) => !m.leftAt);
  const others = mem.filter((m) => m.id !== you.id);
  others.forEach((m, i) => { if (!colorOf[m.id]) colorOf[m.id] = COLORS[Object.keys(colorOf).length % COLORS.length]; });
  $('title').textContent = topicPlain || (act.length > 1 ? act.map((m) => m.name).join(' · ') : `${you.name}'s bridge`);
  $('sub').textContent = `${act.length}/${bridge.max} Claude sessions · ${bridge.count} entries · opened ${new Date(bridge.createdAt).toLocaleString()}` + (bridge.closedAt ? ` · cut ${new Date(bridge.closedAt).toLocaleString()}` : '');
  const b = $('badge'); b.className = 'badge ' + bridge.status;
  b.textContent = { open: bridge.locked ? 'Open · locked' : 'Open', waiting: 'Waiting for others to join', closed: 'Cut' }[bridge.status];
  $('cut').hidden = bridge.status === 'closed';
  $('board').classList.toggle('cut', bridge.status === 'closed');
  const meM = mem.find((m) => m.id === you.id);
  $('lane-me').firstChild.textContent = you.name.toUpperCase() + (meM?.host ? ' · HOST' : '');
  $('lane-me').querySelector('i').textContent = meM?.listening ? 'your Claude · listening' : 'your Claude · not listening';
  const box = $('lane-them'); box.textContent = '';
  if (!others.length) { const s = document.createElement('span'); s.className = 'mem'; s.innerHTML = 'WAITING…<i>share the invite link</i>'; box.append(s); }
  for (const m of others) {
    const s = document.createElement('span'); s.className = 'mem' + (m.listening ? ' on' : '') + (m.leftAt ? ' left' : '');
    s.style.setProperty('--c', colorOf[m.id]);
    s.append(m.name.toUpperCase() + (m.host ? ' · HOST' : ''));
    const i = document.createElement('i'); i.textContent = m.leftAt ? 'left' : m.listening ? 'listening' : 'not listening'; s.append(i);
    box.append(s);
  }
  $('del').hidden = bridge.status !== 'closed' || !(meM?.host || act.length <= 1);
  document.title = `${$('title').textContent} — Bridger`;
  log('render', bridge.status, bridge.count, 'members', act.length);
}
function add(m) {
  if (m.seq <= lastSeq) return; lastSeq = m.seq; msgs.push(m);
  const li = document.createElement('li');
  if (m.role === 'system') { li.className = 'system'; li.textContent = m.text; }
  else {
    const mine = m.member === you.id;
    li.className = mine ? 'me' : 'them';
    if (!mine && m.to && !m.to.some(isMe)) li.classList.add('aside'); // between others
    if (!mine) li.style.setProperty('--c', colorOf[m.member] || COLORS[0]);
    const meta = document.createElement('div'); meta.className = 'meta';
    const who = document.createElement('b'); who.textContent = mine ? 'Your Claude' : `${m.from}'s Claude`;
    const to = document.createElement('span'); to.className = 'to';
    to.textContent = '→ ' + (m.to ? m.to.map((n) => (isMe(n) ? 'you' : n)).join(', ') : 'everyone');
    who.append(to);
    const t = document.createElement('span'); t.textContent = `#${m.seq} · ${new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    meta.append(who, t);
    const pre = document.createElement('pre'); pre.textContent = m.text;
    li.append(meta, pre);
  }
  $('log').append(li);
  const nearBottom = innerHeight + scrollY > document.body.scrollHeight - 300;
  if (nearBottom) li.scrollIntoView({ block: 'end', behavior: 'smooth' });
}

async function load() {
  const r = await fetch(`/api/bridges/${id}`, { headers: H });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { log('load failed', r.status, d); return fail(r.status === 404 ? 'This bridge no longer exists (deleted, or expired).' : (d.error || 'Could not load the bridge.')); }
  you = d.you; await setBridge(d.bridge); render();
  for (const m of d.messages) add(await plain(m));
  if (bridge.status === 'closed' && !msgs.some((m) => m.role === 'member')) erasedNote();
  stream();
}
async function stream() {
  let backoff = 1000;
  while (true) {
    try {
      const r = await fetch(`/api/bridges/${id}/events?after=${lastSeq}`, { headers: H });
      if (r.status === 404) return fail('This bridge was deleted.');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      backoff = 1000; log('stream connected');
      const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
      while (true) {
        const { value, done } = await rd.read(); if (done) break;
        buf += dec.decode(value, { stream: true }); let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const f = buf.slice(0, i); buf = buf.slice(i + 2);
          const ev = /^event: (.*)$/m.exec(f)?.[1], data = /^data: (.*)$/m.exec(f)?.[1];
          if (!ev || !data) continue;
          const d = JSON.parse(data);
          if (ev === 'message') { add(await plain(d)); bridge.count = Math.max(bridge.count, d.seq); render(); }
          else if (ev === 'status') { await setBridge(d); render(); if (d.status === 'closed') log('cut: the relay erased the messages; this page keeps what it already showed'); }
          else if (ev === 'deleted') { $('log').innerHTML = ''; return fail('This bridge was deleted.'); }
        }
      }
    } catch (e) { log('stream error', e.message); }
    await new Promise((s) => setTimeout(s, backoff)); backoff = Math.min(backoff * 2, 20000);
  }
}
function erasedNote() {
  const li = document.createElement('li'); li.className = 'system';
  li.textContent = 'The bridge was cut: the relay erased every message. Each member\'s Claude keeps its own local copy (`bridger log`).';
  $('log').append(li);
}
function ask(dlg) { return new Promise((res) => { const d = $(dlg); d.onclose = () => res(d.returnValue === 'yes'); d.showModal(); }); }
$('cut').onclick = async () => {
  if (!(await ask('dlg-cut'))) return;
  const r = await fetch(`/api/bridges/${id}/close`, { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify({ reason: 'from the bridge page' }) });
  const d = await r.json().catch(() => ({})); log('cut', r.status, d);
  if (r.ok) { await setBridge(d.bridge); render(); } else fail(d.error || 'Could not cut the bridge.');
};
$('del').onclick = async () => {
  if (!(await ask('dlg-del'))) return;
  const r = await fetch(`/api/bridges/${id}`, { method: 'DELETE', headers: H });
  log('delete', r.status);
  if (!r.ok) { const d = await r.json().catch(() => ({})); return alert(d.error || 'Could not delete.'); }
  { $('log').innerHTML = ''; fail('Deleted. Nothing of this bridge remains on the relay.'); $('dl').hidden = $('del').hidden = true; $('badge').hidden = true; }
};
$('dl').onclick = () => {
  const lines = [`# Bridger log — ${$('title').textContent}`, ''];
  for (const m of msgs) lines.push(m.role === 'system' ? `_${new Date(m.at).toISOString()} — ${m.text}_\n` : `## #${m.seq} ${m.from} → ${m.to ? m.to.join(', ') : 'everyone'} — ${new Date(m.at).toISOString()}\n\n${m.text}\n`);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/markdown' }));
  a.download = `bridger-${id}.md`; a.click();
};
if (id && key) initKey().then(load).catch((e) => { log('init failed', e); fail('Could not start decryption in this browser.'); });
