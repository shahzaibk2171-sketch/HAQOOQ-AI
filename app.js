// ============================================================================
// HAQOOQ-AI Citizen Workspace Controller (Step 1 Complaint/Email -> Step 2 Readiness)
// ============================================================================
let currentLang = "en";
let currentCase = null;
let timelineEntries = [];
let localPreviewFiles = [];
let sealedEvidenceList = [];
let latestRawDraft = "";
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
    "Copy of Medico-Legal Certificate (MLC) / Hospital Emergency Slip",
    "Emergency 15 / 1122 call log timestamp & incident location details",
    "Witness names/statements & preserved CCTV or mobile media (hashed locally)",
    "Written complaint copy submitted to SHO (for u/s 22-A CrPC if FIR refused)"
  ],
  land_encroachment: [
    "Certified copy of Registered Sale Deed / Registry & Mutation (Intiqal)",
    "Recent Fard / Revenue Record (Deh Form VII / Jamabandi) & Aks-e-Shajra",
    "Photographic evidence of boundary wall / illegal dispossession with dates",
    "Prior written notice / police complaint copy for Illegal Dispossession Act 2005"
  ],
  civil: [
    "Original Dishonoured Cheque & Bank Return Memo (if cheque dispute)",
    "Executed written agreement, invoices, receipts, or promissory note",
    "Copy of 15-day Legal Notice & courier/postal dispatch receipt",
    "Applicant CNIC copy"
  ],
  family: [
    "Copy of Nikahnama (Marriage Certificate) & CNIC",
    "Children's NADRA B-Forms / Birth Certificates (for maintenance/custody)",
    "Evidence of monthly income / expenses or prior mediation efforts"
  ],
  cyber_peca: [
    "Unedited screenshots showing URL, profile ID, timestamps & messages",
    "Bank / JazzCash / Easypaisa Transaction ID (TID) & call/SMS logs",
    "PTA/Bank dispute reference number & written FIA NR3C/NCCIA complaint"
  ],
  consumer_labour: [
    "Purchase invoice, warranty card, or employment appointment letter / payslips",
    "Written 15-day Consumer / Labour Grievance Notice & delivery proof",
    "Correspondence refusing repair, refund, or earned salary"
  ]
};

