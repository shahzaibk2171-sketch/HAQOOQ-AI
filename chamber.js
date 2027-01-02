// ============================================================================
// HAQOOQ-AI Advocate Chamber OS — Partner-Grade Workspace Controller
// ============================================================================
const STATE = {
  user: null,
  chamberToken: null,
  module: "overview", // overview | docket | hearings | limitation | conflicts | evidence | billing | tasks | drafts | settings
  cases: [],
  radar: [],
  tasks: [],
  billingSummary: { totalReceivablesPKR: 0, collectedThisMonthPKR: 0, overdueCount: 0, caseSummaries: [] },
  health: null,
  selectedCaseId: null,
  drawerCaseId: null,
  drawerTab: "brief", // brief | hearings | evidence | billing | audit
  docketStatusFilter: "",
  limitationTierFilter: "",
  taskStatusFilter: "",
  searchQuery: "",
  matterFilter: "",
  caseEvidenceMap: {},
  caseBillingMap: {},
  caseConflictsMap: {},
  activePrecedentKey: "vakalatnama"
};

const MAX_VAULT_BYTES = 4 * 1024 * 1024;
const ALLOWED_VAULT_EXT_RE = /\.(pdf|jpe?g|png|webp)$/i;

const MODULE_META = {
  overview: { title: "Overview", sub: "Chamber KPIs, Today's Cause List & urgent limitation radar", cta: "+ Add Case" },
  docket: { title: "Active Docket", sub: "Chamber matters filtered by court, practice area & status", cta: "+ Add Case" },
  hearings: { title: "Cause List & Hearings", sub: "Courtrooms, benches, adjournments & next-date orders", cta: "Log Hearing Update" },
  limitation: { title: "Limitation Radar", sub: "Statutory filing windows & interim stay/bail expiry", cta: "Open Cause List" },
  conflicts: { title: "Conflict Gate & Audit", sub: "Party/CNIC-hash screening & chamber audit trail", cta: "Run Conflict Check" },
  evidence: { title: "Evidence Vault", sub: "SHA-256 chain-of-custody seals & integrity verification", cta: "Seal Evidence" },
  billing: { title: "Billing & Retainers", sub: "Tenant-isolated counsel fee ledger, installments & receipts", cta: "Export Billing CSV" },
  tasks: { title: "Team Tasks", sub: "Associates & clerks workflow queue with due dates", cta: "+ New Chamber Task" },
  drafts: { title: "Drafts & Precedents", sub: "Sindh / Pakistan High & District Court templates with local save", cta: "Copy Precedent" },
  settings: { title: "Advocate Profile & Settings", sub: "Bar Council availability, backups & session controls", cta: "Export JSON Backup" }
};

const PRECEDENTS = {
  vakalatnama: {
    title: "Vakalatnama (Power of Attorney — Sindh / District Courts)",
    body: `IN THE COURT OF [COURT_NAME], [DISTRICT]\nCase / Suit / Petition No. ________ of 2027\n\n[CLIENT_NAME] ................................. Petitioner / Plaintiff\nVERSUS\n[OPPOSING_PARTY] ............................ Respondent / Defendant\n\nVAKALATNAMA\n\nI/We, [CLIENT_NAME], adult, Muslim/Citizen of Pakistan, resident of [JURISDICTION], do hereby appoint and retain [ADVOCATE_NAME] (Bar License: [BAR_ID]) to appear, act, plead, file applications, compromises, withdraw, receive copies, and prosecute/defend the above-titled matter on my/our behalf in all stages.\n\nAccepted by Advocate: ____________________\nSignature / Thumb Impression of Client: ____________________\nCNIC: ____________________   Date: [TODAY]`
  },
  crpc22a: {
    title: "Application u/s 22-A & 22-B CrPC 1898 (Refusal to Register FIR)",
    body: `IN THE COURT OF LEARNED SESSIONS JUDGE / EX-OFFICIO JUSTICE OF PEACE, [DISTRICT]\nCr. Misc. Application No. ________ of 2027\n\n[CLIENT_NAME] r/o [JURISDICTION] .................. Applicant\nVERSUS\n1. SSP / District Police Officer, [DISTRICT]\n2. SHO, Police Station [AREA] ....................... Respondents\n\nAPPLICATION UNDER SECTION 22-A & 22-B CR.P.C. 1898\n\nRespectfully Sheweth:\n1. That the Applicant suffered a cognizable offence on [INCIDENT_DATE] (Case Ref: [CASE_ID]).\n2. Brief Facts: [NARRATIVE]\n3. That despite approaching Respondent No. 2, the SHO has failed/refused to register FIR u/s 154 CrPC 1898.\n\nPRAYER: It is respectfully prayed that Respondent No. 2 be directed to record the statement of the Applicant and register FIR strictly in accordance with law.\n\nApplicant through Counsel: [ADVOCATE_NAME] ([BAR_ID])\nDate: [TODAY]`
  },
  stay_o39: {
    title: "Injunction Application u/o XXXIX Rules 1 & 2 CPC 1908",
    body: `IN THE COURT OF SENIOR CIVIL JUDGE, [DISTRICT]\nCivil Suit No. ________ of 2027 (Ref: [CASE_ID])\n\n[CLIENT_NAME] vs. [OPPOSING_PARTY]\n\nAPPLICATION UNDER ORDER XXXIX RULES 1 & 2 READ WITH SECTION 151 CPC 1908\n\n1. That the Plaintiff holds a prima facie arguable case regarding property/subject matter situated in [JURISDICTION].\n2. That balance of convenience lies in favour of the Plaintiff and irreparable loss shall be caused if status quo is not maintained.\n\nPRAYER: Restrain the Defendants from dispossessing, alienating, or altering the suit property till final disposal of the suit.\n\nThrough Counsel: [ADVOCATE_NAME]   Date: [TODAY]`
  },
  adjournment: {
    title: "Application for Adjournment / Exemption from Personal Appearance",
    body: `IN THE COURT OF [COURT_NAME], [DISTRICT]\nMatter Ref: [CASE_ID]   Fixed for: [HEARING_DATE]\n\n[CLIENT_NAME] vs. [OPPOSING_PARTY]\n\nAPPLICATION FOR ADJOURNMENT\n\nRespectfully submitted that Counsel for the [CLIENT_NAME] is engaged before the Honourable High Court / unavailable due to unavoidable official engagement. In the interest of justice, the matter may kindly be adjourned to a short date.\n\nSubmitted by: [ADVOCATE_NAME] ([BAR_ID])   Date: [TODAY]`
  },
  legal_notice: {
    title: "Formal Legal Demand Notice (Civil / Consumer / Cheque)",
    body: `LEGAL NOTICE\nRef: [CASE_ID]   Date: [TODAY]\nTo: [OPPOSING_PARTY]\n\nUnder instructions from my client [CLIENT_NAME] of [JURISDICTION], you are hereby notified regarding the incident dated [INCIDENT_DATE]:\n[NARRATIVE]\n\nYou are called upon to rectify/settle the lawful claim within 15 days of receipt of this Notice, failing which my client shall initiate civil/criminal proceedings at your sole risk and cost.\n\n[ADVOCATE_NAME] — Advocate High Court ([BAR_ID])`
  }
};

