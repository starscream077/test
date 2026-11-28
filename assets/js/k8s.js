/* ==========================================================================
   Control Plane · theme effects
   - animated cluster mesh behind the hero (nodes, links, packets)
   - hero terminal that types its kubectl session
   - section commands that type themselves when they scroll into view
   ========================================================================== */
(() => {
  "use strict";
  const { $, $$, reduceMotion } = window.SITE;

  /* ---------------------------------------------------------------- cluster mesh */
  const canvas = $("#mesh");
  if (canvas) {
    const ctx = canvas.getContext("2d");
    const LINK = 150;
    let w = 0, h = 0, nodes = [], pulses = [], running = true;
    const mouse = { x: -1e4, y: -1e4 };

    const build = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = canvas.getBoundingClientRect();
      w = r.width; h = r.height;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(Math.min(72, (w * h) / 15000));
      nodes = Array.from({ length: n }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.28, vy: (Math.random() - 0.5) * 0.28,
        r: 1.4 + Math.random() * 2.2, cp: Math.random() < 0.08,
      }));
      pulses = [];
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      for (const n of nodes) {
        if (!reduceMotion) {
          n.x += n.vx; n.y += n.vy;
          if (n.x < 0 || n.x > w) n.vx *= -1;
          if (n.y < 0 || n.y > h) n.vy *= -1;
        }
      }
      // links
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy);
          if (d > LINK) continue;
          ctx.strokeStyle = `rgba(61,255,168,${((1 - d / LINK) * 0.28).toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          if (!reduceMotion && Math.random() < 0.0009) pulses.push({ a, b, t: 0 });
        }
        // cursor links
        const md = Math.hypot(a.x - mouse.x, a.y - mouse.y);
        if (md < LINK * 1.2) {
          ctx.strokeStyle = `rgba(58,215,255,${((1 - md / (LINK * 1.2)) * 0.6).toFixed(3)})`;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke();
        }
      }
      // packets travelling along links
      pulses = pulses.filter((p) => (p.t += 0.018) < 1 && Math.hypot(p.a.x - p.b.x, p.a.y - p.b.y) < LINK);
      for (const p of pulses) {
        const x = p.a.x + (p.b.x - p.a.x) * p.t, y = p.a.y + (p.b.y - p.a.y) * p.t;
        ctx.fillStyle = "rgba(58,215,255,.95)";
        ctx.shadowColor = "#3ad7ff"; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
      }
      // nodes
      for (const n of nodes) {
        const near = Math.hypot(n.x - mouse.x, n.y - mouse.y) < 90;
        ctx.fillStyle = n.cp ? "rgba(91,140,255,.95)" : near ? "rgba(58,215,255,1)" : "rgba(61,255,168,.8)";
        ctx.beginPath(); ctx.arc(n.x, n.y, n.cp ? n.r + 2 : n.r, 0, Math.PI * 2); ctx.fill();
        if (n.cp) { ctx.strokeStyle = "rgba(91,140,255,.35)"; ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 7, 0, Math.PI * 2); ctx.stroke(); }
      }
    };

    const loop = () => { if (running) { draw(); requestAnimationFrame(loop); } };
    build();
    addEventListener("resize", () => { build(); if (reduceMotion) draw(); });
    const hero = canvas.parentElement;
    hero.addEventListener("pointermove", (e) => { const r = canvas.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; });
    hero.addEventListener("pointerleave", () => { mouse.x = mouse.y = -1e4; });
    if (reduceMotion) draw();
    else {
      // only animate while the hero is on screen
      new IntersectionObserver(([en]) => {
        const was = running; running = en.isIntersecting;
        if (running && !was) requestAnimationFrame(loop);
      }).observe(hero);
      requestAnimationFrame(loop);
    }
  }

  /* ---------------------------------------------------------------- typing helpers */
  const typeInto = (el, text, speed = 34) => new Promise((resolve) => {
    el.textContent = "";
    el.classList.add("typing");
    let i = 0;
    const step = () => {
      el.textContent = text.slice(0, ++i);
      if (i < text.length) setTimeout(step, speed + Math.random() * 30);
      else { el.classList.remove("typing"); resolve(); }
    };
    step();
  });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------------------------------------------------------------- hero terminal session */
  const term = $("[data-term]");
  if (term && !reduceMotion) {
    const lines = $$(".ln", term);
    lines.forEach((ln) => {
      if (ln.classList.contains("cmd")) ln.dataset.text = ln.textContent;
      ln.style.visibility = "hidden";
    });
    (async () => {
      await wait(900);
      for (const ln of lines) {
        ln.style.visibility = "";
        if (ln.classList.contains("cmd") && ln.dataset.text) {
          await typeInto(ln, ln.dataset.text);
          await wait(260);
        } else {
          await wait(110);
        }
      }
    })();
  }

  /* ---------------------------------------------------------------- section commands type on reveal */
  if (!reduceMotion) {
    $$(".type-on").forEach((el) => { el.dataset.text = el.textContent; el.textContent = " "; });
    document.addEventListener("site:reveal", (e) => {
      $$(".type-on", e.target).forEach((el) => {
        if (el.dataset.typed) return;
        el.dataset.typed = "1";
        typeInto(el, el.dataset.text, 26);
      });
    });
  }
})();
