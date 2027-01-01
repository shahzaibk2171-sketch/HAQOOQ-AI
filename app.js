// ============================================================================
// HAQOOQ-AI Citizen Experience Controller (Hyderabad / Sindh & All Pakistan)
// ============================================================================
const SAVED_CASES_STORAGE_KEY = "haqooq_citizen_saved_cases_v1";

let currentLang = "en";
let currentCase = null;
let currentAnalysis = null;
let localPreviewFiles = [];
let sealedEvidenceList = [];
let savedHistory = [];
let deferredInstallPrompt = null;
let activeHelplineCat = "all";

let leafletMap = null;
let mapMarkersLayer = null;
let activeCityKey = "all";
let activeCategoryFilter = "all";
let allLoadedPlaces = [];
let markerRefsById = {};

const MAX_VAULT_BYTES = 4 * 1024 * 1024;
const ALLOWED_VAULT_EXT_RE = /\.(pdf|jpe?g|png|webp)$/i;

const READINESS_CHECKLISTS = {
  criminal_homicide: [
    "Hospital Medico-Legal Certificate (MLC) or emergency slip (if injured)",
    "15 / 1122 call log time & names of witnesses",
    "Copy of written application submitted to your area Police Station (SHO)"
  ],
  land_encroachment: [
    "Copy of your Sale Deed / Registry, Mutation (Intiqal), or Fard",
    "Photos showing the plot, boundary, or encroachment with dates",
    "Copy of any prior written notice or police complaint"
  ],
  civil: [
    "Original dishonoured cheque and bank return slip (if cheque issue)",
    "Copy of agreement, invoice, or payment receipts",
    "Your CNIC copy and any WhatsApp/SMS payment messages"
  ],
  family: [
    "Copy of Nikahnama and your CNIC",
    "Children's B-Form / Birth Certificates (for maintenance)",
    "School fee or monthly expense receipts"
  ],
  cyber_peca: [
    "Clear screenshots showing caller number, profile link, messages, and dates",
    "JazzCash / Easypaisa / Bank Transaction ID (TID)",
    "Reference number from your bank or 1991 FIA helpline call"
  ],
  consumer_labour: [
    "Rent agreement & rent receipts, OR job letter & unpaid salary months",
    "Purchase bill / warranty card / HESCO or Sui Gas bill copy",
    "Any written notice, WhatsApp message, or complaint number"
  ]
};

const HELPLINES_DIRECTORY = [
  { number: "1099", category: "rights", categoryLabel: "Free Legal Advice", title: "Ministry of Human Rights Legal Advice", desc: "Free legal guidance, human rights help, and citizen referrals.", hours: "24/7 Hotline", jurisdiction: "Nationwide" },
  { number: "1991", category: "cyber", categoryLabel: "Cyber & Fraud", title: "FIA / NCCIA Cyber Crime Wing", desc: "Online scams, JazzCash/bank fraud, fake profiles, and online harassment.", hours: "24/7", jurisdiction: "All Pakistan" },
  { number: "15", category: "police", categoryLabel: "Police & Rescue", title: "Police Madadgar", desc: "Emergency police help for crime, theft, threats, and FIR support.", hours: "24/7", jurisdiction: "Nationwide" },
  { number: "1122", category: "police", categoryLabel: "Police & Rescue", title: "Rescue 1122 Emergency", desc: "Emergency ambulance, fire brigade, and rescue assistance.", hours: "24/7", jurisdiction: "Provincial / Nationwide" },
  { number: "911", category: "police", categoryLabel: "Police & Rescue", title: "PEHEL-911 National Emergency", desc: "Unified national emergency helpline connecting police and rescue.", hours: "24/7", jurisdiction: "All Pakistan" },
  { number: "130", category: "police", categoryLabel: "Police & Rescue", title: "Motorway Police (NHMP)", desc: "Highway travel help, accidents, and road emergencies.", hours: "24/7", jurisdiction: "Highways & Motorways" },
  { number: "051-9106384", category: "cyber", categoryLabel: "Cyber & Fraud", title: "FIA Cyber Crime HQ", desc: "Central FIA / NCCIA inquiry and complaint follow-up desk.", hours: "Mon–Fri (9 AM–5 PM)", jurisdiction: "Nationwide" },
  { number: "0800-55055", category: "cyber", categoryLabel: "Cyber & Fraud", title: "Telecom & OTP Scam Blocking", desc: "Report scam calls and block fraudulent SIMs used in banking scams.", hours: "9 AM–9 PM (7 Days)", jurisdiction: "Nationwide" },
  { number: "021-111-727-273", category: "cyber", categoryLabel: "Cyber & Fraud", title: "State Bank Consumer Help", desc: "Help for unauthorized bank transfers and unresolved bank disputes.", hours: "Mon–Fri (9 AM–5 PM)", jurisdiction: "Nationwide" },
  { number: "1094", category: "rights", categoryLabel: "Women & Child Help", title: "Sindh Women & Legal Aid Helpline", desc: "Support and free legal help for women across Sindh.", hours: "24/7", jurisdiction: "Sindh" },
  { number: "1043", category: "rights", categoryLabel: "Women & Child Help", title: "Punjab Women Protection", desc: "Support against domestic abuse and workplace harassment.", hours: "24/7", jurisdiction: "Punjab" },
  { number: "1121", category: "rights", categoryLabel: "Women & Child Help", title: "Zainab Alert Child Protection", desc: "Immediate help for missing or at-risk children.", hours: "24/7", jurisdiction: "Nationwide" },
  { number: "1098", category: "rights", categoryLabel: "Women & Child Help", title: "Madadgaar National Helpline", desc: "Support and counseling for women and children in distress.", hours: "24/7", jurisdiction: "Nationwide" },
  { number: "1055", category: "ombudsman", categoryLabel: "Ombudsman & Grievances", title: "Wafaqi Mohtasib (Federal Ombudsman)", desc: "Free complaints against federal departments like NADRA, WAPDA, SNGPL, Passport.", hours: "Mon–Fri", jurisdiction: "Nationwide" },
  { number: "1020", category: "ombudsman", categoryLabel: "Ombudsman & Grievances", title: "Provincial Ombudsman Sindh", desc: "Complaints against Sindh provincial government offices.", hours: "Mon–Fri", jurisdiction: "Sindh" },
  { number: "0800-00100", category: "ombudsman", categoryLabel: "Ombudsman & Grievances", title: "Anti-Corruption Helpline", desc: "Report bribery or unfair demands by public officials.", hours: "Office Hours", jurisdiction: "Provincial / Nationwide" },
  { number: "1056", category: "ombudsman", categoryLabel: "Ombudsman & Grievances", title: "Federal Tax Ombudsman", desc: "Complaints about FBR tax delays or unfair notices.", hours: "Mon–Fri", jurisdiction: "Nationwide" },
  { number: "0800-00800", category: "utilities", categoryLabel: "Bills & Utilities", title: "NEPRA Electricity Complaints", desc: "Unresolved electricity overbilling and HESCO / K-Electric complaints.", hours: "Office Hours", jurisdiction: "Nationwide" },
  { number: "1199", category: "utilities", categoryLabel: "Bills & Utilities", title: "Sui Gas Emergency", desc: "Gas leaks, pipeline hazards, and SSGC / SNGPL emergencies.", hours: "24/7", jurisdiction: "Nationwide" }
];

const PAKISTAN_CITIES = {
  all: { name: "All Pakistan", lat: 30.3753, lng: 69.3451, zoom: 5 },
  hyderabad: { name: "Hyderabad", lat: 25.3885, lng: 68.3660, zoom: 13 },
  karachi: { name: "Karachi", lat: 24.8607, lng: 67.0011, zoom: 12 },
  lahore: { name: "Lahore", lat: 31.5640, lng: 74.3146, zoom: 12 },
  islamabad: { name: "Islamabad", lat: 33.7100, lng: 73.0600, zoom: 12 },
  rawalpindi: { name: "Rawalpindi", lat: 33.5840, lng: 73.0670, zoom: 13 },
  peshawar: { name: "Peshawar", lat: 34.0080, lng: 71.5450, zoom: 13 },
  quetta: { name: "Quetta", lat: 30.1950, lng: 67.0110, zoom: 13 },
  multan: { name: "Multan", lat: 30.2100, lng: 71.4700, zoom: 13 },
  faisalabad: { name: "Faisalabad", lat: 31.4220, lng: 73.0820, zoom: 13 },
  sukkur: { name: "Sukkur", lat: 27.7052, lng: 68.8574, zoom: 13 }
};

