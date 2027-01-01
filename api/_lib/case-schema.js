const crypto = require("crypto");

const PRACTICE_AREAS = [
  "criminal_homicide",
  "land_encroachment",
  "civil",
  "family",
  "cyber_peca",
  "consumer_labour"
];

const HEARING_STATUSES = ["pending_intake", "upcoming", "adjourned", "order_passed"];

const ACUTE_THREAT_REGEX =
  /\b(murder|homicide|qatl|killed|shot|gunshot|stabbed|assassination|death threat|armed attack|kidnap|abduct|rape|acid attack|life in danger|jaan ko khatra)\b/i;

function generateCaseId() {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `HQ-${year}-${suffix}`;
}

function generateConsentToken() {
  return `CST-${crypto.randomBytes(18).toString("hex")}`;
}

function createAuditEntry({ actor, actorRole, action, details, consentTokenSnapshot = null }) {
  return {
    eventId: `AUD-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
    timestamp: new Date().toISOString(),
    actor: String(actor || "system"),
    actorRole: String(actorRole || "system"),
    action: String(action),
    details: String(details || ""),
    consentTokenSnapshot: consentTokenSnapshot || null
  };
}

/**
 * Robust jurisdiction resolver supporting flat fields (province, district, city),
 * nested jurisdiction object (jurisdiction.province, jurisdiction.district),
 * and merged sources.
 */
function sanitizeJurisdiction(rawInput = {}) {
  const source =
    rawInput && typeof rawInput.jurisdiction === "object" && rawInput.jurisdiction !== null
      ? { ...rawInput, ...rawInput.jurisdiction }
      : (rawInput || {});

  const province = String(source.province || "").trim().slice(0, 60);
  const district = String(source.district || source.city || "").trim().slice(0, 80);
  const city = String(source.city || source.district || "").trim().slice(0, 80);
  const tehsilOrArea = String(source.tehsilOrArea || source.area || "").trim().slice(0, 100);

  if (!province || !district) {
    return { ok: false, error: "Jurisdiction requires both province and district/city." };
  }

  return {
    ok: true,
    value: { province, district, city, tehsilOrArea }
  };
}

function sanitizeAttachments(rawAttachments) {
  if (!Array.isArray(rawAttachments)) return [];
  return rawAttachments.slice(0, 10).map((f) => ({
    fileName: String(f?.fileName || "document").trim().slice(0, 160),
    mimeType: String(f?.mimeType || "application/octet-stream").trim().slice(0, 100),
    sizeBytes: Math.max(0, Number(f?.sizeBytes || 0)),
    sha256: String(f?.sha256 || "").trim().slice(0, 64),
    documentType: String(f?.documentType || "supporting_document").trim().slice(0, 60),
    uploadedAt: f?.uploadedAt || new Date().toISOString()
  }));
}

function validateIncidentDate(dateStr) {
  const clean = String(dateStr || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return { ok: false, error: "Incident date must use YYYY-MM-DD format." };
  }
  const parsed = new Date(`${clean}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return { ok: false, error: "Incident date is invalid." };
  }
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  if (parsed > tomorrow) {
    return { ok: false, error: "Incident date cannot be in the future." };
  }
  return { ok: true, value: clean };
}

function detectEmergencyPriority({ practiceArea, narrative }) {
  const isHomicideCategory = practiceArea === "criminal_homicide";
  const hasAcuteThreat = ACUTE_THREAT_REGEX.test(String(narrative || ""));
  if (!isHomicideCategory && !hasAcuteThreat) {
    return { isCritical: false, level: "standard", headline: null, actions: [], helplines: [] };
  }
  return {
    isCritical: true,
    level: "critical_emergency",
    headline:
      "IMMEDIATE LIFE-SAFETY & CRIME SCENE PRIORITY — Contact Police (15) / Rescue (1122) / PEHEL (911) before non-urgent paperwork.",
    actions: [
      "Ensure physical safety of all witnesses and family members first; move to a secure location if threats continue.",
      "Call 15 immediately for police dispatch and request Medico-Legal Certificate (MLC) / post-mortem coordination via Rescue 1122.",
      "Preserve physical evidence, CCTV footage, call logs, and mobile recordings without altering the scene.",
      "Demand immediate FIR registration under Section 154 CrPC 1898 (cognizable offence); if delayed, escalate to SP/SSP or file u/s 22-A CrPC before Sessions Judge."
    ],
    helplines: ["15", "1122", "911"]
  };
}

