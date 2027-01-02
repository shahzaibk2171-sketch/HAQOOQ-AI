const { applyRateLimit } = require("./_lib/rate-limit");
const { logEvent, safePublicError } = require("./_lib/logger");
const {
  signSessionToken,
  setSessionCookieHeader,
  normalizeRole,
  normalizeChamberId
} = require("./_lib/auth");

const SUPABASE_URL = (
  process.env.SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://ydswoeracsdmytongcfe.supabase.co"
).replace(/\/+$/, "");

const SUPABASE_ANON_KEY = (
  process.env.SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "sb_publishable_lQtxhqxBMwapbUY56PALxA_USJmicAi"
).trim();

const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed.", code: "METHOD_NOT_ALLOWED" });
  }
  if (!(await applyRateLimit(req, res, "chamber_auth"))) return;

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: "Invalid JSON body.", code: "INVALID_JSON" });
    }
  }

  const authHeader = req.headers?.authorization || "";
  const accessToken = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : String(body?.accessToken || "").trim();

  if (!accessToken) {
    return res.status(401).json({ error: "Supabase access token is required.", code: "MISSING_SUPABASE_TOKEN" });
  }

  try {
    // 1) Verify JWT directly with Supabase Auth
    const userResp = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken}`
      }
    });

    if (!userResp.ok) {
      return res.status(401).json({ error: "Invalid or expired Supabase session.", code: "INVALID_SUPABASE_SESSION" });
    }
    const supaUser = await userResp.json();
    if (!supaUser?.id) {
      return res.status(401).json({ error: "Could not resolve Supabase user.", code: "INVALID_SUPABASE_USER" });
    }

    // 2) Verify advocate_profiles approval status
    const restKey = SUPABASE_SERVICE_ROLE_KEY || SUPABASE_ANON_KEY;
    const restAuth = SUPABASE_SERVICE_ROLE_KEY ? `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` : `Bearer ${accessToken}`;
    const profUrl = `${SUPABASE_URL}/rest/v1/advocate_profiles?id=eq.${encodeURIComponent(supaUser.id)}&select=id,full_name,email,bar_council,license_number,requested_role,verified_role,verification_status`;

    const profResp = await fetch(profUrl, {
      method: "GET",
      headers: {
        apikey: restKey,
        Authorization: restAuth,
        Accept: "application/json"
      }
    });

    if (!profResp.ok) {
      return res.status(502).json({ error: "Failed to verify advocate profile.", code: "PROFILE_LOOKUP_FAILED" });
    }

    const rows = await profResp.json();
    const profile = Array.isArray(rows) ? rows[0] : null;
    if (!profile) {
      return res.status(403).json({ error: "Advocate profile not found.", code: "ADVOCATE_PROFILE_MISSING" });
    }

    if (profile.verification_status !== "approved") {
      return res.status(403).json({
        error: "Advocate profile is not approved yet.",
        code: "ADVOCATE_NOT_APPROVED",
        verification_status: profile.verification_status
      });
    }

    const role = normalizeRole(profile.verified_role || profile.requested_role) || "associate_advocate";
    const chamberUser = {
      id: supaUser.id,
      email: (profile.email || supaUser.email || "").toLowerCase(),
      name: profile.full_name || (supaUser.email ? supaUser.email.split("@")[0] : "Advocate"),
      barLicenseNo: profile.license_number || "Verified-Advocate",
      role,
      chamberId: normalizeChamberId(process.env.DEFAULT_CHAMBER_ID || "chamber-default"),
      barCouncil: profile.bar_council || "Pakistan Bar Council (PBC)"
    };

    // 3) Mint standard Chamber session cookie + Bearer token
    const token = signSessionToken(chamberUser);
    setSessionCookieHeader(res, token);
    logEvent("info", "chamber_supabase_session_issued", {
      route: "/api/chamber-supabase-session",
      chamberId: chamberUser.chamberId,
      role: chamberUser.role
    });

    return res.status(200).json({
      authenticated: true,
      token,
      user: chamberUser
    });
  } catch (err) {
    logEvent("error", "chamber_supabase_session_error", {
      route: "/api/chamber-supabase-session",
      errorCode: "SESSION_BRIDGE_ERROR",
      err
    });
    return res.status(503).json({
      error: safePublicError(err, "Chamber session configuration error (check CHAMBER_SESSION_SECRET)."),
      code: "SESSION_BRIDGE_ERROR"
    });
  }
};
