const STORAGE_KEY = "campusmate_v1";

const SAMPLE_LEADERBOARD = [
  { name: "Aarav (sample data)", xp: 140 },
  { name: "Diya (sample data)", xp: 90 },
  { name: "Rohan (sample data)", xp: 45 }
];

const state = loadState();
let currentTab = "active";
let lastXp = state.xp;

const form = document.getElementById("inputForm");
const inputEl = document.getElementById("userInput");
const errorEl = document.getElementById("inputError");
const simulateBtn = document.getElementById("simulateBtn");
const clearLogBtn = document.getElementById("clearLogBtn");

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved) {
      (saved.notices || []).forEach((n) => (n.tasks || []).forEach((t) => {
        if (t.done && t.awarded === undefined) t.awarded = true;
      }));
      return saved;
    }
  } catch (_) {}
  return { day: 0, xp: 0, complaints: [], notices: [], logs: [] };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function esc(str) {
  return String(str).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}

function addLog(step, detail, reason) {
  const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  state.logs.unshift({ time, step, detail, reason });
}

/*
 * SINGLE ROUTING FUNCTION
 * Replace this function with an AI / LLM call later to upgrade CampusMate.
 */
function routeInput(rawText) {
  const text = rawText.trim();
  const lower = text.toLowerCase();

  const noticePattern = /\b(submit|by|before|deadline|due|exam|fee|pay|assignment|notice|meeting|register|lab file|project)\b/i;
  const complaintPattern = /\b(spark|sparking|broken|not working|leak|leaking|fan|light|ac|wifi|wi-fi|internet|dirty|trash|mess|food|water|pipe|tap|toilet|switch|socket|power|door|lock|bench|chair|smell|cold|hot|slow)\b/i;

  const isNotice = noticePattern.test(lower) && !/\b(sparking|leak|leaking|broken|not working)\b/i.test(lower);
  const isComplaint = !isNotice || complaintPattern.test(lower);

  if (isNotice && (!complaintPattern.test(lower) || /\b(submit|pay|exam|deadline|fee|assignment)\b/i.test(lower))) {
    const deadlineMatch = text.match(
      /\b(?:by|before|due|on|until)\s+(\d{1,2}\s+[A-Za-z]+(?:\s+\d{4})?|[A-Za-z]+\s+\d{1,2}(?:,?\s+\d{4})?|\d{1,2}[\/-]\d{1,2}(?:[\/-]\d{2,4})?|tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday)/i
    );
    const deadline = deadlineMatch ? deadlineMatch[1].trim() : "No deadline found";

    let cleaned = deadlineMatch ? text.replace(deadlineMatch[0], " ") : text;
    cleaned = cleaned.replace(/\s+/g, " ").trim();

    const tasks = cleaned
      .split(/\s*(?:\band\b|,|;|&)\s*/i)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => t.charAt(0).toUpperCase() + t.slice(1));

    return {
      type: "notice",
      deadline,
      tasks: tasks.length ? tasks : [text],
      steps: [
        { step: "Classify", detail: "Notice", reason: "Matched notice/deadline keywords." },
        { step: "Extract deadline", detail: deadline, reason: deadlineMatch ? "Found date phrase after 'by/before/due'." : "No explicit date found." },
        { step: "Split tasks", detail: `${tasks.length || 1} task(s)`, reason: "Split sentence on 'and' / punctuation." }
      ]
    };
  }

  const deptRules = [
    { dept: "Electrical", re: /\b(fan|light|bulb|switch|socket|wire|power|spark|sparking|ac|heater|short circuit)\b/i },
    { dept: "Plumbing", re: /\b(water|pipe|tap|leak|leaking|sink|flush|toilet|drain|shower)\b/i },
    { dept: "IT", re: /\b(wifi|wi-fi|internet|network|lan|router|projector|pc|computer|printer|portal)\b/i },
    { dept: "Cleaning", re: /\b(dirty|clean|trash|garbage|sweep|mop|washroom|dust|smell|insect)\b/i },
    { dept: "Mess", re: /\b(mess|food|meal|breakfast|lunch|dinner|plate|hygiene|canteen)\b/i }
  ];
  const deptMatch = deptRules.find((r) => r.re.test(lower));
  const department = deptMatch ? deptMatch.dept : "General";

  let priority = "Low";
  let priorityReason = "Standard issue with no urgent hazard words.";
  if (/\b(spark|sparking|fire|smoke|shock|short circuit|flood|burst|no power|urgent|emergency)\b/i.test(lower)) {
    priority = "High";
    priorityReason = "Safety or urgent hazard keyword detected.";
  } else if (/\b(broken|not working|leak|leaking|no water|wifi|wi-fi|internet|ac|outage|blocked)\b/i.test(lower)) {
    priority = "Medium";
    priorityReason = "Service disruption keyword detected.";
  }

  const placeMatch = text.match(/\b((?:room|hostel|block|floor|lab|hall|wing|mess|washroom|corridor)\s+[A-Za-z0-9-]+(?:\s+(?:hostel|block|floor|wing)\s+[A-Za-z0-9-]+)?)/i);
  const place = placeMatch ? placeMatch[1].trim() : "Unspecified location";
  const placeKey = place.toLowerCase().replace(/\s+/g, " ");

  const problemWord = (lower.match(deptMatch ? deptMatch.re : /\b[a-z]{4,}\b/) || ["issue"])[0];
  const problemKey = `${department}:${problemWord}`.toLowerCase();

  return {
    type: "complaint",
    department,
    priority,
    place,
    problemKey,
    placeKey,
    steps: [
      { step: "Classify", detail: "Complaint", reason: isComplaint ? "Matched issue/problem keywords or defaulted to complaint." : "Defaulted to complaint." },
      { step: "Department", detail: department, reason: deptMatch ? `Matched ${department} keyword.` : "No specific department keyword; assigned General." },
      { step: "Priority", detail: priority, reason: priorityReason },
      { step: "Location", detail: place, reason: placeMatch ? "Extracted location phrase from input." : "No room/hostel/block mentioned." }
    ]
  };
}

