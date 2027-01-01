const crypto = require("crypto");
const { applyRateLimit } = require("./_lib/rate-limit");
const { requireChamberRole, assertTenantAccess } = require("./_lib/auth");
const { createStorageAdapter } = require("./_lib/storage-adapter");
const { createAuditEntry } = require("./_lib/case-schema");
const { logEvent, safePublicError } = require("./_lib/logger");

const store = createStorageAdapter();

const PAYMENT_METHODS = new Set([
  "cash", "bank_transfer", "cheque", "easypaisa_jazzcash", "court_challan", "stamp_vendor"
]);
const EXPENSE_CATEGORIES = new Set([
  "court_fees", "stamp_paper", "clerk_charges", "process_fee", "typing_photocopy", "other"
]);

function parseBody(req) {
  return typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
}

function escHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function roundPkr(num) {
  return Math.round(Number(num || 0) * 100) / 100;
}

function buildCaseBillingSnapshot({ caseRecord, storedLedger, entries }) {
  const totalAgreedFeePKR = roundPkr(storedLedger?.totalAgreedFeePKR || 0);
  const installments = entries.filter((e) => e.entryType === "installment");
  const expenseReimbursements = entries.filter((e) => e.entryType === "expense");

  const totalPaidPKR = roundPkr(
    installments.filter((i) => i.status === "paid").reduce((a, i) => a + Number(i.amountPKR || 0), 0)
  );
  const pendingInstallmentsPKR = roundPkr(
    installments.filter((i) => i.status === "pending").reduce((a, i) => a + Number(i.amountPKR || 0), 0)
  );
  const totalExpensesPKR = roundPkr(
    expenseReimbursements.filter((ex) => ex.status !== "void").reduce((a, ex) => a + Number(ex.amountPKR || 0), 0)
  );
  const balanceDuePKR = roundPkr(Math.max(0, totalAgreedFeePKR - totalPaidPKR));

  return {
    caseId: caseRecord.caseId,
    chamberId: caseRecord.chamberId || storedLedger?.chamberId || null,
    jurisdiction: caseRecord.jurisdiction,
    practiceArea: caseRecord.practiceArea,
    issueSummary: caseRecord.analysis?.issue_summary || "",
    totalAgreedFeePKR,
    totalPaidPKR,
    pendingInstallmentsPKR,
    balanceDuePKR,
    totalExpensesPKR,
    totalPayableWithExpensesPKR: roundPkr(balanceDuePKR + totalExpensesPKR),
    installments,
    expenseReimbursements,
    updatedAt: storedLedger?.updatedAt || caseRecord.updatedAt,
    updatedBy: storedLedger?.updatedBy || null
  };
}

function computeChamberSummary({ consentedCases, ledgers, entries }) {
  const consentedIds = new Set(consentedCases.map((c) => c.caseId));
  const ledgerByCase = new Map(ledgers.map((l) => [l.caseId, l]));
  const entriesByCase = new Map();

  for (const e of entries) {
    if (!consentedIds.has(e.caseId)) continue;
    if (!entriesByCase.has(e.caseId)) entriesByCase.set(e.caseId, []);
    entriesByCase.get(e.caseId).push(e);
  }

  const now = new Date();
  const currentMonthPrefix = now.toISOString().slice(0, 7);
  const todayIso = now.toISOString().slice(0, 10);

  let totalReceivablesPKR = 0;
  let collectedThisMonthPKR = 0;
  let overdueCount = 0;
  const caseSummaries = [];

  for (const c of consentedCases) {
    const snap = buildCaseBillingSnapshot({
      caseRecord: c,
      storedLedger: ledgerByCase.get(c.caseId) || null,
      entries: entriesByCase.get(c.caseId) || []
    });
    totalReceivablesPKR += snap.balanceDuePKR;

    for (const inst of snap.installments) {
      if (inst.status === "paid" && String(inst.date || "").startsWith(currentMonthPrefix)) {
        collectedThisMonthPKR += Number(inst.amountPKR || 0);
      }
      if (inst.status === "pending") {
        const due = inst.dueDate || inst.date;
        if (due && due < todayIso) overdueCount += 1;
      }
    }

    caseSummaries.push({
      caseId: snap.caseId,
      chamberId: snap.chamberId,
      issueSummary: snap.issueSummary,
      district: snap.jurisdiction?.district || "",
      totalAgreedFeePKR: snap.totalAgreedFeePKR,
      totalPaidPKR: snap.totalPaidPKR,
      balanceDuePKR: snap.balanceDuePKR,
      totalExpensesPKR: snap.totalExpensesPKR
    });
  }

  return {
    totalReceivablesPKR: roundPkr(totalReceivablesPKR),
    collectedThisMonthPKR: roundPkr(collectedThisMonthPKR),
    overdueCount,
    caseSummaries
  };
}