function enrichAnalysisForChamber(analysis = {}, practiceArea = "civil") {
  const laws = Array.isArray(analysis.applicable_laws) ? analysis.applicable_laws : [];
  const enrichedLaws = laws.map((law, index) => ({
    sectionId: `SEC-${index + 1}`,
    code: String(law?.code || "").trim(),
    title: String(law?.title || "").trim(),
    explanation: String(law?.explanation || "").trim(),
    confidence: law?.confidence || "candidate_ai_match",
    sourceNote:
      law?.sourceNote ||
      "Verify official Bare Act text on pakistancode.gov.pk and provincial gazettes prior to filing.",
    verifiedByLawyer: Boolean(law?.verifiedByLawyer),
    verificationNote: String(law?.verificationNote || "")
  }));

  return {
    issue_summary: String(analysis.issue_summary || "").trim(),
    applicable_laws: enrichedLaws,
    penalty_and_bail: analysis.penalty_and_bail || {},
    recommended_forum: String(analysis.recommended_forum || "").trim(),
    step_by_step_action: Array.isArray(analysis.step_by_step_action) ? analysis.step_by_step_action : [],
    draft_application: String(analysis.draft_application || "").trim(),
    practiceArea
  };
}

function buildNewCaseRecord(input = {}) {
  const safeInput = input || {};
  const practiceArea = PRACTICE_AREAS.includes(safeInput.practiceArea) ? safeInput.practiceArea : "civil";

  // Support both flat fields ({ province, district, city }) and nested ({ jurisdiction: { province, district } })
  const jCheck = sanitizeJurisdiction(safeInput);
  if (!jCheck.ok) return jCheck;

  const dCheck = validateIncidentDate(safeInput.incidentDate);
  if (!dCheck.ok) return dCheck;

  const narrative = String(safeInput.narrative || "").trim();
  if (narrative.length < 10 || narrative.length > 4000) {
    return { ok: false, error: "Narrative must be between 10 and 4000 characters." };
  }

  const now = new Date().toISOString();
  const caseId = generateCaseId();
  const emergency = detectEmergencyPriority({ practiceArea, narrative });
  const enrichedAnalysis = enrichAnalysisForChamber(safeInput.analysis || {}, practiceArea);

  const record = {
    caseId,
    createdAt: now,
    updatedAt: now,
    language: safeInput.language === "roman_urdu" ? "roman_urdu" : "en",
    jurisdiction: jCheck.value,
    practiceArea,
    incidentDate: dCheck.value,
    urgencyLevel: emergency.level,
    emergencyProtocol: emergency,
    narrative,
    attachments: sanitizeAttachments(safeInput.attachments),
    analysis: enrichedAnalysis,
    consentGiven: false,
    consentToken: null,
    consentGrantedAt: null,
    assignedAdvocateId: null,
    hearingRadar: {
      status: "pending_intake",
      nextHearingDate: null,
      courtRoom: "",
      nextAction: "Awaiting advocate docket review.",
      previousOrders: []
    },
    lawyerVerification: {
      verified: false,
      overriddenBy: null,
      overrideRole: null,
      overrideNotes: "",
      verifiedAt: null,
      approvedDraft: null
    },
    auditLog: [
      createAuditEntry({
        actor: "citizen_intake",
        actorRole: "citizen",
        action: "CASE_CREATED",
        details: `Case initialized in ${jCheck.value.district}, ${jCheck.value.province} under ${practiceArea}.`
      })
    ]
  };

  return { ok: true, value: record };
}

module.exports = {
  PRACTICE_AREAS,
  HEARING_STATUSES,
  generateConsentToken,
  createAuditEntry,
  sanitizeJurisdiction,
  sanitizeAttachments,
  validateIncidentDate,
  detectEmergencyPriority,
  enrichAnalysisForChamber,
  buildNewCaseRecord
};