const VERIFIED_DIRECTORY = [
  { id: "dir-shc-hyd", name: "Sindh High Court (Circuit Bench Hyderabad)", type: "court", badge: "High Court Bench", city: "Hyderabad", address: "Thandi Sarak, Hyderabad", lat: 25.3885, lng: 68.3660 },
  { id: "dir-dc-hyd", name: "District & Sessions Courts Hyderabad", type: "court", badge: "District Court", city: "Hyderabad", address: "Civil Lines / Thandi Sarak, Hyderabad", lat: 25.3872, lng: 68.3645 },
  { id: "dir-fia-hyd", name: "FIA / NCCIA Cyber Crime Center Hyderabad", type: "legal", badge: "FIA / NCCIA", city: "Hyderabad", address: "Plot A-100, SITE Area, Hyderabad", lat: 25.3740, lng: 68.3780 },
  { id: "dir-sc-isb", name: "Supreme Court of Pakistan", type: "court", badge: "Apex Court", city: "Islamabad", address: "Constitution Avenue, G-5/2, Islamabad", lat: 33.7235, lng: 73.0985 },
  { id: "dir-ihc-isb", name: "Islamabad High Court (IHC)", type: "court", badge: "High Court", city: "Islamabad", address: "Constitution Avenue, G-5/2, Islamabad", lat: 33.7215, lng: 73.0965 },
  { id: "dir-dc-isb", name: "Judicial Complex / District Courts Islamabad", type: "court", badge: "District Court", city: "Islamabad", address: "Sector G-11/4, Islamabad", lat: 33.6666, lng: 72.9990 },
  { id: "dir-fia-isb", name: "FIA / NCCIA Cyber Crime HQ Islamabad", type: "legal", badge: "FIA / NCCIA", city: "Islamabad", address: "NPF Building, G-10/4, Islamabad", lat: 33.6795, lng: 73.0185 },
  { id: "dir-lhc-lhr", name: "Lahore High Court (Principal Seat)", type: "court", badge: "High Court", city: "Lahore", address: "Mall Road, Lahore", lat: 31.5640, lng: 74.3146 },
  { id: "dir-dc-lhr", name: "Aiwan-e-Adl / Sessions Courts Lahore", type: "court", badge: "District Court", city: "Lahore", address: "Lower Mall, Lahore", lat: 31.5738, lng: 74.3058 },
  { id: "dir-fia-lhr", name: "FIA / NCCIA Cyber Crime Circle Lahore", type: "legal", badge: "FIA / NCCIA", city: "Lahore", address: "8-B, Block G, Gulberg II, Lahore", lat: 31.5190, lng: 74.3510 },
  { id: "dir-shc-khi", name: "Sindh High Court (Principal Seat)", type: "court", badge: "High Court", city: "Karachi", address: "Court Road, Saddar, Karachi", lat: 24.8559, lng: 67.0206 },
  { id: "dir-cc-khi", name: "City Courts Karachi", type: "court", badge: "District Court", city: "Karachi", address: "M.A. Jinnah Road, Saddar, Karachi", lat: 24.8535, lng: 67.0075 },
  { id: "dir-fia-khi", name: "FIA / NCCIA Cyber Crime Circle Karachi", type: "legal", badge: "FIA / NCCIA", city: "Karachi", address: "Gulistan-e-Johar, Karachi", lat: 24.9180, lng: 67.1290 },
  { id: "dir-phc-pew", name: "Peshawar High Court", type: "court", badge: "High Court", city: "Peshawar", address: "Khyber Road, Peshawar", lat: 34.0068, lng: 71.5535 },
  { id: "dir-bhc-qta", name: "High Court of Balochistan", type: "court", badge: "High Court", city: "Quetta", address: "Zarghoon Road, Quetta", lat: 30.1935, lng: 67.0095 }
];

const QUICK_SCENARIOS = [
  {
    label: "Rent / Landlord",
    practiceArea: "consumer_labour",
    province: "Sindh",
    district: "Hyderabad",
    area: "Latifabad",
    opposing: "House Owner / Landlord",
    relief: "Stop illegal eviction and restore electricity/water without Rent Controller order.",
    en: "My landlord in Latifabad is threatening to throw my family out and cut off electricity/water without any court order even though we have paid our monthly rent.",
    roman_urdu: "Latifabad mein mera makan malik bina kisi court order ke bijli paani band karne aur zabardasti ghar khali karwane ki dhamki de raha hai jabke hum waqt par kiraya de rahe hain."
  },
  {
    label: "Job / Salary",
    practiceArea: "consumer_labour",
    province: "Sindh",
    district: "Hyderabad",
    area: "Auto Bhan Road",
    opposing: "Employer / Company HR",
    relief: "Immediate payment of my 3 months unpaid earned salary.",
    en: "My employer terminated me without written notice and has not paid my last 3 months of earned salary.",
    roman_urdu: "Meri company ne mujhe bina notice naukri se nikal diya aur meri pichlay 3 maheenay ki kamayi hui tankhwah rok li hai."
  },
  {
    label: "Fraud / Cyber",
    practiceArea: "cyber_peca",
    province: "Sindh",
    district: "Hyderabad",
    area: "Qasimabad",
    opposing: "Unknown Scam Caller / Fake Account",
    relief: "Freeze the fraud account, trace caller via FIA Cyber Crime (1991), and recover PKR 50,000.",
    en: "Someone called pretending to be from my bank helpline, got my OTP, and transferred Rs. 50,000 from my JazzCash / bank account.",
    roman_urdu: "Kisi ne bank helpline ka numainda ban kar call ki, OTP le kar mere JazzCash / bank account se Rs. 50,000 fraud se nikal liye."
  },
  {
    label: "Family",
    practiceArea: "family",
    province: "Sindh",
    district: "Hyderabad",
    area: "Latifabad",
    opposing: "Husband / Father",
    relief: "Monthly maintenance (naan-nafqah) for children and fair resolution through Family Court.",
    en: "Seeking monthly financial maintenance for my two school-going children and guidance on Family Court options in Sindh.",
    roman_urdu: "Mujhe apne 2 school jaane wale bachon ke mahana kharchay (naan-nafqah) aur Family Court ke options ke baare mein madad chahiye."
  },
  {
    label: "Police / FIR",
    practiceArea: "criminal_homicide",
    province: "Sindh",
    district: "Hyderabad",
    area: "Latifabad",
    opposing: "SHO Local Police Station",
    relief: "Register my FIR immediately and ensure family safety.",
    en: "My motorcycle was snatched at gunpoint and the suspects are threatening us, while the local police station is delaying registering my FIR.",
    roman_urdu: "Meri motorcycle gunpoint par cheen li gayi aur mulziman dhamki de rahe hain, jabke ilaqay ka thana meri FIR darj karne mein takheer kar raha hai."
  },
  {
    label: "Consumer Bill",
    practiceArea: "consumer_labour",
    province: "Sindh",
    district: "Hyderabad",
    area: "Hirabad",
    opposing: "Electricity / Utility / Shop",
    relief: "Correct unfair overbilling / replace defective appliance under Sindh Consumer Protection Act 2014.",
    en: "I received an inflated electricity detection bill / bought a defective refrigerator under warranty and the office/shop is refusing to fix it.",
    roman_urdu: "Mujhe ghalat detection bijli ka bill bheja gaya hai / warranty mein kharab fridge dukandar theek ya wapas nahi kar raha."
  }
];

// ============================================================================
// Utilities, Language Toggle & Tab Switcher
// ============================================================================
function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function maskSensitivePii(text) {
  let out = String(text || "");
  out = out.replace(/\b\d{5}[-\s]?\d{7}[-\s]?\d\b/g, "XXXXX-XXXXXXX-X");
  out = out.replace(/(?:\+92|0092|0)3\d{2}[-\s]?\d{7}\b/g, "03XX-XXXXXXX");
  out = out.replace(/\b(?:\+92|0)[2-9]\d{1,2}[-\s]?\d{6,8}\b/g, "[PHONE-MASKED]");
  out = out.replace(/\bPK\d{2}[A-Z0-9]{10,24}\b/gi, "PK**-REDACTED-IBAN");
  out = out.replace(/\b\d{11,16}\b/g, "XXXX-XXXX-MASKED");
  return out;
}

function showAlert(message, type = "info", extraHtml = "") {
  const banner = document.getElementById("alertBanner");
  const box = document.getElementById("alertBox");
  box.className = type === "info" ? "alert-box info" : "alert-box";
  box.innerHTML = `
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
      <span>${escapeHtml(message)}</span>
      ${extraHtml}
    </div>
    <button type="button" onclick="hideAlert()" style="border:none;background:transparent;font-size:18px;cursor:pointer;">&times;</button>
  `;
  banner.classList.remove("hidden");
}

function hideAlert() {
  document.getElementById("alertBanner")?.classList.add("hidden");
}

function setFieldError(id, msg) {
  const el = document.getElementById(id);
  if (!el) return;
  if (msg) {
    el.textContent = msg;
    el.classList.remove("hidden");
  } else {
    el.textContent = "";
    el.classList.add("hidden");
  }
}

function clearFieldError(id) {
  setFieldError(id, "");
}

function switchCitizenTab(tab) {
  const isSaved = tab === "saved";
  document.getElementById("tabNewSituationBtn")?.classList.toggle("active", !isSaved);
  document.getElementById("tabSavedCasesBtn")?.classList.toggle("active", isSaved);
  document.getElementById("citizenIntakePanel")?.classList.toggle("hidden", isSaved);
  document.getElementById("citizenSavedPanel")?.classList.toggle("hidden", !isSaved);
  if (isSaved) renderSavedCasesPanel();
}

