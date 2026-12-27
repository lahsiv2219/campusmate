/* ==========================================================================
   CampusMate — Exact effects copied from campusmate-design.html
   Blobs, sliding #pill, staggered card replay, real-data count-up,
   3D tilt + radial violet glow on every card, and .rip button ripple.
   No app logic, ID, or localStorage key changes.
   ========================================================================== */
(function () {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const CARD_SEL = ".card,.x-view,.ex-panel,.ex-paper,.ex-quiz-card,.at-card,.lm-panel,.ss-card,.rr-card,.ex-sub-card,.ex-mode-card,.lm-sub-card,.lm-exp-card,.stat-card";
  const COUNT_IDS = ["xpCount", "rewardLifetime", "rewardBalance", "statOpen", "statEscalated", "statResolved"];

  /* 1. Three drifting aurora blobs */
  if (!document.querySelector(".blob")) {
    ["b1", "b2", "b3"].forEach((cls) => {
      const d = document.createElement("div");
      d.className = `blob ${cls}`;
      d.setAttribute("aria-hidden", "true");
      document.body.prepend(d);
    });
  }

  /* 2. Huge animated gradient heading using real logged-in username */
  function syncHero() {
    const active = document.getElementById("activeView");
    if (!active) return;
    let hero = document.getElementById("fxHero");
    if (!hero) {
      hero = document.createElement("div");
      hero.id = "fxHero";
      hero.className = "fx-hero";
      hero.innerHTML = `<h1></h1><p class="fx-sub">Your campus complaints, notices, mess, attendance and labs in one place.</p>`;
      active.prepend(hero);
    }
    const name = (typeof state !== "undefined" && state.currentUser && state.currentUser.username)
      ? state.currentUser.username
      : "Campus";
    const desired = `Hey ${name},\nown your campus.`;
    const h1 = hero.querySelector("h1");
    if (h1 && h1.dataset.name !== name) {
      h1.dataset.name = name;
      h1.innerHTML = `Hey ${name.replace(/[<>&"']/g, "")},<br>own your campus.`;
    }
  }

  /* 3. Exact sliding pill from campusmate-design.html */
  function movePill(bar) {
    if (!bar || bar.offsetParent === null) return;
    const b = bar.querySelector(".tab.active");
    if (!b) return;
    let pill = bar.querySelector(".fx-pill");
    if (!pill) {
      pill = document.createElement("span");
      pill.className = "fx-pill";
      pill.setAttribute("aria-hidden", "true");
      bar.prepend(pill);
    }
    bar.classList.add("fx-pill-ready");
    const l = b.offsetLeft + "px";
    const t = b.offsetTop + "px";
    const w = b.offsetWidth + "px";
    const h = b.offsetHeight + "px";
    if (pill.style.left !== l) pill.style.left = l;
    if (pill.style.top !== t) pill.style.top = t;
    if (pill.style.width !== w) pill.style.width = w;
    if (pill.style.height !== h) pill.style.height = h;
  }

  function moveAllPills() {
    document.querySelectorAll(".tabs").forEach(movePill);
  }

  /* 4. Apply .fx-glow to every card across every tab (including dynamic JS cards) */
  function tagCards() {
    document.querySelectorAll(CARD_SEL).forEach((c) => {
      if (!c.classList.contains("fx-glow")) c.classList.add("fx-glow");
    });
  }

  /* 5. Exact replay animation on tab change */
  function replay() {
    if (calm) return;
    const visibleCards = [...document.querySelectorAll(CARD_SEL)].filter((c) => c.offsetParent !== null);
    visibleCards.forEach((c, i) => {
      c.style.animation = "none";
      c.offsetWidth;
      c.style.animation = "";
      c.style.animationDelay = Math.min(i, 8) * 90 + "ms";
    });
  }

  /* 6. Exact 3D tilt + radial violet mouse glow (delegated for all dynamic cards) */
  let lastCard = null;
  document.addEventListener("pointermove", (e) => {
    const c = e.target.closest(CARD_SEL);
    if (lastCard && lastCard !== c) {
      lastCard.style.transform = "";
      lastCard = null;
    }
    if (!c) return;
    lastCard = c;
    const r = c.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    c.style.setProperty("--x", x + "px");
    c.style.setProperty("--y", y + "px");
    if (e.pointerType === "mouse" && !calm && window.innerWidth > 700 && r.height < 650) {
      c.style.transform = `perspective(800px) rotateX(${(0.5 - y / r.height) * 9}deg) rotateY(${(x / r.width - 0.5) * 9}deg) translateY(-6px)`;
    }
  }, { passive: true });

  document.addEventListener("pointerleave", () => {
    if (lastCard) {
      lastCard.style.transform = "";
      lastCard = null;
    }
  });

  /* 7. Exact .rip button ripple on click */
  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn, button[type=submit]");
    if (btn && !btn.disabled && !calm) {
      const s = document.createElement("span");
      const r = btn.getBoundingClientRect();
      s.className = "rip";
      s.style.left = e.clientX - r.left + "px";
      s.style.top = e.clientY - r.top + "px";
      btn.append(s);
      setTimeout(() => s.remove(), 600);
    }
    const tab = e.target.closest(".tab");
    if (tab) {
      setTimeout(() => {
        moveAllPills();
        tagCards();
        replay();
        countUpAll();
      }, 30);
    }
  });

  /* 8. Real-data count-up (once per tab open, no MutationObserver loop) */
  let activeAnimToken = 0;
  function countUpAll() {
    if (calm) return;
    const token = ++activeAnimToken;
    COUNT_IDS.forEach((id) => {
      const el = document.getElementById(id);
      if (!el || el.offsetParent === null) return;
      const raw = (el.textContent || "").trim();
      if (!/^\d+$/.test(raw)) return;
      const target = Number(raw);
      if (target === 0) return;
      const t0 = performance.now();
      (function f(t) {
        if (token !== activeAnimToken) return;
        const k = Math.max(0, Math.min((t - t0) / 900, 1));
        el.textContent = String(Math.round(target * (1 - (1 - k) ** 3)));
        if (k < 1) requestAnimationFrame(f);
        else el.textContent = String(target);
      })(t0);
    });
  }

  /* Loop-safe DOM observer for newly added cards / tabs (childList only) */
  let queued = false;
  const domObs = new MutationObserver((muts) => {
    const ok = muts.some((m) => {
      if (!m.addedNodes || !m.addedNodes.length) return false;
      const t = m.target;
      return t && t.nodeType === 1 && !COUNT_IDS.includes(t.id) && !t.classList?.contains("fx-pill") && !t.classList?.contains("rip") && !t.classList?.contains("blob");
    });
    if (!ok || queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      syncHero();
      tagCards();
      moveAllPills();
    });
  });

  function boot() {
    syncHero();
    tagCards();
    moveAllPills();
    countUpAll();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(moveAllPills);
    domObs.observe(document.body, { childList: true, subtree: true });
  }

  window.addEventListener("resize", moveAllPills, { passive: true });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
