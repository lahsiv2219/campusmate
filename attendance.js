/* Smart Attendance Tracker for MMMUT CSE Sem II Sec C.
   Replaces the basic Attendance view inside #studentView .x-view without touching old data. */
(function () {
  const PERIOD_TIMES = {
    1: "9:30", 2: "10:20", 3: "11:10", 4: "12:00–12:50",
    5: "2:20", 6: "3:10", 7: "4:00–4:50",
    "lunch-5": "Lunch–2:20", "1-2": "9:30–11:10", "3-4": "11:10–12:50",
    "1-4": "9:30–12:50", "5-6": "2:20–4:00"
  };
  const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const TT_VERSION = 2;
  const DEFAULT_TIMETABLE = {
    0: [],
    1: [
      { id: "m2", slot: "3-4", group: "P2", code: "BHS-152" },
      { id: "m3", slot: "5", group: "L", code: "BEE-160" }
    ],
    2: [
      { id: "t1", slot: "1-4", group: "P2", code: "BCS-161" },
      { id: "t3", slot: "5-6", group: "P2", code: "BEE-160" }
    ],
    3: [
      { id: "w1", slot: "1-2", group: "P2", code: "BSM-190" },
      { id: "w2", slot: "3-4", group: "P2", code: "BCS-162" },
      { id: "w4", slot: "5", group: "L", code: "BEE-160" },
      { id: "w5", slot: "6", group: "L", code: "BCS-161" },
      { id: "w6", slot: "7", group: "T2", code: "BHS-152" }
    ],
    4: [
      { id: "th1", slot: "1", group: "L", code: "BSM-160" },
      { id: "th2", slot: "2", group: "L", code: "BSM-190" },
      { id: "th3", slot: "3", group: "L", code: "BCS-161" },
      { id: "th4", slot: "4", group: "L", code: "BEE-160" },
      { id: "th5", slot: "5", group: "L", code: "BHS-152" },
      { id: "th6", slot: "6", group: "T2", code: "BSM-160" }
    ],
    5: [
      { id: "f1", slot: "1", group: "L", code: "BSM-160" },
      { id: "f2", slot: "2", group: "L", code: "BSM-190" },
      { id: "f3", slot: "3", group: "L", code: "BHS-152" }
    ],
    6: [
      { id: "s1", slot: "1", group: "L", code: "BSM-160" },
      { id: "s2", slot: "2", group: "L", code: "BSM-190" }
    ]
  };

  let viewDate = dayKey(new Date());
  let editDay = 1;
  let aiAdvice = "";
  let busy = false;
  let message = "";

  function dayKey(d) {
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  const cloneTT = () => JSON.parse(JSON.stringify(DEFAULT_TIMETABLE));
  const subName = (code) => {
    const found = (typeof SYLLABUS !== "undefined" ? SYLLABUS : []).find((s) => s.code === code);
    return found ? found.name : code;
  };
  const allCodes = () => (typeof SYLLABUS !== "undefined" ? SYLLABUS.map((s) => s.code) : ["BSM-160", "BSM-190", "BEE-160", "BCS-161", "BHS-152", "BCS-162"]);

  function store() {
    if (!state.extra) state.extra = {};
    if (!state.extra.students) state.extra.students = {};
    const me = state.currentUser.username;
    if (!state.extra.students[me]) state.extra.students[me] = { hours: 3, examTicks: {}, labDone: {}, attendance: [] };
    const s = state.extra.students[me];
    if (!s.attPro) {
      s.attPro = { batch: 2, ttVersion: TT_VERSION, marks: {}, base: {}, holidays: [], semStart: "", semEnd: "", timetable: cloneTT() };
    }
    const ap = s.attPro;
    if (!ap.marks) ap.marks = {};
    if (!ap.base) ap.base = {};
    if (ap.semStart === undefined) ap.semStart = "";
    if (!Array.isArray(ap.holidays)) ap.holidays = [];
    if (!Array.isArray(ap.chat)) ap.chat = [];
    if (!ap.timetable || ap.ttVersion !== TT_VERSION) {
      ap.timetable = cloneTT();
      ap.batch = 2;
      ap.ttVersion = TT_VERSION;
    }
    return ap;
  }

  function classesForDate(ap, key) {
    const dow = new Date(key + "T00:00:00").getDay();
    const list = ap.timetable[dow] || [];
    return list.filter((c) => c.group === "L" || c.group === "P2" || c.group === "T2");
  }

  function slotTime(slot) {
    return PERIOD_TIMES[slot] || `Period ${slot}`;
  }

  function adviceText(a, t) {
    if (!t) return "No classes recorded yet.";
    if (4 * a >= 3 * t) return `Can miss ${Math.floor((4 * a - 3 * t) / 3)} class(es)`;
    return `Must attend ${3 * t - 4 * a} in a row`;
  }

  function computeStats(ap) {
    const codes = [...new Set([...allCodes(), ...Object.keys(ap.base || {})])];
    const bySub = {};
    codes.forEach((c) => {
      const b = ap.base[c] || { attended: 0, total: 0 };
      bySub[c] = { code: c, name: subName(c), attended: Number(b.attended) || 0, total: Number(b.total) || 0 };
    });
    Object.keys(ap.marks).forEach((dateKey) => {
      if (ap.holidays.includes(dateKey)) return;
      const dayMarks = ap.marks[dateKey] || {};
      const dayClasses = classesForDate(ap, dateKey);
      dayClasses.forEach((cls) => {
        const st = dayMarks[cls.id];
        if (!bySub[cls.code]) bySub[cls.code] = { code: cls.code, name: subName(cls.code), attended: 0, total: 0 };
        if (st === "present") { bySub[cls.code].attended += 1; bySub[cls.code].total += 1; }
        else if (st === "absent") { bySub[cls.code].total += 1; }
      });
    });
    const list = Object.values(bySub);
    const totalA = list.reduce((s, x) => s + x.attended, 0);
    const totalT = list.reduce((s, x) => s + x.total, 0);
    return { list, bySub, totalA, totalT, overallPct: totalT ? (100 * totalA / totalT) : 0 };
  }

  function countRemainingClasses(ap) {
    if (!ap.semEnd) return null;
    const end = new Date(ap.semEnd + "T00:00:00");
    const cur = new Date();
    cur.setHours(0, 0, 0, 0);
    let days = 0, classes = 0;
    for (let d = new Date(cur); d <= end; d.setDate(d.getDate() + 1)) {
      const k = dayKey(d);
      if (d.getDay() === 0 || ap.holidays.includes(k)) continue;
      const cls = classesForDate(ap, k);
      if (cls.length) { days += 1; classes += cls.length; }
    }
    return { days, classes };
  }

  function skipDayEffect(ap, stats, dateKey) {
    const cls = classesForDate(ap, dateKey);
    if (!cls.length || ap.holidays.includes(dateKey)) return "No scheduled classes to skip on this date.";
    const addByCode = {};
    cls.forEach((c) => { addByCode[c.code] = (addByCode[c.code] || 0) + 1; });
    const newOverallT = stats.totalT + cls.length;
    const newOverallPct = newOverallT ? (100 * stats.totalA / newOverallT).toFixed(1) : "0.0";
    const curOverallPct = stats.totalT ? (100 * stats.totalA / stats.totalT).toFixed(1) : "0.0";
    const lines = Object.keys(addByCode).map((code) => {
      const s = stats.bySub[code] || { attended: 0, total: 0 };
      const curP = s.total ? (100 * s.attended / s.total).toFixed(1) : "—";
      const nxtP = (100 * s.attended / (s.total + addByCode[code])).toFixed(1);
      return `${code}: ${curP}% → ${nxtP}% (-${addByCode[code]} class)`;
    });
    return `If you skip ${dateKey} (${cls.length} class${cls.length > 1 ? "es" : ""}): Overall ${curOverallPct}% → ${newOverallPct}%. ${lines.join(" • ")}`;
  }

  async function askAi(prompt, attachments = []) {
    if (location.protocol === "file:") throw new Error("Run node server.js and open http://localhost:3000");
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, files: attachments })
    });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || "AI error");
    return out;
  }

  function findUnmarkedPastDays(ap) {
    if (!ap.semStart) return [];
    const start = new Date(ap.semStart + "T00:00:00");
    const todayD = new Date();
    todayD.setHours(0, 0, 0, 0);
    const out = [];
    for (let d = new Date(start); d < todayD; d.setDate(d.getDate() + 1)) {
      const k = dayKey(d);
      if (d.getDay() === 0 || ap.holidays.includes(k)) continue;
      const cls = classesForDate(ap, k);
      if (!cls.length) continue;
      const dm = ap.marks[k] || {};
      const unmarked = cls.filter((c) => !dm[c.id]);
      if (unmarked.length) out.push({ date: k, day: DAY_NAMES[d.getDay()], unmarked });
    }
    return out.reverse();
  }

  function view() {
    const ap = store();
    const stats = computeStats(ap);
    const overallStr = stats.totalT ? `${stats.overallPct.toFixed(1)}%` : "—";
    const isHol = ap.holidays.includes(viewDate);
    const dow = new Date(viewDate + "T00:00:00").getDay();
    const todayClasses = isHol ? [] : classesForDate(ap, viewDate);
    const marksToday = ap.marks[viewDate] || {};
    const rem = countRemainingClasses(ap);

    const weekDays = [];
    const baseD = new Date();
    baseD.setHours(0, 0, 0, 0);
    for (let i = 0; i < 7; i++) {
      const d = new Date(baseD);
      d.setDate(baseD.getDate() + i);
      const k = dayKey(d);
      const hol = d.getDay() === 0 || ap.holidays.includes(k);
      const cls = hol ? [] : classesForDate(ap, k);
      weekDays.push(`<div class="at-day-col ${hol ? "hol" : ""}">
        <strong>${DAY_NAMES[d.getDay()]} ${d.getDate()}</strong>
        ${hol ? `<span class="muted">${d.getDay() === 0 ? "Sunday" : "Holiday"}</span>` : (cls.length ? cls.map((c) => `<span class="at-day-pill">${esc(c.code)} <small class="muted">${esc(c.slot)}</small></span>`).join("") : `<span class="muted">Free</span>`)}
      </div>`);
    }

    const unmarkedDays = findUnmarkedPastDays(ap);

    const ttRows = (ap.timetable[editDay] || []).map((c) => `<div class="at-tt-row">
      <span><strong>${esc(c.code)}</strong> — ${esc(subName(c.code))} • Slot ${esc(c.slot)} (${esc(slotTime(c.slot))}) • <strong>${esc(c.group)}</strong></span>
      <button type="button" class="btn btn-delete" data-at="del-tt" data-id="${esc(c.id)}">Remove</button>
    </div>`).join("") || `<p class="empty">No classes on ${DAY_NAMES[editDay]}.</p>`;

    return `<div class="at-shell">
      <section class="at-hero">
        <div>
          <h2>📅 Attendance Tracker</h2>
          <p>MMMUT CSE Sem II • Sec C • Batch P2 / T2 • 75% Rule</p>
        </div>
        <div class="at-overall">
          <strong>${overallStr}</strong>
          <span>${stats.totalA}/${stats.totalT} • ${adviceText(stats.totalA, stats.totalT)}</span>
        </div>
      </section>

      <div class="at-bar">
        <span class="muted" style="font-weight:700;">Showing Lecture (L), P2 and T2 classes</span>
        <div class="at-group">
          <label class="muted" style="font-weight:700;">Date: <input type="date" class="inline-select" data-at-date value="${esc(viewDate)}" /></label>
          <button type="button" class="btn btn-ghost" data-at="today">Today</button>
        </div>
      </div>

      ${message ? `<p class="error-msg" role="alert">${esc(message)}</p>` : ""}

      <div class="at-card">
        <h3>
          <span>${DAY_NAMES[dow]} • ${esc(viewDate)}</span>
          <div class="at-group">
            <span class="tag tag-deadline">${todayClasses.length} class${todayClasses.length === 1 ? "" : "es"}</span>
            ${(!isHol && todayClasses.length) ? `<button type="button" class="btn btn-resolve" style="padding:5px 10px;font-size:0.78rem;" data-at="mark-day" data-date="${esc(viewDate)}" data-st="present">Mark whole day Present</button>
            <button type="button" class="btn btn-delete" style="padding:5px 10px;font-size:0.78rem;" data-at="mark-day" data-date="${esc(viewDate)}" data-st="absent">Mark whole day Absent</button>` : ""}
          </div>
        </h3>
        <div class="at-class-list">
          ${isHol ? `<p class="empty">Marked as a holiday. No classes counted.</p>` : (todayClasses.length ? todayClasses.map((c) => {
            const st = marksToday[c.id] || "";
            return `<div class="at-class-row ${st}">
              <div class="at-class-info">
                <strong>${esc(c.code)} — ${esc(subName(c.code))}</strong>
                <span class="at-class-meta">Period ${esc(c.slot)} (${esc(slotTime(c.slot))}) • ${esc(c.group)} • 1 class block</span>
              </div>
              <div class="at-mark-btns">
                <button type="button" class="at-mbtn p ${st === "present" ? "on" : ""}" data-at="mark" data-id="${esc(c.id)}" data-st="present">Present</button>
                <button type="button" class="at-mbtn a ${st === "absent" ? "on" : ""}" data-at="mark" data-id="${esc(c.id)}" data-st="absent">Absent</button>
                <button type="button" class="at-mbtn c ${st === "cancelled" ? "on" : ""}" data-at="mark" data-id="${esc(c.id)}" data-st="cancelled">Cancelled</button>
              </div>
            </div>`;
          }).join("") : `<p class="empty">No classes scheduled on this day.</p>`)}
        </div>
        <div class="at-skip-box">${esc(skipDayEffect(ap, stats, viewDate))}</div>
      </div>

      <div class="at-card">
        <h3><span>Subject Breakdown (75% Target)</span></h3>
        <div class="at-sub-grid">
          ${stats.list.map((s) => {
            const pct = s.total ? (100 * s.attended / s.total) : 0;
            const ok = !s.total || 4 * s.attended >= 3 * s.total;
            return `<div class="at-sub-card">
              <div class="at-sub-head"><strong>${esc(s.code)}</strong><span class="tag ${ok ? "tag-low" : "tag-high"}">${s.total ? pct.toFixed(1) + "%" : "—"}</span></div>
              <div class="muted" style="font-size:0.78rem;">${esc(s.name)}</div>
              <div class="at-prog"><div class="at-prog-fill ${ok ? "" : "low"}" style="width:${Math.min(100, pct)}%;"></div></div>
              <div class="at-advice"><strong>${s.attended}/${s.total}</strong> • ${adviceText(s.attended, s.total)}</div>
            </div>`;
          }).join("")}
        </div>
      </div>

      <div class="at-card">
        <h3><span>Week Plan &amp; Semester Dates</span>${rem ? `<span class="tag tag-deadline">${rem.days} teaching days • ${rem.classes} classes left</span>` : ""}</h3>
        <div class="at-group">
          <label class="ex-field" style="min-width:155px;flex:0;">Semester start date<input type="date" class="inline-select" data-at-semstart value="${esc(ap.semStart || "")}" /></label>
          <label class="ex-field" style="min-width:155px;flex:0;">Semester end date<input type="date" class="inline-select" data-at-semend value="${esc(ap.semEnd || "")}" /></label>
          <label class="ex-field" style="min-width:155px;flex:0;">Add holiday<input type="date" class="inline-select" id="atHolInput" /></label>
          <button type="button" class="btn btn-secondary" data-at="add-hol" style="align-self:flex-end;">+ Holiday</button>
        </div>
        ${ap.holidays.length ? `<div class="at-hol-tags">${ap.holidays.map((h) => `<span class="at-hol-tag">${esc(h)} <button type="button" data-at="rm-hol" data-id="${esc(h)}" aria-label="Remove holiday">×</button></span>`).join("")}</div>` : ""}
        <div class="at-week-grid">${weekDays.join("")}</div>
      </div>

      ${ap.semStart ? `<div class="at-card">
        <h3><span>Unmarked Past Classes</span><span class="tag ${unmarkedDays.length ? "tag-medium" : "tag-low"}">${unmarkedDays.length} day${unmarkedDays.length === 1 ? "" : "s"} pending</span></h3>
        <div class="at-class-list">
          ${unmarkedDays.length ? unmarkedDays.slice(0, 14).map((ud) => `<div class="at-tt-row">
            <span><strong>${ud.day} ${esc(ud.date)}</strong> — ${ud.unmarked.map((c) => esc(c.code)).join(", ")} <span class="muted">(${ud.unmarked.length} unmarked)</span></span>
            <div class="at-group">
              <button type="button" class="btn btn-ghost" data-at="jump-date" data-date="${esc(ud.date)}">Open</button>
              <button type="button" class="btn btn-resolve" style="padding:4px 9px;font-size:0.76rem;" data-at="mark-day" data-date="${esc(ud.date)}" data-st="present">All Present</button>
              <button type="button" class="btn btn-delete" style="padding:4px 9px;font-size:0.76rem;" data-at="mark-day" data-date="${esc(ud.date)}" data-st="absent">All Absent</button>
            </div>
          </div>`).join("") : `<p class="empty">All past classes since ${esc(ap.semStart)} are marked!</p>`}
        </div>
      </div>` : ""}

      <div class="at-card">
        <h3><span>AI Attendance Advisor</span></h3>
        <div class="at-group">
          <button type="button" class="btn btn-primary" data-at="advisor" ${busy ? "disabled" : ""}>${busy ? "Working..." : "🤖 AI advisor"}</button>
          <span class="muted">${stats.totalT ? `Based on ${stats.totalA}/${stats.totalT} marked classes.` : "Mark at least one class first."}</span>
        </div>
        ${aiAdvice ? `<div class="at-ai-box">${esc(aiAdvice)}</div>` : ""}
        <div style="border-top:1px solid var(--border);padding-top:12px;margin-top:4px;display:flex;flex-direction:column;gap:8px;">
          <div class="at-group" style="justify-content:space-between;">
            <strong>Ask AI</strong>
            ${ap.chat.length ? `<button type="button" class="btn btn-ghost" data-at="clear-chat" style="padding:3px 9px;font-size:0.78rem;">Clear</button>` : ""}
          </div>
          <div class="at-group">
            ${["Can I skip Friday?", "Which subject is most at risk?", "How many classes can I miss overall?"].map((q) => `<button type="button" class="chip" data-at="ask-chip" data-q="${esc(q)}">${esc(q)}</button>`).join("")}
          </div>
          ${ap.chat.length ? `<div class="lm-doubt-msgs">${ap.chat.map((m) => `<div class="lm-msg ${m.role === "user" ? "me" : "ai"}">${esc(m.text)}</div>`).join("")}</div>` : ""}
          <form data-at-chat class="input-row">
            <input name="q" type="text" class="inline-select" style="flex:1;" placeholder="Ask e.g. Can I skip Friday?" autocomplete="off" />
            <button type="submit" class="btn btn-secondary" ${busy ? "disabled" : ""}>${busy ? "..." : "Ask"}</button>
          </form>
        </div>
      </div>

      <details class="at-card">
        <summary style="cursor:pointer;font-weight:800;color:var(--text);">✏️ Edit Timetable</summary>
        <div class="at-group" style="margin-top:10px;">
          <select class="inline-select" data-at-editday aria-label="Day">
            ${DAY_NAMES.map((n, i) => `<option value="${i}" ${editDay === i ? "selected" : ""}>${n}</option>`).join("")}
          </select>
          <button type="button" class="btn btn-ghost" data-at="reset-tt">Reset default</button>
        </div>
        <div class="at-class-list" style="margin-top:8px;">${ttRows}</div>
        <form data-at-addtt class="at-group" style="margin-top:8px;">
          <select name="code" class="inline-select">${allCodes().map((c) => `<option value="${c}">${c}</option>`).join("")}</select>
          <input name="slot" class="inline-select" style="width:110px;" placeholder="Slot e.g. 1-2" required />
          <select name="group" class="inline-select"><option value="L">L (All)</option><option value="P2">P2</option><option value="T2">T2</option></select>
          <button type="submit" class="btn btn-secondary">Add class</button>
        </form>
      </details>
    </div>`;
  }

  const box = () => document.querySelector("#studentView .x-view");
  const visible = () => state.currentUser && state.currentUser.role === "student" && currentTab === "attendance";
  function draw() { if (visible() && box()) box().innerHTML = view(); }

  const baseRender = window.render;
  window.render = function () {
    baseRender();
    draw();
  };

  async function askAttendanceQuestion(q) {
    const ap = store();
    if (!q || busy) return;
    ap.chat.push({ role: "user", text: q });
    busy = true; message = ""; saveState(); draw();
    try {
      const stats = computeStats(ap);
      const rem = countRemainingClasses(ap);
      const ttText = [1, 2, 3, 4, 5, 6].map((d) => {
        const list = (ap.timetable[d] || []).filter((c) => c.group === "L" || c.group === "P2" || c.group === "T2");
        return `${DAY_NAMES[d]}: ${list.length ? list.map((c) => `${c.code} (${c.slot} ${c.group})`).join(", ") : "None"}`;
      }).join("\n");
      const subText = stats.list.map((s) => `${s.code} (${s.name}): ${s.attended}/${s.total} (${s.total ? (100 * s.attended / s.total).toFixed(1) + "%" : "no data"}) - ${adviceText(s.attended, s.total)}`).join("\n");
      const out = await askAi(`You are a concise attendance assistant.
Use ONLY the exact data provided below. NEVER invent numbers. If required data is missing (e.g. no classes marked or semester dates not set), say so clearly. Keep your answer short (2-4 lines, plain text).
Today: ${dayKey(new Date())} (${DAY_NAMES[new Date().getDay()]})
Semester start: ${ap.semStart || "Not set"} | Semester end: ${ap.semEnd || "Not set"}
Holidays: ${ap.holidays.length ? ap.holidays.join(", ") : "None set"}
Remaining: ${rem ? `${rem.days} teaching days, ${rem.classes} classes` : "Unknown (end date not set)"}
Overall: ${stats.totalA}/${stats.totalT} (${stats.totalT ? stats.overallPct.toFixed(1) + "%" : "no data"})
Subjects:\n${subText}
Timetable (L, P2, T2):\n${ttText}
Student question: ${q}
Return JSON {"answer": string}`);
      ap.chat.push({ role: "ai", text: out.answer || "No answer received." });
      saveState();
    } catch (err) {
      message = err.message;
    }
    busy = false; draw();
  }

  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-at]");
    if (!b || !visible()) return;
    const ap = store();
    const act = b.dataset.at;
    message = "";

    if (act === "today") { viewDate = dayKey(new Date()); draw(); }
    else if (act === "clear-chat") { ap.chat = []; saveState(); draw(); }
    else if (act === "ask-chip") { askAttendanceQuestion(b.dataset.q); }
    else if (act === "mark") {
      if (!ap.marks[viewDate]) ap.marks[viewDate] = {};
      const id = b.dataset.id, st = b.dataset.st;
      if (ap.marks[viewDate][id] === st) delete ap.marks[viewDate][id];
      else ap.marks[viewDate][id] = st;
      saveState();
      draw();
    } else if (act === "add-hol") {
      const inp = document.getElementById("atHolInput");
      if (inp && inp.value && !ap.holidays.includes(inp.value)) {
        ap.holidays.push(inp.value);
        ap.holidays.sort();
        saveState();
        draw();
      }
    } else if (act === "rm-hol") {
      ap.holidays = ap.holidays.filter((h) => h !== b.dataset.id);
      saveState();
      draw();
    } else if (act === "mark-day") {
      const dk = b.dataset.date || viewDate;
      const st = b.dataset.st;
      if (!ap.marks[dk]) ap.marks[dk] = {};
      classesForDate(ap, dk).forEach((c) => { ap.marks[dk][c.id] = st; });
      saveState();
      draw();
    } else if (act === "jump-date") {
      viewDate = b.dataset.date;
      draw();
    } else if (act === "del-tt") {
      ap.timetable[editDay] = (ap.timetable[editDay] || []).filter((x) => x.id !== b.dataset.id);
      saveState();
      draw();
    } else if (act === "reset-tt") {
      if (confirm("Reset timetable back to default MMMUT CSE Sem II Sec C?")) {
        ap.timetable = cloneTT();
        saveState();
        draw();
      }
    } else if (act === "advisor") {
      const stats = computeStats(ap);
      if (!stats.totalT) {
        aiAdvice = "Nothing is marked yet! Mark your daily Present / Absent classes first, then tap AI advisor for a plan.";
        return draw();
      }
      if (busy) return;
      busy = true; draw();
      try {
        const rem = countRemainingClasses(ap);
        const summary = stats.list.map((s) => `${s.code} (${s.name}): ${s.attended}/${s.total} (${s.total ? (100 * s.attended / s.total).toFixed(1) : "0"}%) - ${adviceText(s.attended, s.total)}`).join("\n");
        const out = await askAi(`You are a concise, friendly college attendance advisor.
Do NOT recalculate any percentages — trust the exact numbers given below.
Give a short, actionable plan in plain text (3 to 5 bullet lines) focusing on subjects below 75% first and safe margins.
Overall: ${stats.totalA}/${stats.totalT} (${stats.totalT ? stats.overallPct.toFixed(1) : "0"}%)
Remaining: ${rem ? `${rem.days} teaching days, ${rem.classes} classes` : "semester end not set"}
Subjects:\n${summary}
Return JSON {"advice": string}`);
        aiAdvice = out.advice || "";
      } catch (err) {
        message = err.message;
      }
      busy = false; draw();
    }
  });

  document.addEventListener("change", (e) => {
    if (!visible()) return;
    const ap = store();
    if (e.target.matches("[data-at-date]")) { viewDate = e.target.value || dayKey(new Date()); draw(); }
    else if (e.target.matches("[data-at-semstart]")) { ap.semStart = e.target.value; saveState(); draw(); }
    else if (e.target.matches("[data-at-semend]")) { ap.semEnd = e.target.value; saveState(); draw(); }
    else if (e.target.matches("[data-at-editday]")) { editDay = Number(e.target.value); draw(); }
  });

  document.addEventListener("submit", (e) => {
    if (!visible()) return;
    if (e.target.matches("[data-at-chat]")) {
      e.preventDefault();
      const q = String(new FormData(e.target).get("q") || "").trim();
      if (q) askAttendanceQuestion(q);
      return;
    }
    if (!e.target.matches("[data-at-addtt]")) return;
    e.preventDefault();
    const ap = store();
    const fd = new FormData(e.target);
    const code = String(fd.get("code") || "").trim().toUpperCase();
    const slot = String(fd.get("slot") || "").trim();
    const group = String(fd.get("group") || "L");
    if (!code || !slot) return;
    if (!ap.timetable[editDay]) ap.timetable[editDay] = [];
    ap.timetable[editDay].push({ id: "c" + Date.now().toString(36), slot, group, code });
    saveState();
    draw();
  });

  window.render();
})();
