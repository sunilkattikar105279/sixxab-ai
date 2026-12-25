#!/usr/bin/env python3
"""Refreshes every platform's public data once a day. Run by .github/workflows/daily-data.yml.
Usage: python3 scripts/daily-sync.py <source folder> <output folder> [yesterday's output folder]

For each platform: download the public source, run its importer (scripts/import-*.py), check the result, and put it in <output>/<platform>/.
A result that fails a check is thrown away and yesterday's copy is kept, so a bad day at the source never reaches a page.
<output>/status.json says what was refreshed, how old the source is, and what cannot refresh itself.
It rewrites content/ in the checkout it runs in, so run it on a throwaway copy. Guide: docs/daily-data.md"""
import datetime as dt, json, os, re, shutil, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KEEP = 0.9  # a list may shrink by a tenth in a day; more than that is treated as a broken source
CONTACT = re.compile(r"[\w.+-]+@[\w-]+\.[a-z]{2,}|(?<!\d)(?:\+91[ -]?)?[6-9]\d{9}(?!\d)", re.I)

# id, name, repositories (folder name: repository[:branch]), importer, files (the first is the main list), what it is
JOBS = [
    dict(id="tech", name="SIXXAB Tech", repos={"api": "yc-oss/api", "cncf": "cncf/landscape"}, dated="api",
         run=["scripts/import-tech.py", "{src}"], files={"companies.json": "content/tech/", "stats.json": "content/tech/"}, what="IT companies"),
    dict(id="campus", name="SIXXAB Campus", repos={"unis": "Hipo/university-domains-list", "colleges": "VarthanV/Indian-Colleges-List"}, dated="unis",
         run=["scripts/import-campus.py", "{src}/unis/world_universities_and_domains.json", "{src}/colleges/colleges.json"],
         files={"universities.json": "content/campus/", "meta.json": "content/campus/"}, what="universities worldwide"),
    dict(id="estates", name="SIXXAB Estates, Karnataka", repos={"ka": "Vonter/karnataka-rera-projects"}, dated="ka",
         run=["scripts/import-karnataka.py", "{src}/ka/data/rera-projects.csv.zip", "{today}"],
         files={"karnataka.json": "content/estates/more/", "karnataka-builders.json": "content/estates/more/"}, what="active projects"),
    dict(id="agri", name="SIXXAB Agri", repos={"mandidata": "vivekg7/mandi:data", "india-mandi-egg-prices": "manthriashishraj-dev/india-mandi-egg-prices",
         "Below-MSP-Distress-Sale-Early-Warning": "HalcyonVector/Below-MSP-Distress-Sale-Early-Warning", "setu": "Adityakariwal/Fasal-Setu"}, dated="mandidata",
         run=["scripts/import-agri.py", "{src}"], files={"prices.json": "content/agri/", "crops.json": "content/agri/", "districts.json": "content/agri/", "storage.json": "content/agri/", "meta.json": "content/agri/"},
         what="market prices", keep=0.5, expires=["storage.json"]),  # markets close on Sundays and holidays; warehouse licences run out
    dict(id="finserv", name="SIXXAB Finserv", repos={"ifsc": "razorpay/ifsc", "indian_banks": "snarayanank2/indian_banks"}, dated="ifsc",
         run=["scripts/import-finserv.py", "{src}", "--save"], cwd="content/finserv", files={"banks.json": "content/finserv/", "stats.json": "content/finserv/"}, what="banks"),
    dict(id="bazaar", name="SIXXAB Bazaar", repos={"nsi": "osmlab/name-suggestion-index"}, dated="nsi",
         run=["scripts/import-bazaar.py", "{src}"], files={"brands.json": "content/bazaar/", "markets.json": "content/bazaar/", "meta.json": "content/bazaar/"}, what="retail brands"),
]
# Lists with no daily public source. A person replaces these; the page says so instead of pretending they are live.
BY_HAND = [
    dict(id="estates-mh", name="SIXXAB Estates, Maharashtra", file="content/estates/projects.json", what="active projects", source="MahaRERA register", date="2026-12-24", note="MahaRERA has no open feed. Needs an official export or a file you download."),
    dict(id="campus-in", name="SIXXAB Campus, Indian colleges", file=None, what="colleges", source="AISHE register, 2020 copy", date="2020-09-02", note="Replace with the current official AISHE file."),
    dict(id="health", name="SIXXAB Health", file=None, what="hospitals", source="Government registers (India 2017, US 2026, Canada and Africa)", date="2017-01-01", note="The registers are published yearly or less often, so a daily check finds nothing new."),
]

def sh(args, cwd=ROOT, limit=900):
    r = subprocess.run(args, cwd=cwd, capture_output=True, text=True, timeout=limit)
    if r.returncode: raise RuntimeError((r.stderr.strip() or r.stdout.strip() or "failed").splitlines()[-1][:200])
    return r.stdout.strip()

def fetch(repos, src):
    os.makedirs(src, exist_ok=True)
    for folder, name in repos.items():
        to = os.path.join(src, folder)
        if os.path.isdir(to): continue
        name, _, branch = name.partition(":")
        sh(["git", "clone", "-q", "--depth", "1", *(["--branch", branch] if branch else []), f"https://github.com/{name}", to])

def warehouses(src):
    """The warehouse register arrives as one file a state, under longer names than the importer reads."""
    at, to = os.path.join(src, "setu/fasal-setu-ai/py/ai_engine/data/static_json/storage/wdra"), os.path.join(src, "wdra")
    os.makedirs(to, exist_ok=True)
    for short, state in dict(mh="MAHARASHTRA", br="BIHAR", ka="KARNATAKA", kl="KERALA", pb="PUNJAB").items():
        hit = [f for f in os.listdir(at) if f.upper().endswith(f"_{state}.CSV")]
        if len(hit) != 1: raise RuntimeError(f"warehouse file for {state} is missing")
        shutil.copy(os.path.join(at, hit[0]), os.path.join(to, f"{short}.csv"))

