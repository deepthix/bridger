#!/usr/bin/env node
// Bridger relay — zero dependency. Stores each bridge as data/<id>/meta.json + messages.jsonl.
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
const PUBLIC_URL = (process.env.BRIDGER_PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');

const LIMITS = {
  textBytes: 64 * 1024,          // one message
  bodyBytes: 80 * 1024,
  perMemberWindowMs: 10 * 60e3,  // anti-loop: max messages per member per window
  perMemberWindowMax: 120,
  totalMessages: 5000,
  createPerIpHour: 30,
  waitingTtlMs: 24 * 3600e3,     // invite not used → expires
  idleTtlMs: 7 * 24 * 3600e3,    // open bridge with no traffic → closed
  retainClosedMs: 30 * 24 * 3600e3,
  nameLen: 40,
};

const log = (...a) => console.log(new Date().toISOString(), '[bridger]', ...a);
fs.mkdirSync(DATA, { recursive: true });

// ---------- helpers ----------
const rid = (n) => crypto.randomBytes(n).toString('base64url');
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const safeEq = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const validId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{6,32}$/.test(id);
const cleanName = (n, dflt) => (String(n || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, LIMITS.nameLen) || dflt);
const dir = (id) => path.join(DATA, id);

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
function load(id) {
  if (!validId(id)) return null;
  if (cache.has(id)) return cache.get(id);
  const d = dir(id);
  if (!fs.existsSync(path.join(d, 'meta.json'))) return null;
  const meta = JSON.parse(fs.readFileSync(path.join(d, 'meta.json'), 'utf8'));
  const mf = path.join(d, 'messages.jsonl');
  const messages = fs.existsSync(mf) ? fs.readFileSync(mf, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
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
  saveMeta(b);
  broadcast(b.meta.id, 'message', msg);
}
function system(b, text) {
  appendMessage(b, { seq: b.messages.length + 1, from: 'bridger', role: 'system', text, at: new Date().toISOString() });
}
function publicMeta(m) {
  return {
    id: m.id, status: m.status, createdAt: m.createdAt, openedAt: m.openedAt || null,
    closedAt: m.closedAt || null, closedBy: m.closedBy || null, closeReason: m.closeReason || null,
    host: m.members.host ? { name: m.members.host.name } : null,
    guest: m.members.guest ? { name: m.members.guest.name } : null,
    count: m.count || 0, lastActivity: m.lastActivity || m.createdAt,
  };
}
function auth(req, b) {
  const h = req.headers.authorization || '';
  const key = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!key) return null;
  const k = sha(key);
  for (const role of ['host', 'guest']) {
    const m = b.meta.members[role];
    if (m && safeEq(m.keyHash, k)) return role;
  }
  return null;
}
function closeBridge(b, by, reason) {
  if (b.meta.status === 'closed') return;
  b.meta.status = 'closed';
  b.meta.closedAt = new Date().toISOString();
  b.meta.closedBy = by;
  b.meta.closeReason = reason;
  saveMeta(b);
  const who = by === 'host' || by === 'guest' ? (b.meta.members[by]?.name || by) : 'Bridger';
  system(b, `Bridge cut by ${who}${reason ? ` (${reason})` : ''}. Nothing more can be sent.`);
  broadcast(b.meta.id, 'status', publicMeta(b.meta));
  log('closed', b.meta.id, 'by', by, reason || '');
}

// ---------- live streams (SSE) ----------
const streams = new Map(); // id -> Set<{res, role}>
function broadcast(id, event, data) {
  const set = streams.get(id);
  if (!set) return;
  const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const s of set) s.res.write(frame);
}
setInterval(() => {
  for (const set of streams.values()) for (const s of set) s.res.write(`: ping ${Date.now()}\n\n`);
}, 20e3).unref();