function handleSubmit(e) {
  e.preventDefault();
  const raw = inputEl.value.trim();
  if (!raw) {
    errorEl.textContent = "Please type a complaint or notice first.";
    inputEl.focus();
    return;
  }
  errorEl.textContent = "";

  const result = routeInput(raw);
  result.steps.forEach((s) => addLog(s.step, s.detail, s.reason));

  if (result.type === "complaint") {
    const existing = state.complaints.find(
      (c) => c.status === "open" && c.problemKey === result.problemKey && c.placeKey === result.placeKey
    );
    if (existing) {
      existing.reports += 1;
      const rank = { Low: 1, Medium: 2, High: 3 };
      if (rank[result.priority] > rank[existing.priority]) existing.priority = result.priority;
      state.xp += 5;
      addLog("Duplicate merge", `Merged into "${existing.text}" (Reports: ${existing.reports})`, "Same problem and same location already open. +5 XP.");
    } else {
      state.complaints.unshift({
        id: Date.now().toString(),
        text: raw,
        department: result.department,
        priority: result.priority,
        place: result.place,
        problemKey: result.problemKey,
        placeKey: result.placeKey,
        reports: 1,
        status: "open",
        escalated: false,
        createdDay: state.day
      });
      state.xp += 10;
      addLog("Action", "Complaint created", "New complaint saved. +10 XP.");
    }
  } else {
    state.notices.unshift({
      id: Date.now().toString(),
      text: raw,
      deadline: result.deadline,
      tasks: result.tasks.map((t) => ({ text: t, done: false })),
      createdDay: state.day
    });
    state.xp += 10;
    addLog("Action", `Notice added (${result.tasks.length} tasks)`, "Checklist created with deadline. +10 XP.");
  }

  inputEl.value = "";
  saveState();
  render();
}