// ============================================================================
// Utilities & Error Banner
// ============================================================================
function esc(v) {
  if (v === null || v === undefined) return "";
  return String(v)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function fmtPkr(n) {
  return `PKR ${Number(n || 0).toLocaleString("en-PK")}`;
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function showBanner(msg, type = "error") {
  const wrap = document.getElementById("globalAlertWrap");
  const el = document.getElementById("globalAlertBanner");
  if (!wrap || !el) return;
  const cls = type === "success" ? "banner banner-success" : type === "warn" ? "banner banner-warn" : "banner banner-error";
  el.className = cls;
  el.innerHTML = `<span>${esc(msg)}</span><button type="button" class="banner-close" onclick="hideBanner()">&times;</button>`;
  wrap.classList.remove("hidden");
}

function hideBanner() {
  document.getElementById("globalAlertWrap")?.classList.add("hidden");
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

async function apiJson(url, options = {}, _retried = false) {
  const token = STATE.chamberToken || window.__HAQOOQ_CHAMBER_TOKEN__ || null;
  const headers = { ...(options.headers || {}) };
  if (token && !headers.Authorization && !headers.authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const resp = await fetch(url, {
    cache: "no-store",
    credentials: "same-origin",
    ...options,
    headers
  });

  if (resp.status === 401) {
    if (!_retried && typeof window.refreshChamberBackendSession === "function") {
      try {
        const refreshed = await window.refreshChamberBackendSession();
        if (refreshed?.token) {
          STATE.chamberToken = refreshed.token;
          return await apiJson(url, options, true);
        }
      } catch {
        // Fall through to error banner
      }
    }
    throw Object.assign(
      new Error("Chamber API session unauthorized (401). Please sign out and sign in again."),
      { isAuth: true }
    );
  }

  const text = await resp.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Invalid response from ${url} (HTTP ${resp.status}).`);
  }
  if (!resp.ok) {
    throw new Error(data?.error || `Request failed (HTTP ${resp.status}).`);
  }
  return data;
}
// ============================================================================
// Authentication & Shell Initialization
// ============================================================================
async function checkChamberSession() {
  try {
    const resp = await fetch("/api/chamber-auth", { cache: "no-store" });
    const data = await resp.json();
    if (data.authenticated && data.user) {
      enterChamberApp(data.user);
    } else {
      showLoginGate();
    }
  } catch (err) {
    showLoginGate();
    const errEl = document.getElementById("chamberLoginError");
    if (errEl) {
      errEl.textContent = err?.message || "Unable to verify session.";
      errEl.classList.remove("hidden");
    }
  }
}

function showLoginGate() {
  STATE.user = null;
  document.getElementById("chamberLoginView").classList.remove("hidden");
  document.getElementById("chamberAppShell").classList.add("hidden");
}

function enterChamberApp(user) {
  STATE.user = user;
  document.getElementById("chamberLoginView").classList.add("hidden");
  document.getElementById("chamberAppShell").classList.remove("hidden");

  const chamberSel = document.getElementById("activeChamberDisplay");
  if (chamberSel) {
    chamberSel.innerHTML = `<option value="${esc(user.chamberId)}">${esc(user.chamberId)}</option><option value="__switch__">Switch Chamber ID...</option>`;
    chamberSel.value = user.chamberId;
  }

  document.getElementById("sidebarUserCard").innerHTML = `
    <strong>${esc(user.name)}</strong>
    <small>${esc(user.role)} • ${esc(user.chamberId)}</small>
  `;

  syncAndCheckHealth();
}

function handleChamberSwitchPrompt(val) {
  if (val === "__switch__") {
    chamberLogout();
  }
}

async function handleChamberLogin(e) {
  e.preventDefault();
  const errEl = document.getElementById("chamberLoginError");
  errEl.classList.add("hidden");
  const btn = document.getElementById("chamberLoginBtn");
  btn.disabled = true;

  try {
    const resp = await fetch("/api/chamber-auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "login",
        chamberId: document.getElementById("chamberIdInput").value.trim(),
        email: document.getElementById("chamberEmail").value.trim(),
        passcode: document.getElementById("chamberPasscode").value,
        role: document.getElementById("chamberRoleSelect").value
      })
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || "Authentication failed.");
    enterChamberApp(data.user);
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
    showLoginGate();
  }
}

// ============================================================================
// Sync & Health Check
// ============================================================================
async function syncAndCheckHealth() {
  hideBanner();
  const dot = document.getElementById("healthDot");
  const lbl = document.getElementById("healthLabel");
  lbl.textContent = "Syncing";

  try {
    const [casesRes, billingRes, tasksRes, healthRes] = await Promise.allSettled([
      apiJson("/api/cases"),
      apiJson("/api/billing"),
      apiJson("/api/chamber-tasks"),
      fetch("/api/health", { cache: "no-store" }).then(async (r) => ({ ok: r.ok, data: await r.json() }))
    ]);

    if (casesRes.status === "fulfilled") {
      const activeChamber = STATE.user?.chamberId;
      STATE.cases = (casesRes.value.cases || []).filter(
        (c) => c && c.chamberId === activeChamber && c.source === "chamber"
      );
      const ownedIds = new Set(STATE.cases.map((c) => c.caseId));
      STATE.radar = (casesRes.value.limitationRadar || []).filter((r) => ownedIds.has(r.caseId));
      if (!STATE.selectedCaseId && STATE.cases.length) {
        STATE.selectedCaseId = STATE.cases[0].caseId;
      }
    } else if (!casesRes.reason?.isAuth) {
      showBanner(`Docket sync error: ${casesRes.reason?.message}`);
    }

    if (billingRes.status === "fulfilled" && billingRes.value.summary) {
      STATE.billingSummary = billingRes.value.summary;
    } else if (billingRes.status === "rejected" && !billingRes.reason?.isAuth) {
      showBanner(`Billing sync error: ${billingRes.reason?.message}`);
    }

    if (tasksRes.status === "fulfilled") {
      STATE.tasks = tasksRes.value.tasks || [];
    }

    if (healthRes.status === "fulfilled") {
      STATE.health = healthRes.value.data;
      const isReady = STATE.health?.status === "ready";
      dot.className = `health-dot ${isReady ? "ready" : "degraded"}`;
      lbl.textContent = isReady ? `Live • ${STATE.health.storage?.driver || "ok"}` : "Degraded";
    } else {
      dot.className = "health-dot error";
      lbl.textContent = "Offline";
    }

    updateSidebarBadges();
    renderCurrentModule();
    if (STATE.drawerCaseId) renderDrawerBody(STATE.drawerCaseId);
  } catch (err) {
    dot.className = "health-dot error";
    lbl.textContent = "Error";
    showBanner(err?.message || "Sync failed.");
  }
}

function updateSidebarBadges() {
  document.getElementById("navCountDocket").textContent = STATE.cases.length;
  const criticalCount = STATE.radar.filter((r) => r.urgencyStatus === "CRITICAL").length;
  const critEl = document.getElementById("navCountCritical");
  critEl.textContent = criticalCount;
  critEl.classList.toggle("hidden", criticalCount === 0);
  document.getElementById("navCountTasks").textContent = STATE.tasks.filter((t) => t.status !== "done").length;
}

// ============================================================================
// Navigation, Filtering & Top Command Bar
// ============================================================================
function toggleMobileSidebar(open) {
  document.getElementById("chamberSidebar")?.classList.toggle("open", open);
  document.getElementById("sidebarBackdrop")?.classList.toggle("hidden", !open);
}

function navigateModule(mod) {
  STATE.module = mod;
  toggleMobileSidebar(false);

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.module === mod);
  });

  const meta = MODULE_META[mod] || MODULE_META.overview;
  document.getElementById("cmdModuleTitle").textContent = meta.title;
  document.getElementById("cmdModuleSub").textContent = `${STATE.user?.chamberId || "chamber"} • ${meta.sub}`;
  document.getElementById("cmdPrimaryCta").textContent = meta.cta;

  renderCurrentModule();
}

function triggerPrimaryCta() {
  const m = STATE.module;
  if (m === "overview") return openAddCaseModal();
  if (m === "docket") return openAddCaseModal();
  if (m === "hearings") return document.getElementById("hearingFormAnchor")?.scrollIntoView({ behavior: "smooth" });
  if (m === "limitation") return navigateModule("docket");
  if (m === "conflicts") return runConflictCheck(STATE.selectedCaseId, "check");
  if (m === "evidence") return document.getElementById("evUploadInput")?.click();
  if (m === "billing") return exportChamberBackup("csv");
  if (m === "tasks") return document.getElementById("tskTitle")?.focus();
  if (m === "drafts") return copyPrecedentText();
  if (m === "settings") return exportChamberBackup("json");
}

function handleGlobalFilterChange() {
  STATE.searchQuery = (document.getElementById("globalSearchInput")?.value || "").trim().toLowerCase();
  STATE.matterFilter = document.getElementById("globalMatterFilter")?.value || "";
  renderCurrentModule();
}

function resetGlobalFilters() {
  STATE.searchQuery = "";
  STATE.matterFilter = "";
  STATE.docketStatusFilter = "";
  STATE.limitationTierFilter = "";
  STATE.taskStatusFilter = "";
  document.getElementById("globalSearchInput").value = "";
  document.getElementById("globalMatterFilter").value = "";
  renderCurrentModule();
}

function getFilteredCases() {
  return STATE.cases.filter((c) => {
    if (STATE.docketStatusFilter && (c.hearingRadar?.status || "pending_intake") !== STATE.docketStatusFilter) return false;
    if (STATE.matterFilter === "sindh_hyd") {
      const hay = `${c.jurisdiction?.province || ""} ${c.jurisdiction?.district || ""}`.toLowerCase();
      if (!hay.includes("sindh") && !hay.includes("hyderabad")) return false;
    } else if (STATE.matterFilter && c.practiceArea !== STATE.matterFilter) {
      return false;
    }
    if (STATE.searchQuery) {
      const lawsTxt = (c.analysis?.applicable_laws || []).map((l) => `${l.code} ${l.title}`).join(" ");
      const blob = `${c.caseId} ${c.jurisdiction?.province} ${c.jurisdiction?.district} ${c.jurisdiction?.tehsilOrArea} ${c.practiceArea} ${c.analysis?.issue_summary} ${c.narrative} ${lawsTxt}`.toLowerCase();
      if (!blob.includes(STATE.searchQuery)) return false;
    }
    return true;
  });
}

function getCaseDisplayDate(c) {
  return c.hearingRadar?.hearingDate || c.hearingRadar?.nextHearingDate || null;
}

function urgencyBadge(u) {
  if (u === "CRITICAL") return "badge badge-crimson";
  if (u === "UPCOMING") return "badge badge-gold";
  return "badge badge-emerald";
}

function statusBadge(s) {
  if (s === "upcoming") return "badge badge-emerald";
  if (s === "adjourned") return "badge badge-gold";
  if (s === "order_passed") return "badge badge-navy";
  return "badge badge-slate";
}

function getSelectedCase() {
  const filtered = getFilteredCases();
  const found = filtered.find((c) => c.caseId === STATE.selectedCaseId) || STATE.cases.find((c) => c.caseId === STATE.selectedCaseId);
  if (found) return found;
  if (filtered.length) {
    STATE.selectedCaseId = filtered[0].caseId;
    return filtered[0];
  }
  return null;
}

function caseSelectorHtml(selectedId, onChangeFnName) {
  if (!STATE.cases.length) return "";
  return `
    <select class="cmd-select" onchange="${onChangeFnName}(this.value)" aria-label="Select Active Case">
      ${STATE.cases.map((c) => `<option value="${esc(c.caseId)}" ${c.caseId === selectedId ? "selected" : ""}>${esc(c.caseId)} — ${esc((c.analysis?.issue_summary || c.practiceArea).slice(0, 48))}</option>`).join("")}
    </select>
  `;
}

// ============================================================================
// Module Dispatcher
// ============================================================================
function renderCurrentModule() {
  const vp = document.getElementById("moduleViewport");
  if (!vp) return;
  const mod = STATE.module;
  if (mod === "overview") return renderOverview(vp);
  if (mod === "docket") return renderActiveDocket(vp);
  if (mod === "hearings") return renderHearingsModule(vp);
  if (mod === "limitation") return renderLimitationModule(vp);
  if (mod === "conflicts") return renderConflictsModule(vp);
  if (mod === "evidence") return renderEvidenceModule(vp);
  if (mod === "billing") return renderBillingModule(vp);
  if (mod === "tasks") return renderTasksModule(vp);
  if (mod === "drafts") return renderDraftsModule(vp);
  if (mod === "settings") return renderSettingsModule(vp);
}

// ============================================================================
// 1. OVERVIEW MODULE
// ============================================================================
function renderOverview(vp) {
  const filtered = getFilteredCases();
  const today = todayIso();
  const todaysHearings = filtered.filter((c) => getCaseDisplayDate(c) === today);
  const upcomingHearings = filtered
    .filter((c) => getCaseDisplayDate(c))
    .sort((a, b) => String(getCaseDisplayDate(a)).localeCompare(String(getCaseDisplayDate(b))))
    .slice(0, 6);

  const urgentAlerts = STATE.radar.filter((r) => r.urgencyStatus === "CRITICAL" || r.urgencyStatus === "UPCOMING").slice(0, 6);
  const openTasksCount = STATE.tasks.filter((t) => t.status !== "done").length;

  vp.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Active Chamber Docket</div>
        <div class="kpi-val tabular">${filtered.length}</div>
        <div class="kpi-meta">Tenant: <span class="mono">${esc(STATE.user?.chamberId)}</span></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Urgent Limitation Alerts</div>
        <div class="kpi-val tabular">${urgentAlerts.length}</div>
        <div class="kpi-meta">${STATE.radar.filter((r) => r.urgencyStatus === "CRITICAL").length} critical (&le;3 days)</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Open Team Tasks</div>
        <div class="kpi-val tabular">${openTasksCount}</div>
        <div class="kpi-meta">${STATE.tasks.filter((t) => t.status === "done").length} completed</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Net Fee Receivables</div>
        <div class="kpi-val tabular">${esc(fmtPkr(STATE.billingSummary.totalReceivablesPKR))}</div>
        <div class="kpi-meta">Collected this month: ${esc(fmtPkr(STATE.billingSummary.collectedThisMonthPKR))}</div>
      </div>
    </div>

    <div class="split-grid">
      <!-- Today's Cause List / Upcoming Court Dates -->
      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">Today's Cause List &amp; Upcoming Dates (${todaysHearings.length} today)</h3>
          <button type="button" class="btn btn-secondary btn-sm" onclick="navigateModule('hearings')">Full Cause List</button>
        </div>
        <div class="panel-body">
          ${upcomingHearings.length ? `
            <div class="table-wrap">
              <table class="legal-table">
                <thead><tr><th>Date</th><th>Case</th><th>Court / Bench</th><th>Status</th></tr></thead>
                <tbody>
                  ${upcomingHearings.map((c) => `
                    <tr class="row-clickable" data-case-id="${esc(c.caseId)}" onclick="openCaseDrawer(this.dataset.caseId)">
                      <td class="mono tabular">${esc(getCaseDisplayDate(c))}</td>
                      <td><strong>${esc(c.caseId)}</strong><br/><span class="muted-xs">${esc((c.analysis?.issue_summary || "").slice(0, 44))}</span></td>
                      <td>${esc(c.hearingRadar?.courtRoom || c.jurisdiction?.district || "—")}</td>
                      <td><span class="${statusBadge(c.hearingRadar?.status)}">${esc(c.hearingRadar?.status || "pending_intake")}</span></td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          ` : `
            <div class="empty-state">
              <h4>No Hearings Scheduled Yet</h4>
              <p>Chamber matters appear in your Cause List once an advocate assigns a hearing date and courtroom.</p>
              <button type="button" class="btn btn-primary btn-sm" onclick="navigateModule('hearings')">Schedule First Hearing</button>
            </div>
          `}
        </div>
      </div>

      <!-- Urgent Limitation Alerts + Quick Actions -->
      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">Urgent Limitation Alerts &amp; Quick Actions</h3>
          <button type="button" class="btn btn-secondary btn-sm" onclick="navigateModule('limitation')">Open Radar</button>
        </div>
        <div class="panel-body">
          ${urgentAlerts.length ? `
            <div class="list-stack">
              ${urgentAlerts.map((r) => `
                <div class="item-card">
                  <div class="item-card-row">
                    <span class="mono"><strong>${esc(r.caseId)}</strong></span>
                    <span class="${urgencyBadge(r.urgencyStatus)} tabular">${esc(r.urgencyStatus)} • ${typeof r.daysRemaining === "number" ? (r.daysRemaining < 0 ? `${Math.abs(r.daysRemaining)}d overdue` : `${r.daysRemaining}d left`) : "N/A"}</span>
                  </div>
                  <div style="font-size:13px;font-weight:600;">${esc(r.issueSummary)}</div>
                  <div class="item-card-row muted-xs">
                    <span>${esc(r.deadlineType)} • ${esc(r.nearestDeadlineDate || "—")}</span>
                    <button type="button" class="btn btn-secondary btn-sm" data-case-id="${esc(r.caseId)}" onclick="openCaseDrawer(this.dataset.caseId)">Inspect</button>
                  </div>
                </div>
              `).join("")}
            </div>
          ` : `
            <div class="empty-state">
              <h4>No Critical or Upcoming Expiries</h4>
              <p>All active chamber matters are currently beyond the 14-day alert window, or no statutory deadlines are active yet.</p>
              <button type="button" class="btn btn-secondary btn-sm" onclick="navigateModule('docket')">Open Active Docket</button>
            </div>
          `}

          <div style="padding-top:10px;border-top:1px solid var(--border);display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" class="btn btn-secondary btn-sm" onclick="navigateModule('conflicts')">Run Conflict Gate</button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="navigateModule('tasks')">Assign Team Task</button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="navigateModule('drafts')">Vakalatnama &amp; Drafts</button>
          </div>
        </div>
      </div>
    </div>
    <div class="split-grid">
      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">Chamber Notes / Daily Scratchpad</h3>
          <button type="button" class="btn btn-primary btn-sm" onclick="saveChamberNotes()">Save Notes</button>
        </div>
        <div class="panel-body">
          <textarea id="chamberScratchpad" rows="3" class="input-sm" placeholder="Log chamber reminders, senior counsel notes, or cause-list follow-ups...">${esc(localStorage.getItem(getChamberNotesKey()) || "")}</textarea>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">Monthly Collection Target (PKR)</h3>
          <button type="button" class="btn btn-secondary btn-sm" onclick="saveChamberTarget()">Update Target</button>
        </div>
        <div class="panel-body">
          <div style="display:flex;gap:8px;align-items:center;">
            <input id="chamberTargetInput" type="number" min="0" step="1000" class="input-sm tabular" value="${Number(localStorage.getItem(getChamberTargetKey()) || 0)}" placeholder="e.g. 500000" />
          </div>
          <div class="muted-xs tabular">
            Collected this month: <strong>${esc(fmtPkr(STATE.billingSummary.collectedThisMonthPKR))}</strong>
            ${Number(localStorage.getItem(getChamberTargetKey()) || 0) > 0
              ? `(${Math.min(100, Math.round((Number(STATE.billingSummary.collectedThisMonthPKR || 0) / Number(localStorage.getItem(getChamberTargetKey()))) * 100))}% of target)`
              : "— enter a monthly PKR goal above to track progress."}
          </div>
        </div>
      </div>
    </div>
  `;
}

// ============================================================================
// 2. ACTIVE DOCKET MODULE (Table + Slide-Over Drawer)
// ============================================================================
function renderActiveDocket(vp) {
  const filtered = getFilteredCases();
  const statuses = [
    { k: "", l: "All Statuses" },
    { k: "pending_intake", l: "Pending Intake" },
    { k: "upcoming", l: "Upcoming" },
    { k: "adjourned", l: "Adjourned" },
    { k: "order_passed", l: "Order Passed" }
  ];

  vp.innerHTML = `
    <div class="panel">
      <div class="panel-head">
        <div class="pill-row">
          ${statuses.map((s) => `<button type="button" class="filter-pill ${STATE.docketStatusFilter === s.k ? "active" : ""}" data-status="${esc(s.k)}" onclick="setDocketStatusFilter(this.dataset.status)">${esc(s.l)}</button>`).join("")}
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
        <span class="muted-xs tabular">${filtered.length} of ${STATE.cases.length} chamber matters</span>
        <button type="button" class="btn btn-primary btn-sm" onclick="openAddCaseModal()">+ Add Case</button>
      </div>

      <div class="panel-body">
        ${filtered.length ? `
          <div class="table-wrap">
            <table class="legal-table">
              <thead>
                <tr>
                  <th>Case ID</th>
                  <th>Matter &amp; Jurisdiction</th>
                  <th>Practice Area</th>
                  <th>Hearing / Status</th>
                  <th>Conflict Gate</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map((c) => `
                  <tr class="row-clickable" data-case-id="${esc(c.caseId)}" onclick="openCaseDrawer(this.dataset.caseId)">
                    <td class="mono tabular"><strong>${esc(c.caseId)}</strong><br/><span class="muted-xs">${esc(c.incidentDate)}</span></td>
                    <td><strong>${esc(c.analysis?.issue_summary || "Chamber Matter")}</strong><br/><span class="muted-xs">${esc(c.jurisdiction?.tehsilOrArea ? `${c.jurisdiction.tehsilOrArea}, ` : "")}${esc(c.jurisdiction?.district)}, ${esc(c.jurisdiction?.province)}</span></td>
                    <td><span class="badge badge-slate">${esc(c.practiceArea)}</span></td>
                    <td>
                      <span class="${statusBadge(c.hearingRadar?.status)}">${esc(c.hearingRadar?.status || "pending_intake")}</span><br/>
                      <span class="muted-xs tabular">${esc(getCaseDisplayDate(c) || "No date")}</span>
                    </td>
                    <td><span class="${c.conflictGate?.status === "CLEAR" || c.conflictGate?.status === "OVERRIDDEN" ? "badge badge-emerald" : c.conflictGate?.status ? "badge badge-gold" : "badge badge-slate"}">${esc(c.conflictGate?.status || "UNCHECKED")}</span></td>
                    <td><button type="button" class="btn btn-secondary btn-sm" data-case-id="${esc(c.caseId)}" onclick="event.stopPropagation(); openCaseDrawer(this.dataset.caseId)">Open Drawer</button></td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        ` : `
          <div class="empty-state">
            <h4>No Chamber Matters Match Current View</h4>
            <p>No active matters match your current search or filter criteria for <code class="mono">${esc(STATE.user?.chamberId)}</code>.</p>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-secondary btn-sm" onclick="resetGlobalFilters()">Reset Filters</button>
            <button type="button" class="btn btn-primary btn-sm" onclick="openAddCaseModal()">+ Add Case</button>
            </div>
          </div>
        `}
      </div>
    </div>
  `;
}

function setDocketStatusFilter(st) {
  STATE.docketStatusFilter = st;
  renderCurrentModule();
}

// ============================================================================
// 3. CAUSE LIST & HEARINGS MODULE
// ============================================================================
function renderHearingsModule(vp) {
  const filtered = getFilteredCases();
  const c = getSelectedCase();

  if (!filtered.length || !c) {
    vp.innerHTML = `
      <div class="panel"><div class="panel-body">
        <div class="empty-state">
          <h4>Cause List is Empty</h4>
          <p>No chamber matters match your current filter. Clear search filters to schedule courtrooms and hearing dates.</p>
          <button type="button" class="btn btn-secondary btn-sm" onclick="resetGlobalFilters()">Clear Filters</button>
        <button type="button" class="btn btn-primary btn-sm" onclick="openAddCaseModal()">+ Add Case</button>
        </div>
      </div></div>
    `;
    return;
  }

  const hr = c.hearingRadar || {};
  const orders = Array.isArray(hr.previousOrders) ? hr.previousOrders : [];

  vp.innerHTML = `
    <div class="split-grid">
      <div class="panel" id="hearingFormAnchor">
        <div class="panel-head">
          <h3 class="panel-title">Schedule &amp; Record Proceedings</h3>
          ${caseSelectorHtml(c.caseId, "selectCaseFromModule")}
        </div>
        <div class="panel-body">
          <form onsubmit="submitHearingForm(event, '${esc(c.caseId)}')" class="form-stack">
            <div class="form-grid">
              <div class="field">
                <label for="modHrStatus">Hearing Status</label>
                <select id="modHrStatus">
                  <option value="pending_intake" ${hr.status === "pending_intake" ? "selected" : ""}>Pending Intake</option>
                  <option value="upcoming" ${hr.status === "upcoming" ? "selected" : ""}>Upcoming</option>
                  <option value="adjourned" ${hr.status === "adjourned" ? "selected" : ""}>Adjourned (+1 if count unchanged)</option>
                  <option value="order_passed" ${hr.status === "order_passed" ? "selected" : ""}>Order Passed</option>
                </select>
              </div>
              <div class="field">
                <label for="modHrDate">Next Hearing Date</label>
                <input id="modHrDate" type="date" value="${esc(getCaseDisplayDate(c) || "")}" />
              </div>
              <div class="field">
                <label for="modHrCourt">Courtroom / Judge / Bench</label>
                <input id="modHrCourt" type="text" value="${esc(hr.courtRoom || "")}" placeholder="e.g. Sessions Judge-II, Hyderabad" />
              </div>
              <div class="field">
                <label for="modHrAdj">Adjournments</label>
                <input id="modHrAdj" type="number" min="0" value="${Number(hr.adjournmentCount || 0)}" />
              </div>
            </div>
            <div class="form-grid">
              <div class="field">
                <label for="modHrReason">Next Date Purpose / Stage</label>
                <input id="modHrReason" type="text" value="${esc(hr.nextDateReason || "")}" placeholder="e.g. Arguments on u/s 22-A / Written Statement" />
              </div>
              <div class="field">
                <label for="modHrAction">Chamber Next Action</label>
               <input id="modHrAction" type="text" value="${esc(hr.nextAction || "Chamber Next Action")}" placeholder="Chamber Next Action" />
              </div>
            </div>
            <div class="field">
              <label for="modHrOrder">Record Order / Diwan Notes (Appends to Order History)</label>
              <textarea id="modHrOrder" rows="2" placeholder="Summarize court order or adjournment reason..."></textarea>
            </div>
            <button type="submit" class="btn btn-primary">Save Hearing &amp; Order Update</button>
          </form>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">Previous Order History (${orders.length})</h3>
          <span class="mono muted-xs">${esc(c.caseId)}</span>
        </div>
        <div class="panel-body">
          ${orders.length ? `
            <div class="list-stack">
              ${orders.map((o) => `
                <div class="item-card">
                  <div class="item-card-row">
                    <span class="mono tabular"><strong>${esc(o.date)}</strong></span>
                    <span class="${statusBadge(o.outcome)}">${esc(o.outcome)}</span>
                  </div>
                  <div style="font-size:13px;">${esc(o.summary)}</div>
                  <div class="muted-xs">Recorded by ${esc(o.recordedBy)}</div>
                </div>
              `).join("")}
            </div>
          ` : `
            <div class="empty-state">
              <h4>No Court Orders Recorded Yet</h4>
              <p>Use the hearing form on the left to log the first courtroom proceeding or interim order.</p>
            </div>
          `}
        </div>
      </div>
    </div>
  `;
}

// ============================================================================
// 4. LIMITATION RADAR MODULE (Statutory Countdowns & Expiry Dates)
// ============================================================================
function renderLimitationModule(vp) {
  const tier = STATE.limitationTierFilter;
  const rows = STATE.radar.filter((r) => {
    if (tier === "CRITICAL" && r.urgencyStatus !== "CRITICAL") return false;
    if (tier === "UPCOMING" && r.urgencyStatus !== "UPCOMING") return false;
    if (tier === "NORMAL" && r.urgencyStatus !== "NORMAL") return false;
    if (STATE.searchQuery && !`${r.caseId} ${r.issueSummary} ${r.jurisdiction?.district}`.toLowerCase().includes(STATE.searchQuery)) return false;
    return true;
  });

  const c = getSelectedCase();

  vp.innerHTML = `
    <div class="panel">
      <div class="panel-head">
        <div class="pill-row">
          <button type="button" class="filter-pill ${tier === "" ? "active" : ""}" onclick="setLimTier('')">All Tiers (${STATE.radar.length})</button>
          <button type="button" class="filter-pill ${tier === "CRITICAL" ? "active" : ""}" onclick="setLimTier('CRITICAL')">Critical (&le;3d)</button>
          <button type="button" class="filter-pill ${tier === "UPCOMING" ? "active" : ""}" onclick="setLimTier('UPCOMING')">Warning (&le;14d)</button>
          <button type="button" class="filter-pill ${tier === "NORMAL" ? "active" : ""}" onclick="setLimTier('NORMAL')">Safe (&gt;14d)</button>
        </div>
        <span class="muted-xs">Verify against Limitation Act 1908 &amp; Court Calendar</span>
      </div>
      <div class="panel-body">
        ${rows.length ? `
          <div class="table-wrap">
            <table class="legal-table">
              <thead><tr><th>Urgency</th><th>Case ID</th><th>Deadline Type</th><th>Target Date</th><th>Interim Stay/Bail</th><th>Action</th></tr></thead>
              <tbody>
                ${rows.map((r) => `
                  <tr>
                    <td><span class="${urgencyBadge(r.urgencyStatus)} tabular">${esc(r.urgencyStatus)} • ${typeof r.daysRemaining === "number" ? (r.daysRemaining < 0 ? `${Math.abs(r.daysRemaining)}d overdue` : `${r.daysRemaining}d`) : "N/A"}</span></td>
                    <td class="mono"><strong>${esc(r.caseId)}</strong></td>
                    <td>${esc(r.deadlineType)}</td>
                    <td class="mono tabular">${esc(r.nearestDeadlineDate || "—")}</td>
                    <td class="mono tabular">${esc(r.interimOrderExpiry || "—")}</td>
                    <td><button type="button" class="btn btn-secondary btn-sm" data-case-id="${esc(r.caseId)}" onclick="selectCaseFromModule(this.dataset.caseId)">Manage Dates</button></td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        ` : `
          <div class="empty-state">
            <h4>No Matters in Selected Limitation Tier</h4>
            <p>Switch tiers or clear filters to inspect all statutory limitation windows and interim expiry dates.</p>
            <button type="button" class="btn btn-secondary btn-sm" onclick="setLimTier('')">Show All Tiers</button>
          </div>
        `}
      </div>
    </div>

    ${c ? `
      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">Expiry &amp; Interim Order Dates — ${esc(c.caseId)}</h3>
          ${caseSelectorHtml(c.caseId, "selectCaseFromModule")}
        </div>
        <div class="panel-body">
          <div class="form-grid" style="background:var(--surface-alt);padding:12px;border-radius:8px;border:1px solid var(--border);">
            <div class="field"><label for="limInterimDate">Interim Stay / Pre-Arrest Bail Expiry</label><input id="limInterimDate" type="date" value="${esc(c.hearingRadar?.interimOrderExpiry || "")}" /></div>
            <div class="field"><label for="limStatDate">Statutory Filing Deadline Override</label><input id="limStatDate" type="date" value="${esc(c.hearingRadar?.statutoryDeadlineDate || "")}" /></div>
            <div class="field" style="display:flex;align-items:flex-end;">
              <button type="button" class="btn btn-secondary btn-block" onclick="saveLimitationDates('${esc(c.caseId)}')">Update Expiry Dates</button>
            </div>
          </div>
        </div>
      </div>
    ` : ""}
  `;
}

function setLimTier(t) {
  STATE.limitationTierFilter = t;
  renderCurrentModule();
}

// ============================================================================
// 5. CONFLICT GATE & AUDIT MODULE
// ============================================================================
function renderConflictsModule(vp) {
  const c = getSelectedCase();
  if (!c) {
    vp.innerHTML = `<div class="panel"><div class="panel-body"><div class="empty-state"><h4>No Chamber Matters for Screening</h4><p>Select an active chamber matter to run party and CNIC-hash conflict checks before accepting into active representation.</p></div></div></div>`;
    return;
  }

  const isClerk = STATE.user?.role === "chamber_clerk";
  const cg = c.conflictGate || null;
  const logs = Array.isArray(c.auditLog) ? c.auditLog : [];

  vp.innerHTML = `
    <div class="split-grid">
      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">Conflict-of-Interest Screening</h3>
          ${caseSelectorHtml(c.caseId, "selectCaseFromModule")}
        </div>
        <div class="panel-body">
          <div class="item-card">
            <div class="item-card-row">
              <strong>Chamber Matter Reference</strong>
              <span class="badge badge-navy mono">${esc(c.caseId)}</span>
            </div>
            <div class="muted-xs">Recorded at: ${esc(c.createdAt)} • Chamber: ${esc(c.chamberId || STATE.user?.chamberId)}</div>
          </div>

          <div class="item-card">
            <div class="item-card-row">
              <strong>Conflict Gate Result</strong>
              <span class="${cg?.status === "CLEAR" || cg?.status === "OVERRIDDEN" ? "badge badge-emerald" : cg?.status ? "badge badge-gold" : "badge badge-slate"}">${esc(cg?.status || "NOT CHECKED")}</span>
            </div>
            <div id="conflictReasonText" style="font-size:12.5px;color:var(--ink-muted);">${cg?.reason ? esc(cg.reason) : "Screen opposing party names and CNIC digests against existing chamber clients."}</div>
          </div>

          <div id="conflictInlineAlert" class="banner banner-warn hidden" style="margin-bottom:8px;"></div>

          <form id="conflictGateForm" onsubmit="event.preventDefault(); runConflictCheck('${esc(c.caseId)}', 'check');" class="form-stack">
            <div class="item-card">
            <div class="item-card-row">
              <strong>Screening Result</strong>
              <span class="${cg?.status === "CLEAR" || cg?.status === "OVERRIDDEN" ? "badge badge-emerald" : cg?.status ? "badge badge-gold" : "badge badge-slate"}">${esc(cg?.status === "CLEAR" ? "No Conflict Found" : cg?.status === "OVERRIDDEN" ? "Cleared with Approval" : cg?.status || "Pending Screening")}</span>
            </div>
            <div id="conflictReasonText" style="font-size:12.5px;color:var(--ink-muted);">${cg?.reason ? esc(cg.reason) : "Checks this chamber’s existing clients and opposite parties before you take a brief."}</div>
            <div class="muted-xs" style="margin-top:4px;">Scope: Chamber record only (not linked to live court dockets, FIRs, or NADRA).</div>
          </div>

          <div id="conflictInlineAlert" class="banner banner-warn hidden" style="margin-bottom:8px;"></div>

          <form id="conflictGateForm" onsubmit="event.preventDefault(); runConflictCheck('${esc(c.caseId)}', 'check');" class="form-stack">
            <div class="form-grid">
              <div class="field">
                <label for="cgPartyName">Client / Party Name</label>
                <input id="cgPartyName" type="text" value="${esc(cg?.partyNameNorm || "")}" placeholder="e.g. Muhammad Ahmed" ${isClerk ? "disabled" : ""} />
              </div>
              <div class="field">
                <label for="cgPartyCnic">Client CNIC (Privacy-Protected)</label>
                <input id="cgPartyCnic" type="text" placeholder="13 digits (optional)" ${isClerk ? "disabled" : ""} />
              </div>
              <div class="field">
                <label for="cgOppName">Opposite Party Name</label>
                <input id="cgOppName" type="text" value="${esc(cg?.opposingNameNorm || "")}" placeholder="e.g. Tariq Khan / ABC Builders" ${isClerk ? "disabled" : ""} />
              </div>
              <div class="field">
                <label for="cgOppCnic">Opposite Party CNIC (Privacy-Protected)</label>
                <input id="cgOppCnic" type="text" placeholder="13 digits (optional)" ${isClerk ? "disabled" : ""} />
              </div>
            </div>
            <div class="field">
              <label for="cgOverrideJust">Partner / Senior Approval Note (Required if overlap found — min 15 chars)</label>
              <textarea id="cgOverrideJust" rows="2" ${isClerk ? "disabled" : ""} placeholder="e.g. Earlier civil suit disposed in 2024; client consent on file.">${esc(cg?.overrideJustification || "")}</textarea>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <button type="button" id="cgRunCheckBtn" class="btn btn-secondary" ${isClerk ? "disabled" : ""} onclick="runConflictCheck('${esc(c.caseId)}', 'check')">
                Check Conflict
              </button>
              <button type="button" id="cgAcceptBriefBtn" class="btn btn-emerald" ${isClerk ? "disabled" : ""} onclick="runConflictCheck('${esc(c.caseId)}', 'accept')">
                Take Brief into Chamber File
              </button>
            </div>
          </form>
        </div>
      </div>
       
      <div class="panel">
        <div class="panel-head"><h3 class="panel-title">Immutable Chamber Audit Log (${logs.length})</h3></div>
        <div class="panel-body">
          <div class="list-stack" style="max-height:460px;overflow-y:auto;">
            ${logs.slice().reverse().map((l) => `
              <div class="item-card">
                <div class="item-card-row">
                  <strong>${esc(l.action)}</strong>
                  <span class="mono muted-xs">${esc(l.timestamp)}</span>
                </div>
                <div style="font-size:12.5px;">${esc(l.details)}</div>
                <div class="muted-xs">Actor: ${esc(l.actorRole)}</div>
              </div>
            `).join("")}
          </div>
        </div>
      </div>
    </div>
  `;
}

// ============================================================================
// 6. EVIDENCE VAULT MODULE
// ============================================================================
function renderEvidenceModule(vp) {
  const c = getSelectedCase();
  if (!c) {
    vp.innerHTML = `<div class="panel"><div class="panel-body"><div class="empty-state"><h4>No Active Matter for Evidence Vault</h4><p>Select an active chamber matter before sealing PDF/image evidence hashes.</p></div></div></div>`;
    return;
  }

  const isClerk = STATE.user?.role === "chamber_clerk";
  const evList = STATE.caseEvidenceMap[c.caseId];
  if (evList === undefined) {
    fetchCaseEvidence(c.caseId);
  }
  const items = Array.isArray(evList) ? evList : [];

  vp.innerHTML = `
    <div class="panel">
      <div class="panel-head">
        <h3 class="panel-title">Tamper-Proof Evidence Vault — ${esc(c.caseId)}</h3>
        ${caseSelectorHtml(c.caseId, "selectCaseFromModule")}
      </div>
      <div class="panel-body">
        ${!isClerk ? `
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;padding:12px;background:var(--surface-alt);border:1px solid var(--border);border-radius:8px;">
            <input id="evUploadInput" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onchange="uploadChamberEvidence('${esc(c.caseId)}')" />
            <span class="muted-xs">Allowed: PDF, JPG, PNG, WEBP &le; 4 MB. Server computes SHA-256; zero raw DB blobs stored.</span>
          </div>
        ` : `<div class="banner banner-warn">RBAC: Chamber Clerk has read-only access to the Evidence Vault.</div>`}

        ${items.length ? `
          <div class="table-wrap">
            <table class="legal-table">
              <thead><tr><th>ID / Ver</th><th>File &amp; Type</th><th>SHA-256 Digest</th><th>Custody / Role</th><th>Integrity Check</th></tr></thead>
              <tbody>
                ${items.map((e) => `
                  <tr>
                    <td class="mono tabular"><strong>${esc(e.evidenceId)}</strong><br/><span class="badge badge-navy">v${esc(e.version)}</span></td>
                    <td><strong>${esc(e.fileName)}</strong><br/><span class="muted-xs tabular">${(Number(e.sizeBytes || 0) / 1024).toFixed(1)} KB • ${esc(e.documentType || "evidence")}</span></td>
                    <td class="mono" style="font-size:11px;word-break:break-all;max-width:260px;">${esc(e.sha256)}</td>
                    <td><span class="badge badge-emerald">${esc(e.uploaderRole)}</span><br/><span class="muted-xs">${esc(e.uploadedAt)}</span></td>
                    <td>
                      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                        <input id="ev-chk-${esc(e.evidenceId)}" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" style="max-width:170px;font-size:11px;" ${isClerk ? "disabled" : ""} />
                        <button type="button" class="btn btn-secondary btn-sm" data-case-id="${esc(c.caseId)}" data-ev-id="${esc(e.evidenceId)}" ${isClerk ? "disabled" : ""} onclick="verifyChamberEvidence(this)">Verify</button>
                      </div>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        ` : `
          <div class="empty-state">
            <h4>No Evidence Sealed Yet for ${esc(c.caseId)}</h4>
            <p>Upload a PDF or scanned document (Fard, Registry, FIR, Cheque) to generate a versioned SHA-256 chain-of-custody seal.</p>
          </div>
        `}
      </div>
    </div>
  `;
}

// ============================================================================
// 7. BILLING & RETAINERS MODULE
// ============================================================================
function renderBillingModule(vp) {
  const c = getSelectedCase();
  const s = STATE.billingSummary;
  const isClerk = STATE.user?.role === "chamber_clerk";
  if (c && STATE.caseBillingMap[c.caseId] === undefined) {
    fetchCaseBilling(c.caseId);
  }
  const ledger = c ? (STATE.caseBillingMap[c.caseId] || { totalAgreedFeePKR: 0, totalPaidPKR: 0, balanceDuePKR: 0, totalExpensesPKR: 0, installments: [], expenseReimbursements: [] }) : null;

  vp.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Total Receivables</div><div class="kpi-val tabular">${esc(fmtPkr(s.totalReceivablesPKR))}</div><div class="kpi-meta">Across active chamber matters</div></div>
      <div class="kpi-card"><div class="kpi-label">Collected This Month</div><div class="kpi-val tabular">${esc(fmtPkr(s.collectedThisMonthPKR))}</div><div class="kpi-meta">Settled paid installments</div></div>
      <div class="kpi-card"><div class="kpi-label">Overdue Installments</div><div class="kpi-val tabular">${s.overdueCount || 0}</div><div class="kpi-meta">Past due date &amp; pending</div></div>
      <div class="kpi-card">
        <div class="kpi-label">Accounting Exports</div>
        <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-sm" ${isClerk ? "disabled" : ""} onclick="exportChamberBackup('csv')">CSV</button>
          <button type="button" class="btn btn-secondary btn-sm" ${isClerk ? "disabled" : ""} onclick="exportChamberBackup('json')">JSON</button>
        </div>
      </div>
    </div>

    ${c && ledger ? `
      <div class="split-grid">
        <div class="panel">
          <div class="panel-head">
            <h3 class="panel-title">Case Fee Ledger — ${esc(c.caseId)}</h3>
            ${caseSelectorHtml(c.caseId, "selectCaseFromModule")}
          </div>
          <div class="panel-body">
            <div class="pill-row">
              <span class="badge badge-navy tabular">Agreed: ${esc(fmtPkr(ledger.totalAgreedFeePKR))}</span>
              <span class="badge badge-emerald tabular">Paid: ${esc(fmtPkr(ledger.totalPaidPKR))}</span>
              <span class="badge badge-gold tabular">Due: ${esc(fmtPkr(ledger.balanceDuePKR))}</span>
              <span class="badge badge-slate tabular">Expenses: ${esc(fmtPkr(ledger.totalExpensesPKR))}</span>
            </div>

            <div style="display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap;">
              <div class="field" style="flex:1;"><label for="bilAgreedInput">Total Agreed Fee (PKR)</label><input id="bilAgreedInput" type="number" min="0" value="${Number(ledger.totalAgreedFeePKR || 0)}" ${isClerk ? "disabled" : ""} /></div>
              <button type="button" class="btn btn-primary" ${isClerk ? "disabled" : ""} onclick="saveAgreedFee('${esc(c.caseId)}')">Set Agreed Fee</button>
            </div>

            <div class="item-card">
              <strong>Log Fee Installment / Draft Receipt</strong>
              <div class="form-grid">
                <div class="field"><label for="bilAmt">Amount (PKR)</label><input id="bilAmt" type="number" min="1" placeholder="25000" /></div>
                <div class="field"><label for="bilDate">Date</label><input id="bilDate" type="date" value="${todayIso()}" /></div>
                <div class="field"><label for="bilMethod">Method</label><select id="bilMethod"><option value="bank_transfer">Bank Transfer</option><option value="cash">Cash</option><option value="cheque">Cheque</option><option value="easypaisa_jazzcash">Easypaisa / JazzCash</option></select></div>
                <div class="field"><label for="bilDesc">Note</label><input id="bilDesc" type="text" placeholder="Retainer / Hearing" /></div>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-secondary btn-sm" onclick="submitInstallment('${esc(c.caseId)}', 'draft_receipt')">Draft Pending Receipt</button>
                <button type="button" class="btn btn-emerald btn-sm" ${isClerk ? "disabled" : ""} onclick="submitInstallment('${esc(c.caseId)}', 'add_paid_installment')">Record Paid Installment</button>
              </div>
            </div>

            <div class="item-card">
              <strong>Log Disbursement / Court Expense</strong>
              <div class="form-grid">
                <div class="field"><label for="expCat">Category</label><select id="expCat"><option value="court_fees">Court Fees</option><option value="stamp_paper">Stamp Paper</option><option value="clerk_charges">Clerk Charges</option><option value="process_fee">Process Fee</option><option value="other">Other</option></select></div>
                <div class="field"><label for="expAmt">Amount (PKR)</label><input id="expAmt" type="number" min="1" placeholder="1500" /></div>
                <div class="field"><label for="expDesc">Description</label><input id="expDesc" type="text" placeholder="Challan / stamp" /></div>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" onclick="submitExpense('${esc(c.caseId)}')">Log Expense</button>
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><h3 class="panel-title">Invoices, Receipts &amp; Expenses</h3></div>
          <div class="panel-body">
            ${(ledger.installments || []).length || (ledger.expenseReimbursements || []).length ? `
              <div class="list-stack">
                ${(ledger.installments || []).map((inst) => `
                  <div class="item-card">
                    <div class="item-card-row">
                      <span class="mono tabular"><strong>${esc(inst.receiptRef || inst.entryId)}</strong> • ${esc(fmtPkr(inst.amountPKR))}</span>
                      <span class="${inst.status === "paid" ? "badge badge-emerald" : inst.status === "void" ? "badge badge-slate" : "badge badge-gold"}">${esc(inst.status.toUpperCase())}</span>
                    </div>
                    <div class="muted-xs">${esc(inst.date)} • ${esc(inst.method)} • ${esc(inst.description)}</div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                      <a class="btn btn-secondary btn-sm" href="/api/billing?caseId=${encodeURIComponent(c.caseId)}&receiptEntryId=${encodeURIComponent(inst.entryId)}&format=html" target="_blank" rel="noopener noreferrer">Printable Receipt</a>
                      ${inst.status === "pending" && !isClerk ? `<button type="button" class="btn btn-emerald btn-sm" data-case-id="${esc(c.caseId)}" data-entry-id="${esc(inst.entryId)}" onclick="markPaid(this)">Mark Paid</button>` : ""}
                      ${inst.status !== "void" && !isClerk ? `<button type="button" class="btn btn-danger btn-sm" data-case-id="${esc(c.caseId)}" data-entry-id="${esc(inst.entryId)}" onclick="voidEntry(this)">Void</button>` : ""}
                    </div>
                  </div>
                `).join("")}
                ${(ledger.expenseReimbursements || []).map((ex) => `
                  <div class="item-card">
                    <div class="item-card-row">
                      <span class="mono tabular"><strong>${esc(ex.entryId)}</strong> • ${esc(fmtPkr(ex.amountPKR))} (${esc(ex.category)})</span>
                      <span class="badge badge-slate">${esc(ex.status)}</span>
                    </div>
                    <div class="muted-xs">${esc(ex.date)} • ${esc(ex.description)}</div>
                  </div>
                `).join("")}
              </div>
            ` : `
              <div class="empty-state">
                <h4>No Invoices or Expenses Logged</h4>
                <p>Set an agreed counsel fee or log a retainer installment / court fee expense on the left.</p>
              </div>
            `}
          </div>
        </div>
      </div>
    ` : `
      <div class="panel"><div class="panel-body"><div class="empty-state"><h4>No Chamber Matters for Billing</h4><p>Billing ledgers are isolated per matter inside your chamber.</p></div></div></div>
    `}
  `;
}

// ============================================================================
// 8. TEAM TASKS MODULE
// ============================================================================
function renderTasksModule(vp) {
  const tasks = STATE.tasks.filter((t) => {
    if (STATE.taskStatusFilter && t.status !== STATE.taskStatusFilter) return false;
    if (STATE.searchQuery && !`${t.taskId} ${t.title} ${t.caseId || ""} ${t.assigneeRole}`.toLowerCase().includes(STATE.searchQuery)) return false;
    return true;
  });

  vp.innerHTML = `
    <div class="split-grid">
      <div class="panel">
        <div class="panel-head"><h3 class="panel-title">Assign Chamber Task</h3></div>
        <div class="panel-body">
          <form onsubmit="submitNewTask(event)" class="form-stack">
            <div class="field"><label for="tskTitle">Task Title</label><input id="tskTitle" type="text" required placeholder="e.g. Collect certified copy of order" /></div>
            <div class="field">
              <label for="tskCaseId">Linked Chamber Matter (Optional)</label>
              <select id="tskCaseId"><option value="">General Chamber Task</option>${STATE.cases.map((c) => `<option value="${esc(c.caseId)}">${esc(c.caseId)} — ${esc((c.analysis?.issue_summary || "").slice(0, 40))}</option>`).join("")}</select>
            </div>
            <div class="form-grid">
              <div class="field"><label for="tskCategory">Category</label><select id="tskCategory"><option value="draft_reply">Draft Reply / Petition</option><option value="collect_certified_copy">Collect Certified Copy</option><option value="verify_statute">Verify Statute Section</option><option value="serve_notice">Serve Notice</option><option value="file_petition">File Petition</option><option value="other">Other</option></select></div>
              <div class="field"><label for="tskRole">Assignee Role</label><select id="tskRole"><option value="chamber_clerk">Chamber Clerk</option><option value="associate_advocate">Associate Advocate</option><option value="senior_advocate">Senior Advocate</option></select></div>
              <div class="field"><label for="tskDue">Due Date</label><input id="tskDue" type="date" value="${todayIso()}" /></div>
            </div>
            <button type="submit" class="btn btn-primary">Add to Team Queue</button>
          </form>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">Team Queue (${tasks.length})</h3>
          <div class="pill-row">
            <button type="button" class="filter-pill ${STATE.taskStatusFilter === "" ? "active" : ""}" onclick="setTaskFilter('')">All</button>
            <button type="button" class="filter-pill ${STATE.taskStatusFilter === "todo" ? "active" : ""}" onclick="setTaskFilter('todo')">To Do</button>
            <button type="button" class="filter-pill ${STATE.taskStatusFilter === "in_progress" ? "active" : ""}" onclick="setTaskFilter('in_progress')">In Progress</button>
            <button type="button" class="filter-pill ${STATE.taskStatusFilter === "done" ? "active" : ""}" onclick="setTaskFilter('done')">Done</button>
          </div>
        </div>
        <div class="panel-body">
          ${tasks.length ? `
            <div class="list-stack">
              ${tasks.map((t) => `
                <div class="item-card">
                  <div class="item-card-row">
                    <span><strong class="mono">${esc(t.taskId)}</strong> • ${esc(t.title)}</span>
                    <span class="${t.status === "done" ? "badge badge-emerald" : t.status === "in_progress" ? "badge badge-gold" : "badge badge-navy"}">${esc(t.status)}</span>
                  </div>
                  <div class="item-card-row muted-xs">
                    <span>${esc(t.assigneeRole)} • ${esc(t.category)} • Due: ${esc(t.dueDate || "None")} ${t.caseId ? `• ${esc(t.caseId)}` : ""}</span>
                    <div style="display:flex;gap:6px;">
                      ${t.status !== "in_progress" ? `<button type="button" class="btn btn-secondary btn-sm" data-task-id="${esc(t.taskId)}" data-status="in_progress" onclick="toggleTaskStatus(this)">Start</button>` : ""}
                      ${t.status !== "done" ? `<button type="button" class="btn btn-emerald btn-sm" data-task-id="${esc(t.taskId)}" data-status="done" onclick="toggleTaskStatus(this)">Done</button>` : `<button type="button" class="btn btn-secondary btn-sm" data-task-id="${esc(t.taskId)}" data-status="todo" onclick="toggleTaskStatus(this)">Reopen</button>`}
                    </div>
                  </div>
                </div>
              `).join("")}
            </div>
          ` : `
            <div class="empty-state">
              <h4>No Tasks in Queue</h4>
              <p>Assign certified copy collection, notice service, or statutory verification tasks to clerks and associates.</p>
            </div>
          `}
        </div>
      </div>
    </div>
  `;
}

function setTaskFilter(st) {
  STATE.taskStatusFilter = st;
  renderCurrentModule();
}

// ============================================================================
// 9. DRAFTS & PRECEDENTS MODULE (With Local Save + Push to Case)
// ============================================================================
function getPrecedentStorageKey(key) {
  return `hq_precedent_${STATE.user?.chamberId || "default"}_${key}`;
}

function buildFilledPrecedent(key) {
  const saved = localStorage.getItem(getPrecedentStorageKey(key));
  if (saved) return saved;
  const tpl = PRECEDENTS[key]?.body || "";
  const c = getSelectedCase();
  const repl = {
    "[CLIENT_NAME]": c?.conflictGate?.partyNameNorm || "[Client Name]",
    "[OPPOSING_PARTY]": c?.conflictGate?.opposingNameNorm || "[Opposing Party]",
    "[DISTRICT]": c?.jurisdiction?.district || "Hyderabad",
    "[AREA]": c?.jurisdiction?.tehsilOrArea || "Latifabad",
    "[JURISDICTION]": c ? `${c.jurisdiction?.tehsilOrArea || ""} ${c.jurisdiction?.district}, ${c.jurisdiction?.province}`.trim() : "Latifabad, Hyderabad, Sindh",
    "[COURT_NAME]": c?.hearingRadar?.courtRoom || "District & Sessions Court",
    "[CASE_ID]": c?.caseId || "[Case ID]",
    "[INCIDENT_DATE]": c?.incidentDate || "[Incident Date]",
    "[HEARING_DATE]": getCaseDisplayDate(c) || "[Hearing Date]",
    "[NARRATIVE]": c?.narrative || "[Insert verified facts]",
    "[ADVOCATE_NAME]": STATE.user?.name || "[Advocate Name]",
    "[BAR_ID]": STATE.user?.barLicenseNo || "[Bar License]",
    "[TODAY]": todayIso()
  };
  return Object.entries(repl).reduce((acc, [tok, val]) => acc.split(tok).join(val), tpl);
}

function renderDraftsModule(vp) {
  const c = getSelectedCase();
  const key = STATE.activePrecedentKey;
  const content = buildFilledPrecedent(key);

  vp.innerHTML = `
    <div class="panel">
      <div class="panel-head">
        <div class="pill-row">
          ${Object.entries(PRECEDENTS).map(([k, p]) => `<button type="button" class="filter-pill ${k === key ? "active" : ""}" onclick="selectPrecedent('${k}')">${esc(p.title.split("(")[0].trim())}</button>`).join("")}
        </div>
        ${caseSelectorHtml(c?.caseId || "", "selectCaseFromModule")}
      </div>
      <div class="panel-body">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
          <strong>${esc(PRECEDENTS[key]?.title)}</strong>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" onclick="savePrecedentLocal()">Save Locally</button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="resetPrecedentLocal()">Reset Template</button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="copyPrecedentText()">Copy</button>
            ${c && STATE.user?.role !== "chamber_clerk" ? `<button type="button" class="btn btn-primary btn-sm" onclick="pushPrecedentToCase('${esc(c.caseId)}')">Save as Case Approved Draft</button>` : ""}
          </div>
        </div>
        <div id="precedentEditor" class="precedent-paper" contenteditable="true" spellcheck="false">${esc(content)}</div>
      </div>
    </div>
  `;
}

function selectPrecedent(k) {
  STATE.activePrecedentKey = k;
  renderCurrentModule();
}

function savePrecedentLocal() {
  const text = document.getElementById("precedentEditor")?.innerText || "";
  localStorage.setItem(getPrecedentStorageKey(STATE.activePrecedentKey), text);
  showBanner("Precedent saved locally for this chamber.", "success");
}

function resetPrecedentLocal() {
  localStorage.removeItem(getPrecedentStorageKey(STATE.activePrecedentKey));
  renderCurrentModule();
}

async function copyPrecedentText() {
  const text = document.getElementById("precedentEditor")?.innerText || "";
  await navigator.clipboard.writeText(text);
  showBanner("Precedent copied to clipboard.", "success");
}

// ============================================================================
// 10. ADVOCATE PROFILE & CHAMBER SETTINGS MODULE
// ============================================================================
function renderSettingsModule(vp) {
  const isClerk = STATE.user?.role === "chamber_clerk";
  const h = STATE.health || {};

  vp.innerHTML = `
    <div class="split-grid">
      <div class="panel">
        <div class="panel-head"><h3 class="panel-title">Advocate Bar Profile &amp; Availability</h3></div>
        <div class="panel-body">
          <form onsubmit="saveAdvocateProfile(event)" class="form-stack">
            <div class="form-grid">
              <div class="field"><label for="setAdvName">Advocate / Chamber Name</label><input id="setAdvName" type="text" required value="${esc(STATE.user?.name || "")}" ${isClerk ? "disabled" : ""} /></div>
              <div class="field"><label for="setAdvBar">Bar Council License ID</label><input id="setAdvBar" type="text" required value="${esc(STATE.user?.barLicenseNo || "")}" ${isClerk ? "disabled" : ""} /></div>
              <div class="field"><label for="setAdvProv">Province</label><input id="setAdvProv" type="text" required value="Sindh" ${isClerk ? "disabled" : ""} /></div>
              <div class="field"><label for="setAdvDist">Districts (comma-separated)</label><input id="setAdvDist" type="text" required value="Hyderabad, Latifabad" ${isClerk ? "disabled" : ""} /></div>
            </div>
            <div class="field"><label for="setAdvAddr">Chamber Address</label><input id="setAdvAddr" type="text" required placeholder="District Courts Complex, Thandi Sarak, Hyderabad" ${isClerk ? "disabled" : ""} /></div>
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;"><input id="setAdvAvail" type="checkbox" checked ${isClerk ? "disabled" : ""} /> Available in Zero-Fee Citizen Directory</label>
            <button type="submit" class="btn btn-primary" ${isClerk ? "disabled" : ""}>Save Chamber Availability</button>
          </form>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3 class="panel-title">Chamber Diagnostics, Backups &amp; Session</h3></div>
        <div class="panel-body">
          <div class="item-card">
            <div class="item-card-row"><strong>Active Tenant</strong><span class="mono">${esc(STATE.user?.chamberId)}</span></div>
            <div class="item-card-row"><strong>Storage Adapter</strong><span class="mono">${esc(h.storage?.driver || "unknown")} (${h.storage?.ok ? "OK" : "Check"})</span></div>
            <div class="item-card-row"><strong>Rate Limiter</strong><span class="mono">${esc(h.rateLimiter?.mode || "in_memory")}</span></div>
            <div class="item-card-row"><strong>Session Secret</strong><span class="mono">${h.chamberAuth?.sessionSecretConfigured ? "Configured" : "Dev Ephemeral"}</span></div>
          </div>

          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary" ${isClerk ? "disabled" : ""} onclick="exportChamberBackup('json')">Export JSON Backup</button>
            <button type="button" class="btn btn-secondary" ${isClerk ? "disabled" : ""} onclick="exportChamberBackup('csv')">Export CSV Ledger</button>
            <button type="button" class="btn btn-danger" onclick="chamberLogout()">Sign Out</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

// ============================================================================
// Slide-Over Case Drawer
// ============================================================================
function openCaseDrawer(caseId) {
  STATE.selectedCaseId = caseId;
  STATE.drawerCaseId = caseId;
  document.getElementById("caseDrawerBackdrop").classList.remove("hidden");
  document.getElementById("caseDrawer").classList.remove("hidden");
  renderDrawerBody(caseId);
}

function closeCaseDrawer() {
  STATE.drawerCaseId = null;
  document.getElementById("caseDrawerBackdrop").classList.add("hidden");
  document.getElementById("caseDrawer").classList.add("hidden");
}

function setDrawerTab(t) {
  STATE.drawerTab = t;
  if (STATE.drawerCaseId) renderDrawerBody(STATE.drawerCaseId);
}

function renderDrawerBody(caseId) {
  const c = STATE.cases.find((item) => item.caseId === caseId);
  if (!c) return closeCaseDrawer();

  document.getElementById("drawerCaseMeta").textContent = `${c.caseId} • ${c.jurisdiction?.district}, ${c.jurisdiction?.province} • ${c.practiceArea}`;
  document.getElementById("drawerCaseTitle").textContent = c.analysis?.issue_summary || "Chamber Matter";

  const tab = STATE.drawerTab;
  const hr = c.hearingRadar || {};
  const logs = Array.isArray(c.auditLog) ? c.auditLog : [];
  const laws = Array.isArray(c.analysis?.applicable_laws) ? c.analysis.applicable_laws : [];

  let content = "";
  if (tab === "brief") {
    content = `
      <div class="item-card"><strong>Matter Narrative</strong><p style="margin:4px 0 0;font-size:13px;">${esc(c.narrative)}</p></div>
      <div class="item-card">
        <strong>AI Candidate Provisions (${laws.length})</strong>
        ${laws.map((l) => `<div style="font-size:12.5px;border-top:1px solid var(--border);padding-top:6px;"><span class="mono"><strong>${esc(l.code)}</strong></span> — ${esc(l.title)}</div>`).join("")}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-primary btn-sm" onclick="closeCaseDrawer(); navigateModule('hearings')">Update Hearing</button>
        <button type="button" class="btn btn-secondary btn-sm" onclick="closeCaseDrawer(); navigateModule('limitation')">Limitation Radar</button>
        <button type="button" class="btn btn-secondary btn-sm" onclick="closeCaseDrawer(); navigateModule('billing')">Open Fee Ledger</button>
      </div>
    `;
  } else if (tab === "hearings") {
    content = `
      <div class="item-card">
        <div class="item-card-row"><strong>Hearing Status</strong><span class="${statusBadge(hr.status)}">${esc(hr.status)}</span></div>
        <div class="muted-xs">Next Date: ${esc(getCaseDisplayDate(c) || "None")} • Court: ${esc(hr.courtRoom || "Unassigned")} • Adjournments: ${hr.adjournmentCount || 0}</div>
        <div class="muted-xs">Interim Expiry: ${esc(hr.interimOrderExpiry || "None")} • Limitation Urgency: ${esc(hr.urgencyStatus || "NORMAL")}</div>
      </div>
      <div class="list-stack">
        ${(hr.previousOrders || []).map((o) => `<div class="item-card"><strong class="mono">${esc(o.date)}</strong> — ${esc(o.summary)}</div>`).join("") || `<p class="muted-xs">No orders recorded yet.</p>`}
      </div>
    `;
  } else {
    content = `
      <div class="list-stack">
        ${logs.slice().reverse().map((l) => `
          <div class="item-card">
            <div class="item-card-row"><strong>${esc(l.action)}</strong><span class="mono muted-xs">${esc(l.timestamp)}</span></div>
            <div style="font-size:12px;">${esc(l.details)}</div>
          </div>
        `).join("")}
      </div>
    `;
  }

  document.getElementById("drawerBody").innerHTML = `
    <div class="pill-row">
      <button type="button" class="filter-pill ${tab === "brief" ? "active" : ""}" onclick="setDrawerTab('brief')">Brief &amp; Laws</button>
      <button type="button" class="filter-pill ${tab === "hearings" ? "active" : ""}" onclick="setDrawerTab('hearings')">Hearings &amp; Expiry</button>
      <button type="button" class="filter-pill ${tab === "audit" ? "active" : ""}" onclick="setDrawerTab('audit')">Audit Log (${logs.length})</button>
    </div>
    ${content}
  `;
}

// ============================================================================
// API Mutations & Data Fetchers
// ============================================================================
function selectCaseFromModule(caseId) {
  STATE.selectedCaseId = caseId;
  renderCurrentModule();
}

async function fetchCaseEvidence(caseId) {
  try {
    const data = await apiJson(`/api/evidence?caseId=${encodeURIComponent(caseId)}`);
    STATE.caseEvidenceMap[caseId] = data.evidence || [];
    if (STATE.module === "evidence") renderCurrentModule();
  } catch (err) {
    STATE.caseEvidenceMap[caseId] = [];
    if (!err.isAuth) showBanner(err.message);
  }
}

async function fetchCaseBilling(caseId) {
  try {
    const data = await apiJson(`/api/billing?caseId=${encodeURIComponent(caseId)}`);
    STATE.caseBillingMap[caseId] = data.ledger || null;
    if (data.summary) STATE.billingSummary = data.summary;
    if (STATE.module === "billing") renderCurrentModule();
  } catch (err) {
    STATE.caseBillingMap[caseId] = null;
    if (!err.isAuth) showBanner(err.message);
  }
}

async function submitHearingForm(e, caseId) {
  e.preventDefault();
  try {
    await apiJson("/api/cases", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caseId,
        action: "update_hearing",
        status: document.getElementById("modHrStatus").value,
        hearingDate: document.getElementById("modHrDate").value || null,
        courtRoom: document.getElementById("modHrCourt").value,
        adjournmentCount: document.getElementById("modHrAdj").value,
        nextDateReason: document.getElementById("modHrReason").value,
        nextAction: document.getElementById("modHrAction").value,
        orderSummary: document.getElementById("modHrOrder").value
      })
    });
    showBanner("Hearing & Cause List updated.", "success");
    await syncAndCheckHealth();
  } catch (err) {
    if (!err.isAuth) showBanner(err.message);
  }
}

async function saveLimitationDates(caseId) {
  const c = STATE.cases.find((x) => x.caseId === caseId);
  try {
    await apiJson("/api/cases", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caseId,
        action: "update_hearing",
        status: c?.hearingRadar?.status || "upcoming",
        interimOrderExpiry: document.getElementById("limInterimDate").value || null,
        statutoryDeadlineDate: document.getElementById("limStatDate").value || null
      })
    });
    showBanner("Limitation & interim expiry dates updated.", "success");
    await syncAndCheckHealth();
  } catch (err) {
    if (!err.isAuth) showBanner(err.message);
  }
}

async function pushPrecedentToCase(caseId) {
  const draft = document.getElementById("precedentEditor")?.innerText || "";
  try {
    await apiJson("/api/cases", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caseId,
        action: "verify_sections",
        verifications: [],
        overrideNotes: `Approved precedent (${STATE.activePrecedentKey}) pushed from Drafts.`,
        approvedDraft: draft
      })
    });
    showBanner(`Precedent saved to ${caseId} approved draft.`, "success");
    await syncAndCheckHealth();
  } catch (err) {
    if (!err.isAuth) showBanner(err.message);
  }
}

