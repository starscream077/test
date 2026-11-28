/* ==========================================================================
   Flight Deck HUD · theme effects
   - the HUD pitch ladder gently sways on its own and banks toward the pointer
   (gauges, route drawing, tapes and annunciators are pure CSS)
   ========================================================================== */
(() => {
  "use strict";
  const { $, reduceMotion, canHover } = window.SITE;
  const hero = $(".hero");
  if (!hero || reduceMotion) return;

  let targetRoll = 0, targetPitch = 0, roll = 0, pitch = 0;
  let pointer = false, visible = true;

  if (canHover) {
    hero.addEventListener("pointermove", (e) => {
      const r = hero.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      pointer = true;
      targetRoll = -x * 9;   // bank toward the pointer
      targetPitch = y * 36;  // nose follows vertically
    });
    hero.addEventListener("pointerleave", () => { pointer = false; });
  }

  new IntersectionObserver(([en]) => {
    const was = visible;
    visible = en.isIntersecting;
    if (visible && !was) requestAnimationFrame(tick);
  }).observe(hero);

  function tick(t) {
    if (!visible) return;
    if (!pointer) {
      // idle: a slow, calm sway like light turbulence
      targetRoll = Math.sin(t / 2600) * 2.2;
      targetPitch = Math.sin(t / 3400) * 6;
    }
    roll += (targetRoll - roll) * 0.06;
    pitch += (targetPitch - pitch) * 0.06;
    hero.style.setProperty("--roll", `${roll.toFixed(2)}deg`);
    hero.style.setProperty("--pitch", `${pitch.toFixed(1)}px`);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