function setLanguage(lang) {
  currentLang = lang === "roman_urdu" ? "roman_urdu" : "en";
  document.getElementById("langEnBtn")?.classList.toggle("active", currentLang === "en");
  document.getElementById("langUrBtn")?.classList.toggle("active", currentLang === "roman_urdu");

  const isUr = currentLang === "roman_urdu";
  document.getElementById("heroTitle").textContent = isUr
    ? "Apna Masla Samjhein aur Tayyar Darkhwast Hasil Karein"
    : "Simple Legal Help & Ready Complaint in One Step";
  document.getElementById("heroSubtitle").textContent = isUr
    ? "Aam Roman Urdu ya English mein batayein ke kya hua. Hum asaan alfaz mein qanoon samjhayenge aur aap ki Complaint PDF aur Gmail draft khud tayyar kar denge."
    : "Tell us what happened in everyday English or Roman Urdu. Get a clear explanation, a ready-to-download Complaint PDF, a pre-filled Gmail draft, and direct Call Now numbers.";
  document.getElementById("narrativeLabel").innerHTML = isUr
    ? `Apne alfaz mein batayein ke kya hua <span class="req">*</span>`
    : `Tell us what happened in plain words <span class="req">*</span>`;
  document.getElementById("analyzeBtnText").textContent = isUr
    ? "Masla Samjhein aur PDF Tayyar Karein"
    : "Explain My Situation & Prepare PDF";

  document.getElementById("lblNextSummary").textContent = isUr ? "Aagay Kya Karna Hai (Asaan Alfaz Mein)" : "What To Do Next (Plain Summary)";
  document.getElementById("lblBailStatus").textContent = isUr ? "Zamanat (Bail Status)" : "Bail Status";
  document.getElementById("lblRelevantOffice").textContent = isUr ? "Mutalliqa Daftar / Adalat" : "Relevant Office / Court";
  document.getElementById("lblPenaltyRelief").textContent = isUr ? "Mumkina Saza / Jurmana / Madad" : "Expected Penalty / Punishment / Relief";
  document.getElementById("lblLawsTitle").textContent = isUr ? "Laagu Hone Wale Qawaneen aur Dafaat" : "Applicable Law & Sections";
  document.getElementById("lblCallNowTitle").textContent = isUr ? "Abhi Madad Ke Liye Call Karein" : "Call Now for Immediate Help";
  document.getElementById("lblPdfTitle").textContent = isUr ? "Aap Ki Tayyar Complaint PDF" : "Your Ready Complaint PDF";
  document.getElementById("lblGmailTitle").textContent = isUr ? "Gmail Mein Kholein ya Copy Karein" : "Open in Gmail or Copy";
  document.getElementById("lblChecklistTitle").textContent = isUr ? "Aagay Ke Marhala-war Qadam" : "Step-by-Step Next Actions";

  renderScenarioChips();
}

function renderScenarioChips() {
  document.getElementById("chipsContainer").innerHTML = QUICK_SCENARIOS.map(
    (item, idx) => `<button type="button" class="chip-btn" data-idx="${idx}" onclick="selectScenario(Number(this.dataset.idx))">${escapeHtml(item.label)}</button>`
  ).join("");
}

function selectScenario(idx) {
  const item = QUICK_SCENARIOS[idx];
  if (!item) return;
  switchCitizenTab("intake");
  document.getElementById("intakeProvince").value = item.province;
  document.getElementById("intakeDistrict").value = item.district;
  document.getElementById("intakeArea").value = item.area;
  document.getElementById("opposingPartyInput").value = item.opposing;
  document.getElementById("intakeReliefInput").value = item.relief;
  document.getElementById("intakePracticeArea").value = item.practiceArea;
  document.getElementById("issueInput").value = currentLang === "roman_urdu" ? item.roman_urdu : item.en;
  clearFieldError("errDistrict");
  clearFieldError("errNarrative");
  syncForumTagPreview();
  document.getElementById("issueInput").focus();
}

function syncForumTagPreview() {
  const prov = document.getElementById("intakeProvince").value.trim();
  const dist = document.getElementById("intakeDistrict").value.trim() || "District";
  const area = document.getElementById("intakeArea").value.trim();
  document.getElementById("liveForumTag").textContent = [area, dist, prov].filter(Boolean).join(", ");
}

function updateDynamicCallNowButtons(practiceArea) {
  const headerLink = document.getElementById("headerCallNowLink");
  const primaryBtn = document.getElementById("primaryCallNowBtn");
  const map = {
    cyber_peca: { num: "1991", label: "📞 Call Now: FIA Cyber (1991)" },
    criminal_homicide: { num: "15", label: "📞 Call Now: Police (15)" },
    family: { num: "1094", label: "📞 Call Now: Sindh Women Aid (1094)" }
  };
  const chosen = map[practiceArea] || { num: "1099", label: "📞 Call Now: Free Legal Aid (1099)" };
  if (headerLink) {
    headerLink.href = `tel:${chosen.num}`;
    headerLink.innerHTML = `<span>📞 Call Now (${chosen.num})</span>`;
  }
  if (primaryBtn) {
    primaryBtn.href = `tel:${chosen.num}`;
    primaryBtn.textContent = chosen.label;
  }
}

// ============================================================================
// Situation Submission -> Situation Analysis + Complaint PDF + Gmail Draft
// ============================================================================
async function analyzeIssue() {
  hideAlert();
  clearFieldError("errDistrict");
  clearFieldError("errIncidentDate");
  clearFieldError("errNarrative");

  const province = document.getElementById("intakeProvince").value.trim();
  const district = document.getElementById("intakeDistrict").value.trim();
  const area = document.getElementById("intakeArea").value.trim();
  const practiceArea = document.getElementById("intakePracticeArea").value;
  const incidentDate = document.getElementById("intakeIncidentDate").value;
  const narrative = document.getElementById("issueInput").value.trim();
  const relief = document.getElementById("intakeReliefInput").value.trim();
  const opposing = document.getElementById("opposingPartyInput").value.trim();

  let hasErr = false;
  if (!district) {
    setFieldError("errDistrict", "Please enter your City / District.");
    hasErr = true;
  }
  if (!incidentDate) {
    setFieldError("errIncidentDate", "Please select when it happened.");
    hasErr = true;
  }
  if (narrative.length < 10) {
    setFieldError("errNarrative", "Please write at least a sentence about what happened.");
    hasErr = true;
  }
  if (hasErr) return;

  const btn = document.getElementById("analyzeBtn");
  const icon = document.getElementById("analyzeIcon");
  const spinner = document.getElementById("analyzeSpinner");
  const loading = document.getElementById("loadingSection");
  const resultsEl = document.getElementById("resultsSection");

  btn.disabled = true;
  icon.classList.add("hidden");
  spinner.classList.remove("hidden");
  loading.classList.remove("hidden");
  document.getElementById("preSubmitState").classList.add("hidden");
  resultsEl.classList.add("hidden");

  const contextParts = [narrative];
  if (opposing) contextParts.push(`Other Person / Office Involved: ${opposing}`);
  if (relief) contextParts.push(`Outcome / Relief Wanted: ${relief}`);
  const enrichedNarrative = contextParts.join("\n\n").slice(0, 3950);

  try {
    const response = await fetch("/api/legal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        province,
        district,
        city: district,
        tehsilOrArea: area,
        practiceArea,
        incidentDate,
        narrative: enrichedNarrative,
        attachments: localPreviewFiles.map((f) => ({
          fileName: f.fileName,
          mimeType: f.mimeType,
          sizeBytes: f.sizeBytes,
          sha256: f.sha256,
          documentType: f.documentType,
          uploadedAt: f.uploadedAt
        })),
        language: currentLang,
        persistCase: true
      })
    });

    const raw = await response.text();
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error(`Unexpected response (HTTP ${response.status}).`);
    }

    if (!response.ok) {
      throw new Error(parsed?.error || "Could not connect to the assistant right now.");
    }

    currentAnalysis = parsed;
    currentCase = parsed.caseRecord || {
      caseId: parsed.caseId || `CASE-${Date.now().toString(36).toUpperCase()}`,
      createdAt: new Date().toISOString(),
      jurisdiction: { province, district, tehsilOrArea: area },
      practiceArea,
      incidentDate,
      narrative,
      consentGiven: false,
      auditLog: []
    };
    sealedEvidenceList = [];
    renderWorkspaceResults(parsed);
    await loadRecommendedAdvocates({ province, district, tehsilOrArea: area, practiceArea });

    const cityKey = district.toLowerCase();
    if (PAKISTAN_CITIES[cityKey]) jumpToCity(cityKey);

    resultsEl.classList.remove("hidden");
    resultsEl.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) {
    showAlert(
      err?.message || "Connection issue while preparing your analysis.",
      "warn",
      `<button type="button" class="btn btn-navy" style="padding:4px 10px;font-size:11.5px;" onclick="analyzeIssue()">Try Again</button>
       <button type="button" class="btn btn-secondary" style="padding:4px 10px;font-size:11.5px;" onclick="buildOfflineCitizenDraft()">Prepare Offline Draft</button>`
    );
  } finally {
    btn.disabled = false;
    icon.classList.remove("hidden");
    spinner.classList.add("hidden");
    loading.classList.add("hidden");
  }
}

