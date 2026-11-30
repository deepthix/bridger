# Bridger — DA : pistes de logo + hero via OpenAI direct (gpt-image-2.5-sunburst, quality high).
# Inspiré de ~/Sites/localhost/stardark/tools/gen_da.py. Clé lue à l'exécution dans SAASVIDEO/.env.local (jamais affichée).
# Journal : brand/journal.jsonl (prompt AVANT, résultat APRÈS chaque appel). Logs sur stderr.
# Usage : gen_brand.py [job…] [--reprendre]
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

if __name__ == '__main__':
    k = cle()
    noms = [a for a in sys.argv[1:] if not a.startswith('--')] or list(JOBS)
    print('[bridger-da] jobs', noms, file=sys.stderr, flush=True)
    with ThreadPoolExecutor(6) as ex:
        list(ex.map(lambda n: appel(n, k), noms))
    print('[bridger-da] fini', file=sys.stderr, flush=True)
