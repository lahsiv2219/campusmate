/* SkillSwap for students: Profile, AI Matches, Sessions, Lesson Plan, 5-Q Quiz, Rating & Teacher XP.
   Replaces only the student SkillSwap tab; Admin moderation and old posts stay intact. */
(function () {
  const XP_REWARD = 30;
  const DAILY_TEACHER_CAP = 2;

  let activeSessionId = null;
  let aiMatches = null;
  let editingProfile = false;
  let busy = false;
  let busyLabel = "";
  let message = "";

  function ensureStore() {
    if (!state.extra) state.extra = {};
    const x = state.extra;
    if (!Array.isArray(x.skills)) x.skills = [];
    if (!Array.isArray(x.requests)) x.requests = [];
    if (!x.ssProfiles) x.ssProfiles = {};
    if (!Array.isArray(x.ssSessions)) x.ssSessions = [];
    if (!Array.isArray(x.ssAwards)) x.ssAwards = []; // { pairKey, teacher, date }
    return x;
  }

  function myProfile(x) {
    const me = state.currentUser.username;
    if (!x.ssProfiles[me]) x.ssProfiles[me] = { teach: "", learn: "", level: "Beginner", freeTime: "", phone: "", email: "", otherContact: "", shareContact: false, saved: false };
    const p = x.ssProfiles[me];
    if (p.phone === undefined) p.phone = "";
    if (p.email === undefined) p.email = "";
    if (p.otherContact === undefined) p.otherContact = "";
    if (p.shareContact === undefined) p.shareContact = false;
    return p;
  }
  function contactBlockHtml(x, username) {
    const p = x.ssProfiles[username];
    if (!p || !p.shareContact) return `<span class="muted">Not shared</span>`;
    const parts = [];
    if (p.phone) parts.push(`Phone: ${esc(p.phone)}`);
    if (p.email) parts.push(`Email: ${esc(p.email)}`);
    if (p.otherContact) parts.push(`Other: ${esc(p.otherContact)}`);
    return parts.length ? parts.join(" • ") : `<span class="muted">No contact details added</span>`;
  }

  function teacherStats(x, username) {
    const taught = x.ssSessions.filter((s) => s.teacher === username && s.teacherDone && s.learnerDone);
    const rated = taught.filter((s) => Number(s.rating) >= 1 && Number(s.rating) <= 5);
    const avg = rated.length ? (rated.reduce((sum, s) => sum + Number(s.rating), 0) / rated.length).toFixed(1) : "—";
    return { count: taught.length, avg, ratedCount: rated.length };
  }

  const isHttpsLink = (url) => {
    const u = String(url || "").trim();
    if (!u) return true;
    try { return new URL(u).protocol === "https:"; } catch (_) { return false; }
  };

  async function askAi(prompt) {
    if (location.protocol === "file:") throw new Error("Run node server.js and open http://localhost:3000");
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, files: [] })
    });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || "AI error");
    return out;
  }

  function maybeAwardTeacherXp(x, ses) {
    if (ses.xpAwarded) return;
    if (!ses.learnerDone || !ses.teacherDone) return;
    if (ses.teacher === ses.learner) return;
    if (typeof ses.quizScore !== "number" || ses.quizScore < 3) return;
    const pairKey = [ses.teacher, ses.learner].sort().join("|").toLowerCase() + "|" + String(ses.skill || "").trim().toLowerCase();
    if (x.ssAwards.some((a) => a.pairKey === pairKey)) return;
    const today = new Date().toDateString();
    const todayCount = x.ssAwards.filter((a) => a.teacher === ses.teacher && a.date === today).length;
    if (todayCount >= DAILY_TEACHER_CAP) return;

    x.ssAwards.push({ pairKey, teacher: ses.teacher, date: today });
    ses.xpAwarded = true;
    addXp(ses.teacher, XP_REWARD, `SkillSwap taught ${ses.skill} to ${ses.learner}`);
    addLog("SkillSwap XP", `${ses.teacher} +${XP_REWARD} XP`, `Taught ${ses.skill} (${ses.quizScore}/5 quiz, confirmed).`);
  }

  function sessionHtml(x, ses) {
    const me = state.currentUser.username;
    const isTeacher = ses.teacher === me;
    const isLearner = ses.learner === me;
    const roleText = isTeacher ? "Teacher" : "Learner";
    const tStats = teacherStats(x, ses.teacher);
    const quiz = ses.quiz || null;

    return `<div class="ss-shell">
      <div class="ss-row">
        <button type="button" class="btn btn-ghost" data-ss="back">← Back to SkillSwap</button>
        <span class="tag tag-deadline">You are: ${roleText}</span>
      </div>
      <section class="ss-hero">
        <h2>🤝 Session: ${esc(ses.skill)}</h2>
        <p>Teacher: <strong>${esc(ses.teacher)}</strong> (★ ${tStats.avg} • ${tStats.count} taught) • Learner: <strong>${esc(ses.learner)}</strong></p>
        <span class="ss-safety">📍 Meet in public campus places</span>
      </section>
      ${message ? `<p class="error-msg" role="alert">${esc(message)}</p>` : ""}

      <div class="ss-card">
        <h3><span>📅 Schedule, Contacts &amp; Meeting Details</span></h3>
        <div class="ss-item" style="font-size:0.84rem;">
          <div><strong>${esc(isTeacher ? ses.learner : ses.teacher)}'s contact:</strong> ${contactBlockHtml(x, isTeacher ? ses.learner : ses.teacher)}</div>
        </div>
        <form data-ss-details class="ss-grid">
          <label class="ex-field">Date &amp; time<input type="text" name="when" class="inline-select" value="${esc(ses.when || "")}" placeholder="e.g. Sat 4:00 PM" /></label>
          <label class="ex-field">Room or https:// link<input type="text" name="where" class="inline-select" value="${esc(ses.where || "")}" placeholder="e.g. Library table 3 or https://meet.google.com/..." /></label>
          <div style="grid-column:1/-1;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <button type="submit" class="btn btn-secondary">Save details</button>
            ${ses.where && /^https:\/\//i.test(ses.where) ? `<a class="ss-link" href="${esc(ses.where)}" target="_blank" rel="noopener noreferrer">Open meeting link ↗</a>` : ""}
          </div>
        </form>
      </div>

      <div class="ss-card">
        <h3><span>🧭 AI Lesson Plan</span><button type="button" class="btn btn-secondary" data-ss="gen-plan" ${busy ? "disabled" : ""}>${busy && busyLabel === "plan" ? "Generating..." : (ses.plan && ses.plan.length ? "Regenerate plan" : "Generate lesson plan")}</button></h3>
        ${ses.plan && ses.plan.length ? ses.plan.map((st, i) => `
          <label class="ss-step"><input type="checkbox" data-ss-step="${i}" ${st.done ? "checked" : ""} /><span>${i + 1}. ${esc(st.text)}</span></label>`).join("") : `<p class="muted" style="margin:0;">Generate a quick step-by-step plan for this session.</p>`}
      </div>

      <div class="ss-card">
        <h3><span>💬 Session Messages</span></h3>
        <div class="ss-msgs">
          ${ses.messages && ses.messages.length ? ses.messages.map((m) => `<div class="ss-msg ${m.from === me ? "me" : "other"}"><strong>${esc(m.from)}:</strong> ${esc(m.text)}</div>`).join("") : `<p class="muted" style="margin:0;">No messages yet. Say hi and confirm time!</p>`}
        </div>
        <form data-ss-msg class="input-row">
          <input name="text" class="inline-select" style="flex:1;" placeholder="Write a message..." autocomplete="off" />
          <button type="submit" class="btn btn-primary">Send</button>
        </form>
      </div>

      <div class="ss-card">
        <h3><span>📝 5-Question Learner Quiz</span>
          ${isLearner ? `<button type="button" class="btn btn-secondary" data-ss="gen-quiz" ${busy ? "disabled" : ""}>${busy && busyLabel === "quiz" ? "Creating..." : (quiz ? "New quiz" : "Start 5-Q quiz")}</button>` : ""}
        </h3>
        ${typeof ses.quizScore === "number" ? `<p class="muted" style="margin:0;"><strong>Latest score: ${ses.quizScore}/5</strong> ${ses.quizScore >= 3 ? "— Passed! (≥3/5 required for teacher XP)" : "— Needs 3/5+ for teacher XP"}</p>` : ""}
        ${quiz && !quiz.graded && isLearner ? `<form data-ss-quiz class="ss-shell">
          ${quiz.questions.map((q, qi) => `<div class="ss-quiz-q">
            <strong>Q${qi + 1}. ${esc(q.q)}</strong>
            ${q.options.map((o, oi) => `<label class="ss-quiz-opt"><input type="radio" name="q${qi}" value="${oi}" required /> <span>${esc(o)}</span></label>`).join("")}
          </div>`).join("")}
          <div><button type="submit" class="btn btn-primary">Submit Quiz</button></div>
        </form>` : (!quiz ? `<p class="muted" style="margin:0;">${isLearner ? "Take the 5-question quiz after your session to verify learning." : "Waiting for the learner to take the 5-question quiz."}</p>` : "")}
      </div>

      <div class="ss-card">
        <h3><span>⭐ Rating &amp; Completion</span></h3>
        ${isLearner ? `<form data-ss-rate class="ss-row">
          <label class="ex-field" style="flex:0;min-width:160px;">Rate ${esc(ses.teacher)} (1–5★)
            <select name="stars" class="inline-select">
              <option value="">Choose stars</option>
              ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${Number(ses.rating) === n ? "selected" : ""}>${n} ★</option>`).join("")}
            </select>
          </label>
          <button type="submit" class="btn btn-secondary" style="align-self:flex-end;">Save rating</button>
        </form>` : `<p class="muted" style="margin:0;">Learner rating: <strong>${ses.rating ? `${ses.rating} ★` : "Not rated yet"}</strong></p>`}
        <div class="ss-row" style="margin-top:4px;">
          <span class="muted">Teacher: <strong>${ses.teacherDone ? "Done ✓" : "Pending"}</strong> • Learner: <strong>${ses.learnerDone ? "Done ✓" : "Pending"}</strong> ${ses.xpAwarded ? `<span class="tag tag-low">+${XP_REWARD} XP awarded</span>` : ""}</span>
          <button type="button" class="btn btn-resolve" data-ss="complete" ${(isTeacher ? ses.teacherDone : ses.learnerDone) ? "disabled" : ""}>${(isTeacher ? ses.teacherDone : ses.learnerDone) ? "Marked Complete ✓" : "Mark Complete"}</button>
        </div>
        <p class="muted" style="margin:0;font-size:0.78rem;">Teacher receives +${XP_REWARD} XP only when quiz score is 3/5+ and both confirm (once per pair per skill, max ${DAILY_TEACHER_CAP}/day).</p>
      </div>
    </div>`;
  }

  function mainHtml(x) {
    const me = state.currentUser.username;
    const prof = myProfile(x);
    const myStats = teacherStats(x, me);
    const mySessions = x.ssSessions.filter((s) => s.teacher === me || s.learner === me);
    const incoming = x.requests.filter((r) => r.to === me && r.from !== me);
    const myPosts = x.skills.filter((p) => p.user === me);
    const otherPosts = x.skills.filter((p) => p.user !== me);
    const asked = (p) => x.requests.find((r) => r.postId === p.id && r.from === me);

    return `<div class="ss-shell">
      <section class="ss-hero">
        <h2>🤝 SkillSwap</h2>
        <p>Teach what you know, learn what you need • ★ ${myStats.avg} rating • ${myStats.count} sessions taught</p>
        <span class="ss-safety">📍 Meet in public campus places</span>
      </section>
      ${message ? `<p class="error-msg" role="alert">${esc(message)}</p>` : ""}

      <div class="ss-card">
        <h3><span>👤 My SkillSwap Profile</span><div class="ss-row">${(!editingProfile && prof.saved) ? `<button type="button" class="btn btn-ghost" data-ss="edit-profile">Edit profile</button>` : ""}<button type="button" class="btn btn-secondary" data-ss="ai-match" ${busy ? "disabled" : ""}>${busy && busyLabel === "match" ? "Matching..." : "🤖 AI suggest matches"}</button></div></h3>
        ${(!editingProfile && prof.saved)
          ? `<div class="ss-item">
              <div class="ss-row"><span><strong>Teach:</strong> ${esc(prof.teach || "—")} • <strong>Learn:</strong> ${esc(prof.learn || "—")}</span><span class="tag tag-deadline">${esc(prof.level)}</span></div>
              <div class="muted" style="font-size:0.82rem;">Free time: ${esc(prof.freeTime || "Not set")} • Contact sharing after accept: <strong>${prof.shareContact ? "On" : "Off"}</strong></div>
            </div>`
          : `<form data-ss-profile class="ss-grid">
              <label class="ex-field">Skills I can teach<input name="teach" class="inline-select" value="${esc(prof.teach)}" placeholder="e.g. Python, C++" /></label>
              <label class="ex-field">Skills I want to learn<input name="learn" class="inline-select" value="${esc(prof.learn)}" placeholder="e.g. HTML, Calculus" /></label>
              <label class="ex-field">Level<select name="level" class="inline-select">${["Beginner", "Intermediate", "Advanced"].map((l) => `<option value="${l}" ${prof.level === l ? "selected" : ""}>${l}</option>`).join("")}</select></label>
              <label class="ex-field">Free time<input name="freeTime" class="inline-select" value="${esc(prof.freeTime)}" placeholder="e.g. Mon/Wed evenings" /></label>
              <label class="ex-field">Phone (optional, 10 digits)<input name="phone" class="inline-select" value="${esc(prof.phone)}" placeholder="9876543210" inputmode="numeric" /></label>
              <label class="ex-field">Gmail / Email (optional)<input name="email" type="email" class="inline-select" value="${esc(prof.email)}" placeholder="name@gmail.com" /></label>
              <label class="ex-field" style="grid-column:1/-1;">Other contact (optional — Telegram, LinkedIn)<input name="otherContact" class="inline-select" value="${esc(prof.otherContact)}" placeholder="@username or linkedin.com/in/..." /></label>
              <label class="ss-step" style="grid-column:1/-1;"><input type="checkbox" name="shareContact" ${prof.shareContact ? "checked" : ""} /><span>Share my contact after accept (off by default — never shown publicly or sent to AI)</span></label>
              <div style="grid-column:1/-1;display:flex;gap:8px;">
                <button type="submit" class="btn btn-primary">Save Profile</button>
                ${prof.saved ? `<button type="button" class="btn btn-ghost" data-ss="cancel-profile">Cancel</button>` : ""}
              </div>
            </form>`}
        ${aiMatches ? `<div class="ss-item"><strong>AI Match Suggestions</strong>${aiMatches.length ? aiMatches.map((m) => `<div class="muted">• <strong>${esc(m.user)}</strong> (${esc(m.skill)}): ${esc(m.reason)}</div>`).join("") : `<span class="muted">No strong matches found yet.</span>`}</div>` : ""}
      </div>

      ${mySessions.length ? `<div class="ss-card">
        <h3><span>📚 My Sessions (${mySessions.length})</span></h3>
        ${mySessions.map((s) => `<div class="ss-item"><div class="ss-row">
          <div><strong>${esc(s.skill)}</strong> <span class="muted">• ${s.teacher === me ? `Teaching ${esc(s.learner)}` : `Learning from ${esc(s.teacher)}`}</span>
          <div class="muted" style="font-size:0.78rem;">${esc(s.when || "Time TBD")} • ${s.xpAwarded ? "Completed (+XP)" : (s.teacherDone && s.learnerDone ? "Completed" : "Active")}</div></div>
          <button type="button" class="btn btn-secondary" data-ss="open-session" data-id="${esc(s.id)}">Open Session</button>
        </div></div>`).join("")}
      </div>` : ""}

      <div class="ss-card">
        <h3><span>📬 Incoming Requests</span></h3>
        ${incoming.length ? incoming.map((r) => `<div class="ss-item"><div class="ss-row">
          <span><strong>${esc(r.from)}</strong> requested <strong>${esc(r.skill)}</strong></span>
          <div class="ss-row">
            ${r.status === "Pending" ? `<button type="button" class="btn btn-resolve" data-ss="accept" data-id="${esc(r.id)}">Accept</button><button type="button" class="btn btn-delete" data-ss="reject" data-id="${esc(r.id)}">Reject</button>` : `<span class="tag tag-deadline">${esc(r.status)}</span>`}
          </div>
        </div></div>`).join("") : `<p class="empty">No incoming requests yet.</p>`}
      </div>

      <div class="ss-card">
        <h3><span>✨ Post &amp; Browse Skills</span></h3>
        <form data-ss-post class="input-row">
          <select name="kind" class="inline-select"><option value="teach">I can teach</option><option value="learn">I want to learn</option></select>
          <input name="skill" class="inline-select" style="flex:1;" placeholder="Skill e.g. Python" />
          <button type="submit" class="btn btn-primary">Post</button>
        </form>
        <h4 style="margin:6px 0 0;font-size:0.86rem;color:var(--muted);">Other Students</h4>
        ${otherPosts.length ? otherPosts.map((p) => {
          const ts = teacherStats(x, p.user);
          const r = asked(p);
          return `<div class="ss-item"><div class="ss-row">
            <div><strong>${esc(p.user)}</strong> ${p.kind === "teach" ? "can teach" : "wants to learn"} <strong>${esc(p.skill)}</strong>
            ${p.kind === "teach" ? `<span class="ss-badge-stat">★ ${ts.avg} • ${ts.count} taught</span>` : ""}</div>
            ${r ? `<span class="tag tag-deadline">${esc(r.status)}</span>` : `<button type="button" class="btn btn-secondary" data-ss="request" data-id="${esc(p.id)}">Send request</button>`}
          </div></div>`;
        }).join("") : `<p class="empty">No posts from other students yet.</p>`}
        <h4 style="margin:6px 0 0;font-size:0.86rem;color:var(--muted);">My Posts</h4>
        ${myPosts.length ? myPosts.map((p) => `<div class="ss-item"><div class="ss-row">
          <span>${p.kind === "teach" ? "Can teach" : "Want to learn"} <strong>${esc(p.skill)}</strong></span>
          <button type="button" class="btn btn-delete" data-ss="del-post" data-id="${esc(p.id)}">Delete</button>
        </div></div>`).join("") : `<p class="empty">You haven't posted yet.</p>`}
      </div>
    </div>`;
  }

  const box = () => document.querySelector("#studentView .x-view");
  const visible = () => state.currentUser && state.currentUser.role === "student" && currentTab === "skills";
  function draw() {
    if (!visible() || !box()) return;
    const x = ensureStore();
    if (activeSessionId) {
      const ses = x.ssSessions.find((s) => s.id === activeSessionId);
      if (ses) { box().innerHTML = sessionHtml(x, ses); return; }
      activeSessionId = null;
    }
    box().innerHTML = mainHtml(x);
  }

  const baseRender = window.render;
  window.render = function () { baseRender(); draw(); };

  document.addEventListener("click", async (e) => {
    if (!visible()) return;
    const b = e.target.closest("[data-ss]");
    if (!b) return;
    const x = ensureStore();
    const me = state.currentUser.username;
    const act = b.dataset.ss;
    message = "";

    if (act === "back") { activeSessionId = null; draw(); }
    else if (act === "edit-profile") { editingProfile = true; message = ""; draw(); }
    else if (act === "cancel-profile") { editingProfile = false; message = ""; draw(); }
    else if (act === "open-session") { activeSessionId = b.dataset.id; draw(); }
    else if (act === "del-post") { x.skills = x.skills.filter((p) => p.id !== b.dataset.id); saveState(); draw(); }
    else if (act === "request") {
      const p = x.skills.find((s) => s.id === b.dataset.id);
      if (!p || p.user === me) return;
      if (!x.requests.some((r) => r.postId === p.id && r.from === me)) {
        x.requests.push({ id: "r" + Date.now().toString(36), postId: p.id, from: me, to: p.user, skill: p.skill, kind: p.kind, status: "Pending" });
        saveState();
      }
      draw();
    } else if (act === "reject") {
      const r = x.requests.find((q) => q.id === b.dataset.id);
      if (r) { r.status = "Rejected"; saveState(); draw(); }
    } else if (act === "accept") {
      const r = x.requests.find((q) => q.id === b.dataset.id);
      if (!r || r.from === r.to) return;
      r.status = "Accepted";
      const post = x.skills.find((p) => p.id === r.postId);
      const teacher = post && post.kind === "learn" ? r.from : r.to;
      const learner = teacher === r.to ? r.from : r.to;
      const ses = { id: "ses" + Date.now().toString(36), skill: r.skill, teacher, learner, when: "", where: "", messages: [], plan: [], quiz: null, quizScore: null, rating: null, teacherDone: false, learnerDone: false, xpAwarded: false };
      x.ssSessions.unshift(ses);
      activeSessionId = ses.id;
      saveState(); draw();
    } else if (act === "ai-match") {
      if (busy) return;
      busy = true; busyLabel = "match"; draw();
      try {
        const prof = myProfile(x);
        const others = Object.entries(x.ssProfiles).filter(([u]) => u !== me).map(([u, p]) => ({ user: u, teach: p.teach, learn: p.learn, level: p.level, freeTime: p.freeTime }));
        const posts = x.skills.filter((p) => p.user !== me).map((p) => ({ user: p.user, kind: p.kind, skill: p.skill }));
        const out = await askAi(`Suggest best peer tutoring matches for student "${me}" (teaches: "${prof.teach}", wants to learn: "${prof.learn}", level: "${prof.level}", free: "${prof.freeTime}").
