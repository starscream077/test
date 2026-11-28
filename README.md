# Personal site · four modes, one résumé

One site, four ways to explore it. Every visitor starts in **Mission Control** and can switch
modes with the selector at the top right of the nav. Switching keeps your place on the page.

| Mode | URL | Look |
|---|---|---|
| Mission Control (default) | `/` | Space: telemetry, mission log, orbiting skills, mission patches |
| Control Plane | `/k8s/` | Kubernetes: kubectl sessions, Grafana panels, rollout history |
| Packet Journey | `/route/` | Light network diagram: a packet follows your scroll along your career route |
| Flight Deck | `/cockpit/` | Avionics HUD: gauges, flight plan, pilot wings, overhead panel |

## Updating your résumé: edit one file

**`content/resume.yaml`** holds everything: name, links, numbers, jobs, education, skills,
certifications, awards and hobbies. Then rebuild:

```bash
# one-time setup (build tools in a local .venv; build.py switches to it by itself)
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt

python3 scripts/build.py        # regenerates all four modes, config.js and the photos
python3 -m http.server 8000     # preview at http://localhost:8000
```

For text-only changes you don't even need to rebuild before pushing: GitHub Actions renders the pages on every push.
After adding or removing **photos**, do run the build and commit `assets/photos/` (see below).

- `**double asterisks**` highlight a phrase.
- **Links:** LinkedIn and Credly go under `links:`. Buttons stay hidden while a value is empty.
- **Résumé PDF:** save it at the path in `links.resume`. Your current PDF includes your phone number, so consider a copy without it.
- **Optional theme jokes:** mission codenames, waypoint codes, cron schedules and ports live in `content/flavor.yaml`.
  New jobs, certs or hobbies work without touching it; they get generated defaults.
- **Icons:** use any [Lucide](https://lucide.dev/icons) name (e.g. `camera`) or `b-<name>` for a [Simple Icons](https://simpleicons.org) brand logo (e.g. `b-kubernetes`).
  New ones are downloaded once and cached in `content/icons.json`.

Don't edit `index.html`, `k8s/`, `route/`, `cockpit/`, `assets/js/config.js` or `assets/photos/` by hand. They're generated.

## Photos

1. Put your originals in **`photos-src/`** (`.heic .jpg .jpeg .png .webp .avif .tif .gif`; iPhone HEIC works).
   This folder is git-ignored: originals never go to GitHub, so nobody can download the full-size, unwatermarked files.
   Keep your own backup of them; git won't.
2. Run `python3 scripts/build.py`. Only new or changed photos are processed (a few seconds each). Each one is:
   - resized to WebP: about 3 MP (2000×1500 for a 4:3 shot), with panoramas up to 4096px wide, plus a small preview
   - **stripped of all camera metadata** (GPS, phone model, dates); only the colour profile is kept
   - watermarked **"© Hemanth Yerasuri"** in the bottom-right corner, at 40% opacity, on full-size images only
   - tagged with invisible Artist/Copyright metadata
3. Preview locally, then commit **`assets/photos/`** and push. GitHub Actions publishes those files as they are.

- **Remove a photo:** delete it from `photos-src/` and rebuild. Its web copies are removed too.
- **Captions:** add them under `photos → captions` in `resume.yaml` (`IMG_0010: "Sunrise over the bay"`).
  Otherwise the file name becomes the caption, e.g. `03_kyoto-fushimi-inari.heic` → "Kyoto Fushimi Inari",
  where a leading number only sets the order. Camera names like `IMG_0010` get no caption.
- **Hover reveal:** hovering the photography card shows 3–4 random photos. Clicking opens the gallery in a new tab.
- Watermark text, corner, opacity and size are under `photos:` in `resume.yaml`. Changing them re-processes every photo on the next build.

## Deploy on GitHub Pages

1. Push this folder to a GitHub repository.
   Name it `<your-username>.github.io` for a root URL; any other name works as `/<repo>/`.
2. Open **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main` (or `master`). The workflow installs `jinja2 pyyaml`, builds all modes and publishes them with your committed photos.
4. Optional: once you know the final URL, make the `og:image` tags absolute so link previews show the image.

## How it's put together

```
content/resume.yaml      ← your résumé (the one file to edit)
content/flavor.yaml      optional per-theme jokes
content/icons.json       icon library (auto-extended)
templates/<mode>/        one Jinja template per mode (+ gallery page)
assets/css/<mode>.css    each mode's look; modes.css = the shared mode selector
assets/js/core.js        shared behaviour (links, nav, mode switching, reveals, count-ups, photo reveal)
assets/js/<mode>.js      each mode's effects (starfield/orbit, cluster mesh, packet route, HUD)
assets/js/gallery.js     the gallery + lightbox (all modes)
photos-src/              your original photos (git-ignored, never published)
assets/photos/           generated web copies: full/, thumb/, manifest.js (commit these)
scripts/build.py         renders the modes and processes photos; --dist copies the publishable site to _site/
scripts/fonts/           watermark font (DM Sans, SIL Open Font License)
requirements.txt         local build tools (pillow-heif opens iPhone HEIC photos)
```

Icons: Lucide (ISC), Simple Icons (CC0), Font Awesome Free brands (CC BY 4.0).
Respects `prefers-reduced-motion`, is keyboard-navigable, and is readable without JavaScript.