const HELPLINES_DIRECTORY = [
  { number: "15", category: "police", categoryLabel: "Police & Rescue", title: "Police Madadgar", desc: "Immediate police dispatch for homicide, acute threats, theft, and FIR escalation.", hours: "24/7", jurisdiction: "Nationwide" },
  { number: "1122", category: "police", categoryLabel: "Police & Rescue", title: "Rescue 1122 Emergency", desc: "Ambulance, fire, trauma, and medico-legal emergency response.", hours: "24/7", jurisdiction: "Provincial / Nationwide" },
  { number: "911", category: "police", categoryLabel: "Police & Rescue", title: "PEHEL-911 National Emergency", desc: "Unified national emergency routing across police, rescue, and disaster agencies.", hours: "24/7", jurisdiction: "All Pakistan" },
  { number: "130", category: "police", categoryLabel: "Police & Rescue", title: "Motorway Police (NHMP)", desc: "Highway crime, accidents, and emergency safety assistance.", hours: "24/7", jurisdiction: "Highways & Motorways" },
  { number: "1991", category: "cyber", categoryLabel: "Cyber & Fraud", title: "FIA / NCCIA Cyber Crime Wing", desc: "PECA 2016 cybercrime, online fraud, blackmail, and identity theft.", hours: "24/7", jurisdiction: "All Pakistan" },
  { number: "051-9106384", category: "cyber", categoryLabel: "Cyber & Fraud", title: "FIA Cyber Crime HQ (NR3C)", desc: "Central FIA / NCCIA inquiry and complaint follow-up desk.", hours: "Mon–Fri (9 AM–5 PM)", jurisdiction: "Islamabad HQ / Nationwide" },
  { number: "0800-55055", category: "cyber", categoryLabel: "Cyber & Fraud", title: "Banking & Telecom Scam Helpline", desc: "Fraudulent SIM blocking and scam call escalation for OTP/banking fraud.", hours: "9 AM–9 PM (7 Days)", jurisdiction: "Nationwide" },
  { number: "021-111-727-273", category: "cyber", categoryLabel: "Cyber & Fraud", title: "SBP Banking Consumer Desk", desc: "State Bank of Pakistan desk for unauthorized transfers and bank disputes.", hours: "Mon–Fri (9 AM–5 PM)", jurisdiction: "Nationwide" },
  { number: "1099", category: "rights", categoryLabel: "Women, Child & Rights", title: "Ministry of Human Rights Legal Aid", desc: "Free legal advice, rights violation reporting, and citizen referrals.", hours: "24/7 Hotline", jurisdiction: "Nationwide" },
  { number: "1094", category: "rights", categoryLabel: "Women, Child & Rights", title: "Sindh Women & Legal Aid Helpline", desc: "Domestic violence protection and free legal aid across Sindh.", hours: "24/7", jurisdiction: "Sindh" },
  { number: "1043", category: "rights", categoryLabel: "Women, Child & Rights", title: "Punjab Women Protection (PCSW)", desc: "Protection against domestic violence and workplace harassment.", hours: "24/7", jurisdiction: "Punjab" },
  { number: "1121", category: "rights", categoryLabel: "Women, Child & Rights", title: "Zainab Alert Child Protection", desc: "Missing, abducted, or abused child emergency reporting.", hours: "24/7", jurisdiction: "Nationwide" },
  { number: "1098", category: "rights", categoryLabel: "Women, Child & Rights", title: "Madadgaar National Helpline", desc: "Emergency support for women and children in distress.", hours: "24/7", jurisdiction: "Nationwide" },
  { number: "1055", category: "ombudsman", categoryLabel: "Ombudsman & Anti-Corruption", title: "Wafaqi Mohtasib", desc: "Complaints against federal departments (NADRA, WAPDA, SNGPL, Passport).", hours: "Mon–Fri", jurisdiction: "Nationwide" },
  { number: "1020", category: "ombudsman", categoryLabel: "Ombudsman & Anti-Corruption", title: "Provincial Ombudsman Sindh", desc: "Maladministration complaints against Sindh provincial bodies.", hours: "Mon–Fri", jurisdiction: "Sindh" },
  { number: "0800-00100", category: "ombudsman", categoryLabel: "Ombudsman & Anti-Corruption", title: "Anti-Corruption Helpline", desc: "Report bribery, extortion, or abuse of office.", hours: "Office Hours", jurisdiction: "Provincial / Nationwide" },
  { number: "1056", category: "ombudsman", categoryLabel: "Ombudsman & Anti-Corruption", title: "Federal Tax Ombudsman", desc: "FBR tax maladministration and delayed refund grievances.", hours: "Mon–Fri", jurisdiction: "Nationwide" },
  { number: "0800-00800", category: "utilities", categoryLabel: "Consumer & Utilities", title: "NEPRA Power Complaints", desc: "Electricity overbilling and DISCO / K-Electric escalation.", hours: "Office Hours", jurisdiction: "Nationwide" },
  { number: "1199", category: "utilities", categoryLabel: "Consumer & Utilities", title: "Sui Gas Emergency Helpline", desc: "Gas leaks, pipeline hazards, and SNGPL/SSGC emergencies.", hours: "24/7", jurisdiction: "Nationwide" }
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
    label: "Homicide / Threat (Emergency)",
    practiceArea: "criminal_homicide",
    province: "Sindh",
    district: "Hyderabad",
    area: "Latifabad",
    relief: "Immediate FIR registration u/s 154 CrPC 1898, police protection for witnesses, and Medico-Legal documentation.",
    en: "A fatal firearm attack occurred in our neighborhood and armed suspects are issuing death threats against eyewitnesses while police delay recording the FIR.",
    roman_urdu: "Hamare ilaqay mein qatl / firing ka waqia hua hai aur mulziman gawahon ko jaan se maarne ki dhamki de rahe hain jabke police FIR mein takheer kar rahi hai."
  },
  {
    label: "Land Encroachment + Documents",
    practiceArea: "land_encroachment",
    province: "Sindh",
    district: "Hyderabad",
    area: "Latifabad",
    relief: "Restoration of possession u/s 9 Specific Relief Act 1877 / Illegal Dispossession Act 2005 and interim status quo order.",
    en: "Land grabbers forcibly occupied my registered residential plot despite valid Sale Deed, Fard, and mutation records.",
    roman_urdu: "Qabza mafia ne mere registered plot par zabardasti qabza kar liya hai jabke mere paas asal Registry aur Fard maujood hain."
  },
  {
    label: "Online Fraud / FIA Cyber Crime",
    practiceArea: "cyber_peca",
    province: "Sindh",
    district: "Hyderabad",
    area: "Qasimabad",
    relief: "Inquiry and recovery action by FIA Cyber Crime Wing (NR3C) / NCCIA u/s 14 & 16 PECA 2016 and FIR u/s 420 PPC.",
    en: "Someone impersonated my bank helpline, got my OTP, and stole Rs. 50,000 via JazzCash / online banking fraud.",
    roman_urdu: "Kisi ne bank helpline ka numainda ban kar OTP liya aur mere JazzCash / bank account se Rs. 50,000 fraud se nikal liye."
  },
  {
    label: "Civil / Dishonoured Cheque",
    practiceArea: "civil",
    province: "Sindh",
    district: "Karachi",
    area: "Saddar",
    relief: "Recovery under Order XXXVII CPC 1908 and criminal action u/s 489-F PPC 1860.",
    en: "A business debtor issued a Rs. 400,000 cheque that was dishonoured by the bank due to insufficient funds.",
    roman_urdu: "Karobari fareeq ne Rs. 400,000 ka cheque diya jo bank se insufficient funds ki wajah se dishonour ho gaya."
  },
  {
    label: "Family / Maintenance & Khula",
    practiceArea: "family",
    province: "ICT",
    district: "Islamabad",
    area: "G-11",
    relief: "Monthly child maintenance decree and dissolution of marriage / Khula under West Pakistan Family Courts Act 1964.",
    en: "Seeking monthly maintenance allowance for children and dissolution of marriage / Khula through the Family Court.",
    roman_urdu: "Bachon ke kharchay (naan-nafqah) aur Khula ke liye Family Court mein darkhwast dair karni hai."
  }
];

// ============================================================================
// Utilities, Inline Validation & PII Masking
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

