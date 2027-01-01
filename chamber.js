// ============================================================================
// HAQOOQ-AI Advocate Chamber OS Controller (Sprint 3: Multi-Tenant + Tasks + Export)
// ============================================================================
let chamberUser = null;
let docketCases = [];
let limitationRadarRows = [];
let chamberTasksList = [];
let chamberBillingSummary = { totalReceivablesPKR: 0, collectedThisMonthPKR: 0, overdueCount: 0, caseSummaries: [] };
let selectedCaseId = null;
let activeChamberView = "docket";
let activeCaseSubTab = "overview";
let activeEvidenceList = [];
let activeCaseLedger = null;

const MAX_VAULT_BYTES = 4 * 1024 * 1024;
const ALLOWED_VAULT_EXT_RE = /\.(pdf|jpe?g|png|webp)$/i;

function esc(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function formatPkr(amount) {
  return `PKR ${Number(amount || 0).toLocaleString("en-PK")}`;
}

function showChamberAlert(msg, isInfo = false) {
  const el = document.getElementById("chamberAlert");
  el.className = isInfo ? "alert-box info" : "alert-box";
  el.textContent = msg;
  el.classList.remove("hidden");
}

function hideChamberAlert() {
  document.getElementById("chamberAlert").classList.add("hidden");
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || "");
      const idx = raw.indexOf(",");
      resolve(idx >= 0 ? raw.slice(idx + 1) : raw);
    };
    reader.onerror = () => reject(new Error("Failed to read file bytes."));
    reader.readAsDataURL(file);
  });
}

// ============================================================================
// Multi-Tenant RBAC Session & View Routing
// ============================================================================
async function checkChamberSession() {
  try {
    const resp = await fetch("/api/chamber-auth", { cache: "no-store" });
    const data = await resp.json();
    if (data.authenticated && data.user) enterWorkspace(data.user);
    else showLogin();
  } catch {
    showLogin();
  }
}

function showLogin() {
  chamberUser = null;
  docketCases = [];
  limitationRadarRows = [];
  chamberTasksList = [];
  selectedCaseId = null;
  document.getElementById("chamberLoginSection").classList.remove("hidden");
  document.getElementById("chamberWorkspace").classList.add("hidden");
  document.getElementById("chamberSessionBar").classList.add("hidden");
}

function enterWorkspace(user) {
  chamberUser = user;
  document.getElementById("chamberLoginSection").classList.add("hidden");
  document.getElementById("chamberWorkspace").classList.remove("hidden");
  document.getElementById("chamberSessionBar").classList.remove("hidden");
  document.getElementById("chamberUserBadge").textContent = `${user.name} • ${user.role} • ${user.chamberId}`;
  document.getElementById("activeTenantTag").textContent = `Chamber Tenant: ${user.chamberId}`;

  const isClerk = user.role === "chamber_clerk";
  document.getElementById("exportJsonBtn").classList.toggle("hidden", isClerk);
  document.getElementById("exportCsvBtn").classList.toggle("hidden", isClerk);

  loadChamberDocket();
}

async function handleChamberLogin(e) {
  e.preventDefault();
  const errEl = document.getElementById("chamberLoginError");
  errEl.classList.add("hidden");

  const chamberId = document.getElementById("chamberIdInput").value.trim();
  const email = document.getElementById("chamberEmail").value.trim();
  const passcode = document.getElementById("chamberPasscode").value;
  const role = document.getElementById("chamberRoleSelect").value;
  const btn = document.getElementById("chamberLoginBtn");
  btn.disabled = true;

  try {
    const resp = await fetch("/api/chamber-auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "login", chamberId, email, passcode, role })
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || "Login failed.");
    enterWorkspace(data.user);
  } catch (err) {
    errEl.textContent = err?.message || "Chamber login failed.";
    errEl.classList.remove("hidden");
  } finally {
    btn.disabled = false;
  }
}

async function chamberLogout() {
  try {
    await fetch("/api/chamber-auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" })
    });
  } finally {
    showLogin();
  }
}

function switchChamberView(view) {
  activeChamberView = view;
  document.getElementById("tabDocketBtn").classList.toggle("active", view === "docket");
  document.getElementById("tabLimitationBtn").classList.toggle("active", view === "limitation");
  document.getElementById("tabBillingOverviewBtn").classList.toggle("active", view === "billing");
  document.getElementById("tabTasksBtn").classList.toggle("active", view === "tasks");

  document.getElementById("chamberViewDocket").classList.toggle("hidden", view !== "docket");
  document.getElementById("chamberViewLimitation").classList.toggle("hidden", view !== "limitation");
  document.getElementById("chamberViewBilling").classList.toggle("hidden", view !== "billing");
  document.getElementById("chamberViewTasks").classList.toggle("hidden", view !== "tasks");
}

function switchCaseSubTab(tab) {
  activeCaseSubTab = tab;
  ["overview", "hearing", "billing"].forEach((t) => {
    document.getElementById(`subtab-btn-${t}`)?.classList.toggle("active", t === tab);
    document.getElementById(`subtab-pane-${t}`)?.classList.toggle("hidden", t !== tab);
  });
}

function exportChamberBackup(format) {
  if (!chamberUser || chamberUser.role === "chamber_clerk") {
    return showChamberAlert("Only Advocates may export Chamber backups.");
  }
  window.open(`/api/export?format=${encodeURIComponent(format)}`, "_blank", "noopener,noreferrer");
}

