const { applyRateLimit } = require("./_lib/rate-limit");
const { requireChamberRole } = require("./_lib/auth");
const { createStorageAdapter } = require("./_lib/storage-adapter");
const { evaluateCaseLimitation } = require("./_lib/limitation-rules");
const { logEvent, safePublicError } = require("./_lib/logger");

const store = createStorageAdapter();

function neutralizeCsvFormula(val) {
  const s = String(val ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed.", code: "METHOD_NOT_ALLOWED" });
  if (!(await applyRateLimit(req, res, "chamber_export"))) return;

  // Strictly senior_advocate / associate_advocate only (chamber_clerk denied 403)
  const session = requireChamberRole(req, res, ["senior_advocate", "associate_advocate"]);
  if (!session) return;

  const format = String(req.query?.format || "json").trim().toLowerCase() === "csv" ? "csv" : "json";

  try {
    const consentedCases = (await store.listConsentedCases({ chamberId: session.chamberId }))
      .filter((c) => c && c.consentGiven === true)
      .map((c) => evaluateCaseLimitation(c));

    const ledgers = await store.listAllBillingLedgers(session.chamberId);
    const ledgerByCase = new Map(ledgers.map((l) => [l.caseId, l]));

    logEvent("info", "chamber_data_export", {
      route: "/api/export",
      chamberId: session.chamberId,
      role: session.role,
      format,
      docketCount: consentedCases.length
    });

    if (format === "csv") {
      const headers = [
        "caseId", "chamberId", "province", "district", "practiceArea", "incidentDate",
        "hearingStatus", "hearingDate", "interimOrderExpiry", "urgencyStatus",
        "lawyerVerified", "totalAgreedFeePKR", "totalPaidPKR", "balanceDuePKR", "totalExpensesPKR"
      ];
      const rows = consentedCases.map((c) => {
        const l = ledgerByCase.get(c.caseId) || {};
        return [
          c.caseId,
          session.chamberId,
          c.jurisdiction?.province || "",
          c.jurisdiction?.district || "",
          c.practiceArea,
          c.incidentDate,
          c.hearingRadar?.status || "",
          c.hearingRadar?.hearingDate || "",
          c.hearingRadar?.interimOrderExpiry || "",
          c.hearingRadar?.urgencyStatus || "",
          c.lawyerVerification?.verified ? "YES" : "NO",
          Number(l.totalAgreedFeePKR || 0),
          Number(l.totalPaidPKR || 0),
          Number(l.balanceDuePKR || 0),
          Number(l.totalExpensesPKR || 0)
        ].map(neutralizeCsvFormula).join(",");
      });

      const csv = [headers.join(","), ...rows].join("\n");
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="haqooq-${session.chamberId}-backup.csv"`);
      return res.status(200).send(csv);
    }

    const totalReceivablesPKR = ledgers.reduce((sum, l) => sum + Number(l.balanceDuePKR || 0), 0);
    const totalPaidPKR = ledgers.reduce((sum, l) => sum + Number(l.totalPaidPKR || 0), 0);

    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="haqooq-${session.chamberId}-backup.json"`);
    return res.status(200).json({
      exportedAt: new Date().toISOString(),
      chamberId: session.chamberId,
      exportedBy: { email: session.email, role: session.role },
      docketCount: consentedCases.length,
      billingSummary: { totalReceivablesPKR, totalPaidPKR },
      cases: consentedCases.map((c) => ({
        ...c,
        billingLedger: ledgerByCase.get(c.caseId) || null
      }))
    });
  } catch (err) {
    logEvent("error", "chamber_export_error", { route: "/api/export", chamberId: session.chamberId, errorCode: "EXPORT_ERROR", err });
    return res.status(500).json({ error: safePublicError(err, "Chamber export failed."), code: "EXPORT_ERROR" });
  }
};