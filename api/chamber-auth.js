const { applyRateLimit } = require("./_lib/rate-limit");
const { logEvent, safePublicError } = require("./_lib/logger");
const {
  authenticateChamberCredentials,
  signSessionToken,
  getChamberSession,
  setSessionCookieHeader,
  clearSessionCookieHeader
} = require("./_lib/auth");

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (!(await applyRateLimit(req, res, "chamber_auth"))) return;

  if (req.method === "GET") {
    const session = getChamberSession(req);
    if (!session) return res.status(200).json({ authenticated: false, user: null });
    return res.status(200).json({
      authenticated: true,
      user: {
        id: session.sub,
        email: session.email,
        name: session.name,
        barLicenseNo: session.barLicenseNo,
        role: session.role,
        chamberId: session.chamberId
      }
    });
  }

  if (req.method === "POST") {
    let body = req.body;
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ error: "Invalid JSON body.", code: "INVALID_JSON" });
      }
    }

    if (body?.action === "logout") {
      clearSessionCookieHeader(res);
      return res.status(200).json({ authenticated: false });
    }

    const authResult = authenticateChamberCredentials({
      email: body?.email,
      passcode: body?.passcode,
      requestedRole: body?.role,
      chamberId: body?.chamberId
    });

    if (!authResult.ok) {
      logEvent("warn", "chamber_login_failed", { route: "/api/chamber-auth", status: authResult.status, errorCode: "CHAMBER_LOGIN_FAILED" });
      return res.status(authResult.status).json({ error: authResult.error, code: "CHAMBER_LOGIN_FAILED" });
    }

    try {
      const token = signSessionToken(authResult.user);
      setSessionCookieHeader(res, token);
      logEvent("info", "chamber_login_success", { route: "/api/chamber-auth", chamberId: authResult.user.chamberId, role: authResult.user.role });
      return res.status(200).json({ authenticated: true, user: authResult.user });
    } catch (err) {
      logEvent("error", "chamber_session_sign_error", { route: "/api/chamber-auth", errorCode: "SESSION_CONFIG_ERROR", err });
      return res.status(503).json({ error: safePublicError(err, "Chamber session configuration error."), code: "SESSION_CONFIG_ERROR" });
    }
  }

  return res.status(405).json({ error: "Method not allowed.", code: "METHOD_NOT_ALLOWED" });
};