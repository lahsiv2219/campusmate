/* RoomRadar, SkillSwap, ExamRescue, LabMate and Attendance.
   Self-contained: adds its own tabs and screens on top of app.js. Rule-based, no XP. */
(function () {
  const STUDENT_TABS = { attendance: "Attendance", rooms: "RoomRadar", skills: "SkillSwap", exams: "ExamRescue", labs: "LabMate" };
  const STAFF_TABS = {};
  const ADMIN_TABS = {};
  let roomSearch = "";

  // ---------- data ----------
  function data() {
    if (!state.extra) state.extra = {};
    const x = state.extra;
    ["rooms", "skills", "requests", "exams", "labs"].forEach((k) => { if (!x[k]) x[k] = []; });
    if (!x.students) x.students = {};
    return x;
  }
  function mine() {
    const x = data(), me = state.currentUser.username;
    if (!x.students[me]) x.students[me] = { hours: 3, examTicks: {}, labDone: {}, attendance: [] };
    return x.students[me];
  }
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function dayKey(d) {
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  const today = () => dayKey(new Date());
  const niceDate = (k) => new Date(k + "T00:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  const empty = (t) => `<p class="empty">${t}</p>`;
  const form = (name, fields, button) =>
    `<form data-xform="${name}" class="x-form" novalidate>${fields}<button type="submit" class="btn btn-secondary">${button}</button><span class="error-msg" role="alert"></span></form>`;
  const input = (name, hint, type = "text", extra = "") =>
    `<input class="inline-select" name="${name}" type="${type}" placeholder="${hint}" aria-label="${hint}" ${extra} />`;
  const btn = (action, id, label, cls = "btn-secondary") =>
    `<button type="button" class="btn ${cls}" data-x="${action}" data-id="${esc(id)}">${label}</button>`;

  // ---------- Attendance ----------
  function attendanceAdvice(a, t) {
    if (!t) return "No classes yet.";
    if (4 * a >= 3 * t) return `You can miss ${Math.floor((4 * a - 3 * t) / 3)} more class(es) and stay at 75%.`;
    return `Attend the next ${3 * t - 4 * a} class(es) in a row to reach 75%.`;
  }
  function attendanceView() {
    const list = mine().attendance.map((s) => {
      const pct = s.total ? (100 * s.attended / s.total).toFixed(1) : "0.0";
      const ok = 4 * s.attended >= 3 * s.total;
      return `<div class="item">
        <div class="item-actions"><p class="item-title">${esc(s.name)}</p><span class="tag ${ok ? "tag-low" : "tag-high"}">${pct}%</span></div>
        <span class="report-count">${s.attended} of ${s.total} classes. ${attendanceAdvice(s.attended, s.total)}</span>
        <div class="admin-controls">${btn("present", s.id, "+ Present")}${btn("absent", s.id, "+ Absent", "btn-working")}${btn("delSubject", s.id, "Delete", "btn-delete")}</div>
      </div>`;
    }).join("");
    return form("attendance", input("name", "Subject") + input("attended", "Classes attended", "number", 'min="0"') + input("total", "Total classes", "number", 'min="0"'), "Add subject") +
      `<div class="list">${list || empty("Add a subject to check your 75% rule.")}</div>`;
  }

  // ---------- RoomRadar ----------
  function roomRows(role) {
    let rooms = data().rooms;
    if (role === "student") rooms = rooms.filter((r) => r.free && r.name.toLowerCase().includes(roomSearch.toLowerCase()));
    return rooms.map((r) => `<div class="item"><div class="item-actions">
        <p class="item-title">${esc(r.name)}</p>
        <div class="admin-controls"><span class="tag ${r.free ? "tag-low" : "tag-high"}">${r.free ? "Free" : "Occupied"}</span>
        ${role !== "student" ? btn("toggleRoom", r.id, r.free ? "Mark occupied" : "Mark free") : ""}
        ${role === "admin" ? btn("delRoom", r.id, "Delete", "btn-delete") : ""}</div>
      </div></div>`).join("") || empty(role === "student" ? "No free rooms found." : "No rooms added yet.");
  }
  function roomsView(role) {
    const top = role === "admin" ? form("room", input("name", "Room name, e.g. LH-101"), "Add room")
      : role === "student" ? `<div class="x-form">${input("roomSearch", "Search free rooms", "text", `value="${esc(roomSearch)}" data-room-search`)}</div>` : "";
    return `${top}<div class="list" data-room-list>${roomRows(role)}</div>`;
  }

  // ---------- SkillSwap ----------
  function skillsView(role) {
    const x = data(), me = state.currentUser.username;
    const post = (p, action) => `<div class="item"><div class="item-actions">
        <span><strong>${esc(p.user)}</strong> ${p.kind === "teach" ? "can teach" : "wants to learn"} <strong>${esc(p.skill)}</strong></span>
        <div class="admin-controls">${action}</div></div></div>`;
    if (role === "admin") {
      return `<div class="list">${x.skills.map((p) => post(p, btn("delSkill", p.id, "Delete", "btn-delete"))).join("") || empty("No posts yet.")}</div>`;
    }
    const myPosts = x.skills.filter((p) => p.user === me);
    const others = x.skills.filter((p) => p.user !== me);
    const isMatch = (p) => myPosts.some((m) => m.kind !== p.kind && m.skill.toLowerCase() === p.skill.toLowerCase());
    const sorted = [...others].sort((a, b) => isMatch(b) - isMatch(a));
    const asked = (p) => x.requests.find((r) => r.postId === p.id && r.from === me);
    const otherRows = sorted.map((p) => {
      const r = asked(p);
      return post(p, `${isMatch(p) ? '<span class="tag tag-low">Match</span>' : ""}${r ? `<span class="tag tag-deadline">${r.status}</span>` : btn("request", p.id, "Send request")}`);
    }).join("");
    const incoming = x.requests.filter((r) => r.to === me).map((r) => `<div class="item"><div class="item-actions">
        <span><strong>${esc(r.from)}</strong> sent a request about <strong>${esc(r.skill)}</strong></span>
        <div class="admin-controls">${r.status === "Pending" ? btn("accept", r.id, "Accept", "btn-resolve") + btn("reject", r.id, "Reject", "btn-delete") : `<span class="tag tag-deadline">${r.status}</span>`}</div></div></div>`).join("");
    return form("skill", `<select class="inline-select" name="kind" aria-label="Type"><option value="teach">I can teach</option><option value="learn">I want to learn</option></select>` + input("skill", "Skill, e.g. Python"), "Post") +
      `<h3 class="mini-title">Other students</h3><div class="list">${otherRows || empty("No posts from others yet.")}</div>
       <h3 class="mini-title">Requests for you</h3><div class="list">${incoming || empty("No requests yet.")}</div>
       <h3 class="mini-title">My posts</h3><div class="list">${myPosts.map((p) => post(p, btn("delSkill", p.id, "Delete", "btn-delete"))).join("") || empty("You have not posted yet.")}</div>`;
  }

  // ---------- ExamRescue ----------
  function studyPlan(exams, hours) {
    const upcoming = exams.filter((e) => e.date > today()).sort((a, b) => a.date.localeCompare(b.date));
    const plan = [], given = {};
    const d = new Date();
    for (let i = 0; i < 14 && upcoming.length; i++, d.setDate(d.getDate() + 1)) {
      const key = dayKey(d);
      const left = upcoming.filter((e) => e.date > key);
      if (!left.length) break;
      const slots = [];
      for (let h = 0; h < hours; h++) {
        // Nearer exams get more hours: pick the subject with the lowest (hours given x days left).
        const score = (e) => ((given[e.id] || 0) + 1) * Math.round((new Date(e.date + "T00:00:00") - new Date(key + "T00:00:00")) / 86400000);
        const pick = left.reduce((best, e) => (score(e) < score(best) ? e : best));
        given[pick.id] = (given[pick.id] || 0) + 1;
        slots.push(pick);
      }
      plan.push({ key, slots });
    }
    return plan;
  }
  function examsView(role) {
    const x = data();
    const list = [...x.exams].sort((a, b) => a.date.localeCompare(b.date)).map((e) => `<div class="item"><div class="item-actions">
        <p class="item-title">${esc(e.subject)}</p>
        <div class="admin-controls"><span class="tag tag-deadline">${niceDate(e.date)}</span>${role !== "student" ? btn("delExam", e.id, "Delete", "btn-delete") : ""}</div>
      </div></div>`).join("") || empty("No exam dates posted yet.");
    if (role !== "student") {
      return form("exam", input("subject", "Subject") + input("date", "Exam date", "date", `min="${today()}"`), "Post exam") + `<div class="list">${list}</div>`;
    }
    const s = mine();
    const days = studyPlan(x.exams, s.hours).map((day) => `<div class="item"><p class="item-title">${niceDate(day.key)}</p><ul class="task-list">
        ${day.slots.map((e, n) => {
          const k = `${day.key}|${e.id}|${n}`;
          return `<li><label><input type="checkbox" data-tick="examTicks" data-id="${esc(k)}" ${s.examTicks[k] ? "checked" : ""} /><span>Hour ${n + 1}: ${esc(e.subject)}</span></label></li>`;
        }).join("")}</ul></div>`).join("");
    return `<div class="list">${list}</div>` +
      form("hours", input("hours", "Study hours per day (1-10)", "number", `min="1" max="10" value="${s.hours}"`), "Make plan") +
      `<div class="list">${days || empty("Your plan appears once an upcoming exam is posted.")}</div>`;
  }

  // ---------- LabMate ----------
  function labsView(role) {
    const x = data();
    const done = role === "student" ? mine().labDone : {};
    const list = [...x.labs].sort((a, b) => a.due.localeCompare(b.due)).map((l) => {
      const late = !done[l.id] && l.due < today();
      const count = Object.values(x.students).filter((s) => s.labDone[l.id]).length;
      return `<div class="item">
        <div class="item-actions"><p class="item-title">${esc(l.title)}</p><span class="tag ${late ? "tag-high" : "tag-deadline"}">${late ? "Overdue: " : "Due: "}${niceDate(l.due)}</span></div>
        ${l.viva.length ? `<details><summary>Viva questions (${l.viva.length})</summary><ul>${l.viva.map((q) => `<li>${esc(q)}</li>`).join("")}</ul></details>` : ""}
        ${role === "student"
          ? `<ul class="task-list"><li><label><input type="checkbox" data-tick="labDone" data-id="${esc(l.id)}" ${done[l.id] ? "checked" : ""} /><span>Done</span></label></li></ul>`
          : `<div class="item-actions"><span class="report-count">Completed by ${count} student(s)</span>${btn("delLab", l.id, "Delete", "btn-delete")}</div>`}
      </div>`;
    }).join("") || empty("No practicals posted yet.");
    const top = role === "student" ? "" : form("lab", input("title", "Practical title") + input("due", "Due date", "date") +
      `<textarea class="inline-select" name="viva" rows="3" placeholder="Viva questions, one per line" aria-label="Viva questions"></textarea>`, "Post practical");
    return `${top}<div class="list">${list}</div>`;
  }

  const VIEWS = { attendance: attendanceView, rooms: roomsView, skills: skillsView, exams: examsView, labs: labsView };

  // ---------- screens and tabs ----------
  function setup(rootId, attr, tabs) {
    const root = document.getElementById(rootId);
    const bar = root && root.querySelector(".tabs");
    if (!bar) return;
    Object.entries(tabs).forEach(([key, label]) => {
      bar.insertAdjacentHTML("beforeend", `<button type="button" class="tab" ${attr}="${key}">${label}</button>`);
    });
    root.insertAdjacentHTML("beforeend", `<section class="card x-view" hidden></section>`);
  }
  setup("studentView", "data-tab", STUDENT_TABS);
  setup("staffView", "data-staff-tab", STAFF_TABS);
  setup("adminView", "data-admin-tab", ADMIN_TABS);

  const studentBar = document.querySelector("#studentView .tabs");
  if (studentBar) {
    ["active", "mess", "attendance", "rooms", "skills", "exams", "labs", "rewards", "records", "completed"].forEach((k) => {
      const btn = studentBar.querySelector(`[data-tab="${k}"]`);
      if (btn) studentBar.appendChild(btn);
    });
  }

  const coming = document.querySelector(".coming-section");
  if (coming) coming.remove();

  document.head.insertAdjacentHTML("beforeend", `<style>
    .tabs{flex-wrap:wrap;border-radius:22px}
    .x-view{margin-bottom:18px}
    .x-form{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:14px}
    .x-form .inline-select{flex:1;min-width:160px;padding:9px 12px}
    .x-form .error-msg{margin:0}
    body.dark .x-view .mini-title{color:var(--text)}
  </style>`);

  function renderExtra() {
    document.querySelectorAll(".x-view").forEach((el) => { el.hidden = true; });
    const user = state.currentUser;
    if (!user) return;
    if (user.role === "staff" && !STAFF_TABS[staffTab] && staffTab !== "mess") staffTab = "main";
    if (user.role === "admin" && !ADMIN_TABS[adminTab] && adminTab !== "mess") adminTab = "main";
    const cfg = {
      student: ["studentView", currentTab, STUDENT_TABS],
      staff: ["staffView", staffTab, STAFF_TABS],
      admin: ["adminView", adminTab, ADMIN_TABS]
    }[user.role];
    if (!cfg) return;
    const [rootId, tab, tabs] = cfg;
    const view = document.querySelector(`#${rootId} .x-view`);
    if (!view) return;
    const show = !!tabs[tab] && !(user.role === "staff" && !user.department);
    view.hidden = !show;
    if (!show) return;
    if (user.role === "student") document.getElementById("activeView").hidden = true;
    view.innerHTML = `<h2 class="completed-title">${tabs[tab]}</h2>${VIEWS[tab](user.role)}`;
  }

  const baseRender = window.render;
  window.render = function () { baseRender(); renderExtra(); };

  const refresh = () => { saveState(); window.render(); };

  // ---------- actions ----------
  document.addEventListener("submit", (e) => {
    const f = e.target.closest("[data-xform]");
    if (!f) return;
    e.preventDefault();
    const v = Object.fromEntries([...new FormData(f)].map(([k, val]) => [k, String(val).trim()]));
    const fail = (msg) => { f.querySelector(".error-msg").textContent = msg; };
    const x = data(), type = f.dataset.xform;
    if (type === "attendance") {
      const a = Number(v.attended), t = Number(v.total);
      if (!v.name || v.attended === "" || v.total === "") return fail("Fill all three boxes.");
      if (!Number.isInteger(a) || !Number.isInteger(t) || a < 0 || t < 0) return fail("Use whole numbers, 0 or more.");
      if (a > t) return fail("Attended cannot be more than total.");
      mine().attendance.push({ id: newId(), name: v.name, attended: a, total: t });
    } else if (type === "room") {
      if (!v.name) return fail("Type a room name.");
      if (x.rooms.some((r) => r.name.toLowerCase() === v.name.toLowerCase())) return fail("Room already added.");
      x.rooms.push({ id: newId(), name: v.name, free: true });
    } else if (type === "skill") {
      if (!v.skill) return fail("Type a skill.");
      x.skills.unshift({ id: newId(), user: state.currentUser.username, kind: v.kind, skill: v.skill });
    } else if (type === "exam") {
      if (!v.subject || !v.date) return fail("Add subject and date.");
      if (v.date < today()) return fail("Date cannot be in the past.");
      x.exams.push({ id: newId(), subject: v.subject, date: v.date });
    } else if (type === "hours") {
      const h = Number(v.hours);
      if (!Number.isInteger(h) || h < 1 || h > 10) return fail("Enter 1 to 10.");
      mine().hours = h;
      mine().examTicks = {};
    } else if (type === "lab") {
      if (!v.title || !v.due) return fail("Add title and due date.");
      x.labs.push({ id: newId(), title: v.title, due: v.due, viva: v.viva.split("\n").map((q) => q.trim()).filter(Boolean) });
    }
    refresh();
  });

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-x]");
    if (!b) return;
    const x = data(), id = b.dataset.id, action = b.dataset.x;
    const find = (list) => list.find((i) => i.id === id);
    const without = (list) => list.filter((i) => i.id !== id);
    if (action === "present" || action === "absent") {
      const s = find(mine().attendance);
      if (!s) return;
      s.total += 1;
      if (action === "present") s.attended += 1;
    } else if (action === "delSubject") mine().attendance = without(mine().attendance);
    else if (action === "toggleRoom") { const r = find(x.rooms); if (r) r.free = !r.free; }
    else if (action === "delRoom") x.rooms = without(x.rooms);
    else if (action === "delSkill") { x.skills = without(x.skills); x.requests = x.requests.filter((r) => r.postId !== id); }
    else if (action === "request") {
      const p = find(x.skills);
      if (p) x.requests.unshift({ id: newId(), postId: p.id, skill: p.skill, from: state.currentUser.username, to: p.user, status: "Pending" });
    } else if (action === "accept" || action === "reject") {
      const r = find(x.requests);
      if (r) r.status = action === "accept" ? "Accepted" : "Rejected";
    } else if (action === "delExam") x.exams = without(x.exams);
    else if (action === "delLab") x.labs = without(x.labs);
    refresh();
  });

  document.addEventListener("change", (e) => {
    const t = e.target.closest("[data-tick]");
    if (!t) return;
    mine()[t.dataset.tick][t.dataset.id] = t.checked;
    saveState();
  });

  document.addEventListener("input", (e) => {
    if (!e.target.matches("[data-room-search]")) return;
    roomSearch = e.target.value;
    document.querySelector("#studentView [data-room-list]").innerHTML = roomRows("student");
  });

  window.render();
})();