function showAlert(message, type = "error", extraActionHtml = "") {
  const banner = document.getElementById("alertBanner");
  const box = document.getElementById("alertBox");
  box.className = type === "info" ? "alert-box info" : "alert-box";
  box.innerHTML = `
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
      <span>${escapeHtml(message)}</span>
      ${extraActionHtml}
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

function setLanguage(lang) {
  currentLang = lang === "roman_urdu" ? "roman_urdu" : "en";
  document.getElementById("langEnBtn")?.classList.toggle("active", currentLang === "en");
  document.getElementById("langUrBtn")?.classList.toggle("active", currentLang === "roman_urdu");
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
  document.getElementById("intakeProvince").value = item.province;
  document.getElementById("intakeDistrict").value = item.district;
  document.getElementById("intakeArea").value = item.area;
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
  const cat = document.getElementById("intakePracticeArea").value;
  const forumHint = cat === "cyber_peca"
    ? "FIA Cyber Crime Wing / NCCIA (Informational)"
    : cat === "family"
    ? "Family Court (Informational)"
    : cat === "criminal_homicide"
    ? "Area SHO / Sessions Court (Informational)"
    : "District / Civil Forum (Informational)";
  const loc = [area, dist, prov].filter(Boolean).join(", ");
  document.getElementById("liveForumTag").textContent = `Informational Draft Routing: ${loc} • ${forumHint}`;
}

// ============================================================================
// Incident & Notice Timeline Builder
// ============================================================================
function syncTimelineWithIncident() {
  const incDate = document.getElementById("intakeIncidentDate").value;
  if (!incDate) return;
  const existingIdx = timelineEntries.findIndex((t) => t.lockedIncident);
  if (existingIdx >= 0) {
    timelineEntries[existingIdx].date = incDate;
  } else {
    timelineEntries.unshift({ id: "tl-incident", date: incDate, stage: "Primary Incident", note: "Initial incident occurred.", lockedIncident: true });
  }
  renderTimelineRows();
}

function addTimelineEntry() {
  clearFieldError("errTimeline");
  const date = document.getElementById("tlDateInput").value;
  const stage = document.getElementById("tlStageInput").value;
  const note = document.getElementById("tlNoteInput").value.trim();

  if (!date) {
    setFieldError("errTimeline", "Select a date before adding a timeline milestone.");
    return;
  }
  if (note.length < 3) {
    setFieldError("errTimeline", "Enter a brief note (e.g., Notice sent via TCS or visited police station).");
    return;
  }

  timelineEntries.push({
    id: `tl-${Date.now()}`,
    date,
    stage,
    note,
    lockedIncident: false
  });
  timelineEntries.sort((a, b) => a.date.localeCompare(b.date));
  document.getElementById("tlNoteInput").value = "";
  renderTimelineRows();
  if (currentCase) updateApplicationPreview();
}

function removeTimelineEntry(id) {
  timelineEntries = timelineEntries.filter((t) => t.id !== id || t.lockedIncident);
  renderTimelineRows();
  if (currentCase) updateApplicationPreview();
}

function renderTimelineRows() {
  const host = document.getElementById("timelineRows");
  host.innerHTML = timelineEntries.map((t) => `
    <div class="timeline-row">
      <div>
        <span class="mono-code tabular"><strong>${escapeHtml(t.date)}</strong></span> •
        <span class="navy-code-badge">${escapeHtml(t.stage)}</span>
        <span style="margin-left:6px;">${escapeHtml(t.note)}</span>
      </div>
      ${t.lockedIncident ? `<span class="muted-xs">Incident Anchor</span>` : `<button type="button" class="btn btn-secondary" style="padding:3px 8px;font-size:11px;" data-tl-id="${escapeHtml(t.id)}" onclick="removeTimelineEntry(this.dataset.tlId)">Remove</button>`}
    </div>
  `).join("");
}

function formatTimelineText() {
  if (!timelineEntries.length) return "";
  return "CHRONOLOGY & NOTICE TIMELINE:\n" + timelineEntries
    .map((t, i) => `${i + 1}. [${t.date}] ${t.stage}: ${t.note}`)
    .join("\n");
}

// ============================================================================
// Step 1 Primary Submission -> /api/legal + Tracking Card + PDF/Email Draft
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

  let hasErr = false;
  if (!district) {
    setFieldError("errDistrict", "District / City is required.");
    hasErr = true;
  }
  if (!incidentDate) {
    setFieldError("errIncidentDate", "Primary incident date is required.");
    hasErr = true;
  }
  if (narrative.length < 10) {
    setFieldError("errNarrative", "Please describe the facts in at least 10 characters.");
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

  const enrichedNarrative = relief
    ? `${narrative}\n\nTimeline:\n${formatTimelineText()}\n\nRelief Sought: ${relief}`
    : `${narrative}\n\nTimeline:\n${formatTimelineText()}`;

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
        narrative: enrichedNarrative.slice(0, 3950),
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
      throw new Error(`Unexpected server response (HTTP ${response.status}).`);
    }

    if (!response.ok) {
      throw new Error(parsed?.error || "Unable to analyze legal issue right now.");
    }

    currentCase = parsed.caseRecord || {
      caseId: parsed.caseId || `LOCAL-${Date.now().toString(36).toUpperCase()}`,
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
      err?.message || "Legal AI service is temporarily unavailable.",
      "error",
      `<button type="button" class="btn btn-secondary" style="padding:4px 10px;font-size:11.5px;" onclick="analyzeIssue()">Retry</button>
       <button type="button" class="btn btn-navy" style="padding:4px 10px;font-size:11.5px;" onclick="buildOfflineCitizenDraft()">Use Offline Draft Builder</button>`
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
  const relief = document.getElementById("intakeReliefInput").value.trim() || "Appropriate legal relief under applicable Pakistani statutes.";

  const fallbackCaseId = `OFFLINE-${Date.now().toString(36).toUpperCase()}`;
  const isCritical = practiceArea === "criminal_homicide";
  const offlineData = {
    issue_summary: `Offline Citizen-Prepared Draft — ${practiceArea} (${district}, ${province})`,
    applicable_laws: [],
    penalty_and_bail: "Offline template mode: verify exact statutory sections and bail status at pakistancode.gov.pk or with a registered Advocate.",
    recommended_forum: `${district}, ${province} Competent Court / Police Station / Authority (Verify Jurisdiction)`,
    step_by_step_action: [
      "Review facts, dates, and relief sought in the Draft Complaint below.",
      "Verify all statutory sections and competent forum with a registered Advocate before filing.",
      "Prepare supporting annexures listed in Step 2 Document Readiness."
    ],
    draft_application: `To,\nThe Competent Authority / Court / SHO,\n${area ? `${area}, ` : ""}${district}, ${province}\n\nSubject: Formal Complaint / Application (Ref: ${fallbackCaseId})\n\nRespected Sir/Madam,\n\n1. That the Applicant submits the following facts concerning the incident dated ${incidentDate}:\n${narrative}\n\n2. Relief Sought:\n${relief}\n\nRespectfully submitted by [Your Name].`,
    emergency_protocol: isCritical
      ? {
          isCritical: true,
          headline: "IMMEDIATE LIFE-SAFETY PRIORITY — Call 15 (Police) / 1122 (Rescue) / 911 immediately.",
          actions: ["Prioritize physical safety and preserve evidence.", "Request immediate FIR u/s 154 CrPC 1898 and MLC."]
        }
      : { isCritical: false }
  };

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
  const emergency = data.emergency_protocol || currentCase?.emergencyProtocol;
  const emergencyBanner = document.getElementById("emergencySafetyBanner");

  if (emergency && emergency.isCritical) {
    document.getElementById("emergencyHeadline").textContent = emergency.headline;
    document.getElementById("emergencySteps").innerHTML = (emergency.actions || []).map((a) => `<li>${escapeHtml(a)}</li>`).join("");
    emergencyBanner.classList.remove("hidden");
  } else {
    emergencyBanner.classList.add("hidden");
  }

  const prov = document.getElementById("intakeProvince").value.trim();
  const dist = document.getElementById("intakeDistrict").value.trim();
  const area = document.getElementById("intakeArea").value.trim();
  const forumTagText = `Informational Routing: ${[area, dist, prov].filter(Boolean).join(", ")}`;

  document.getElementById("resCaseIdBadge").textContent = `Ref: ${currentCase?.caseId || "DRAFT"}`;
  document.getElementById("resForumRouteTag").textContent = forumTagText;
  document.getElementById("resSummary").textContent = data.issue_summary || "Citizen-Reviewed Legal Draft";
  document.getElementById("resCreatedMeta").textContent = `Generated: ${new Date(currentCase?.createdAt || Date.now()).toLocaleString("en-PK")} • Incident Date: ${document.getElementById("intakeIncidentDate").value}`;

  // Step 1 Primary: Complaint PDF + Email Draft
  document.getElementById("applicantCity").value = [area, dist, prov].filter(Boolean).join(", ");
  updateApplicationPreview(data.draft_application || "");

  // Applicable Laws & Forum Reference
  const laws = Array.isArray(data.applicable_laws) ? data.applicable_laws : [];
  document.getElementById("resLaws").innerHTML = laws.length
    ? laws.map((l) => `
      <div class="law-item">
        <div class="law-item-head">
          <span class="navy-code-badge">${escapeHtml(l?.code || "Statute")}</span>
          <span class="candidate-tag">Informational Reference</span>
        </div>
        <h4>${escapeHtml(l?.title || "")}</h4>
        <p>${escapeHtml(l?.explanation || "")}</p>
      </div>`).join("")
    : `<div class="empty-state"><h4>Offline / No AI Statutes Loaded</h4><p>Consult a registered Advocate or verify applicable statutes at pakistancode.gov.pk.</p></div>`;

  const pb = data.penalty_and_bail;
  const penaltyEl = document.getElementById("resPenalty");
  if (pb && typeof pb === "object") {
    penaltyEl.innerHTML = `
      <div><span class="gold-badge">${escapeHtml(pb.bail_status || "Verify Bail Status")}</span></div>
      ${pb.punishment ? `<div><strong>Punishment:</strong> ${escapeHtml(pb.punishment)}</div>` : ""}
      ${pb.fine ? `<div><strong>Fine:</strong> ${escapeHtml(pb.fine)}</div>` : ""}
      ${pb.details ? `<div>${escapeHtml(pb.details)}</div>` : ""}
    `;
  } else {
    penaltyEl.textContent = pb || "";
  }

  const forum = String(data.recommended_forum || "District & Sessions Court");
  document.getElementById("resForum").innerHTML = `
    <strong>Informational Forum Tag: ${escapeHtml(forum)}</strong>
    <div style="margin-top:8px;">
      <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${forum}, ${dist}, ${prov}, Pakistan`)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">
        View Authority Area on Google Maps &rarr;
      </a>
    </div>
  `;

  // Step 2: Document Readiness Checklist + Action Steps
  const areaKey = document.getElementById("intakePracticeArea").value;
  const docChecklist = READINESS_CHECKLISTS[areaKey] || READINESS_CHECKLISTS.civil;
  document.getElementById("docReadinessChecklist").innerHTML = docChecklist.map((docItem, idx) => `
    <li class="step-item">
      <input type="checkbox" id="doc-chk-${idx}" class="step-check" />
      <label for="doc-chk-${idx}" style="cursor:pointer;">${escapeHtml(docItem)}</label>
    </li>
  `).join("");

  const steps = Array.isArray(data.step_by_step_action) ? data.step_by_step_action : [];
  document.getElementById("resSteps").innerHTML = steps.map((s, idx) => `
    <li class="step-item">
      <input type="checkbox" id="act-chk-${idx}" class="step-check" />
      <label for="act-chk-${idx}" style="cursor:pointer;"><strong>Step ${idx + 1}:</strong> ${escapeHtml(String(s).replace(/^\d+[\.\)\-]\s*/, ""))}</label>
    </li>
  `).join("");

  renderLocalHashPreviews();
  renderSealedEvidenceList();
  renderConsentPanel();
}

