const { applyRateLimit } = require("./_lib/rate-limit");
const { getChamberSession, assertTenantAccess } = require("./_lib/auth");
const { createStorageAdapter } = require("./_lib/storage-adapter");
const { storeEvidenceUpload, verifyEvidencePayload } = require("./_lib/evidence-vault");

const store = createStorageAdapter();

function parseBody(req) {
  return typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (!(await applyRateLimit(req, res, "evidence"))) return;

  const chamberSession = getChamberSession(req);

  if (req.method === "GET") {
    const caseId = String(req.query?.caseId || "").trim();
    const consentToken = String(req.query?.consentToken || "").trim();
    if (!caseId) return res.status(400).json({ error: "caseId is required.", code: "VALIDATION_ERROR" });

    const caseRecord = await store.getCaseById(caseId);
    if (!caseRecord) return res.status(404).json({ error: "Case not found.", code: "CASE_NOT_FOUND" });

    if (chamberSession) {
      if (!assertTenantAccess(caseRecord.chamberId, chamberSession, res)) return;
      if (caseRecord.consentGiven !== true) return res.status(403).json({ error: "Citizen consent is inactive.", code: "CONSENT_REQUIRED" });
    } else if (caseRecord.consentGiven && consentToken !== caseRecord.consentToken) {
      return res.status(403).json({ error: "Valid consentToken required.", code: "INVALID_CONSENT_TOKEN" });
    }

    const evidence = await store.listEvidenceByCase(caseId);
    return res.status(200).json({ evidence });
  }

  if (req.method === "POST") {
    let body;
    try {
      body = parseBody(req);
    } catch {
      return res.status(400).json({ error: "Invalid JSON body.", code: "INVALID_JSON" });
    }

    const caseId = String(body?.caseId || "").trim();
    if (chamberSession && caseId) {
      const target = await store.getCaseById(caseId);
      if (target && !assertTenantAccess(target.chamberId, chamberSession, res)) return;
    }

    if (req.query?.action === "verify" || body?.action === "verify") {
      const result = await verifyEvidencePayload({
        store, caseId, evidenceId: body?.evidenceId, fileName: body?.fileName,
        mimeType: body?.mimeType, contentBase64: body?.contentBase64,
        consentToken: body?.consentToken, chamberSession
      });
      if (!result.ok) return res.status(result.status).json({ error: result.error, code: result.code });
      return res.status(200).json(result.verification);
    }

    const result = await storeEvidenceUpload({
      store, caseId, fileName: body?.fileName, mimeType: body?.mimeType,
      contentBase64: body?.contentBase64, documentType: body?.documentType,
      consentToken: body?.consentToken, chamberSession
    });
    if (!result.ok) return res.status(result.status).json({ error: result.error, code: result.code });
    return res.status(201).json({ evidence: result.evidence });
  }

  return res.status(405).json({ error: "Method not allowed.", code: "METHOD_NOT_ALLOWED" });
};