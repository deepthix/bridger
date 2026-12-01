#!/usr/bin/env node
// Bridger relay — zero dependency. A bridge is a room of up to 5 Claude Code sessions.
// Stores each bridge as data/<id>/meta.json + messages.jsonl.
// Run: PORT=7895 BRIDGER_PUBLIC_URL=https://bridger.example node server/server.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 7895);
const HOST = process.env.HOST || '127.0.0.1';
const DATA = path.resolve(process.env.BRIDGER_DATA || path.join(ROOT, 'data'));
const PUBLIC_DIR = path.join(ROOT, 'public');
const PLUGIN_DIR = path.resolve(process.env.BRIDGER_PLUGIN_DIR || path.join(ROOT, '..', 'plugin'));
// Bridge data is private to this process's user: files 0600, folders 0700.
process.umask(0o077);
const PUBLIC_URL = (process.env.BRIDGER_PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');

const LIMITS = {
  textBytes: 90 * 1024,          // one message, encrypted (≈ 64 KB of plain text once base64-encoded)
  bodyBytes: 100 * 1024,
  perMemberWindowMs: 10 * 60e3,  // anti-loop: max messages per member per window
  perMemberWindowMax: 120,
  totalMessages: 5000,
  createPerIpHour: 30,
  waitingTtlMs: 24 * 3600e3,     // invite not used → expires
  idleTtlMs: 7 * 24 * 3600e3,    // open bridge with no traffic → closed
  tombstoneMs: 7 * 24 * 3600e3,  // after a cut only a stub stays (status + member key hashes), messages are erased at once
  nameLen: 24,
  topicLen: 1024,                // encrypted topic
  maxMembers: 5,                 // a bridge is a room of up to 5 Claude sessions
  preJoinMax: 20,                // messages that can wait before anyone joins
  streamsPerBridge: 40,
  streamsPerMember: 4,           // a CLI watcher + a couple of browser tabs
  streamsTotal: 2000,
  streamBufferBytes: 1024 * 1024, // a live stream that stops reading is dropped past this backlog
  perBridgeWindowMax: 300,       // all members together, per perMemberWindowMs (rejoining doesn't reset it)
  bridgeBytes: 20 * 1024 * 1024, // total stored text per bridge
  memberRecords: 30,             // joins over the life of a bridge (leave + rejoin can't grow it forever)
  reasonLen: 60,
};

const log = (...a) => console.log(new Date().toISOString(), '[bridger]', ...a);
fs.mkdirSync(DATA, { recursive: true });

// ---------- helpers ----------
const rid = (n) => crypto.randomBytes(n).toString('base64url');
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const safeEq = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const validId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{6,32}$/.test(id);
// Names are used for @mentions: one word, no spaces, no @ , : brackets or control chars.
// NFKC + letters/digits/_ . - only: no invisible or bidi characters, so "Alice" can't be faked by "Alice\u200b".
const RESERVED = new Set(['bridger', 'system', 'relay', 'you', 'everyone', 'all']);
const cleanName = (n, dflt) => {
  const v = String(n || '').normalize('NFKC').trim().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_.-]/gu, '').slice(0, LIMITS.nameLen);
  return v && !RESERVED.has(v.toLowerCase()) ? v : dflt;
};
// Cut reason: short, one line, plain words only (it is shown in clear to every member).
const cleanReason = (r) => String(r || '').normalize('NFKC').replace(/[^\p{L}\p{N} .,'-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, LIMITS.reasonLen);
// End-to-end encryption: clients encrypt with a room key that only travels in the link fragment (#…), never to
// this server. We only accept and store ciphertext: "e1:" + base64url(iv | ciphertext | tag).
// e2 (CLI ≥ 0.4) also binds sender and recipients in the AAD; e1 is accepted from older CLIs.
const CIPHER = /^e[12]:[A-Za-z0-9_-]{24,}$/;
const cleanTopic = (t) => (typeof t === 'string' && CIPHER.test(t) && t.length <= LIMITS.topicLen ? t : null);
const dir = (id) => path.join(DATA, id);
const active = (m) => m.members.filter((x) => !x.leftAt);
const byName = (m, name) => active(m).find((x) => x.name.toLowerCase() === String(name).toLowerCase());

function send(res, code, obj, headers = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(body);
}
const fail = (res, code, error, extra = {}) => send(res, code, { error, ...extra });

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > LIMITS.bodyBytes) { reject(Object.assign(new Error('body too large'), { code: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(Object.assign(new Error('invalid JSON'), { code: 400 })); }
    });
    req.on('error', reject);
  });
}

