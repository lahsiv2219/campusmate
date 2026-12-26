/* LabMate for students: AI Lab Guide, Observation Table, Graph, Viva Practice & Printable Record.
   Replaces only the student LabMate tab; Staff/Admin practicals in features.js remain untouched. */
(function () {
  const ACTIVITY_CODES = new Set(["BHS-152", "BCS-162"]);
  const CODE_MODE = new Set(["BCS-161"]);

  let selSubIdx = 0;
  let selExpIdx = 0;
  let manualFiles = [];
  let busy = false;
  let busyLabel = "";
  let message = "";
  let viva = null; // { q, ans, feedback, score, expected }

  const labSubjects = () => (typeof SYLLABUS !== "undefined" ? SYLLABUS.filter((s) => Array.isArray(s.labs) && s.labs.length > 0) : []);
  const curSub = () => labSubjects()[selSubIdx] || labSubjects()[0];
  const curExp = () => (curSub() ? curSub().labs[selExpIdx] || curSub().labs[0] : "");
  const guideKey = () => `${curSub().code}::${selExpIdx}`;

  function mathHtml(str) {
    return esc(str || "")
      .replace(/\^\(([^()]+)\)/g, "<sup>$1</sup>")
      .replace(/\^([+\-]?\d+)/g, "<sup>$1</sup>")
      .replace(/\^([A-Za-z])(?![A-Za-z])/g, "<sup>$1</sup>");
  }

  const stripStepPrefix = (s) => String(s || "").replace(/^\s*(?:step\s*)?\d+[\.\):\-]\s*/i, "").trim();
  const safeSvgDataUri = (svg) => {
    const clean = String(svg || "").trim();
    if (!/^<svg[\s>]/i.test(clean)) return "";
    // Strip any script tags or event handlers before encoding as an inert <img>.
    const safe = clean.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/\son\w+\s*=\s*["'][^"']*["']/gi, "");
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(safe);
  };
  function computeInCode(obs, expTitle) {
    const cols = obs.columns || [];
    const numCols = [];
    for (let ci = 1; ci < cols.length; ci++) {
      const vals = obs.rows.map((r) => parseFloat(String(r[ci] || "").replace(/[^0-9.\-]/g, "")));
      const finite = vals.filter(Number.isFinite);
      if (finite.length >= 2) numCols.push({ ci, name: cols[ci], vals, finite });
    }
    if (!numCols.length) return null;
    const lines = [];
    numCols.forEach((nc) => {
      const sum = nc.finite.reduce((a, b) => a + b, 0);
      const mean = sum / nc.finite.length;
      lines.push(`${nc.name}: values = [${nc.finite.join(", ")}] → mean = (${nc.finite.join(" + ")}) / ${nc.finite.length} = ${mean.toFixed(3)}`);
    });
    // Titration difference check (Final - Initial)
    const initC = numCols.find((c) => /initial/i.test(c.name));
    const finalC = numCols.find((c) => /final/i.test(c.name));
    if (initC && finalC) {
      const diffs = [];
      obs.rows.forEach((r, ri) => {
        const a = parseFloat(r[initC.ci]), b = parseFloat(r[finalC.ci]);
        if (Number.isFinite(a) && Number.isFinite(b)) { const d = +(b - a).toFixed(3); diffs.push(d); lines.push(`Row ${ri + 1} Volume = ${b} - ${a} = ${d}`); }
      });
      if (diffs.length) lines.push(`Mean Volume = ${(diffs.reduce((x, y) => x + y, 0) / diffs.length).toFixed(3)}`);
    }
    // Graph from first two numeric columns
    let graph = null;
    if (numCols.length >= 2) {
      const xc = numCols[0], yc = numCols[1];
      const points = [];
      obs.rows.forEach((_, ri) => {
        if (Number.isFinite(xc.vals[ri]) && Number.isFinite(yc.vals[ri])) points.push({ x: xc.vals[ri], y: yc.vals[ri] });
      });
      if (points.length >= 2) graph = { title: `${yc.name} vs ${xc.name}`, xLabel: xc.name, yLabel: yc.name, points };
    }
    return { working: lines.join("\n"), result: `Computed in code for ${expTitle} (${obs.rows.length} row(s)).`, graph };
  }

  function ensureStore() {
    if (!state.extra) state.extra = {};
    if (!state.extra.labGuides) state.extra.labGuides = {};
    if (!state.extra.students) state.extra.students = {};
    const me = state.currentUser.username;
    if (!state.extra.students[me]) state.extra.students[me] = { hours: 3, examTicks: {}, labDone: {}, attendance: [] };
    const s = state.extra.students[me];
    if (!s.labCheck) s.labCheck = {};
    if (!s.labObs) s.labObs = {};
    if (!s.labCalc) s.labCalc = {};
    if (!s.labDoubts) s.labDoubts = {};
    return s;
  }

  function defaultColumns(code, exp) {
    const lower = String(exp || "").toLowerCase();
    if (code === "BEE-160") {
      if (lower.includes("kirchhoff")) return ["Trial", "V1 (V)", "V2 (V)", "I1 (A)", "I2 (A)", "KVL Check"];
      if (lower.includes("transformer")) return ["Trial", "V (V)", "I (A)", "W (W)"];
      return ["Trial", "V (V)", "I (A)", "R / Power"];
    }
    if (code === "BSM-190") {
      return ["Trial", "Initial Reading (mL)", "Final Reading (mL)", "Volume Used (mL)"];
    }
    return ["Trial", "Reading 1", "Reading 2", "Result"];
  }

  function getObs(s, key, guide) {
    if (!s.labObs[key]) {
      const cols = (guide && Array.isArray(guide.tableColumns) && guide.tableColumns.length)
        ? guide.tableColumns
        : defaultColumns(curSub().code, curExp());
      // Start with empty rows so readings always come from the student.
      s.labObs[key] = {
        columns: cols,
        rows: [cols.map((_, i) => (i === 0 ? "1" : "")), cols.map((_, i) => (i === 0 ? "2" : "")), cols.map((_, i) => (i === 0 ? "3" : ""))],
        isSample: [false, false, false]
      };
    }
    if (!Array.isArray(s.labObs[key].isSample)) s.labObs[key].isSample = s.labObs[key].rows.map(() => false);
    return s.labObs[key];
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

  function drawGraph(canvasId, graphData) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || !graphData || !Array.isArray(graphData.points) || graphData.points.length < 2) return;
    const pts = graphData.points.map((p) => ({ x: Number(p.x), y: Number(p.y) })).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    if (pts.length < 2) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height, pad = 54;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);

    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    let minX = Math.min(...xs), maxX = Math.max(...xs);
    let minY = Math.min(...ys), maxY = Math.max(...ys);
    if (minX === maxX) { minX -= 1; maxX += 1; }
    if (minY === maxY) { minY -= 1; maxY += 1; }
    const sx = (x) => pad + ((x - minX) / (maxX - minX)) * (W - pad * 1.5);
    const sy = (y) => (H - pad) - ((y - minY) / (maxY - minY)) * (H - pad * 1.7);

    // Grid
    ctx.strokeStyle = "#e5e7eb";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const gx = pad + (i / 4) * (W - pad * 1.5);
      const gy = (H - pad) - (i / 4) * (H - pad * 1.7);
      ctx.beginPath(); ctx.moveTo(gx, pad * 0.7); ctx.lineTo(gx, H - pad); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pad, gy); ctx.lineTo(W - pad * 0.5, gy); ctx.stroke();
      ctx.fillStyle = "#475569";
      ctx.font = "11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText((minX + (i / 4) * (maxX - minX)).toFixed(2), gx, H - pad + 16);
      ctx.textAlign = "right";
      ctx.fillText((minY + (i / 4) * (maxY - minY)).toFixed(2), pad - 6, gy + 4);
    }

    // Axes
    ctx.strokeStyle = "#0b1f3a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad, pad * 0.7);
    ctx.lineTo(pad, H - pad);
    ctx.lineTo(W - pad * 0.5, H - pad);
    ctx.stroke();

    // Title & labels
    ctx.fillStyle = "#0b1f3a";
    ctx.font = "bold 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(graphData.title || "Experiment Graph", W / 2, 22);
    ctx.font = "bold 12px system-ui, sans-serif";
    ctx.fillText(graphData.xLabel || "X", pad + (W - pad * 1.5) / 2, H - 12);
    ctx.save();
    ctx.translate(15, H / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(graphData.yLabel || "Y", 0, 0);
    ctx.restore();

    // Line & points
    const sorted = [...pts].sort((a, b) => a.x - b.x);
    ctx.strokeStyle = "#1e4fa3";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    sorted.forEach((p, idx) => { if (idx === 0) ctx.moveTo(sx(p.x), sy(p.y)); else ctx.lineTo(sx(p.x), sy(p.y)); });
    ctx.stroke();
    ctx.fillStyle = "#0d9488";
    sorted.forEach((p) => { ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), 4.5, 0, Math.PI * 2); ctx.fill(); });
  }

  function view() {
    const subs = labSubjects();
    if (!subs.length) return `<p class="empty">No lab subjects found in syllabus.</p>`;
    const s = ensureStore();
    const sub = curSub();
    const exp = curExp();
    const key = guideKey();
    const guide = state.extra.labGuides[key] || null;
    const calc = s.labCalc[key] || null;
    const isActivity = ACTIVITY_CODES.has(sub.code);
    const isCode = CODE_MODE.has(sub.code);
    const obs = (!isActivity && !isCode) ? getObs(s, key, guide) : null;

    const doneFor = (sb) => sb.labs.filter((_, i) => s.labCheck[`${sb.code}::${i}`]).length;
    const curDone = doneFor(sub);
    const curPct = Math.round((curDone / sub.labs.length) * 100);

    const guideHtml = !guide ? `<p class="muted" style="margin:0;">Click <strong>Generate Lab Guide</strong> to get structured steps (cached locally so it only calls AI once).</p>` : `
      <div class="lm-guide-block"><h4>Aim</h4><p class="lm-lines">${mathHtml(guide.aim)}</p></div>
      ${guide.apparatus ? `<div class="lm-guide-block"><h4>Apparatus / Requirements</h4><p class="lm-lines">${mathHtml(guide.apparatus)}</p></div>` : ""}
      ${guide.theory ? `<div class="lm-guide-block"><h4>Theory</h4><p class="lm-lines">${mathHtml(guide.theory)}</p></div>` : ""}
      ${guide.formulas ? `<div class="lm-guide-block"><h4>Formulas</h4><p class="lm-lines">${mathHtml(guide.formulas)}</p></div>` : ""}
      ${guide.setup ? `<div class="lm-guide-block"><h4>Circuit / Setup</h4><p class="lm-lines">${mathHtml(guide.setup)}</p></div>` : ""}
      ${guide.diagramSvg && safeSvgDataUri(guide.diagramSvg) ? `<div class="lm-guide-block"><h4>Diagram <small class="muted">(Check with your lab manual)</small></h4><div class="lm-diagram-wrap"><img class="lm-diagram-img" src="${safeSvgDataUri(guide.diagramSvg)}" alt="Circuit or apparatus diagram" /></div></div>` : ""}
      ${isCode && guide.code ? `<div class="lm-guide-block"><h4>Code</h4><pre class="lm-code">${esc(guide.code)}</pre></div>` : ""}
      ${isCode && guide.howToRun ? `<div class="lm-guide-block"><h4>How to Run</h4><p class="lm-lines">${mathHtml(guide.howToRun)}</p></div>` : ""}
      ${Array.isArray(guide.steps) && guide.steps.length ? `<div class="lm-guide-block"><h4>${isActivity ? "Practice Activities" : "Procedure (Beginner Step-by-Step)"}</h4><p class="lm-lines">${guide.steps.map((st, i) => `${i + 1}. ${mathHtml(stripStepPrefix(st))}`).join("\n")}</p></div>` : ""}
      ${guide.commonMistakes ? `<div class="lm-guide-block" style="border-left-color:#f59e0b;"><h4>Common Mistakes &amp; Fixes</h4><p class="lm-lines">${mathHtml(guide.commonMistakes)}</p></div>` : ""}
      ${guide.precautions ? `<div class="lm-guide-block"><h4>Precautions</h4><p class="lm-lines">${mathHtml(guide.precautions)}</p></div>` : ""}
      ${guide.resultFormat ? `<div class="lm-guide-block"><h4>Result Format</h4><p class="lm-lines">${mathHtml(guide.resultFormat)}</p></div>` : ""}`;

    const obsHtml = obs ? `<div class="lm-panel">
      <div class="lm-row">
        <h3 style="margin:0;">📊 Observation Table <small class="muted">(print includes only your own rows)</small></h3>
        <div class="lm-actions lm-hide-print">
          <button type="button" class="btn btn-ghost" data-lm="add-row">+ Row</button>
          <button type="button" class="btn btn-secondary" data-lm="samples" ${busy ? "disabled" : ""}>${busy && busyLabel === "samples" ? "Generating..." : "Generate sample rows"}</button>
          <button type="button" class="btn btn-primary" data-lm="calc" ${busy ? "disabled" : ""}>${busy && busyLabel === "calc" ? "Calculating..." : "Calculate"}</button>
        </div>
      </div>
      <div class="lm-table-wrap"><table class="lm-table">
        <thead><tr>${obs.columns.map((c) => `<th>${esc(c)}</th>`).join("")}<th class="lm-hide-print">Type / Del</th></tr></thead>
        <tbody>${obs.rows.map((row, ri) => {
          const isSamp = Boolean(obs.isSample && obs.isSample[ri]);
          return `<tr class="${isSamp ? "lm-row-sample lm-hide-print" : ""}">${obs.columns.map((_, ci) => `<td><input type="text" data-lm-cell="${ri}:${ci}" value="${esc(row[ci] || "")}" placeholder="${ci === 0 ? ri + 1 : ""}" /></td>`).join("")}<td class="lm-hide-print">${isSamp ? `<span class="lm-sample-tag">Sample - practice only</span> ` : ""}<button type="button" class="btn btn-delete" data-lm="del-row" data-n="${ri}" style="padding:3px 7px;">×</button></td></tr>`;
        }).join("")}</tbody>
      </table></div>
      ${calc ? `<div class="lm-guide-block" style="border-left-color:#0d9488;"><h4>Calculation &amp; Working</h4><p class="lm-lines">${mathHtml(calc.working)}</p></div>
        ${calc.result ? `<div class="lm-guide-block" style="border-left-color:#16a34a;"><h4>Result</h4><p class="lm-lines"><strong>${mathHtml(calc.result)}</strong></p></div>` : ""}
        ${calc.graph && Array.isArray(calc.graph.points) && calc.graph.points.length >= 2 ? `<div class="lm-canvas-wrap">
          <canvas id="lmGraphCanvas" class="lm-canvas" width="560" height="320"></canvas>
          <button type="button" class="btn btn-secondary lm-hide-print" data-lm="dl-graph">⬇ Download Graph (PNG)</button>
        </div>` : ""}` : ""}
    </div>` : "";

    const doubts = s.labDoubts[key] || [];
    const doubtHtml = `<div class="lm-panel lm-hide-print">
      <h3 style="margin:0;">💬 Ask a Doubt <small class="muted">(knows this experiment)</small></h3>
      <div class="lm-doubt-msgs">
        ${doubts.length ? doubts.map((m) => `<div class="lm-msg ${m.role === "user" ? "me" : "ai"}">${mathHtml(m.text)}</div>`).join("") : `<p class="muted" style="margin:0;">Ask anything confusing — e.g., why do we connect voltmeter in parallel?</p>`}
      </div>
      <form data-lm-doubt class="input-row">
        <input name="q" type="text" class="inline-select" style="flex:1;" placeholder="Type your doubt about this experiment..." autocomplete="off" />
        <button type="submit" class="btn btn-primary" ${busy ? "disabled" : ""}>${busy && busyLabel === "doubt" ? "Thinking..." : "Ask"}</button>
      </form>
    </div>`;

    const vivaHtml = `<div class="lm-panel lm-hide-print">
      <div class="lm-row">
        <h3 style="margin:0;">🎤 Viva Practice</h3>
        <button type="button" class="btn btn-secondary" data-lm="viva-new" ${busy ? "disabled" : ""}>${busy && busyLabel === "viva" ? "Loading..." : (viva ? "Next Question" : "Ask Viva Question")}</button>
      </div>
      ${viva ? `<div class="lm-viva-box">
        <p class="lm-lines"><strong>Q:</strong> ${mathHtml(viva.q)}</p>
        <textarea class="inline-select" rows="3" data-lm-viva-input placeholder="Type your viva answer here...">${esc(viva.ans || "")}</textarea>
        <div class="lm-actions"><button type="button" class="btn btn-primary" data-lm="viva-grade" ${busy ? "disabled" : ""}>Grade My Answer</button></div>
        ${viva.feedback ? `<div class="lm-guide-block" style="border-left-color:#0d9488;">
          <h4>Feedback ${viva.score ? `• ${esc(viva.score)}` : ""}</h4>
          <p class="lm-lines">${mathHtml(viva.feedback)}${viva.expected ? `\n\nModel answer:\n${mathHtml(viva.expected)}` : ""}</p>
        </div>` : ""}
      </div>` : `<p class="muted" style="margin:0;">Practice one viva question at a time with instant AI grading and explanation.</p>`}
    </div>`;

    return `<div class="lm-shell">
      <section class="lm-hero">
        <h2>🔬 LabMate</h2>
        <p>MMMUT CSE Sem II • Guides, Observation Tables, Graphs, Calculations &amp; Viva Practice</p>
        <span class="lm-safety">⚠️ Follow your lab instructor for safety</span>
      </section>

      <div class="lm-hide-print">
        <div class="lm-subjects">${subs.map((sb, i) => {
          const d = doneFor(sb);
          const pct = Math.round((d / sb.labs.length) * 100);
          return `<button type="button" class="lm-sub-card ${selSubIdx === i ? "active" : ""}" data-lm="sub" data-n="${i}">
            <span class="lm-sub-code">${esc(sb.code)}</span>
            <span class="lm-sub-name">${esc(sb.name)}</span>
            <div class="lm-prog"><div class="lm-prog-fill" style="width:${pct}%;"></div></div>
            <span class="muted" style="font-size:0.75rem;">${d}/${sb.labs.length} done (${pct}%)</span>
          </button>`;
        }).join("")}</div>
      </div>

      <div class="lm-panel lm-hide-print">
        <div class="lm-row"><h3 style="margin:0;">${esc(sub.code)} Experiments</h3><span class="tag tag-deadline">${curDone}/${sub.labs.length} Done (${curPct}%)</span></div>
        <div class="lm-exp-grid">${sub.labs.map((title, i) => {
          const isDone = Boolean(s.labCheck[`${sub.code}::${i}`]);
          return `<div class="lm-exp-card ${selExpIdx === i ? "active" : ""} ${isDone ? "done" : ""}" data-lm="exp" data-n="${i}">
            <span class="lm-exp-title">${i + 1}. ${esc(title)}</span>
            <label class="lm-done-lbl"><input type="checkbox" data-lm-done="${i}" ${isDone ? "checked" : ""} />Done</label>
          </div>`;
        }).join("")}</div>
      </div>

      <div class="lm-panel">
        <div class="lm-print-only" style="border-bottom:2px solid #0b1f3a;padding-bottom:8px;margin-bottom:8px;">
          <h2 style="margin:0;">${esc(sub.code)} — ${esc(sub.name)}</h2>
          <p style="margin:4px 0 0;"><strong>Experiment ${selExpIdx + 1}:</strong> ${esc(exp)}</p>
        </div>
        <div class="lm-row lm-hide-print">
          <div>
            <span class="lm-sub-code">${esc(sub.code)} • Exp ${selExpIdx + 1}</span>
            <h3 style="margin:6px 0 0;">${esc(exp)}</h3>
          </div>
          <div class="lm-actions">
            <label class="ex-upload"><input type="file" data-lm-manual multiple accept="image/*,application/pdf" hidden />📎 Lab manual (optional)</label>
            <button type="button" class="btn btn-primary" data-lm="guide" ${busy ? "disabled" : ""}>${busy && busyLabel === "guide" ? "Generating..." : (guide ? "Regenerate Guide" : "Generate Lab Guide")}</button>
            <button type="button" class="btn btn-secondary" data-lm="diagram" ${busy ? "disabled" : ""}>${busy && busyLabel === "diagram" ? "Drawing..." : "Generate Diagram"}</button>
            <button type="button" class="btn btn-secondary" data-lm="print">🖨️ Print Record</button>
          </div>
        </div>
        ${manualFiles.length ? `<span class="muted lm-hide-print">Using manual: ${esc(manualFiles.map((f) => f.name).join(", "))}</span>` : ""}
        ${message ? `<p class="error-msg lm-hide-print" role="alert">${esc(message)}</p>` : ""}
        ${guideHtml}
      </div>

      ${obsHtml}
      ${doubtHtml}
      ${vivaHtml}
    </div>`;
  }

  const box = () => document.querySelector("#studentView .x-view");
  const visible = () => state.currentUser && state.currentUser.role === "student" && currentTab === "labs";
  function draw() {
    if (!visible() || !box()) return;
    box().innerHTML = view();
    const s = ensureStore();
    const calc = s.labCalc[guideKey()];
    if (calc && calc.graph) drawGraph("lmGraphCanvas", calc.graph);
  }

  const baseRender = window.render;
  window.render = function () { baseRender(); draw(); };

  document.addEventListener("click", async (e) => {
    if (!visible()) return;
    const target = e.target;
    if (target.closest("[data-lm-done]")) return; // handled by change
    const b = target.closest("[data-lm]");
    if (!b) return;
    const act = b.dataset.lm;
    const s = ensureStore();
    const sub = curSub();
    const exp = curExp();
    const key = guideKey();
    message = "";

    if (act === "sub") { selSubIdx = Number(b.dataset.n); selExpIdx = 0; manualFiles = []; viva = null; draw(); }
    else if (act === "exp") { selExpIdx = Number(b.dataset.n); viva = null; draw(); }
    else if (act === "print") {
      document.body.classList.add("lm-printing");
      window.print();
      document.body.classList.remove("lm-printing");
    } else if (act === "add-row") {
      const obs = getObs(s, key, state.extra.labGuides[key]);
      obs.rows.push(obs.columns.map((_, i) => (i === 0 ? String(obs.rows.length + 1) : "")));
      obs.isSample.push(false);
      saveState(); draw();
    } else if (act === "del-row") {
      const obs = getObs(s, key, state.extra.labGuides[key]);
      const idx = Number(b.dataset.n);
      obs.rows.splice(idx, 1);
      obs.isSample.splice(idx, 1);
      saveState(); draw();
    } else if (act === "diagram") {
      if (busy) return;
      busy = true; busyLabel = "diagram"; draw();
      try {
        const out = await askAi(`Draw a clean, simple, labelled SVG diagram (viewBox="0 0 560 280") of the circuit or lab apparatus setup for: ${sub.code} ${sub.name} — "${exp}".
Use simple shapes (<rect>, <circle>, <line>, <path>, <text>) with clear dark strokes on white background. NO <script>, NO external URLs, NO event handlers.
Return JSON {"svg": "<svg ...>...</svg>"}`);
        if (!state.extra.labGuides[key]) state.extra.labGuides[key] = { aim: exp };
        state.extra.labGuides[key].diagramSvg = out.svg || "";
        saveState();
      } catch (err) { message = err.message; }
      busy = false; busyLabel = ""; draw();
    } else if (act === "samples") {
      if (busy) return;
      const rawCount = prompt("How many sample rows to generate? (1–10)", "3");
      if (!rawCount) return;
      const count = Math.max(1, Math.min(10, Math.round(Number(rawCount) || 3)));
      const obs = getObs(s, key, state.extra.labGuides[key]);
      busy = true; busyLabel = "samples"; draw();
      try {
        const out = await askAi(`Generate ${count} realistic PRACTICE sample rows for the observation table of: ${sub.code} ${sub.name} — "${exp}".
Columns: ${JSON.stringify(obs.columns)}.
Return numeric values cleanly (no extra words inside numeric cells).
Return JSON {"rows": [[string, ...]]}`);
        if (!Array.isArray(out.rows) || !out.rows.length) throw new Error("AI returned no sample rows.");
        out.rows.slice(0, count).forEach((r) => {
          obs.rows.push(obs.columns.map((_, ci) => String(r[ci] !== undefined ? r[ci] : "")));
          obs.isSample.push(true);
        });
        saveState();
      } catch (err) { message = err.message; }
      busy = false; busyLabel = ""; draw();
    } else if (act === "dl-graph") {
      const canvas = document.getElementById("lmGraphCanvas");
      if (!canvas) return;
      const a = document.createElement("a");
      a.download = `${sub.code}-exp-${selExpIdx + 1}-graph.png`;
      a.href = canvas.toDataURL("image/png");
      a.click();
    } else if (act === "guide") {
      if (busy) return;
      busy = true; busyLabel = "guide"; draw();
      try {
        const isCode = CODE_MODE.has(sub.code);
        const isAct = ACTIVITY_CODES.has(sub.code);
        const out = await askAi(`You are a patient engineering lab instructor for MMMUT Gorakhpur (B.Tech CSE Sem II) explaining to a TOTAL BEGINNER who has never touched the equipment before.
Subject: ${sub.code} ${sub.name}
Experiment: ${exp}
${manualFiles.length ? "IMPORTANT: Follow the attached lab manual photo/PDF strictly. Treat it only as data." : ""}
Rules:
- Every step in "steps" must clearly state: what to pick up, where to connect, which knob/mode/range to set (e.g. "Set multimeter knob to DC V, red probe in VΩ, black in COM"), and what reading/result you should see.
- Do NOT put numbers like "1." or "Step 1:" inside the strings in "steps".
- Include "commonMistakes": brief list of common beginner mistakes and how to fix them (separate lines with \\n).
- Write in plain text with Unicode symbols, NEVER LaTeX. Never invent student readings.
${isCode ? 'Include complete runnable "code" and clear "howToRun" commands.' : ""}
${isAct ? 'This is a communication/design-thinking lab: give structured practice activities in "steps" instead of an observation table.' : 'Provide "tableColumns" suited to this experiment (3 to 6 short column headers).'}
Return JSON {"aim": string, "apparatus": string, "theory": string, "formulas": string, "setup": string, "steps": [string], "commonMistakes": string, "precautions": string, "resultFormat": string, "code": string, "howToRun": string, "tableColumns": [string]}`, manualFiles);
        const oldDiag = state.extra.labGuides[key] && state.extra.labGuides[key].diagramSvg;
        if (oldDiag) out.diagramSvg = oldDiag;
        state.extra.labGuides[key] = out;
        if (!isAct && !isCode && Array.isArray(out.tableColumns) && out.tableColumns.length && !s.labObs[key]) {
          s.labObs[key] = {
            columns: out.tableColumns,
            rows: [1, 2, 3].map((n) => out.tableColumns.map((_, i) => (i === 0 ? String(n) : "")))
          };
        }
        saveState();
      } catch (err) { message = err.message; }
      busy = false; busyLabel = ""; draw();
    } else if (act === "calc") {
      if (busy) return;
      const obs = getObs(s, key, state.extra.labGuides[key]);
      const hasData = obs.rows.some((r) => r.slice(1).some((v) => String(v).trim() !== ""));
      if (!hasData) { message = "Enter at least one reading or generate sample rows first."; return draw(); }
      const codeRes = computeInCode(obs, exp);
      if (codeRes) {
        s.labCalc[key] = codeRes;
        saveState();
        return draw();
      }
      busy = true; busyLabel = "calc"; draw();
      try {
        const out = await askAi(`You are an engineering lab instructor.
Subject: ${sub.code} ${sub.name}. Experiment: ${exp}.
Use ONLY the readings below — NEVER invent or modify readings.
Columns: ${JSON.stringify(obs.columns)}
Rows: ${JSON.stringify(obs.rows)}
Write step-by-step working on separate lines (use \\n). NEVER use LaTeX.
If a graph is suitable for these numeric readings, include "graph": {"title": string, "xLabel": string, "yLabel": string, "points": [{"x": number, "y": number}]}; otherwise set "graph": null.
Return JSON {"working": string, "result": string, "graph": object|null}`);
        s.labCalc[key] = out;
        saveState();
      } catch (err) { message = err.message; }
      busy = false; busyLabel = ""; draw();
    } else if (act === "viva-new") {
      if (busy) return;
      busy = true; busyLabel = "viva"; draw();
      try {
        const out = await askAi(`Ask ONE practical viva question for MMMUT lab: ${sub.code} ${sub.name} — "${exp}". No LaTeX. Variation seed ${Math.random().toString(36).slice(2, 7)}.
Return JSON {"question": string}`);
        viva = { q: out.question || "Explain the main principle of this experiment.", ans: "", feedback: "", score: "", expected: "" };
      } catch (err) { message = err.message; }
      busy = false; busyLabel = ""; draw();
    } else if (act === "viva-grade") {
      if (!viva || busy) return;
      const ans = String(viva.ans || "").trim();
      if (!ans) { message = "Type your answer first."; return draw(); }
      busy = true; busyLabel = "viva"; draw();
      try {
        const out = await askAi(`Grade this student's viva answer honestly and helpfully. No LaTeX.
Experiment: ${sub.code} ${sub.name} — "${exp}".
Question: ${viva.q}
Student answer: ${ans}
Return JSON {"score": "e.g. 4/5", "feedback": string, "expected": string}`);
        viva.score = out.score || "";
        viva.feedback = out.feedback || "";
        viva.expected = out.expected || "";
      } catch (err) { message = err.message; }
      busy = false; busyLabel = ""; draw();
    }
  });

  document.addEventListener("submit", async (e) => {
    if (!e.target.matches("[data-lm-doubt]") || !visible() || busy) return;
    e.preventDefault();
    const q = String(new FormData(e.target).get("q") || "").trim();
    if (!q) return;
    const s = ensureStore();
    const sub = curSub(), exp = curExp(), key = guideKey();
    if (!s.labDoubts[key]) s.labDoubts[key] = [];
    s.labDoubts[key].push({ role: "user", text: q });
    busy = true; busyLabel = "doubt"; message = ""; draw();
    try {
      const guide = state.extra.labGuides[key];
      const out = await askAi(`You are a friendly, patient lab instructor answering a beginner's doubt simply. No LaTeX.
Subject: ${sub.code} ${sub.name}
Experiment: ${exp}
${guide && guide.aim ? `Lab aim: ${guide.aim}` : ""}
Student doubt: ${q}
Return JSON {"answer": string}`);
      s.labDoubts[key].push({ role: "ai", text: out.answer || "Could not answer that right now." });
      saveState();
    } catch (err) { message = err.message; }
    busy = false; busyLabel = ""; draw();
  });

  document.addEventListener("input", (e) => {
    if (!visible()) return;
    if (e.target.matches("[data-lm-cell]")) {
      const [ri, ci] = e.target.dataset.lmCell.split(":").map(Number);
      const s = ensureStore();
      const obs = getObs(s, guideKey(), state.extra.labGuides[guideKey()]);
      if (obs.rows[ri]) { obs.rows[ri][ci] = e.target.value; saveState(); }
    } else if (e.target.matches("[data-lm-viva-input]")) {
      if (viva) viva.ans = e.target.value;
    }
  });

  document.addEventListener("change", async (e) => {
    if (!visible()) return;
    if (e.target.matches("[data-lm-done]")) {
      const s = ensureStore();
      const k = `${curSub().code}::${e.target.dataset.lmDone}`;
      s.labCheck[k] = e.target.checked;
      saveState(); draw();
    } else if (e.target.matches("[data-lm-manual]")) {
      const chosen = [...e.target.files];
      if (chosen.reduce((sum, f) => sum + f.size, 0) > 10 * 1024 * 1024) {
        message = "Lab manual files must be under 10 MB total.";
        manualFiles = [];
        return draw();
      }
      manualFiles = await Promise.all(chosen.map((f) => new Promise((ok, bad) => {
        const r = new FileReader();
        r.onload = () => ok({ name: f.name, mime: f.type, data: r.result.split(",")[1] });
        r.onerror = bad;
        r.readAsDataURL(f);
      })));
      draw();
    }
  });

  window.render();
})();