// ============================================================================
// Load Tenant-Scoped Docket, Radar, Billing & Team Tasks
// ============================================================================
async function loadChamberDocket() {
  hideChamberAlert();
  const status = document.getElementById("docketStatusFilter").value;
  const practiceArea = document.getElementById("docketAreaFilter").value;
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (practiceArea) params.set("practiceArea", practiceArea);

  try {
    const [casesResp, billingResp, tasksResp] = await Promise.all([
      fetch(`/api/cases?${params.toString()}`, { cache: "no-store" }),
      fetch("/api/billing", { cache: "no-store" }),
      fetch("/api/chamber-tasks", { cache: "no-store" })
    ]);

    if (casesResp.status === 401 || billingResp.status === 401 || tasksResp.status === 401) return showLogin();

    const casesData = await casesResp.json();
    if (!casesResp.ok) throw new Error(casesData?.error || "Failed to load docket.");

    docketCases = (Array.isArray(casesData.cases) ? casesData.cases : []).filter((c) => c.consentGiven === true);
    limitationRadarRows = Array.isArray(casesData.limitationRadar) ? casesData.limitationRadar : [];

    if (billingResp.ok) {
      const billingData = await billingResp.json();
      if (billingData?.summary) chamberBillingSummary = billingData.summary;
    }
    if (tasksResp.ok) {
      const tasksData = await tasksResp.json();
      chamberTasksList = Array.isArray(tasksData.tasks) ? tasksData.tasks : [];
    }

    renderRadarCounters();
    renderDocketList();
    renderLimitationRadarView();
    renderBillingSummaryView();
    populateTaskCaseSelect();
    renderChamberTasksList();

    if (docketCases.length > 0) {
      const targetId = docketCases.some((c) => c.caseId === selectedCaseId) ? selectedCaseId : docketCases[0].caseId;
      await selectCase(targetId);
    } else {
      selectedCaseId = null;
      document.getElementById("caseInspector").innerHTML = `<p style="color:var(--text-muted);font-size:13px;">No consented cases for chamber '${esc(chamberUser?.chamberId)}'.</p>`;
    }
  } catch (err) {
    showChamberAlert(err?.message || "Unable to load Chamber workspace.");
  }
}

function urgencyBadgeClass(urgency) {
  if (urgency === "CRITICAL") return "gold-badge";
  if (urgency === "UPCOMING") return "navy-code-badge";
  return "emerald-badge";
}

function renderRadarCounters() {
  const criticalCount = limitationRadarRows.filter((r) => r.urgencyStatus === "CRITICAL").length;
  const upcomingCount = limitationRadarRows.filter((r) => r.urgencyStatus === "UPCOMING").length;
  const openTasks = chamberTasksList.filter((t) => t.status !== "done").length;

  document.getElementById("radarCounters").innerHTML = `
    <span class="navy-code-badge">Consented Docket: ${docketCases.length}</span>
    <span class="gold-badge" style="background:#fef2f2;color:#991b1b;border-color:#fecaca;">CRITICAL (&le;3d): ${criticalCount}</span>
    <span class="gold-badge">UPCOMING (&le;14d): ${upcomingCount}</span>
    <span class="emerald-badge">Open Team Tasks: ${openTasks}</span>
  `;

  document.getElementById("billingKpiBar").innerHTML = `
    <span class="navy-code-badge">Receivables: ${esc(formatPkr(chamberBillingSummary.totalReceivablesPKR))}</span>
    <span class="emerald-badge">Collected This Month: ${esc(formatPkr(chamberBillingSummary.collectedThisMonthPKR))}</span>
    <span class="gold-badge">Overdue Installments: ${chamberBillingSummary.overdueCount || 0}</span>
  `;
}

function renderDocketList() {
  const listEl = document.getElementById("docketList");
  if (!docketCases.length) {
    listEl.innerHTML = `<p style="font-size:12px;color:var(--text-muted);">No consented cases yet.</p>`;
    return;
  }
  listEl.innerHTML = docketCases.map((c) => {
    const urg = c.hearingRadar?.urgencyStatus || "NORMAL";
    const days = c.hearingRadar?.daysRemaining;
    const daysText = typeof days === "number" ? (days < 0 ? `${Math.abs(days)}d overdue` : `${days}d left`) : "No deadline";
    const conflictStatus = c.conflictGate?.status;
    return `
      <div class="docket-item ${c.caseId === selectedCaseId ? "active" : ""}" data-case-id="${esc(c.caseId)}" onclick="selectCaseFromEl(this)">
        <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;flex-wrap:wrap;">
          <code class="mono-code" style="font-size:11px;font-weight:700;">${esc(c.caseId)}</code>
          <span class="${urgencyBadgeClass(urg)}">${esc(urg)} • ${esc(daysText)}</span>
        </div>
        <div style="font-weight:700;font-size:13px;margin:5px 0 3px;color:var(--navy);">${esc(c.analysis?.issue_summary || c.practiceArea)}</div>
        <div style="font-size:11.5px;color:var(--text-muted);margin-bottom:4px;">${esc(c.jurisdiction?.district)}, ${esc(c.jurisdiction?.province)} • ${esc(c.hearingRadar?.status || "pending_intake")}</div>
        <span class="${conflictStatus === "CLEAR" || conflictStatus === "OVERRIDDEN" ? "emerald-badge" : "navy-code-badge"}">${conflictStatus ? `Conflict: ${esc(conflictStatus)}` : "Conflict Unchecked"}</span>
      </div>`;
  }).join("");
}

