"""Karnataka projects and builders for SIXXAB Estates, from the open dataset github.com/Vonter/karnataka-rera-projects (ODbL 1.0).
Usage: python3 scripts/import-karnataka.py <path to rera-projects.csv.zip> <today, YYYY-MM-DD>
Writes content/estates/more/karnataka.json (projects still to complete) and karnataka-builders.json (every company on the register).
The output is an adapted database and stays under ODbL. No phone, email, PAN, signatory or address of a person is read into it."""
import csv, io, json, re, sys, zipfile
from collections import Counter

csv.field_size_limit(10**9)
SRC, TODAY = sys.argv[1], sys.argv[2]
BUSINESS = re.compile(r"\b(builders?|developers?|developments?|constructions?|estates?|realt(?:y|ies|ors?)|propert(?:y|ies)|projects?|infra\w*|housing|homes?|enterprises?|ventures?|associates|group|groups|corporation|corp|company|co|ltd|limited|pvt|llp|shelters?|spaces?|habitats?|promoters?|industries|structures?|holdings?|lands?|layouts?|buildtech|buildcon|engineers|engineering|architects|designs?|constructors?|contractors?|investments?|trust|society|sangha|authority|board|dwellings|villas?|avenues?|township|farms|resorts?|hospitality|buildwell|landmarks?)\b", re.I)
PUBLIC = re.compile(r"slum|rajiv gandhi housing|housing board|development authority|smart city|municipal|corporation of|city corporation", re.I)
TYPE = {"Residential/Group Housing": "R", "Plotted Development": "P", "Mixed Development": "M", "Commercial": "C"}

def day(v):
    v = (v or "").strip()[:10]
    if re.fullmatch(r"\d{4}-\d\d-\d\d", v): return v
    m = re.fullmatch(r"(\d\d)-(\d\d)-(\d{4})", v)
    return f"{m[3]}-{m[2]}-{m[1]}" if m else ""

def num(v):
    try: return int(float(v))
    except (TypeError, ValueError): return 0

def tidy(s):
    s = re.sub(r"\s+", " ", (s or "").replace("\u00a0", " ")).strip(" ,.-\"'")
    if not (s.isupper() and len(s) > 5): return s
    keep = lambda w: w if w == "LLP" or (w.isalpha() and len(w) <= 4 and not re.search(r"[AEIOUY]", w) and w not in ("LTD", "PVT")) else w.title().replace("'S", "'s")
    return " ".join(keep(w) for w in s.split(" "))

def firm(s):
    """Drop the owner's name where the register writes it beside the firm's."""
    s = re.sub(r"^m\s*/\s*s\.?\s*", "", s.strip(), flags=re.I)
    s = re.sub(r"\(?\s*\b(?:prop|proprietor|proprietrix|proprietress|represented by|rep by|managing partner|partner)\b(?!\s+of)[ .:].*$", "", s, flags=re.I)
    s = re.sub(r"^.*\b(?:proprietor|proprietrix|prop|partner)\.?\s+of\s+", "", s, flags=re.I)
    return s.strip(" ,-(")

def key(s):
    s = re.sub(r"^m\s*/\s*s\.?\s*", "", s.lower())
    s = re.sub(r"[^\w ]", " ", s.replace("&", " and "))
    s = re.sub(r"\b(private|pvt|limited|ltd|llp|india|the|co|company)\b", " ", s)
    return re.sub(r"\s+", " ", s).strip()

def person(name, kind):
    """A name that could be a private person is withheld, whatever the register calls it."""
    return kind != "Company" and not BUSINESS.search(name)

def village(addr):
    m = re.search(r"([A-Za-z][A-Za-z. ]{2,28}?)\s*[- ]?\s*village", addr or "", re.I)
    return tidy(re.sub(r"^(?:.*\b(?:of|at|in|no|nos|situated|the)\b)\s*", "", m[1], flags=re.I)) if m else ""

def words(addr):
    out = [w for w in re.findall(r"[A-Za-z]{4,}", addr or "") if not re.match(r"(survey|khata|katha|ward|property|municipal|situated|hobli|village|taluk|district|karnataka|bengaluru|bangalore|number|converted|formed|bearing|road|cross|main|layout|site|plot|khatha|assessment|with|from|corporation|limits|gram|panchayat|panchayath|north|south|east|west|urban|rural)", w, re.I)]
    return " ".join(dict.fromkeys(x.lower() for x in out))[:90]

rows = list(csv.DictReader(io.TextIOWrapper((z := zipfile.ZipFile(SRC)).open(z.namelist()[0]), "utf-8")))
live = [r for r in rows if r["status"] == "APPROVED"]
projects, firms = [], {}
for r in live:
    name = tidy(firm(r["promoter_name"]))
    kind, k = (r["promoter_type"] or "").strip(), key(firm(r["promoter_name"]))
    end = max((day(r[c]) for c in ("proposed_completion_date", "project_completion_date", "section_6_extension_date")), default="")
    public = bool(PUBLIC.search(name + " " + kind)); hidden = person(name, kind)
    active = end >= TODAY and end < "2045" and r["project_status"] != "Completed" and not public
    pid = "ka-" + re.sub(r"[^a-z0-9]+", "-", k).strip("-")[:44]
    if not hidden and not public and k:
        f = firms.setdefault(k, {"i": pid, "n": name, "c": 0, "a": 0, "g": "", "D": Counter()})
        f["c"] += 1; f["a"] += active; f["g"] = max(f["g"], day(r["registration_date"])); f["D"][r["district"]] += 1
    if active:
        projects.append({"r": r["reg_number"], "n": tidy(r["project_name"]), "d": "Individual promoter" if hidden else name, "i": f"ka-x-{r['project_id']}" if hidden else pid, "z": int(hidden),
                         "l": village(r["project_address"]), "w": words(r["project_address"]), "t": r["taluk"], "D": r["district"], "y": TYPE.get(r["project_type"], "R"),
                         "u": num(r["total_units_from_listing"]) or num(r["number_of_plots"]) or num(r["total_units"]), "e": end, "g": day(r["registration_date"]), "S": "KA"})
seen = set(); projects = [p for p in sorted(projects, key=lambda p: p["g"], reverse=True) if not (p["r"] in seen or seen.add(p["r"]))]
builders = [{**f, "D": f["D"].most_common(1)[0][0]} for f in sorted(firms.values(), key=lambda f: (-f["a"], -f["c"], f["n"]))]
out = "content/estates/more/"
for file, data in (("karnataka.json", projects), ("karnataka-builders.json", builders)):
    with open(out + file, "w", encoding="utf-8") as fh: fh.write("[\n" + ",\n".join(json.dumps(x, ensure_ascii=False, separators=(",", ":")) for x in data) + "\n]\n")
print(len(rows), "on the register,", len(projects), "still to complete by", len({p["i"] for p in projects if not p["z"]}), "named builders;", len(builders), "companies in all;", sum(p["z"] for p in projects), "names withheld;", sum(not p["u"] for p in projects), "without a unit count")
