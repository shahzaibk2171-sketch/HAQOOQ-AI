const crypto = require("crypto");
const { createAuditEntry } = require("./case-schema");

function timingSafeMatch(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Citizen-authenticated instant consent revocation.
 * Immediately sets consentGiven: false, clears consentToken & assignedAdvocateId,
 * terminates Chamber docket visibility, and writes an immutable auditLog record.
 */
async function revokeCaseConsent({ store, caseId, consentToken, reason = "", actor = "citizen_owner" }) {
  const cleanCaseId = String(caseId || "").trim();
  const cleanToken = String(consentToken || "").trim();
  const cleanReason = String(reason || "Citizen withdrew brief-sharing consent.").trim().slice(0, 300);

  if (!cleanCaseId || !cleanToken) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      error: "Both caseId and active consentToken are required to revoke consent."
    };
  }

  const existing = await store.getCaseById(cleanCaseId);
  if (!existing) {
    return { ok: false, status: 404, code: "CASE_NOT_FOUND", error: "Case not found." };
  }

  if (!existing.consentGiven || !existing.consentToken) {
    return {
      ok: false,
      status: 409,
      code: "CONSENT_ALREADY_INACTIVE",
      error: "Consent is already inactive or revoked for this case."
    };
  }

  if (!timingSafeMatch(cleanToken, existing.consentToken)) {
    return {
      ok: false,
      status: 403,
      code: "INVALID_CONSENT_TOKEN",
      error: "Invalid consentToken. Instant revocation denied."
    };
  }

  const now = new Date().toISOString();
  const updated = await store.updateCase(cleanCaseId, (current) => {
    if (!current.consentGiven || !timingSafeMatch(cleanToken, current.consentToken)) {
      throw Object.assign(new Error("Consent token mismatch or already revoked."), { statusCode: 403 });
    }

    const revocationAudit = createAuditEntry({
      actor: String(actor || "citizen_owner").slice(0, 120),
      actorRole: "citizen",
      action: "CONSENT_REVOKED",
      details: `Instant consent revocation executed. Chamber access cleared immediately. Reason: ${cleanReason}`,
      consentTokenSnapshot: "REVOKED"
    });

    return {
      ...current,
      updatedAt: now,
      consentGiven: false,
      consentToken: null,
      consentRevokedAt: now,
      assignedAdvocateId: null,
      conflictGate: current.conflictGate
        ? { ...current.conflictGate, activeAccessClearedAt: now }
        : undefined,
      hearingRadar: {
        ...(current.hearingRadar || {}),
        nextAction: "Consent revoked by citizen; Chamber access terminated."
      },
      auditLog: [...(current.auditLog || []), revocationAudit]
    };
  });

  return {
    ok: true,
    status: 200,
    revokedAt: now,
    case: updated
  };
}

module.exports = {
  revokeCaseConsent
};