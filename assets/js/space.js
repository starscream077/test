/* ==========================================================================
   Mission Control (space) · mode effects
   - mission-log trajectory that fills (with a rocket) as you scroll
   - altitude rail on wide screens: scroll = ascent, with section marks
   - orbiting skills: hover a system to light up its satellites
   (links, nav, count-ups, typing, MET clock and the photo reveal come from core.js)
   ========================================================================== */
(() => {
  "use strict";
  const { $, $$, reduceMotion } = window.SITE;

  // SMIL satellite in the hero: freeze for reduced-motion users.
  if (reduceMotion) $$(".planet-svg").forEach((svg) => svg.pauseAnimations && svg.pauseAnimations());

  /* ---------------------------------------------------------------- mission log trajectory */
  const tl = $(".tl-wrap");
  if (tl) {
    window.SITE.onScroll(() => {
      const r = tl.getBoundingClientRect();
      const p = (innerHeight * 0.55 - r.top) / r.height;
      tl.style.setProperty("--progress", Math.min(1, Math.max(0, p)).toFixed(4));
    });
  }

  /* ---------------------------------------------------------------- altitude rail */
  const rail = $(".alt-rail");
  if (rail) {
    const readout = $(".alt-readout b", rail);
    const marks = new Map($$(".alt-marks li", rail).map((li) => [li.dataset.target, li]));
    const place = () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      marks.forEach((li, id) => {
        const sec = document.getElementById(id);
        if (!sec || max <= 0) return;
        const top = sec.getBoundingClientRect().top + scrollY - innerHeight * 0.3;
        li.style.setProperty("--at", Math.min(1, Math.max(0, top / max)).toFixed(4));
      });
    };
    window.SITE.onScroll(() => {
      if (rail.offsetParent === null) return;
      const max = document.documentElement.scrollHeight - innerHeight;
      const p = max > 0 ? Math.min(1, scrollY / max) : 0;
      rail.style.setProperty("--p", p.toFixed(4));
      readout.textContent = String(Math.round(p * 100)).padStart(3, "0");
    });
    document.addEventListener("site:section", (e) => {
      marks.forEach((li) => li.classList.remove("is-active"));
      const li = marks.get(e.detail);
      if (li) li.classList.add("is-active");
    });
    addEventListener("resize", place);
    addEventListener("load", place);
    place();
  }

  /* ---------------------------------------------------------------- orbit highlight */
  const orbit = $("#orbit-viz");
  if (orbit) {
    const sats = $$(".sat", orbit);
    const systems = $$(".sys");
    const light = (cat) => {
      orbit.classList.toggle("has-active", !!cat);
      sats.forEach((s) => s.classList.toggle("is-lit", !!cat && s.dataset.cat.split(" ").includes(cat)));
      systems.forEach((s) => s.classList.toggle("is-on", s.dataset.cat === cat));
    };
    systems.forEach((sys) => {
      sys.addEventListener("mouseenter", () => light(sys.dataset.cat));
      sys.addEventListener("mouseleave", () => light(null));
      sys.addEventListener("focus", () => light(sys.dataset.cat));
      sys.addEventListener("blur", () => light(null));
    });
    sats.forEach((sat) => {
      sat.addEventListener("mouseenter", () => light(sat.dataset.cat.split(" ")[0]));
      sat.addEventListener("mouseleave", () => light(null));
    });
  }
})();
