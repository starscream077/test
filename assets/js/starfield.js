/* ==========================================================================
   Starfield · layered parallax stars + the occasional shooting star.
   Shared by every page. Respects prefers-reduced-motion.
   ========================================================================== */
(() => {
  "use strict";
  const canvas = document.getElementById("starfield");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // depth layers: share of stars, size range, scroll speed, mouse parallax strength
  const LAYERS = [
    { share: 0.58, min: 0.35, max: 0.9, scroll: 0.03, parallax: 5 },
    { share: 0.30, min: 0.6, max: 1.3, scroll: 0.07, parallax: 12 },
    { share: 0.12, min: 1.0, max: 1.9, scroll: 0.13, parallax: 24 },
  ];
  const TINTS = ["255,255,255", "255,255,255", "255,255,255", "190,215,255", "255,222,196"];

  let w = 0, h = 0, dpr = 1, stars = [];
  let mx = 0, my = 0, px = 0, py = 0;
  let meteor = null, nextMeteor = performance.now() + 4000;

  function build() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.width = Math.floor(innerWidth * dpr);
    h = canvas.height = Math.floor(innerHeight * dpr);
    const total = Math.round(Math.min(420, (innerWidth * innerHeight) / 3800));
    stars = [];
    LAYERS.forEach((L, li) => {
      for (let i = 0; i < total * L.share; i++) {
        stars.push({
          x: Math.random() * w,
          y: Math.random() * h,
          r: (L.min + Math.random() * (L.max - L.min)) * dpr,
          layer: li,
          phase: Math.random() * Math.PI * 2,
          speed: 0.4 + Math.random() * 1.6,
          tint: TINTS[Math.floor(Math.random() * TINTS.length)],
        });
      }
    });
  }

  function drawMeteor(now) {
    if (!meteor && now > nextMeteor) {
      meteor = { x: w * (0.3 + Math.random() * 0.7), y: h * Math.random() * 0.35, t0: now, life: 900 + Math.random() * 500, len: (120 + Math.random() * 120) * dpr };
    }
    if (!meteor) return;
    const p = (now - meteor.t0) / meteor.life;
    if (p >= 1) { meteor = null; nextMeteor = now + 5000 + Math.random() * 7000; return; }
    const dist = p * 520 * dpr;
    const hx = meteor.x - dist, hy = meteor.y + dist * 0.45;
    const tx = hx + meteor.len, ty = hy - meteor.len * 0.45;
    const g = ctx.createLinearGradient(hx, hy, tx, ty);
    const a = Math.sin(p * Math.PI);
    g.addColorStop(0, `rgba(255,255,255,${0.9 * a})`);
    g.addColorStop(1, "rgba(70,230,255,0)");
    ctx.strokeStyle = g;
    ctx.lineWidth = 1.4 * dpr;
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(tx, ty); ctx.stroke();
  }

  function frame(now) {
    ctx.clearRect(0, 0, w, h);
    px += (mx - px) * 0.05;
    py += (my - py) * 0.05;
    const sy = window.scrollY * dpr;
    for (const s of stars) {
      const L = LAYERS[s.layer];
      let x = (s.x + px * L.parallax * dpr) % w; if (x < 0) x += w;
      let y = (s.y - sy * L.scroll + py * L.parallax * dpr) % h; if (y < 0) y += h;
      const alpha = reduce ? 0.75 : 0.5 + 0.5 * Math.sin(now * 0.001 * s.speed + s.phase);
      ctx.fillStyle = `rgba(${s.tint},${alpha.toFixed(3)})`;
      if (s.r < 1.1 * dpr) {
        ctx.fillRect(x, y, s.r * 1.6, s.r * 1.6);
      } else {
        ctx.beginPath(); ctx.arc(x, y, s.r, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (!reduce) {
      drawMeteor(now);
      requestAnimationFrame(frame);
    }
  }

  build();
  addEventListener("resize", () => { build(); if (reduce) frame(performance.now()); });
  if (!reduce) {
    addEventListener("pointermove", (e) => {
      mx = (e.clientX / innerWidth - 0.5) * -1;
      my = (e.clientY / innerHeight - 0.5) * -1;
    }, { passive: true });
  } else {
    addEventListener("scroll", () => frame(performance.now()), { passive: true });
  }
  requestAnimationFrame(frame);
})();