function simulateTwoDays() {
  state.day += 2;
  let changed = 0;
  state.complaints.forEach((c) => {
    if (c.status !== "open") return;
    changed += 1;
    if (c.priority === "Low") {
      c.priority = "Medium";
      addLog("Escalation (Day " + state.day + ")", c.text, "Unresolved for 2 days: Low -> Medium.");
    } else if (c.priority === "Medium") {
      c.priority = "High";
      addLog("Escalation (Day " + state.day + ")", c.text, "Unresolved for 2 days: Medium -> High.");
    } else {
      c.escalated = true;
      addLog("Escalation (Day " + state.day + ")", c.text, "Already High priority & unresolved: flagged as Escalated.");
    }
  });
  if (!changed) {
    addLog("Simulate 2 days", `Moved to Day ${state.day}`, "No open complaints to escalate.");
  }
  saveState();
  render();
}

function resolveComplaint(id) {
  const c = state.complaints.find((x) => x.id === id);
  if (!c || c.status === "resolved") return;
  c.status = "resolved";
  c.completedAt = Date.now();
  addLog("Resolved", c.text, "Marked resolved by staff (no XP).");
  saveState();
  render();
}

function toggleTask(noticeId, idx) {
  const n = state.notices.find((x) => x.id === noticeId);
  if (!n || !n.tasks[idx]) return;
  const task = n.tasks[idx];
  task.done = !task.done;
  if (task.done && !task.awarded) {
    task.awarded = true;
    task.completedAt = Date.now();
    state.xp += 10;
    addLog("Task update", task.text, "Checked off and moved to Completed. +10 XP.");
  } else if (task.done) {
    task.completedAt = Date.now();
    addLog("Task update", task.text, "Moved to Completed (XP already awarded).");
  } else {
    task.completedAt = null;
    addLog("Task update", task.text, "Unchecked and moved back to Active.");
  }
  saveState();
  render();
}

function getBadges() {
  const resolvedCount = state.complaints.filter((c) => c.status === "resolved").length;
  const doneTasks = state.notices.reduce((sum, n) => sum + n.tasks.filter((t) => t.done).length, 0);
  return [
    { name: "First Step", earned: state.xp >= 10 },
    { name: "Reporter", earned: state.complaints.length > 0 },
    { name: "Organizer", earned: state.notices.length > 0 || doneTasks > 0 },
    { name: "Problem Solver", earned: resolvedCount > 0 },
    { name: "Campus Hero", earned: state.xp >= 100 }
  ];
}

function formatCompletedTime(ts) {
  if (!ts) return "Earlier";
  const d = new Date(ts);
  const date = d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
  return `${date}, ${time}`;
}

function showXpPopup(delta) {
  const pop = document.getElementById("xpPopup");
  if (!pop || delta <= 0) return;
  pop.textContent = `+${delta} XP`;
  pop.classList.remove("show");
  void pop.offsetWidth;
  pop.classList.add("show");
}

