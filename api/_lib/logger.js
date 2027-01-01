const crypto = require("crypto");

const SENSITIVE_KEY_RE = /^(cnic|partycnic|opposingpartycnic|passcode|password|passwordhash|secret|token|consenttoken|sessiontoken|authorization|cookie|set-cookie|apikey|geminikey|groqkey|service_role_key|servicerolekey|upstash_redis_rest_token)$/i;

function redactString(input) {
  let out = String(input);
  // Bearer & session cookies
  out = out.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]");
  out = out.replace(/hq_chamber_session=[^;\s]+/gi, "hq_chamber_session=[REDACTED]");
  // Consent tokens
  out = out.replace(/\bCST-[a-f0-9]{12,}\b/gi, "[REDACTED_CONSENT_TOKEN]");
  // API keys / JWTs
  out = out.replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[REDACTED_KEY]");
  out = out.replace(/\bgsk_[0-9A-Za-z]{20,}\b/g, "[REDACTED_KEY]");
  out = out.replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[REDACTED_JWT]");
  // Pakistani CNIC (13 digits with or without dashes)
  out = out.replace(/\b\d{5}[-\s]?\d{7}[-\s]?\d\b/g, "[REDACTED_CNIC]");
  // Pakistani mobile / landline numbers
  out = out.replace(/(?:\+92|0092|0)3\d{2}[-\s]?\d{7}\b/g, "[REDACTED_PHONE]");
  out = out.replace(/\b(?:\+92|0)[2-9]\d{1,2}[-\s]?\d{6,8}\b/g, "[REDACTED_PHONE]");
  // Email addresses
  out = out.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[REDACTED_EMAIL]");
  return out;
}

function redactPII(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message || "")
    };
  }
  if (typeof value !== "object") return String(value);
  if (seen.has(value)) return "[Circular]";
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactPII(item, seen));
  }

  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SENSITIVE_KEY_RE.test(k)) {
      out[k] = "[REDACTED]";
    } else {
      out[k] = redactPII(v, seen);
    }
  }
  return out;
}

function getRequestId(req) {
  const existing = req?.headers?.["x-request-id"];
  if (typeof existing === "string" && existing.trim()) return existing.trim().slice(0, 64);
  return `REQ-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

function logEvent(level, event, meta = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    level: level || "info",
    event: String(event || "api_event"),
    ...redactPII(meta)
  };
  const line = `${JSON.stringify(entry)}\n`;
  if (level === "error") {
    process.stderr.write(line);
  } else {
    process.stdout.write(line);
  }
}

function safePublicError(err, fallback = "Internal server error.") {
  const isProd = process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
  if (isProd) return fallback;
  return redactString(err?.message || fallback);
}

module.exports = {
  redactString,
  redactPII,
  getRequestId,
  logEvent,
  safePublicError
};