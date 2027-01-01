const { applyRateLimit } = require("../_lib/rate-limit");
const { getChamberSession, assertTenantAccess } = require("../_lib/auth");
const { createStorageAdapter } = require("../_lib/storage-adapter");
const { verifyEvidencePayload } = require("../_lib/evidence-vault");

const store = createStorageAdapter();

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed. Use POST.", code: "METHOD_NOT_ALLOWED" });
  if (!(await applyRateLimit(req, res, "evidence_verify"))) return;

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: "Invalid JSON body.", code: "INVALID_JSON" });
    }
  }

  const chamberSession = getChamberSession(req);
  const caseId = String(body?.caseId || "").trim();
  if (chamberSession && caseId) {
    const target = await store.getCaseById(caseId);
    if (target && !assertTenantAccess(target.chamberId, chamberSession, res)) return;
  }

  const result = await verifyEvidencePayload({
    store, caseId, evidenceId: body?.evidenceId, fileName: body?.fileName,
    mimeType: body?.mimeType, contentBase64: body?.contentBase64,
    consentToken: body?.consentToken, chamberSession
  });

  if (!result.ok) return res.status(result.status).json({ error: result.error, code: result.code });
  return res.status(200).json(result.verification);
};