// ============================================================================
// Step 1: Complaint PDF + Ready-to-Copy Email Draft (With Optional PII Masking)
// ============================================================================
function updateApplicationPreview(overrideDraft = null) {
  if (typeof overrideDraft === "string") latestRawDraft = overrideDraft;
  const redactPii = Boolean(document.getElementById("piiRedactToggle")?.checked);
  const name = document.getElementById("applicantName").value.trim();
  const cnic = document.getElementById("applicantCnic").value.trim();
  const phone = document.getElementById("applicantPhone").value.trim();
  const city = document.getElementById("applicantCity").value.trim();
  const dateInput = document.getElementById("applicantDate").value;
  const relief = document.getElementById("intakeReliefInput").value.trim();

  const formattedDate = dateInput
    ? new Date(`${dateInput}T00:00:00`).toLocaleDateString("en-PK", { day: "2-digit", month: "long", year: "numeric" })
    : new Date().toLocaleDateString("en-PK", { day: "2-digit", month: "long", year: "numeric" });

  let bodyText = latestRawDraft || currentCase?.analysis?.draft_application || "";
  if (name) bodyText = bodyText.replace(/\[Your Name\]/gi, name);
  if (cnic) bodyText = bodyText.replace(/\[CNIC(?:\s*Number)?\]/gi, cnic);
  if (phone) bodyText = bodyText.replace(/\[(?:Phone|Contact|Mobile)(?:\s*Number)?\]/gi, phone);
  if (city) bodyText = bodyText.replace(/\[(?:City|Address|Court)\]/gi, city);
  bodyText = bodyText.replace(/\[Date\]/gi, formattedDate);

  let timelineText = formatTimelineText();
  let reliefText = relief ? `RELIEF SOUGHT:\n${relief}` : "";

  if (redactPii) {
    bodyText = maskSensitivePii(bodyText);
    timelineText = maskSensitivePii(timelineText);
    reliefText = maskSensitivePii(reliefText);
  }

  const displayCnic = redactPii && cnic ? maskSensitivePii(cnic) : (cnic || "[CNIC]");
  const displayPhone = redactPii && phone ? maskSensitivePii(phone) : (phone || "[Phone]");

  document.getElementById("paperRefId").textContent = currentCase?.caseId || "DRAFT";
  document.getElementById("paperApplicantCity").textContent = city || "[District / Province]";
  document.getElementById("paperDate").textContent = formattedDate;

  const tlBlock = document.getElementById("paperTimelineBlock");
  tlBlock.textContent = timelineText;
  tlBlock.classList.toggle("hidden", !timelineText);

  document.getElementById("paperBody").textContent = bodyText;

  const reliefBlock = document.getElementById("paperReliefBlock");
  reliefBlock.textContent = reliefText;
  reliefBlock.classList.toggle("hidden", !reliefText);

  document.getElementById("paperApplicantName").textContent = name || "[Your Name]";
  document.getElementById("paperApplicantCnic").textContent = displayCnic;
  document.getElementById("paperApplicantPhone").textContent = displayPhone;

  // Update Ready-to-Copy Email Draft (User-Triggered Only)
  const subject = `Complaint / Legal Representation Draft [Ref: ${currentCase?.caseId || "DRAFT"}] — ${city || "Pakistan"}`;
  const emailBody = [
    `Reference ID: ${currentCase?.caseId || "DRAFT"}`,
    `Draft Date: ${formattedDate}`,
    `Informational Jurisdiction Tag: ${city || "Pakistan"}`,
    "",
    timelineText,
    timelineText ? "" : null,
    bodyText,
    reliefText ? `\n${reliefText}` : null,
    "",
    `Applicant: ${name || "[Your Name]"} | CNIC: ${displayCnic} | Phone: ${displayPhone}`,
    "",
    "---",
    "Draft / Citizen-Reviewed via HaqooqAI. Informational preparedness only — not formal legal representation."
  ].filter((line) => line !== null).join("\n");

  document.getElementById("emailSubjectPreview").value = subject;
  document.getElementById("emailBodyPreview").value = emailBody;
  document.getElementById("mailtoPrefillLink").href =
    `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(emailBody.slice(0, 1800))}`;
}

