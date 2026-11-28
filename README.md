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
python3 scripts/build.py        # regenerates all four modes, config.js and the photo list
python3 -m http.server 8000     # preview at http://localhost:8000
```

You don't even need to rebuild before pushing: GitHub Actions runs the build on every push.

- `**double asterisks**` highlight a phrase.
- **Links:** LinkedIn and Credly go under `links:`. Buttons stay hidden while a value is empty.
- **Résumé PDF:** save it at the path in `links.resume`. Your current PDF includes your phone number, so consider a copy without it.
- **Optional theme jokes:** mission codenames, waypoint codes, cron schedules and ports live in `content/flavor.yaml`.
  New jobs, certs or hobbies work without touching it; they get generated defaults.
- **Icons:** use any [Lucide](https://lucide.dev/icons) name (e.g. `camera`) or `b-<name>` for a [Simple Icons](https://simpleicons.org) brand logo (e.g. `b-kubernetes`).
  New ones are downloaded once and cached in `content/icons.json`.

Don't edit `index.html`, `k8s/`, `route/`, `cockpit/` or `assets/js/config.js` by hand. They're generated.

## Photos

Drop your photos into **`assets/photos/`**, replacing the samples (`.jpg .jpeg .png .webp .gif .avif`).

- **Captions:** the file name becomes the caption, e.g. `03_kyoto-fushimi-inari.jpg` → "Kyoto Fushimi Inari". A leading number only sets the order.
- **Hover reveal:** hovering the photography card shows 3–4 random photos. Clicking opens the gallery in a new tab.
- **On deploy, each photo is:**
  - resized to WebP (≤2000px full size, plus a 640px thumbnail)
  - **stripped of all metadata, including GPS**
  - watermarked **"© Hemanth Yerasuri"** in the bottom-right corner, at 40% opacity, on full-size images only
  - tagged with invisible Artist/Copyright metadata

  Your originals are never published. Watermark text, corner, opacity and size are under `photos:` in `resume.yaml`.
- **Preview the watermark locally:** run `pip install pillow && python3 scripts/build.py --dist _site`, then serve `_site/`.

## Deploy on GitHub Pages

1. Push this folder to a GitHub repository.
   Name it `<your-username>.github.io` for a root URL; any other name works as `/<repo>/`.
2. Open **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main` (or `master`). The workflow installs `pillow jinja2 pyyaml`, builds all modes and publishes.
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
scripts/build.py         renders the modes; --dist also optimises & watermarks photos
scripts/fonts/           watermark font (DM Sans, SIL Open Font License)
```

Icons: Lucide (ISC), Simple Icons (CC0), Font Awesome Free brands (CC BY 4.0).
Respects `prefers-reduced-motion`, is keyboard-navigable, and is readable without JavaScript.
