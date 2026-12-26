/* RoomRadar for students: Upload room photo + AI seat estimate + code-decided space verdict + TL-201 timetable status.
   Photos stay in memory only and are NEVER saved to localStorage. Staff/Admin room controls stay in features.js. */
(function () {
  const PERIOD_MINS = {
    1: [9 * 60 + 30, 10 * 60 + 20],
    2: [10 * 60 + 20, 11 * 60 + 10],
    3: [11 * 60 + 10, 12 * 60],
    4: [12 * 60, 12 * 60 + 50],
    5: [14 * 60 + 20, 15 * 60 + 10],
    6: [15 * 60 + 10, 16 * 60],
    7: [16 * 60, 16 * 60 + 50]
  };
  const FALLBACK_TT = {
    1: [{ slot: "3-4", code: "BHS-152" }, { slot: "5", code: "BEE-160" }],
    2: [{ slot: "1-4", code: "BCS-161" }, { slot: "5-6", code: "BEE-160" }],
    3: [{ slot: "1-2", code: "BSM-190" }, { slot: "3-4", code: "BCS-162" }, { slot: "5", code: "BEE-160" }, { slot: "6", code: "BCS-161" }, { slot: "7", code: "BHS-152" }],
    4: [{ slot: "1", code: "BSM-160" }, { slot: "2", code: "BSM-190" }, { slot: "3", code: "BCS-161" }, { slot: "4", code: "BEE-160" }, { slot: "5", code: "BHS-152" }, { slot: "6", code: "BSM-160" }],
    5: [{ slot: "1", code: "BSM-160" }, { slot: "2", code: "BSM-190" }, { slot: "3", code: "BHS-152" }],
    6: [{ slot: "1", code: "BSM-160" }, { slot: "2", code: "BSM-190" }]
  };

  let roomName = "";
  let seatsNeeded = 2;
  let photo = null; // { name, mime, data, previewUrl } — memory only, never persisted
  let result = null; // { invalid, roomName, needed, totalSeats, peopleVisible, freeSeats, enough, confidence, reason }
  let busy = false;
  let message = "";

  function slotRange(slot) {
    const parts = String(slot || "").split("-").map(Number);
    if (parts.length === 1 && PERIOD_MINS[parts[0]]) return PERIOD_MINS[parts[0]];
    if (parts.length === 2 && PERIOD_MINS[parts[0]] && PERIOD_MINS[parts[1]]) {
      return [PERIOD_MINS[parts[0]][0], PERIOD_MINS[parts[1]][1]];
    }
    return null;
  }

  function tl201BusyClass() {
    const now = new Date();
    const dow = now.getDay();
    const mins = now.getHours() * 60 + now.getMinutes();
    const me = state.currentUser && state.currentUser.username;
    const savedTT = me && state.extra && state.extra.students && state.extra.students[me] && state.extra.students[me].attPro && state.extra.students[me].attPro.timetable;
    const list = (savedTT && savedTT[dow]) || FALLBACK_TT[dow] || [];
    for (const cls of list) {
      if (cls.group && cls.group !== "L" && cls.group !== "P2" && cls.group !== "T2") continue;
      const rng = slotRange(cls.slot);
      if (rng && mins >= rng[0] && mins < rng[1]) return cls;
    }
    return null;
  }

  async function askAi(prompt, files = []) {
    if (location.protocol === "file:") throw new Error("Run node server.js and open http://localhost:3000");
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, files })
    });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || "AI error");
    return out;
  }

  function resultCardHtml() {
    if (!result) return "";
    if (result.invalid) {
      return `<article class="rr-result warn">
        <div class="rr-verdict">
          <h3>⚠️ Photo unclear or not a classroom</h3>
          <span class="rr-ai-pill">AI estimate</span>
        </div>
        <p class="rr-reason">${esc(result.reason || "Please upload a clearer photo of a classroom, lecture hall, or study room.")}</p>
      </article>`;
    }
    const ok = result.enough;
    return `<article class="rr-result ${ok ? "ok" : "no"}">
      <div class="rr-verdict">
        <h3>${ok ? "✅ Enough space" : "❌ Not enough space"}${result.roomName ? ` — ${esc(result.roomName)}` : ""}</h3>
        <span class="rr-ai-pill">AI estimate • ${esc(result.confidence || "Medium")} confidence</span>
      </div>
      <div class="rr-stats">
        <div class="rr-stat"><strong>${result.totalSeats}</strong><span>Total seats</span></div>
        <div class="rr-stat"><strong>${result.peopleVisible}</strong><span>People visible</span></div>
        <div class="rr-stat"><strong>${result.freeSeats}</strong><span>Free seats</span></div>
        <div class="rr-stat"><strong>${result.needed}</strong><span>Seats needed</span></div>
      </div>
      <p class="rr-reason">${esc(result.reason)}</p>
      <span class="muted" style="font-size:0.78rem;">Decision made in code: ${result.freeSeats} free ${ok ? "≥" : "<"} ${result.needed} needed. Photo was not saved.</span>
    </article>`;
  }

  function view() {
    const busyNow = tl201BusyClass();
    const adminFree = (state.extra && Array.isArray(state.extra.rooms)) ? state.extra.rooms.filter((r) => r.free) : [];

    return `<div class="rr-shell">
      <section class="rr-hero">
        <h2>📍 RoomRadar</h2>
        <p>Upload a room photo to get an AI estimate of free seats and check instantly if your group fits.</p>
        <span class="rr-note">⚠️ Check before using • Photos are never saved</span>
      </section>

      <div class="rr-card">
        <h3><span>📅 Timetable Status — TL-201</span><span class="tag ${busyNow ? "tag-high" : "tag-low"}">${busyNow ? `Busy • ${esc(busyNow.code)} (${esc(busyNow.slot)})` : "No scheduled class now"}</span></h3>
        <span class="muted" style="font-size:0.8rem;">Synced automatically with your Attendance timetable (L, P2, T2).</span>
      </div>

      <div class="rr-card">
        <h3><span>📷 Check a Room from Photo</span><span class="rr-ai-pill">AI estimate</span></h3>
        <label class="rr-upload-box">
          <input type="file" data-rr-photo accept="image/*" capture="environment" hidden />
          ${photo
            ? `<img class="rr-preview" src="${photo.previewUrl}" alt="Room preview" /><span class="muted" style="font-size:0.8rem;">${esc(photo.name)} • Tap to change photo</span>`
            : `<span style="font-size:1.8rem;">📸</span><span>Upload room photo</span><span class="muted" style="font-size:0.8rem;font-weight:500;">Tap to pick or take a photo (not saved)</span>`}
        </label>

        <div class="rr-grid">
          <label class="ex-field">Room name (optional)
            <input type="text" class="inline-select" data-rr-name value="${esc(roomName)}" placeholder="e.g. LH-101 or TL-201" />
          </label>
          <div class="ex-field">Seats needed
            <div class="rr-stepper">
              <button type="button" data-rr="dec" aria-label="Decrease seats needed">−</button>
              <input type="number" min="1" max="500" data-rr-needed value="${seatsNeeded}" aria-label="Seats needed" />
              <button type="button" data-rr="inc" aria-label="Increase seats needed">+</button>
            </div>
          </div>
        </div>

        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" data-rr="check" ${busy ? "disabled" : ""}>${busy ? "🤖 Checking photo..." : "Check room"}</button>
          ${photo ? `<button type="button" class="btn btn-ghost" data-rr="clear-photo" ${busy ? "disabled" : ""}>Remove photo</button>` : ""}
        </div>
        ${message ? `<p class="error-msg" role="alert" style="margin:0;">${esc(message)}</p>` : ""}
      </div>

      ${resultCardHtml()}

      ${adminFree.length ? `<div class="rr-card">
        <h3><span>🏫 Staff/Admin Marked Free (${adminFree.length})</span></h3>
        <div class="rr-meta">${adminFree.map((r) => `<span class="tag tag-low">${esc(r.name)}</span>`).join("")}</div>
      </div>` : ""}
    </div>`;
  }

  const box = () => document.querySelector("#studentView .x-view");
  const visible = () => state.currentUser && state.currentUser.role === "student" && currentTab === "rooms";
  function draw() { if (visible() && box()) box().innerHTML = view(); }

  const baseRender = window.render;
  window.render = function () { baseRender(); draw(); };

  document.addEventListener("input", (e) => {
    if (!visible()) return;
    if (e.target.matches("[data-rr-name]")) roomName = e.target.value;
    else if (e.target.matches("[data-rr-needed]")) {
      seatsNeeded = Math.max(1, Math.min(500, Math.round(Number(e.target.value) || 1)));
    }
  });

  document.addEventListener("change", (e) => {
    if (!visible() || !e.target.matches("[data-rr-photo]")) return;
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    message = "";
    result = null;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      photo = { name: file.name, mime: file.type || "image/jpeg", data: dataUrl.split(",")[1], previewUrl: dataUrl };
      draw();
    };
    reader.readAsDataURL(file);
  });

  document.addEventListener("click", async (e) => {
    if (!visible()) return;
    const b = e.target.closest("[data-rr]");
    if (!b) return;
    const act = b.dataset.rr;
    message = "";

    if (act === "dec") { seatsNeeded = Math.max(1, seatsNeeded - 1); draw(); }
    else if (act === "inc") { seatsNeeded = Math.min(500, seatsNeeded + 1); draw(); }
    else if (act === "clear-photo") { photo = null; result = null; draw(); }
    else if (act === "check") {
      if (!photo) { message = "Please upload a room photo first."; return draw(); }
      if (busy) return;
      busy = true; result = null; draw();
      try {
        const out = await askAi(`Inspect this photo for a college room finder. Do not identify individuals.
If the photo is NOT a classroom/lecture hall/study room OR is too blurry/dark/unclear to estimate seats, set "isClassroom": false or "isClear": false and explain briefly in "reason".
Otherwise estimate: total seats visible, people visible, free seats, confidence ("High"|"Medium"|"Low"), and a short reason.
Return JSON {"isClassroom": boolean, "isClear": boolean, "totalSeats": number, "peopleVisible": number, "freeSeats": number, "confidence": "High"|"Medium"|"Low", "reason": string}`, [{ mime: photo.mime, data: photo.data }]);
        if (out.isClassroom === false || out.isClear === false) {
          result = { invalid: true, reason: out.reason || "The photo is not a clear classroom or study room." };
        } else {
          const totalSeats = Math.max(0, Math.round(Number(out.totalSeats) || 0));
          const peopleVisible = Math.max(0, Math.round(Number(out.peopleVisible) || 0));
          const freeSeats = Math.max(0, totalSeats - peopleVisible);
          const enough = freeSeats >= seatsNeeded;
          result = {
            invalid: false,
            roomName: roomName.trim(),
            needed: seatsNeeded,
            totalSeats,
            peopleVisible,
            freeSeats,
            enough,
            confidence: out.confidence || "Medium",
            reason: out.reason || (enough ? "Enough free seats appear visible." : "Too few free seats appear visible.")
          };
        }
      } catch (err) {
        message = err.message;
      }
      busy = false; draw();
    }
  });

  window.render();
})();
