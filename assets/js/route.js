/* ==========================================================================
   Packet Journey · theme effects
   - draws a winding route through every hop node of the career section
   - an orange packet follows your scroll along that route, lighting up
     each hop as it passes
   ========================================================================== */
(() => {
  "use strict";
  const { $, $$, reduceMotion } = window.SITE;

  // SMIL animations (hero mini-route, trust-store packets) stop for reduced-motion users.
  if (reduceMotion) $$("svg").forEach((s) => s.pauseAnimations && s.pauseAnimations());

  const route = $("[data-route]");
  if (!route) return;

  const bg = $(".route-bg", route);
  const fg = $(".route-fg", route);
  const pkt = $(".route-pkt", route);
  const hops = $$(".hop", route);
  let pts = [];
  let total = 0;

  function build() {
    const box = route.getBoundingClientRect();
    pts = hops.map((hop) => {
      const n = $(".hop-node", hop).getBoundingClientRect();
      return { hop, x: n.left + n.width / 2 - box.left, y: n.top + n.height / 2 - box.top };
    });
    if (pts.length < 2) return;
    // smooth vertical S-curves between consecutive hop nodes
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], my = (a.y + b.y) / 2;
      d += ` C ${a.x} ${my}, ${b.x} ${my}, ${b.x} ${b.y}`;
    }
    bg.setAttribute("d", d);
    fg.setAttribute("d", d);
    total = fg.getTotalLength();
    fg.style.strokeDasharray = `${total}`;
    update();
  }

  // the route only ever moves downward, so find the length whose point sits at height y
  function lengthAtY(y) {
    let lo = 0, hi = total;
    for (let k = 0; k < 22; k++) {
      const mid = (lo + hi) / 2;
      if (fg.getPointAtLength(mid).y < y) lo = mid; else hi = mid;
    }
    return lo;
  }

  function update() {
    if (!total) return;
    const box = route.getBoundingClientRect();
    // self-heal: if late layout changes (web fonts, images) moved the nodes, redraw the route
    const last = pts[pts.length - 1];
    const ln = $(".hop-node", last.hop).getBoundingClientRect();
    if (Math.abs(ln.top + ln.height / 2 - box.top - last.y) > 1) { build(); return; }
    const len = reduceMotion ? total : Math.max(0, Math.min(total, lengthAtY(innerHeight * 0.55 - box.top)));
    const p = fg.getPointAtLength(len);
    pkt.style.setProperty("--px", `${p.x}px`);
    pkt.style.setProperty("--py", `${p.y}px`);
    fg.style.strokeDashoffset = `${total - len}`;
    pts.forEach((pt) => pt.hop.classList.toggle("is-reached", pt.y <= p.y + 4));
  }

  window.SITE.onScroll(update);
  new ResizeObserver(() => build()).observe(route);
  addEventListener("load", () => { build(); setTimeout(build, 600); setTimeout(build, 2000); }); // web fonts can land late
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(build);
  build();
})();