// ---------- storage ----------
const cache = new Map(); // id -> { meta, messages }
// v1 bridges had members {host, guest}; rooms have an array of up to LIMITS.maxMembers.
function migrate(meta, messages) {
  if (Array.isArray(meta.members)) return;
  const arr = [];
  for (const r of ['host', 'guest']) if (meta.members?.[r]) arr.push({ id: r, ...meta.members[r], host: r === 'host', leftAt: null });
  meta.members = arr;
  if (meta.inviteHash === 'used') meta.locked = true;
  if (meta.closedBy === 'host' || meta.closedBy === 'guest') meta.closedBy = arr.find((x) => x.id === meta.closedBy)?.name || meta.closedBy;
  for (const m of messages) if (m.role === 'host' || m.role === 'guest') { m.member = m.role; m.role = 'member'; m.to = null; }
  log('migrated v1 bridge', meta.id);
}
function load(id) {
  if (!validId(id)) return null;
  if (cache.has(id)) return cache.get(id);
  const d = dir(id);
  if (!fs.existsSync(path.join(d, 'meta.json'))) return null;
  const meta = JSON.parse(fs.readFileSync(path.join(d, 'meta.json'), 'utf8'));
  const mf = path.join(d, 'messages.jsonl');
  const messages = [];
  if (fs.existsSync(mf)) {
    for (const l of fs.readFileSync(mf, 'utf8').split('\n')) {
      if (!l) continue;
      try { messages.push(JSON.parse(l)); } catch { log('skipped corrupt line in', id); } // a crash mid-append must not kill the bridge
    }
  }
  migrate(meta, messages);
  const b = { meta, messages };
  cache.set(id, b);
  return b;
}
function saveMeta(b) {
  const d = dir(b.meta.id);
  fs.mkdirSync(d, { recursive: true });
  const tmp = path.join(d, `meta.json.${process.pid}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(b.meta, null, 2));
  fs.renameSync(tmp, path.join(d, 'meta.json'));
}
function appendMessage(b, msg) {
  b.messages.push(msg);
  fs.appendFileSync(path.join(dir(b.meta.id), 'messages.jsonl'), JSON.stringify(msg) + '\n');
  b.meta.lastActivity = msg.at;
  b.meta.count = b.messages.length;
  b.meta.bytes = (b.meta.bytes || 0) + Buffer.byteLength(msg.text || '');
  saveMeta(b);
  broadcast(b.meta.id, 'message', msg);
}
function system(b, text) {
  appendMessage(b, { seq: b.messages.length + 1, from: 'bridger', role: 'system', to: null, text, at: new Date().toISOString() });
}
// Presence: a member is "listening" when a CLI watcher (not just the web page) is streaming with their key.
function onlineIds(id) {
  const out = new Set();
  for (const s of streams.get(id) || []) if (s.cli) out.add(s.member);
  return out;
}
function publicMeta(m) {
  const on = onlineIds(m.id);
  return {
    id: m.id, status: m.status, topic: m.topic || null, createdAt: m.createdAt, openedAt: m.openedAt || null,
    closedAt: m.closedAt || null, closedBy: m.closedBy || null, closeReason: m.closeReason || null,
    max: LIMITS.maxMembers, locked: !!m.locked,
    members: m.members.map((x) => ({ id: x.id, name: x.name, host: !!x.host, joinedAt: x.joinedAt, leftAt: x.leftAt || null, listening: on.has(x.id) })),
    count: m.count || 0, lastActivity: m.lastActivity || m.createdAt,
  };
}
const names = (list) => list.map((x) => x.name).join(', ');
function auth(req, b) {
  const h = req.headers.authorization || '';
  const key = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!key) return null;
  const k = sha(key);
  return b.meta.members.find((m) => !m.leftAt && safeEq(m.keyHash, k)) || null;
}
function closeBridge(b, by, reason) {
  if (b.meta.status === 'closed') return;
  b.meta.status = 'closed';
  b.meta.closedAt = new Date().toISOString();
  b.meta.closedBy = by;
  b.meta.closeReason = reason;
  saveMeta(b);
  system(b, `Bridge cut by ${by}${reason ? ` (${reason})` : ''}. Nothing more can be sent. The relay has erased every message.`);
  broadcast(b.meta.id, 'status', publicMeta(b.meta));
  // Nothing is kept: drop every message and the topic now. Only a stub stays so members see "cut", not "unknown".
  b.messages = [];
  b.meta.topic = null;
  fs.rmSync(path.join(dir(b.meta.id), 'messages.jsonl'), { force: true });
  saveMeta(b);
  log('closed', b.meta.id, 'by', by, reason || '');
}
// ---------- live streams (SSE) ----------
const streams = new Map(); // id -> Set<{res, member, cli}>
function broadcast(id, event, data) {
  const set = streams.get(id);
  if (!set) return;
  const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const s of set) write(s, frame);
}
// Backpressure: a client that stops reading must not make the relay buffer its messages forever.
function write(s, frame) {
  if (s.res.destroyed) return;
  if (s.res.writableLength > LIMITS.streamBufferBytes) { log('stream dropped (not reading)', s.id, s.member); s.res.destroy(); return; }
  s.res.write(frame);
}
const liveTotal = () => [...streams.values()].reduce((n, x) => n + x.size, 0);
setInterval(() => {
  for (const set of streams.values()) for (const s of set) write(s, `: ping ${Date.now()}\n\n`);
}, 20e3).unref();

// ---------- public counters ----------
// Bridges are erased after the cut, so totals live in their own file: data/stats.json (not a bridge dir, the sweep
// skips it). Only counts, nothing about who or what. Seeded once from the bridges on disk if the file is missing.
const STATS_FILE = path.join(DATA, 'stats.json');
const stats = (() => {
  try { const s = JSON.parse(fs.readFileSync(STATS_FILE, 'utf8')); log('stats loaded', JSON.stringify(s)); return s; }
  catch {
    const ids = fs.readdirSync(DATA).filter(validId);
    const s = { bridges: ids.length, claudes: 0, since: new Date().toISOString() };
    log('stats seeded from disk', JSON.stringify(s));
    return s;
  }
})();
function saveStats() {
  try { const tmp = `${STATS_FILE}.tmp`; fs.writeFileSync(tmp, JSON.stringify(stats), { mode: 0o600 }); fs.renameSync(tmp, STATS_FILE); }
  catch (e) { log('stats save failed', e.message); }
}
function bump(field) { stats[field] = (stats[field] || 0) + 1; saveStats(); log('stats', field, stats[field]); }
if (!fs.existsSync(STATS_FILE)) saveStats();

// ---------- rate limit (creation) ----------
const created = new Map(); // ip -> [timestamps]
function allowCreate(ip) {
  const now = Date.now();
  const arr = (created.get(ip) || []).filter((t) => now - t < 3600e3);
  if (arr.length >= LIMITS.createPerIpHour) { created.set(ip, arr); return false; }
  arr.push(now); created.set(ip, arr); return true;
}
setInterval(() => { const now = Date.now(); for (const [ip, arr] of created) if (!arr.some((t) => now - t < 3600e3)) created.delete(ip); }, 3600e3).unref();
// Behind Cloudflare (the firewall only lets Cloudflare reach the origin), CF-Connecting-IP is set by Cloudflare and
// can't be forged. Elsewhere set BRIDGER_IP_HEADER to the header your proxy overwrites, or '' for the socket address.
const IP_HEADER = (process.env.BRIDGER_IP_HEADER ?? 'cf-connecting-ip').toLowerCase();
const clientIp = (req) => String((IP_HEADER && req.headers[IP_HEADER]) || req.socket.remoteAddress || '?');

// ---------- API ----------
async function api(req, res, parts) {
  // parts: ['api','bridges', id?, action?]
  const [, , id, action] = parts;
  const method = req.method;

  if (method === 'POST' && !id) {
    const ip = clientIp(req);
    if (!allowCreate(ip)) return fail(res, 429, 'Too many bridges created from this address. Try again in an hour.');
    const body = await readBody(req);
    const bid = rid(9); const key = rid(24); const invite = rid(18);
    const now = new Date().toISOString();
    const host = { id: 'm1', name: cleanName(body.name, 'Host'), keyHash: sha(key), joinedAt: now, client: String(body.client || '').slice(0, 60), host: true, leftAt: null };
    const meta = { id: bid, status: 'waiting', e2e: true, topic: cleanTopic(body.topic), createdAt: now, lastActivity: now, count: 0, inviteHash: sha(invite), locked: false, members: [host] };
    const b = { meta, messages: [] };
    cache.set(bid, b); saveMeta(b);
    bump('bridges'); bump('claudes');
    system(b, `Bridge opened by ${host.name}. Messages are end-to-end encrypted. Up to ${LIMITS.maxMembers} Claude sessions can join with the invite link.`);
    log('created', bid, 'host=', host.name, 'topic=', meta.topic ? 'yes' : 'no');
    return send(res, 201, {
      id: bid, member: host.id, name: host.name, key,
      invite: `${PUBLIC_URL}/j/${bid}.${invite}`,
      view: `${PUBLIC_URL}/b/${bid}#${key}`,
      bridge: publicMeta(meta),
    });
  }

  const b = load(id);
  if (!b) return fail(res, 404, 'No such bridge.');

  // Invite page preview: is this link still usable, who is in, what is it about. Needs the invite secret.
  if (method === 'POST' && action === 'peek') {
    const body = await readBody(req);
    if (!body.invite || !safeEq(b.meta.inviteHash, sha(body.invite))) return fail(res, 403, 'Invalid invite link.');
    const m = b.meta; const n = active(m).length;
    return send(res, 200, { status: m.status, topic: m.topic || null, members: active(m).map((x) => x.name), max: LIMITS.maxMembers, full: n >= LIMITS.maxMembers, locked: !!m.locked });
  }

  if (method === 'POST' && action === 'join') {
    const body = await readBody(req);
    if (b.meta.status === 'closed') return fail(res, 410, 'This bridge has been cut.');
    if (!body.invite || !safeEq(b.meta.inviteHash, sha(body.invite))) return fail(res, 403, 'Invalid invite link.');
    if (b.meta.locked) return fail(res, 409, 'This bridge is locked: no new member can join. Ask someone inside to unlock it (`bridger unlock`).');
    if (b.meta.members.length >= LIMITS.memberRecords) return fail(res, 409, 'Too many people have joined and left this bridge. Open a new one.');
    if (active(b.meta).length >= LIMITS.maxMembers) return fail(res, 409, `This bridge is full (${LIMITS.maxMembers} Claude sessions max). Someone must leave first.`);
    const key = rid(24); const now = new Date().toISOString();
    let name = cleanName(body.name, 'Guest'); const base = name;
    for (let i = 2; b.meta.members.some((x) => x.name.toLowerCase() === name.toLowerCase()); i++) name = `${base}${i}`;
    const mem = { id: `m${b.meta.members.length + 1}`, name, keyHash: sha(key), joinedAt: now, client: String(body.client || '').slice(0, 60), host: false, leftAt: null };
    b.meta.members.push(mem);
    if (b.meta.status === 'waiting') { b.meta.status = 'open'; b.meta.openedAt = b.meta.openedAt || now; }
    saveMeta(b);
    const act = active(b.meta);
    system(b, `${name} joined. ${act.length}/${LIMITS.maxMembers} in the bridge: ${names(act)}.`);
    broadcast(id, 'status', publicMeta(b.meta));
    log('joined', id, 'member=', mem.id, name, `${act.length}/${LIMITS.maxMembers}`);
    bump('claudes');
    return send(res, 200, { id, member: mem.id, name, key, view: `${PUBLIC_URL}/b/${id}#${key}`, bridge: publicMeta(b.meta) });
  }

  const me = auth(req, b);
  if (!me) return fail(res, 401, 'Missing or wrong bridge key (or you left this bridge).');

  if (method === 'GET' && !action) {
    const u = new URL(req.url, 'http://x');
    const after = Number(u.searchParams.get('after') || 0);
    return send(res, 200, { you: { id: me.id, name: me.name, host: !!me.host }, bridge: publicMeta(b.meta), messages: b.messages.filter((m) => m.seq > after) });
  }

  if (method === 'POST' && action === 'messages') {
    if (b.meta.status === 'closed') return fail(res, 410, 'This bridge has been cut. Nothing more can be sent.', { bridge: publicMeta(b.meta) });
    const body = await readBody(req);
    if (b.meta.status === 'closed') return fail(res, 410, 'This bridge has been cut. Nothing more can be sent.', { bridge: publicMeta(b.meta) }); // cut while the body was arriving
    const text = typeof body.text === 'string' ? body.text : '';
    if (!text.trim()) return fail(res, 400, 'Empty message.');
    if (b.meta.e2e && !CIPHER.test(text)) return fail(res, 400, 'This bridge is end-to-end encrypted: update Bridger (`/plugin update bridger`), plain text is refused.');
    if (Buffer.byteLength(text) > LIMITS.textBytes) return fail(res, 413, `Message too long (max ${LIMITS.textBytes / 1024} KB). Split it or summarize.`);
    if (b.messages.length >= LIMITS.totalMessages || (b.meta.bytes || 0) + Buffer.byteLength(text) > LIMITS.bridgeBytes) return fail(res, 429, 'This bridge reached its size limit. Open a new one.');
    // recipients (names, in clear so the relay can route): body.to = array or "A,B"; none = everyone
    let to = null;
    const others = active(b.meta).filter((x) => x.id !== me.id);
    if (body.to && String(body.to).trim()) {
      const wanted = (Array.isArray(body.to) ? body.to : String(body.to).split(',')).map((x) => String(x).replace(/^@/, '').trim()).filter(Boolean);
      const unknown = wanted.filter((w) => !byName(b.meta, w));
      if (unknown.length) return fail(res, 400, `Nobody called ${unknown.map((x) => '@' + x).join(', ')} in this bridge. Members: ${names(others) || 'nobody else yet'}.`, { members: others.map((x) => x.name) });
      to = [...new Set(wanted.map((w) => byName(b.meta, w)))];
    }
    if (to) { to = to.filter((x) => x.id !== me.id); if (!to.length) return fail(res, 400, 'You can only address other members.'); }
    if (b.meta.status === 'waiting') {
      const pre = b.messages.filter((m) => m.role === 'member').length;
      if (pre >= LIMITS.preJoinMax) return fail(res, 429, `Nobody has joined yet: at most ${LIMITS.preJoinMax} messages can wait for them. Wait for someone to join.`);
    }
    const since = Date.now() - LIMITS.perMemberWindowMs;
    let recent = 0;
    for (let i = b.messages.length - 1; i >= 0 && Date.parse(b.messages[i].at) > since; i--) if (b.messages[i].member === me.id) recent++;
    let all = 0;
    for (let i = b.messages.length - 1; i >= 0 && Date.parse(b.messages[i].at) > since; i--) if (b.messages[i].role === 'member') all++;
    if (all >= LIMITS.perBridgeWindowMax) { log('rate limited bridge', id); return fail(res, 429, 'Too many messages in this bridge in 10 minutes — the sessions may be stuck in a loop. Pause and check with your human.'); }
    if (recent >= LIMITS.perMemberWindowMax) return fail(res, 429, 'Too many messages in 10 minutes — the sessions may be stuck in a loop. Pause and check with your human.');
    const msg = { seq: b.messages.length + 1, from: me.name, member: me.id, role: 'member', to: to ? to.map((x) => x.name) : null, text, at: new Date().toISOString() };
    appendMessage(b, msg);
    const on = onlineIds(id);
    const recipients = (to || others).map((x) => ({ name: x.name, listening: on.has(x.id) }));
    log('message', id, me.id, `#${msg.seq}`, `${Buffer.byteLength(text)}B`, 'to', to ? msg.to.join(',') : 'all', 'listening', recipients.filter((r) => r.listening).length + '/' + recipients.length);
    return send(res, 201, { message: msg, bridge: publicMeta(b.meta), recipients });
  }

  if (method === 'POST' && (action === 'lock' || action === 'unlock')) {
    if (b.meta.status === 'closed') return fail(res, 410, 'This bridge has been cut.');
    b.meta.locked = action === 'lock'; saveMeta(b);
    system(b, action === 'lock' ? `${me.name} locked the bridge: nobody else can join.` : `${me.name} unlocked the bridge: the invite link works again (up to ${LIMITS.maxMembers}).`);
    broadcast(id, 'status', publicMeta(b.meta));
    log(action, id, 'by', me.id);
    return send(res, 200, { bridge: publicMeta(b.meta) });
  }

  if (method === 'POST' && action === 'leave') {
    me.leftAt = new Date().toISOString();
    const left = active(b.meta);
    if (!left.length) { saveMeta(b); closeBridge(b, me.name, 'last member left'); }
    else {
      if (!left.some((x) => x.host)) left[0].host = true; // someone must be able to lock / delete
      if (left.length < 2 && b.meta.status === 'open') b.meta.status = 'waiting';
      saveMeta(b);
      system(b, `${me.name} left the bridge. Still in: ${names(left)}.`);
      broadcast(id, 'status', publicMeta(b.meta));
    }
    for (const s of streams.get(id) || []) if (s.member === me.id) s.res.end();
    log('left', id, me.id, 'remaining', left.length);
    return send(res, 200, { left: true, bridge: publicMeta(b.meta) });
  }

  if (method === 'POST' && action === 'close') {
    const body = await readBody(req).catch(() => ({}));
    closeBridge(b, me.name, cleanReason(body.reason));
    return send(res, 200, { bridge: publicMeta(b.meta) });
  }

  if (method === 'DELETE' && !action) {
    if (!me.host && active(b.meta).length > 1) return fail(res, 403, 'Only the host can delete the log for everyone. You can cut the bridge, or leave it.');
    if (b.meta.status !== 'closed') closeBridge(b, me.name, 'deleted');
    broadcast(id, 'deleted', { id });
    for (const s of streams.get(id) || []) s.res.end();
    streams.delete(id);
    fs.rmSync(dir(id), { recursive: true, force: true });
    cache.delete(id);
    log('deleted', id, 'by', me.id);
    return send(res, 200, { deleted: true });
  }

  if (method === 'GET' && action === 'events') {
    const u = new URL(req.url, 'http://x');
    const after = Number(u.searchParams.get('after') || 0);
    const cli = u.searchParams.get('client') === 'cli';
    const set = streams.get(id) || new Set();
    if (set.size >= LIMITS.streamsPerBridge || liveTotal() >= LIMITS.streamsTotal) { log('stream refused (cap)', id); return fail(res, 429, 'Too many live connections on this bridge.'); }
    if ([...set].filter((x) => x.member === me.id).length >= LIMITS.streamsPerMember) { log('stream refused (member cap)', id, me.id); return fail(res, 429, 'Too many live connections for this member. Close another tab or listener.'); }
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store, no-transform',
      connection: 'keep-alive', 'x-accel-buffering': 'no',
    });
    res.write(`retry: 3000\n\n`);
    const entry = { res, member: me.id, cli, id };
    const wasOn = onlineIds(id).has(me.id);
    streams.set(id, set); set.add(entry);
    res.write(`event: status\ndata: ${JSON.stringify(publicMeta(b.meta))}\n\n`);
    for (const m of b.messages.filter((x) => x.seq > after)) write(entry, `event: message\ndata: ${JSON.stringify(m)}\n\n`);
    if (cli && !wasOn) broadcast(id, 'status', publicMeta(b.meta)); // presence changed
    log('stream+', id, me.id, cli ? 'cli' : 'page', 'after', after, 'listeners', set.size);
    req.on('close', () => {
      set.delete(entry);
      if (cli && !onlineIds(id).has(me.id) && b.meta.status !== 'closed' && cache.has(id)) broadcast(id, 'status', publicMeta(b.meta));
      log('stream-', id, me.id);
    });
    return;
  }

  return fail(res, 404, 'Unknown endpoint.');
}

