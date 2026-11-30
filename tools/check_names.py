#!/usr/bin/env python3
"""Vérifie la disponibilité de noms de domaine (RDAP puis whois) et du nom de paquet npm.

Usage : check_names.py nom1 nom2 ... [--tlds com,dev,sh] [--npm] [--out fichier.json]
Sortie : une ligne par nom, LIBRE / PRIS / ? par extension. Journal détaillé sur stderr.
"""
import json, subprocess, sys, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

TAG = '[noms]'
UA = 'Mozilla/5.0 (compatible; domain-availability-check)'
BOOTSTRAP = 'https://data.iana.org/rdap/dns.json'
LIBRE_WHOIS = ('no match', 'not found', 'no data found', 'no entries found', 'is available', 'no object found',
               'status: free', 'domain not found', 'nothing found', 'no such domain', 'not registered',
               'status: available', 'available for registration')

def log(*a):
    print(TAG, *a, file=sys.stderr, flush=True)

def http(url, timeout=20):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/rdap+json, application/json'})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, b''
    except Exception as e:
        return -1, str(e).encode()

def charger_rdap():
    code, corps = http(BOOTSTRAP)
    table = {}
    if code == 200:
        for tlds, urls in json.loads(corps)['services']:
            for t in tlds:
                table[t.lower()] = urls[0].rstrip('/')
    log('bootstrap RDAP', code, len(table), 'extensions')
    return table

def par_whois(domaine):
    try:
        r = subprocess.run(['/usr/bin/whois', domaine], capture_output=True, text=True, timeout=25)
        txt = (r.stdout or '').lower()
    except Exception as e:
        log('whois exception', domaine, e)
        return '?'
    if not txt.strip():
        return '?'
    if any(m in txt for m in LIBRE_WHOIS):
        return 'LIBRE'
    if any(m in txt for m in ('creation date', 'created:', 'registrar:', 'registered on', 'domain status', 'expiry', 'nserver', 'name server')):
        return 'PRIS'
    return '?'

def verifier(domaine, rdap):
    tld = domaine.rsplit('.', 1)[1]
    base = rdap.get(tld)
    if base:
        for essai in range(3):
            code, _ = http(f'{base}/domain/{domaine}')
            if code == 200:
                return 'PRIS'
            if code == 404:
                return 'LIBRE'
            if code in (429, 503, -1):
                time.sleep(2 + essai * 3)
                continue
            break
        log('rdap indécis', domaine, code, '-> whois')
    return par_whois(domaine)

def npm(nom):
    code, _ = http(f'https://registry.npmjs.org/{nom}')
    return {200: 'PRIS', 404: 'LIBRE'}.get(code, '?')

def main():
    args = sys.argv[1:]
    tlds = ['com', 'dev', 'sh', 'ai', 'io', 'app', 'so', 'to', 'run', 'link']
    avec_npm, sortie, noms = False, None, []
    i = 0
    while i < len(args):
        a = args[i]
        if a == '--tlds':
            tlds = args[i + 1].split(','); i += 2; continue
        if a == '--npm':
            avec_npm = True; i += 1; continue
        if a == '--out':
            sortie = args[i + 1]; i += 2; continue
        noms.append(a.lower()); i += 1
    rdap = charger_rdap()
    log('extensions sans RDAP (whois) :', [t for t in tlds if t not in rdap])
    taches = [(n, t) for n in noms for t in tlds]
    res = {n: {} for n in noms}
    t0 = time.time()
    with ThreadPoolExecutor(6) as ex:
        for (n, t), etat in zip(taches, ex.map(lambda nt: verifier(f'{nt[0]}.{nt[1]}', rdap), taches)):
            res[n][t] = etat
    if avec_npm:
        with ThreadPoolExecutor(6) as ex:
            for n, etat in zip(noms, ex.map(npm, noms)):
                res[n]['npm'] = etat
    log('terminé en', round(time.time() - t0, 1), 's —', len(taches), 'domaines')
    cols = tlds + (['npm'] if avec_npm else [])
    print('nom'.ljust(16) + ' '.join(c.ljust(6) for c in cols))
    court = {'LIBRE': 'LIBRE', 'PRIS': '-', '?': '?'}
    for n in noms:
        print(n.ljust(16) + ' '.join(court[res[n].get(c, '?')].ljust(6) for c in cols))
    if sortie:
        json.dump(res, open(sortie, 'w'), indent=1)
        log('écrit', sortie)

if __name__ == '__main__':
    main()