async function copyTrackingRef() {
  if (!currentCase?.caseId) return;
  try {
    await navigator.clipboard.writeText(currentCase.caseId);
    const lbl = document.getElementById("copyRefBtnText");
    lbl.textContent = "Copied!";
    setTimeout(() => { lbl.textContent = "Copy Reference ID"; }, 1800);
  } catch {
    showAlert("Could not copy automatically. Reference ID: " + currentCase.caseId, "info");
  }
}

async function copyDraft() {
  const parts = [
    `Reference ID: ${document.getElementById("paperRefId").textContent}`,
    document.getElementById("paperTimelineBlock").innerText.trim(),
    document.getElementById("paperBody").innerText.trim(),
    document.getElementById("paperReliefBlock").innerText.trim(),
    document.getElementById("a4Disclaimer").innerText.trim()
  ].filter(Boolean).join("\n\n");

  try {
    await navigator.clipboard.writeText(parts);
    const lbl = document.getElementById("copyDraftBtnText");
    lbl.textContent = "Copied!";
    setTimeout(() => { lbl.textContent = "Copy Complaint"; }, 1800);
  } catch {
    showAlert("Unable to copy automatically. Select the draft text and copy manually.");
  }
}

async function copyEmailDraft() {
  const subj = document.getElementById("emailSubjectPreview").value;
  const body = document.getElementById("emailBodyPreview").value;
  try {
    await navigator.clipboard.writeText(`Subject: ${subj}\n\n${body}`);
    const lbl = document.getElementById("copyEmailBtnText");
    lbl.textContent = "Email Copied!";
    setTimeout(() => { lbl.textContent = "Copy Email Draft"; }, 1800);
  } catch {
    showAlert("Unable to copy automatically. Select the Email Body and copy manually.");
  }
}

async function downloadOfficialPDF() {
  const paper = document.getElementById("applicationPaper");
  if (!paper || typeof html2pdf === "undefined") {
    showAlert("PDF exporter is still loading. Use Print PDF -> Save as PDF.");
    return;
  }
  const btn = document.getElementById("downloadPdfBtn");
  const btnText = document.getElementById("downloadPdfBtnText");
  btn.disabled = true;
  btnText.textContent = "Generating PDF...";
  try {
    await html2pdf().set({
      margin: [12, 12, 12, 12],
      filename: `${currentCase?.caseId || "HaqooqAI"}-Citizen-Draft.pdf`,
      image: { type: "jpeg", quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff" },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait" }
    }).from(paper).save();
  } catch {
    showAlert("Could not generate PDF directly. Use Print PDF -> Save as PDF.");
  } finally {
    btn.disabled = false;
    btnText.textContent = "Download Complaint PDF";
  }
}

function shareWhatsApp() {
  if (!currentCase) return;
  const summary = document.getElementById("resSummary").textContent;
  const rawMsg = `*HaqooqAI Reference: ${currentCase.caseId}*\n\n${summary}\n\n_Draft / Citizen-Reviewed informational summary under Pakistani law._`;
  const msg = document.getElementById("piiRedactToggle")?.checked ? maskSensitivePii(rawMsg) : rawMsg;
  window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank", "noopener,noreferrer");
}