async function runConflictCheck(caseId, action = "check") {
  const targetCaseId = caseId || STATE.selectedCaseId || getSelectedCase()?.caseId;
  const inlineAlert = document.getElementById("conflictInlineAlert");
  if (inlineAlert) inlineAlert.classList.add("hidden");
  hideBanner();

  if (!targetCaseId) {
    showBanner("No case selected. Please choose a case to screen for conflicts.", "warn");
    return;
  }

  const partyName = document.getElementById("cgPartyName")?.value.trim() || "";
  const partyCnic = document.getElementById("cgPartyCnic")?.value.trim() || "";
  const opposingPartyName = document.getElementById("cgOppName")?.value.trim() || "";
  const opposingPartyCnic = document.getElementById("cgOppCnic")?.value.trim() || "";
  const overrideJustification = document.getElementById("cgOverrideJust")?.value.trim() || "";

  if (!partyName && !opposingPartyName && !partyCnic && !opposingPartyCnic) {
    const msg = "Please enter at least a Client / Party Name or Opposing Party Name to run conflict screening.";
    if (inlineAlert) {
      inlineAlert.className = "banner banner-warn";
      inlineAlert.textContent = msg;
      inlineAlert.classList.remove("hidden");
    }
    showBanner(msg, "warn");
    document.getElementById("cgPartyName")?.focus();
    return;
  }

  const checkBtn = document.getElementById("cgRunCheckBtn");
  const acceptBtn = document.getElementById("cgAcceptBriefBtn");
  if (checkBtn) checkBtn.disabled = true;
  if (acceptBtn) acceptBtn.disabled = true;

  try {
    const resp = await fetch("/api/conflicts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caseId: targetCaseId,
        action,
        partyName,
        partyCnic,
        opposingPartyName,
        opposingPartyCnic,
        overrideJustification
      })
    });

    if (resp.status === 401) {
      showLoginGate();
      return;
    }

    const data = await resp.json();

    if (!resp.ok) {
      const errDetail = data?.error || (data?.conflict?.reason ? `${data.conflict.status}: ${data.conflict.reason}` : `Conflict check failed (HTTP ${resp.status})`);
      if (inlineAlert) {
        inlineAlert.className = "banner banner-error";
        inlineAlert.textContent = errDetail;
        inlineAlert.classList.remove("hidden");
      }
      showBanner(errDetail, "error");
      if (resp.status === 409) {
        document.getElementById("cgOverrideJust")?.focus();
      }
      return;
    }

    const status = data.conflict?.status || "CHECKED";
    const reason = data.conflict?.reason || "";
    const isSuccess = status === "CLEAR" || status === "OVERRIDDEN";
    const statusMsg = action === "accept"
      ? `Brief successfully accepted into active docket! Conflict Gate: ${status}. ${reason}`
      : `Conflict Gate: ${status} — ${reason}`;

    if (inlineAlert) {
      inlineAlert.className = isSuccess ? "banner banner-success" : "banner banner-warn";
      inlineAlert.textContent = statusMsg;
      inlineAlert.classList.remove("hidden");
    }
    showBanner(statusMsg, isSuccess ? "success" : "warn");

    await syncAndCheckHealth();
  } catch (err) {
    const msg = err?.message || "Failed to communicate with /api/conflicts.";
    if (inlineAlert) {
      inlineAlert.className = "banner banner-error";
      inlineAlert.textContent = msg;
      inlineAlert.classList.remove("hidden");
    }
    showBanner(msg, "error");
  } finally {
    if (checkBtn) checkBtn.disabled = false;
    if (acceptBtn) acceptBtn.disabled = false;
  }
}