function renderLimitationRadarView() {
  const host = document.getElementById("limitationRadarTable");
  if (!limitationRadarRows.length) {
    host.innerHTML = `<p style="font-size:13px;color:var(--text-muted);">No consented cases in Limitation Radar.</p>`;
    return;
  }
  host.innerHTML = limitationRadarRows.map((r) => {
    const daysTxt = typeof r.daysRemaining === "number" ? (r.daysRemaining < 0 ? `${Math.abs(r.daysRemaining)}d OVERDUE` : `${r.daysRemaining}d left`) : "No date";
    const bgStyle = r.urgencyStatus === "CRITICAL" ? "background:#fef2f2;border-color:#fecaca;" : r.urgencyStatus === "UPCOMING" ? "background:#fffbeb;border-color:#fde68a;" : "";
    return `
      <div class="audit-row" style="${bgStyle}display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:12px;">
        <div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:4px;">
            <span class="${urgencyBadgeClass(r.urgencyStatus)}">${esc(r.urgencyStatus)} • ${esc(daysTxt)}</span>
            <code class="mono-code">${esc(r.caseId)}</code>
            <span class="navy-code-badge">${esc(r.deadlineType)}</span>
          </div>
          <strong style="font-size:13.5px;color:var(--navy);">${esc(r.issueSummary)}</strong>
          <div style="font-size:12px;color:var(--text-muted);margin-top:3px;">Hearing: <strong>${esc(r.hearingDate || "—")}</strong> • Interim Expiry: <strong>${esc(r.interimOrderExpiry || "—")}</strong> • Adjournments: <strong>${r.adjournmentCount || 0}</strong></div>
        </div>
        <button type="button" class="btn btn-navy" data-case-id="${esc(r.caseId)}" onclick="openRadarCase(this.dataset.caseId, 'hearing')">Open Case</button>
      </div>`;
  }).join("");
}

function renderBillingSummaryView() {
  const host = document.getElementById("billingSummaryTable");
  const rows = chamberBillingSummary.caseSummaries || [];
  if (!rows.length) {
    host.innerHTML = `<p style="font-size:13px;color:var(--text-muted);">No consented cases available for billing.</p>`;
    return;
  }
  host.innerHTML = rows.map((row) => `
    <div class="audit-row" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:12px;">
      <div>
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:4px;">
          <code class="mono-code">${esc(row.caseId)}</code>
          <span class="navy-code-badge">${esc(row.district)}</span>
        </div>
        <strong style="font-size:13px;color:var(--navy);">${esc(row.issueSummary)}</strong>
        <div style="font-size:12px;color:var(--text-muted);margin-top:3px;">Agreed: <strong>${esc(formatPkr(row.totalAgreedFeePKR))}</strong> • Paid: <strong>${esc(formatPkr(row.totalPaidPKR))}</strong> • Balance: <strong style="color:#b45309;">${esc(formatPkr(row.balanceDuePKR))}</strong> • Expenses: <strong>${esc(formatPkr(row.totalExpensesPKR))}</strong></div>
      </div>
      <button type="button" class="btn btn-emerald" data-case-id="${esc(row.caseId)}" onclick="openRadarCase(this.dataset.caseId, 'billing')">Manage Ledger</button>
    </div>`).join("");
}

// ============================================================================
// Team Task Queue (Tenant-Scoped)
// ============================================================================
function populateTaskCaseSelect() {
  const sel = document.getElementById("tskCaseId");
  if (!sel) return;
  const currentVal = sel.value;
  sel.innerHTML = `<option value="">General Chamber Task</option>` +
    docketCases.map((c) => `<option value="${esc(c.caseId)}">${esc(c.caseId)} — ${esc((c.analysis?.issue_summary || "").slice(0, 45))}</option>`).join("");
  sel.value = currentVal;
}

async function loadChamberTasks() {
  const status = document.getElementById("taskStatusFilter")?.value || "";
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  try {
    const resp = await fetch(`/api/chamber-tasks?${params.toString()}`, { cache: "no-store" });
    if (resp.status === 401) return showLogin();
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || "Failed to load tasks.");
    chamberTasksList = Array.isArray(data.tasks) ? data.tasks : [];
    renderRadarCounters();
    renderChamberTasksList();
  } catch (err) {
    showChamberAlert(err?.message || "Failed to load team tasks.");
  }
}

function renderChamberTasksList() {
  const host = document.getElementById("chamberTasksList");
  if (!host) return;
  if (!chamberTasksList.length) {
    host.innerHTML = `<p style="font-size:12.5px;color:var(--text-muted);">No tasks in queue for this chamber.</p>`;
    return;
  }
  host.innerHTML = chamberTasksList.map((t) => {
    const badgeCls = t.status === "done" ? "emerald-badge" : t.status === "in_progress" ? "gold-badge" : "navy-code-badge";
    return `
      <div class="audit-row" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:11px;">
        <div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:4px;">
            <code class="mono-code">${esc(t.taskId)}</code>
            <span class="${badgeCls}">${esc(t.status.toUpperCase())}</span>
            <span class="navy-code-badge">${esc(t.assigneeRole)}</span>
            ${t.caseId ? `<span class="emerald-badge">${esc(t.caseId)}</span>` : ""}
          </div>
          <strong style="font-size:13.5px;color:var(--navy);">${esc(t.title)}</strong>
          <div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">Category: ${esc(t.category)} • Due: ${esc(t.dueDate || "No due date")} • Created by: ${esc(t.createdBy)}</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${t.status !== "in_progress" ? `<button type="button" class="btn btn-secondary" style="padding:4px 10px;font-size:11px;" data-task-id="${esc(t.taskId)}" data-status="in_progress" onclick="updateTaskStatus(this)">Start</button>` : ""}
          ${t.status !== "done" ? `<button type="button" class="btn btn-emerald" style="padding:4px 10px;font-size:11px;" data-task-id="${esc(t.taskId)}" data-status="done" onclick="updateTaskStatus(this)">Mark Done</button>` : ""}
          ${t.status === "done" ? `<button type="button" class="btn btn-secondary" style="padding:4px 10px;font-size:11px;" data-task-id="${esc(t.taskId)}" data-status="todo" onclick="updateTaskStatus(this)">Reopen</button>` : ""}
        </div>
      </div>`;
  }).join("");
}

