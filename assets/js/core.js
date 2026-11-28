/* ==========================================================================
   core.js · shared behaviour for every mode of the site
   - links from config.js (email, LinkedIn, Credly, résumé)
   - nav toggle + active section, mode switcher (keeps your place between modes)
   - reveal-on-scroll, count-up numbers, typing effect, elapsed-time readouts
   - random photo reveal on the Photography card (3–4 photos, new set per hover)
   Mode-specific effects live in <mode>.js and can use window.SITE.
   ========================================================================== */
(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canHover = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const cfg = window.SITE_CONFIG || {};
  const ROOT = document.documentElement.dataset.root || ""; // "../" on pages inside /k8s/, /route/, /cockpit/

  /* ---------------------------------------------------------------- shared scroll loop */
  const scrollFns = [];
  let ticking = false;
  const runScroll = () => { ticking = false; scrollFns.forEach((fn) => fn()); };
  const queue = () => { if (!ticking) { ticking = true; requestAnimationFrame(runScroll); } };
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  window.SITE = { $, $$, reduceMotion, canHover, cfg, ROOT, onScroll(fn) { scrollFns.push(fn); fn(); } };

  /* ---------------------------------------------------------------- links from config */
  const email = cfg.email && cfg.email.user ? `${cfg.email.user}@${cfg.email.domain}` : "";
  $$("[data-link]").forEach((el) => {
    const key = el.dataset.link;
    const value = key === "email" ? email : cfg[key];
    if (!value) { (el.closest("[data-link-wrap]") || el).hidden = true; return; }
    el.href = key === "email" ? `mailto:${value}` : key === "resume" ? ROOT + value : value;
  });
  $$("[data-email-text]").forEach((el) => { if (email) el.textContent = email; });
  if (!email) $$("[data-copy-email]").forEach((b) => (b.hidden = true));

  if (cfg.resume && location.protocol.startsWith("http")) {
    fetch(ROOT + cfg.resume, { method: "HEAD" })
      .then((r) => { if (!r.ok) $$('[data-link="resume"]').forEach((el) => ((el.closest("[data-link-wrap]") || el).hidden = true)); })
      .catch(() => {});
  }

  $$("[data-copy-email]").forEach((btn) => {
    const label = btn.getAttribute("aria-label") || "Copy email address";
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(email);
        btn.classList.add("is-done");
        btn.setAttribute("aria-label", "Email copied");
        setTimeout(() => { btn.classList.remove("is-done"); btn.setAttribute("aria-label", label); }, 1800);
      } catch {
        location.href = `mailto:${email}`;
      }
    });
  });

  $$("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));

  /* ---------------------------------------------------------------- nav */
  const nav = $("#nav");
  if (nav) {
    const toggle = $(".nav-toggle", nav);
    const setMenu = (open) => {
      nav.classList.toggle("is-open", open);
      if (toggle) toggle.setAttribute("aria-expanded", String(open));
    };
    if (toggle) toggle.addEventListener("click", () => { setSheet(false); setMenu(!nav.classList.contains("is-open")); });
    nav.addEventListener("click", (e) => { if (e.target.closest(".nav-links a")) setMenu(false); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") { setMenu(false); setSheet(false); } });
    window.SITE.onScroll(() => nav.classList.toggle("is-scrolled", scrollY > 24));

    const links = new Map($$(".nav-links a[href^='#']", nav).map((a) => [a.getAttribute("href").slice(1), a]));
    const spy = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        links.forEach((a) => a.classList.remove("is-active"));
        const a = links.get(en.target.id);
        if (a) a.classList.add("is-active");
        document.dispatchEvent(new CustomEvent("site:section", { detail: en.target.id }));
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    $$("main section[id]").forEach((s) => spy.observe(s));
  }

  /* ---------------------------------------------------------------- mode switcher */
  // Every section carries data-key (numbers, about, career, skills, certs, awards, hobbies, contact),
  // so switching mode mid-page lands on the same part of the story in the other theme.
  const sheet = $("#mode-sheet");
  const sheetBtn = $(".mode-btn");
  function setSheet(open) {
    if (!sheet || !sheetBtn) return;
    sheet.hidden = !open;
    sheetBtn.setAttribute("aria-expanded", String(open));
  }
  if (sheetBtn) {
    sheetBtn.addEventListener("click", (e) => { e.stopPropagation(); if (nav) nav.classList.remove("is-open"); setSheet(sheet.hidden); });
    document.addEventListener("click", (e) => { if (sheet && !sheet.hidden && !e.target.closest("#mode-sheet")) setSheet(false); });
  }
  const sectionInView = () => {
    const line = innerHeight * 0.4;
    let key = null;
    $$("[data-key]").forEach((s) => {
      const r = s.getBoundingClientRect();
      if (r.top <= line && r.bottom > line) key = s.dataset.key;
    });
    return key;
  };
  $$("a[data-mode]").forEach((a) => {
    a.addEventListener("click", (e) => {
      if (a.getAttribute("aria-current") === "page") { e.preventDefault(); setSheet(false); return; }
      const key = sectionInView();
      const base = a.getAttribute("href").split("?")[0];
      if (key && key !== "top") a.setAttribute("href", `${base}?at=${encodeURIComponent(key)}`);
    });
  });
  const at = new URLSearchParams(location.search).get("at");
  if (at) {
    const target = $(`[data-key="${CSS.escape(at)}"]`);
    try { const url = new URL(location.href); url.searchParams.delete("at"); history.replaceState(null, "", url.href); } catch { /* cosmetic only */ }
    if (target) requestAnimationFrame(() => target.scrollIntoView({ block: "start", behavior: "instant" }));
  }

  /* ---------------------------------------------------------------- reveal + count-up */
  const fmt = (n) => n.toLocaleString("en-US");
  function countUp(el) {
    if (el.dataset.done) return;
    el.dataset.done = "1";
    const target = Number(el.dataset.count);
    const prefix = el.dataset.prefix || "";
    const suffix = el.dataset.suffix || "";
    const show = "plain" in el.dataset ? String : fmt; // data-plain: no thousands separator
    if (reduceMotion) { el.textContent = prefix + show(target) + suffix; return; }
    const t0 = performance.now();
    const dur = Number(el.dataset.duration) || 1900;
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      el.textContent = prefix + show(Math.round(target * (1 - Math.pow(1 - p, 4)))) + suffix;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  if (!reduceMotion) $$("[data-count]").forEach((el) => (el.textContent = (el.dataset.prefix || "") + "0" + (el.dataset.suffix || "")));

  $$("[data-stagger]").forEach((group) => {
    $$(":scope > .reveal", group).forEach((el, i) => el.style.setProperty("--d", i % 6));
  });
  const revealIO = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      en.target.classList.add("is-in");
      revealIO.unobserve(en.target);
      $$("[data-count]", en.target).forEach(countUp);
      if (en.target.matches("[data-count]")) countUp(en.target);
      en.target.dispatchEvent(new CustomEvent("site:reveal", { bubbles: true }));
    });
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
  $$(".reveal").forEach((el) => revealIO.observe(el));

  /* ---------------------------------------------------------------- typing effect */
  $$(".typed[data-words]").forEach((typed) => {
    if (reduceMotion) return;
    const words = typed.dataset.words.split("|");
    let w = 0, c = words[0].length, deleting = false;
    const step = () => {
      if (!deleting && c === words[w].length) { deleting = true; return setTimeout(step, 2200); }
      if (deleting && c === 0) { deleting = false; w = (w + 1) % words.length; return setTimeout(step, 350); }
      c += deleting ? -1 : 1;
      typed.textContent = words[w].slice(0, c);
      setTimeout(step, deleting ? 38 : 72);
    };
    setTimeout(step, 2400);
  });

  /* ---------------------------------------------------------------- elapsed time since careerStart */
  const elapsed = $$("[data-elapsed]");
  if (elapsed.length) {
    const start = new Date(cfg.careerStart || "2016-01-01T09:00:00+05:30").getTime();
    const YEAR = 365.2425 * 86400;
    const pad = (n, l = 2) => String(n).padStart(l, "0");
    const render = () => {
      const total = Math.max(0, Math.floor((Date.now() - start) / 1000));
      let s = total;
      const y = Math.floor(s / YEAR); s -= Math.floor(y * YEAR);
      const d = Math.floor(s / 86400); s %= 86400;
      const hh = pad(Math.floor(s / 3600)), mm = pad(Math.floor((s % 3600) / 60)), ss = pad(s % 60);
      elapsed.forEach((el) => {
        const f = el.dataset.elapsed;
        el.textContent =
          f === "age" ? `${y}y${d}d` :
          f === "hours" ? `${fmt(Math.floor(total / 3600))}` :
          f === "met" ? `T+ ${y}Y ${pad(d, 3)}D ${hh}:${mm}:${ss}` :
          `${y}Y ${pad(d, 3)}D ${hh}:${mm}:${ss}`;
      });
    };
    render();
    setInterval(render, 1000);
  }

  /* ---------------------------------------------------------------- spotlight hover */
  if (canHover) {
    document.addEventListener("pointermove", (e) => {
      const card = e.target.closest && e.target.closest(".glow");
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    }, { passive: true });
  }

  /* ---------------------------------------------------------------- random photo reveal */
  const photoCard = $("[data-photo-card]");
  const photos = (window.PHOTO_MANIFEST && window.PHOTO_MANIFEST.photos) || [];
  if (photoCard && photos.length) {
    const stack = $(".photo-stack", photoCard);
    const max = Number(photoCard.dataset.max) || 4;
    let shown = [], rendered = false, swapTimer = 0;

    const howMany = () => Math.min(photos.length, photoCard.clientWidth < 520 ? 3 : max);
    const pickRandom = (n) => {
      const pool = photos.slice();
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const fresh = pool.filter((p) => !shown.includes(p)); // new frames each time if possible
      return (fresh.length >= n ? fresh : pool).slice(0, n);
    };

    function render() {
      const n = howMany();
      shown = pickRandom(n);
      const mid = (n - 1) / 2;
      stack.style.setProperty("--n", n);
      stack.replaceChildren(...shown.map((p, i) => {
        const off = i - mid;
        const fig = document.createElement("figure");
        fig.className = "ph";
        fig.dataset.id = p.id;
        fig.style.setProperty("--i", i);
        fig.style.setProperty("--off", off);
        fig.style.setProperty("--lift", `${Math.abs(off) * 16 - 8}px`);
        fig.style.setProperty("--r", `${(off * 8 + (Math.random() * 6 - 3)).toFixed(1)}deg`);
        const frame = document.createElement("div");
        frame.className = "ph-frame";
        const img = document.createElement("img");
        img.src = ROOT + (p.thumb || p.src);
        img.alt = "";
        img.decoding = "async";
        frame.append(img);
        const cap = document.createElement("figcaption");
        const idx = document.createElement("span");
        idx.className = "ph-idx";
        idx.textContent = String(i + 1).padStart(2, "0");
        const title = document.createElement("span");
        title.className = "ph-title";
        title.textContent = p.title;
        const file = document.createElement("span");
        file.className = "ph-file";
        file.textContent = p.id;
        cap.append(idx, title, file);
        fig.append(frame, cap);
        return fig;
      }));
      rendered = true;
    }

    new IntersectionObserver((entries, io) => {
      if (entries.some((e) => e.isIntersecting)) { if (!rendered) render(); io.disconnect(); }
    }, { rootMargin: "600px 0px" }).observe(photoCard);

    if (canHover) {
      photoCard.addEventListener("pointerenter", () => { clearTimeout(swapTimer); if (!rendered) render(); });
      photoCard.addEventListener("pointerleave", () => { swapTimer = setTimeout(render, 650); });
      photoCard.addEventListener("focus", () => { if (!rendered) render(); });
    } else {
      photoCard.classList.add("is-static");
    }

    const setHref = (e) => {
      const ph = e.target.closest && e.target.closest(".ph");
      photoCard.href = ph ? `gallery.html#photo=${encodeURIComponent(ph.dataset.id)}` : "gallery.html";
    };
    photoCard.addEventListener("pointerover", setHref);
    photoCard.addEventListener("click", setHref);
  }
})();