async function uploadChamberEvidence(caseId) {
  const file = document.getElementById("evUploadInput")?.files?.[0];
  if (!file) return;
  if (!ALLOWED_VAULT_EXT_RE.test(file.name) || file.size === 0 || file.size > MAX_VAULT_BYTES) {
    return showBanner("Rejected: only PDF, JPG, PNG, or WEBP files <= 4 MB are allowed.");
  }
  try {
    const contentBase64 = await fileToBase64(file);
    const data = await apiJson("/api/evidence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caseId, fileName: file.name, mimeType: file.type, contentBase64, documentType: "chamber_filing_evidence" })
    });
    showBanner(`Sealed ${data.evidence.fileName} (v${data.evidence.version}) • SHA-256: ${data.evidence.sha256}`, "success");
    delete STATE.caseEvidenceMap[caseId];
    await syncAndCheckHealth();
  } catch (err) {
    if (!err.isAuth) showBanner(err.message);
  }
}

async function verifyChamberEvidence(btnEl) {
  const caseId = btnEl.dataset.caseId;
  const evidenceId = btnEl.dataset.evId;
  const file = document.getElementById(`ev-chk-${evidenceId}`)?.files?.[0];
  if (!file) return showBanner("Select the file to verify against stored SHA-256 hash.", "warn");
  try {
    const contentBase64 = await fileToBase64(file);
    const data = await apiJson("/api/evidence/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caseId, evidenceId, fileName: file.name, mimeType: file.type, contentBase64 })
    });
    showBanner(
      data.verified ? `MATCH: ${data.fileName} is untampered (${data.recomputedSha256}).` : `TAMPER ALERT: Hash mismatch for ${data.fileName}!`,
      data.verified ? "success" : "error"
    );
    await syncAndCheckHealth();
  } catch (err) {
    if (!err.isAuth) showBanner(err.message);
  }
}