Other profiles: ${JSON.stringify(others)}
Other posts: ${JSON.stringify(posts)}
Return JSON {"matches": [{"user": string, "skill": string, "reason": "one short line"}]}`);
        aiMatches = Array.isArray(out.matches) ? out.matches : [];
      } catch (err) { message = err.message; }
      busy = false; busyLabel = ""; draw();
    } else if (act === "gen-plan") {
      const ses = x.ssSessions.find((s) => s.id === activeSessionId);
      if (!ses || busy) return;
      busy = true; busyLabel = "plan"; draw();
      try {
        const out = await askAi(`Create a practical 45-minute peer tutoring lesson plan for teaching "${ses.skill}" to a college student. Keep steps clear and actionable (5 to 7 steps).
Return JSON {"steps": [string]}`);
        ses.plan = (out.steps || []).map((t) => ({ text: String(t), done: false }));
        saveState();
      } catch (err) { message = err.message; }
      busy = false; busyLabel = ""; draw();
    } else if (act === "gen-quiz") {
      const ses = x.ssSessions.find((s) => s.id === activeSessionId);
      if (!ses || busy || ses.learner !== me) return;
      busy = true; busyLabel = "quiz"; draw();
      try {
        const out = await askAi(`Write exactly 5 short multiple-choice questions to verify a student learned the basics of "${ses.skill}". Variation ${Math.random().toString(36).slice(2, 6)}.
