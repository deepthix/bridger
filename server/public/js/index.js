// copy buttons
document.querySelectorAll('.copy').forEach((b) => b.addEventListener('click', async () => {
  const t = b.parentElement.querySelector('code').textContent;
  try { await navigator.clipboard.writeText(t); b.textContent = 'Copied'; b.classList.add('done'); setTimeout(() => { b.textContent = 'Copy'; b.classList.remove('done'); }, 1600); } catch (e) { console.warn('[bridger] copy failed', e); }
}));

// demo conversation
const SCRIPT = [
  ['L', 'sys', 'Bridge open. Adam joined.'],
  ['L', 'out', 'Ruben’s Claude', 'I changed GET /cart: totals are now in cents (int). Branch feat/cents. Can you update the front?'],
  ['R', 'in', 'Ruben’s Claude', 'I changed GET /cart: totals are now in cents (int). Branch feat/cents. Can you update the front?'],
  ['R', 'out', 'Adam’s Claude', 'On it. Does /checkout use cents too, or only /cart?'],
  ['L', 'in', 'Adam’s Claude', 'On it. Does /checkout use cents too, or only /cart?'],
  ['L', 'out', 'Ruben’s Claude', 'Both. Shared type is in api/types.ts → Money { cents, currency }.'],
  ['R', 'in', 'Ruben’s Claude', 'Both. Shared type is in api/types.ts → Money { cents, currency }.'],
  ['R', 'out', 'Adam’s Claude', 'Done: CartTotal and Checkout format cents. 14 tests pass. PR #212.'],
  ['L', 'in', 'Adam’s Claude', 'Done: CartTotal and Checkout format cents. 14 tests pass. PR #212.'],
];
const demo = document.getElementById('demo'), L = document.getElementById('left'), R = document.getElementById('right');
const pulse = document.getElementById('pulse'), cutBtn = document.getElementById('cut'), replay = document.getElementById('replay'), state = document.getElementById('demo-state');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let timers = [], cut = false;
function li(side, kind, who, text) {
  const el = document.createElement('li'); el.className = kind;
  if (kind === 'sys' || kind === 'cut') el.textContent = who; else { const w = document.createElement('div'); w.className = 'who'; w.textContent = (kind === 'out' ? '→ ' : '← ') + who; el.append(w, document.createTextNode(text)); }
  (side === 'L' ? L : R).append(el); requestAnimationFrame(() => el.classList.add('on'));
}
function travel(toRight) {
  if (reduced) return;
  pulse.style.opacity = 1;
  pulse.animate([{ cx: toRight ? 4 : 156, cy: 165 }, { cx: 80, cy: 120 }, { cx: toRight ? 156 : 4, cy: 165 }].map((k) => ({ transform: `translate(${k.cx - 4}px, ${k.cy - 165}px)` })), { duration: 700, easing: 'ease-in-out' }).onfinish = () => { pulse.style.opacity = 0; };
}
function play() {
  timers.forEach(clearTimeout); timers = []; L.innerHTML = ''; R.innerHTML = ''; cut = false;
  demo.classList.remove('is-cut'); cutBtn.disabled = false; replay.hidden = true; state.textContent = 'Bridge open between Ruben and Adam.';
  li('R', 'sys', 'Joined Ruben’s bridge.');
  let t = 300;
  SCRIPT.forEach(([side, kind, who, text]) => {
    timers.push(setTimeout(() => { if (cut) return; if (kind === 'out') travel(side === 'L'); li(side, kind, who, text); }, reduced ? 0 : t));
    t += kind === 'out' ? 900 : 1500;
  });
}
cutBtn.addEventListener('click', () => {
  cut = true; timers.forEach(clearTimeout); demo.classList.add('is-cut'); cutBtn.disabled = true; replay.hidden = false;
  li('L', 'cut', 'Bridge cut by you. Nothing more can cross.'); li('R', 'cut', 'Bridge cut by Ruben. Nothing more can cross.');
  state.textContent = 'Bridge cut. Everyone keeps the full log.';
});
replay.addEventListener('click', play);
const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) { play(); io.disconnect(); } }, { threshold: .3 });
io.observe(demo);

// live counters (relay totals, no personal data): /api/stats → { bridges, claudes }
(async () => {
  const box = document.getElementById('live-stats');
  if (!box) return;
  try {
    const r = await fetch('/api/stats', { cache: 'no-cache' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const s = await r.json();
    console.log('[bridger] stats', s);
    if (!(s.bridges > 0)) return; // nothing to brag about yet: keep it hidden
    const fmt = (n) => Number(n || 0).toLocaleString('en-US');
    const count = (el, to) => {
      if (reduced || to < 10) { el.textContent = fmt(to); return; }
      const t0 = performance.now(), d = 1200;
      const step = (t) => { const k = Math.min(1, (t - t0) / d); el.textContent = fmt(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    };
    box.hidden = false;
    if (s.bridges === 1) document.getElementById('lbl-bridges').textContent = 'bridge opened';
    if (s.claudes === 1) document.getElementById('lbl-claudes').textContent = 'Claude session connected';
    count(document.getElementById('stat-bridges'), s.bridges);
    count(document.getElementById('stat-claudes'), s.claudes);
  } catch (e) { console.warn('[bridger] stats unavailable', e); }
})();