async function saveAgreedFee(caseId) {
  try {
    await apiJson("/api/billing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caseId, action: "set_agreed_fee", totalAgreedFeePKR: Number(document.getElementById("bilAgreedInput").value || 0) })
    });
    delete STATE.caseBillingMap[caseId];
    showBanner("Agreed counsel fee updated.", "success");
    await syncAndCheckHealth();
  } catch (err) {
    if (!err.isAuth) showBanner(err.message);
  }
}

async function submitInstallment(caseId, action) {
  try {
    const dateVal = document.getElementById("bilDate").value;
    await apiJson("/api/billing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caseId, action,
        amountPKR: Number(document.getElementById("bilAmt").value || 0),
        date: dateVal, dueDate: dateVal,
        method: document.getElementById("bilMethod").value,
        description: document.getElementById("bilDesc").value
      })
    });
    delete STATE.caseBillingMap[caseId];
    showBanner(action === "draft_receipt" ? "Pending receipt drafted." : "Paid installment recorded.", "success");
    await syncAndCheckHealth();
  } catch (err) {
    if (!err.isAuth) showBanner(err.message);
  }
}

async function submitExpense(caseId) {
  try {
    await apiJson("/api/billing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caseId, action: "add_expense",
        category: document.getElementById("expCat").value,
        amountPKR: Number(document.getElementById("expAmt").value || 0),
        date: todayIso(),
        description: document.getElementById("expDesc").value
      })
    });
    delete STATE.caseBillingMap[caseId];
    showBanner("Expense logged.", "success");
    await syncAndCheckHealth();
  } catch (err) {
    if (!err.isAuth) showBanner(err.message);
  }
}

