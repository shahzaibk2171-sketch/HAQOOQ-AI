const { applyRateLimit } = require("./_lib/rate-limit");
const { requireChamberRole } = require("./_lib/auth");
const { safePublicError, logEvent } = require("./_lib/logger");
const { matchAdvocates, upsertRegisteredAdvocate, ANTI_SOLICITATION_DISCLOSURE } = require("./_lib/advocates-directory");

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (!(await applyRateLimit(req, res, "advocates"))) return;

  if (req.method === "GET") {
    try {
      const q = req.query || {};
      const matched = await matchAdvocates({
        province: q.province || "",
        district: q.district || "",
        city: q.city || "",
        tehsilOrArea: q.tehsilOrArea || "",
        practiceArea: q.practiceArea || ""
      });
      return res.status(200).json({
        advocates: matched,
        rankingPolicy: "strict_jurisdiction_practice_availability_only",
        paidRanking: false,
        referralFeePKR: 0,
        antiSolicitationDisclosure: ANTI_SOLICITATION_DISCLOSURE
      });
    } catch (err) {
      logEvent("error", "advocate_match_error", { route: "/api/advocates", errorCode: "ADVOCATE_MATCH_ERROR", err });
      return res.status(500).json({
        error: safePublicError(err, "Failed to match advocates."),
        code: "ADVOCATE_MATCH_ERROR"
      });
    }
  }

  if (req.method === "POST") {
    const session = requireChamberRole(req, res, ["senior_advocate", "associate_advocate"]);
    if (!session) return;

    let body = req.body;
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ error: "Invalid JSON body.", code: "INVALID_JSON" });
      }
    }

    try {
      const saved = await upsertRegisteredAdvocate({
        id: body?.id || session.sub,
        chamberId: session.chamberId,
        name: body?.name || session.name,
        barCouncilId: body?.barCouncilId || session.barLicenseNo,
        role: session.role,
        provinces: body?.provinces,
        districts: body?.districts,
        practiceAreas: body?.practiceAreas,
        chamberAddress: body?.chamberAddress,
        available: body?.available !== false,
        languages: body?.languages,
        seniorityYears: body?.seniorityYears
      });
      return res.status(200).json({ advocate: saved });
    } catch (err) {
      logEvent("error", "advocate_update_error", { route: "/api/advocates", chamberId: session.chamberId, errorCode: "ADVOCATE_UPDATE_ERROR", err });
      return res.status(400).json({
        error: safePublicError(err, "Unable to update advocate availability."),
        code: "ADVOCATE_UPDATE_ERROR"
      });
    }
  }

  return res.status(405).json({ error: "Method not allowed.", code: "METHOD_NOT_ALLOWED" });
};