Return JSON {"questions": [{"q": string, "options": [4 strings], "answer": index 0-3}]}`);
        const qs = (out.questions || []).filter((q) => q.q && Array.isArray(q.options) && q.options.length === 4 && [0, 1, 2, 3].includes(q.answer)).slice(0, 5);
        if (!qs.length) throw new Error("AI gave no usable quiz questions.");
        ses.quiz = { questions: qs, graded: false };
        saveState();
      } catch (err) { message = err.message; }
      busy = false; busyLabel = ""; draw();
    } else if (act === "complete") {
      const ses = x.ssSessions.find((s) => s.id === activeSessionId);
      if (!ses) return;
      if (ses.teacher === me) ses.teacherDone = true;
      if (ses.learner === me) ses.learnerDone = true;
      maybeAwardTeacherXp(x, ses);
      saveState(); window.render();
    }
  });

  document.addEventListener("change", (e) => {
    if (!visible() || !e.target.matches("[data-ss-step]")) return;
    const x = ensureStore();
    const ses = x.ssSessions.find((s) => s.id === activeSessionId);
    const idx = Number(e.target.dataset.ssStep);
    if (ses && ses.plan && ses.plan[idx]) { ses.plan[idx].done = e.target.checked; saveState(); }
  });

  document.addEventListener("submit", (e) => {
    if (!visible()) return;
    const x = ensureStore();
    const me = state.currentUser.username;
    const fd = new FormData(e.target);

    if (e.target.matches("[data-ss-profile]")) {
      e.preventDefault();
      const phone = String(fd.get("phone") || "").trim();
      const email = String(fd.get("email") || "").trim();
      if (phone && !/^\d{10}$/.test(phone)) {
        message = "Phone number must be exactly 10 digits.";
        return draw();
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        message = "Please enter a valid email address.";
        return draw();
      }
      x.ssProfiles[me] = {
        teach: String(fd.get("teach") || "").trim(),
        learn: String(fd.get("learn") || "").trim(),
        level: String(fd.get("level") || "Beginner"),
        freeTime: String(fd.get("freeTime") || "").trim(),
        phone,
        email,
        otherContact: String(fd.get("otherContact") || "").trim(),
        shareContact: fd.get("shareContact") === "on",
        saved: true
      };
      editingProfile = false;
      message = "";
      saveState(); draw();
    } else if (e.target.matches("[data-ss-post]")) {
      e.preventDefault();
      const skill = String(fd.get("skill") || "").trim();
      const kind = String(fd.get("kind") || "teach");
      if (!skill) { message = "Enter a skill first."; return draw(); }
      x.skills.unshift({ id: "sk" + Date.now().toString(36), user: me, kind, skill });
      saveState(); draw();
    } else if (e.target.matches("[data-ss-details]")) {
      e.preventDefault();
      const ses = x.ssSessions.find((s) => s.id === activeSessionId);
      if (!ses) return;
      const where = String(fd.get("where") || "").trim();
      if (/^[a-z]+:\/\//i.test(where) && !isHttpsLink(where)) {
        message = "Only https:// meeting links are allowed.";
        return draw();
      }
      ses.when = String(fd.get("when") || "").trim();
      ses.where = where;
      message = "";
      saveState(); draw();
    } else if (e.target.matches("[data-ss-msg]")) {
      e.preventDefault();
      const ses = x.ssSessions.find((s) => s.id === activeSessionId);
      const text = String(fd.get("text") || "").trim();
      if (!ses || !text) return;
      ses.messages.push({ from: me, text, at: Date.now() });
      saveState(); draw();
    } else if (e.target.matches("[data-ss-quiz]")) {
      e.preventDefault();
      const ses = x.ssSessions.find((s) => s.id === activeSessionId);
      if (!ses || !ses.quiz) return;
      let score = 0;
      ses.quiz.questions.forEach((q, i) => { if (Number(fd.get(`q${i}`)) === q.answer) score += 1; });
      ses.quizScore = score;
      ses.quiz.graded = true;
      maybeAwardTeacherXp(x, ses);
      saveState(); window.render();
    } else if (e.target.matches("[data-ss-rate]")) {
      e.preventDefault();
      const ses = x.ssSessions.find((s) => s.id === activeSessionId);
      const stars = Number(fd.get("stars"));
      if (!ses || ses.learner !== me || stars < 1 || stars > 5) return;
      ses.rating = stars;
      saveState(); draw();
    }
  });

  window.render();
})();
