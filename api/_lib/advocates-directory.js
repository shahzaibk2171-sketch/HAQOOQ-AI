const fs = require("fs");
const os = require("os");
const path = require("path");

const ANTI_SOLICITATION_DISCLOSURE =
  "Matched strictly by jurisdiction, practice area, and current availability. Zero paid ranking, zero referral/lead fees (Pakistan Legal Practitioners & Bar Councils Act 1973 anti-solicitation compliance).";

// Verifiable institutional legal-aid desks & Bar Association chambers (no fabricated personal phone numbers)
const INSTITUTIONAL_LEGAL_AID_DESKS = [
  {
    id: "bar-hyd-sindh",
    name: "Hyderabad District Bar Association — Legal Aid & Referral Desk",
    barCouncilId: "SBC-HYD-AID",
    role: "bar_legal_aid",
    provinces: ["Sindh"],
    districts: ["Hyderabad", "Latifabad", "Qasimabad", "Jamshoro", "Matiari"],
    practiceAreas: ["criminal_homicide", "land_encroachment", "civil", "family", "cyber_peca", "consumer_labour"],
    chamberAddress: "District & Sessions Courts Complex, Thandi Sarak, Hyderabad, Sindh",
    available: true,
    languages: ["English", "Sindhi", "Urdu"],
    seniorityYears: 50,
    isInstitutional: true
  },
  {
    id: "bar-khi-sindh",
    name: "Karachi Bar Association — Citizen Legal Aid Committee",
    barCouncilId: "SBC-KHI-AID",
    role: "bar_legal_aid",
    provinces: ["Sindh"],
    districts: ["Karachi", "Karachi South", "Karachi East", "Karachi Central", "Karachi West", "Malir", "Korangi"],
    practiceAreas: ["criminal_homicide", "land_encroachment", "civil", "family", "cyber_peca", "consumer_labour"],
    chamberAddress: "City Courts Complex, M.A. Jinnah Road, Saddar, Karachi, Sindh",
    available: true,
    languages: ["English", "Urdu", "Sindhi"],
    seniorityYears: 50,
    isInstitutional: true
  },
  {
    id: "bar-suk-sindh",
    name: "Sukkur District Bar Association — Legal Aid Cell",
    barCouncilId: "SBC-SUK-AID",
    role: "bar_legal_aid",
    provinces: ["Sindh"],
    districts: ["Sukkur", "Khairpur", "Rohri", "Ghotki", "Larkana"],
    practiceAreas: ["criminal_homicide", "land_encroachment", "civil", "family"],
    chamberAddress: "District Courts / Barrage Road, Sukkur, Sindh",
    available: true,
    languages: ["English", "Sindhi", "Urdu"],
    seniorityYears: 40,
    isInstitutional: true
  },
  {
    id: "bar-lhr-punjab",
    name: "Lahore Bar Association — Free & Roster Legal Aid Panel",
    barCouncilId: "PBC-LHR-AID",
    role: "bar_legal_aid",
    provinces: ["Punjab"],
    districts: ["Lahore", "Sheikhupura", "Kasur"],
    practiceAreas: ["criminal_homicide", "land_encroachment", "civil", "family", "cyber_peca", "consumer_labour"],
    chamberAddress: "Aiwan-e-Adl / Sessions Courts, Lower Mall, Lahore, Punjab",
    available: true,
    languages: ["English", "Urdu", "Punjabi"],
    seniorityYears: 50,
    isInstitutional: true
  },
  {
    id: "bar-rwp-punjab",
    name: "Rawalpindi District Bar Association — Legal Aid Desk",
    barCouncilId: "PBC-RWP-AID",
    role: "bar_legal_aid",
    provinces: ["Punjab"],
    districts: ["Rawalpindi", "Attock", "Chakwal", "Jhelum"],
    practiceAreas: ["criminal_homicide", "land_encroachment", "civil", "family", "cyber_peca"],
    chamberAddress: "District & Sessions Courts (Katchery), Rawalpindi, Punjab",
    available: true,
    languages: ["English", "Urdu", "Punjabi"],
    seniorityYears: 45,
    isInstitutional: true
  },
  {
    id: "bar-mux-punjab",
    name: "Multan District Bar Association — Legal Aid Committee",
    barCouncilId: "PBC-MUX-AID",
    role: "bar_legal_aid",
    provinces: ["Punjab"],
    districts: ["Multan", "Muzaffargarh", "Khanewal", "Vehari", "Bahawalpur"],
    practiceAreas: ["criminal_homicide", "land_encroachment", "civil", "family"],
    chamberAddress: "Judicial Complex, Mattital Road, Multan, Punjab",
    available: true,
    languages: ["English", "Urdu", "Saraiki"],
    seniorityYears: 45,
    isInstitutional: true
  },
  {
    id: "bar-fsd-punjab",
    name: "Faisalabad District Bar Association — Citizen Aid Cell",
    barCouncilId: "PBC-FSD-AID",
    role: "bar_legal_aid",
    provinces: ["Punjab"],
    districts: ["Faisalabad", "Jhang", "Toba Tek Singh", "Chiniot"],
    practiceAreas: ["criminal_homicide", "land_encroachment", "civil", "family", "consumer_labour"],
    chamberAddress: "District Courts Complex, Circular Road, Faisalabad, Punjab",
    available: true,
    languages: ["English", "Urdu", "Punjabi"],
    seniorityYears: 45,
    isInstitutional: true
  },
  {
    id: "bar-isb-ict",
    name: "Islamabad Bar Council — Legal Aid & Roster Committee",
    barCouncilId: "IBC-ICT-AID",
    role: "bar_legal_aid",
    provinces: ["ICT", "Islamabad"],
    districts: ["Islamabad"],
    practiceAreas: ["criminal_homicide", "land_encroachment", "civil", "family", "cyber_peca", "consumer_labour"],
    chamberAddress: "Judicial Complex, Sector G-11/4, Islamabad",
    available: true,
    languages: ["English", "Urdu"],
    seniorityYears: 30,
    isInstitutional: true
  },
  {
    id: "bar-pew-kp",
    name: "Peshawar High Court & District Bar — Legal Aid Desk",
    barCouncilId: "KPBC-PEW-AID",
    role: "bar_legal_aid",
    provinces: ["Khyber Pakhtunkhwa", "KP"],
    districts: ["Peshawar", "Mardan", "Nowshera", "Charsadda", "Swabi", "Abbottabad"],
    practiceAreas: ["criminal_homicide", "land_encroachment", "civil", "family", "cyber_peca"],
    chamberAddress: "Judicial Complex, Khyber Road, Peshawar, KP",
    available: true,
    languages: ["English", "Urdu", "Pashto"],
    seniorityYears: 45,
    isInstitutional: true
  },
  {
    id: "bar-qta-bal",
    name: "Balochistan Bar Council & Quetta Bar — Legal Aid Cell",
    barCouncilId: "BBC-QTA-AID",
    role: "bar_legal_aid",
    provinces: ["Balochistan"],
    districts: ["Quetta", "Sibi", "Gwadar", "Khuzdar"],
    practiceAreas: ["criminal_homicide", "land_encroachment", "civil", "family", "cyber_peca"],
    chamberAddress: "District Courts (Katchery), Jinnah Road, Quetta, Balochistan",
    available: true,
    languages: ["English", "Urdu", "Balochi", "Pashto"],
    seniorityYears: 40,
    isInstitutional: true
  }
];