function buildOfflineCitizenDraft() {
  hideAlert();
  const province = document.getElementById("intakeProvince").value.trim();
  const district = document.getElementById("intakeDistrict").value.trim();
  const area = document.getElementById("intakeArea").value.trim();
  const practiceArea = document.getElementById("intakePracticeArea").value;
  const incidentDate = document.getElementById("intakeIncidentDate").value;
  const narrative = document.getElementById("issueInput").value.trim();
  const opposing = document.getElementById("opposingPartyInput").value.trim() || "the concerned party";

  const fallbackCaseId = `OFFLINE-${Date.now().toString(36).toUpperCase()}`;
  const offlineData = {
    issue_summary: `Your matter in ${area ? `${area}, ` : ""}${district} involves ${opposing}. Download your Complaint PDF below or call 1099 / 1991 for immediate guidance.`,
    applicable_laws: [],
    penalty_and_bail: {
      bail_status: practiceArea === "criminal_homicide" ? "Non-Bailable" : "Civil / Not Applicable",
      punishment: "Depends on the exact section applied once your documents are reviewed.",
      fine: "As decided by the local court or office.",
      details: "Offline mode active — reconnect to view detailed Pakistani law sections."
    },
    recommended_forum: `${area ? `${area}, ` : ""}${district} Local Court / Police Station / Relevant Office`,
    step_by_step_action: [
      "Download or print your Complaint PDF below.",
      "Keep copies of your CNIC, bills, receipts, or messages ready.",
      "Call 1099 or visit the nearest office shown on the map."
    ],
    draft_application: ""
  };

  currentAnalysis = offlineData;
  currentCase = {
    caseId: fallbackCaseId,
    createdAt: new Date().toISOString(),
    jurisdiction: { province, district, tehsilOrArea: area },
    practiceArea,
    incidentDate,
    narrative,
    consentGiven: false,
    auditLog: []
  };

  renderWorkspaceResults(offlineData);
  document.getElementById("preSubmitState").classList.add("hidden");
  document.getElementById("resultsSection").classList.remove("hidden");
}