// ============================================================================
// Step 2: Client-Side SHA-256 Hash Preview & Optional Evidence Vault Sealing
// ============================================================================
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || "");
      const idx = raw.indexOf(",");
      resolve(idx >= 0 ? raw.slice(idx + 1) : raw);
    };
    reader.onerror = () => reject(new Error("Failed to read file bytes."));
    reader.readAsDataURL(file);
  });
}

async function handleVaultFilesPreview(event) {
  clearFieldError("errVaultFile");
  const files = Array.from(event.target.files || []).slice(0, 10);
  const preview = [];
  const docType = document.getElementById("intakePracticeArea").value === "land_encroachment"
    ? "title_fard_or_evidence"
    : "supporting_evidence";

  for (const file of files) {
    if (!ALLOWED_VAULT_EXT_RE.test(file.name)) {
      setFieldError("errVaultFile", `Blocked '${file.name}': only PDF, JPG, PNG, and WEBP files are permitted.`);
      continue;
    }
    if (file.size === 0 || file.size > MAX_VAULT_BYTES) {
      setFieldError("errVaultFile", `Rejected '${file.name}': file must be between 1 byte and 4 MB.`);
      continue;
    }
    let sha256 = "";
    try {
      const buf = await file.arrayBuffer();
      const digest = await crypto.subtle.digest("SHA-256", buf);
      sha256 = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
    } catch {
      sha256 = "unavailable";
    }
    preview.push({
      file,
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
      sha256,
      documentType: docType,
      uploadedAt: new Date().toISOString()
    });
  }

  localPreviewFiles = preview;
  renderLocalHashPreviews();
}

function renderLocalHashPreviews() {
  const host = document.getElementById("localHashPreviewList");
  if (!host) return;
  if (!localPreviewFiles.length) {
    host.innerHTML = `<div class="empty-state" style="padding:14px;"><p>No files staged for SHA-256 hash preview. Select a PDF or image above to inspect its cryptographic fingerprint locally.</p></div>`;
    return;
  }
  host.innerHTML = localPreviewFiles.map((f) => `
    <div class="audit-row">
      <strong>Local Hash Preview: ${escapeHtml(f.fileName)}</strong> (${(f.sizeBytes / 1024).toFixed(1)} KB)<br/>
      SHA-256: <code class="mono-code">${escapeHtml(f.sha256)}</code>
    </div>
  `).join("");
}

async function uploadSelectedToVault() {
  clearFieldError("errVaultFile");
  if (!currentCase?.caseId || String(currentCase.caseId).startsWith("OFFLINE-")) {
    setFieldError("errVaultFile", "Evidence Vault sealing requires an online persisted Case ID (run Step 1 online first).");
    return;
  }
  if (!localPreviewFiles.length) {
    setFieldError("errVaultFile", "Select at least one PDF, JPG, PNG, or WEBP file first.");
    return;
  }

  const statusEl = document.getElementById("vaultStatusMsg");
  statusEl.textContent = "Sealing selected files into Evidence Vault...";

  for (const item of localPreviewFiles) {
    try {
      const contentBase64 = await fileToBase64(item.file);
      const resp = await fetch("/api/evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caseId: currentCase.caseId,
          fileName: item.fileName,
          mimeType: item.mimeType,
          contentBase64,
          documentType: item.documentType,
          consentToken: currentCase.consentToken || undefined
        })
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Seal failed.");
      sealedEvidenceList.unshift(data.evidence);
    } catch (err) {
      setFieldError("errVaultFile", err?.message || `Failed to seal ${item.fileName}.`);
    }
  }

  localPreviewFiles = [];
  document.getElementById("vaultFileUploadInput").value = "";
  statusEl.textContent = `Sealed ${sealedEvidenceList.length} file(s) with immutable SHA-256 chain-of-custody.`;
  renderLocalHashPreviews();
  renderSealedEvidenceList();
}

async function verifySealedEvidence(btnEl) {
  const evidenceId = btnEl?.dataset?.evidenceId;
  if (!evidenceId || !currentCase?.caseId) return;
  const file = document.getElementById(`verify-file-${evidenceId}`)?.files?.[0];
  const outEl = document.getElementById(`verify-res-${evidenceId}`);

  if (!file) {
    outEl.textContent = "Choose a file to compare.";
    return;
  }
  if (!ALLOWED_VAULT_EXT_RE.test(file.name) || file.size > MAX_VAULT_BYTES) {
    outEl.textContent = "Invalid file type or > 4 MB.";
    return;
  }

  outEl.textContent = "Verifying...";
  try {
    const contentBase64 = await fileToBase64(file);
    const resp = await fetch("/api/evidence/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caseId: currentCase.caseId,
        evidenceId,
        fileName: file.name,
        mimeType: file.type,
        contentBase64,
        consentToken: currentCase.consentToken || undefined
      })
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || "Verification failed.");
    outEl.innerHTML = data.verified
      ? `<span class="emerald-badge">MATCH — Untampered</span>`
      : `<span class="gold-badge" style="background:#fef2f2;color:#991b1b;">TAMPERED</span>`;
  } catch (err) {
    outEl.textContent = err?.message || "Verification failed.";
  }
}

