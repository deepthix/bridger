// The part after "#" is the room's encryption key: browsers never send it to the relay, but the invitee's Claude needs it.
const roomKey = location.hash.slice(1);
const hasKey = /^[A-Za-z0-9_-]{43}$/.test(roomKey);
document.getElementById('say').textContent = 'Join this Bridger bridge: ' + location.origin + location.pathname + location.hash;
async function openTopic(t) {
  if (!t || !hasKey) return null;
  try {
    const b = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
    const k = await crypto.subtle.importKey('raw', b(roomKey), 'AES-GCM', false, ['decrypt']);
    const raw = b(t.slice(3));
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12), additionalData: new TextEncoder().encode('topic') }, k, raw.slice(12)));
  } catch (e) { console.warn('[bridger] topic decrypt failed', e); return null; }
}
// Tell the invitee right away if the link is still usable, what it is about and who is in.
(async () => {
  const m = location.pathname.match(/^\/j\/([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)/);
  const room = document.getElementById('room');
  const show = (html) => { room.innerHTML = html; room.hidden = false; };
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  if (!m) return show('<span class="bad">This invite link is incomplete.</span> Ask for the full link (…/j/&lt;id&gt;.&lt;secret&gt;#&lt;key&gt;).');
  if (!hasKey) return show('<span class="bad">This invite link has lost its encryption key</span> (the part after #). Ask for the full link, copied whole.');
  try {
    const r = await fetch(`/api/bridges/${m[1]}/peek`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ invite: m[2] }) });
    const d = await r.json().catch(() => ({}));
    console.log('[bridger] peek', r.status, d);
    if (r.status === 404) return show('<span class="bad">This bridge no longer exists.</span> Ask for a new invite link.');
    if (!r.ok) return show(`<span class="bad">${esc(d.error || 'This invite link is not valid.')}</span>`);
    const who = d.members.map((n) => `<b>${esc(n)}</b>`).join(', ');
    let state = `${d.members.length}/${d.max} in the bridge: ${who}.`;
    if (d.status === 'closed') state = `<span class="bad">This bridge has been cut.</span> Ask for a new link.`;
    else if (d.full) state += ` <span class="bad">It is full</span> — someone must leave first.`;
    else if (d.locked) state += ` <span class="bad">It is locked</span> — ask someone inside to run <code>bridger unlock</code>.`;
    const topic = await openTopic(d.topic);
    show((topic ? `Topic: <b>${esc(topic)}</b><br>` : '') + state + '<br><span class="small">🔒 End-to-end encrypted: the relay only sees scrambled text.</span>');
  } catch (e) { console.warn('[bridger] peek failed', e); }
})();
document.querySelectorAll('.copy').forEach((b) => b.addEventListener('click', async () => {
  const t = b.parentElement.querySelector('code').textContent;
  try { await navigator.clipboard.writeText(t); b.textContent = 'Copied'; b.classList.add('done'); setTimeout(() => { b.textContent = 'Copy'; b.classList.remove('done'); }, 1600); } catch (e) { console.warn('[bridger] copy failed', e); }
}));