function renderWorkspaceResults(data) {
  const prov = document.getElementById("intakeProvince").value.trim();
  const dist = document.getElementById("intakeDistrict").value.trim();
  const area = document.getElementById("intakeArea").value.trim();
  const practiceArea = document.getElementById("intakePracticeArea").value;
  const locText = [area, dist, prov].filter(Boolean).join(", ");

  updateDynamicCallNowButtons(practiceArea);

  document.getElementById("resCaseIdBadge").textContent = `Ref: ${currentCase?.caseId || "SAVED"}`;
  document.getElementById("resForumRouteTag").textContent = locText;
  document.getElementById("resSummary").textContent = data.issue_summary || "Your Situation Summary";

  const firstSteps = (Array.isArray(data.step_by_step_action) ? data.step_by_step_action : [])
    .slice(0, 2)
    .map((s) => String(s).replace(/^\d+[\.\)\-]\s*/, ""))
    .join(" ");
  const forum = String(data.recommended_forum || `${dist} Local Court / Police Station`);
  document.getElementById("laSummary").textContent =
    `${data.issue_summary || ""} Nearest office: ${forum}.${firstSteps ? ` Next: ${firstSteps}` : ""}`.trim();

  const pb = data.penalty_and_bail;
  const bailHost = document.getElementById("laBailStatus");
  const penaltyHost = document.getElementById("laPenaltyRelief");

  if (pb && typeof pb === "object") {
    const bailText = pb.bail_status || "Not Applicable";
    const isNonBailable = /non[-\s]?bailable/i.test(bailText);
    const isBailable = !isNonBailable && /bailable/i.test(bailText);
    const bailCls = isNonBailable ? "crimson-badge" : isBailable ? "emerald-badge" : "navy-code-badge";
    bailHost.innerHTML = `<span class="${bailCls}">${escapeHtml(bailText)}</span>`;
    penaltyHost.innerHTML = `
      ${pb.punishment ? `<div><strong>Penalty / Relief:</strong> ${escapeHtml(pb.punishment)}</div>` : ""}
      ${pb.fine ? `<div><strong>Fine / Compensation:</strong> ${escapeHtml(pb.fine)}</div>` : ""}
      ${pb.details ? `<div>${escapeHtml(pb.details)}</div>` : ""}
    `;
  } else {
    const rawPb = String(pb || "Civil / Not Applicable");
    const isNonBailable = /non[-\s]?bailable/i.test(rawPb);
    const isBailable = !isNonBailable && /bailable/i.test(rawPb);
    const bailLabel = isNonBailable ? "Non-Bailable" : isBailable ? "Bailable" : "Not Applicable";
    bailHost.innerHTML = `<span class="${isNonBailable ? "crimson-badge" : isBailable ? "emerald-badge" : "navy-code-badge"}">${bailLabel}</span>`;
    penaltyHost.textContent = rawPb;
  }

  document.getElementById("laForum").innerHTML = `
    <strong>${escapeHtml(forum)}</strong>
    <div style="margin-top:6px;">
      <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${forum}, ${locText}, Pakistan`)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary" style="padding:4px 10px;font-size:11.5px;">
        Open in Google Maps &rarr;
      </a>
    </div>
  `;

  const laws = Array.isArray(data.applicable_laws) ? data.applicable_laws : [];
  document.getElementById("resLaws").innerHTML = laws.length
    ? laws.map((l) => `
      <div class="law-item">
        <span class="navy-code-badge">${escapeHtml(l?.code || "Pakistani Law")}</span>
        <h4>${escapeHtml(l?.title || "")}</h4>
        <p>${escapeHtml(l?.explanation || "")}</p>
      </div>`).join("")
    : `<div class="empty-state"><h4>Offline Mode</h4><p>Reconnect to view detailed Pakistani &amp; Sindh law sections.</p></div>`;

  refreshAutoOutputs();

  const steps = Array.isArray(data.step_by_step_action) ? data.step_by_step_action : [];
  document.getElementById("resSteps").innerHTML = steps.map((s, idx) => `
    <li class="step-item">
      <input type="checkbox" id="act-chk-${idx}" class="step-check" />
      <label for="act-chk-${idx}" style="cursor:pointer;"><strong>Step ${idx + 1}:</strong> ${escapeHtml(String(s).replace(/^\d+[\.\)\-]\s*/, ""))}</label>
    </li>
  `).join("");

  const docChecklist = READINESS_CHECKLISTS[practiceArea] || READINESS_CHECKLISTS.civil;
  document.getElementById("docReadinessChecklist").innerHTML = docChecklist.map((docItem, idx) => `
    <li class="step-item">
      <input type="checkbox" id="doc-chk-${idx}" class="step-check" />
      <label for="doc-chk-${idx}" style="cursor:pointer;">${escapeHtml(docItem)}</label>
    </li>
  `).join("");

  renderLocalHashPreviews();
  renderSealedEvidenceList();
  renderConsentPanel();
}

// ============================================================================
// Auto-Written Situation-Based Complaint PDF & Ready Gmail Draft
// ============================================================================
function buildSituationComplaintText() {
  const aiDraft = currentAnalysis?.draft_application || currentCase?.analysis?.draft_application || "";
  const prov = document.getElementById("intakeProvince").value.trim();
  const dist = document.getElementById("intakeDistrict").value.trim();
  const area = document.getElementById("intakeArea").value.trim();
  const loc = [area, dist, prov].filter(Boolean).join(", ");
  const incDate = document.getElementById("intakeIncidentDate").value;
  const narrative = document.getElementById("issueInput").value.trim();
  const relief = document.getElementById("intakeReliefInput").value.trim();
  const opposing = document.getElementById("opposingPartyInput").value.trim();
  const name = document.getElementById("applicantName").value.trim() || "Concerned Citizen";
  const phone = document.getElementById("applicantPhone").value.trim() || "Not provided";
  const cnic = document.getElementById("applicantCnic").value.trim() || "On request";
  const forum = currentAnalysis?.recommended_forum || `The Concerned Officer / Court, ${loc}`;
  const todayFormatted = new Date().toLocaleDateString("en-PK", { day: "2-digit", month: "long", year: "numeric" });

  if (aiDraft && aiDraft.trim().length > 40) {
    let text = aiDraft
      .replace(/\[Your Name\]/gi, name)
      .replace(/\[Father'?s\/Husband'?s Name\]/gi, "—")
      .replace(/\[CNIC(?:\s*Number)?\]/gi, cnic)
      .replace(/\[(?:Phone|Contact|Mobile)(?:\s*Number)?\]/gi, phone)
      .replace(/\[(?:City|Address|Court)\]/gi, loc)
      .replace(/\[Date\]/gi, todayFormatted);

    if (opposing && !text.toLowerCase().includes(opposing.toLowerCase())) {
      text += `\n\nConcerned Person / Office: ${opposing}`;
    }
    if (relief && !text.toLowerCase().includes(relief.toLowerCase())) {
      text += `\n\nRequested Relief:\n${relief}`;
    }
    return text;
  }

  return [
    "To,",
    forum,
    loc,
    "",
    `Subject: Complaint / Request for Assistance (Ref: ${currentCase?.caseId || "CITIZEN"})`,
    "",
    "Respected Sir/Madam,",
    "",
    `I, ${name}, resident of ${loc}, respectfully share the following matter dated ${incDate}:`,
    "",
    narrative,
    opposing ? `\nConcerned Person / Office: ${opposing}` : "",
    relief ? `\nHelp / Outcome Requested:\n${relief}` : "",
    "",
    "I kindly request your prompt help in accordance with Pakistani law.",
    "",
    "Thank you.",
    `Sincerely,\n${name}\nPhone: ${phone} | CNIC: ${cnic}`
  ].filter((line) => line !== "").join("\n");
}

function refreshAutoOutputs() {
  if (!currentCase) return;
  const redact = Boolean(document.getElementById("piiRedactToggle")?.checked);
  const prov = document.getElementById("intakeProvince").value.trim();
  const dist = document.getElementById("intakeDistrict").value.trim();
  const area = document.getElementById("intakeArea").value.trim();
  const loc = [area, dist, prov].filter(Boolean).join(", ");
  const name = document.getElementById("applicantName").value.trim() || "Concerned Citizen";
  const phone = document.getElementById("applicantPhone").value.trim() || "Not provided";
  const cnic = document.getElementById("applicantCnic").value.trim() || "On request";
  const todayFormatted = new Date().toLocaleDateString("en-PK", { day: "2-digit", month: "long", year: "numeric" });

  let complaintText = buildSituationComplaintText();
  let dispPhone = phone;
  let dispCnic = cnic;
  if (redact) {
    complaintText = maskSensitivePii(complaintText);
    dispPhone = phone === "Not provided" ? phone : maskSensitivePii(phone);
    dispCnic = cnic === "On request" ? cnic : maskSensitivePii(cnic);
  }

  document.getElementById("paperRefId").textContent = currentCase.caseId || "SAVED";
  document.getElementById("paperApplicantCity").textContent = loc;
  document.getElementById("paperDate").textContent = todayFormatted;
  document.getElementById("paperBody").textContent = complaintText;
  document.getElementById("paperApplicantName").textContent = name;
  document.getElementById("paperApplicantPhone").textContent = dispPhone;
  document.getElementById("paperApplicantCnic").textContent = dispCnic;

  const subject = `Complaint / Assistance Request [Ref: ${currentCase.caseId}] — ${loc}`;
  const gmailBody = `${complaintText}\n\n---\nCase Reference: ${currentCase.caseId}\nSubmitted by: ${name} | Phone: ${dispPhone}`;

  document.getElementById("emailSubjectDisplay").textContent = subject;
  document.getElementById("emailBodyDisplay").textContent = gmailBody;

  const trimmedBody = gmailBody.slice(0, 1750);
  document.getElementById("gmailComposeLink").href =
    `https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(trimmedBody)}`;
  document.getElementById("mailtoPrefillLink").href =
    `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(trimmedBody)}`;
}

async function copyEmailDraft() {
  const subj = document.getElementById("emailSubjectDisplay").textContent;
  const body = document.getElementById("emailBodyDisplay").textContent;
  try {
    await navigator.clipboard.writeText(`Subject: ${subj}\n\n${body}`);
    const lbl = document.getElementById("copyEmailBtnText");
    lbl.textContent = "Copied!";
    setTimeout(() => { lbl.textContent = "Copy Gmail Draft"; }, 1800);
  } catch {
    showAlert("Select the email text above and copy manually.", "info");
  }
}

async function copySimpleSummary() {
  if (!currentCase) return;
  const summary = document.getElementById("laSummary").textContent;
  const bail = document.getElementById("laBailStatus").innerText.trim();
  const forum = document.getElementById("laForum").innerText.trim();
  const text = `HaqooqAI Summary (Ref: ${currentCase.caseId})\n\n${summary}\nBail Status: ${bail}\nOffice: ${forum}`;
  try {
    await navigator.clipboard.writeText(text);
    const lbl = document.getElementById("copySummaryBtnText");
    lbl.textContent = "Copied!";
    setTimeout(() => { lbl.textContent = "Copy Summary"; }, 1800);
  } catch {
    showAlert("Reference ID: " + currentCase.caseId, "info");
  }
}

async function downloadOfficialPDF() {
  const paper = document.getElementById("applicationPaper");
  if (!paper || typeof html2pdf === "undefined") {
    showAlert("PDF exporter is still loading. Please tap Print -> Save as PDF.", "info");
    return;
  }
  const btn = document.getElementById("downloadPdfBtn");
  const btnText = document.getElementById("downloadPdfBtnText");
  btn.disabled = true;
  btnText.textContent = "Preparing PDF...";
  try {
    await html2pdf().set({
      margin: [12, 12, 12, 12],
      filename: `${currentCase?.caseId || "HaqooqAI"}-Complaint.pdf`,
      image: { type: "jpeg", quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff" },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait" }
    }).from(paper).save();
  } catch {
    showAlert("Please tap Print -> Save as PDF.", "info");
  } finally {
    btn.disabled = false;
    btnText.textContent = "Download Complaint PDF";
  }
}

function shareWhatsApp() {
  if (!currentCase) return;
  const summary = document.getElementById("laSummary").textContent;
  const raw = `*HaqooqAI Case Ref: ${currentCase.caseId}*\n\n${summary}`;
  const msg = document.getElementById("piiRedactToggle")?.checked ? maskSensitivePii(raw) : raw;
  window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank", "noopener,noreferrer");
}

// ============================================================================
// Local Saved Cases / Quick History Tab
// ============================================================================
function loadSavedHistory() {
  try {
    const raw = localStorage.getItem(SAVED_CASES_STORAGE_KEY);
    savedHistory = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(savedHistory)) savedHistory = [];
  } catch {
    savedHistory = [];
  }
  const badge = document.getElementById("savedCasesCount");
  if (badge) badge.textContent = savedHistory.length;
}

function saveCurrentToHistory() {
  if (!currentCase || !currentAnalysis) return;
  loadSavedHistory();
  const entry = {
    caseId: currentCase.caseId,
    savedAt: new Date().toISOString(),
    province: document.getElementById("intakeProvince").value.trim(),
    district: document.getElementById("intakeDistrict").value.trim(),
    area: document.getElementById("intakeArea").value.trim(),
    practiceArea: document.getElementById("intakePracticeArea").value,
    incidentDate: document.getElementById("intakeIncidentDate").value,
    narrative: document.getElementById("issueInput").value.trim(),
    opposing: document.getElementById("opposingPartyInput").value.trim(),
    relief: document.getElementById("intakeReliefInput").value.trim(),
    analysis: currentAnalysis,
    caseRecord: currentCase
  };
  savedHistory = [entry, ...savedHistory.filter((item) => item.caseId !== entry.caseId)].slice(0, 25);
  try {
    localStorage.setItem(SAVED_CASES_STORAGE_KEY, JSON.stringify(savedHistory));
  } catch { /* quota fallback */ }
  loadSavedHistory();
  const lbl = document.getElementById("saveLocalBtnText");
  if (lbl) {
    lbl.textContent = "Saved!";
    setTimeout(() => { lbl.textContent = "Save Case"; }, 1800);
  }
}

function renderSavedCasesPanel() {
  loadSavedHistory();
  const host = document.getElementById("savedCasesList");
  if (!host) return;
  if (!savedHistory.length) {
    host.innerHTML = `
      <div class="empty-state">
        <h4>No Saved Cases Yet</h4>
        <p>Describe your situation first, then tap <strong>Save Case</strong> to keep a quick copy here.</p>
        <button type="button" class="btn btn-emerald" onclick="switchCitizenTab('intake')">Describe a Situation</button>
      </div>`;
    return;
  }

  host.innerHTML = savedHistory.map((item) => `
    <div class="audit-row" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:12px;">
      <div>
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:4px;">
          <span class="ref-badge">${escapeHtml(item.caseId)}</span>
          <span class="muted-xs">${escapeHtml(new Date(item.savedAt).toLocaleDateString("en-PK"))}</span>
        </div>
        <strong style="color:var(--navy);font-size:13.5px;">${escapeHtml(item.analysis?.issue_summary || item.practiceArea)}</strong>
        <div class="muted-xs">${escapeHtml([item.area, item.district, item.province].filter(Boolean).join(", "))}</div>
      </div>
      <div style="display:flex;gap:8px;">
        <button type="button" class="btn btn-navy" data-case-id="${escapeHtml(item.caseId)}" onclick="restoreSavedCase(this.dataset.caseId)">Open</button>
        <button type="button" class="btn btn-secondary" data-case-id="${escapeHtml(item.caseId)}" onclick="removeSavedCase(this.dataset.caseId)">Remove</button>
      </div>
    </div>
  `).join("");
}

function restoreSavedCase(caseId) {
  const item = savedHistory.find((s) => s.caseId === caseId);
  if (!item) return;
  document.getElementById("intakeProvince").value = item.province || "Sindh";
  document.getElementById("intakeDistrict").value = item.district || "Hyderabad";
  document.getElementById("intakeArea").value = item.area || "";
  document.getElementById("intakePracticeArea").value = item.practiceArea || "civil";
  document.getElementById("intakeIncidentDate").value = item.incidentDate || new Date().toISOString().split("T")[0];
  document.getElementById("issueInput").value = item.narrative || "";
  document.getElementById("opposingPartyInput").value = item.opposing || "";
  document.getElementById("intakeReliefInput").value = item.relief || "";
  syncForumTagPreview();

  currentAnalysis = item.analysis;
  currentCase = item.caseRecord || { caseId: item.caseId };
  switchCitizenTab("intake");
  renderWorkspaceResults(item.analysis);
  document.getElementById("preSubmitState").classList.add("hidden");
  document.getElementById("resultsSection").classList.remove("hidden");
  document.getElementById("resultsSection").scrollIntoView({ behavior: "smooth", block: "start" });
}

function removeSavedCase(caseId) {
  savedHistory = savedHistory.filter((s) => s.caseId !== caseId);
  try {
    localStorage.setItem(SAVED_CASES_STORAGE_KEY, JSON.stringify(savedHistory));
  } catch { /* ignore */ }
  loadSavedHistory();
  renderSavedCasesPanel();
}

// ============================================================================
// Optional Document Check & SHA-256 Receipt Fingerprint
// ============================================================================
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || "");
      const idx = raw.indexOf(",");
      resolve(idx >= 0 ? raw.slice(idx + 1) : raw);
    };
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(file);
  });
}

async function handleVaultFilesPreview(event) {
  clearFieldError("errVaultFile");
  const files = Array.from(event.target.files || []).slice(0, 10);
  const preview = [];
  const docType = document.getElementById("intakePracticeArea").value === "land_encroachment" ? "title_fard_or_evidence" : "supporting_evidence";

  for (const file of files) {
    if (!ALLOWED_VAULT_EXT_RE.test(file.name)) {
      setFieldError("errVaultFile", `Please choose PDF, JPG, PNG, or WEBP files only (${file.name} skipped).`);
      continue;
    }
    if (file.size === 0 || file.size > MAX_VAULT_BYTES) {
      setFieldError("errVaultFile", `File '${file.name}' must be under 4 MB.`);
      continue;
    }
    let sha256 = "";
    try {
      const buf = await file.arrayBuffer();
      const digest = await crypto.subtle.digest("SHA-256", buf);
      sha256 = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
    } catch { sha256 = "unavailable"; }
    preview.push({ file, fileName: file.name, mimeType: file.type || "application/octet-stream", sizeBytes: file.size, sha256, documentType: docType, uploadedAt: new Date().toISOString() });
  }
  localPreviewFiles = preview;
  renderLocalHashPreviews();
}

function renderLocalHashPreviews() {
  const host = document.getElementById("localHashPreviewList");
  if (!host) return;
  if (!localPreviewFiles.length) {
    host.innerHTML = `<p class="muted-xs" style="margin:0;">Optional: choose a photo or PDF above to generate its check code on your device.</p>`;
    return;
  }
  host.innerHTML = localPreviewFiles.map((f) => `
    <div class="audit-row">
      <strong>${escapeHtml(f.fileName)}</strong> (${(f.sizeBytes / 1024).toFixed(1)} KB)<br/>
      SHA-256: <code class="mono-code">${escapeHtml(f.sha256)}</code>
    </div>
  `).join("");
}

async function uploadSelectedToVault() {
  clearFieldError("errVaultFile");
  if (!currentCase?.caseId || String(currentCase.caseId).startsWith("OFFLINE-")) {
    setFieldError("errVaultFile", "Saving to your case requires an online Case Reference.");
    return;
  }
  if (!localPreviewFiles.length) {
    setFieldError("errVaultFile", "Choose a PDF or photo file first.");
    return;
  }

  for (const item of localPreviewFiles) {
    try {
      const contentBase64 = await fileToBase64(item.file);
      const resp = await fetch("/api/evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caseId: currentCase.caseId, fileName: item.fileName, mimeType: item.mimeType,
          contentBase64, documentType: item.documentType, consentToken: currentCase.consentToken || undefined
        })
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Could not save fingerprint.");
      sealedEvidenceList.unshift(data.evidence);
    } catch (err) {
      setFieldError("errVaultFile", err?.message || `Could not save ${item.fileName}.`);
    }
  }
  localPreviewFiles = [];
  document.getElementById("vaultFileUploadInput").value = "";
  renderLocalHashPreviews();
  renderSealedEvidenceList();
}

async function verifySealedEvidence(btnEl) {
  const evidenceId = btnEl?.dataset?.evidenceId;
  const file = document.getElementById(`verify-file-${evidenceId}`)?.files?.[0];
  const outEl = document.getElementById(`verify-res-${evidenceId}`);
  if (!file) return (outEl.textContent = "Choose a file first.");
  try {
    const contentBase64 = await fileToBase64(file);
    const resp = await fetch("/api/evidence/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caseId: currentCase.caseId, evidenceId, fileName: file.name, mimeType: file.type,
        contentBase64, consentToken: currentCase.consentToken || undefined
      })
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || "Verification failed.");
    outEl.innerHTML = data.verified ? `<span class="emerald-badge">MATCH</span>` : `<span class="crimson-badge">CHANGED</span>`;
  } catch (err) { outEl.textContent = err?.message || "Verification failed."; }
}

function renderSealedEvidenceList() {
  const host = document.getElementById("sealedEvidenceList");
  if (!host) return;
  host.innerHTML = sealedEvidenceList.map((e) => `
    <div class="audit-row">
      <div style="display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;">
        <strong>Saved: ${escapeHtml(e.fileName)} (v${escapeHtml(e.version)})</strong>
        <span class="emerald-badge">${escapeHtml(e.evidenceId)}</span>
      </div>
      <div style="margin-top:4px;">SHA-256: <code class="mono-code">${escapeHtml(e.sha256)}</code></div>
      <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
        <input id="verify-file-${escapeHtml(e.evidenceId)}" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" style="font-size:11px;" />
        <button type="button" class="btn btn-secondary" data-evidence-id="${escapeHtml(e.evidenceId)}" style="padding:4px 10px;font-size:11px;" onclick="verifySealedEvidence(this)">Check Integrity</button>
        <span id="verify-res-${escapeHtml(e.evidenceId)}" style="font-size:11.5px;"></span>
      </div>
    </div>
  `).join("");
}

// ============================================================================
// Legal Aid / Bar Association Directory Cards (Address/Copy + Call Now) & Sharing
// ============================================================================
async function copyAdvocateCardInfo(btnEl) {
  if (!btnEl) return;
  const name = btnEl.dataset.name || "";
  const barId = btnEl.dataset.barId || "";
  const address = btnEl.dataset.address || "";
  const phone = btnEl.dataset.phone || "";
  const text = [
    name,
    barId ? `Bar ID: ${barId}` : "",
    address ? `Address: ${address}` : "",
    phone ? `Phone: ${phone}` : ""
  ].filter(Boolean).join("\n");

  try {
    await navigator.clipboard.writeText(text);
    const prev = btnEl.textContent;
    btnEl.textContent = "Copied!";
    setTimeout(() => { btnEl.textContent = prev; }, 1800);
  } catch {
    showAlert(address || name, "info");
  }
}

async function loadRecommendedAdvocates({ province, district, tehsilOrArea, practiceArea }) {
  const listEl = document.getElementById("advocatesList");
  listEl.innerHTML = `<p class="muted-xs">Checking local legal aid &amp; available advocates for ${escapeHtml(district)}, ${escapeHtml(province)}...</p>`;

  try {
    const params = new URLSearchParams({ province, district, tehsilOrArea, practiceArea });
    const resp = await fetch(`/api/advocates?${params.toString()}`, { cache: "no-store" });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || "Failed to load advocates.");

    const advocates = Array.isArray(data.advocates) ? data.advocates : [];
    if (!advocates.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <h4>No Advocates Marked Available in ${escapeHtml(district)} Right Now</h4>
          <p>Check the Hyderabad / Sindh Bar Legal Aid locations on the map below or call 1099 for free guidance.</p>
        </div>`;
      return;
    }

    listEl.innerHTML = advocates.map((adv) => {
      const telRaw = String(adv.phone || adv.helpline || "").trim();
      const telClean = telRaw.replace(/[^0-9+]/g, "");
      const hasPhone = telClean.length >= 2;

      return `
        <article class="advocate-card">
          <div class="advocate-top">
            <div>
              <span class="emerald-badge">${escapeHtml(adv.matchReason)}</span>
              <h4>${escapeHtml(adv.name)}</h4>
              <p class="advocate-meta">Bar ID: <code class="mono-code">${escapeHtml(adv.barCouncilId)}</code> • Languages: ${escapeHtml((adv.languages || []).join(", "))}</p>
              <p class="advocate-addr">${escapeHtml(adv.chamberAddress)}</p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <button
                type="button"
                class="btn btn-secondary"
                data-name="${escapeHtml(adv.name)}"
                data-bar-id="${escapeHtml(adv.barCouncilId)}"
                data-address="${escapeHtml(adv.chamberAddress)}"
                data-phone="${escapeHtml(telRaw)}"
                onclick="copyAdvocateCardInfo(this)"
              >Copy Address</button>
              ${hasPhone ? `<a href="tel:${escapeHtml(telClean)}" class="btn btn-call-now">📞 Call Now (${escapeHtml(telRaw)})</a>` : ""}
            </div>
          </div>
          <div class="anti-solicitation-box">${escapeHtml(adv.antiSolicitationDisclosure)}</div>
        </article>
      `;
    }).join("");
  } catch (err) {
    listEl.innerHTML = `<div class="alert-box"><span>${escapeHtml(err?.message || "Could not load advocate list.")}</span></div>`;
  }
}

