/* RoomRadar for students: Live Room Reports, Plain-Words AI Finder, Photo People Estimate, Confirm XP & TL-201 Timetable Status.
   Replaces only the student RoomRadar tab; Staff/Admin room controls in features.js remain intact. */
(function () {
  const EXPIRE_MS = 45 * 60 * 1000;
  const CONFIRM_XP = 5;
  const DAILY_XP_CAP = 3; // max 3 confirmations rewarded per day
  const FACILITIES = ["projector", "board", "charging"];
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

  let busy = false;
  let busyLabel = "";
  let message = "";
  let draftPeople = "";
  let photoEstimate = null; // { count, note } — photo itself is NEVER saved
  let matchResult = null;   // { need, suitable, explanation }

  function ensureStore() {
    if (!state.extra) state.extra = {};
    const x = state.extra;
    if (!Array.isArray(x.rooms)) x.rooms = [];
    if (!Array.isArray(x.rrReports)) x.rrReports = [];
    if (!Array.isArray(x.rrAwards)) x.rrAwards = []; // { reporter, date, reportId, by }
    return x;
  }

  function minsAgo(ts) {
    const m = Math.max(0, Math.floor((Date.now() - (Number(ts) || 0)) / 60000));
    return m === 0 ? "just now" : `${m} min ago`;
  }
  const isExpired = (r) => Date.now() - (Number(r.updatedAt) || 0) > EXPIRE_MS;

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

  function awardConfirmXp(x, report, confirmer) {
    if (!report.reporter || report.reporter === confirmer) return 0;
    const today = new Date().toDateString();
    if (x.rrAwards.some((a) => a.reportId === report.id && a.by === confirmer)) return 0;
    const count = x.rrAwards.filter((a) => a.reporter === report.reporter && a.date === today).length;
    if (count >= DAILY_XP_CAP) return 0;
    x.rrAwards.push({ reporter: report.reporter, date: today, reportId: report.id, by: confirmer });
    addXp(report.reporter, CONFIRM_XP, `RoomRadar confirmed: ${report.name}`);
    return CONFIRM_XP;
  }

  function view() {
    const x = ensureStore();
    const me = state.currentUser.username;
    const busyNow = tl201BusyClass();
    const active = x.rrReports.filter((r) => !isExpired(r)).sort((a, b) => b.updatedAt - a.updatedAt);
    const expired = x.rrReports.filter((r) => isExpired(r)).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5);

    const adminFree = x.rooms.filter((r) => r.free);

    const roomCard = (r, expFlag) => {
      const cap = Math.max(0, Number(r.capacity) || 0);
      const inside = Math.max(0, Number(r.inside) || 0);
      const freeSeats = Math.max(0, cap - inside);
      const isTlBusy = r.name.trim().toUpperCase() === "TL-201" && Boolean(busyNow);
      const status = expFlag ? "expired" : (r.occupied || isTlBusy || freeSeats === 0 ? "busy" : "free");
      const statusLabel = expFlag ? "Expired" : (isTlBusy ? `Busy (${busyNow.code} class)` : (r.occupied || freeSeats === 0 ? "Occupied" : `Free • ${freeSeats} seats`));
      const tagCls = status === "free" ? "tag-low" : (status === "busy" ? "tag-high" : "");
      return `<div class="rr-room ${status === "busy" ? "busy" : (status === "expired" ? "expired" : "")}">
        <div class="rr-top">
          <span class="rr-name">${esc(r.name)}</span>
          <span class="tag ${tagCls}">${esc(statusLabel)}</span>
        </div>
        <div class="rr-meta">
          <span class="rr-chip">Capacity: ${cap}</span>
          <span class="rr-chip">Inside: ${inside}</span>
          <span class="rr-chip">Free: ${freeSeats}</span>
          ${(r.facilities || []).map((f) => `<span class="rr-chip">${esc(f)}</span>`).join("")}
        </div>
        <div class="rr-actions">
          <span class="muted">Updated ${minsAgo(r.updatedAt)} by ${esc(r.reporter || "student")}${r.confirms ? ` • ${r.confirms} confirm${r.confirms > 1 ? "s" : ""}` : ""}</span>
          ${!expFlag ? `<div class="rr-btns">
            <button type="button" class="btn btn-resolve" style="padding:5px 10px;font-size:0.78rem;" data-rr="confirm-free" data-id="${esc(r.id)}">Still free</button>
            <button type="button" class="btn btn-delete" style="padding:5px 10px;font-size:0.78rem;" data-rr="confirm-busy" data-id="${esc(r.id)}">Occupied now</button>
          </div>` : ""}
        </div>
      </div>`;
    };

    return `<div class="rr-shell">
      <section class="rr-hero">
        <h2>📍 RoomRadar</h2>
        <p>Live free-seat reports from students • Auto-expires after 45 min • +${CONFIRM_XP} XP when another student confirms (max ${DAILY_XP_CAP}/day)</p>
        <span class="rr-note">⚠️ Check before using</span>
      </section>
      ${message ? `<p class="error-msg" role="alert">${esc(message)}</p>` : ""}

      <div class="rr-card">
        <h3><span>📅 Timetable Status — TL-201</span><span class="tag ${busyNow ? "tag-high" : "tag-low"}">${busyNow ? `Busy • ${esc(busyNow.code)} (${esc(busyNow.slot)})` : "No scheduled class now"}</span></h3>
        <span class="muted" style="font-size:0.8rem;">Synced automatically with your Attendance timetable (L, P2, T2).</span>
      </div>

      <div class="rr-card">
        <h3><span>🔎 Find a Room in Plain Words</span></h3>
        <form data-rr-find class="input-row">
          <input name="query" type="text" class="inline-select" style="flex:1;" placeholder='e.g. "quiet room for 12 with projector"' autocomplete="off" />
          <button type="submit" class="btn btn-primary" ${busy ? "disabled" : ""}>${busy && busyLabel === "find" ? "Checking..." : "Find"}</button>
        </form>
        ${matchResult ? `<div class="rr-match-box">
          <strong>Need:</strong> ${esc(matchResult.summary)}
          ${matchResult.suitable.length
            ? `\n\n<strong>Suitable (checked in code):</strong>\n${matchResult.suitable.map((r) => `• ${r.name} — ${r.freeSeats} free seats (cap ${r.capacity}, ${r.inside} inside)`).join("\n")}`
            : `\n\nNo live non-busy room meets that exact requirement right now.`}
          ${matchResult.explanation ? `\n\n${esc(matchResult.explanation)}` : ""}
        </div>` : ""}
      </div>

      <div class="rr-card">
        <h3><span>📝 Report a Room</span></h3>
        <form data-rr-report style="display:flex;flex-direction:column;gap:10px;">
          <div class="rr-grid">
            <label class="ex-field">Room name<input name="name" class="inline-select" placeholder="e.g. LH-101" required /></label>
            <label class="ex-field">Seat capacity<input name="capacity" type="number" min="1" class="inline-select" placeholder="e.g. 60" required /></label>
            <label class="ex-field">People inside now<input name="inside" id="rrInsideInput" type="number" min="0" class="inline-select" value="${esc(draftPeople)}" placeholder="e.g. 5" required /></label>
          </div>
          <div class="rr-checks">
            <strong style="font-size:0.8rem;">Facilities:</strong>
            ${FACILITIES.map((f) => `<label><input type="checkbox" name="fac" value="${f}" /> ${f.charAt(0).toUpperCase() + f.slice(1)}</label>`).join("")}
            <label class="ex-upload" style="margin-left:auto;"><input type="file" data-rr-photo accept="image/*" hidden />📷 Estimate people from photo (not saved)</label>
          </div>
          ${photoEstimate ? `<div class="rr-est-box">
            <span>AI estimate: <strong>${photoEstimate.count} people</strong>${photoEstimate.note ? ` (${esc(photoEstimate.note)})` : ""}. Photo was discarded and not saved.</span>
            <button type="button" class="btn btn-secondary" style="padding:4px 10px;font-size:0.78rem;" data-rr="use-estimate">Confirm ${photoEstimate.count}</button>
            <button type="button" class="btn btn-ghost" style="padding:4px 8px;font-size:0.78rem;" data-rr="clear-estimate">Dismiss</button>
          </div>` : ""}
          <div><button type="submit" class="btn btn-primary" ${busy ? "disabled" : ""}>Submit Report</button></div>
        </form>
      </div>

      <div class="rr-card">
        <h3><span>🟢 Live Reports (${active.length})</span><span class="muted" style="font-size:0.78rem;">Expires after 45 min</span></h3>
        <div class="rr-list">${active.length ? active.map((r) => roomCard(r, false)).join("") : `<p class="empty">No active room reports yet. Be the first to report a room!</p>`}</div>
        ${expired.length ? `<details style="margin-top:6px;"><summary class="muted" style="cursor:pointer;font-weight:700;">Expired reports (${expired.length})</summary><div class="rr-list" style="margin-top:8px;">${expired.map((r) => roomCard(r, true)).join("")}</div></details>` : ""}
      </div>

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

  document.addEventListener("click", (e) => {
    if (!visible()) return;
    const b = e.target.closest("[data-rr]");
    if (!b) return;
    const x = ensureStore();
    const me = state.currentUser.username;
    const act = b.dataset.rr;
    message = "";

    if (act === "use-estimate" && photoEstimate) {
      draftPeople = String(photoEstimate.count);
      photoEstimate = null;
      draw();
    } else if (act === "clear-estimate") {
      photoEstimate = null;
      draw();
    } else if (act === "confirm-free" || act === "confirm-busy") {
      const r = x.rrReports.find((it) => it.id === b.dataset.id);
      if (!r || isExpired(r)) return draw();
      r.occupied = act === "confirm-busy";
      r.updatedAt = Date.now();
      r.confirms = (r.confirms || 0) + 1;
      const xp = awardConfirmXp(x, r, me);
      addLog("RoomRadar", `${r.name} marked ${r.occupied ? "Occupied" : "Still free"}`, xp ? `+${xp} XP awarded to ${r.reporter}.` : "Updated (no XP: own report or daily limit reached).");
      saveState();
      window.render();
    }
  });

  document.addEventListener("change", async (e) => {
    if (!visible() || !e.target.matches("[data-rr-photo]")) return;
    const file = e.target.files && e.target.files[0];
    if (!file || busy) return;
    busy = true; busyLabel = "photo"; message = ""; draw();
    try {
      const data = await new Promise((ok, bad) => {
        const reader = new FileReader();
        reader.onload = () => ok(reader.result.split(",")[1]);
        reader.onerror = bad;
        reader.readAsDataURL(file);
      });
      const out = await askAi(`Count approximately how many people are visible in this classroom photo. Do not describe individuals. Return JSON {"count": number, "note": "short 3-6 word note"}`, [{ mime: file.type || "image/jpeg", data }]);
      photoEstimate = { count: Math.max(0, Math.round(Number(out.count) || 0)), note: String(out.note || "") };
    } catch (err) {
      message = err.message;
    }
    e.target.value = "";
    busy = false; busyLabel = ""; draw();
  });

  document.addEventListener("submit", async (e) => {
    if (!visible()) return;
    const x = ensureStore();
    const me = state.currentUser.username;

    if (e.target.matches("[data-rr-report]")) {
      e.preventDefault();
      const fd = new FormData(e.target);
      const name = String(fd.get("name") || "").trim();
      const capacity = Math.max(1, Math.round(Number(fd.get("capacity")) || 0));
      const inside = Math.max(0, Math.round(Number(fd.get("inside")) || 0));
      const facilities = fd.getAll("fac").map(String);
      if (!name || capacity < 1) { message = "Enter a room name and valid seat capacity."; return draw(); }
      const existing = x.rrReports.find((r) => r.name.toLowerCase() === name.toLowerCase());
      if (existing) {
        existing.capacity = capacity;
        existing.inside = inside;
        existing.facilities = facilities;
        existing.occupied = inside >= capacity;
        existing.reporter = me;
        existing.updatedAt = Date.now();
        existing.confirms = 0;
      } else {
        x.rrReports.unshift({
          id: "rr" + Date.now().toString(36),
          name, capacity, inside, facilities,
          occupied: inside >= capacity,
          reporter: me,
          updatedAt: Date.now(),
          confirms: 0
        });
      }
      draftPeople = "";
      photoEstimate = null;
      message = "";
      saveState();
      draw();
    } else if (e.target.matches("[data-rr-find]")) {
      e.preventDefault();
      const query = String(new FormData(e.target).get("query") || "").trim();
      if (!query || busy) return;
      busy = true; busyLabel = "find"; message = ""; draw();
      try {
        const parsed = await askAi(`Extract room requirements from this student request.
Request: "${query}"
Available facility names: ${JSON.stringify(FACILITIES)}.
Return JSON {"minSeats": number, "facilities": [string], "quiet": boolean, "summary": "short phrase"}`);
        const minSeats = Math.max(1, Math.round(Number(parsed.minSeats) || 1));
        const reqFac = Array.isArray(parsed.facilities) ? parsed.facilities.map((f) => String(f).toLowerCase()) : [];
        const busyNow = tl201BusyClass();

        // Filter & compute free seats strictly in code, never by AI.
        const suitable = x.rrReports
          .filter((r) => !isExpired(r) && !r.occupied)
          .filter((r) => !(r.name.trim().toUpperCase() === "TL-201" && busyNow))
          .map((r) => ({ ...r, freeSeats: Math.max(0, (Number(r.capacity) || 0) - (Number(r.inside) || 0)) }))
          .filter((r) => r.freeSeats >= minSeats)
          .filter((r) => reqFac.every((f) => (r.facilities || []).map((k) => k.toLowerCase()).includes(f)))
          .sort((a, b) => b.freeSeats - a.freeSeats);

        let explanation = "";
        if (suitable.length) {
          const expOut = await askAi(`Explain in 1-2 short sentences why these rooms best fit "${query}". Use ONLY the numbers given below.
Rooms: ${JSON.stringify(suitable.slice(0, 3).map((r) => ({ name: r.name, capacity: r.capacity, inside: r.inside, freeSeats: r.freeSeats, facilities: r.facilities })))}
Return JSON {"explanation": string}`);
          explanation = expOut.explanation || "";
        }
        matchResult = {
          summary: parsed.summary || `At least ${minSeats} free seats${reqFac.length ? " with " + reqFac.join(", ") : ""}`,
          suitable,
          explanation
        };
      } catch (err) {
        message = err.message;
      }
      busy = false; busyLabel = ""; draw();
    }
  });

  window.render();
})();
