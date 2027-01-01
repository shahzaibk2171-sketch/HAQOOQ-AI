const crypto = require("crypto");

const COOKIE_NAME = "hq_chamber_session";
const SESSION_TTL_SECONDS = 60 * 60 * 8;
const VALID_ROLES = new Set(["senior_advocate", "associate_advocate", "chamber_clerk"]);

let fallbackEphemeralSecret = null;

function isProductionEnv() {
  return process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
}

function normalizeRole(role) {
  const r = String(role || "").trim().toLowerCase();
  if (r === "advocate") return "senior_advocate";
  if (r === "associate") return "associate_advocate";
  return VALID_ROLES.has(r) ? r : null;
}

function normalizeChamberId(raw) {
  const defaultId = (process.env.DEFAULT_CHAMBER_ID || "chamber-default").trim().toLowerCase();
  const clean = String(raw || defaultId).trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
  return clean.slice(0, 48) || "chamber-default";
}

function getSessionSecret() {
  const configured = (process.env.CHAMBER_SESSION_SECRET || "").trim();
  if (configured) return configured;
  if (isProductionEnv()) return null;
  if (!fallbackEphemeralSecret) fallbackEphemeralSecret = crypto.randomBytes(32).toString("hex");
  return fallbackEphemeralSecret;
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyPbkdf2Password(password, storedHash) {
  const parts = String(storedHash || "").split("$");
  if (parts.length !== 3 || parts[0] !== "pbkdf2_sha256") return false;
  const [, salt, expectedHex] = parts;
  const derived = crypto.pbkdf2Sync(String(password), salt, 100000, 32, "sha256").toString("hex");
  return timingSafeEqualStr(derived, expectedHex);
}

function getAuthConfigurationStatus() {
  const hasUsersJson = Boolean((process.env.CHAMBER_USERS_JSON || "").trim());
  const hasAccessKey = Boolean((process.env.CHAMBER_ACCESS_KEY || "").trim());
  const sessionSecretConfigured = Boolean((process.env.CHAMBER_SESSION_SECRET || "").trim());
  return {
    configured: (hasUsersJson || hasAccessKey) && Boolean(getSessionSecret()),
    sessionSecretConfigured,
    mode: hasUsersJson ? "users_json" : hasAccessKey ? "access_key" : "unconfigured"
  };
}

function authenticateChamberCredentials({ email, passcode, requestedRole, chamberId }) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanPass = String(passcode || "");

  if (!cleanEmail || !cleanEmail.includes("@") || !cleanPass) {
    return { ok: false, status: 400, error: "Valid chamber email and access key/password are required." };
  }

  const usersRaw = (process.env.CHAMBER_USERS_JSON || "").trim();
  if (usersRaw) {
    let users = [];
    try {
      users = JSON.parse(usersRaw);
    } catch {
      return { ok: false, status: 500, error: "Invalid CHAMBER_USERS_JSON configuration." };
    }
    const found = Array.isArray(users)
      ? users.find((u) => String(u.email || "").trim().toLowerCase() === cleanEmail)
      : null;

    if (!found || !verifyPbkdf2Password(cleanPass, found.passwordHash)) {
      return { ok: false, status: 401, error: "Invalid chamber email or password." };
    }

    const role = normalizeRole(found.role) || "associate_advocate";
    return {
      ok: true,
      user: {
        id: found.id || cleanEmail,
        email: cleanEmail,
        name: found.name || cleanEmail.split("@")[0],
        barLicenseNo: found.barLicenseNo || "Verified-Chamber-User",
        role,
        chamberId: normalizeChamberId(found.chamberId || chamberId)
      }
    };
  }

  const masterKey = (process.env.CHAMBER_ACCESS_KEY || "").trim();
  if (!masterKey) {
    return {
      ok: false,
      status: 503,
      error: "Chamber authentication is not configured. Set CHAMBER_ACCESS_KEY (or CHAMBER_USERS_JSON) and CHAMBER_SESSION_SECRET."
    };
  }

  if (!timingSafeEqualStr(cleanPass, masterKey)) {
    return { ok: false, status: 401, error: "Invalid chamber access key." };
  }

  const role = normalizeRole(requestedRole) || "senior_advocate";
  return {
    ok: true,
    user: {
      id: `adv-${crypto.createHash("sha256").update(cleanEmail).digest("hex").slice(0, 10)}`,
      email: cleanEmail,
      name: cleanEmail.split("@")[0],
      barLicenseNo: "Chamber-Authorized",
      role,
      chamberId: normalizeChamberId(chamberId)
    }
  };
}

function signSessionToken(user) {
  const secret = getSessionSecret();
  if (!secret) throw new Error("CHAMBER_SESSION_SECRET is required in production.");
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    barLicenseNo: user.barLicenseNo,
    role: normalizeRole(user.role) || "associate_advocate",
    chamberId: normalizeChamberId(user.chamberId),
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

function verifySessionToken(token) {
  const secret = getSessionSecret();
  if (!secret || !token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  if (!timingSafeEqualStr(sig, expectedSig)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!payload || typeof payload.exp !== "number" || payload.exp < Math.floor(Date.now() / 1000)) return null;
    const role = normalizeRole(payload.role);
    if (!role) return null;
    return {
      ...payload,
      role,
      chamberId: normalizeChamberId(payload.chamberId)
    };
  } catch {
    return null;
  }
}

function parseCookies(req) {
  if (req.cookies && typeof req.cookies === "object") return req.cookies;
  const header = req.headers?.cookie || "";
  const out = {};
  header.split(";").forEach((part) => {
    const idx = part.indexOf("=");
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  });
  return out;
}

function getChamberSession(req) {
  const authHeader = req.headers?.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    const bearer = verifySessionToken(authHeader.slice(7).trim());
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req);
  return cookies[COOKIE_NAME] ? verifySessionToken(cookies[COOKIE_NAME]) : null;
}

function setSessionCookieHeader(res, token) {
  const secureFlag = isProductionEnv() || process.env.VERCEL ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_SECONDS}${secureFlag}`
  );
}

function clearSessionCookieHeader(res) {
  const secureFlag = isProductionEnv() || process.env.VERCEL ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secureFlag}`
  );
}

function requireChamberRole(req, res, allowedRoles = ["senior_advocate", "associate_advocate", "chamber_clerk"]) {
  const session = getChamberSession(req);
  if (!session) {
    res.status(401).json({ error: "Chamber authentication required.", code: "CHAMBER_AUTH_REQUIRED" });
    return null;
  }
  if (!allowedRoles.includes(session.role)) {
    res.status(403).json({ error: `Role '${session.role}' is not permitted for this action.`, code: "RBAC_FORBIDDEN" });
    return null;
  }
  return session;
}

function assertTenantAccess(recordChamberId, session, res = null) {
  const caseTenant = normalizeChamberId(recordChamberId);
  if (caseTenant !== session.chamberId) {
    if (res) {
      res.status(403).json({
        error: "Tenant isolation violation: case belongs to a different law chamber.",
        code: "TENANT_FORBIDDEN"
      });
    }
    return false;
  }
  return true;
}

module.exports = {
  COOKIE_NAME,
  VALID_ROLES,
  isProductionEnv,
  normalizeRole,
  normalizeChamberId,
  getAuthConfigurationStatus,
  authenticateChamberCredentials,
  signSessionToken,
  getChamberSession,
  setSessionCookieHeader,
  clearSessionCookieHeader,
  requireChamberRole,
  assertTenantAccess
};