async function handleConsentToggle(advocateId = null, advocateName = null) {
  if (!currentCase?.caseId || String(currentCase.caseId).startsWith("OFFLINE-")) {
    showAlert("Connect online first to share your case with an Advocate Chamber.", "info");
    document.getElementById("consentToggle").checked = false;
    return;
  }

  const consentGiven = document.getElementById("consentToggle").checked;
  if (!consentGiven) return revokeAccessInstant();

  try {
    const resp = await fetch("/api/cases", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caseId: currentCase.caseId,
        action: "update_consent",
        consentGiven: true,
        assignedAdvocateId: advocateId || currentCase.assignedAdvocateId || null
      })
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || "Could not share case.");
    currentCase = data.case;
    renderConsentPanel(advocateName);
  } catch (err) {
    document.getElementById("consentToggle").checked = Boolean(currentCase?.consentGiven);
    showAlert(err?.message || "Could not update sharing setting.", "info");
  }
}

async function revokeAccessInstant() {
  if (!currentCase?.caseId || !currentCase?.consentToken) {
    document.getElementById("consentToggle").checked = false;
    return;
  }
  try {
    const resp = await fetch("/api/cases", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caseId: currentCase.caseId,
        action: "revoke_consent",
        consentToken: currentCase.consentToken,
        reason: "Citizen turned off sharing."
      })
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || "Could not stop sharing.");
    currentCase = data.case;
    renderConsentPanel();
    showAlert("Sharing turned off. Your case is private again.", "info");
  } catch (err) {
    document.getElementById("consentToggle").checked = Boolean(currentCase?.consentGiven);
    showAlert(err?.message || "Could not update sharing setting.", "info");
  }
}