async function createChamberTask(e) {
  e.preventDefault();
  hideChamberAlert();
  try {
    const resp = await fetch("/api/chamber-tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: document.getElementById("tskTitle").value,
        caseId: document.getElementById("tskCaseId").value || null,
        category: document.getElementById("tskCategory").value,
        assigneeRole: document.getElementById("tskAssigneeRole").value,
        dueDate: document.getElementById("tskDueDate").value || null
      })
    });
    if (resp.status === 401) return showLogin();
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || "Task creation failed.");
    document.getElementById("tskTitle").value = "";
    showChamberAlert(`Task ${data.task.taskId} created.`, true);
    await loadChamberDocket();
  } catch (err) {
    showChamberAlert(err?.message || "Task creation failed.");
  }
}

async function updateTaskStatus(btnEl) {
  hideChamberAlert();
  const taskId = btnEl?.dataset?.taskId;
  const status = btnEl?.dataset?.status;
  if (!taskId || !status) return;
  try {
    const resp = await fetch("/api/chamber-tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ taskId, status })
    });
    if (resp.status === 401) return showLogin();
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || "Task update failed.");
    await loadChamberTasks();
  } catch (err) {
    showChamberAlert(err?.message || "Task update failed.");
  }
}

function openRadarCase(caseId, subTab) {
  activeCaseSubTab = subTab || "overview";
  switchChamberView("docket");
  selectCase(caseId);
}

function selectCaseFromEl(el) {
  const caseId = el?.dataset?.caseId;
  if (caseId) selectCase(caseId);
}

// ============================================================================
// Conflict Gate, Evidence Vault, Billing & Case Inspector
// ============================================================================
function renderConflictGatePanel(c, isClerk) {
  const cg = c.conflictGate || null;
  const badgeClass = cg?.status === "CLEAR" || cg?.status === "OVERRIDDEN" ? "emerald-badge" : cg?.status ? "gold-badge" : "navy-code-badge";
  return `
    <div style="border-left:4px solid var(--gold);background:#fffbeb;padding:12px;border-radius:10px;border:1px solid #fde68a;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
        <h4 style="margin:0;color:var(--navy);">Conflict-of-Interest Gate</h4>
        <span class="${badgeClass}">${cg ? `${esc(cg.status)}${cg.matchedCaseId ? ` • ${esc(cg.matchedCaseId)}` : ""}` : "NOT CHECKED"}</span>
      </div>
      ${cg?.reason ? `<p style="margin:0 0 8px;font-size:12px;color:#92400e;">${esc(cg.reason)}</p>` : ""}
      <div class="applicant-form" style="margin-bottom:8px;background:#fff;">
        <div class="form-field"><label for="cgPartyName">Client Name</label><input id="cgPartyName" type="text" ${isClerk ? "disabled" : ""} /></div>
        <div class="form-field"><label for="cgPartyCnic">Client CNIC (hashed)</label><input id="cgPartyCnic" type="text" placeholder="13 digits" ${isClerk ? "disabled" : ""} /></div>
        <div class="form-field"><label for="cgOppName">Opposing Name</label><input id="cgOppName" type="text" ${isClerk ? "disabled" : ""} /></div>
        <div class="form-field"><label for="cgOppCnic">Opposing CNIC (hashed)</label><input id="cgOppCnic" type="text" placeholder="13 digits" ${isClerk ? "disabled" : ""} /></div>
      </div>
      <textarea id="cgOverrideJust" rows="2" class="textarea-input" placeholder="Override justification (min 15 chars if flagged)..." ${isClerk ? "disabled" : ""} style="margin-bottom:8px;background:#fff;">${esc(cg?.overrideJustification || "")}</textarea>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-secondary" data-case-id="${esc(c.caseId)}" ${isClerk ? "disabled" : ""} onclick="runConflictGate(this.dataset.caseId, 'check')">Run Conflict Check</button>
        <button type="button" class="btn btn-emerald" data-case-id="${esc(c.caseId)}" ${isClerk ? "disabled" : ""} onclick="runConflictGate(this.dataset.caseId, 'accept')">Accept Brief</button>
      </div>
    </div>`;
}

async function runConflictGate(caseId, action) {
  hideChamberAlert();
  try {
    const resp = await fetch("/api/conflicts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caseId, action,
        partyName: document.getElementById("cgPartyName").value,
        partyCnic: document.getElementById("cgPartyCnic").value,
        opposingPartyName: document.getElementById("cgOppName").value,
        opposingPartyCnic: document.getElementById("cgOppCnic").value,
        overrideJustification: document.getElementById("cgOverrideJust").value
      })
    });
    if (resp.status === 401) return showLogin();
    const data = await resp.json();
    if (!resp.ok) {
      if (data?.conflict?.status) return showChamberAlert(`${data.conflict.status}: ${data.conflict.reason}`);
      throw new Error(data?.error || "Conflict gate check failed.");
    }
    showChamberAlert(`Conflict Gate: ${data.conflict.status} — ${data.conflict.reason}`, data.conflict.status === "CLEAR" || data.conflict.status === "OVERRIDDEN");
    await loadChamberDocket();
  } catch (err) {
    showChamberAlert(err?.message || "Conflict gate failed.");
  }
}

async function loadCaseEvidence(caseId) {
  activeEvidenceList = [];
  try {
    const resp = await fetch(`/api/evidence?caseId=${encodeURIComponent(caseId)}`, { cache: "no-store" });
    if (resp.status === 401) return showLogin();
    if (resp.ok) activeEvidenceList = (await resp.json()).evidence || [];
  } catch { activeEvidenceList = []; }
  renderChamberEvidencePanel(caseId);
}