async function markPaid(btnEl) {
  try {
    await apiJson("/api/billing", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caseId: btnEl.dataset.caseId, entryId: btnEl.dataset.entryId, action: "mark_paid" })
    });
    delete STATE.caseBillingMap[btnEl.dataset.caseId];
    showBanner("Installment marked PAID.", "success");
    await syncAndCheckHealth();
  } catch (err) {
    if (!err.isAuth) showBanner(err.message);
  }
}

async function voidEntry(btnEl) {
  const voidReason = window.prompt("Enter void reason (minimum 5 characters):");
  if (!voidReason) return;
  try {
    await apiJson("/api/billing", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caseId: btnEl.dataset.caseId, entryId: btnEl.dataset.entryId, action: "void_entry", voidReason })
    });
    delete STATE.caseBillingMap[btnEl.dataset.caseId];
    showBanner("Billing entry voided.", "success");
    await syncAndCheckHealth();
  } catch (err) {
    if (!err.isAuth) showBanner(err.message);
  }
}

async function submitNewTask(e) {
  e.preventDefault();
  try {
    await apiJson("/api/chamber-tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: document.getElementById("tskTitle").value,
        caseId: document.getElementById("tskCaseId").value || null,
        category: document.getElementById("tskCategory").value,
        assigneeRole: document.getElementById("tskRole").value,
        dueDate: document.getElementById("tskDue").value || null
      })
    });
    showBanner("Team task added.", "success");
    await syncAndCheckHealth();
  } catch (err) {
    if (!err.isAuth) showBanner(err.message);
  }
}