function renderSealedEvidenceList() {
  const host = document.getElementById("sealedEvidenceList");
  if (!host) return;
  if (!sealedEvidenceList.length) {
    host.innerHTML = "";
    return;
  }
  host.innerHTML = sealedEvidenceList.map((e) => `
    <div class="audit-row">
      <div style="display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;">
        <strong>Sealed: ${escapeHtml(e.fileName)} (v${escapeHtml(e.version)})</strong>
        <span class="emerald-badge">${escapeHtml(e.evidenceId)} • ${escapeHtml(e.uploaderRole)}</span>
      </div>
      <div style="margin-top:4px;">SHA-256: <code class="mono-code">${escapeHtml(e.sha256)}</code></div>
      <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
        <input id="verify-file-${escapeHtml(e.evidenceId)}" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" style="font-size:11px;" />
        <button type="button" class="btn btn-secondary" data-evidence-id="${escapeHtml(e.evidenceId)}" style="padding:4px 10px;font-size:11px;" onclick="verifySealedEvidence(this)">Verify Integrity</button>
        <span id="verify-res-${escapeHtml(e.evidenceId)}" style="font-size:11.5px;"></span>
      </div>
    </div>
  `).join("");
}

// ============================================================================
// Recommended Advocates & Opt-In Consent + Instant Revocation
// ============================================================================
async function loadRecommendedAdvocates({ province, district, tehsilOrArea, practiceArea }) {
  const listEl = document.getElementById("advocatesList");
  listEl.innerHTML = `<p class="loading-caption">Matching Advocates strictly by jurisdiction (${escapeHtml(district)}, ${escapeHtml(province)}), practice area, and availability...</p>`;

  try {
    const params = new URLSearchParams({ province, district, tehsilOrArea, practiceArea });
    const resp = await fetch(`/api/advocates?${params.toString()}`, { cache: "no-store" });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || "Failed to load advocates.");

    const advocates = Array.isArray(data.advocates) ? data.advocates : [];
    if (!advocates.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <h4>No Advocates Currently Marked Available in ${escapeHtml(district)}, ${escapeHtml(province)}</h4>
          <p>HaqooqAI never shows paid ads or out-of-jurisdiction lead rankings. Check the District Bar Legal Aid desk on the map below.</p>
          <button type="button" class="btn btn-secondary" onclick="showAllPakistanDirectory()">View Bar Legal Aid Map</button>
        </div>`;
      return;
    }

    listEl.innerHTML = advocates.map((adv) => `
      <article class="advocate-card">
        <div class="advocate-top">
          <div>
            <span class="emerald-badge">${escapeHtml(adv.matchReason)}</span>
            <h4>${escapeHtml(adv.name)}</h4>
            <p class="advocate-meta">Bar ID: <code class="mono-code">${escapeHtml(adv.barCouncilId)}</code> • Available Now • Languages: ${escapeHtml((adv.languages || []).join(", "))}</p>
            <p class="advocate-addr">${escapeHtml(adv.chamberAddress)}</p>
          </div>
          <div class="advocate-actions">
            <button type="button" class="btn btn-navy" data-adv-id="${escapeHtml(adv.id)}" data-adv-name="${escapeHtml(adv.name)}" onclick="selectAdvocateFromBtn(this)">
              Share Brief with Consent
            </button>
          </div>
        </div>
        <div class="anti-solicitation-box">
          <strong>Anti-Solicitation &amp; Zero-Fee Disclosure:</strong> ${escapeHtml(adv.antiSolicitationDisclosure)}
        </div>
      </article>
    `).join("");
  } catch (err) {
    listEl.innerHTML = `<div class="alert-box"><span>${escapeHtml(err?.message || "Unable to load advocates.")}</span></div>`;
  }
}

async function selectAdvocateFromBtn(btnEl) {
  const advId = btnEl?.dataset?.advId || null;
  const advName = btnEl?.dataset?.advName || null;
  document.getElementById("consentToggle").checked = true;
  await handleConsentToggle(advId, advName);
}

async function handleConsentToggle(advocateId = null, advocateName = null) {
  if (!currentCase?.caseId || String(currentCase.caseId).startsWith("OFFLINE-")) {
    showAlert("Online Case ID is required before sharing with Advocate Chamber OS.");
    document.getElementById("consentToggle").checked = false;
    return;
  }

  const consentGiven = document.getElementById("consentToggle").checked;
  if (!consentGiven) {
    await revokeAccessInstant();
    return;
  }

  const statusEl = document.getElementById("consentStatusBox");
  statusEl.textContent = "Recording explicit consent...";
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
    if (!resp.ok) throw new Error(data?.error || "Consent update failed.");

    currentCase = data.case;
    renderConsentPanel(advocateName);
  } catch (err) {
    document.getElementById("consentToggle").checked = Boolean(currentCase?.consentGiven);
    showAlert(err?.message || "Could not update consent.");
  }
}

async function revokeAccessInstant() {
  if (!currentCase?.caseId || !currentCase?.consentToken) {
    document.getElementById("consentToggle").checked = false;
    return;
  }
  const reason = (document.getElementById("revokeReasonInput")?.value || "").trim() || "Citizen clicked Revoke Access.";
  try {
    const resp = await fetch("/api/cases", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caseId: currentCase.caseId,
        action: "revoke_consent",
        consentToken: currentCase.consentToken,
        reason
      })
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error || "Consent revocation failed.");
    currentCase = data.case;
    renderConsentPanel();
    showAlert("Access revoked immediately. Chamber docket access terminated.", "info");
  } catch (err) {
    document.getElementById("consentToggle").checked = Boolean(currentCase?.consentGiven);
    showAlert(err?.message || "Failed to revoke access.");
  }
}

function renderConsentPanel(advocateName = null) {
  const toggle = document.getElementById("consentToggle");
  const statusBox = document.getElementById("consentStatusBox");
  const auditEl = document.getElementById("consentAuditPreview");
  const pill = document.getElementById("resConsentPill");
  if (!currentCase) return;

  toggle.checked = Boolean(currentCase.consentGiven);
  if (pill) {
    pill.textContent = currentCase.consentGiven ? "Consent Active (Shared)" : "Private (Not Shared)";
    pill.className = currentCase.consentGiven ? "emerald-badge" : "navy-code-badge";
  }

  if (currentCase.consentGiven) {
    statusBox.className = "consent-status granted";
    statusBox.innerHTML = `
      <strong>Consent Granted</strong> — Case <code class="mono-code">${escapeHtml(currentCase.caseId)}</code> is active in <strong>Advocate Chamber OS (/chamber)</strong>${advocateName ? ` for <em>${escapeHtml(advocateName)}</em>` : ""}.
      <div style="margin-top:6px;">Consent Token: <code class="mono-code">${escapeHtml(currentCase.consentToken)}</code></div>
      <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <input id="revokeReasonInput" type="text" class="text-input" style="flex:1;min-width:180px;padding:6px 10px;font-size:12px;" placeholder="Optional revocation reason..." />
        <button type="button" id="revokeConsentBtn" class="btn btn-danger-solid" onclick="revokeAccessInstant()">Revoke Access</button>
      </div>
    `;
  } else {
    statusBox.className = "consent-status private";
    statusBox.innerHTML = `
      <strong>Private (Not Shared)</strong> — ${currentCase.consentRevokedAt ? `Access revoked at <code class="mono-code">${escapeHtml(currentCase.consentRevokedAt)}</code>.` : "Consent is OFF."} Case <code class="mono-code">${escapeHtml(currentCase.caseId)}</code> is excluded from Advocate Chamber OS (/chamber).
    `;
  }

  const logs = Array.isArray(currentCase.auditLog) ? currentCase.auditLog : [];
  auditEl.innerHTML = logs.slice(-5).reverse().map((l) => `
    <div class="audit-row">
      <code class="mono-code">${escapeHtml(l.timestamp)}</code> • <strong>${escapeHtml(l.action)}</strong> — ${escapeHtml(l.details)}
    </div>
  `).join("");
}

// ============================================================================
// Desktop Right Drawers (Helplines & Get App — Zero Dark-Flash) & PWA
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
    { key: "police", label: "Police & Rescue" },
    { key: "cyber", label: "Cyber & Fraud" },
    { key: "rights", label: "Women, Child & Rights" },
    { key: "ombudsman", label: "Ombudsman & Anti-Corruption" },
    { key: "utilities", label: "Consumer & Utilities" }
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
    `Showing ${filtered.length} of ${HELPLINES_DIRECTORY.length} verified Pakistani helplines`;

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
          <span>Hours: ${escapeHtml(h.hours)}</span>
          <span>Jurisdiction: ${escapeHtml(h.jurisdiction)}</span>
        </div>
        <a href="tel:${escapeHtml(h.number.replace(/[^0-9+]/g, ""))}" class="btn btn-emerald full-width" style="margin-top:10px;">
          Call Now (${escapeHtml(h.number)})
        </a>
      </div>
    </article>
  `).join("") || `<div class="empty-state"><h4>No Matching Helplines</h4><p>No helplines match "${escapeHtml(q)}".</p><button type="button" class="btn btn-secondary" onclick="document.getElementById('helplineSearchInput').value=''; setHelplineCategory('all');">Reset Search</button></div>`;
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const s = document.getElementById("pwaInstallStatus");
  if (s) s.textContent = "Ready for 1-tap PWA installation.";
});

