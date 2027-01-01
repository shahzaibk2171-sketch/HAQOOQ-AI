const crypto = require("crypto");
const path = require("path");
const { createAuditEntry } = require("./case-schema");

const MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MB (fits safely inside Vercel serverless body limit)

const ALLOWED_TYPES = {
  ".pdf": { mime: "application/pdf", checkMagic: (b) => b.length >= 5 && b.subarray(0, 5).toString("ascii") === "%PDF-" },
  ".jpg": { mime: "image/jpeg", checkMagic: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  ".jpeg": { mime: "image/jpeg", checkMagic: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  ".png": { mime: "image/png", checkMagic: (b) => b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  ".webp": {
    mime: "image/webp",
    checkMagic: (b) =>
      b.length >= 12 &&
      b.subarray(0, 4).toString("ascii") === "RIFF" &&
      b.subarray(8, 12).toString("ascii") === "WEBP"
  }
};

const BLOCKED_EXECUTABLE_EXTS = new Set([
  ".exe", ".dll", ".bat", ".cmd", ".sh", ".bash", ".ps1", ".vbs", ".js", ".mjs",
  ".cjs", ".msi", ".apk", ".jar", ".com", ".scr", ".elf", ".bin", ".py", ".php", ".pl"
]);

function hasExecutableSignature(buf) {
  if (!buf || buf.length < 2) return false;
  // PE/MZ executable (Windows .exe/.dll)
  if (buf[0] === 0x4d && buf[1] === 0x5a) return true;
  // ELF binary (Linux)
  if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) return true;
  // Shebang script (#!)
  if (buf[0] === 0x23 && buf[1] === 0x21) return true;
  // ZIP/APK/JAR (PK\x03\x04)
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) return true;
  return false;
}

function validateAndDecodePayload({ fileName, mimeType, contentBase64 }) {
  const cleanName = path.basename(String(fileName || "").trim()).slice(0, 160);
  if (!cleanName) {
    return { ok: false, status: 400, code: "VALIDATION_ERROR", error: "fileName is required." };
  }

  const ext = path.extname(cleanName).toLowerCase();
  if (BLOCKED_EXECUTABLE_EXTS.has(ext)) {
    return { ok: false, status: 400, code: "EXECUTABLE_REJECTED", error: `Executable or script extension '${ext}' is strictly prohibited.` };
  }

  const spec = ALLOWED_TYPES[ext];
  if (!spec) {
    return {
      ok: false,
      status: 400,
      code: "UNSUPPORTED_FILE_TYPE",
      error: "Only PDF, JPG, PNG, and WEBP evidence files are allowed."
    };
  }

  const cleanMime = String(mimeType || "").trim().toLowerCase();
  if (cleanMime && cleanMime !== spec.mime && !(ext === ".jpg" && cleanMime === "image/jpg")) {
    return {
      ok: false,
      status: 400,
      code: "MIME_MISMATCH",
      error: `MIME type '${cleanMime}' does not match extension '${ext}'.`
    };
  }

  const rawB64 = String(contentBase64 || "").replace(/^data:[^;]+;base64,/, "").trim();
  if (!rawB64) {
    return { ok: false, status: 400, code: "EMPTY_PAYLOAD", error: "contentBase64 file payload is required." };
  }

  const fileBuffer = Buffer.from(rawB64, "base64");
  if (!fileBuffer.length) {
    return { ok: false, status: 400, code: "EMPTY_FILE", error: "Decoded file is empty." };
  }
  if (fileBuffer.length > MAX_FILE_BYTES) {
    return { ok: false, status: 413, code: "FILE_TOO_LARGE", error: "Evidence file exceeds the 4 MB limit." };
  }

  if (hasExecutableSignature(fileBuffer)) {
    return { ok: false, status: 400, code: "EXECUTABLE_SIGNATURE_REJECTED", error: "Executable binary signature detected and rejected." };
  }

  if (!spec.checkMagic(fileBuffer)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_FILE_SIGNATURE",
      error: `File binary header does not match declared '${ext}' format.`
    };
  }

  const sha256 = crypto.createHash("sha256").update(fileBuffer).digest("hex");

  return {
    ok: true,
    fileName: cleanName,
    extension: ext.slice(1),
    mimeType: spec.mime,
    sizeBytes: fileBuffer.length,
    sha256
  };
}

function resolveEvidenceUploader({ caseRecord, chamberSession, consentToken }) {
  if (chamberSession) {
    if (!["senior_advocate", "associate_advocate"].includes(chamberSession.role)) {
      return { ok: false, status: 403, code: "RBAC_FORBIDDEN", error: "Only Advocates may upload or verify Chamber evidence." };
    }
    if (!caseRecord.consentGiven) {
      return { ok: false, status: 403, code: "CONSENT_REQUIRED", error: "Citizen consent is inactive for this case." };
    }
    return {
      ok: true,
      uploaderRole: "advocate",
      actor: `${chamberSession.email} (${chamberSession.role})`,
      actorRole: chamberSession.role
    };
  }

  if (caseRecord.consentGiven) {
    const cleanToken = String(consentToken || "").trim();
    const bufA = Buffer.from(cleanToken, "utf8");
    const bufB = Buffer.from(String(caseRecord.consentToken || ""), "utf8");
    if (!cleanToken || bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
      return { ok: false, status: 403, code: "INVALID_CONSENT_TOKEN", error: "Valid consentToken is required." };
    }
  }

  return {
    ok: true,
    uploaderRole: "citizen",
    actor: "citizen_owner",
    actorRole: "citizen"
  };
}