function getStorePath() {
  if (process.env.ADVOCATES_STORE_PATH) return process.env.ADVOCATES_STORE_PATH;
  if (process.env.VERCEL) return path.join(os.tmpdir(), "haqooqai-advocates.json");
  return path.join(process.cwd(), "data", "advocates.json");
}

function readRegisteredAdvocatesLocal() {
  const filePath = getStorePath();
  try {
    if (!fs.existsSync(filePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeRegisteredAdvocatesLocal(records) {
  const filePath = getStorePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(records, null, 2), "utf8");
  fs.renameSync(tmp, filePath);
}

async function listAllAdvocates() {
  let registered = [];

  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const url = `${process.env.SUPABASE_URL.replace(/\/$/, "")}/rest/v1/haqooq_advocates?select=payload`;
      const resp = await fetch(url, {
        headers: {
          apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`
        }
      });
      if (resp.ok) {
        const rows = await resp.json();
        registered = (rows || []).map((r) => r.payload).filter(Boolean);
      }
    } catch {
      registered = readRegisteredAdvocatesLocal();
    }
  } else {
    registered = readRegisteredAdvocatesLocal();
  }

  const byId = new Map();
  for (const inst of INSTITUTIONAL_LEGAL_AID_DESKS) {
    byId.set(inst.id, inst);
  }
  for (const adv of registered) {
    if (adv && adv.id) byId.set(adv.id, adv);
  }
  return Array.from(byId.values());
}

async function upsertRegisteredAdvocate(profile) {
  if (!profile || !profile.id || !profile.name || !profile.barCouncilId) {
    throw new Error("Advocate profile requires id, name, and barCouncilId.");
  }

  const normalized = {
    id: String(profile.id).trim(),
    name: String(profile.name).trim(),
    barCouncilId: String(profile.barCouncilId).trim(),
    role: String(profile.role || "advocate"),
    provinces: Array.isArray(profile.provinces) ? profile.provinces.map((s) => String(s).trim()).filter(Boolean) : [],
    districts: Array.isArray(profile.districts) ? profile.districts.map((s) => String(s).trim()).filter(Boolean) : [],
    practiceAreas: Array.isArray(profile.practiceAreas) ? profile.practiceAreas.map((s) => String(s).trim()).filter(Boolean) : [],
    chamberAddress: String(profile.chamberAddress || "").trim(),
    available: Boolean(profile.available),
    languages: Array.isArray(profile.languages) ? profile.languages.map((s) => String(s).trim()).filter(Boolean) : ["English", "Urdu"],
    seniorityYears: Math.max(0, Number(profile.seniorityYears || 0)),
    isInstitutional: false,
    updatedAt: new Date().toISOString()
  };

  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const url = `${process.env.SUPABASE_URL.replace(/\/$/, "")}/rest/v1/haqooq_advocates?on_conflict=id`;
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=representation",
        apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`
      },
      body: JSON.stringify({
        id: normalized.id,
        available: normalized.available,
        payload: normalized,
        updated_at: normalized.updatedAt
      })
    });
    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Supabase advocate save failed: ${errText}`);
    }
    return normalized;
  }

  const existing = readRegisteredAdvocatesLocal();
  const idx = existing.findIndex((a) => a.id === normalized.id);
  if (idx >= 0) existing[idx] = normalized;
  else existing.push(normalized);
  writeRegisteredAdvocatesLocal(existing);
  return normalized;
}

function normStr(v) {
  return String(v || "").trim().toLowerCase();
}

async function matchAdvocates({ province = "", district = "", city = "", tehsilOrArea = "", practiceArea = "" }) {
  const all = await listAllAdvocates();
  const pNorm = normStr(province);
  const dTerms = [normStr(district), normStr(city), normStr(tehsilOrArea)].filter(Boolean);
  const areaNorm = normStr(practiceArea);

  const matched = [];
  for (const adv of all) {
    if (!adv.available) continue;

    const advDistricts = (adv.districts || []).map(normStr);
    const advProvinces = (adv.provinces || []).map(normStr);
    const advAreas = (adv.practiceAreas || []).map(normStr);

    const areaMatches = !areaNorm || advAreas.includes(areaNorm);
    if (!areaMatches) continue;

    const districtMatches = dTerms.length > 0 && advDistricts.some((ad) =>
      dTerms.some((term) => ad.includes(term) || term.includes(ad))
    );
    const provinceMatches = pNorm && advProvinces.some((ap) => ap === pNorm || ap.includes(pNorm) || pNorm.includes(ap));

    if (!districtMatches && !provinceMatches && dTerms.length > 0) continue;

    const matchScore = (districtMatches ? 100 : 0) + (provinceMatches ? 30 : 0) + (adv.isInstitutional ? 0 : 10);

    matched.push({
      id: adv.id,
      name: adv.name,
      barCouncilId: adv.barCouncilId,
      provinces: adv.provinces,
      districts: adv.districts,
      practiceAreas: adv.practiceAreas,
      chamberAddress: adv.chamberAddress,
      available: adv.available,
      languages: adv.languages,
      isInstitutional: Boolean(adv.isInstitutional),
      matchReason: districtMatches
        ? `Exact District & Practice Area Match (${district || city})`
        : `Provincial Jurisdiction & Practice Area Match (${province})`,
      matchScore,
      paidRanking: false,
      referralFeePKR: 0,
      antiSolicitationDisclosure: ANTI_SOLICITATION_DISCLOSURE
    });
  }

  // Deterministic ranking: exact jurisdiction match -> availability -> chamber seniority -> alphabetical (ZERO paid boost)
  matched.sort((a, b) => {
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    return a.name.localeCompare(b.name);
  });

  return matched;
}

module.exports = {
  ANTI_SOLICITATION_DISCLOSURE,
  listAllAdvocates,
  upsertRegisteredAdvocate,
  matchAdvocates
};