function renderPrintableReceiptHtml({ caseRecord, ledger, entry }) {
  const receiptNo = entry.receiptRef || entry.entryId;
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><title>Receipt ${escHtml(receiptNo)}</title>
<style>
  body { font-family: Arial, sans-serif; color: #0f172a; margin: 24px; }
  .box { max-width: 680px; margin: 0 auto; border: 2px solid #0b192c; padding: 24px; border-radius: 10px; }
  .head { border-bottom: 2px solid #d97706; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; }
  .row { display: flex; justify-content: space-between; padding: 7px 0; border-bottom: 1px dashed #cbd5e1; font-size: 14px; }
  .total { font-size: 16px; font-weight: 800; color: #047857; margin-top: 8px; }
  @media print { button { display: none; } }
</style></head>
<body><div class="box">
  <div class="head"><div><strong>ADVOCATE CHAMBER FEE RECEIPT</strong><br/><small>Chamber: ${escHtml(ledger.chamberId || "")}</small></div>
  <div style="text-align:right;font-size:12px;"><strong>Receipt:</strong> ${escHtml(receiptNo)}<br/><strong>Date:</strong> ${escHtml(entry.date)}</div></div>
  <div class="row"><span>Case ID</span><strong>${escHtml(caseRecord.caseId)}</strong></div>
  <div class="row"><span>Status</span><strong>${escHtml(String(entry.status).toUpperCase())}</strong></div>
  <div class="row"><span>Method</span><span>${escHtml(entry.method || "cash")}</span></div>
  <div class="row"><span>Description</span><span>${escHtml(entry.description || "Counsel fee installment")}</span></div>
  <div class="row total"><span>Amount (PKR)</span><span>PKR ${Number(entry.amountPKR || 0).toLocaleString("en-PK")}</span></div>
  <div class="row"><span>Agreed Counsel Fee</span><span>PKR ${Number(ledger.totalAgreedFeePKR || 0).toLocaleString("en-PK")}</span></div>
  <div class="row"><span>Remaining Balance Due</span><strong>PKR ${Number(ledger.balanceDuePKR || 0).toLocaleString("en-PK")}</strong></div>
  <p style="font-size:11px;color:#475569;margin-top:16px;">Issued by ${escHtml(entry.createdRole)} • ${escHtml(entry.createdAt)}</p>
  <button onclick="window.print()" style="margin-top:10px;padding:8px 14px;background:#0b192c;color:#fff;border:none;border-radius:6px;cursor:pointer;">Print Receipt</button>
</div></body></html>`;
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (!(await applyRateLimit(req, res, "billing"))) return;

  const session = requireChamberRole(req, res);
  if (!session) return;

  if (req.method === "GET") {
    try {
      const q = req.query || {};
      const consentedCases = (await store.listConsentedCases({ chamberId: session.chamberId })).filter((c) => c.consentGiven === true);
      const ledgers = await store.listAllBillingLedgers(session.chamberId);
      const entries = await store.listAllBillingEntries(session.chamberId);
      const summary = computeChamberSummary({ consentedCases, ledgers, entries });

      if (!q.caseId) return res.status(200).json({ summary });

      const caseId = String(q.caseId).trim();
      const caseRecord = await store.getCaseById(caseId);
      if (!caseRecord) return res.status(404).json({ error: "Case not found.", code: "CASE_NOT_FOUND" });
      if (!assertTenantAccess(caseRecord.chamberId, session, res)) return;
      if (caseRecord.consentGiven !== true) {
        return res.status(403).json({ error: "Citizen consent is inactive.", code: "CONSENT_REQUIRED" });
      }

      const storedLedger = await store.getBillingLedger(caseId);
      const caseEntries = await store.listBillingEntriesByCase(caseId);
      const ledger = buildCaseBillingSnapshot({ caseRecord, storedLedger, entries: caseEntries });

      if (q.receiptEntryId) {
        const entry = caseEntries.find((e) => e.entryId === String(q.receiptEntryId).trim());
        if (!entry) return res.status(404).json({ error: "Receipt entry not found.", code: "ENTRY_NOT_FOUND" });
        if (q.format === "html") {
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          return res.status(200).send(renderPrintableReceiptHtml({ caseRecord, ledger, entry }));
        }
        return res.status(200).json({ receipt: entry, ledger });
      }

      return res.status(200).json({ ledger, summary });
    } catch (err) {
      logEvent("error", "billing_read_error", { route: "/api/billing", chamberId: session.chamberId, errorCode: "BILLING_READ_ERROR", err });
      return res.status(500).json({ error: safePublicError(err, "Failed to load Chamber billing."), code: "BILLING_READ_ERROR" });
    }
  }

  if (req.method === "POST") {
    let body;
    try {
      body = parseBody(req);
    } catch {
      return res.status(400).json({ error: "Invalid JSON body.", code: "INVALID_JSON" });
    }

    const caseId = String(body?.caseId || "").trim();
    const action = String(body?.action || "").trim();
    if (!caseId || !action) return res.status(400).json({ error: "caseId and action are required.", code: "VALIDATION_ERROR" });

    const caseRecord = await store.getCaseById(caseId);
    if (!caseRecord) return res.status(404).json({ error: "Case not found.", code: "CASE_NOT_FOUND" });
    if (!assertTenantAccess(caseRecord.chamberId, session, res)) return;
    if (caseRecord.consentGiven !== true) return res.status(403).json({ error: "Consent is inactive.", code: "CONSENT_REQUIRED" });

    const isAdvocate = ["senior_advocate", "associate_advocate"].includes(session.role);
    const now = new Date().toISOString();

    try {
      if (action === "set_agreed_fee") {
        if (!isAdvocate) return res.status(403).json({ error: "Only Advocate / Senior Advocate can modify agreed fees.", code: "RBAC_FORBIDDEN" });
        const agreedFee = roundPkr(body?.totalAgreedFeePKR);
        if (!Number.isFinite(agreedFee) || agreedFee < 0) return res.status(400).json({ error: "totalAgreedFeePKR must be >= 0.", code: "VALIDATION_ERROR" });

        const existingEntries = await store.listBillingEntriesByCase(caseId);
        const snap = buildCaseBillingSnapshot({
          caseRecord,
          storedLedger: { chamberId: session.chamberId, totalAgreedFeePKR: agreedFee, updatedAt: now, updatedBy: session.email },
          entries: existingEntries
        });

        await store.upsertBillingLedger({
          caseId, chamberId: session.chamberId, totalAgreedFeePKR: snap.totalAgreedFeePKR,
          totalPaidPKR: snap.totalPaidPKR, totalExpensesPKR: snap.totalExpensesPKR,
          balanceDuePKR: snap.balanceDuePKR, updatedBy: session.email, updatedAt: now
        });

        await store.updateCase(caseId, (c) => ({
          ...c, updatedAt: now,
          auditLog: [...(c.auditLog || []), createAuditEntry({
            actor: session.email, actorRole: session.role, action: "BILLING_AGREED_FEE_UPDATED",
            details: `Agreed fee set to PKR ${agreedFee} (chamber=${session.chamberId}).`, consentTokenSnapshot: c.consentToken
          })]
        }));

        return res.status(200).json({ ledger: snap });
      }

      if (action === "draft_receipt" || action === "add_paid_installment") {
        if (action === "add_paid_installment" && !isAdvocate) {
          return res.status(403).json({ error: "Clerk may draft pending receipts only.", code: "RBAC_FORBIDDEN" });
        }
        const amountPKR = roundPkr(body?.amountPKR);
        if (!Number.isFinite(amountPKR) || amountPKR <= 0) return res.status(400).json({ error: "amountPKR must be > 0.", code: "VALIDATION_ERROR" });

        const entryDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.date || "")) ? String(body.date) : now.slice(0, 10);
        const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.dueDate || "")) ? String(body.dueDate) : entryDate;
        const entryId = `INV-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
        const entryRecord = {
          entryId, caseId, chamberId: session.chamberId, entryType: "installment", amountPKR,
          date: entryDate, dueDate, method: PAYMENT_METHODS.has(body?.method) ? body.method : "cash",
          receiptRef: String(body?.receiptRef || `RCPT-${now.slice(0, 10).replace(/-/g, "")}-${entryId.slice(-4)}`).trim().slice(0, 60),
          category: "counsel_fee", description: String(body?.description || "Counsel fee installment").trim().slice(0, 200),
          status: action === "add_paid_installment" ? "paid" : "pending",
          createdBy: session.email, createdRole: session.role, voidedBy: null, voidedAt: null, voidReason: null, createdAt: now
        };

        await store.addBillingEntry(entryRecord);
        const snap = buildCaseBillingSnapshot({
          caseRecord, storedLedger: await store.getBillingLedger(caseId), entries: await store.listBillingEntriesByCase(caseId)
        });
        await store.upsertBillingLedger({
          caseId, chamberId: session.chamberId, totalAgreedFeePKR: snap.totalAgreedFeePKR,
          totalPaidPKR: snap.totalPaidPKR, totalExpensesPKR: snap.totalExpensesPKR,
          balanceDuePKR: snap.balanceDuePKR, updatedBy: session.email, updatedAt: now
        });

        return res.status(201).json({ entry: entryRecord, ledger: snap });
      }

      if (action === "add_expense") {
        const amountPKR = roundPkr(body?.amountPKR);
        if (!Number.isFinite(amountPKR) || amountPKR <= 0) return res.status(400).json({ error: "amountPKR must be > 0.", code: "VALIDATION_ERROR" });

        const entryDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.date || "")) ? String(body.date) : now.slice(0, 10);
        const category = EXPENSE_CATEGORIES.has(body?.category) ? body.category : "court_fees";
        const entryId = `EXP-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
        const expenseRecord = {
          entryId, caseId, chamberId: session.chamberId, entryType: "expense", amountPKR,
          date: entryDate, dueDate: null, method: PAYMENT_METHODS.has(body?.method) ? body.method : "cash",
          receiptRef: String(body?.receiptRef || entryId).trim().slice(0, 60), category,
          description: String(body?.description || `${category.replace(/_/g, " ")} disbursement`).trim().slice(0, 200),
          status: "recorded", createdBy: session.email, createdRole: session.role, voidedBy: null, voidedAt: null, voidReason: null, createdAt: now
        };

        await store.addBillingEntry(expenseRecord);
        const snap = buildCaseBillingSnapshot({
          caseRecord, storedLedger: await store.getBillingLedger(caseId), entries: await store.listBillingEntriesByCase(caseId)
        });
        await store.upsertBillingLedger({
          caseId, chamberId: session.chamberId, totalAgreedFeePKR: snap.totalAgreedFeePKR,
          totalPaidPKR: snap.totalPaidPKR, totalExpensesPKR: snap.totalExpensesPKR,
          balanceDuePKR: snap.balanceDuePKR, updatedBy: session.email, updatedAt: now
        });

        return res.status(201).json({ entry: expenseRecord, ledger: snap });
      }

      return res.status(400).json({ error: `Unsupported billing action '${action}'.`, code: "INVALID_ACTION" });
    } catch (err) {
      logEvent("error", "billing_write_error", { route: "/api/billing", chamberId: session.chamberId, errorCode: "BILLING_WRITE_ERROR", err });
      return res.status(500).json({ error: safePublicError(err, "Billing operation failed."), code: "BILLING_WRITE_ERROR" });
    }
  }

  if (req.method === "PATCH") {
    if (!["senior_advocate", "associate_advocate"].includes(session.role)) {
      return res.status(403).json({ error: "Only Advocate / Senior Advocate can settle or void invoices.", code: "RBAC_FORBIDDEN" });
    }
    let body;
    try {
      body = parseBody(req);
    } catch {
      return res.status(400).json({ error: "Invalid JSON body.", code: "INVALID_JSON" });
    }

    const caseId = String(body?.caseId || "").trim();
    const entryId = String(body?.entryId || "").trim();
    const action = String(body?.action || "").trim();
    if (!caseId || !entryId || !action) return res.status(400).json({ error: "caseId, entryId, action required.", code: "VALIDATION_ERROR" });

    const caseRecord = await store.getCaseById(caseId);
    if (!caseRecord) return res.status(404).json({ error: "Case not found.", code: "CASE_NOT_FOUND" });
    if (!assertTenantAccess(caseRecord.chamberId, session, res)) return;
    if (caseRecord.consentGiven !== true) return res.status(403).json({ error: "Consented case not accessible.", code: "CONSENT_REQUIRED" });

    const now = new Date().toISOString();
    try {
      const updatedEntry = await store.updateBillingEntry(caseId, entryId, (existing) => {
        if (action === "mark_paid") {
          if (existing.entryType !== "installment" || existing.status === "void") {
            throw Object.assign(new Error("Only non-void installments can be marked paid."), { statusCode: 400 });
          }
          return {
            ...existing, status: "paid",
            date: /^\d{4}-\d{2}-\d{2}$/.test(String(body?.date || "")) ? String(body.date) : now.slice(0, 10),
            method: PAYMENT_METHODS.has(body?.method) ? body.method : existing.method
          };
        }
        if (action === "void_entry") {
          const reason = String(body?.voidReason || "").trim();
          if (reason.length < 5) throw Object.assign(new Error("Provide voidReason (min 5 chars)."), { statusCode: 400 });
          return { ...existing, status: "void", voidedBy: session.email, voidedAt: now, voidReason: reason.slice(0, 200) };
        }
        throw Object.assign(new Error(`Unsupported action '${action}'.`), { statusCode: 400 });
      });

      if (!updatedEntry) return res.status(404).json({ error: "Billing entry not found.", code: "ENTRY_NOT_FOUND" });

      const snap = buildCaseBillingSnapshot({
        caseRecord, storedLedger: await store.getBillingLedger(caseId), entries: await store.listBillingEntriesByCase(caseId)
      });
      await store.upsertBillingLedger({
        caseId, chamberId: session.chamberId, totalAgreedFeePKR: snap.totalAgreedFeePKR,
        totalPaidPKR: snap.totalPaidPKR, totalExpensesPKR: snap.totalExpensesPKR,
        balanceDuePKR: snap.balanceDuePKR, updatedBy: session.email, updatedAt: now
      });

      await store.updateCase(caseId, (c) => ({
        ...c, updatedAt: now,
        auditLog: [...(c.auditLog || []), createAuditEntry({
          actor: session.email, actorRole: session.role,
          action: action === "void_entry" ? "BILLING_ENTRY_VOIDED" : "BILLING_INSTALLMENT_PAID",
          details: `${entryId} updated (${action}, chamber=${session.chamberId}).`, consentTokenSnapshot: c.consentToken
        })]
      }));

      return res.status(200).json({ entry: updatedEntry, ledger: snap });
    } catch (err) {
      logEvent("error", "billing_patch_error", { route: "/api/billing", chamberId: session.chamberId, errorCode: "BILLING_UPDATE_ERROR", err });
      return res.status(err?.statusCode || 500).json({ error: safePublicError(err, "Billing update failed."), code: "BILLING_UPDATE_ERROR" });
    }
  }

  return res.status(405).json({ error: "Method not allowed.", code: "METHOD_NOT_ALLOWED" });
};