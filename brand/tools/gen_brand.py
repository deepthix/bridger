# Bridger — DA : pistes de logo + hero via OpenAI direct (gpt-image-2.5-sunburst, quality high).
# Inspiré de ~/Sites/localhost/stardark/tools/gen_da.py. Clé lue à l'exécution dans SAASVIDEO/.env.local (jamais affichée).
# Journal : brand/journal.jsonl (prompt AVANT, résultat APRÈS chaque appel). Logs sur stderr.
# Usage : env -u KIE_API_KEY python3 gen_brand.py [job…] [--lot=v1] [--reprendre] [--openai]
# Par défaut kie.ai (gpt-image-2 4K) ; --openai = appel OpenAI direct (compte SAASVIDEO sans crédit au 30/11/2026).
import base64, json, os, sys, time, threading
from concurrent.futures import ThreadPoolExecutor
import requests

ICI = os.path.dirname(os.path.abspath(__file__))
BRAND = os.path.dirname(ICI)
RAW = os.path.join(BRAND, 'raw'); os.makedirs(RAW, exist_ok=True)
JOURNAL = os.path.join(BRAND, 'journal.jsonl')
# Fichier de clé : SAASVIDEO par défaut, surchargeable par BRIDGER_ENV=/chemin/.env.local (compte SAASVIDEO à sec le 30/11/2026)
ENV = os.environ.get('BRIDGER_ENV', '/Users/rubenperez/Sites/localhost/SAASVIDEO/.env.local')
MODELE = 'gpt-image-2.5-sunburst'
verrou = threading.Lock()

def cle():
    for l in open(ENV):
        if l.startswith('OPENAI_API_KEY='):
            return l.split('=', 1)[1].strip().strip('"').strip("'")
    raise SystemExit('OPENAI_API_KEY absente de .env.local')

def log(d):
    d['ts'] = time.strftime('%H:%M:%S')
    with verrou:
        open(JOURNAL, 'a').write(json.dumps(d, ensure_ascii=False) + '\n')
    print('[bridger-da]', json.dumps({k: v for k, v in d.items() if k != 'prompt'}, ensure_ascii=False), file=sys.stderr, flush=True)

PALETTE = ("Palette: very dark blue-black background #0B0E14, vivid warm amber #FFB224 as the main accent, "
           "cool cyan #4FD8E8 as a secondary accent, off-white #E6EAF2. ")
LOGO = ("Minimal flat vector logo SYMBOL ONLY for a free developer tool named Bridger that connects two Claude Code "
        "terminal sessions of two different people with a bridge they can cut at any time. Mood: sober, trustworthy, "
        "in control, CLI aesthetic. Rules: NO text, NO letters, NO words, no watermark; one single centered symbol with "
        "generous margin, perfectly uniform solid flat background, pure flat vector shapes, no gradients, no shadows, "
        "no 3D, no texture, 1 or 2 colors max, bold thick strokes with consistent weight so it stays readable as a 32px "
        "favicon. " + PALETTE)
PISTES = {
    'logo_a_arche_prompt': "CONCEPT: a minimalist bridge arch connecting two terminal prompt chevrons '>' and '<' facing each other at the two ends of the arch, a small underscore cursor under one of them. Amber arch, chevrons off-white or cyan.",
    'logo_b_crochets':     "CONCEPT: two terminal windows reduced to two square brackets '[' and ']' (or two rounded rectangle corners) facing each other, joined by a single horizontal span / bridge deck line with a small arch. Geometric, symmetric.",
    'logo_c_pont_levis':   "CONCEPT: a drawbridge: two pillars, one bascule leaf slightly raised / lifted at an angle leaving a clear gap, expressing that the connection can be cut at any moment = control. Very simple geometric shapes.",
    'logo_d_monoligne':    "CONCEPT: one continuous monoline geometric stroke forming a bridge arch between two small dots (the two endpoints/sessions), rounded line caps, like a single elegant arc from one node to another. Ultra minimal.",
}
HERO = ("Wide 16:9 hero illustration for a dark developer-tool landing page, NO text, no letters, no logos, no UI labels. "
        "Two sleek dark terminal windows floating, one on the far left and one on the far right, each showing abstract "
        "code lines as simple colored bars (no readable characters). Between them a luminous glowing bridge arch made of "
        "light (warm amber #FFB224 core with subtle cyan #4FD8E8 highlights) spans from the left terminal to the right "
        "terminal, with tiny particles of data flowing along it. Background very dark blue-black #0B0E14 with a subtle "
        "fine grid and soft vignette. Keep the upper-center area calm, dark and empty (space for a headline). Clean, "
        "premium, minimal, cinematic but sober, crisp vector-like rendering.")

JOBS = {k: (LOGO + v, '1024x1024', True) for k, v in PISTES.items()}
JOBS['hero'] = (HERO, '1536x1024', False)
TAILLES_REPLI = {'1536x1024': ['1536x1024', '1824x1024']}

def appel(nom, k):
    prompt, taille0, logo = JOBS[nom]
    out = os.path.join(RAW, nom + '.png')
    if '--reprendre' in sys.argv and os.path.exists(out):
        log({'nom': nom, 'etat': 'deja'}); return
    for taille in TAILLES_REPLI.get(taille0, [taille0]):
        corps = {'model': MODELE, 'prompt': prompt, 'size': taille, 'quality': 'high'}
        log({'nom': nom, 'etat': 'depart', 'taille': taille, 'modele': MODELE, 'prompt': prompt})
        t0 = time.time()
        try:
            r = requests.post('https://api.openai.com/v1/images/generations',
                              headers={'Authorization': 'Bearer ' + k, 'Content-Type': 'application/json'},
                              json=corps, timeout=600)
        except Exception as e:
            log({'nom': nom, 'etat': 'exception', 'err': str(e)[:200]}); return
        rid = r.headers.get('x-request-id')
        j = r.json() if r.headers.get('content-type', '').startswith('application/json') else {}
        b64 = (j.get('data') or [{}])[0].get('b64_json')
        if r.ok and b64:
            open(out, 'wb').write(base64.b64decode(b64))
            log({'nom': nom, 'etat': 'ok', 'taille': taille, 'rid': rid, 's': round(time.time() - t0), 'usage': j.get('usage')})
            return
        msg = (j.get('error') or {}).get('message', '')[:240]
        log({'nom': nom, 'etat': 'echec', 'taille': taille, 'http': r.status_code, 'rid': rid, 'err': msg})
        if 'size' not in msg.lower():
            return