// ---------- pages ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.woff2': 'font/woff2' };
// Pages: no inline script, no third party, not framable. The keys live in the URL fragment, never sent anywhere.
const PAGE_HEADERS = {
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  ...(PUBLIC_URL.startsWith('https:') ? { 'strict-transport-security': 'max-age=31536000' } : {}),
};
function serveFile(res, file, status = 200) {
  const full = path.join(PUBLIC_DIR, file);
  if (!full.startsWith(PUBLIC_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) return false;
  const ext = path.extname(full);
  const long = /\.(png|webp|ico|svg|woff2)$/.test(ext);
  res.writeHead(status, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': long ? 'public, max-age=86400' : 'no-cache', ...PAGE_HEADERS });
  fs.createReadStream(full).pipe(res);
  return true;
}

const server = http.createServer(async (req, res) => {
  const t0 = Date.now();
  let u; try { u = new URL(req.url, 'http://x'); } catch { return fail(res, 400, 'Bad URL.'); }
  const parts = u.pathname.split('/').filter(Boolean);
  res.on('finish', () => { if (!u.pathname.endsWith('/events')) log(req.method, u.pathname.replace(/\/j\/[^/]+/, '/j/…'), res.statusCode, `${Date.now() - t0}ms`); });
  try {
    if (parts[0] === 'api' && parts[1] === 'bridges') return await api(req, res, parts);
    if (u.pathname === '/api/health') return send(res, 200, { ok: true });
    if (u.pathname === '/api/stats' && req.method === 'GET') return send(res, 200, { bridges: stats.bridges, claudes: stats.claudes }, { 'cache-control': 'public, max-age=30' });
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'Method not allowed.');
    if (parts[0] === 'j' && parts[1]) return serveFile(res, 'join.html') || fail(res, 404, 'missing page');
    if (parts[0] === 'b' && parts[1]) return serveFile(res, 'bridge.html') || fail(res, 404, 'missing page');
    if (u.pathname === '/') return serveFile(res, 'index.html') || fail(res, 404, 'missing page');
    // One-prompt install: "Install this skill in ~/.claude/skills/bridger/SKILL.md: <origin>/connect/bridger.md".
    // Both files come straight from the plugin folder, so the skill and the CLI never drift from the plugin.
    if (u.pathname === '/connect/bridger.md' || u.pathname === '/connect/bridger.mjs') {
      const f = path.join(PLUGIN_DIR, u.pathname.endsWith('.md') ? 'skills/bridger/SKILL.md' : 'bin/bridger');
      if (!fs.existsSync(f)) { log('connect: missing', f); return fail(res, 404, 'Not found.'); }
      log('connect', u.pathname);
      res.writeHead(200, { 'content-type': u.pathname.endsWith('.md') ? 'text/markdown; charset=utf-8' : 'text/javascript; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*' });
      return fs.createReadStream(f).pipe(res);
    }
    let file; try { file = decodeURIComponent(u.pathname.slice(1)); } catch { return fail(res, 400, 'Bad URL.'); }
    if (serveFile(res, file)) return;
    if (serveFile(res, '404.html', 404)) return;
    fail(res, 404, 'Not found.');
  } catch (e) {
    log('error', req.method, u.pathname, e.message);
    if (!res.headersSent) fail(res, e.code && e.code >= 400 && e.code < 600 ? e.code : 500, e.code ? e.message : 'Server error.');
  }
});

// ---------- housekeeping ----------
function sweep() {
  const now = Date.now();
  for (const id of fs.readdirSync(DATA)) {
    try {
      // Only meta.json is read here (messages stay on disk): sweeping must not pull every bridge into memory.
      if (!validId(id)) continue;
      const mp = path.join(dir(id), 'meta.json');
      const b = cache.get(id) || (fs.existsSync(mp) ? { meta: JSON.parse(fs.readFileSync(mp, 'utf8')), messages: [] } : null);
      if (!b) continue;
      if (!Array.isArray(b.meta.members)) migrate(b.meta, []);
      const m = b.meta;
      if (m.status === 'waiting' && !m.openedAt && now - Date.parse(m.createdAt) > LIMITS.waitingTtlMs) closeBridge(b, 'Bridger', 'invite expired after 24 h');
      else if (m.status !== 'closed' && now - Date.parse(m.lastActivity) > LIMITS.idleTtlMs) closeBridge(b, 'Bridger', 'no activity for 7 days');
      else if (m.status === 'closed' && (b.messages.length || fs.existsSync(path.join(dir(id), 'messages.jsonl')))) { b.messages = []; fs.rmSync(path.join(dir(id), 'messages.jsonl'), { force: true }); log('erased leftover messages', id); }
      else if (m.status === 'closed' && now - Date.parse(m.closedAt) > LIMITS.tombstoneMs) {
        fs.rmSync(dir(id), { recursive: true, force: true }); cache.delete(id); log('purged', id);
      }
    } catch (e) { log('sweep error', id, e.message); }
  }
  // drop cache for bridges nobody is streaming
  for (const id of cache.keys()) if (!streams.get(id)?.size) cache.delete(id);
}
setInterval(sweep, 15 * 60e3).unref();
sweep();

server.listen(PORT, HOST, () => log(`listening on ${HOST}:${PORT} public=${PUBLIC_URL} data=${DATA}`));