async function toggleTaskStatus(btnEl) {
  try {
    await apiJson("/api/chamber-tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ taskId: btnEl.dataset.taskId, status: btnEl.dataset.status })
    });
    await syncAndCheckHealth();
  } catch (err) {
    if (!err.isAuth) showBanner(err.message);
  }
}

async function saveAdvocateProfile(e) {
  e.preventDefault();
  try {
    const data = await apiJson("/api/advocates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: document.getElementById("setAdvName").value,
        barCouncilId: document.getElementById("setAdvBar").value,
        provinces: [document.getElementById("setAdvProv").value.trim()],
        districts: document.getElementById("setAdvDist").value.split(",").map((s) => s.trim()).filter(Boolean),
        practiceAreas: ["criminal_homicide", "land_encroachment", "civil", "family", "cyber_peca", "consumer_labour"],
        chamberAddress: document.getElementById("setAdvAddr").value,
        available: document.getElementById("setAdvAvail").checked
      })
    });
    showBanner(`Saved Bar profile for '${data.advocate.name}' (${STATE.user?.chamberId}).`, "success");
  } catch (err) {
    if (!err.isAuth) showBanner(err.message);
  }
}

function exportChamberBackup(format) {
  if (!STATE.user || STATE.user.role === "chamber_clerk") {
    return showBanner("Only Advocates may export Chamber backups.", "warn");
  }
  window.open(`/api/export?format=${encodeURIComponent(format)}`, "_blank", "noopener,noreferrer");
}