function render() {
  document.querySelectorAll("[data-tab]").forEach((btn) => {
    const active = btn.dataset.tab === currentTab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });

  const isCompleted = currentTab === "completed";
  document.getElementById("dayCount").textContent = state.day;
  document.getElementById("xpCount").textContent = state.xp;
  const pct = state.xp === 0 ? 0 : (state.xp % 100 === 0 ? 100 : state.xp % 100);
  document.getElementById("xpFill").style.width = `${pct}%`;
  if (state.xp > lastXp) showXpPopup(state.xp - lastXp);
  lastXp = state.xp;
  document.getElementById("activeView").hidden = isCompleted;
  document.getElementById("completedView").hidden = !isCompleted;

  if (isCompleted) {
    const items = [];
    state.complaints.forEach((c) => {
      if (c.status === "resolved") items.push({ title: c.text, type: "Complaint", at: c.completedAt || 0 });
    });
    state.notices.forEach((n) => {
      n.tasks.forEach((t) => {
        if (t.done) items.push({ title: t.text, type: "Task", at: t.completedAt || 0 });
      });
    });
    items.sort((a, b) => b.at - a.at);
    document.getElementById("completedList").innerHTML = items.length ? items.map((it) => `
      <li class="completed-row">
        <span class="completed-tick" aria-hidden="true">✓</span>
        <span>${esc(it.title)}</span>
        <span class="completed-sep">|</span>
        <span class="completed-meta">${esc(it.type)}</span>
        <span class="completed-sep">|</span>
        <span class="completed-meta">${esc(formatCompletedTime(it.at))}</span>
      </li>`).join("") : `<li class="empty">Nothing completed yet</li>`;
    return;
  }

  const visibleComplaints = state.complaints.filter((c) => c.status === "open");
  const visibleNotices = state.notices
    .map((n) => ({
      ...n,
      visibleTasks: n.tasks.map((t, i) => ({ ...t, i })).filter((t) => !t.done)
    }))
    .filter((n) => n.visibleTasks.length > 0);

  document.getElementById("dayCount").textContent = state.day;
  document.getElementById("xpCount").textContent = state.xp;
  document.getElementById("complaintCount").textContent = visibleComplaints.length;
  document.getElementById("noticeCount").textContent = visibleNotices.length;

  const cList = document.getElementById("complaintsList");
  cList.innerHTML = visibleComplaints.length ? visibleComplaints.map((c) => {
    const pClass = `tag-${c.priority.toLowerCase()}`;
    return `
      <div class="item">
        <p class="item-title">${esc(c.text)}</p>
        <div class="item-meta">
          <span class="tag">${esc(c.department)}</span>
          <span class="tag ${pClass}">${esc(c.priority)}</span>
          <span class="tag">${esc(c.place)}</span>
          ${c.escalated ? `<span class="tag tag-escalated">Escalated</span>` : ""}
        </div>
        <div class="item-actions">
          <span class="report-count">Reports: ${c.reports}</span>
          <button type="button" class="btn btn-resolve" data-resolve="${esc(c.id)}">Staff: Resolve</button>
        </div>
      </div>`;
  }).join("") : `<p class="empty">No active complaints.</p>`;

  const nList = document.getElementById("noticesList");
  nList.innerHTML = visibleNotices.length ? visibleNotices.map((n) => `
    <div class="item">
      <div class="item-meta">
        <span class="tag tag-deadline">Deadline: ${esc(n.deadline)}</span>
      </div>
      <ul class="task-list">
        ${n.visibleTasks.map((t) => `
          <li>
            <label>
              <input type="checkbox" data-notice="${esc(n.id)}" data-idx="${t.i}" />
              <span>${esc(t.text)}</span>
            </label>
          </li>`).join("")}
      </ul>
    </div>`).join("") : `<p class="empty">No active notices or tasks.</p>`;

  const logEl = document.getElementById("agentLog");
  logEl.innerHTML = state.logs.length ? state.logs.map((l) => `
    <div class="log-entry">
      <strong>[${esc(l.time)}] ${esc(l.step)}:</strong> ${esc(l.detail)}
      <span class="log-reason">${esc(l.reason)}</span>
    </div>`).join("") : `<p class="empty">Agent decisions will appear here.</p>`;

  document.getElementById("badgesList").innerHTML = getBadges().map((b) =>
    `<span class="badge ${b.earned ? "earned" : ""}">${b.earned ? "★ " : ""}${esc(b.name)}</span>`
  ).join("");

  const board = [...SAMPLE_LEADERBOARD, { name: "You", xp: state.xp, me: true }]
    .sort((a, b) => b.xp - a.xp);
  document.getElementById("leaderboardList").innerHTML = board.map((u, i) => `
    <li class="${u.me ? "me" : ""}">
      <span>#${i + 1} ${esc(u.name)}</span>
      <span>${u.xp} XP</span>
    </li>`).join("");
}

form.addEventListener("submit", handleSubmit);
simulateBtn.addEventListener("click", simulateTwoDays);
clearLogBtn.addEventListener("click", () => {
  state.logs = [];
  saveState();
  render();
});

document.addEventListener("click", (e) => {
  const tab = e.target.closest("[data-tab]");
  if (tab) {
    currentTab = tab.dataset.tab;
    render();
    return;
  }
  const chip = e.target.closest("[data-example]");
  if (chip) {
    inputEl.value = chip.dataset.example;
    inputEl.focus();
    errorEl.textContent = "";
    return;
  }
  const resBtn = e.target.closest("[data-resolve]");
  if (resBtn) resolveComplaint(resBtn.dataset.resolve);
});

document.addEventListener("change", (e) => {
  if (e.target.matches("[data-notice]")) {
    toggleTask(e.target.dataset.notice, Number(e.target.dataset.idx));
  }
});

render();