// ---------- rate limit (creation) ----------
const created = new Map(); // ip -> [timestamps]
function allowCreate(ip) {
  const now = Date.now();
  const arr = (created.get(ip) || []).filter((t) => now - t < 3600e3);
  if (arr.length >= LIMITS.createPerIpHour) { created.set(ip, arr); return false; }
  arr.push(now); created.set(ip, arr); return true;
}
const clientIp = (req) => (req.headers['cf-connecting-ip'] || req.headers['x-real-ip'] || req.socket.remoteAddress || '?').toString();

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
    const meta = {
      id: bid, status: 'waiting', createdAt: now, lastActivity: now, count: 0,
      inviteHash: sha(invite),
      members: { host: { name: cleanName(body.name, 'Host'), keyHash: sha(key), joinedAt: now, client: String(body.client || '').slice(0, 60) } },
    };
    const b = { meta, messages: [] };
    cache.set(bid, b); saveMeta(b);
    system(b, `Bridge opened by ${meta.members.host.name}. Waiting for the other side to join.`);
    log('created', bid, 'host=', meta.members.host.name, 'ip=', ip);
    return send(res, 201, {
      id: bid, role: 'host', key,
      invite: `${PUBLIC_URL}/j/${bid}.${invite}`,
      view: `${PUBLIC_URL}/b/${bid}#${key}`,
      bridge: publicMeta(meta),
    });
  }

  const b = load(id);
  if (!b) return fail(res, 404, 'No such bridge.');

  if (method === 'POST' && action === 'join') {
    const body = await readBody(req);
    if (b.meta.status === 'closed') return fail(res, 410, 'This bridge has been cut.');
    if (b.meta.members.guest) return fail(res, 409, 'Someone already joined this bridge. Invite links work once — ask for a new one.');
    if (!body.invite || !safeEq(b.meta.inviteHash, sha(body.invite))) return fail(res, 403, 'Invalid invite link.');
    const key = rid(24); const now = new Date().toISOString();
    b.meta.members.guest = { name: cleanName(body.name, 'Guest'), keyHash: sha(key), joinedAt: now, client: String(body.client || '').slice(0, 60) };
    b.meta.status = 'open'; b.meta.openedAt = now; b.meta.inviteHash = 'used';
    saveMeta(b);
    system(b, `${b.meta.members.guest.name} joined. The bridge is open: both Claude sessions can now talk.`);
    broadcast(id, 'status', publicMeta(b.meta));
    log('joined', id, 'guest=', b.meta.members.guest.name);
    return send(res, 200, { id, role: 'guest', key, view: `${PUBLIC_URL}/b/${id}#${key}`, bridge: publicMeta(b.meta) });
  }

  const role = auth(req, b);
  if (!role) return fail(res, 401, 'Missing or wrong bridge key.');

  if (method === 'GET' && !action) {
    const u = new URL(req.url, 'http://x');
    const after = Number(u.searchParams.get('after') || 0);
    return send(res, 200, { role, you: b.meta.members[role].name, bridge: publicMeta(b.meta), messages: b.messages.filter((m) => m.seq > after) });
  }

  if (method === 'POST' && action === 'messages') {
    if (b.meta.status === 'closed') return fail(res, 410, 'This bridge has been cut. Nothing more can be sent.', { bridge: publicMeta(b.meta) });
    const body = await readBody(req);
    const text = typeof body.text === 'string' ? body.text : '';
    if (!text.trim()) return fail(res, 400, 'Empty message.');
    if (Buffer.byteLength(text) > LIMITS.textBytes) return fail(res, 413, `Message too long (max ${LIMITS.textBytes / 1024} KB). Split it or summarize.`);
    if (b.messages.length >= LIMITS.totalMessages) return fail(res, 429, 'This bridge reached its message limit. Open a new one.');
    const since = Date.now() - LIMITS.perMemberWindowMs;
    const recent = b.messages.filter((m) => m.role === role && Date.parse(m.at) > since).length;
    if (recent >= LIMITS.perMemberWindowMax) return fail(res, 429, 'Too many messages in 10 minutes — the two sessions may be stuck in a loop. Pause and check with your human.');
    const msg = { seq: b.messages.length + 1, from: b.meta.members[role].name, role, text, at: new Date().toISOString() };
    appendMessage(b, msg);
    log('message', id, role, `#${msg.seq}`, `${Buffer.byteLength(text)}B`);
    return send(res, 201, { message: msg, bridge: publicMeta(b.meta), delivered: b.meta.status === 'open' });
  }

  if (method === 'POST' && action === 'close') {
    const body = await readBody(req).catch(() => ({}));
    closeBridge(b, role, String(body.reason || '').slice(0, 200));
    return send(res, 200, { bridge: publicMeta(b.meta) });
  }

  if (method === 'DELETE' && !action) {
    if (b.meta.status !== 'closed') closeBridge(b, role, 'deleted');
    broadcast(id, 'deleted', { id });
    fs.rmSync(dir(id), { recursive: true, force: true });
    cache.delete(id);
    log('deleted', id, 'by', role);
    return send(res, 200, { deleted: true });
  }

  if (method === 'GET' && action === 'events') {
    const u = new URL(req.url, 'http://x');
    const after = Number(u.searchParams.get('after') || 0);
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store, no-transform',
      connection: 'keep-alive', 'x-accel-buffering': 'no',
    });
    res.write(`retry: 3000\n\n`);
    res.write(`event: status\ndata: ${JSON.stringify(publicMeta(b.meta))}\n\n`);
    for (const m of b.messages.filter((x) => x.seq > after)) res.write(`event: message\ndata: ${JSON.stringify(m)}\n\n`);
    const entry = { res, role };
    if (!streams.has(id)) streams.set(id, new Set());
    streams.get(id).add(entry);
    log('stream+', id, role, 'after', after, 'listeners', streams.get(id).size);
    req.on('close', () => { streams.get(id)?.delete(entry); log('stream-', id, role); });
    return;
  }

  return fail(res, 404, 'Unknown endpoint.');
}