# ---- kie.ai (méthode utilisateur, accord permanent images kie) : gpt-image-2 en 4K -----------------------
# Clé KIE_API_KEY lue dans SeriesBuilder/.env.local (le KIE_API_KEY du shell est périmé → lancer avec env -u KIE_API_KEY).
KIE = 'https://api.kie.ai'
KIE_ENV = '/Users/rubenperez/Sites/localhost/SeriesBuilder/.env.local'
KIE_MODELE = 'gpt-image-2-text-to-image'
# 1:1 indispo en 4K → logos en 3:2 puis recadrés carrés avec magick
RATIO = {n: '3:2' for n in PISTES}; RATIO['hero'] = '16:9'

def cle_kie():
    for l in open(KIE_ENV):
        if l.startswith('KIE_API_KEY='):
            return l.split('=', 1)[1].strip().strip('"').strip("'")
    raise SystemExit('KIE_API_KEY absente')

def kie_create(k, prompt, ratio):
    H = {'Authorization': 'Bearer ' + k, 'Content-Type': 'application/json'}
    last = None
    for essai in range(5):
        time.sleep(1.5 * (essai + 1))
        r = requests.post(f'{KIE}/api/v1/jobs/createTask', headers=H, timeout=60,
                          json={'model': KIE_MODELE, 'input': {'prompt': prompt, 'aspect_ratio': ratio, 'resolution': '4K'}})
        d = r.json() if r.content else {}
        tid = (d.get('data') or {}).get('taskId')
        if tid:
            return tid
        last = d
        if d.get('code') != 429:
            break
    raise RuntimeError(f'createTask: {str(last)[:200]}')

def kie_poll(k, tid, timeout=1500):
    H = {'Authorization': 'Bearer ' + k}
    fin = time.time() + timeout
    while time.time() < fin:
        time.sleep(8)
        try:
            r = requests.get(f'{KIE}/api/v1/jobs/recordInfo', headers=H, params={'taskId': tid}, timeout=30)
        except requests.RequestException:
            continue
        if not r.ok:
            continue
        d = r.json().get('data', {}) or {}
        st = d.get('state') or d.get('status')
        if st in ('success', 'completed', 'complete', 'done'):
            res = d.get('resultJson') or {}
            res = json.loads(res) if isinstance(res, str) else res
            urls = [u for u in (res.get('resultUrls') or res.get('urls') or [res.get('imageUrl')]) if u]
            return urls[0] if urls else None, None
        if st in ('fail', 'failed', 'error', 'cancelled'):
            return None, d.get('failMsg') or st
    return None, 'timeout'

def lot_kie(lot, noms):
    k = cle_kie()
    fichier = os.path.join(BRAND, f'taches_{lot}.json')
    taches = json.load(open(fichier)) if os.path.exists(fichier) else {}
    for n in noms:
        if n in taches and '--reprendre' in sys.argv:
            continue
        prompt = JOBS[n][0]
        if n in PISTES:
            prompt += ' The symbol sits small in the exact center of a wide canvas, with large empty margins on all sides (it will be cropped to a square).'
        log({'nom': n, 'etat': 'depart', 'fournisseur': 'kie', 'modele': KIE_MODELE, 'ratio': RATIO[n], 'prompt': prompt})
        try:
            tid = kie_create(k, prompt, RATIO[n])
        except Exception as e:
            log({'nom': n, 'etat': 'creation_echec', 'err': str(e)[:200]}); continue
        taches[n] = {'taskId': tid, 'modele': KIE_MODELE, 'ratio': RATIO[n], 'ts': time.strftime('%Y-%m-%d %H:%M:%S')}
        json.dump(taches, open(fichier, 'w'), indent=1)   # journal AVANT polling
        log({'nom': n, 'etat': 'cree', 'taskId': tid})
    def recup(item):
        n, t = item
        out = os.path.join(RAW, n + '.png')
        if os.path.exists(out) and '--reprendre' in sys.argv:
            return
        url, err = kie_poll(k, t['taskId'])
        if not url:
            log({'nom': n, 'etat': 'echec', 'taskId': t['taskId'], 'err': err}); return
        b = requests.get(url, timeout=300).content
        open(out, 'wb').write(b)
        log({'nom': n, 'etat': 'ok', 'taskId': t['taskId'], 'octets': len(b)})
    with ThreadPoolExecutor(6) as ex:
        list(ex.map(recup, [(n, taches[n]) for n in noms if n in taches]))

if __name__ == '__main__':
    noms = [a for a in sys.argv[1:] if not a.startswith('--')] or list(JOBS)
    print('[bridger-da] jobs', noms, file=sys.stderr, flush=True)
    if '--openai' in sys.argv:
        k = cle()
        with ThreadPoolExecutor(6) as ex:
            list(ex.map(lambda n: appel(n, k), noms))
    else:
        lot = next((a.split('=', 1)[1] for a in sys.argv if a.startswith('--lot=')), 'v1')
        lot_kie(lot, noms)
    print('[bridger-da] fini', file=sys.stderr, flush=True)