def read(path):
    with open(path, encoding="utf-8") as fh: return json.load(fh)

def shape(x):
    """Enough to notice that a page could no longer read the file."""
    if isinstance(x, dict): return sorted(x)
    first = x[0] if x else None
    return ("rows", len(first)) if isinstance(first, list) else ("rows", sorted(first)) if isinstance(first, dict) else ("rows", type(first).__name__)

def problem(new_path, old_path, keep=KEEP):
    """Why this file must not be published, or None."""
    new, old, name = read(new_path), read(old_path), os.path.basename(new_path)
    if shape(new) != shape(old): return f"{name} changed shape"
    if isinstance(old, list) and len(new) < len(old) * keep: return f"{name} fell from {len(old)} to {len(new)} rows"
    with open(new_path, encoding="utf-8") as fh, open(old_path, encoding="utf-8") as was:
        if len(CONTACT.findall(fh.read())) > len(CONTACT.findall(was.read())): return f"{name} has a phone number or email in it"
    return None

def refresh(job, src, out, before, today, now):
    folder, target = os.path.join(src, job["id"]), os.path.join(out, job["id"])
    row = dict(id=job["id"], name=job["name"], what=job["what"], source=", ".join("github.com/" + r.partition(":")[0] for r in job["repos"].values()))
    kept = {f: os.path.join(folder, "bundled", f) for f in job["files"]}
    os.makedirs(os.path.join(folder, "bundled"), exist_ok=True); os.makedirs(target, exist_ok=True)
    for f, at in job["files"].items(): shutil.copy(os.path.join(ROOT, at, f), kept[f])
    last = before and os.path.join(before, job["id"])
    if not (last and all(os.path.isfile(os.path.join(last, f)) for f in job["files"])): last = None
    try:
        fetch(job["repos"], folder)
        if job["id"] == "agri": warehouses(folder)
        # Asked of git, not of the clock: this is when the source itself last changed.
        dated = sh(["git", "log", "-1", "--format=%cs"], cwd=os.path.join(folder, job["dated"]))
        args = [a.format(src=folder, today=today) for a in job["run"]]
        cwd = os.path.join(ROOT, job.get("cwd", "."))
        sh([sys.executable, os.path.join(ROOT, args[0]), *args[1:]], cwd=cwd)
        for f, at in job["files"].items():
            keep = 0 if f in job.get("expires", []) else job.get("keep", KEEP)
            base = os.path.join(last, f) if last and problem(kept[f], os.path.join(last, f), 0) is None else kept[f]
            bad = problem(os.path.join(ROOT, at, f), base, keep)
            if bad: raise RuntimeError(bad)
        for f, at in job["files"].items(): shutil.copy(os.path.join(ROOT, at, f), os.path.join(target, f))
        row.update(ok=True, sourceDate=dated, refreshed=now)
    except Exception as e:  # one broken source must not stop the other platforms
        old = {}
        if last:
            old = next((p for p in read(os.path.join(before, "status.json")).get("platforms", []) if p["id"] == job["id"]), {})
        for f in job["files"]: shutil.copy(os.path.join(last, f) if last else kept[f], os.path.join(target, f))
        row.update(ok=False, sourceDate=old.get("sourceDate", ""), refreshed=old.get("refreshed", ""), note=f"Kept the last good copy: {str(e)[:160]}")
    main = next(iter(job["files"]))
    row.update(rows=len(read(os.path.join(target, main))), was=len(read(os.path.join(last, main) if last else kept[main])))
    for f, at in job["files"].items(): shutil.copy(kept[f], os.path.join(ROOT, at, f))
    return row

def by_hand():
    rows = []
    for x in BY_HAND:
        n = len(read(os.path.join(ROOT, x["file"]))) if x["file"] else read(os.path.join(ROOT, "content/campus/meta.json"))["india"] if x["id"] == "campus-in" else sum(read(os.path.join(ROOT, "content/health/stats.json"))["counts"].values())
        rows.append(dict(id=x["id"], name=x["name"], what=x["what"], source=x["source"], sourceDate=x["date"], rows=n, note=x["note"], byHand=True, ok=True))
    return rows

def main(src, out, before=None):
    now = dt.datetime.now(dt.timezone.utc); india = now + dt.timedelta(hours=5, minutes=30)
    stamp, today = now.strftime("%Y-%m-%dT%H:%M:%SZ"), india.strftime("%Y-%m-%d")
    src, out = os.path.abspath(src), os.path.abspath(out)
    before = os.path.abspath(before) if before and os.path.isfile(os.path.join(before, "status.json")) else None
    os.makedirs(out, exist_ok=True)
    hand, rows = by_hand(), []
    for job in JOBS:
        row = refresh(job, src, out, before, today, stamp); rows.append(row)
        print(f"{'ok  ' if row['ok'] else 'KEPT'} {row['name']}: {row['rows']:,} {row['what']} (was {row['was']:,}), source {row['sourceDate'] or 'unknown'} {row.get('note', '')}", flush=True)
    with open(os.path.join(out, "status.json"), "w", encoding="utf-8") as fh: json.dump(dict(ran=stamp, platforms=rows + hand), fh, ensure_ascii=False, indent=1)
    if not any(r["ok"] for r in rows): sys.exit("Every source failed, so nothing is published")

if __name__ == "__main__":
    if len(sys.argv) < 3: sys.exit(__doc__)
    main(*sys.argv[1:4])
