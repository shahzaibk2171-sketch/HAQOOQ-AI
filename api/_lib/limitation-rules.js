const LIMITATION_DISCLAIMER =
  "Indicative calendar calculation only — all statutory limitation periods, condonation grounds, and interim order expiry dates must be independently verified against the applicable Bare Act, Limitation Act 1908, and official Court Cause List/Calendar.";

// Configurable statutory/procedural baseline windows (in calendar days).
// Can be extended or overridden via process.env.LIMITATION_RULES_JSON.
const DEFAULT_LIMITATION_RULES = [
  {
    ruleId: "LIM-CRIM-22A",
    practiceArea: "criminal_homicide",
    title: "Justice of Peace Petition u/s 22-A CrPC 1898 (FIR Refusal)",
    statute: "Code of Criminal Procedure 1898, Sections 154 & 22-A",
    windowDays: 7,
    basis: "incidentDate",
    note: "Immediate FIR u/s 154 CrPC; prompt 22-A petition if police refuse or delay."
  },
  {
    ruleId: "LIM-CRIM-APPEAL",
    practiceArea: "criminal_homicide",
    title: "Criminal Appeal / Revision Filing Window",
    statute: "Limitation Act 1908 Articles 154–155 & CrPC 1898",
    windowDays: 30,
    basis: "incidentDate",
    note: "30 days (Sessions/High Court general criminal appeal; 60 days/6 months exceptions apply)."
  },
  {
    ruleId: "LIM-LAND-SR9",
    practiceArea: "land_encroachment",
    title: "Summary Possession Suit u/s 9 Specific Relief Act 1877",
    statute: "Specific Relief Act 1877 Section 9 & Limitation Act 1908 Article 3",
    windowDays: 180,
    basis: "incidentDate",
    note: "Strict 6-month (180-day) limitation from date of illegal dispossession."
  },
  {
    ruleId: "LIM-LAND-APP",
    practiceArea: "land_encroachment",
    title: "Civil Appeal / Interim Injunction Appeal (District Court)",
    statute: "Limitation Act 1908 Article 152 & CPC 1908",
    windowDays: 30,
    basis: "incidentDate",
    note: "30 days to District Judge (90 days to High Court under Article 156)."
  },
  {
    ruleId: "LIM-CIV-LTD",
    practiceArea: "civil",
    title: "Leave to Defend / Summary Suit Response u/o XXXVII CPC 1908",
    statute: "Code of Civil Procedure 1908 Order XXXVII Rule 3 & Limitation Act Art. 159",
    windowDays: 10,
    basis: "incidentDate",
    note: "Strict 10-day window from service of summons in Order XXXVII cheque/negotiable suits."
  },
  {
    ruleId: "LIM-CIV-REV",
    practiceArea: "civil",
    title: "Civil Revision u/s 115 CPC 1908",
    statute: "Code of Civil Procedure 1908 Section 115",
    windowDays: 90,
    basis: "incidentDate",
    note: "90 days from impugned order/decree (excluding certified copy preparation time)."
  },
  {
    ruleId: "LIM-FAM-APP",
    practiceArea: "family",
    title: "Family Court Appeal u/s 14 Family Courts Act 1964",
    statute: "West Pakistan Family Courts Act 1964 Section 14",
    windowDays: 30,
    basis: "incidentDate",
    note: "30 days from Family Court decree/decision."
  },
  {
    ruleId: "LIM-PECA-COMP",
    practiceArea: "cyber_peca",
    title: "PECA 2016 Digital Evidence Preservation & FIA / NCCIA Filing",
    statute: "Prevention of Electronic Crimes Act 2016 Sections 32 & 43",
    windowDays: 14,
    basis: "incidentDate",
    note: "Urgent telecom/platform log preservation window; 30-day appeal u/s 44 from judgment."
  },
  {
    ruleId: "LIM-CONS-CLAIM",
    practiceArea: "consumer_labour",
    title: "Consumer Court Claim / Written Legal Notice Window",
    statute: "Provincial Consumer Protection Acts (Punjab 2005 / Sindh 2014 / KP 1997)",
    windowDays: 30,
    basis: "incidentDate",
    note: "Typically 30 days from cause/defect notice (check provincial statute variations)."
  }
];

function getConfiguredRules() {
  const customRaw = (process.env.LIMITATION_RULES_JSON || "").trim();
  if (!customRaw) return DEFAULT_LIMITATION_RULES;
  try {
    const parsed = JSON.parse(customRaw);
    if (!Array.isArray(parsed)) return DEFAULT_LIMITATION_RULES;
    const byId = new Map(DEFAULT_LIMITATION_RULES.map((r) => [r.ruleId, r]));
    for (const item of parsed) {
      if (item && item.ruleId && Number.isFinite(Number(item.windowDays))) {
        byId.set(String(item.ruleId), {
          ...item,
          ruleId: String(item.ruleId),
          windowDays: Number(item.windowDays)
        });
      }
    }
    return Array.from(byId.values());
  } catch {
    return DEFAULT_LIMITATION_RULES;
  }
}

