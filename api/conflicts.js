const crypto = require("crypto");
const { applyRateLimit } = require("./_lib/rate-limit");
const { requireChamberRole, assertTenantAccess } = require("./_lib/auth");
const { createStorageAdapter } = require("./_lib/storage-adapter");
const { createAuditEntry } = require("./_lib/case-schema");
const { logEvent, safePublicError } = require("./_lib/logger");

const store = createStorageAdapter();
const HONORIFIC_PREFIX_REGEX = /^(mr|mrs|ms|miss|mst|dr|adv|advocate|haji|syed|ch|chaudhary|mian|sardar)\b\.?\s*/i;

function normalizePartyName(name) {
  let clean = String(name || "").trim().toLowerCase();
  clean = clean.replace(/\b(s\/o|d\/o|w\/o|son of|daughter of|wife of)\b.*/i, "");
  while (HONORIFIC_PREFIX_REGEX.test(clean)) clean = clean.replace(HONORIFIC_PREFIX_REGEX, "");
  return clean.replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function hashCnic(rawCnic) {
  const digits = String(rawCnic || "").replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length !== 13) throw Object.assign(new Error("CNIC must contain 13 digits."), { statusCode: 400 });
  const pepper = (process.env.CONFLICT_HASH_PEPPER || process.env.CHAMBER_SESSION_SECRET || "hq-cnic-domain-v1").trim();
  return crypto.createHmac("sha256", pepper).update(`cnic:${digits}`).digest("hex");
}

function parseBody(req) {
  return typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
}

