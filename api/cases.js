const { applyRateLimit } = require("./_lib/rate-limit");
const { requireChamberRole, getChamberSession, assertTenantAccess, normalizeChamberId } = require("./_lib/auth");
const { createStorageAdapter } = require("./_lib/storage-adapter");
const { listAllAdvocates } = require("./_lib/advocates-directory");
const { revokeCaseConsent } = require("./_lib/consent-revoker");
const { evaluateCaseLimitation, sortCasesByLimitationRadar, getRulesForPracticeArea } = require("./_lib/limitation-rules");
const { HEARING_STATUSES, buildNewCaseRecord, generateConsentToken, createAuditEntry } = require("./_lib/case-schema");
const { logEvent, safePublicError } = require("./_lib/logger");

const store = createStorageAdapter();

function parseBody(req) {
  return typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
}

function isIsoDateOrEmpty(v) {
  return !v || /^\d{4}-\d{2}-\d{2}$/.test(String(v).trim());
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (!(await applyRateLimit(req, res, "cases"))) return;

  if (req.method === "GET") {
    const q = req.query || {};
    if (q.caseId) {
      const record = await store.getCaseById(String(q.caseId).trim());
      if (!record) return res.status(404).json({ error: "Case not found.", code: "CASE_NOT_FOUND" });

      const chamberSession = getChamberSession(req);
      if (chamberSession) {
        if (!assertTenantAccess(record.chamberId, chamberSession, res)) return;
        if (record.consentGiven !== true) {
          return res.status(403).json({ error: "Citizen consent has been revoked or not granted.", code: "CONSENT_REQUIRED" });
        }
        return res.status(200).json({
          case: evaluateCaseLimitation(record),
          limitationRules: getRulesForPracticeArea(record.practiceArea)
        });
      }

      if (record.consentGiven && q.consentToken !== record.consentToken) {
        return res.status(403).json({ error: "Valid consentToken required.", code: "INVALID_CONSENT_TOKEN" });
      }
      return res.status(200).json({ case: evaluateCaseLimitation(record) });
    }

    const session = requireChamberRole(req, res);
    if (!session) return;

    try {
     const rawCases = (
        await store.listConsentedCases({
          chamberId: session.chamberId,
          status: q.status || "",
          practiceArea: q.practiceArea || "",
        })
      ).filter((c) => c && c.source === "chamber");

      const evaluated = rawCases.map((c) => evaluateCaseLimitation(c));
      const sortedRadar = sortCasesByLimitationRadar(evaluated);
      const cases = q.sort === "limitation" ? sortedRadar : evaluated;
      return res.status(200).json({
        cases,
        limitationRadar: sortedRadar.map((c) => ({
          caseId: c.caseId,
          chamberId: c.chamberId || session.chamberId,
          issueSummary: c.analysis?.issue_summary || c.practiceArea,
          jurisdiction: c.jurisdiction,
          practiceArea: c.practiceArea,
          status: c.hearingRadar.status,
          hearingDate: c.hearingRadar.hearingDate,
          nextDateReason: c.hearingRadar.nextDateReason,
          adjournmentCount: c.hearingRadar.adjournmentCount,
          interimOrderExpiry: c.hearingRadar.interimOrderExpiry,
          statutoryDeadlineDate: c.hearingRadar.statutoryDeadlineDate,
          nearestDeadlineDate: c.hearingRadar.nearestDeadlineDate,
          deadlineType: c.hearingRadar.deadlineType,
          daysRemaining: c.hearingRadar.daysRemaining,
          urgencyStatus: c.hearingRadar.urgencyStatus,
          limitationDisclaimer: c.hearingRadar.limitationDisclaimer
        })),
        chamberUser: {
          id: session.sub,
          email: session.email,
          name: session.name,
          role: session.role,
          chamberId: session.chamberId
        }
      });
    } catch (err) {
      logEvent("error", "cases_docket_error", { route: "/api/cases", chamberId: session.chamberId, errorCode: "DOCKET_LOAD_ERROR", err });
      return res.status(500).json({ error: safePublicError(err, "Failed to load consented docket."), code: "DOCKET_LOAD_ERROR" });
    }
  }

  if (req.method === "POST") {
    let body;
    try {
      body = parseBody(req);
    } catch {
      return res.status(400).json({ error: "Invalid JSON body.", code: "INVALID_JSON" });
    }

    const built = buildNewCaseRecord(body);
    if (!built.ok) return res.status(400).json({ error: built.error, code: "VALIDATION_ERROR" });

    try {
      const created = await store.createCase(evaluateCaseLimitation({ ...built.value, chamberId: null }));
      return res.status(201).json({ case: created });
    } catch (err) {
      logEvent("error", "cases_create_error", { route: "/api/cases", errorCode: "CASE_CREATE_ERROR", err });
      return res.status(500).json({ error: safePublicError(err, "Failed to persist case record."), code: "CASE_CREATE_ERROR" });
    }
  }

  if (req.method === "PATCH") {
    let body;
    try {
      body = parseBody(req);
    } catch {
      return res.status(400).json({ error: "Invalid JSON body.", code: "INVALID_JSON" });
    }
if (body?.source === "chamber") {
      const session = requireChamberRole(req, res, ["senior_advocate", "associate_advocate", "chamber_clerk"]);
      if (!session) return;

      const title = String(body?.title || "").trim().slice(0, 200);
      if (title.length < 3) {
        return res.status(400).json({ error: "Matter title (minimum 3 characters) is required.", code: "VALIDATION_ERROR" });
      }

      const rawCaseId = String(body?.caseId || "").trim().slice(0, 48);
      if (rawCaseId && (await store.getCaseById(rawCaseId))) {
        return res.status(409).json({ error: `Case ID '${rawCaseId}' already exists.`, code: "DUPLICATE_CASE_ID" });
      }

      const now = new Date().toISOString();
      const status = HEARING_STATUSES.includes(body?.status) ? body.status : "upcoming";
      const hearingDate = isIsoDateOrEmpty(body?.hearingDate) && body?.hearingDate ? String(body.hearingDate).slice(0, 10) : null;
      const courtRoom = String(body?.courtRoom || "").trim().slice(0, 120);
      const builtChamber = buildNewCaseRecord({
        jurisdiction: {
          province: body?.province || "Sindh",
          district: body?.district || "Hyderabad",
          city: body?.district || "Hyderabad",
          tehsilOrArea: body?.area || ""
        },
        practiceArea: body?.practiceArea || "civil",
        incidentDate: isIsoDateOrEmpty(body?.incidentDate) && body?.incidentDate ? String(body.incidentDate).slice(0, 10) : now.slice(0, 10),
        narrative: String(body?.narrative || `${title}${courtRoom ? ` — ${courtRoom}` : ""}`).padEnd(10, " "),
        attachments: [],
        analysis: { issue_summary: title, applicable_laws: [], recommended_forum: courtRoom, step_by_step_action: [], draft_application: "" }
      });
      if (!builtChamber.ok) {
        return res.status(400).json({ error: builtChamber.error, code: "VALIDATION_ERROR" });
      }

      const chamberRecord = evaluateCaseLimitation({
        ...builtChamber.value,
        caseId: rawCaseId || builtChamber.value.caseId,
        source: "chamber",
        chamberId: session.chamberId,
        consentGiven: true,
        consentToken: null,
        assignedAdvocateId: session.sub,
        hearingRadar: {
          ...builtChamber.value.hearingRadar,
          status,
          hearingDate,
          nextHearingDate: hearingDate,
          courtRoom,
          nextAction: String(body?.nextAction || "").trim().slice(0, 300)
        },
        auditLog: [
          createAuditEntry({
            actor: session.email,
            actorRole: session.role,
            action: "CHAMBER_CASE_CREATED",
            details: `Chamber-owned matter created directly in '${session.chamberId}'.`
          })
        ]
      });

      try {
        const created = await store.createCase(chamberRecord);
        return res.status(201).json({ case: created });
      } catch (err) {
        logEvent("error", "chamber_case_create_error", { route: "/api/cases", chamberId: session.chamberId, errorCode: "CASE_CREATE_ERROR", err });
        return res.status(500).json({ error: safePublicError(err, "Failed to create chamber case."), code: "CASE_CREATE_ERROR" });
      }
    }
    const caseId = String(body?.caseId || "").trim();
    const action = String(body?.action || "").trim();
    if (!caseId || !action) return res.status(400).json({ error: "caseId and action are required.", code: "VALIDATION_ERROR" });

    if (action === "revoke_consent") {
      try {
        const result = await revokeCaseConsent({
          store, caseId, consentToken: body?.consentToken, reason: body?.reason, actor: body?.actor || "citizen_owner"
        });
        if (!result.ok) return res.status(result.status).json({ error: result.error, code: result.code });
        return res.status(200).json({ revoked: true, revokedAt: result.revokedAt, case: result.case });
      } catch (err) {
        logEvent("error", "consent_revoke_error", { route: "/api/cases", errorCode: "CONSENT_REVOKE_ERROR", err });
        return res.status(err?.statusCode || 500).json({ error: safePublicError(err, "Consent revocation failed."), code: "CONSENT_REVOKE_ERROR" });
      }
    }

    if (action === "update_consent") {
      const grant = Boolean(body?.consentGiven);
      if (!grant) {
        const result = await revokeCaseConsent({
          store, caseId, consentToken: body?.consentToken, reason: body?.reason || "Citizen toggled consent off.", actor: "citizen_owner"
        });
        if (!result.ok) return res.status(result.status).json({ error: result.error, code: result.code });
        return res.status(200).json({ revoked: true, case: result.case });
      }

      const advocateId = body?.assignedAdvocateId ? String(body.assignedAdvocateId).trim() : null;
      let targetChamberId = normalizeChamberId(body?.chamberId);
      if (advocateId) {
        const advocates = await listAllAdvocates();
        const foundAdv = advocates.find((a) => a.id === advocateId);
        if (foundAdv?.chamberId) targetChamberId = normalizeChamberId(foundAdv.chamberId);
      }

      try {
        const updated = await store.updateCase(caseId, (existing) => {
          const now = new Date().toISOString();
          const nextToken = existing.consentToken || generateConsentToken();
          return evaluateCaseLimitation({
            ...existing,
            updatedAt: now,
            chamberId: targetChamberId,
            consentGiven: true,
            consentToken: nextToken,
            consentGrantedAt: existing.consentGrantedAt || now,
            consentRevokedAt: null,
            assignedAdvocateId: advocateId || existing.assignedAdvocateId,
            hearingRadar: {
              ...existing.hearingRadar,
              nextAction: existing.hearingRadar.status === "pending_intake"
                ? "Ready for Advocate conflict gate & statutory verification."
                : existing.hearingRadar.nextAction
            },
            auditLog: [
              ...(existing.auditLog || []),
              createAuditEntry({
                actor: "citizen_owner",
                actorRole: "citizen",
                action: "CONSENT_GRANTED",
                details: `Citizen granted explicit brief-sharing consent for chamber '${targetChamberId}'${advocateId ? ` (Preferred: ${advocateId})` : ""}.`,
                consentTokenSnapshot: nextToken
              })
            ]
          });
        });

        if (!updated) return res.status(404).json({ error: "Case not found.", code: "CASE_NOT_FOUND" });
        return res.status(200).json({ case: updated });
      } catch (err) {
        logEvent("error", "consent_grant_error", { route: "/api/cases", errorCode: "CONSENT_UPDATE_ERROR", err });
        return res.status(500).json({ error: safePublicError(err, "Consent update failed."), code: "CONSENT_UPDATE_ERROR" });
      }
    }

    if (action === "update_hearing") {
      const session = requireChamberRole(req, res, ["senior_advocate", "associate_advocate", "chamber_clerk"]);
      if (!session) return;

      const status = String(body?.status || "").trim();
      if (!HEARING_STATUSES.includes(status)) return res.status(400).json({ error: "Invalid hearing status.", code: "VALIDATION_ERROR" });

      const incomingHearingDate = body?.hearingDate || body?.nextHearingDate || "";
      const incomingInterimExpiry = body?.interimOrderExpiry || "";
      const incomingStatDeadline = body?.statutoryDeadlineDate || "";

      if (!isIsoDateOrEmpty(incomingHearingDate) || !isIsoDateOrEmpty(incomingInterimExpiry) || !isIsoDateOrEmpty(incomingStatDeadline)) {
        return res.status(400).json({ error: "Dates must use YYYY-MM-DD format.", code: "VALIDATION_ERROR" });
      }

      try {
        const updated = await store.updateCase(caseId, (existing) => {
          if (!assertTenantAccess(existing.chamberId, session)) {
            throw Object.assign(new Error("Tenant isolation violation: case belongs to another chamber."), { statusCode: 403 });
          }
          if (existing.consentGiven !== true) {
            throw Object.assign(new Error("Cannot update hearing on revoked or non-consented case."), { statusCode: 403 });
          }
          const now = new Date().toISOString();
          const prevHr = existing.hearingRadar || {};
          const prevOrders = Array.isArray(prevHr.previousOrders) ? [...prevHr.previousOrders] : [];
          const orderSummary = String(body?.orderSummary || "").trim();
          if (orderSummary) {
            prevOrders.unshift({
              orderId: `ORD-${Date.now().toString(36).toUpperCase()}`,
              date: body?.orderDate || now.slice(0, 10),
              outcome: status,
              summary: orderSummary,
              recordedBy: `${session.name} (${session.role})`,
              recordedAt: now
            });
          }

          let adjournmentCount = Math.max(0, Number(prevHr.adjournmentCount || 0));
          if (body?.adjournmentCount !== undefined && body?.adjournmentCount !== null && body?.adjournmentCount !== "") {
            adjournmentCount = Math.max(0, Math.floor(Number(body.adjournmentCount)));
          } else if (status === "adjourned") {
            adjournmentCount += 1;
          }

          const finalHearingDate = incomingHearingDate ? String(incomingHearingDate).slice(0, 10) : (prevHr.hearingDate || prevHr.nextHearingDate || null);
          const nextInterimExpiry = incomingInterimExpiry ? String(incomingInterimExpiry).slice(0, 10) : (prevHr.interimOrderExpiry || null);
          const nextStatDeadline = incomingStatDeadline ? String(incomingStatDeadline).slice(0, 10) : (prevHr.statutoryDeadlineDate || null);
          const nextDateReason = body?.nextDateReason !== undefined ? String(body.nextDateReason || "").trim().slice(0, 200) : String(prevHr.nextDateReason || "");

          const evaluated = evaluateCaseLimitation({
            ...existing,
            updatedAt: now,
            hearingRadar: {
              ...prevHr,
              status,
              hearingDate: finalHearingDate,
              nextHearingDate: finalHearingDate,
              nextDateReason,
              adjournmentCount,
              interimOrderExpiry: nextInterimExpiry,
              statutoryDeadlineDate: nextStatDeadline,
              courtRoom: String(body?.courtRoom ?? prevHr.courtRoom ?? "").trim().slice(0, 120),
              nextAction: String(body?.nextAction ?? prevHr.nextAction ?? "").trim().slice(0, 300),
              previousOrders: prevOrders
            }
          });

          return {
            ...evaluated,
            auditLog: [
              ...(existing.auditLog || []),
              createAuditEntry({
                actor: session.email,
                actorRole: session.role,
                action: "HEARING_UPDATED",
                details: `Status='${status}', HearingDate=${finalHearingDate || "none"}, Adjournments=${adjournmentCount}, Urgency=${evaluated.hearingRadar.urgencyStatus}.`,
                consentTokenSnapshot: existing.consentToken
              })
            ]
          };
        });

        if (!updated) return res.status(404).json({ error: "Case not found.", code: "CASE_NOT_FOUND" });
        return res.status(200).json({ case: updated });
      } catch (err) {
        logEvent("error", "hearing_update_error", { route: "/api/cases", chamberId: session.chamberId, errorCode: "HEARING_UPDATE_ERROR", err });
        return res.status(err.statusCode || 500).json({ error: safePublicError(err, "Hearing update failed."), code: "HEARING_UPDATE_ERROR" });
      }
    }

    if (action === "verify_sections") {
      const session = requireChamberRole(req, res, ["senior_advocate", "associate_advocate"]);
      if (!session) return;

      const verifications = Array.isArray(body?.verifications) ? body.verifications : [];
      const overrideNotes = String(body?.overrideNotes || "").trim();
      const approvedDraft = typeof body?.approvedDraft === "string" ? body.approvedDraft.trim() : null;

      try {
        const updated = await store.updateCase(caseId, (existing) => {
          if (!assertTenantAccess(existing.chamberId, session)) {
            throw Object.assign(new Error("Tenant isolation violation: case belongs to another chamber."), { statusCode: 403 });
          }
          if (existing.consentGiven !== true) {
            throw Object.assign(new Error("Cannot verify revoked or non-consented case."), { statusCode: 403 });
          }
          const laws = Array.isArray(existing.analysis?.applicable_laws)
            ? existing.analysis.applicable_laws.map((law, idx) => {
                const match = verifications.find((v) => v.sectionId === law.sectionId || v.index === idx);
                return {
                  ...law,
                  verifiedByLawyer: match ? Boolean(match.verifiedByLawyer) : Boolean(law.verifiedByLawyer),
                  verificationNote: match ? String(match.verificationNote || "").trim() : (law.verificationNote || "")
                };
              })
            : [];

          const allChecked = laws.length > 0 && laws.every((l) => l.verifiedByLawyer === true);
          if (!allChecked && !overrideNotes) {
            throw Object.assign(new Error("All AI candidate sections must be checked, or provide override notes."), { statusCode: 400 });
          }

          const now = new Date().toISOString();
          return {
            ...existing,
            updatedAt: now,
            analysis: {
              ...existing.analysis,
              applicable_laws: laws,
              draft_application: approvedDraft || existing.analysis?.draft_application || ""
            },
            lawyerVerification: {
              verified: true,
              overriddenBy: `${session.name} (${session.barLicenseNo})`,
              overrideRole: session.role,
              overrideNotes: overrideNotes || "All candidate statutory sections manually verified.",
              verifiedAt: now,
              approvedDraft: approvedDraft || existing.analysis?.draft_application || ""
            },
            auditLog: [
              ...(existing.auditLog || []),
              createAuditEntry({
                actor: session.email,
                actorRole: session.role,
                action: "LAWYER_VERIFICATION_OVERRIDE",
                details: `Sections verified/overridden by ${session.name} (${session.role}, chamber=${session.chamberId}).`,
                consentTokenSnapshot: existing.consentToken
              })
            ]
          };
        });

        if (!updated) return res.status(404).json({ error: "Case not found.", code: "CASE_NOT_FOUND" });
        return res.status(200).json({ case: updated });
      } catch (err) {
        logEvent("error", "verify_sections_error", { route: "/api/cases", chamberId: session.chamberId, errorCode: "VERIFICATION_ERROR", err });
        return res.status(err.statusCode || 500).json({ error: safePublicError(err, "Verification failed."), code: "VERIFICATION_ERROR" });
      }
    }

    return res.status(400).json({ error: `Unsupported action '${action}'.`, code: "INVALID_ACTION" });
  }

  return res.status(405).json({ error: "Method not allowed.", code: "METHOD_NOT_ALLOWED" });
};
