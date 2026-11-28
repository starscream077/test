/* ==========================================================================
   Photo Log · masonry grid + lightbox for gallery.html
   Deep link: gallery.html#photo=<file name> opens that photo directly.
   ========================================================================== */
(() => {
  "use strict";
  const photos = (window.PHOTO_MANIFEST && window.PHOTO_MANIFEST.photos) || [];
  const ROOT = document.documentElement.dataset.root || ""; // "../" inside /k8s/, /route/, /cockpit/
  const u = (path) => ROOT + path;
  const label = (p, i) => p.title || `Photo ${i + 1}`; // camera-named files have no caption
  const grid = document.getElementById("grid");
  const box = document.getElementById("lightbox");
  const lbImg = document.getElementById("lb-img");
  const lbTitle = document.getElementById("lb-title");
  const lbCount = document.getElementById("lb-count");
  const year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();

  document.getElementById("g-count").textContent = photos.length;
  if (!photos.length) { document.getElementById("g-empty").hidden = false; return; }

  let order = photos.slice();
  let current = -1;

  // Keep the URL shareable (#photo=...) without adding history entries.
  function setHash(hash) {
    try { history.replaceState(null, "", location.href.split("#")[0] + hash); } catch { /* non-critical */ }
  }

  const revealIO = new IntersectionObserver((entries) => {
    entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("is-in"); revealIO.unobserve(en.target); } });
  }, { rootMargin: "0px 0px -5% 0px" });

  function render() {
    revealIO.disconnect();
    grid.replaceChildren(...order.map((p, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "shot";
      btn.style.setProperty("--d", i % 6);
      btn.setAttribute("aria-label", `Open photo: ${label(p, i)}`);

      const img = document.createElement("img");
      img.alt = label(p, i);
      img.loading = "lazy";
      img.decoding = "async";
      if (p.w && p.h) { img.width = p.w; img.height = p.h; } // reserves space, no layout jump
      if (p.tw && p.thumb !== p.src) {
        img.srcset = `${u(p.thumb)} ${p.tw}w, ${u(p.src)} ${p.w}w`;
        img.sizes = "(max-width: 700px) 50vw, (max-width: 1100px) 33vw, 25vw";
      }
      img.src = u(p.thumb || p.src);
      const done = () => btn.classList.add("is-loaded");
      img.addEventListener("load", done, { once: true });
      img.addEventListener("error", done, { once: true });

      const cap = document.createElement("span");
      cap.className = "shot-cap";
      cap.innerHTML = `<small>FRAME ${String(i + 1).padStart(2, "0")}</small>`;
      cap.append(p.title);

      btn.append(img, cap);
      btn.addEventListener("click", () => open(i));
      revealIO.observe(btn);
      return btn;
    }));
  }

  function show(i) {
    current = (i + order.length) % order.length;
    const p = order[current];
    lbImg.classList.add("is-swapping");
    const next = new Image();
    next.onload = next.onerror = () => {
      lbImg.src = u(p.src);
      lbImg.alt = label(p, current);
      lbImg.classList.remove("is-swapping");
    };
    next.src = u(p.src);
    lbTitle.textContent = p.title;
    lbCount.textContent = `${String(current + 1).padStart(2, "0")} / ${String(order.length).padStart(2, "0")}`;
    setHash(`#photo=${encodeURIComponent(p.id)}`);
    // warm up neighbours so arrowing feels instant
    [1, -1].forEach((d) => { const n = order[(current + d + order.length) % order.length]; if (n) new Image().src = u(n.src); });
  }

  function open(i) {
    show(i);
    if (!box.open) box.showModal();
  }

  box.addEventListener("close", () => {
    setHash("");
    const btn = grid.children[current];
    if (btn) btn.focus({ preventScroll: true });
  });
  box.querySelector(".lb-close").addEventListener("click", () => box.close());
  box.querySelector(".lb-prev").addEventListener("click", () => show(current - 1));
  box.querySelector(".lb-next").addEventListener("click", () => show(current + 1));
  box.addEventListener("click", (e) => { if (e.target === box) box.close(); }); // click on the dark area
  box.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") { e.preventDefault(); show(current + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); show(current - 1); }
  });

  // swipe on touch screens
  let x0 = null;
  box.addEventListener("pointerdown", (e) => { x0 = e.clientX; });
  box.addEventListener("pointerup", (e) => {
    if (x0 === null) return;
    const dx = e.clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 50 && e.pointerType !== "mouse") show(current + (dx < 0 ? 1 : -1));
  });

  document.getElementById("shuffle").addEventListener("click", () => {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    render();
  });

  render();

  // Arrived via a photo on the home page?
  const m = location.hash.match(/^#photo=(.+)$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    const idx = order.findIndex((p) => p.id === id);
    if (idx >= 0) open(idx);
  }
})();
