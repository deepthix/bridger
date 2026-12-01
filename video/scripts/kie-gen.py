#!/usr/bin/env python3
"""kie.ai jobs: run every job of a spec in parallel, poll, download results into public/audio/.

usage: python3 scripts/kie-gen.py scripts/audio-spec.json [name ...]
spec: [{"name": "music", "model": "ai-music-api/generate", "input": {...}}, ...]
Files already present (public/audio/<name>*.mp3) are skipped: delete them to regenerate.
KIE_API_KEY comes from the env or ~/Sites/localhost/SAASVIDEO/.env.local, never printed.
"""
import json, os, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, "public", "audio")
os.makedirs(OUT, exist_ok=True)


def log(*a):
    print("[kie-gen]", time.strftime("%H:%M:%S"), *a, flush=True)


def key():
    if os.environ.get("KIE_API_KEY"):
        return os.environ["KIE_API_KEY"]
    for line in open(os.path.expanduser("~/Sites/localhost/SAASVIDEO/.env.local")):
        m = re.match(r'\s*KIE_API_KEY\s*=\s*"?([^"\s]+)', line)
        if m:
            return m.group(1)
    sys.exit("[kie-gen] KIE_API_KEY not found")


def api(method, url, body=None):
    req = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": "Bearer " + key(), "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def urls_of(d):
    """Suno puts tracks in response.data[].audio_url; market models put resultJson.resultUrls."""
    out = [t.get("audio_url") or t.get("audioUrl") for t in ((d.get("response") or {}).get("data") or [])]
    try:
        out += json.loads(d.get("resultJson") or "{}").get("resultUrls") or []
    except ValueError:
        pass
    return [u for u in out if u]


def run(job):
    name = job["name"]
    if any(f.startswith(name + ".") or f.startswith(name + "-") for f in os.listdir(OUT)):
        log(name, "already there, skipped"); return
    d = api("POST", "https://api.kie.ai/api/v1/jobs/createTask", {"model": job["model"], "input": job["input"]})
    tid = (d.get("data") or {}).get("taskId")
    log(name, "create", d.get("code"), d.get("msg"), tid)
    if not tid:
        return
    t0 = time.time()
    while time.time() - t0 < 900:
        time.sleep(10)
        s = api("GET", f"https://api.kie.ai/api/v1/jobs/recordInfo?taskId={tid}").get("data") or {}
        state, urls = s.get("state"), urls_of(s)
        log(name, state, len(urls), "file(s)", f"{int(time.time() - t0)}s")
        if state in ("fail", "failed", "error"):
            log(name, "FAILED", s.get("failMsg")); return
        if state == "success" and urls:
            for i, u in enumerate(urls, 1):
                dst = os.path.join(OUT, f"{name}.mp3" if len(urls) == 1 else f"{name}-{i}.mp3")
                urllib.request.urlretrieve(u, dst)
                log(name, "saved", os.path.relpath(dst, HERE))
            log(name, "credits", s.get("creditsConsumed")); return
    log(name, "TIMEOUT")


if __name__ == "__main__":
    spec = json.load(open(sys.argv[1]))
    only = set(sys.argv[2:])
    jobs = [j for j in spec if not only or j["name"] in only]
    log(len(jobs), "job(s)")
    with ThreadPoolExecutor(8) as ex:
        list(ex.map(run, jobs))
    log("done")