function renderConsentPanel(advocateName = null) {
  const toggle = document.getElementById("consentToggle");
  const statusBox = document.getElementById("consentStatusBox");
  if (!currentCase) return;
  toggle.checked = Boolean(currentCase.consentGiven);

  if (currentCase.consentGiven) {
    statusBox.className = "consent-status granted";
    statusBox.innerHTML = `
      <strong>Shared With Advocate Chamber</strong>${advocateName ? ` (${escapeHtml(advocateName)})` : ""} — Ref <code class="mono-code">${escapeHtml(currentCase.caseId)}</code>.
      <div style="margin-top:8px;">
        <button type="button" id="revokeConsentBtn" class="btn btn-danger-solid" onclick="revokeAccessInstant()">Stop Sharing Now</button>
      </div>
    `;
  } else {
    statusBox.className = "consent-status private";
    statusBox.innerHTML = `<strong>Private on Your Device</strong> — Not shared with any chamber until you switch this on.`;
  }
}

// ============================================================================
// Desktop Right Drawers (Helplines & Get App)
// ============================================================================
function openSheet(drawerId) {
  document.getElementById(`${drawerId}Backdrop`)?.classList.remove("hidden");
  document.getElementById(drawerId)?.classList.remove("hidden");
}

function closeSheet(drawerId) {
  document.getElementById(`${drawerId}Backdrop`)?.classList.add("hidden");
  document.getElementById(drawerId)?.classList.add("hidden");
}

function openHelplinesDrawer() {
  closeSheet("getAppDrawer");
  openSheet("helplinesDrawer");
  renderHelplinePills();
  renderHelplineDirectory();
}

function openAppDrawer() {
  closeSheet("helplinesDrawer");
  openSheet("getAppDrawer");
}

function setHelplineCategory(catKey) {
  activeHelplineCat = catKey;
  renderHelplinePills();
  renderHelplineDirectory();
}

function renderHelplinePills() {
  const cats = [
    { key: "all", label: "All (19)" },
    { key: "rights", label: "Legal Aid & Women" },
    { key: "cyber", label: "Cyber & Fraud" },
    { key: "police", label: "Police & Rescue" },
    { key: "ombudsman", label: "Ombudsman" },
    { key: "utilities", label: "Bills & Gas" }
  ];
  document.getElementById("helplineCategoryPills").innerHTML = cats.map((c) => `
    <button type="button" class="filter-pill ${c.key === activeHelplineCat ? "active" : ""}" data-cat="${escapeHtml(c.key)}" onclick="setHelplineCategory(this.dataset.cat)">${escapeHtml(c.label)}</button>
  `).join("");
}

function renderHelplineDirectory() {
  const q = (document.getElementById("helplineSearchInput")?.value || "").trim().toLowerCase();
  const filtered = HELPLINES_DIRECTORY.filter((item) => {
    if (activeHelplineCat !== "all" && item.category !== activeHelplineCat) return false;
    if (!q) return true;
    return `${item.number} ${item.title} ${item.desc} ${item.categoryLabel} ${item.jurisdiction}`.toLowerCase().includes(q);
  });

  document.getElementById("helplineDirectoryCount").textContent =
    `Showing ${filtered.length} of ${HELPLINES_DIRECTORY.length} official helplines`;

  document.getElementById("helplinesDirectoryGrid").innerHTML = filtered.map((h) => `
    <article class="helpline-card">
      <div>
        <div class="helpline-card-top">
          <span class="helpline-dial">${escapeHtml(h.number)}</span>
          <span class="helpline-cat-tag">${escapeHtml(h.categoryLabel)}</span>
        </div>
        <h4>${escapeHtml(h.title)}</h4>
        <p class="helpline-desc">${escapeHtml(h.desc)}</p>
      </div>
      <div>
        <div class="helpline-meta">
          <span>${escapeHtml(h.hours)}</span>
          <span>${escapeHtml(h.jurisdiction)}</span>
        </div>
        <a href="tel:${escapeHtml(h.number.replace(/[^0-9+]/g, ""))}" class="btn btn-call-now full-width" style="margin-top:10px;">
          Call Now (${escapeHtml(h.number)})
        </a>
      </div>
    </article>
  `).join("") || `<div class="empty-state"><h4>No Helplines Found</h4><p>No helplines match "${escapeHtml(q)}".</p><button type="button" class="btn btn-secondary" onclick="document.getElementById('helplineSearchInput').value=''; setHelplineCategory('all');">Show All</button></div>`;
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const s = document.getElementById("pwaInstallStatus");
  if (s) s.textContent = "Ready to install on your phone or computer.";
});

async function triggerPWAInstall() {
  const s = document.getElementById("pwaInstallStatus");
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const res = await deferredInstallPrompt.userChoice;
    s.textContent = res.outcome === "accepted" ? "HaqooqAI installed on your home screen." : "Installation cancelled.";
    deferredInstallPrompt = null;
  } else {
    s.textContent = "Tap your browser menu (Share / ⋮) and select 'Add to Home Screen' or 'Install App'.";
  }
}

// ============================================================================
// All-Pakistan Courts, FIA & Police Map
// ============================================================================
function initMap(lat, lng, zoom = 5) {
  if (typeof L === "undefined") return;
  if (!leafletMap) {
    leafletMap = L.map("legalMap").setView([lat, lng], zoom);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap contributors" }).addTo(leafletMap);
    mapMarkersLayer = L.layerGroup().addTo(leafletMap);
  } else {
    leafletMap.setView([lat, lng], zoom);
  }
  setTimeout(() => { if (leafletMap) leafletMap.invalidateSize(); }, 150);
}

