const fs = require("fs");
const os = require("os");
const path = require("path");

function getFileStorePath() {
  if (process.env.CASE_STORE_PATH) return process.env.CASE_STORE_PATH;
  if (process.env.VERCEL) return path.join(os.tmpdir(), "haqooqai-cases.json");
  return path.join(process.cwd(), "data", "cases.json");
}

function getSiblingStorePath(envVar, fileName) {
  if (process.env[envVar]) return process.env[envVar];
  return path.join(path.dirname(getFileStorePath()), fileName);
}

let fileMutex = Promise.resolve();
function withFileLock(task) {
  const run = fileMutex.then(task, task);
  fileMutex = run.catch(() => {});
  return run;
}

function defaultChamberId() {
  return (process.env.DEFAULT_CHAMBER_ID || "chamber-default").trim().toLowerCase();
}

class FileSystemCaseAdapter {
  constructor(filePath = getFileStorePath()) {
    this.driver = "file";
    this.filePath = filePath;
    this.evidencePath = getSiblingStorePath("EVIDENCE_STORE_PATH", "evidence.json");
    this.conflictsPath = getSiblingStorePath("CONFLICT_STORE_PATH", "conflicts.json");
    this.billingLedgersPath = getSiblingStorePath("BILLING_LEDGER_STORE_PATH", "billing-ledgers.json");
    this.billingEntriesPath = getSiblingStorePath("BILLING_ENTRIES_STORE_PATH", "billing-entries.json");
    this.tasksPath = getSiblingStorePath("CHAMBER_TASKS_STORE_PATH", "chamber-tasks.json");
  }