function evaluateConflict({ targetCaseId, partyNameNorm, opposingNameNorm, partyCnicHash, opposingCnicHash, existingRecords }) {
  for (const prior of existingRecords) {
    if (!prior || prior.caseId === targetCaseId) continue;
    if (partyCnicHash && prior.opposingCnicHash && partyCnicHash === prior.opposingCnicHash) {
      return { status: "OVERRIDE_REQUIRED", matchedCaseId: prior.caseId, reason: `Prospective client CNIC hash matches opposing party in matter ${prior.caseId}.` };
    }
    if (opposingCnicHash && prior.partyCnicHash && opposingCnicHash === prior.partyCnicHash) {
      return { status: "OVERRIDE_REQUIRED", matchedCaseId: prior.caseId, reason: `Opposing CNIC hash matches existing/former client in matter ${prior.caseId}.` };
    }
    if (partyNameNorm && prior.opposingNameNorm && partyNameNorm === prior.opposingNameNorm) {
      return { status: "POTENTIAL_CONFLICT", matchedCaseId: prior.caseId, reason: `Prospective client name matches opposing party in matter ${prior.caseId}.` };
    }
    if (opposingNameNorm && prior.partyNameNorm && opposingNameNorm === prior.partyNameNorm) {
      return { status: "POTENTIAL_CONFLICT", matchedCaseId: prior.caseId, reason: `Opposing name matches existing/former client in matter ${prior.caseId}.` };
    }
  }
  return { status: "CLEAR", matchedCaseId: null, reason: "No adverse party or CNIC-hash overlap found across chamber docket." };
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (!(await applyRateLimit(req, res, "conflicts"))) return;

  if (req.method === "GET") {
    const session = requireChamberRole(req, res);
    if (!session) return;
    const caseId = String(req.query?.caseId || "").trim();
    if (!caseId) return res.status(400).json({ error: "caseId is required.", code: "VALIDATION_ERROR" });

    const targetCase = await store.getCaseById(caseId);
    if (!targetCase) return res.status(404).json({ error: "Case not found.", code: "CASE_NOT_FOUND" });
    if (!assertTenantAccess(targetCase.chamberId, session, res)) return;

    const checks = await store.listConflictChecksByCase(caseId);
    return res.status(200).json({ checks });
  }

  if (req.method === "POST") {
    const session = requireChamberRole(req, res, ["senior_advocate", "associate_advocate"]);
    if (!session) return;

    let body;
    try {
      body = parseBody(req);
    } catch {
      return res.status(400).json({ error: "Invalid JSON body.", code: "INVALID_JSON" });
    }

    const caseId = String(body?.caseId || "").trim();
    const action = String(body?.action || "check").trim();
    const overrideJustification = String(body?.overrideJustification || "").trim().slice(0, 500);
    if (!caseId) return res.status(400).json({ error: "caseId is required.", code: "VALIDATION_ERROR" });

    const targetCase = await store.getCaseById(caseId);
    if (!targetCase) return res.status(404).json({ error: "Case not found.", code: "CASE_NOT_FOUND" });
    if (!assertTenantAccess(targetCase.chamberId, session, res)) return;
    if (targetCase.consentGiven !== true) return res.status(403).json({ error: "Citizen consent is inactive.", code: "CONSENT_REQUIRED" });

    let partyNameNorm, opposingNameNorm, partyCnicHash, opposingCnicHash;
    try {
      partyNameNorm = normalizePartyName(body?.partyName);
      opposingNameNorm = normalizePartyName(body?.opposingPartyName);
      partyCnicHash = hashCnic(body?.partyCnic);
      opposingCnicHash = hashCnic(body?.opposingPartyCnic);
    } catch (err) {
      return res.status(err?.statusCode || 400).json({ error: err?.message, code: "VALIDATION_ERROR" });
    }

    if (!partyNameNorm && !opposingNameNorm && !partyCnicHash && !opposingCnicHash) {
      return res.status(400).json({ error: "Provide partyName or opposingPartyName (and optional CNICs).", code: "VALIDATION_ERROR" });
    }

    try {
      const advocateCases = await store.listCasesByAdvocate(session.sub, session.chamberId);
      const priorChecks = await store.listConflictChecksByAdvocate(session.sub, session.chamberId);
      const combinedPrior = [
        ...priorChecks,
        ...advocateCases.filter((c) => c.conflictGate).map((c) => ({
          caseId: c.caseId,
          partyNameNorm: c.conflictGate.partyNameNorm,
          opposingNameNorm: c.conflictGate.opposingNameNorm,
          partyCnicHash: c.conflictGate.partyCnicHash,
          opposingCnicHash: c.conflictGate.opposingCnicHash
        }))
      ];

      const evaluation = evaluateConflict({
        targetCaseId: caseId, partyNameNorm, opposingNameNorm, partyCnicHash, opposingCnicHash, existingRecords: combinedPrior
      });

      const isAccepting = action === "accept";
      let finalStatus = evaluation.status;
      if (isAccepting && evaluation.status !== "CLEAR") {
        if (overrideJustification.length < 15) {
          return res.status(409).json({
            error: "Conflict detected. Provide explicit override justification (min 15 chars).",
            code: "OVERRIDE_REQUIRED",
            conflict: { ...evaluation, status: "OVERRIDE_REQUIRED" }
          });
        }
        finalStatus = "OVERRIDDEN";
      }

      const now = new Date().toISOString();
      const conflictRecord = {
        conflictId: `CNF-${crypto.randomBytes(5).toString("hex").toUpperCase()}`,
        caseId, chamberId: session.chamberId, advocateId: session.sub, advocateEmail: session.email,
        status: finalStatus, partyNameNorm, opposingNameNorm, partyCnicHash, opposingCnicHash,
        matchedCaseId: evaluation.matchedCaseId, reason: evaluation.reason,
        overrideJustification: finalStatus === "OVERRIDDEN" ? overrideJustification : null,
        checkedAt: now
      };

      await store.saveConflictCheck(conflictRecord);
      const updatedCase = await store.updateCase(caseId, (current) => ({
        ...current,
        updatedAt: now,
        assignedAdvocateId: isAccepting ? session.sub : current.assignedAdvocateId,
        conflictGate: {
          conflictId: conflictRecord.conflictId, chamberId: session.chamberId, advocateId: session.sub,
          status: finalStatus, matchedCaseId: evaluation.matchedCaseId, reason: evaluation.reason,
          overrideJustification: conflictRecord.overrideJustification,
          partyNameNorm, opposingNameNorm, partyCnicHash, opposingCnicHash,
          checkedAt: now, acceptedIntoDocket: isAccepting
        },
        auditLog: [
          ...(current.auditLog || []),
          createAuditEntry({
            actor: session.email, actorRole: session.role,
            action: finalStatus === "OVERRIDDEN" ? "CONFLICT_OVERRIDE_ACCEPTED" : isAccepting ? "CONFLICT_CLEAR_ACCEPTED" : `CONFLICT_CHECK_${finalStatus}`,
            details: `Conflict gate (${session.chamberId}): ${finalStatus}. ${evaluation.reason}`,
            consentTokenSnapshot: current.consentToken
          })
        ]
      }));

      return res.status(200).json({ conflict: conflictRecord, case: updatedCase });
    } catch (err) {
      logEvent("error", "conflict_gate_error", { route: "/api/conflicts", chamberId: session.chamberId, errorCode: "CONFLICT_CHECK_ERROR", err });
      return res.status(err?.statusCode || 500).json({ error: safePublicError(err, "Conflict check failed."), code: "CONFLICT_CHECK_ERROR" });
    }
  }

  return res.status(405).json({ error: "Method not allowed.", code: "METHOD_NOT_ALLOWED" });
};