function createPinIcon(type) {
  const color = type === "court" ? "#0F172A" : type === "legal" ? "#D97706" : "#047857";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="34" viewBox="0 0 28 36"><path d="M14 1C6.8 1 1 6.8 1 14c0 9.6 13 21 13 21s13-11.4 13-21C27 6.8 21.2 1 14 1z" fill="${color}" stroke="#ffffff" stroke-width="1.6"/><circle cx="14" cy="13.5" r="4.5" fill="#fff"/></svg>`;
  return L.divIcon({ className: "", html: svg, iconSize: [26, 34], iconAnchor: [13, 33], popupAnchor: [0, -30] });
}

function haversineKm(a, b, c, d) {
  const R = 6371;
  const dLat = (c - a) * Math.PI / 180;
  const dLon = (d - b) * Math.PI / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a * Math.PI / 180) * Math.cos(c * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function setMapStatus(msg) {
  const el = document.getElementById("mapStatus");
  el.textContent = msg;
  el.classList.remove("hidden");
}

function renderCityQuickButtons() {
  document.getElementById("cityQuickButtons").innerHTML = Object.entries(PAKISTAN_CITIES).map(([key, c]) => `
    <button type="button" class="city-chip ${key === activeCityKey ? "active" : ""}" data-city="${escapeHtml(key)}" onclick="jumpToCity(this.dataset.city)">${escapeHtml(c.name)}</button>
  `).join("");
}

function setMapCategoryFilter(filterKey) {
  activeCategoryFilter = filterKey;
  ["all", "court", "legal", "police"].forEach((k) => {
    const id = { all: "filterAllBtn", court: "filterCourtBtn", legal: "filterLegalBtn", police: "filterPoliceBtn" }[k];
    document.getElementById(id)?.classList.toggle("active", k === filterKey);
  });
  renderFilteredMapPlaces(true);
}

function showAllPakistanDirectory() {
  activeCityKey = "all";
  document.getElementById("citySelect").value = "all";
  renderCityQuickButtons();
  initMap(PAKISTAN_CITIES.all.lat, PAKISTAN_CITIES.all.lng, 5);
  allLoadedPlaces = VERIFIED_DIRECTORY.map((d) => ({ ...d, distance: null }));
  setMapStatus(`Showing ${allLoadedPlaces.length} major Courts & FIA Offices across Pakistan.`);
  renderFilteredMapPlaces(false);
}

function jumpToCity(cityKey) {
  if (cityKey === "all") return showAllPakistanDirectory();
  const city = PAKISTAN_CITIES[cityKey];
  if (!city) return;
  activeCityKey = cityKey;
  document.getElementById("citySelect").value = cityKey;
  renderCityQuickButtons();
  loadLegalFacilitiesNear(city.lat, city.lng, city.name, city.zoom);
}

async function searchPakistanLocation(e) {
  e.preventDefault();
  const q = document.getElementById("locationSearchInput").value.trim();
  if (!q) return;
  setMapStatus(`Finding "${q}" in Pakistan...`);
  try {
    const resp = await fetch(`https://nominatim.openstreetmap.org/search?format=json&countrycodes=pk&q=${encodeURIComponent(q)}&limit=1`);
    const data = await resp.json();
    if (!Array.isArray(data) || !data.length) return setMapStatus(`No location found for "${q}".`);
    activeCityKey = "";
    renderCityQuickButtons();
    await loadLegalFacilitiesNear(parseFloat(data[0].lat), parseFloat(data[0].lon), data[0].display_name.split(",")[0], 13);
  } catch {
    setMapStatus("Could not search location right now.");
  }
}

function findNearestByGPS(isAuto = false) {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      activeCityKey = "";
      renderCityQuickButtons();
      loadLegalFacilitiesNear(pos.coords.latitude, pos.coords.longitude, "Your Location", 13);
    },
    () => { if (!isAuto) setMapStatus("GPS unavailable. Select a city above."); },
    { enableHighAccuracy: true, timeout: 7000 }
  );
}

async function loadLegalFacilitiesNear(lat, lng, label, zoom = 13) {
  initMap(lat, lng, zoom);
  const dirMatches = VERIFIED_DIRECTORY.map((d) => ({ ...d, distance: haversineKm(lat, lng, d.lat, d.lng) })).filter((d) => d.distance <= 35);
  let osmPlaces = [];
  try {
    const query = `[out:json][timeout:12];(nwr["amenity"~"courthouse|police"](around:15000,${lat},${lng});nwr["office"~"lawyer|government"](around:15000,${lat},${lng});nwr["name"~"Court|Judicial|Katchery|High Court|Supreme Court|Bar|FIA|Legal|Tribunal|Ombudsman",i](around:15000,${lat},${lng}););out center 50;`;
    const resp = await fetch("https://overpass-api.de/api/interpreter", { method: "POST", body: query });
    if (resp.ok) {
      const json = await resp.json();
      osmPlaces = (json.elements || []).map((el, i) => {
        const pLat = el.lat ?? el.center?.lat;
        const pLon = el.lon ?? el.center?.lon;
        if (!pLat || !pLon) return null;
        const tags = el.tags || {};
        const name = tags.name || tags["name:en"] || "";
        const txt = `${name} ${tags.operator || ""}`;
        let type = null;
        let badge = "";
        if (tags.amenity === "courthouse" || /\b(high court|supreme court|sessions|civil court|district court|judicial|katchery|tribunal|adalat)\b/i.test(txt)) {
          type = "court"; badge = "Court";
        } else if (tags.office === "lawyer" || /\b(fia|nccia|cyber|bar|legal|ombudsman|advocate)\b/i.test(txt)) {
          type = "legal"; badge = "FIA / Legal Aid";
        } else if (tags.amenity === "police" || /\b(police|thana)\b/i.test(txt)) {
          type = "police"; badge = "Police Station";
        }
        if (!type) return null;
        return {
          id: `osm-${el.id || i}`,
          name: name || badge,
          type,
          badge,
          city: tags["addr:city"] || label,
          address: [tags["addr:street"], tags["addr:city"]].filter(Boolean).join(", ") || label,
          lat: pLat,
          lng: pLon,
          distance: haversineKm(lat, lng, pLat, pLon)
        };
      }).filter(Boolean);
    }
  } catch { /* silent fallback */ }

  const deduped = [];
  [...dirMatches, ...osmPlaces].forEach((item) => {
    if (!deduped.some((e) => haversineKm(e.lat, e.lng, item.lat, item.lng) < 0.25 && e.type === item.type)) {
      deduped.push(item);
    }
  });
  deduped.sort((a, b) => a.distance - b.distance);
  allLoadedPlaces = deduped;
  setMapStatus(`Near ${label}: ${allLoadedPlaces.length} Courts, FIA Offices & Police Stations found.`);
  renderFilteredMapPlaces(true);
}

function renderFilteredMapPlaces(shouldFit = true) {
  if (typeof L === "undefined" || !mapMarkersLayer) return;
  mapMarkersLayer.clearLayers();
  markerRefsById = {};
  const bounds = L.latLngBounds([]);

  const list = activeCategoryFilter === "all" ? allLoadedPlaces : allLoadedPlaces.filter((p) => p.type === activeCategoryFilter);
  document.getElementById("visiblePinsCount").textContent = `${list.length} shown`;

  document.getElementById("nearbyList").innerHTML = list.slice(0, 40).map((p, idx) => {
    const gmaps = `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
    const marker = L.marker([p.lat, p.lng], { icon: createPinIcon(p.type) }).addTo(mapMarkersLayer);
    marker.bindPopup(`<strong>${escapeHtml(p.name)}</strong><br/><small>${escapeHtml(p.badge)} • ${escapeHtml(p.address)}</small><br/><a href="${gmaps}" target="_blank" rel="noopener noreferrer" style="color:#047857;font-weight:700;">Get Directions &rarr;</a>`);
    markerRefsById[p.id] = marker;
    bounds.extend([p.lat, p.lng]);

    return `
      <div class="place-card" data-place-id="${escapeHtml(p.id)}" data-lat="${p.lat}" data-lng="${p.lng}" onclick="focusMapPlaceFromEl(this)">
        <div class="place-card-top">
          <span class="navy-code-badge">${escapeHtml(p.badge)}</span>
          <span>${p.distance !== null ? `${p.distance.toFixed(1)} km` : escapeHtml(p.city || "")}</span>
        </div>
        <h4>${idx + 1}. ${escapeHtml(p.name)}</h4>
        <p>${escapeHtml(p.address)}</p>
        <a href="${gmaps}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">Directions &rarr;</a>
      </div>`;
  }).join("") || `
    <div class="empty-state" style="padding:14px;">
      <h4>No Offices Match Filter</h4>
      <button type="button" class="btn btn-secondary" onclick="setMapCategoryFilter('all')">Show All</button>
    </div>`;

  if (shouldFit && bounds.isValid()) leafletMap.fitBounds(bounds, { padding: [28, 28], maxZoom: 14 });
}

function focusMapPlaceFromEl(el) {
  if (!leafletMap || !el) return;
  const id = el.dataset.placeId;
  const lat = Number(el.dataset.lat);
  const lng = Number(el.dataset.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
  leafletMap.setView([lat, lng], 15, { animate: true });
  if (id && markerRefsById[id]) markerRefsById[id].openPopup();
}

// ============================================================================
// Bootstrap
// ============================================================================
document.addEventListener("DOMContentLoaded", () => {
  const today = new Date().toISOString().split("T")[0];
  const incDate = document.getElementById("intakeIncidentDate");
  if (incDate) {
    incDate.max = today;
    incDate.value = today;
  }

  loadSavedHistory();
  syncForumTagPreview();
  setLanguage("en");
  showAllPakistanDirectory();
  findNearestByGPS(true);

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("Service worker registration skipped:", err);
    });
  }
});