  readJsonArraySync(targetPath) {
    try {
      if (!fs.existsSync(targetPath)) return [];
      const parsed = JSON.parse(fs.readFileSync(targetPath, "utf8"));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  writeJsonArraySync(targetPath, records) {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(records, null, 2), "utf8");
    fs.renameSync(tmp, targetPath);
  }

  async createCase(caseRecord) {
    return withFileLock(async () => {
      const records = this.readJsonArraySync(this.filePath);
      records.unshift(caseRecord);
      this.writeJsonArraySync(this.filePath, records);
      return caseRecord;
    });
  }

  async getCaseById(caseId) {
    return this.readJsonArraySync(this.filePath).find((c) => c.caseId === caseId) || null;
  }

  async updateCase(caseId, updaterFn) {
    return withFileLock(async () => {
      const records = this.readJsonArraySync(this.filePath);
      const idx = records.findIndex((c) => c.caseId === caseId);
      if (idx === -1) return null;
      const updated = await updaterFn(records[idx]);
      records[idx] = updated;
      this.writeJsonArraySync(this.filePath, records);
      return updated;
    });
  }

  async listConsentedCases(filters = {}) {
    const records = this.readJsonArraySync(this.filePath).filter((c) => {
      if (!c) return false;
      if (!c.chamberId) return false;
      if (c.source === "citizen" && c.consentGiven !== true) return false;
      if (c.source !== "chamber" && c.consentGiven !== true) return false;
      return true;
    });
    return records
      .filter((c) => {
        if (filters.chamberId && c.chamberId !== filters.chamberId) return false;
        if (filters.status && c.hearingRadar?.status !== filters.status) return false;
        if (filters.practiceArea && c.practiceArea !== filters.practiceArea) return false;
        return true;
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  async listCasesByAdvocate(advocateId, chamberId = null) {
    const idStr = String(advocateId || "").trim();
    if (!idStr) return [];
    return this.readJsonArraySync(this.filePath).filter((c) => {
      if (!c) return false;
      if (chamberId && (!c.chamberId || c.chamberId !== chamberId)) return false;
      if (c.source === "citizen" && c.consentGiven !== true) return false;
      return (
        c.assignedAdvocateId === idStr ||
        c.conflictGate?.advocateId === idStr ||
        (Array.isArray(c.auditLog) && c.auditLog.some((a) => a.actor === idStr))
      );
    });
  }

  async addEvidenceRecord(evidenceRecord) {
    return withFileLock(async () => {
      const records = this.readJsonArraySync(this.evidencePath);
      records.unshift(evidenceRecord);
      this.writeJsonArraySync(this.evidencePath, records);
      return evidenceRecord;
    });
  }

  async listEvidenceByCase(caseId) {
    return this.readJsonArraySync(this.evidencePath)
      .filter((e) => e.caseId === caseId)
      .sort((a, b) => Number(b.version || 0) - Number(a.version || 0));
  }

  async getEvidenceById(caseId, evidenceId) {
    return (await this.listEvidenceByCase(caseId)).find((e) => e.evidenceId === evidenceId) || null;
  }

  async saveConflictCheck(conflictRecord) {
    return withFileLock(async () => {
      const records = this.readJsonArraySync(this.conflictsPath);
      records.unshift(conflictRecord);
      this.writeJsonArraySync(this.conflictsPath, records);
      return conflictRecord;
    });
  }

  async listConflictChecksByCase(caseId) {
    return this.readJsonArraySync(this.conflictsPath)
      .filter((c) => c.caseId === caseId)
      .sort((a, b) => new Date(b.checkedAt).getTime() - new Date(a.checkedAt).getTime());
  }

  async listConflictChecksByAdvocate(advocateId, chamberId = null) {
    return this.readJsonArraySync(this.conflictsPath)
      .filter((c) => c.advocateId === advocateId && (!chamberId || (c.chamberId || defaultChamberId()) === chamberId))
      .sort((a, b) => new Date(b.checkedAt).getTime() - new Date(a.checkedAt).getTime());
  }

  async getBillingLedger(caseId) {
    return this.readJsonArraySync(this.billingLedgersPath).find((l) => l.caseId === caseId) || null;
  }

  async listAllBillingLedgers(chamberId = null) {
    const all = this.readJsonArraySync(this.billingLedgersPath);
    return chamberId ? all.filter((l) => (l.chamberId || defaultChamberId()) === chamberId) : all;
  }

  async upsertBillingLedger(ledgerRecord) {
    return withFileLock(async () => {
      const ledgers = this.readJsonArraySync(this.billingLedgersPath);
      const idx = ledgers.findIndex((l) => l.caseId === ledgerRecord.caseId);
      if (idx >= 0) ledgers[idx] = ledgerRecord;
      else ledgers.unshift(ledgerRecord);
      this.writeJsonArraySync(this.billingLedgersPath, ledgers);
      return ledgerRecord;
    });
  }

  async addBillingEntry(entryRecord) {
    return withFileLock(async () => {
      const entries = this.readJsonArraySync(this.billingEntriesPath);
      entries.unshift(entryRecord);
      this.writeJsonArraySync(this.billingEntriesPath, entries);
      return entryRecord;
    });
  }

  async updateBillingEntry(caseId, entryId, updaterFn) {
    return withFileLock(async () => {
      const entries = this.readJsonArraySync(this.billingEntriesPath);
      const idx = entries.findIndex((e) => e.caseId === caseId && e.entryId === entryId);
      if (idx === -1) return null;
      const updated = await updaterFn(entries[idx]);
      entries[idx] = updated;
      this.writeJsonArraySync(this.billingEntriesPath, entries);
      return updated;
    });
  }

  async listBillingEntriesByCase(caseId) {
    return this.readJsonArraySync(this.billingEntriesPath)
      .filter((e) => e.caseId === caseId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async listAllBillingEntries(chamberId = null) {
    const all = this.readJsonArraySync(this.billingEntriesPath);
    return (chamberId ? all.filter((e) => (e.chamberId || defaultChamberId()) === chamberId) : all)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  // Sprint 3: Tenant-Scoped Chamber Team Tasks
  async createChamberTask(taskRecord) {
    return withFileLock(async () => {
      const tasks = this.readJsonArraySync(this.tasksPath);
      tasks.unshift(taskRecord);
      this.writeJsonArraySync(this.tasksPath, tasks);
      return taskRecord;
    });
  }

  async listChamberTasks({ chamberId, caseId = "", status = "", assigneeRole = "" }) {
    return this.readJsonArraySync(this.tasksPath)
      .filter((t) => {
        if (t.chamberId !== chamberId) return false;
        if (caseId && t.caseId !== caseId) return false;
        if (status && t.status !== status) return false;
        if (assigneeRole && t.assigneeRole !== assigneeRole) return false;
        return true;
      })
      .sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
  }

  async updateChamberTask(chamberId, taskId, updaterFn) {
    return withFileLock(async () => {
      const tasks = this.readJsonArraySync(this.tasksPath);
      const idx = tasks.findIndex((t) => t.taskId === taskId && t.chamberId === chamberId);
      if (idx === -1) return null;
      const updated = await updaterFn(tasks[idx]);
      tasks[idx] = updated;
      this.writeJsonArraySync(this.tasksPath, tasks);
      return updated;
    });
  }

  async ping() {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
      return { driver: this.driver, ok: true };
    } catch {
      return { driver: this.driver, ok: false };
    }
  }
}

class SupabasePostgresAdapter {
  constructor(url, serviceRoleKey) {
    this.driver = "supabase";
    this.baseUrl = url.replace(/\/$/, "");
    this.key = serviceRoleKey;
  }

  headers(extra = {}) {
    return {
      "Content-Type": "application/json",
      apikey: this.key,
      Authorization: `Bearer ${this.key}`,
      ...extra
    };
  }

  async createCase(caseRecord) {
    const resp = await fetch(`${this.baseUrl}/rest/v1/haqooq_cases`, {
      method: "POST",
      headers: this.headers({ Prefer: "return=representation" }),
      body: JSON.stringify({
        case_id: caseRecord.caseId,
        chamber_id: caseRecord.chamberId || null,
        consent_given: Boolean(caseRecord.consentGiven),
        consent_token: caseRecord.consentToken,
        jurisdiction_province: caseRecord.jurisdiction?.province || "",
        jurisdiction_district: caseRecord.jurisdiction?.district || "",
        practice_area: caseRecord.practiceArea,
        hearing_status: caseRecord.hearingRadar?.status || "pending_intake",
        payload: caseRecord,
        created_at: caseRecord.createdAt,
        updated_at: caseRecord.updatedAt
      })
    });
    if (!resp.ok) throw new Error(`Supabase createCase failed (${resp.status})`);
    const rows = await resp.json();
    return rows?.[0]?.payload || caseRecord;
  }

  async getCaseById(caseId) {
    const url = `${this.baseUrl}/rest/v1/haqooq_cases?case_id=eq.${encodeURIComponent(caseId)}&select=payload&limit=1`;
    const resp = await fetch(url, { headers: this.headers() });
    if (!resp.ok) throw new Error(`Supabase getCaseById failed (${resp.status})`);
    const rows = await resp.json();
    return rows?.[0]?.payload || null;
  }

  async updateCase(caseId, updaterFn) {
    const existing = await this.getCaseById(caseId);
    if (!existing) return null;
    const updated = await updaterFn(existing);
    const url = `${this.baseUrl}/rest/v1/haqooq_cases?case_id=eq.${encodeURIComponent(caseId)}`;
    const resp = await fetch(url, {
      method: "PATCH",
      headers: this.headers({ Prefer: "return=representation" }),
      body: JSON.stringify({
        chamber_id: updated.chamberId || null,
        consent_given: Boolean(updated.consentGiven),
        consent_token: updated.consentToken,
        hearing_status: updated.hearingRadar?.status || "pending_intake",
        payload: updated,
        updated_at: updated.updatedAt
      })
    });
    if (!resp.ok) throw new Error(`Supabase updateCase failed (${resp.status})`);
    const rows = await resp.json();
    return rows?.[0]?.payload || updated;
  }

  async listConsentedCases(filters = {}) {
    const params = [
      "consent_given=eq.true",
      "chamber_id=not.is.null",
      "select=payload",
      "order=updated_at.desc",
      "limit=200"
    ];
    if (filters.chamberId) params.push(`chamber_id=eq.${encodeURIComponent(filters.chamberId)}`);
    if (filters.status) params.push(`hearing_status=eq.${encodeURIComponent(filters.status)}`);
    if (filters.practiceArea) params.push(`practice_area=eq.${encodeURIComponent(filters.practiceArea)}`);
    const resp = await fetch(`${this.baseUrl}/rest/v1/haqooq_cases?${params.join("&")}`, { headers: this.headers() });
    if (!resp.ok) throw new Error(`Supabase listConsentedCases failed (${resp.status})`);
    const rows = await resp.json();
    return (rows || [])
      .map((r) => r.payload)
      .filter((c) => {
        if (!c || !c.chamberId) return false;
        if (filters.chamberId && c.chamberId !== filters.chamberId) return false;
        if (c.source === "citizen" && c.consentGiven !== true) return false;
        if (c.source !== "chamber" && c.consentGiven !== true) return false;
        return true;
      });
  }

  async listCasesByAdvocate(advocateId, chamberId = null) {
    const params = ["select=payload", "order=updated_at.desc", "limit=500"];
    if (chamberId) params.push(`chamber_id=eq.${encodeURIComponent(chamberId)}`);
    const resp = await fetch(`${this.baseUrl}/rest/v1/haqooq_cases?${params.join("&")}`, { headers: this.headers() });
    if (!resp.ok) throw new Error(`Supabase listCasesByAdvocate failed (${resp.status})`);
    const rows = await resp.json();
    return (rows || [])
      .map((r) => r.payload)
      .filter((c) => c && (c.assignedAdvocateId === advocateId || c.conflictGate?.advocateId === advocateId));
  }

  async addEvidenceRecord(evidenceRecord) {
    const resp = await fetch(`${this.baseUrl}/rest/v1/haqooq_evidence`, {
      method: "POST",
      headers: this.headers({ Prefer: "return=representation" }),
      body: JSON.stringify({
        evidence_id: evidenceRecord.evidenceId,
        case_id: evidenceRecord.caseId,
        version: evidenceRecord.version,
        file_name: evidenceRecord.fileName,
        mime_type: evidenceRecord.mimeType,
        extension: evidenceRecord.extension,
        size_bytes: evidenceRecord.sizeBytes,
        sha256: evidenceRecord.sha256,
        uploader_role: evidenceRecord.uploaderRole,
        uploaded_at: evidenceRecord.uploadedAt,
        payload: evidenceRecord
      })
    });
    if (!resp.ok) throw new Error(`Supabase addEvidenceRecord failed (${resp.status})`);
    const rows = await resp.json();
    return rows?.[0]?.payload || evidenceRecord;
  }

  async listEvidenceByCase(caseId) {
    const url = `${this.baseUrl}/rest/v1/haqooq_evidence?case_id=eq.${encodeURIComponent(caseId)}&select=payload&order=version.desc`;
    const resp = await fetch(url, { headers: this.headers() });
    if (!resp.ok) throw new Error(`Supabase listEvidenceByCase failed (${resp.status})`);
    const rows = await resp.json();
    return (rows || []).map((r) => r.payload).filter(Boolean);
  }

  async getEvidenceById(caseId, evidenceId) {
    const url = `${this.baseUrl}/rest/v1/haqooq_evidence?case_id=eq.${encodeURIComponent(caseId)}&evidence_id=eq.${encodeURIComponent(evidenceId)}&select=payload&limit=1`;
    const resp = await fetch(url, { headers: this.headers() });
    if (!resp.ok) throw new Error(`Supabase getEvidenceById failed (${resp.status})`);
    const rows = await resp.json();
    return rows?.[0]?.payload || null;
  }

  async saveConflictCheck(conflictRecord) {
    const resp = await fetch(`${this.baseUrl}/rest/v1/haqooq_conflicts`, {
      method: "POST",
      headers: this.headers({ Prefer: "return=representation" }),
      body: JSON.stringify({
        conflict_id: conflictRecord.conflictId,
        case_id: conflictRecord.caseId,
        advocate_id: conflictRecord.advocateId,
        status: conflictRecord.status,
        party_name_norm: conflictRecord.partyNameNorm,
        opposing_name_norm: conflictRecord.opposingNameNorm,
        party_cnic_hash: conflictRecord.partyCnicHash,
        opposing_cnic_hash: conflictRecord.opposingCnicHash,
        matched_case_id: conflictRecord.matchedCaseId,
        reason: conflictRecord.reason,
        override_justification: conflictRecord.overrideJustification,
        checked_at: conflictRecord.checkedAt,
        payload: conflictRecord
      })
    });
    if (!resp.ok) throw new Error(`Supabase saveConflictCheck failed (${resp.status})`);
    const rows = await resp.json();
    return rows?.[0]?.payload || conflictRecord;
  }

  async listConflictChecksByCase(caseId) {
    const url = `${this.baseUrl}/rest/v1/haqooq_conflicts?case_id=eq.${encodeURIComponent(caseId)}&select=payload&order=checked_at.desc`;
    const resp = await fetch(url, { headers: this.headers() });
    if (!resp.ok) throw new Error(`Supabase listConflictChecksByCase failed (${resp.status})`);
    const rows = await resp.json();
    return (rows || []).map((r) => r.payload).filter(Boolean);
  }

  async listConflictChecksByAdvocate(advocateId, chamberId = null) {
    const url = `${this.baseUrl}/rest/v1/haqooq_conflicts?advocate_id=eq.${encodeURIComponent(advocateId)}&select=payload&order=checked_at.desc&limit=500`;
    const resp = await fetch(url, { headers: this.headers() });
    if (!resp.ok) throw new Error(`Supabase listConflictChecksByAdvocate failed (${resp.status})`);
    const rows = await resp.json();
    return (rows || [])
      .map((r) => r.payload)
      .filter((c) => c && (!chamberId || (c.chamberId || defaultChamberId()) === chamberId));
  }

  async getBillingLedger(caseId) {
    const url = `${this.baseUrl}/rest/v1/haqooq_billing_ledger?case_id=eq.${encodeURIComponent(caseId)}&select=payload&limit=1`;
    const resp = await fetch(url, { headers: this.headers() });
    if (!resp.ok) throw new Error(`Supabase getBillingLedger failed (${resp.status})`);
    const rows = await resp.json();
    return rows?.[0]?.payload || null;
  }

  async listAllBillingLedgers(chamberId = null) {
    const params = ["select=payload", "order=updated_at.desc", "limit=500"];
    if (chamberId) params.push(`chamber_id=eq.${encodeURIComponent(chamberId)}`);
    const resp = await fetch(`${this.baseUrl}/rest/v1/haqooq_billing_ledger?${params.join("&")}`, { headers: this.headers() });
    if (!resp.ok) throw new Error(`Supabase listAllBillingLedgers failed (${resp.status})`);
    const rows = await resp.json();
    return (rows || []).map((r) => r.payload).filter(Boolean);
  }

  async upsertBillingLedger(ledgerRecord) {
    const resp = await fetch(`${this.baseUrl}/rest/v1/haqooq_billing_ledger?on_conflict=case_id`, {
      method: "POST",
      headers: this.headers({ Prefer: "resolution=merge-duplicates,return=representation" }),
      body: JSON.stringify({
        case_id: ledgerRecord.caseId,
        chamber_id: ledgerRecord.chamberId || null,
        total_agreed_fee_pkr: ledgerRecord.totalAgreedFeePKR,
        total_paid_pkr: ledgerRecord.totalPaidPKR,
        total_expenses_pkr: ledgerRecord.totalExpensesPKR,
        balance_due_pkr: ledgerRecord.balanceDuePKR,
        currency: "PKR",
        updated_by: ledgerRecord.updatedBy || "",
        updated_at: ledgerRecord.updatedAt,
        payload: ledgerRecord
      })
    });
    if (!resp.ok) throw new Error(`Supabase upsertBillingLedger failed (${resp.status})`);
    const rows = await resp.json();
    return rows?.[0]?.payload || ledgerRecord;
  }

  async addBillingEntry(entryRecord) {
    const resp = await fetch(`${this.baseUrl}/rest/v1/haqooq_billing_entries`, {
      method: "POST",
      headers: this.headers({ Prefer: "return=representation" }),
      body: JSON.stringify({
        entry_id: entryRecord.entryId,
        case_id: entryRecord.caseId,
        chamber_id: entryRecord.chamberId || null,
        entry_type: entryRecord.entryType,
        amount_pkr: entryRecord.amountPKR,
        entry_date: entryRecord.date,
        due_date: entryRecord.dueDate || null,
        method: entryRecord.method || null,
        receipt_ref: entryRecord.receiptRef || null,
        category: entryRecord.category || null,
        description: entryRecord.description || null,
        status: entryRecord.status,
        created_by: entryRecord.createdBy,
        created_role: entryRecord.createdRole,
        voided_by: entryRecord.voidedBy || null,
        voided_at: entryRecord.voidedAt || null,
        void_reason: entryRecord.voidReason || null,
        created_at: entryRecord.createdAt,
        payload: entryRecord
      })
    });
    if (!resp.ok) throw new Error(`Supabase addBillingEntry failed (${resp.status})`);
    const rows = await resp.json();
    return rows?.[0]?.payload || entryRecord;
  }

  async updateBillingEntry(caseId, entryId, updaterFn) {
    const existing = (await this.listBillingEntriesByCase(caseId)).find((e) => e.entryId === entryId);
    if (!existing) return null;
    const updated = await updaterFn(existing);
    const url = `${this.baseUrl}/rest/v1/haqooq_billing_entries?entry_id=eq.${encodeURIComponent(entryId)}&case_id=eq.${encodeURIComponent(caseId)}`;
    const resp = await fetch(url, {
      method: "PATCH",
      headers: this.headers({ Prefer: "return=representation" }),
      body: JSON.stringify({
        status: updated.status,
        receipt_ref: updated.receiptRef || null,
        voided_by: updated.voidedBy || null,
        voided_at: updated.voidedAt || null,
        void_reason: updated.voidReason || null,
        payload: updated
      })
    });
    if (!resp.ok) throw new Error(`Supabase updateBillingEntry failed (${resp.status})`);
    const rows = await resp.json();
    return rows?.[0]?.payload || updated;
  }

  async listBillingEntriesByCase(caseId) {
    const url = `${this.baseUrl}/rest/v1/haqooq_billing_entries?case_id=eq.${encodeURIComponent(caseId)}&select=payload&order=created_at.desc`;
    const resp = await fetch(url, { headers: this.headers() });
    if (!resp.ok) throw new Error(`Supabase listBillingEntriesByCase failed (${resp.status})`);
    const rows = await resp.json();
    return (rows || []).map((r) => r.payload).filter(Boolean);
  }

  async listAllBillingEntries(chamberId = null) {
    const params = ["select=payload", "order=created_at.desc", "limit=1000"];
    if (chamberId) params.push(`chamber_id=eq.${encodeURIComponent(chamberId)}`);
    const resp = await fetch(`${this.baseUrl}/rest/v1/haqooq_billing_entries?${params.join("&")}`, { headers: this.headers() });
    if (!resp.ok) throw new Error(`Supabase listAllBillingEntries failed (${resp.status})`);
    const rows = await resp.json();
    return (rows || []).map((r) => r.payload).filter(Boolean);
  }

  async createChamberTask(taskRecord) {
    const resp = await fetch(`${this.baseUrl}/rest/v1/haqooq_chamber_tasks`, {
      method: "POST",
      headers: this.headers({ Prefer: "return=representation" }),
      body: JSON.stringify({
        task_id: taskRecord.taskId,
        chamber_id: taskRecord.chamberId,
        case_id: taskRecord.caseId || null,
        title: taskRecord.title,
        category: taskRecord.category,
        assignee_role: taskRecord.assigneeRole,
        assignee_email: taskRecord.assigneeEmail || null,
        due_date: taskRecord.dueDate || null,
        status: taskRecord.status,
        created_by: taskRecord.createdBy,
        created_at: taskRecord.createdAt,
        updated_at: taskRecord.updatedAt,
        payload: taskRecord
      })
    });
    if (!resp.ok) throw new Error(`Supabase createChamberTask failed (${resp.status})`);
    const rows = await resp.json();
    return rows?.[0]?.payload || taskRecord;
  }

  async listChamberTasks({ chamberId, caseId = "", status = "", assigneeRole = "" }) {
    const params = [`chamber_id=eq.${encodeURIComponent(chamberId)}`, "select=payload", "order=updated_at.desc", "limit=200"];
    if (caseId) params.push(`case_id=eq.${encodeURIComponent(caseId)}`);
    if (status) params.push(`status=eq.${encodeURIComponent(status)}`);
    if (assigneeRole) params.push(`assignee_role=eq.${encodeURIComponent(assigneeRole)}`);
    const resp = await fetch(`${this.baseUrl}/rest/v1/haqooq_chamber_tasks?${params.join("&")}`, { headers: this.headers() });
    if (!resp.ok) throw new Error(`Supabase listChamberTasks failed (${resp.status})`);
    const rows = await resp.json();
    return (rows || []).map((r) => r.payload).filter(Boolean);
  }

  async updateChamberTask(chamberId, taskId, updaterFn) {
    const existing = (await this.listChamberTasks({ chamberId })).find((t) => t.taskId === taskId);
    if (!existing) return null;
    const updated = await updaterFn(existing);
    const url = `${this.baseUrl}/rest/v1/haqooq_chamber_tasks?task_id=eq.${encodeURIComponent(taskId)}&chamber_id=eq.${encodeURIComponent(chamberId)}`;
    const resp = await fetch(url, {
      method: "PATCH",
      headers: this.headers({ Prefer: "return=representation" }),
      body: JSON.stringify({
        status: updated.status,
        assignee_role: updated.assigneeRole,
        assignee_email: updated.assigneeEmail || null,
        due_date: updated.dueDate || null,
        updated_at: updated.updatedAt,
        payload: updated
      })
    });
    if (!resp.ok) throw new Error(`Supabase updateChamberTask failed (${resp.status})`);
    const rows = await resp.json();
    return rows?.[0]?.payload || updated;
  }

  async ping() {
    try {
      const resp = await fetch(`${this.baseUrl}/rest/v1/haqooq_cases?select=case_id&limit=1`, { headers: this.headers() });
      return { driver: this.driver, ok: resp.ok };
    } catch {
      return { driver: this.driver, ok: false };
    }
  }
}

function createStorageAdapter() {
  const driverOverride = (process.env.STORAGE_DRIVER || "").trim().toLowerCase();
  const supaUrl = (process.env.SUPABASE_URL || "").trim();
  const supaKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (driverOverride === "file") return new FileSystemCaseAdapter();
  if (supaUrl && supaKey) return new SupabasePostgresAdapter(supaUrl, supaKey);
  return new FileSystemCaseAdapter();
}

module.exports = {
  FileSystemCaseAdapter,
  SupabasePostgresAdapter,
  createStorageAdapter
};