async function storeEvidenceUpload({ store, caseId, fileName, mimeType, contentBase64, documentType, consentToken, chamberSession }) {
  const cleanCaseId = String(caseId || "").trim();
  if (!cleanCaseId) {
    return { ok: false, status: 400, code: "VALIDATION_ERROR", error: "caseId is required." };
  }

  const caseRecord = await store.getCaseById(cleanCaseId);
  if (!caseRecord) {
    return { ok: false, status: 404, code: "CASE_NOT_FOUND", error: "Case not found." };
  }

  const auth = resolveEvidenceUploader({ caseRecord, chamberSession, consentToken });
  if (!auth.ok) return auth;

  const decoded = validateAndDecodePayload({ fileName, mimeType, contentBase64 });
  if (!decoded.ok) return decoded;

  const existingList = await store.listEvidenceByCase(cleanCaseId);
  const nextVersion = existingList.reduce((maxV, item) => Math.max(maxV, Number(item.version || 0)), 0) + 1;
  const now = new Date().toISOString();
  const evidenceId = `EVD-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;

  const evidenceRecord = {
    evidenceId,
    caseId: cleanCaseId,
    version: nextVersion,
    fileName: decoded.fileName,
    extension: decoded.extension,
    mimeType: decoded.mimeType,
    sizeBytes: decoded.sizeBytes,
    sha256: decoded.sha256,
    uploaderRole: auth.uploaderRole,
    uploaderActor: auth.actor,
    documentType: String(documentType || "supporting_evidence").trim().slice(0, 60),
    uploadedAt: now
  };

  await store.addEvidenceRecord(evidenceRecord);

  await store.updateCase(cleanCaseId, (current) => ({
    ...current,
    updatedAt: now,
    attachments: [
      ...(Array.isArray(current.attachments) ? current.attachments : []),
      {
        evidenceId,
        version: nextVersion,
        fileName: decoded.fileName,
        mimeType: decoded.mimeType,
        sizeBytes: decoded.sizeBytes,
        sha256: decoded.sha256,
        uploaderRole: auth.uploaderRole,
        documentType: evidenceRecord.documentType,
        uploadedAt: now
      }
    ],
    auditLog: [
      ...(current.auditLog || []),
      createAuditEntry({
        actor: auth.actor,
        actorRole: auth.actorRole,
        action: "EVIDENCE_VAULT_UPLOAD",
        details: `Stored ${decoded.fileName} (v${nextVersion}, ${decoded.sizeBytes} bytes, role=${auth.uploaderRole}, sha256=${decoded.sha256}).`,
        consentTokenSnapshot: current.consentToken
      })
    ]
  }));

  return { ok: true, status: 201, evidence: evidenceRecord };
}

async function verifyEvidencePayload({ store, caseId, evidenceId, fileName, mimeType, contentBase64, consentToken, chamberSession }) {
  const cleanCaseId = String(caseId || "").trim();
  if (!cleanCaseId) {
    return { ok: false, status: 400, code: "VALIDATION_ERROR", error: "caseId is required." };
  }

  const caseRecord = await store.getCaseById(cleanCaseId);
  if (!caseRecord) {
    return { ok: false, status: 404, code: "CASE_NOT_FOUND", error: "Case not found." };
  }

  const auth = resolveEvidenceUploader({ caseRecord, chamberSession, consentToken });
  if (!auth.ok) return auth;

  const decoded = validateAndDecodePayload({ fileName, mimeType, contentBase64 });
  if (!decoded.ok) return decoded;

  const list = await store.listEvidenceByCase(cleanCaseId);
  let stored = null;
  if (evidenceId) {
    stored = list.find((e) => e.evidenceId === String(evidenceId).trim()) || null;
  } else {
    stored = list.find((e) => e.fileName === decoded.fileName) || null;
  }

  if (!stored) {
    return {
      ok: false,
      status: 404,
      code: "EVIDENCE_NOT_FOUND",
      error: "No matching stored evidence record found for this case."
    };
  }

  const storedBuf = Buffer.from(String(stored.sha256 || ""), "utf8");
  const recomputedBuf = Buffer.from(decoded.sha256, "utf8");
  const matched = storedBuf.length === recomputedBuf.length && crypto.timingSafeEqual(storedBuf, recomputedBuf);
  const statusLabel = matched ? "MATCH" : "TAMPERED";
  const now = new Date().toISOString();

  const auditEvent = createAuditEntry({
    actor: auth.actor,
    actorRole: auth.actorRole,
    action: matched ? "EVIDENCE_VERIFIED_MATCH" : "EVIDENCE_TAMPER_DETECTED",
    details: `Verification for ${stored.evidenceId} (v${stored.version}, ${stored.fileName}): ${statusLabel}. Stored=${stored.sha256}; Recomputed=${decoded.sha256}.`,
    consentTokenSnapshot: caseRecord.consentToken
  });

  await store.updateCase(cleanCaseId, (current) => ({
    ...current,
    updatedAt: now,
    auditLog: [...(current.auditLog || []), auditEvent]
  }));

  return {
    ok: true,
    status: 200,
    verification: {
      verified: matched,
      status: statusLabel,
      caseId: cleanCaseId,
      evidenceId: stored.evidenceId,
      version: stored.version,
      fileName: stored.fileName,
      storedSha256: stored.sha256,
      recomputedSha256: decoded.sha256,
      uploadedAt: stored.uploadedAt,
      verifiedAt: now,
      auditEvent
    }
  };
}

module.exports = {
  MAX_FILE_BYTES,
  storeEvidenceUpload,
  verifyEvidencePayload
};