// Keyboard shortcut '/' focuses global search
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "") && !document.activeElement?.isContentEditable) {
    e.preventDefault();
    document.getElementById("globalSearchInput")?.focus();
  }
});

function getChamberNotesKey() {
  return `hq_chamber_notes_${STATE.user?.chamberId || "default"}`;
}

function getChamberTargetKey() {
  return `hq_chamber_target_${STATE.user?.chamberId || "default"}`;
}

function saveChamberNotes() {
  const val = document.getElementById("chamberScratchpad")?.value || "";
  localStorage.setItem(getChamberNotesKey(), val);
  showBanner("Chamber notes saved locally.", "success");
}

function saveChamberTarget() {
  const raw = Number(document.getElementById("chamberTargetInput")?.value || 0);
  localStorage.setItem(getChamberTargetKey(), String(Math.max(0, Number.isFinite(raw) ? raw : 0)));
  renderCurrentModule();
  showBanner("Monthly collection target updated.", "success");
}

function openAddCaseModal() {
  document.getElementById("addCaseError")?.classList.add("hidden");
  document.getElementById("addCaseModalBackdrop")?.classList.remove("hidden");
  document.getElementById("addCaseModal")?.classList.remove("hidden");
  document.getElementById("newCaseTitle")?.focus();
}

function closeAddCaseModal() {
  document.getElementById("addCaseModalBackdrop")?.classList.add("hidden");
  document.getElementById("addCaseModal")?.classList.add("hidden");
}

async function submitAddChamberCase(e) {
  e.preventDefault();
  const errEl = document.getElementById("addCaseError");
  const btn = document.getElementById("addCaseSubmitBtn");
  errEl?.classList.add("hidden");
  if (btn) btn.disabled = true;

  try {
  const province = (
      document.getElementById("newCaseProvince")?.value ||
      document.getElementById("caseProvince")?.value ||
      "Sindh"
    ).trim();
    const district = (
      document.getElementById("newCaseDistrict")?.value ||
      document.getElementById("caseDistrict")?.value ||
      "Hyderabad"
    ).trim();

    const data = await apiJson("/api/cases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: "chamber",
        caseId: document.getElementById("newCaseId")?.value.trim() || undefined,
        title: document.getElementById("newCaseTitle")?.value.trim(),
        practiceArea: document.getElementById("newCasePracticeArea")?.value,
        courtRoom: document.getElementById("newCaseCourt")?.value.trim(),
        status: document.getElementById("newCaseStatus")?.value,
        hearingDate: document.getElementById("newCaseHearingDate")?.value || null,
        nextAction: document.getElementById("newCaseNextAction")?.value.trim() || "Chamber Next Action",
        province,
        district,
        city: district
      })
    });
    if (data?.case?.caseId) STATE.selectedCaseId = data.case.caseId;
    document.getElementById("newCaseId").value = "";
    document.getElementById("newCaseTitle").value = "";
    document.getElementById("newCaseCourt").value = "";
    document.getElementById("newCaseHearingDate").value = "";
    document.getElementById("newCaseNextAction").value = "";
    closeAddCaseModal();
    showBanner(`Chamber case '${data.case.caseId}' added to Active Docket.`, "success");
    await syncAndCheckHealth();
  } catch (err) {
    if (errEl) {
      errEl.textContent = err?.message || "Could not create chamber case.";
      errEl.classList.remove("hidden");
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}
document.addEventListener("DOMContentLoaded", checkChamberSession);
