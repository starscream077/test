#!/usr/bin/env python3
"""
Site builder: one content file, four site modes.

  python3 scripts/build.py
      Renders every mode (/, /k8s/, /route/, /cockpit/) from content/resume.yaml and
      writes assets/js/config.js. Then turns your originals in photos-src/ into web copies
      in assets/photos/: resized WebP, all camera metadata (incl. GPS) removed, watermarked,
      plus the photo list. Commit assets/photos/; photos-src/ never leaves your computer.

  python3 scripts/build.py --dist _site
      Everything above, then copies the publishable site into _site/ (GitHub Actions runs
      this; it has no photos-src/, so it publishes the committed photos as they are).

Requires:  jinja2 + pyyaml, and for photos pillow (+ pillow-heif for iPhone HEIC).
One-time setup:  python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
When .venv/ exists, this script switches to it by itself.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
import urllib.request
from datetime import datetime
from pathlib import Path
from urllib.parse import quote

# Use the project's .venv when there is one (it has pillow-heif for iPhone HEIC photos).
_VENV = Path(__file__).resolve().parent.parent / ".venv"
_VENV_PY = _VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
if _VENV_PY.exists() and Path(sys.prefix).resolve() != _VENV.resolve():
    os.execv(str(_VENV_PY), [str(_VENV_PY), *sys.argv])

try:
    import yaml
except ImportError:
    sys.exit("PyYAML is required:  pip install pyyaml")
try:
    from jinja2 import Environment, FileSystemLoader, StrictUndefined
    from markupsafe import Markup, escape
except ImportError:
    sys.exit("Jinja2 is required:  pip install jinja2")
try:
    from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps, ImageStat
except ImportError:  # only needed to process photos
    Image = None

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
TEMPLATES = ROOT / "templates"
PHOTO_SRC = ROOT / "photos-src"         # your originals: git-ignored, never published
CACHE_FILE = PHOTO_SRC / ".build-cache.json"
PHOTO_DIR = ROOT / "assets" / "photos"   # generated web copies (commit these)
PHOTO_URL = "assets/photos"
GENERATED = {"full", "thumb", "manifest.js"}
ICONS_FILE = CONTENT / "icons.json"
FONT_FILE = ROOT / "scripts" / "fonts" / "DMSans-Medium.ttf"
HEIF_EXTS = {".heic", ".heif"}
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".tif", ".tiff"} | HEIF_EXTS
FULL_PIXELS, FULL_LONG = 3_000_000, 4096   # full size ≈ 3 MP (2000×1500 at 4:3); panoramas up to 4096 px wide
THUMB_BOX, THUMB_SHORT = 640, 360          # previews fit 640 px but keep ≥ 360 px on the short side
PIPELINE = 2                                # bump to re-process every photo
CAMERA_WORDS = {"img", "dsc", "dscf", "dscn", "pxl", "mvimg", "pano", "dji", "gopr", "wa", "hdr", "edit", "edited",
                "burst", "cover", "copy", "image", "photo", "pic", "screenshot", "snapchat", "whatsapp"}
NOT_PUBLISHED = {".git", ".github", "scripts", "content", "templates", "photos-src", "_site", "README.md",
                 "requirements.txt", ".gitignore", "node_modules", "__pycache__"}
LUCIDE = "https://cdn.jsdelivr.net/npm/lucide-static@1.82.0/icons/{}.svg"
SIMPLE_ICONS = "https://cdn.jsdelivr.net/npm/simple-icons@16.38.1/icons/{}.svg"

FONTS = {
    "space": "family=Caveat:wght@500&family=DM+Sans:opsz,wght@9..40,400..700&family=JetBrains+Mono:wght@400;500;600;700&family=Unbounded:wght@400;500;600;700",
    "k8s": "family=IBM+Plex+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;700;800",
    "route": "family=Bricolage+Grotesque:opsz,wght@12..96,400..800&family=Geist:wght@400..700&family=Geist+Mono:wght@400..600",
    "cockpit": "family=B612:wght@400;700&family=B612+Mono:wght@400;700&family=Chakra+Petch:wght@500;600;700",
}
MODES = [
    {"key": "space", "name": "Mission Control", "path": "", "icon": "orbit", "color": "#04060d", "scheme": "dark", "js": ["starfield.js", "space.js"]},
    {"key": "k8s", "name": "Control Plane", "path": "k8s/", "icon": "terminal", "color": "#05070a", "scheme": "dark", "js": ["k8s.js"]},
    {"key": "route", "name": "Packet Journey", "path": "route/", "icon": "route", "color": "#f4f2ec", "scheme": "light", "js": ["route.js"]},
    {"key": "cockpit", "name": "Flight Deck", "path": "cockpit/", "icon": "plane", "color": "#030605", "scheme": "dark", "js": ["cockpit.js"]},
]
WORDS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen".split()


# ============================================================================ helpers
def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", str(s).lower()).strip("-")


def _md(text, tag_open, tag_close):
    html = str(escape(text or ""))
    return Markup(re.sub(r"\*\*(.+?)\*\*", lambda m: f"{tag_open}{m.group(1)}{tag_close}", html))


def md(text):
    """**bold** -> <strong>"""
    return _md(text, "<strong>", "</strong>")


def hl(text):
    """**phrase** -> highlighted span (career bullet points)"""
    return _md(text, '<span class="hl">', "</span>")


def iref(name):
    """'b-aws' stays as is (brand icon); 'camera' -> 'i-camera' (Lucide)."""
    name = str(name)
    return name if name.startswith(("b-", "i-")) else f"i-{name}"


def plain(text):
    return re.sub(r"\*\*(.+?)\*\*", r"\1", text or "")


def num(v):
    return f"{int(v):,}"


def words(n):
    return WORDS[n] if 0 <= n < len(WORDS) else str(n)


def year(s):
    m = re.search(r"\d{4}", str(s))
    return m.group(0) if m else str(s)


def linspace(a, b, n):
    return [a] if n == 1 else [a + (b - a) * i / (n - 1) for i in range(n)]


def get(d, *keys, default=None):
    for k in keys:
        if not isinstance(d, dict) or k not in d or d[k] is None:
            return default
        d = d[k]
    return d


# ============================================================================ content -> template data
def load_content():
    resume = yaml.safe_load((CONTENT / "resume.yaml").read_text(encoding="utf-8"))
    fpath = CONTENT / "flavor.yaml"
    flavor = yaml.safe_load(fpath.read_text(encoding="utf-8")) if fpath.exists() else {}
    return resume, flavor or {}


def prepare(c, fl):
    """Derive everything the templates need, filling flavour gaps with defaults."""
    exp = c.get("experience", [])
    edu = c.get("education", [])
    for e in exp:
        e.setdefault("kind", "job")
    for e in edu:
        e["kind"] = "edu"
        e.setdefault("research", [])
        for r in e["research"]:
            r["kind"] = "research"
    d = {}
    d["current"] = next((e for e in exp if e.get("current")), exp[0] if exp else None)
    d["timeline"] = exp + edu                                      # newest first
    d["chron"] = edu + list(reversed(exp))                         # oldest first
    d["entries"] = {e["id"]: e for e in exp + edu}
    for e in edu:
        for r in e["research"]:
            d["entries"][r["id"]] = r

    # awards: featured first, counts
    awards = c.get("awards", [])
    for i, a in enumerate(awards):
        a["seq"] = i + 1
        a["tag"] = f'{a["name"]} · {a["category"]}' if a.get("category") else a["name"]
    feat = [a for a in awards if a.get("featured")]
    d["awards"] = feat + [a for a in awards if not a.get("featured")]
    d["featured"] = feat[0] if feat else None
    d["award_total"] = len(awards)
    d["award_team"] = sum(1 for a in awards if a.get("team"))
    d["award_indiv"] = d["award_total"] - d["award_team"]

    # impact: before/after bars
    for s in c.get("impact", []):
        v, suf = s["value"], s.get("suffix", "")
        s["after"] = 100 - v if suf == "%" else (round(100 / v) if suf == "×" and v else None)
    # skills: unique items (merge categories) for orbit-style views
    d["skill_items"] = {}
    for cat in c.get("skills", []):
        for it in cat["items"]:
            u = d["skill_items"].setdefault(it["name"], dict(it, cats=[]))
            u["cats"].append(cat["id"])

    d["space"] = prep_space(c, fl.get("space") or {}, d)
    d["k8s"] = prep_k8s(c, fl.get("k8s") or {}, d)
    d["route"] = prep_route(c, fl.get("route") or {}, d)
    d["cockpit"] = prep_cockpit(c, fl.get("cockpit") or {}, d)
    d["ld_json"] = ld_json(c, d)
    return d


def default_icon(e):
    return {"job": "briefcase", "edu": "graduation-cap", "research": "flask-conical"}[e["kind"]]


def prep_space(c, f, d):
    s = {"lede": f.get("lede") or c["person"].get("description", ""), "missions": {}, "patches": {}, "mini": {}, "hobbies": {}, "stats": {}}
    for i, st in enumerate(c.get("stats", [])):
        s["stats"][st["id"]] = {"channel": get(f, "stats", st["id"], "channel", default=f"CH-{i + 1:02d} · {st['id'].title()}"),
                                "icon": get(f, "stats", st["id"], "icon", default="activity")}
    for eid, e in d["entries"].items():
        s["missions"][eid] = {"code": get(f, "missions", eid, "code", default="Mission"), "icon": get(f, "missions", eid, "icon", default=default_icon(e))}
    palette = ["#326ce5", "#0e9aa7", "#c43a4f", "#6d4ce0", "#d48a1f"]
    for i, k in enumerate(c.get("kubestronaut", {}).get("certs", [])):
        p = get(f, "kubestronaut_patches", k["code"], default={}) or {}
        s["mini"][k["code"]] = {"top": p.get("top", "KUBERNETES"), "bottom": p.get("bottom", k["code"]),
                                "band": p.get("band", palette[i % 5]), "edge": p.get("edge", "#0a1030")}
    for cert in c.get("certifications", []):
        p = get(f, "patches", cert["id"], default={}) or {}
        s["patches"][cert["id"]] = {
            "top": p.get("top", cert["issuer"].upper()), "bottom": p.get("bottom", cert["code"].upper()),
            "edge": p.get("edge", "#0a1030"), "band": p.get("band", cert.get("color", "#326ce5")),
            "text": p.get("text", "#ffffff"), "icon_color": p.get("icon_color", "#ffffff"),
            "title": p.get("title", cert["name"]), "google_ring": p.get("google_ring", False)}
    for h in c.get("hobbies", []):
        s["hobbies"][h["id"]] = {"text": get(f, "hobbies", h["id"], "text", default=h["text"]), "anim": get(f, "hobbies", h["id"], "anim", default="")}
    # orbit: three rings, items spread evenly by category
    ring_of = {"platform": 0, "os": 0, "automation": 1, "cicd": 1, "obs": 1, "net": 2, "lang": 2}
    rings = [[], [], []]
    groups = [{}, {}, {}]
    for it in d["skill_items"].values():
        label = it.get("short") or it["name"]
        if not str(it.get("icon", "")).startswith("b-") and len(label) > 8:
            continue
        r = ring_of.get(it["cats"][0], 2)
        groups[r].setdefault(it["cats"][0], []).append(dict(it, label=label))
    for r in range(3):
        placed = []
        for gi, items in enumerate(groups[r].values()):
            for k, it in enumerate(items):
                placed.append(((k + 0.5) / len(items), gi, it))
        rings[r] = [it for _, _, it in sorted(placed, key=lambda t: (t[0], t[1]))]
    s["rings"] = rings
    return s


def prep_k8s(c, f, d):
    s = {"lede": f.get("lede") or c["person"].get("description", ""), "metrics": {}, "conditions": {}, "rollouts": {}, "cronjobs": {}}
    for st in c.get("stats", []) + c.get("impact", []):
        m = get(f, "metrics", st["id"], default={}) or {}
        s["metrics"][st["id"]] = {"metric": m.get("metric", f"{slug(st['id']).replace('-', '_')}_total"), "icon": m.get("icon", "activity"), "prefix": m.get("prefix", "")}
    for cap in c.get("capabilities", []):
        m = get(f, "conditions", cap["id"], default={}) or {}
        s["conditions"][cap["id"]] = {"type": m.get("type", re.sub(r"[^A-Za-z]", "", cap["title"].title())), "reason": m.get("reason", "Observed")}
    for eid, e in d["entries"].items():
        m = get(f, "rollouts", eid, default={}) or {}
        org = e.get("org") or e.get("school", "")
        default_res = {"job": f"deployment.apps/{slug(org)}", "edu": "initContainer/education", "research": f"job.batch/{slug(org)}-{slug(e.get('role', ''))}"}[e["kind"]]
        s["rollouts"][eid] = {"resource": m.get("resource", default_res), "containers": m.get("containers", ""),
                              "labels": m.get("labels") or [f"tool={slug(t)}" for t in e.get("tags", [])][:6]}
    for h in c.get("hobbies", []):
        m = get(f, "cronjobs", h["id"], default={}) or {}
        s["cronjobs"][h["id"]] = {"resource": m.get("resource", f"cronjob/{slug(h['name'])}"), "schedule": m.get("schedule", "@weekly")}
    revs = []
    for i, e in enumerate(d["chron"]):
        revs.append({"rev": i + 1, "entry": e})
    s["revisions"] = revs
    s["rev_of"] = {r["entry"]["id"]: r["rev"] for r in revs}
    return s


def prep_route(c, f, d):
    n = len(d["chron"])
    s = {"lede": (f.get("lede") or c["person"].get("description", "")).replace("{hops}", words(n)),
         "fields": {}, "hops": {}, "ports": {}, "facts": f.get("facts") or [{"icon": cap["icon"], "text": cap["title"]} for cap in c.get("capabilities", [])]}
    for st in c.get("stats", []) + c.get("impact", []):
        s["fields"][st["id"]] = get(f, "fields", st["id"], default=st["id"])
    for eid, e in d["entries"].items():
        org = e.get("org") or e.get("school", "")
        s["hops"][eid] = {"host": get(f, "hops", eid, "host", default=f"{slug(org.split()[0])}.{slug(e.get('city', ''))}"),
                          "note": get(f, "hops", eid, "note", default=e.get("role") or e.get("degree", ""))}
    for h in c.get("hobbies", []):
        s["ports"][h["id"]] = {"port": get(f, "ports", h["id"], "port", default=8000), "svc": get(f, "ports", h["id"], "svc", default=slug(h["id"]))}
    # hero mini-route through every hop
    xs = linspace(20, 580, n)
    ys = [80 if i % 2 == 0 else 30 for i in range(n)]
    path = f"M{xs[0]:.0f} {ys[0]}"
    for i in range(1, n):
        mx = (xs[i - 1] + xs[i]) / 2
        path += f" C {mx:.0f} {ys[i - 1]}, {mx:.0f} {ys[i]}, {xs[i]:.0f} {ys[i]}"
    s["mini"] = {"path": path, "nodes": [{"x": round(x), "y": y} for x, y in zip(xs, ys)]}
    # protocol layers from flavour mapping; anything unmapped still shows up
    cats = {cat["id"]: cat for cat in c.get("skills", [])}
    placed, layers = set(), []
    for L in f.get("layers") or [{"id": "L1", "name": "Stack", "desc": "", "color": "signal", "categories": list(cats)}]:
        items, seen = [], set()
        for cid in L.get("categories", []):
            for it in cats.get(cid, {}).get("items", []):
                if it["name"] not in seen:
                    items.append(it); seen.add(it["name"])
        for name in L.get("items", []):
            it = d["skill_items"].get(name)
            if it and name not in seen:
                items.append(it); seen.add(name)
        placed |= seen
        layers.append(dict(L, list=items, extra=L.get("extra", [])))
    for name, it in d["skill_items"].items():
        if name not in placed:
            target = next((L for L in layers if set(L.get("categories", [])) & set(it["cats"])), layers[0])
            target["list"].append(it)
    s["layers"] = layers
    # trust-store topology: Kubernetes certs evenly around the hub
    import math
    certs = c.get("kubestronaut", {}).get("certs", [])
    s["topo"] = [{"code": k["code"], "x": round(260 + 135 * math.cos(math.radians(-90 + i * 360 / max(1, len(certs)))), 1),
                  "y": round(190 + 135 * math.sin(math.radians(-90 + i * 360 / max(1, len(certs)))), 1)} for i, k in enumerate(certs)]
    return s


def prep_cockpit(c, f, d):
    s = {"lede": f.get("lede") or c["person"].get("description", ""), "gauges": {}, "eicas": {}, "status": {}, "legs": {}, "cabin": {}}
    for st in c.get("stats", []):
        g = get(f, "gauges", st["id"], default={}) or {}
        mx = g.get("max") or st["value"] * 1.2
        s["gauges"][st["id"]] = {"label": g.get("label", st["id"].upper()), "caption": g.get("caption", plain(st["label"])),
                                 "f": round(min(1, st["value"] / mx), 3)}
    for st in c.get("impact", []):
        g = get(f, "eicas", st["id"], default={}) or {}
        s["eicas"][st["id"]] = {"label": g.get("label", st["id"].upper()), "prefix": g.get("prefix", ""),
                                "suffix": g.get("suffix", st.get("suffix", "")), "note": g.get("note", plain(st["label"]))}
    for cap in c.get("capabilities", []):
        g = get(f, "systems_status", cap["id"], default={}) or {}
        s["status"][cap["id"]] = {"label": g.get("label", cap["title"].upper()), "state": g.get("state", "NORM")}
    for eid, e in d["entries"].items():
        g = get(f, "legs", eid, default={}) or {}
        org = re.sub(r"[^A-Za-z]", "", e.get("org") or e.get("school", ""))
        s["legs"][eid] = {"wpt": g.get("wpt", org[:5].upper()), "airport": g.get("airport", ""), "note": g.get("note", e.get("note", ""))}
    for h in c.get("hobbies", []):
        g = get(f, "cabin", h["id"], default={}) or {}
        s["cabin"][h["id"]] = {"sys": g.get("sys", "CABIN"), "state": g.get("state", "AVAIL"), "text": g.get("text", h["text"])}
    # navigation-display map: one waypoint per stop, oldest at the left
    n = len(d["chron"])
    xs = linspace(70, 780, n)
    base = linspace(300, 150, n)
    wpts = []
    for i, (e, x, y) in enumerate(zip(d["chron"], xs, base)):
        last = i == n - 1
        yy = y if (i == 0 or last) else y + (28 if i % 2 else -18)
        wpts.append({"code": s["legs"][e["id"]]["wpt"], "year": year(e["start"]), "x": round(x), "y": round(yy),
                     "below": i % 2 == 0, "last": last})
    nxt = {"x": 930, "y": 72}
    last = wpts[-1]
    import math
    rot = math.degrees(math.atan2(nxt["y"] - last["y"], nxt["x"] - last["x"])) + 90
    s["nd"] = {"wpts": wpts, "route": "M" + " L".join(f"{w['x']} {w['y']}" for w in wpts), "next": nxt, "rot": round(rot, 1)}
    return s


def ld_json(c, d):
    p = c["person"]
    doc = {
        "@context": "https://schema.org", "@type": "Person", "name": p["name"], "jobTitle": p["title"],
        "address": {"@type": "PostalAddress", "addressLocality": p["city"], "addressCountry": p.get("country_code", "")},
        "knowsAbout": [i.get("short") or i["name"] for i in d["skill_items"].values()][:14],
        "award": [f'{a["tag"]}: {plain(a["reason"])}' for a in c.get("awards", [])],
        "hasCredential": [k["name"] for k in c.get("kubestronaut", {}).get("certs", [])] + [x["name"] for x in c.get("certifications", [])],
    }
    if d["current"]:
        doc["worksFor"] = {"@type": "Organization", "name": d["current"]["org"]}
    if c.get("education"):
        doc["alumniOf"] = {"@type": "CollegeOrUniversity", "name": c["education"][0]["school"]}
    return json.dumps(doc, ensure_ascii=False, indent=2)


# ============================================================================ icons
def load_icons():
    return json.loads(ICONS_FILE.read_text()) if ICONS_FILE.exists() else {}


def fetch_icon(ref):
    kind, name = ref.split("-", 1)
    url = (LUCIDE if kind == "i" else SIMPLE_ICONS).format(name)
    try:
        with urllib.request.urlopen(url, timeout=15) as r:
            svg = r.read().decode("utf-8")
    except Exception:
        return None
    body = re.search(r"<svg\b[^>]*>(.*)</svg>", re.sub(r"<!--.*?-->", "", svg, flags=re.S), flags=re.S)
    if not body:
        return None
    inner = re.sub(r"\s+", " ", re.sub(r"<title>.*?</title>|<script.*?</script>", "", body.group(1), flags=re.S)).strip()
    if kind == "i":
        return (f'<symbol id="{ref}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
                f'stroke-linecap="round" stroke-linejoin="round">{inner}</symbol>')
    return f'<symbol id="{ref}" viewBox="0 0 24 24" fill="currentColor">{inner}</symbol>'


def inject_sprite(html, icons, state):
    refs = sorted(set(re.findall(r'href="#((?:i|b)-[a-z0-9-]+)"', html)))
    symbols = []
    for ref in refs:
        if ref not in icons:
            sym = fetch_icon(ref)
            if sym:
                icons[ref] = sym
                state["dirty"] = True
                print(f"  + fetched icon {ref}")
            else:
                print(f"  ! icon not found: {ref} (use a Lucide name, or b-<simple-icons name>)", file=sys.stderr)
                continue
        symbols.append(icons[ref])
    sprite = ('<!-- Icons: Lucide (ISC), Simple Icons (CC0), Font Awesome Free brands (CC BY 4.0) -->\n'
              '<svg class="svg-defs" aria-hidden="true" focusable="false">\n' + "\n".join(symbols) + "\n</svg>")
    return html.replace("<!--SPRITE-->", sprite, 1)


# ============================================================================ render
def render_site(c, fl):
    d = prepare(c, fl)
    env = Environment(loader=FileSystemLoader(str(TEMPLATES)), autoescape=True, trim_blocks=True, lstrip_blocks=True, undefined=StrictUndefined)
    env.filters.update(md=md, hl=hl, plain=plain, num=num, words=words, slug=slug, year=year, iref=iref)
    icons, state = load_icons(), {"dirty": False}
    for mode in MODES:
        root = "../" * mode["path"].count("/")
        out_dir = ROOT / mode["path"]
        out_dir.mkdir(parents=True, exist_ok=True)
        modes = [dict(m, href=(root + m["path"]) or "./", current=m["key"] == mode["key"]) for m in MODES]
        ctx = dict(c=c, d=d, f=d[mode["key"]], mode=mode, modes=modes, root=root, fonts=FONTS[mode["key"]], year=datetime.now().year)
        for page in ("index.html", "gallery.html"):
            html = env.get_template(f"{mode['key']}/{page}").render(**ctx)
            html = inject_sprite(html, icons, state)
            stamp = f"<!-- GENERATED by scripts/build.py from content/*.yaml + templates/{mode['key']}/{page}. Edit those, not this file. -->\n"
            html = html.replace("<!doctype html>\n", "<!doctype html>\n" + stamp, 1)
            (out_dir / page).write_text(html, encoding="utf-8")
        print(f"rendered /{mode['path']:<9} ({mode['name']})")
    if state["dirty"]:
        ICONS_FILE.write_text(json.dumps(icons, indent=1, sort_keys=True))
    write_config(c)
    return d


def write_config(c):
    links, p = c.get("links", {}), c["person"]
    user, _, domain = (links.get("email") or "").partition("@")
    cfg = {"email": {"user": user, "domain": domain} if user else None, "linkedin": links.get("linkedin", ""),
           "credly": links.get("credly", ""), "resume": links.get("resume", ""), "careerStart": p.get("career_start", "")}
    (ROOT / "assets" / "js" / "config.js").write_text(
        "/* GENERATED by scripts/build.py from content/resume.yaml (links + person). Edit that file, not this one. */\n"
        f"window.SITE_CONFIG = {json.dumps(cfg, ensure_ascii=False, indent=2)};\n", encoding="utf-8")


# ============================================================================ photos
# Originals live in photos-src/ (git-ignored: never committed, never published).
# The build writes web copies to assets/photos/full/ + thumb/ + manifest.js, and those are
# what you commit. GitHub Actions only copies them, so it never sees an original.
def natural_key(path):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", path.name)]


def find_photos():
    return sorted((p for p in PHOTO_SRC.iterdir()
                   if p.is_file() and p.suffix.lower() in IMAGE_EXTS and not p.name.startswith((".", "_"))), key=natural_key)


def title_from(name):
    """'03_kyoto-fushimi-inari.jpg' -> 'Kyoto Fushimi Inari' (leading numbers only set the order)."""
    stem = re.sub(r"^\d+[\s._-]*", "", Path(name).stem) or Path(name).stem
    return " ".join(w.capitalize() if w.islower() else w for w in re.split(r"[\s._-]+", stem) if w)


def photo_title(path, captions):
    """Caption from photos.captions in resume.yaml, else from the file name. Camera names (IMG_0042) get none."""
    for key in (path.name.lower(), path.stem.lower()):
        if key in captions:
            return str(captions[key] or "").strip()
    words = [t for t in re.findall(r"[a-z]+", path.stem.lower()) if len(t) > 1 and t not in CAMERA_WORDS]
    return title_from(path.name) if words else ""


def fit_full(w, h):
    """About 3 MP (2000×1500 for a 4:3 photo); panoramas keep their height and go up to FULL_LONG wide."""
    s = min(1.0, (FULL_PIXELS / (w * h)) ** 0.5, FULL_LONG / max(w, h))
    return max(1, round(w * s)), max(1, round(h * s))


def fit_thumb(w, h):
    """Fits THUMB_BOX, but keeps at least THUMB_SHORT px on the short side so panoramas stay sharp in square frames."""
    s = min(1.0, max(THUMB_BOX / max(w, h), THUMB_SHORT / min(w, h)))
    return max(1, round(w * s)), max(1, round(h * s))


def write_manifest(entries, out):
    out.parent.mkdir(parents=True, exist_ok=True)
    body = json.dumps({"count": len(entries), "photos": entries}, indent=2, ensure_ascii=False)
    out.write_text("/* GENERATED by scripts/build.py from photos-src/. Do not edit by hand.\n"
                   "   Add or remove photos in photos-src/, then run: python3 scripts/build.py */\n"
                   f"window.PHOTO_MANIFEST = {body};\n", encoding="utf-8")


def to_web_mode(im):
    if im.mode in ("RGB", "RGBA"):
        return im
    if im.mode in ("LA", "PA") or (im.mode == "P" and "transparency" in im.info):
        return im.convert("RGBA")
    return im.convert("RGB")


def apply_watermark(im, wm):
    """Small, semi-transparent text mark with a soft shadow; switches to dark text on bright corners."""
    w, h = im.size
    ref = min(w, round(h * 4 / 3))  # = width for normal photos; panoramas size the mark by their height
    font = ImageFont.truetype(str(FONT_FILE), max(12, round(ref * float(wm.get("size", 0.022)))))
    text = wm.get("text") or ""
    probe = ImageDraw.Draw(Image.new("L", (1, 1)))
    l, t, r, b = probe.textbbox((0, 0), text, font=font)
    tw, th = r - l, b - t
    margin = round(min(w, h) * 0.03)
    pos = wm.get("position", "bottom-right")
    x = margin - l if "left" in pos else w - margin - tw - l
    y = margin - t if pos.startswith("top") else h - margin - th - t
    box = (max(0, x + l - margin // 2), max(0, y + t - margin // 2), min(w, x + r + margin // 2), min(h, y + b + margin // 2))
    bright = ImageStat.Stat(im.convert("L").crop(box)).mean[0] > 135  # ~where dark text out-contrasts white
    fg, sh = ((24, 24, 24), (255, 255, 255)) if bright else ((255, 255, 255), (0, 0, 0))
    alpha = round(255 * float(wm.get("opacity", 0.4)))
    shadow = Image.new("RGBA", im.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).text((x, y + max(1, font.size // 20)), text, font=font, fill=sh + (round(alpha * 0.7),))
    shadow = shadow.filter(ImageFilter.GaussianBlur(max(1, font.size / 10)))
    layer = Image.new("RGBA", im.size, (0, 0, 0, 0))
    ImageDraw.Draw(layer).text((x, y), text, font=font, fill=fg + (alpha,))
    out = Image.alpha_composite(Image.alpha_composite(im.convert("RGBA"), shadow), layer)
    return out if im.mode == "RGBA" else out.convert("RGB")


def process_photo(p, stem, job):
    """One original -> watermarked full-size WebP + small preview, with all camera metadata removed."""
    with Image.open(p) as src:
        if getattr(src, "is_animated", False):  # animated GIF/WebP: published as-is
            name = f"{stem}{p.suffix.lower()}"
            shutil.copy2(p, PHOTO_DIR / "full" / name)
            url = f"{PHOTO_URL}/full/{quote(name)}"
            return {"src": url, "thumb": url, "w": src.size[0], "h": src.size[1]}, [f"full/{name}"]
        icc = src.info.get("icc_profile")
        im = to_web_mode(ImageOps.exif_transpose(src))
    size = fit_full(*im.size)
    full = im.resize(size, Image.Resampling.LANCZOS, reducing_gap=3.0) if size != im.size else im.copy()
    size = fit_thumb(*full.size)
    thumb = full.resize(size, Image.Resampling.LANCZOS) if size != full.size else full.copy()
    if job["wm"]:
        full = apply_watermark(full, job["wm"])
        if job["wm"].get("thumbnails"):
            thumb = apply_watermark(thumb, job["wm"])
    extra = {"icc_profile": icc} if icc else {}  # colour profile only: no GPS, camera, dates or XMP
    if job["exif"]:
        extra["exif"] = job["exif"]
    fname = f"{stem}.webp"
    for img, sub, quality in ((full, "full", 82), (thumb, "thumb", 76)):
        img.info.clear()
        img.save(PHOTO_DIR / sub / fname, "WEBP", quality=quality, method=5, **extra)
    return ({"src": f"{PHOTO_URL}/full/{quote(fname)}", "thumb": f"{PHOTO_URL}/thumb/{quote(fname)}",
             "w": full.width, "h": full.height, "tw": thumb.width}, [f"full/{fname}", f"thumb/{fname}"])


def sync_photos(c):
    """photos-src/ -> assets/photos/. Only new or changed photos are processed; removed ones are deleted."""
    stray = [n.name for n in PHOTO_DIR.iterdir() if n.name not in GENERATED and not n.name.startswith(".")] if PHOTO_DIR.is_dir() else []
    if stray:
        print(f"  ! assets/photos/ only holds generated files. Move these to photos-src/ (they are not published): {', '.join(stray)}", file=sys.stderr)
    if not PHOTO_SRC.is_dir():
        print("photos: no photos-src/ folder here, so the photos already in assets/photos/ are kept as they are")
        return
    sources = find_photos()
    if sources and Image is None:
        sys.exit("Pillow is needed to process photos. One-time setup (see README → Photos):\n"
                 "  python3 -m venv .venv && .venv/bin/pip install -r requirements.txt")
    if any(p.suffix.lower() in HEIF_EXTS for p in sources):
        try:
            from pillow_heif import register_heif_opener
        except ImportError:
            sys.exit("HEIC photos need pillow-heif. One-time setup (build.py then uses .venv automatically):\n"
                     "  python3 -m venv .venv && .venv/bin/pip install -r requirements.txt")
        register_heif_opener()

    settings = c.get("photos", {}) or {}
    wm = settings.get("watermark", {}) or {}
    wm = wm if wm.get("enabled") and wm.get("text") else None
    name = c["person"]["name"]
    exif = None
    if settings.get("copyright_metadata", True):
        exif = Image.Exif()
        exif[0x013B] = name                                                    # Artist
        exif[0x8298] = f"Copyright {datetime.now().year} {name}. All rights reserved."  # Copyright (EXIF text is ASCII-only)
        exif = exif.tobytes()
    job = {"wm": wm, "exif": exif}
    sig = json.dumps([PIPELINE, FULL_PIXELS, FULL_LONG, THUMB_BOX, THUMB_SHORT, wm, name, exif and exif.hex()], sort_keys=True, default=str)
    captions = {str(k).lower(): v for k, v in (settings.get("captions") or {}).items()}

    try:
        cache = json.loads(CACHE_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        cache = {}
    old = cache.get("photos", {}) if cache.get("sig") == sig else {}
    for sub in ("full", "thumb"):
        (PHOTO_DIR / sub).mkdir(parents=True, exist_ok=True)

    entries, done, used, made, untitled = [], {}, set(), 0, []
    for p in sources:
        stem = p.stem if p.stem.lower() not in used else f"{p.stem}-{p.suffix.lstrip('.').lower()}"
        used.add(stem.lower())
        st = p.stat()
        key = {"size": st.st_size, "mtime": st.st_mtime_ns, "stem": stem}
        prev = old.get(p.name)
        if prev and all(prev.get(k) == v for k, v in key.items()) and all((PHOTO_DIR / f).is_file() for f in prev["files"]):
            entry, files = prev["entry"], prev["files"]
        else:
            try:
                entry, files = process_photo(p, stem, job)
            except Exception as exc:  # one bad file shouldn't stop the build
                print(f"  ! skipped {p.name}: {exc}", file=sys.stderr)
                continue
            made += 1
            print(f"  ✓ {p.name} → {Path(files[0]).name} ({entry['w']}×{entry['h']}{', watermarked' if wm else ''})")
        done[p.name] = dict(key, entry=entry, files=files)
        title = photo_title(p, captions)
        if not title:
            untitled.append(p.stem)
        entries.append({"id": Path(files[0]).name, "title": title, **entry})

    keep = {f for v in done.values() for f in v["files"]}
    removed = 0
    for sub in ("full", "thumb"):
        for f in (PHOTO_DIR / sub).iterdir():
            if f.is_file() and f"{sub}/{f.name}" not in keep:
                f.unlink()
                removed += 1
    write_manifest(entries, PHOTO_DIR / "manifest.js")
    CACHE_FILE.write_text(json.dumps({"sig": sig, "photos": done}, indent=1), encoding="utf-8")
    print(f"photos: {len(entries)} in the gallery ({made} processed, {len(entries) - made} unchanged"
          f"{f', {removed} old file(s) removed' if removed else ''})")
    if untitled:
        print(f"  tip: no caption for {', '.join(untitled)}. Add one under photos → captions in content/resume.yaml,\n"
              f"       e.g.  {untitled[0]}: \"Sunrise over the bay\"   (or rename the file, e.g. 01_sunrise-over-the-bay.heic)")


def build_dist(out):
    out = out.resolve()
    if out == ROOT or ROOT.is_relative_to(out):
        sys.exit(f"Refusing to build into {out}: choose a dedicated output folder such as _site")
    if out.exists():
        shutil.rmtree(out)

    def ignore(directory, names):
        dpath = Path(directory).resolve()
        if dpath == ROOT:
            return {n for n in names if n in NOT_PUBLISHED or n == out.name or (n.startswith(".") and n != ".nojekyll")}
        if dpath == PHOTO_DIR:  # generated web copies only, never a stray original
            return {n for n in names if n not in GENERATED}
        return set()

    shutil.copytree(ROOT, out, ignore=ignore)
    count = len(list((out / PHOTO_URL / "full").glob("*"))) if (out / PHOTO_URL / "full").is_dir() else 0
    print(f"Built site into {out} ({count} photo(s)).")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dist", metavar="DIR", type=Path, help="also copy the publishable site into DIR (GitHub Actions uses _site)")
    args = ap.parse_args()
    resume, flavor = load_content()
    render_site(resume, flavor)
    sync_photos(resume)
    if args.dist:
        build_dist(args.dist)