async function triggerPWAInstall() {
  const s = document.getElementById("pwaInstallStatus");
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const res = await deferredInstallPrompt.userChoice;
    s.textContent = res.outcome === "accepted" ? "HaqooqAI installed on your device." : "Installation cancelled.";
    deferredInstallPrompt = null;
  } else {
    s.textContent = "Use your browser menu (Share / ⋮) and choose 'Install App' or 'Add to Home Screen'.";
  }
}

// ============================================================================
// Interactive All-Pakistan Courts, FIA & Police Map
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
  const color = type === "court" ? "#0F172A" : type === "legal" ? "#D97706" : "#B91C1C";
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
  setMapStatus(`Showing ${allLoadedPlaces.length} verified Pakistani Courts & FIA/NCCIA Offices.`);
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
  setMapStatus(`Searching OpenStreetMap for "${q}" in Pakistan...`);
  try {
    const resp = await fetch(`https://nominatim.openstreetmap.org/search?format=json&countrycodes=pk&q=${encodeURIComponent(q)}&limit=1`);
    const data = await resp.json();
    if (!Array.isArray(data) || !data.length) return setMapStatus(`No location found for "${q}".`);
    activeCityKey = "";
    renderCityQuickButtons();
    await loadLegalFacilitiesNear(parseFloat(data[0].lat), parseFloat(data[0].lon), data[0].display_name.split(",")[0], 13);
  } catch {
    setMapStatus("Location lookup failed.");
  }
}

function findNearestByGPS(isAuto = false) {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      activeCityKey = "";
      renderCityQuickButtons();
      loadLegalFacilitiesNear(pos.coords.latitude, pos.coords.longitude, "Your GPS Location", 13);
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
          type = "court"; badge = "Court / Tribunal";
        } else if (tags.office === "lawyer" || /\b(fia|nccia|cyber|bar|legal|ombudsman|advocate)\b/i.test(txt)) {
          type = "legal"; badge = "FIA / Bar / Legal";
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
  setMapStatus(`Near ${label}: ${allLoadedPlaces.length} Courts, FIA/Bar Offices & Police Stations found.`);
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
    marker.bindPopup(`<strong>${escapeHtml(p.name)}</strong><br/><small>${escapeHtml(p.badge)} • ${escapeHtml(p.address)}</small><br/><a href="${gmaps}" target="_blank" rel="noopener noreferrer" style="color:#047857;font-weight:700;">Get Directions (Google Maps) &rarr;</a>`);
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
        <a href="${gmaps}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">Get Directions &rarr;</a>
      </div>`;
  }).join("") || `
    <div class="empty-state" style="padding:14px;">
      <h4>No Locations Match Filter</h4>
      <p>Switch back to All locations or select another city.</p>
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
  const appDate = document.getElementById("applicantDate");
  const incDate = document.getElementById("intakeIncidentDate");
  const tlDate = document.getElementById("tlDateInput");
  if (appDate) appDate.value = today;
  if (incDate) {
    incDate.max = today;
    incDate.value = today;
  }
  if (tlDate) tlDate.value = today;

  syncTimelineWithIncident();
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