function renderChamberEvidencePanel(caseId) {
  const host = document.getElementById("chamberEvidenceHost");
  if (!host) return;
  const isClerk = chamberUser?.role === "chamber_clerk";
  host.innerHTML = `
    <div style="border-left:4px solid var(--emerald);padding-left:12px;">
      <h4 style="margin:0 0 8px;color:var(--navy);">Tamper-Proof Evidence Vault (${activeEvidenceList.length} sealed)</h4>
      ${!isClerk ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;"><input id="chamberVaultFile" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" style="font-size:12px;" /><button type="button" class="btn btn-navy" data-case-id="${esc(caseId)}" onclick="chamberUploadEvidence(this.dataset.caseId)">Seal Advocate Evidence</button></div>` : ""}
      <div style="display:grid;gap:8px;">
        ${activeEvidenceList.map((e) => `
          <div class="audit-row">
            <div style="display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;"><strong>${esc(e.fileName)} (v${esc(e.version)})</strong><span class="emerald-badge">${esc(e.evidenceId)} • ${esc(e.uploaderRole)}</span></div>
            <div style="margin-top:4px;">SHA-256: <code class="mono-code">${esc(e.sha256)}</code></div>
            <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              <input id="ch-verify-file-${esc(e.evidenceId)}" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" style="font-size:11px;" ${isClerk ? "disabled" : ""} />
              <button type="button" class="btn btn-secondary" data-case-id="${esc(caseId)}" data-evidence-id="${esc(e.evidenceId)}" style="padding:4px 10px;font-size:11px;" ${isClerk ? "disabled" : ""} onclick="chamberVerifyEvidence(this)">Verify Integrity</button>
              <span id="ch-verify-res-${esc(e.evidenceId)}" style="font-size:11.5px;"></span>
            </div>
          </div>`).join("") || `<p style="margin:0;font-size:12px;color:var(--text-muted);">No vault evidence sealed yet.</p>`}
      </div>
    </div>`;
}

async function chamberUploadEvidence(caseId) {
  const file = document.getElementById("chamberVaultFile")?.files?.[0];
  if (!file || !ALLOWED_VAULT_EXT_RE.test(file.name) || file.size > MAX_VAULT_BYTES) return showChamberAlert("Select PDF/JPG/PNG/WEBP <= 4 MB.");
  try {
    const contentBase64 = await fileToBase64(file);
    const resp = await fetch("/api/evidence", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caseId, fileName: file.name, mimeType: file.type, contentBase64, documentType: "chamber_filing_evidence" })
    });
    if (resp.status === 401) return showLogin();
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || "Upload failed.");
    showChamberAlert(`Evidence sealed (v${data.evidence.version}).`, true);
    await loadChamberDocket();
  } catch (err) { showChamberAlert(err?.message || "Upload failed."); }
}

async function chamberVerifyEvidence(btnEl) {
  const caseId = btnEl?.dataset?.caseId;
  const evidenceId = btnEl?.dataset?.evidenceId;
  const file = document.getElementById(`ch-verify-file-${evidenceId}`)?.files?.[0];
  const outEl = document.getElementById(`ch-verify-res-${evidenceId}`);
  if (!file || !ALLOWED_VAULT_EXT_RE.test(file.name) || file.size > MAX_VAULT_BYTES) return (outEl.textContent = "Invalid file.");
  try {
    const contentBase64 = await fileToBase64(file);
    const resp = await fetch("/api/evidence/verify", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caseId, evidenceId, fileName: file.name, mimeType: file.type, contentBase64 })
    });
    if (resp.status === 401) return showLogin();
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || "Verification failed.");
    outEl.innerHTML = data.verified ? `<span class="emerald-badge">MATCH</span>` : `<span class="gold-badge" style="background:#fef2f2;color:#991b1b;">TAMPERED</span>`;
    await loadChamberDocket();
  } catch (err) { outEl.textContent = err?.message || "Verification failed."; }
}

async function loadCaseBilling(caseId) {
  activeCaseLedger = null;
  try {
    const resp = await fetch(`/api/billing?caseId=${encodeURIComponent(caseId)}`, { cache: "no-store" });
    if (resp.status === 401) return showLogin();
    if (resp.ok) {
      const data = await resp.json();
      activeCaseLedger = data.ledger || null;
      if (data.summary) chamberBillingSummary = data.summary;
      renderRadarCounters();
    }
  } catch { activeCaseLedger = null; }
  renderCaseBillingPane(caseId);
}

function renderCaseBillingPane(caseId) {
  const host = document.getElementById("subtab-pane-billing");
  if (!host) return;
  const isClerk = chamberUser?.role === "chamber_clerk";
  const l = activeCaseLedger || { totalAgreedFeePKR: 0, totalPaidPKR: 0, balanceDuePKR: 0, totalExpensesPKR: 0, installments: [], expenseReimbursements: [] };
  host.innerHTML = `
    <div style="display:grid;gap:14px;">
      <div class="radar-counters">
        <span class="navy-code-badge">Agreed: ${esc(formatPkr(l.totalAgreedFeePKR))}</span>
        <span class="emerald-badge">Paid: ${esc(formatPkr(l.totalPaidPKR))}</span>
        <span class="gold-badge">Due: ${esc(formatPkr(l.balanceDuePKR))}</span>
        <span class="navy-code-badge">Expenses: ${esc(formatPkr(l.totalExpensesPKR))}</span>
      </div>
      <div style="background:var(--bg-page);padding:12px;border-radius:10px;border:1px solid var(--border);display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;">
        <div class="form-field" style="flex:1;min-width:180px;"><label for="bilAgreedFee">Agreed Fee (PKR)</label><input id="bilAgreedFee" type="number" min="0" value="${Number(l.totalAgreedFeePKR || 0)}" ${isClerk ? "disabled" : ""} /></div>
        <button type="button" class="btn btn-navy" data-case-id="${esc(caseId)}" ${isClerk ? "disabled" : ""} onclick="saveAgreedFee(this.dataset.caseId)">Update Agreed Fee</button>
      </div>
      <div style="background:var(--bg-page);padding:12px;border-radius:10px;border:1px solid var(--border);">
        <div class="applicant-form" style="margin-bottom:8px;background:#fff;">
          <div class="form-field"><label for="bilInstAmt">Installment (PKR)</label><input id="bilInstAmt" type="number" min="1" /></div>
          <div class="form-field"><label for="bilInstDate">Date</label><input id="bilInstDate" type="date" value="${new Date().toISOString().slice(0, 10)}" /></div>
          <div class="form-field"><label for="bilInstMethod">Method</label><select id="bilInstMethod" class="select-input"><option value="bank_transfer">Bank Transfer</option><option value="cash">Cash</option><option value="cheque">Cheque</option><option value="easypaisa_jazzcash">Easypaisa / JazzCash</option></select></div>
          <div class="form-field"><label for="bilInstRef">Receipt Ref</label><input id="bilInstRef" type="text" /></div>
          <div class="form-field"><label for="bilInstDesc">Description</label><input id="bilInstDesc" type="text" /></div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary" data-case-id="${esc(caseId)}" onclick="submitInstallment(this.dataset.caseId, 'draft_receipt')">Draft Pending Receipt</button>
          <button type="button" class="btn btn-emerald" data-case-id="${esc(caseId)}" ${isClerk ? "disabled" : ""} onclick="submitInstallment(this.dataset.caseId, 'add_paid_installment')">Record Paid Installment</button>
        </div>
      </div>
      <div style="background:var(--bg-page);padding:12px;border-radius:10px;border:1px solid var(--border);">
        <div class="applicant-form" style="margin-bottom:8px;background:#fff;">
          <div class="form-field"><label for="bilExpCat">Expense Category</label><select id="bilExpCat" class="select-input"><option value="court_fees">Court Fees</option><option value="stamp_paper">Stamp Paper</option><option value="clerk_charges">Clerk Charges</option><option value="process_fee">Process Fee</option><option value="other">Other</option></select></div>
          <div class="form-field"><label for="bilExpAmt">Amount (PKR)</label><input id="bilExpAmt" type="number" min="1" /></div>
          <div class="form-field"><label for="bilExpDate">Date</label><input id="bilExpDate" type="date" value="${new Date().toISOString().slice(0, 10)}" /></div>
          <div class="form-field"><label for="bilExpDesc">Description</label><input id="bilExpDesc" type="text" /></div>
        </div>
        <button type="button" class="btn btn-navy" data-case-id="${esc(caseId)}" onclick="submitExpense(this.dataset.caseId)">Log Expense</button>
      </div>
      <div style="display:grid;gap:6px;">
        ${(l.installments || []).map((inst) => `
          <div class="audit-row" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div><code class="mono-code">${esc(inst.receiptRef || inst.entryId)}</code> • <strong>${esc(formatPkr(inst.amountPKR))}</strong> • <span class="${inst.status === "paid" ? "emerald-badge" : "gold-badge"}">${esc(inst.status.toUpperCase())}</span></div>
            <div style="display:flex;gap:6px;">
              <a class="btn btn-secondary" style="padding:4px 9px;font-size:11px;" href="/api/billing?caseId=${encodeURIComponent(caseId)}&receiptEntryId=${encodeURIComponent(inst.entryId)}&format=html" target="_blank" rel="noopener noreferrer">Receipt</a>
              ${inst.status === "pending" && !isClerk ? `<button type="button" class="btn btn-emerald" style="padding:4px 9px;font-size:11px;" data-case-id="${esc(caseId)}" data-entry-id="${esc(inst.entryId)}" onclick="markInstallmentPaid(this)">Mark Paid</button>` : ""}
              ${inst.status !== "void" && !isClerk ? `<button type="button" class="btn btn-danger-solid" style="padding:4px 9px;font-size:11px;" data-case-id="${esc(caseId)}" data-entry-id="${esc(inst.entryId)}" onclick="voidBillingEntry(this)">Void</button>` : ""}
            </div>
          </div>`).join("")}
      </div>
    </div>`;
}

async function saveAgreedFee(caseId) {
  try {
    const resp = await fetch("/api/billing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ caseId, action: "set_agreed_fee", totalAgreedFeePKR: Number(document.getElementById("bilAgreedFee").value || 0) }) });
    if (resp.status === 401) return showLogin();
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error);
    await loadChamberDocket();
  } catch (err) { showChamberAlert(err?.message || "Failed."); }
}

async function submitInstallment(caseId, action) {
  try {
    const d = document.getElementById("bilInstDate").value;
    const resp = await fetch("/api/billing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ caseId, action, amountPKR: Number(document.getElementById("bilInstAmt").value || 0), date: d, dueDate: d, method: document.getElementById("bilInstMethod").value, receiptRef: document.getElementById("bilInstRef").value, description: document.getElementById("bilInstDesc").value }) });
    if (resp.status === 401) return showLogin();
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error);
    await loadChamberDocket();
  } catch (err) { showChamberAlert(err?.message || "Failed."); }
}

async function submitExpense(caseId) {
  try {
    const resp = await fetch("/api/billing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ caseId, action: "add_expense", category: document.getElementById("bilExpCat").value, amountPKR: Number(document.getElementById("bilExpAmt").value || 0), date: document.getElementById("bilExpDate").value, description: document.getElementById("bilExpDesc").value }) });
    if (resp.status === 401) return showLogin();
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error);
    await loadChamberDocket();
  } catch (err) { showChamberAlert(err?.message || "Failed."); }
}

async function markInstallmentPaid(btnEl) {
  try {
    const resp = await fetch("/api/billing", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ caseId: btnEl.dataset.caseId, entryId: btnEl.dataset.entryId, action: "mark_paid" }) });
    if (resp.status === 401) return showLogin();
    if (!resp.ok) throw new Error((await resp.json())?.error);
    await loadChamberDocket();
  } catch (err) { showChamberAlert(err?.message || "Failed."); }
}

async function voidBillingEntry(btnEl) {
  const voidReason = window.prompt("Enter void reason (min 5 chars):");
  if (!voidReason) return;
  try {
    const resp = await fetch("/api/billing", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ caseId: btnEl.dataset.caseId, entryId: btnEl.dataset.entryId, action: "void_entry", voidReason }) });
    if (resp.status === 401) return showLogin();
    if (!resp.ok) throw new Error((await resp.json())?.error);
    await loadChamberDocket();
  } catch (err) { showChamberAlert(err?.message || "Failed."); }
}

async function selectCase(caseId) {
  selectedCaseId = caseId;
  renderDocketList();
  const c = docketCases.find((item) => item.caseId === caseId);
  if (!c) return;

  const isClerk = chamberUser?.role === "chamber_clerk";
  const hr = c.hearingRadar || {};
  const laws = Array.isArray(c.analysis?.applicable_laws) ? c.analysis.applicable_laws : [];
  const orders = Array.isArray(hr.previousOrders) ? hr.previousOrders : [];
  const logs = Array.isArray(c.auditLog) ? c.auditLog : [];

  document.getElementById("caseInspector").innerHTML = `
    <div style="display:grid;gap:16px;">
      <div style="border-bottom:1px solid var(--border);padding-bottom:12px;">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <span class="navy-code-badge">${esc(c.caseId)}</span>
          <div style="display:flex;gap:6px;"><span class="${urgencyBadgeClass(hr.urgencyStatus)}">${esc(hr.urgencyStatus || "NORMAL")}</span><span class="emerald-badge">${esc(c.consentToken)}</span></div>
        </div>
        <h3 style="margin:8px 0 4px;color:var(--navy);">${esc(c.analysis?.issue_summary || "Consented Matter")}</h3>
        <p style="margin:0;font-size:12.5px;color:var(--text-muted);">${esc(c.jurisdiction?.district)}, ${esc(c.jurisdiction?.province)} | Incident: ${esc(c.incidentDate)} | Adjournments: ${hr.adjournmentCount || 0}</p>
      </div>

      <div class="filter-pills">
        <button type="button" id="subtab-btn-overview" class="filter-pill ${activeCaseSubTab === "overview" ? "active" : ""}" onclick="switchCaseSubTab('overview')">Overview &amp; Verification</button>
        <button type="button" id="subtab-btn-hearing" class="filter-pill ${activeCaseSubTab === "hearing" ? "active" : ""}" onclick="switchCaseSubTab('hearing')">Hearing &amp; Limitation</button>
        <button type="button" id="subtab-btn-billing" class="filter-pill ${activeCaseSubTab === "billing" ? "active" : ""}" onclick="switchCaseSubTab('billing')">Billing &amp; Ledger</button>
      </div>

      <div id="subtab-pane-overview" class="${activeCaseSubTab === "overview" ? "" : "hidden"}" style="display:grid;gap:16px;">
        <p style="margin:0;font-size:13px;background:var(--bg-page);padding:10px;border-radius:8px;border:1px solid var(--border);">${esc(c.narrative)}</p>
        ${renderConflictGatePanel(c, isClerk)}
        <div id="chamberEvidenceHost"></div>
        <div style="border-left:4px solid var(--navy);padding-left:12px;">
          <h4 style="margin:0 0 8px;color:var(--navy);">AI Candidate Sections — Manual Verification</h4>
          <div style="display:grid;gap:8px;">
            ${laws.map((l, idx) => `
              <div style="background:var(--bg-page);border:1px solid var(--border);border-radius:10px;padding:10px;">
                <label style="display:flex;align-items:flex-start;gap:8px;font-size:13px;">
                  <input type="checkbox" class="cand-verify-chk" data-index="${idx}" data-section-id="${esc(l.sectionId || `SEC-${idx + 1}`)}" ${l.verifiedByLawyer ? "checked" : ""} ${isClerk ? "disabled" : ""} style="width:auto;margin-top:3px;" />
                  <span><strong class="mono-code">${esc(l.code)}</strong> — ${esc(l.title)}<br/><small style="color:var(--text-muted);">${esc(l.explanation)}</small></span>
                </label>
                <input type="text" class="cand-verify-note text-input" value="${esc(l.verificationNote || "")}" placeholder="Verification note..." ${isClerk ? "disabled" : ""} style="margin-top:6px;padding:6px;font-size:12px;" />
              </div>`).join("")}
          </div>
          <div style="margin-top:10px;display:grid;gap:8px;">
            <textarea id="lawyerOverrideNotes" rows="2" class="textarea-input" placeholder="Lawyer Override Notes..." ${isClerk ? "disabled" : ""}>${esc(c.lawyerVerification?.overrideNotes || "")}</textarea>
            <textarea id="lawyerApprovedDraft" rows="4" class="textarea-input mono-code" style="font-size:12px;" ${isClerk ? "disabled" : ""}>${esc(c.lawyerVerification?.approvedDraft || c.analysis?.draft_application || "")}</textarea>
            ${!isClerk ? `<button type="button" class="btn btn-navy" data-case-id="${esc(c.caseId)}" onclick="submitLawyerVerification(this.dataset.caseId)">Approve &amp; Verify for Filing</button>` : ""}
          </div>
        </div>
      </div>

      <div id="subtab-pane-hearing" class="${activeCaseSubTab === "hearing" ? "" : "hidden"}" style="display:grid;gap:14px;">
        <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:12px;">
          <strong>${esc(hr.urgencyStatus || "NORMAL")} (${typeof hr.daysRemaining === "number" ? `${hr.daysRemaining}d` : "N/A"} • ${esc(hr.deadlineType || "NONE")})</strong>
          <p style="margin:4px 0 0;font-size:11.5px;color:#92400e;">${esc(hr.limitationDisclaimer || "")}</p>
        </div>
        <div class="applicant-form" style="margin-bottom:0;">
          <div class="form-field"><label for="hrStatus">Status</label><select id="hrStatus" class="select-input"><option value="pending_intake" ${hr.status === "pending_intake" ? "selected" : ""}>Pending Intake</option><option value="upcoming" ${hr.status === "upcoming" ? "selected" : ""}>Upcoming</option><option value="adjourned" ${hr.status === "adjourned" ? "selected" : ""}>Adjourned</option><option value="order_passed" ${hr.status === "order_passed" ? "selected" : ""}>Order Passed</option></select></div>
          <div class="form-field"><label for="hrHearingDate">Hearing Date</label><input id="hrHearingDate" type="date" value="${esc(hr.hearingDate || "")}" /></div>
          <div class="form-field"><label for="hrNextReason">Next Date Reason</label><input id="hrNextReason" type="text" value="${esc(hr.nextDateReason || "")}" /></div>
          <div class="form-field"><label for="hrInterimExpiry">Interim Expiry</label><input id="hrInterimExpiry" type="date" value="${esc(hr.interimOrderExpiry || "")}" /></div>
          <div class="form-field"><label for="hrStatDeadline">Statutory Deadline</label><input id="hrStatDeadline" type="date" value="${esc(hr.statutoryDeadlineDate || "")}" /></div>
          <div class="form-field"><label for="hrAdjournCount">Adjournments</label><input id="hrAdjournCount" type="number" min="0" value="${Number(hr.adjournmentCount || 0)}" /></div>
          <div class="form-field"><label for="hrCourtRoom">Court</label><input id="hrCourtRoom" type="text" value="${esc(hr.courtRoom || "")}" /></div>
          <div class="form-field"><label for="hrNextAction">Next Action</label><input id="hrNextAction" type="text" value="${esc(hr.nextAction || "")}" /></div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input id="hrOrderSummary" type="text" class="text-input" style="flex:1;" placeholder="Order / proceedings summary..." />
          <button type="button" class="btn btn-gold" data-case-id="${esc(c.caseId)}" onclick="submitHearingUpdate(this.dataset.caseId)">Save Hearing Update</button>
        </div>
        <div style="display:grid;gap:6px;">
          ${orders.map((o) => `<div class="audit-row"><code class="mono-code">${esc(o.date)}</code> • <strong>${esc(o.outcome)}</strong>: ${esc(o.summary)}</div>`).join("")}
        </div>
      </div>

      <div id="subtab-pane-billing" class="${activeCaseSubTab === "billing" ? "" : "hidden"}"></div>

      <div>
        <h4 style="margin:0 0 6px;font-size:13px;color:var(--navy);">Audit Log</h4>
        <div style="display:grid;gap:6px;max-height:170px;overflow-y:auto;">
          ${logs.slice().reverse().map((l) => `<div class="audit-row"><code class="mono-code">${esc(l.timestamp)}</code> • <strong>${esc(l.action)}</strong> — ${esc(l.details)}</div>`).join("")}
        </div>
      </div>
    </div>`;

  await Promise.all([loadCaseEvidence(caseId), loadCaseBilling(caseId)]);
}

async function submitLawyerVerification(caseId) {
  const checkboxes = Array.from(document.querySelectorAll(".cand-verify-chk"));
  const notes = Array.from(document.querySelectorAll(".cand-verify-note"));
  const verifications = checkboxes.map((chk, idx) => ({ index: idx, sectionId: chk.dataset.sectionId, verifiedByLawyer: chk.checked, verificationNote: notes[idx]?.value || "" }));
  try {
    const resp = await fetch("/api/cases", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ caseId, action: "verify_sections", verifications, overrideNotes: document.getElementById("lawyerOverrideNotes").value.trim(), approvedDraft: document.getElementById("lawyerApprovedDraft").value }) });
    if (resp.status === 401) return showLogin();
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error);
    showChamberAlert("Sections verified & override saved.", true);
    await loadChamberDocket();
  } catch (err) { showChamberAlert(err?.message || "Verification failed."); }
}

async function submitHearingUpdate(caseId) {
  try {
    const resp = await fetch("/api/cases", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ caseId, action: "update_hearing", status: document.getElementById("hrStatus").value, hearingDate: document.getElementById("hrHearingDate").value || null, nextDateReason: document.getElementById("hrNextReason").value, interimOrderExpiry: document.getElementById("hrInterimExpiry").value || null, statutoryDeadlineDate: document.getElementById("hrStatDeadline").value || null, adjournmentCount: document.getElementById("hrAdjournCount").value, courtRoom: document.getElementById("hrCourtRoom").value, nextAction: document.getElementById("hrNextAction").value, orderSummary: document.getElementById("hrOrderSummary").value }) });
    if (resp.status === 401) return showLogin();
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error);
    showChamberAlert("Hearing & limitation radar updated.", true);
    await loadChamberDocket();
  } catch (err) { showChamberAlert(err?.message || "Update failed."); }
}

async function saveAdvocateProfile(e) {
  e.preventDefault();
  try {
    const resp = await fetch("/api/advocates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: document.getElementById("advNameInput").value, barCouncilId: document.getElementById("advBarIdInput").value, provinces: [document.getElementById("advProvinceInput").value.trim()], districts: document.getElementById("advDistrictsInput").value.split(",").map((s) => s.trim()).filter(Boolean), practiceAreas: ["criminal_homicide", "land_encroachment", "civil", "family", "cyber_peca", "consumer_labour"], chamberAddress: document.getElementById("advAddressInput").value, available: document.getElementById("advAvailableCheck").checked }) });
    if (resp.status === 401) return showLogin();
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error);
    showChamberAlert(`Profile '${data.advocate.name}' saved for chamber ${chamberUser?.chamberId}.`, true);
  } catch (err) { showChamberAlert(err?.message || "Profile save failed."); }
}

document.addEventListener("DOMContentLoaded", checkChamberSession);