function getRulesForPracticeArea(practiceArea) {
  const all = getConfiguredRules();
  const matched = all.filter((r) => r.practiceArea === practiceArea);
  return matched.length ? matched : all;
}

function parseIsoDate(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr).trim())) return null;
  const d = new Date(`${String(dateStr).trim()}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function addDaysIso(baseDateStr, days) {
  const base = parseIsoDate(baseDateStr);
  if (!base || !Number.isFinite(days)) return null;
  const copy = new Date(base.getTime() + days * 86400000);
  return copy.toISOString().slice(0, 10);
}

function diffDaysFromToday(targetDateStr, nowDate = new Date()) {
  const target = parseIsoDate(targetDateStr);
  if (!target) return null;
  const todayUtc = Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate());
  return Math.round((target.getTime() - todayUtc) / 86400000);
}

function evaluateCaseLimitation(caseRecord, nowDate = new Date()) {
  const hr = caseRecord?.hearingRadar || {};
  const rules = getConfiguredRules();
  const defaultRule =
    rules.find((r) => r.ruleId === hr.statutoryRuleId) ||
    rules.find((r) => r.practiceArea === caseRecord?.practiceArea) ||
    rules[0];

  const hearingDate = hr.hearingDate || hr.nextHearingDate || null;
  const interimOrderExpiry = hr.interimOrderExpiry || null;
  const statutoryDeadlineDate =
    hr.statutoryDeadlineDate ||
    (defaultRule && caseRecord?.incidentDate
      ? addDaysIso(caseRecord.incidentDate, defaultRule.windowDays)
      : null);

  const candidates = [];
  if (interimOrderExpiry) {
    const d = diffDaysFromToday(interimOrderExpiry, nowDate);
    if (d !== null) candidates.push({ type: "INTERIM_EXPIRY", date: interimOrderExpiry, days: d });
  }
  if (hearingDate) {
    const d = diffDaysFromToday(hearingDate, nowDate);
    if (d !== null) candidates.push({ type: "HEARING_DATE", date: hearingDate, days: d });
  }
  if (statutoryDeadlineDate && hr.status !== "order_passed") {
    const d = diffDaysFromToday(statutoryDeadlineDate, nowDate);
    if (d !== null) candidates.push({ type: "STATUTORY_LIMITATION", date: statutoryDeadlineDate, days: d });
  }

  candidates.sort((a, b) => a.days - b.days);
  const nearest = candidates[0] || null;

  let urgencyStatus = "NORMAL";
  if (nearest) {
    if (nearest.days <= 3) urgencyStatus = "CRITICAL";
    else if (nearest.days <= 14) urgencyStatus = "UPCOMING";
  }

  const enrichedRadar = {
    ...hr,
    status: hr.status || "pending_intake",
    hearingDate,
    nextHearingDate: hearingDate,
    nextDateReason: String(hr.nextDateReason || "").trim(),
    adjournmentCount: Math.max(0, Number(hr.adjournmentCount || 0)),
    interimOrderExpiry,
    statutoryRuleId: defaultRule?.ruleId || "",
    statutoryRuleTitle: defaultRule?.title || "",
    statutoryDeadlineDate,
    nearestDeadlineDate: nearest ? nearest.date : null,
    deadlineType: nearest ? nearest.type : "NONE",
    daysRemaining: nearest ? nearest.days : null,
    urgencyStatus,
    limitationDisclaimer: LIMITATION_DISCLAIMER,
    previousOrders: Array.isArray(hr.previousOrders) ? hr.previousOrders : []
  };

  return {
    ...caseRecord,
    hearingRadar: enrichedRadar
  };
}

function sortCasesByLimitationRadar(cases) {
  const rank = { CRITICAL: 0, UPCOMING: 1, NORMAL: 2 };
  return [...cases].sort((a, b) => {
    const rA = rank[a.hearingRadar?.urgencyStatus] ?? 2;
    const rB = rank[b.hearingRadar?.urgencyStatus] ?? 2;
    if (rA !== rB) return rA - rB;
    const dA = typeof a.hearingRadar?.daysRemaining === "number" ? a.hearingRadar.daysRemaining : 99999;
    const dB = typeof b.hearingRadar?.daysRemaining === "number" ? b.hearingRadar.daysRemaining : 99999;
    if (dA !== dB) return dA - dB;
    return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
  });
}

module.exports = {
  LIMITATION_DISCLAIMER,
  getConfiguredRules,
  getRulesForPracticeArea,
  evaluateCaseLimitation,
  sortCasesByLimitationRadar
};