// ---------- pages ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8' };
function serveFile(res, file, status = 200) {
  const full = path.join(PUBLIC_DIR, file);
  if (!full.startsWith(PUBLIC_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) return false;
  const ext = path.extname(full);
  const long = /\.(png|webp|ico|svg)$/.test(ext);
  res.writeHead(status, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': long ? 'public, max-age=86400' : 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
  fs.createReadStream(full).pipe(res);
  return true;
}

const server = http.createServer(async (req, res) => {
  const t0 = Date.now();
  const u = new URL(req.url, 'http://x');
  const parts = u.pathname.split('/').filter(Boolean);
  res.on('finish', () => { if (!u.pathname.endsWith('/events')) log(req.method, u.pathname.replace(/\/j\/[^/]+/, '/j/…'), res.statusCode, `${Date.now() - t0}ms`); });
  try {
    if (parts[0] === 'api' && parts[1] === 'bridges') return await api(req, res, parts);
    if (u.pathname === '/api/health') return send(res, 200, { ok: true, bridges: fs.readdirSync(DATA).length, live: [...streams.values()].reduce((n, s) => n + s.size, 0) });
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'Method not allowed.');
    if (parts[0] === 'j' && parts[1]) return serveFile(res, 'join.html') || fail(res, 404, 'missing page');
    if (parts[0] === 'b' && parts[1]) return serveFile(res, 'bridge.html') || fail(res, 404, 'missing page');
    if (u.pathname === '/') return serveFile(res, 'index.html') || fail(res, 404, 'missing page');
    if (serveFile(res, decodeURIComponent(u.pathname.slice(1)))) return;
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
      const b = load(id); if (!b) continue;
      const m = b.meta;
      if (m.status === 'waiting' && now - Date.parse(m.createdAt) > LIMITS.waitingTtlMs) closeBridge(b, 'bridger', 'invite expired after 24 h');
      else if (m.status === 'open' && now - Date.parse(m.lastActivity) > LIMITS.idleTtlMs) closeBridge(b, 'bridger', 'no activity for 7 days');
      else if (m.status === 'closed' && now - Date.parse(m.closedAt) > LIMITS.retainClosedMs) {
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
