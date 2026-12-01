// ============================================================================
// HaqooqAI Frontend Controller (PWA + Legal Analyzer + Helplines + Map + PDF)
// ============================================================================
let currentLang = "en";
let currentAnalysis = null;
let deferredInstallPrompt = null;

// Interactive Map State
let leafletMap = null;
let mapMarkersLayer = null;
let mapRefCoords = null;
let activeCityKey = "all";
let activeCategoryFilter = "all";
let allLoadedPlaces = [];
let markerRefsById = {};

// Helplines Directory State
let activeHelplineCat = "all";

const HELPLINES_DIRECTORY = [
  // Police & Rescue
  { number: "15", category: "police", categoryLabel: "Police & Rescue", title: "Police Madadgar", desc: "Immediate emergency police response for crime, theft, threats, and FIR assistance.", hours: "24/7", jurisdiction: "Nationwide" },
  { number: "1122", category: "police", categoryLabel: "Police & Rescue", title: "Rescue 1122 Emergency", desc: "Emergency ambulance, fire brigade, road accident, and disaster rescue services.", hours: "24/7", jurisdiction: "Provincial / Nationwide" },
  { number: "911", category: "police", categoryLabel: "Police & Rescue", title: "PEHEL-911 National Emergency", desc: "Unified national emergency helpline routing urgent calls across police, rescue, and fire agencies.", hours: "24/7", jurisdiction: "All Pakistan" },
  { number: "130", category: "police", categoryLabel: "Police & Rescue", title: "Motorway Police (NHMP)", desc: "Emergency breakdown, accident, and highway crime reporting on National Highways & Motorways.", hours: "24/7", jurisdiction: "Highways & Motorways" },

  // Cyber Crime & Financial Fraud
  { number: "1991", category: "cyber", categoryLabel: "Cyber & Fraud", title: "FIA / NCCIA Cyber Crime Wing", desc: "Report PECA 2016 cybercrime, online harassment, fake profiles, hacking, and digital blackmail.", hours: "24/7", jurisdiction: "All Pakistan" },
  { number: "051-9106384", category: "cyber", categoryLabel: "Cyber & Fraud", title: "FIA Cyber Crime HQ (NR3C)", desc: "Central FIA / NCCIA Cyber Crime complaint inquiry and case follow-up desk.", hours: "Mon–Fri (9 AM–5 PM)", jurisdiction: "Islamabad HQ / Nationwide" },
  { number: "0800-55055", category: "cyber", categoryLabel: "Cyber & Fraud", title: "Banking & Telecom Scam Helpline", desc: "Toll-free PTA/telecom scam reporting & fraudulent SIM/IMEI blocking for OTP and JazzCash/bank scams.", hours: "9 AM–9 PM (7 Days)", jurisdiction: "Nationwide" },
  { number: "021-111-727-273", category: "cyber", categoryLabel: "Cyber & Fraud", title: "SBP Banking Fraud & Consumer Desk", desc: "State Bank of Pakistan consumer protection desk for unauthorized bank transfers and card disputes.", hours: "Mon–Fri (9 AM–5 PM)", jurisdiction: "Nationwide" },

  // Women, Child & Human Rights
  { number: "1099", category: "rights", categoryLabel: "Women, Child & Rights", title: "Ministry of Human Rights Free Legal Advice", desc: "Free legal advice, human rights violation reporting, and citizen legal aid referrals.", hours: "24/7 Hotline", jurisdiction: "Nationwide" },
  { number: "1094", category: "rights", categoryLabel: "Women, Child & Rights", title: "Sindh Women & Legal Aid Helpline", desc: "Support for women facing domestic violence, harassment, forced marriage, and legal aid needs.", hours: "24/7", jurisdiction: "Sindh Province" },
  { number: "1043", category: "rights", categoryLabel: "Women, Child & Rights", title: "Punjab Women Protection Helpline (PCSW)", desc: "Legal guidance, shelter referral, and protection against domestic abuse and workplace harassment.", hours: "24/7", jurisdiction: "Punjab Province" },
  { number: "1121", category: "rights", categoryLabel: "Women, Child & Rights", title: "Zainab Alert / Child Protection Helpline", desc: "Immediate reporting of missing, abducted, or abused children under Zainab Alert Act 2020.", hours: "24/7", jurisdiction: "Nationwide" },
  { number: "1098", category: "rights", categoryLabel: "Women, Child & Rights", title: "Madadgaar National Helpline", desc: "Crisis counseling, legal guidance, and emergency support for women and children in distress.", hours: "24/7", jurisdiction: "Nationwide" },

  // Ombudsman & Anti-Corruption
  { number: "1055", category: "ombudsman", categoryLabel: "Ombudsman & Anti-Corruption", title: "Wafaqi Mohtasib (Federal Ombudsman)", desc: "Free complaints against federal bodies (NADRA, WAPDA, SNGPL, Passport Office, Pakistan Post).", hours: "Mon–Fri (9 AM–5 PM)", jurisdiction: "Nationwide (Federal)" },
  { number: "1020", category: "ombudsman", categoryLabel: "Ombudsman & Anti-Corruption", title: "Provincial Ombudsman Sindh", desc: "Maladministration complaints against Sindh provincial government departments and authorities.", hours: "Mon–Fri (9 AM–5 PM)", jurisdiction: "Sindh Province" },
  { number: "0800-00100", category: "ombudsman", categoryLabel: "Ombudsman & Anti-Corruption", title: "Anti-Corruption Helpline", desc: "Report bribery, extortion, illegal gratification, or abuse of authority by public officials.", hours: "Office Hours / 24/7 Log", jurisdiction: "Provincial / Nationwide" },
  { number: "1056", category: "ombudsman", categoryLabel: "Ombudsman & Anti-Corruption", title: "Federal Tax Ombudsman / Facilitation", desc: "Complaints regarding FBR tax maladministration, delayed refunds, and Ombudsman public facilitation.", hours: "Mon–Fri (9 AM–5 PM)", jurisdiction: "Nationwide (Federal)" },

  // Consumer & Public Utilities
  { number: "0800-00800", category: "utilities", categoryLabel: "Consumer & Utilities", title: "NEPRA Power Complaints Helpline", desc: "Escalate unresolved electricity overbilling, defective meters, and DISCO/K-Electric grievances.", hours: "Office Hours", jurisdiction: "Nationwide" },
  { number: "1199", category: "utilities", categoryLabel: "Consumer & Utilities", title: "Sui Gas Emergency Helpline", desc: "Urgent reporting of gas leaks, pipeline hazards, pressure drops, and emergency shutdowns.", hours: "24/7", jurisdiction: "Nationwide (SNGPL / SSGC)" }
];

const HELPLINE_CATEGORIES = [
  { key: "all", label: "All (19)" },
  { key: "police", label: "Police & Rescue" },
  { key: "cyber", label: "Cyber & Fraud" },
  { key: "rights", label: "Women, Child & Rights" },
  { key: "ombudsman", label: "Ombudsman & Anti-Corruption" },
  { key: "utilities", label: "Consumer & Utilities" }
];

const PAKISTAN_CITIES = {
  all: { name: "All Pakistan", lat: 30.3753, lng: 69.3451, zoom: 5 },
  islamabad: { name: "Islamabad", lat: 33.7100, lng: 73.0600, zoom: 12 },
  lahore: { name: "Lahore", lat: 31.5640, lng: 74.3146, zoom: 12 },
  karachi: { name: "Karachi", lat: 24.8607, lng: 67.0011, zoom: 12 },
  hyderabad: { name: "Hyderabad", lat: 25.3885, lng: 68.3660, zoom: 13 },
  rawalpindi: { name: "Rawalpindi", lat: 33.5840, lng: 73.0670, zoom: 13 },
  peshawar: { name: "Peshawar", lat: 34.0080, lng: 71.5450, zoom: 13 },
  quetta: { name: "Quetta", lat: 30.1950, lng: 67.0110, zoom: 13 },
  multan: { name: "Multan", lat: 30.2100, lng: 71.4700, zoom: 13 },
  faisalabad: { name: "Faisalabad", lat: 31.4220, lng: 73.0820, zoom: 13 },
  sukkur: { name: "Sukkur", lat: 27.7052, lng: 68.8574, zoom: 13 }
};

const VERIFIED_DIRECTORY = [
  { id: "dir-sc-isb", name: "Supreme Court of Pakistan (Principal Seat)", type: "court", badge: "Apex Court", city: "Islamabad", address: "Constitution Avenue, Sector G-5/2, Islamabad", lat: 33.7235, lng: 73.0985 },
  { id: "dir-ihc-isb", name: "Islamabad High Court (IHC)", type: "court", badge: "High Court", city: "Islamabad", address: "Constitution Avenue, Sector G-5/2, Islamabad", lat: 33.7215, lng: 73.0965 },
  { id: "dir-dc-isb", name: "District & Sessions Courts Islamabad", type: "court", badge: "District Court", city: "Islamabad", address: "Sector G-11/4, Islamabad", lat: 33.6666, lng: 72.9990 },
  { id: "dir-fia-isb", name: "FIA / NCCIA Cyber Crime Headquarters", type: "legal", badge: "FIA / NCCIA", city: "Islamabad", address: "NPF Building, Sector G-10/4, Islamabad", lat: 33.6795, lng: 73.0185 },
  { id: "dir-lhc-lhr", name: "Lahore High Court (Principal Seat)", type: "court", badge: "High Court", city: "Lahore", address: "Mall Road, Lahore", lat: 31.5640, lng: 74.3146 },
  { id: "dir-dc-lhr", name: "District & Sessions Courts (Aiwan-e-Adl) Lahore", type: "court", badge: "District Court", city: "Lahore", address: "Lower Mall, Near GCU, Lahore", lat: 31.5738, lng: 74.3058 },
  { id: "dir-fia-lhr", name: "FIA / NCCIA Cyber Crime Circle Lahore", type: "legal", badge: "FIA / NCCIA", city: "Lahore", address: "8-B, Block G, Gulberg II, Lahore", lat: 31.5190, lng: 74.3510 },
  { id: "dir-shc-khi", name: "Sindh High Court (Principal Seat)", type: "court", badge: "High Court", city: "Karachi", address: "Court Road, Saddar, Karachi", lat: 24.8559, lng: 67.0206 },
  { id: "dir-cc-khi", name: "City Courts (District & Sessions Courts Karachi)", type: "court", badge: "District Court", city: "Karachi", address: "M.A. Jinnah Road, Saddar, Karachi", lat: 24.8535, lng: 67.0075 },
  { id: "dir-fia-khi", name: "FIA / NCCIA Cyber Crime Circle Karachi", type: "legal", badge: "FIA / NCCIA", city: "Karachi", address: "Near Darul Sehat Hospital, Gulistan-e-Johar, Karachi", lat: 24.9180, lng: 67.1290 },
  { id: "dir-shc-hyd", name: "Sindh High Court (Circuit Bench Hyderabad)", type: "court", badge: "High Court Bench", city: "Hyderabad", address: "Thandi Sarak, Hyderabad", lat: 25.3885, lng: 68.3660 },
  { id: "dir-dc-hyd", name: "District & Sessions Courts Hyderabad", type: "court", badge: "District Court", city: "Hyderabad", address: "Civil Lines / Thandi Sarak, Hyderabad", lat: 25.3872, lng: 68.3645 },
  { id: "dir-fia-hyd", name: "FIA / NCCIA Cyber Crime Reporting Center Hyderabad", type: "legal", badge: "FIA / NCCIA", city: "Hyderabad", address: "Plot A-100, SITE Area, Hyderabad", lat: 25.3740, lng: 68.3780 },
  { id: "dir-dc-rwp", name: "District & Sessions Courts (Katchery) Rawalpindi", type: "court", badge: "District Court", city: "Rawalpindi", address: "Katchery Chowk, Rawalpindi", lat: 33.5785, lng: 73.0695 },
  { id: "dir-fia-rwp", name: "FIA / NCCIA Cyber Crime Center Rawalpindi", type: "legal", badge: "FIA / NCCIA", city: "Rawalpindi", address: "7A West Service Road, Gulzar-e-Quaid, Rawalpindi", lat: 33.5975, lng: 73.1285 },
  { id: "dir-phc-pew", name: "Peshawar High Court (Principal Seat)", type: "court", badge: "High Court", city: "Peshawar", address: "Khyber Road, Peshawar", lat: 34.0068, lng: 71.5535 },
  { id: "dir-fia-pew", name: "FIA / NCCIA Cyber Crime Center Peshawar", type: "legal", badge: "FIA / NCCIA", city: "Peshawar", address: "Hayatabad Phase V, Peshawar", lat: 33.9935, lng: 71.4390 },
  { id: "dir-bhc-qta", name: "High Court of Balochistan (Principal Seat)", type: "court", badge: "High Court", city: "Quetta", address: "Zarghoon Road, Quetta", lat: 30.1935, lng: 67.0095 },
  { id: "dir-fia-qta", name: "FIA / NCCIA Cyber Crime Center Quetta", type: "legal", badge: "FIA / NCCIA", city: "Quetta", address: "105 Shabo Road, Quetta", lat: 30.2055, lng: 67.0185 },
  { id: "dir-lhc-mux", name: "Lahore High Court (Multan Bench)", type: "court", badge: "High Court Bench", city: "Multan", address: "High Court Road, Multan", lat: 30.1915, lng: 71.4545 },
  { id: "dir-dc-fsd", name: "District & Sessions Courts Faisalabad", type: "court", badge: "District Court", city: "Faisalabad", address: "Circular Road, Faisalabad", lat: 31.4215, lng: 73.0815 },
  { id: "dir-shc-suk", name: "Sindh High Court (Circuit Bench Sukkur)", type: "court", badge: "High Court Bench", city: "Sukkur", address: "Queens Road, Sukkur", lat: 27.7052, lng: 68.8574 }
];

const QUICK_SCENARIOS = [
  {
    label: "FIR Darj Nahi Ho Rahi",
    en: "My motorcycle was snatched at gunpoint yesterday and the area Police Station (SHO) is refusing to register my FIR.",
    roman_urdu: "Kal meri motorcycle cheen li gayi thi aur ilaqay ka Thana (SHO) meri FIR darj karne se inkar kar raha hai."
  },
  {
    label: "Online Fraud / FIA Cyber Crime",
    en: "Someone impersonated my bank helpline, got my OTP, and stole Rs. 50,000 via JazzCash/online banking fraud.",
    roman_urdu: "Kisi ne bank helpline ka numainda ban kar OTP liya aur mere JazzCash / bank account se Rs. 50,000 fraud se nikal liye."
  },
  {
    label: "Tenant / Kirayedar Dispute",
    en: "My landlord is threatening illegal eviction and disconnecting electricity without a Rent Controller order despite a valid tenancy agreement.",
    roman_urdu: "Mera makan malik bina Rent Controller ke order ke zabardasti ghar khali karwane ki dhamki de raha hai aur bijli kaat raha hai."
  },
  {
    label: "Salary Not Paid",
    en: "My employer terminated me without notice and has withheld my last 3 months of earned salary in Pakistan.",
    roman_urdu: "Meri company ne mujhe bina notice naukri se nikal diya aur meri pichlay 3 maheenay ki tankhwah rok li hai."
  },
  {
    label: "Harassment / PECA 2016",
    en: "Someone created a fake social media profile with my photos and is harassing and blackmailing me online.",
    roman_urdu: "Kisi ne meri tasveerain use kar ke fake social media account banaya hai aur mujhe online harass aur blackmail kar raha hai."
  }
];

const UI_TEXT = {
  en: {
    logoSubtitle: "Pakistani Legal Rights & Law Assistant",
    helplinesBtnLabel: "Helplines Directory (18+)",
    getAppBtnLabel: "Get App",
    heroEyebrow: "ISLAMIC REPUBLIC OF PAKISTAN • CITIZEN LEGAL INTELLIGENCE",
    heroTitle: "Authoritative Pakistani Legal Guidance & Official Applications",
    heroSubtitle: "Describe your legal situation in everyday English or Roman Urdu. Verify applicable Pakistani laws, constitutional rights, practical steps, and generate an official A4 application PDF.",
    tbConstitution: "Constitution of Pakistan 1973",
    tbPpcCrpc: "PPC & CrPC",
    tbPeca: "PECA Cyber Law",
    tbDraft: "Instant A4 Legal Draft",
    inputLabel: "Describe your legal problem",
    heroHelplineQuickText: "Emergency? Open Helplines Directory (18+) →",
    inputPlaceholder: "Example: Police is refusing to register my FIR, or someone scammed Rs. 50,000 from my JazzCash account...",
    chipsLabel: "Quick Legal Scenarios (Tap to autofill)",
    inputHintText: "Confidential guidance grounded in verified Pakistani statutes.",
    analyzeBtnText: "Analyze Legal Rights",
    loadingText: "Verifying Pakistani Constitution 1973, PPC 1860, CrPC 1898 & PECA 2016...",
    resSummaryBadge: "Legal Assessment",
    shareWaBtnText: "Share on WhatsApp",
    secLawsTitle: "Applicable Pakistani Laws",
    secRightsTitle: "Your Constitutional Rights",
    secPenaltyTitle: "Penalty, Fine & Bail Status",
    secForumTitle: "Nearest Relevant Authority / Forum",
    secStepsTitle: "Step-by-Step Action Plan",
    secDraftTitle: "Official Legal Application A4 Generator",
    secDraftSubtitle: "Enter your particulars below to personalize the formal application, edit if needed, and download an official A4 PDF or print.",
    copyDraftBtnText: "Copy Draft",
    downloadPdfBtnText: "Download Official PDF",
    printAppBtnText: "Print Application",
    mapTitle: "Nearest Authority, Court, FIA / NCCIA & Police Station",
    mapSubtitle: "Locate High Courts, District Courts, Bar Offices, FIA Cyber Crime Wings, and Police Stations across Pakistan.",
    findCourtBtnText: "Use My GPS Location",
    nearbyListTitle: "Nearby Authorities & Courts"
  },
  roman_urdu: {
    logoSubtitle: "Pakistani Qanooni Haqooq Assistant",
    helplinesBtnLabel: "Helplines Directory (18+)",
    getAppBtnLabel: "App Hasil Karein",
    heroEyebrow: "ISLAMI JAMHOORIA PAKISTAN • CITIZEN LEGAL INTELLIGENCE",
    heroTitle: "Pakistan Mein Mustanad Qanooni Rehnumai aur Tayyar Darkhwast",
    heroSubtitle: "Apna masla English ya Roman Urdu mein likhein. Mutalliqa Pakistani qawaneen, aaeeni haqooq, amli iqdamat aur official A4 darkhwast PDF hasil karein.",
    tbConstitution: "Aaeen-e-Pakistan 1973",
    tbPpcCrpc: "PPC aur CrPC",
    tbPeca: "PECA Cyber Law",
    tbDraft: "Fori A4 Legal Draft",
    inputLabel: "Apna qanooni masla yahan likhein",
    heroHelplineQuickText: "Emergency? Helplines Directory (18+) Kholein →",
    inputPlaceholder: "Misal: Thana FIR darj nahi kar raha, ya kisi ne JazzCash se Rs. 50,000 ka online fraud kiya hai...",
    chipsLabel: "Aam Qanooni Masail (Click kar ke azmayein)",
    inputHintText: "Aap ki maloomat mehfooz hain aur mustanad Pakistani qawaneen par mabni hain.",
    analyzeBtnText: "Qanooni Mashwara Hasil Karein",
    loadingText: "Aaeen-e-Pakistan 1973, PPC 1860, CrPC 1898 aur PECA 2016 ka jaiza liya ja raha hai...",
    resSummaryBadge: "Qanooni Jaiza",
    shareWaBtnText: "WhatsApp Share",
    secLawsTitle: "Laagu Hone Wale Pakistani Qawaneen",
    secRightsTitle: "Aap Ke Aaeeni Haqooq (Constitutional Rights)",
    secPenaltyTitle: "Saza, Jurmana aur Zamanat (Bail)",
    secForumTitle: "Mutalliqa Idara / Adalat / FIA",
    secStepsTitle: "Marhala-war Amli Iqdamat",
    secDraftTitle: "Official A4 Darkhwast PDF Generator",
    secDraftSubtitle: "Apni maloomat darj karein aur tayyar darkhwast ko A4 PDF mein download ya print karein.",
    copyDraftBtnText: "Copy Karein",
    downloadPdfBtnText: "Official PDF Download",
    printAppBtnText: "Print Darkhwast",
    mapTitle: "Qareebi Adalat, FIA / NCCIA aur Thana Dhoondein",
    mapSubtitle: "Poore Pakistan mein High Courts, District Courts, FIA Cyber Crime Offices aur Police Stations talash karein.",
    findCourtBtnText: "Meri GPS Location Use Karein",
    nearbyListTitle: "Qareebi Adalatein aur Idaray"
  }
};

// ============================================================================
// Utilities & Language Toggle
// ============================================================================
function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showAlert(message, type = "error") {
  const banner = document.getElementById("alertBanner");
  const box = document.getElementById("alertBox");
  box.className = type === "info" ? "alert-box info" : "alert-box";
  box.innerHTML = `<span>${escapeHtml(message)}</span><button type="button" onclick="hideAlert()" style="border:none;background:transparent;font-size:18px;cursor:pointer;">&times;</button>`;
  banner.classList.remove("hidden");
}

function hideAlert() {
  document.getElementById("alertBanner").classList.add("hidden");
}

function setLanguage(lang) {
  currentLang = lang === "roman_urdu" ? "roman_urdu" : "en";
  document.getElementById("langEnBtn").classList.toggle("active", currentLang === "en");
  document.getElementById("langUrBtn").classList.toggle("active", currentLang === "roman_urdu");

  const dict = UI_TEXT[currentLang];
  Object.keys(dict).forEach((id) => {
    if (id === "inputPlaceholder") return;
    const el = document.getElementById(id);
    if (el) el.textContent = dict[id];
  });
  document.getElementById("issueInput").placeholder = dict.inputPlaceholder;
  renderScenarioChips();
}

function renderScenarioChips() {
  document.getElementById("chipsContainer").innerHTML = QUICK_SCENARIOS.map(
    (item, idx) => `<button type="button" class="chip-btn" onclick="selectScenario(${idx})">${escapeHtml(item.label)}</button>`
  ).join("");
}

function selectScenario(idx) {
  const item = QUICK_SCENARIOS[idx];
  if (!item) return;
  const input = document.getElementById("issueInput");
  input.value = currentLang === "roman_urdu" ? item.roman_urdu : item.en;
  input.focus();
}

// ============================================================================
// Comprehensive Helplines Directory Modal (18+ Official Numbers)
// ============================================================================
function openHelplinesModal() {
  openModal("helplinesModal");
  renderHelplinePills();
  renderHelplineDirectory();
}

function setHelplineCategory(catKey) {
  activeHelplineCat = catKey;
  renderHelplinePills();
  renderHelplineDirectory();
}

function renderHelplinePills() {
  const container = document.getElementById("helplineCategoryPills");
  container.innerHTML = HELPLINE_CATEGORIES.map((c) => `
    <button type="button" class="filter-pill ${c.key === activeHelplineCat ? "active" : ""}" onclick="setHelplineCategory('${c.key}')">
      ${escapeHtml(c.label)}
    </button>
  `).join("");
}

function renderHelplineDirectory() {
  const q = (document.getElementById("helplineSearchInput")?.value || "").trim().toLowerCase();
  const filtered = HELPLINES_DIRECTORY.filter((item) => {
    const matchesCat = activeHelplineCat === "all" || item.category === activeHelplineCat;
    if (!matchesCat) return false;
    if (!q) return true;
    const haystack = `${item.number} ${item.title} ${item.desc} ${item.categoryLabel} ${item.jurisdiction}`.toLowerCase();
    return haystack.includes(q);
  });

  document.getElementById("helplineDirectoryCount").textContent =
    `Showing ${filtered.length} of ${HELPLINES_DIRECTORY.length} verified Pakistani helplines`;

  const grid = document.getElementById("helplinesDirectoryGrid");
  if (!filtered.length) {
    grid.innerHTML = `<div class="bento-card">No helplines match "${escapeHtml(q)}". Try another keyword or select "All (19)".</div>`;
    return;
  }

  grid.innerHTML = filtered.map((h) => {
    const cleanTel = h.number.replace(/[^0-9+]/g, "");
    return `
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
          <a href="tel:${escapeHtml(cleanTel)}" class="btn btn-emerald full-width" style="margin-top:10px;">
            Call Now (${escapeHtml(h.number)})
          </a>
        </div>
      </article>
    `;
  }).join("");
}

// ============================================================================
// Modals & PWA Installation
// ============================================================================
function openModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.remove("hidden");
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.add("hidden");
}

function backdropClose(event, id) {
  if (event.target && event.target.id === id) closeModal(id);
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const status = document.getElementById("pwaInstallStatus");
  if (status) status.textContent = "Ready for 1-tap installation on this device.";
});

async function triggerPWAInstall() {
  const status = document.getElementById("pwaInstallStatus");
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    status.textContent = choice.outcome === "accepted"
      ? "HaqooqAI installed! You can launch it from your home screen."
      : "Installation dismissed. You can install anytime from browser menu.";
    deferredInstallPrompt = null;
  } else {
    status.textContent = "Open your browser menu (Share / ⋮) and tap 'Add to Home Screen' or 'Install App', or download the APK below.";
  }
}

// ============================================================================
// Legal Issue Analyzer (/api/legal)
// ============================================================================
async function analyzeIssue() {
  hideAlert();
  const inputEl = document.getElementById("issueInput");
  const issue = inputEl.value.trim();

  if (issue.length < 10) {
    showAlert(currentLang === "roman_urdu"
      ? "Meharbani farma kar apna masla kam az kam 10 haroof mein likhein."
      : "Please describe your legal issue in at least a sentence.");
    inputEl.focus();
    return;
  }

  const btn = document.getElementById("analyzeBtn");
  const icon = document.getElementById("analyzeIcon");
  const spinner = document.getElementById("analyzeSpinner");
  const loading = document.getElementById("loadingSection");
  const resultsEl = document.getElementById("resultsSection");

  btn.disabled = true;
  icon.classList.add("hidden");
  spinner.classList.remove("hidden");
  loading.classList.remove("hidden");
  resultsEl.classList.add("hidden");

  let result = null;
  try {
    const response = await fetch("/api/legal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ issue, language: currentLang })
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

    result = parsed;
    currentAnalysis = { issue, language: currentLang, result };

    renderResults(result);
    resultsEl.classList.remove("hidden");
    resultsEl.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) {
    showAlert(err?.message || "Network error while contacting HaqooqAI server.");
  } finally {
    btn.disabled = false;
    icon.classList.remove("hidden");
    spinner.classList.add("hidden");
    loading.classList.add("hidden");
  }
}

function renderResults(result) {
  const safe = result && typeof result === "object" ? result : {};
  document.getElementById("resSummary").textContent = safe.issue_summary || "Legal Assessment";

  const laws = Array.isArray(safe.applicable_laws) ? safe.applicable_laws : [];
  document.getElementById("resLaws").innerHTML = laws.length
    ? laws.map((l) => `
      <div class="law-item">
        <span class="navy-code-badge">${escapeHtml(l?.code || "Statute")}</span>
        <h4>${escapeHtml(l?.title || "")}</h4>
        <p>${escapeHtml(l?.explanation || "")}</p>
      </div>`).join("")
    : `<p>No specific statutory sections returned.</p>`;

  const constitutionalItems = laws
    .filter((l) => /constitution|article\s+\d+/i.test(`${l?.code || ""} ${l?.title || ""}`))
    .map((l) => ({ title: `${l.code} — ${l.title}`, text: l.explanation }));

  const coreRights = currentLang === "roman_urdu"
    ? [
        { title: "Article 4 — Qanoon ke Mutabiq Sulook", text: "Har shehri ko haq hai ke us ke sath sirf Pakistan ke qanoon ke mutabiq sulook ho; koi shakhs ya idara qanoon se balatar nahi." },
        { title: "Article 10-A — Fair Trial & Due Process", text: "Har shehri ko kisi bhi muqadmay ya karwai mein munsifana sunwai (fair trial) aur wakeel ki madad ka haq hasil hai." },
        { title: "Article 199 — High Court Writ Remedy", text: "Agar koi sarkari idara ya police apne qanooni farz se inkar kare to High Court mein constitutional petition dair ki ja sakti hai." }
      ]
    : [
        { title: "Article 4 — Right to Be Dealt With in Accordance with Law", text: "Every citizen enjoys the inalienable protection of law; no authority may act arbitrarily outside statutory powers." },
        { title: "Article 10-A — Right to Fair Trial & Due Process", text: "In any civil or criminal determination, you are entitled to a fair hearing, legal representation, and due process." },
        { title: "Article 199 — Constitutional Writ Petition", text: "If a public authority acts unlawfully or refuses a statutory duty, relief may be sought before the High Court." }
      ];

  const rightsToShow = constitutionalItems.length > 0 ? [...constitutionalItems, coreRights[1]] : coreRights;
  document.getElementById("resRights").innerHTML = rightsToShow.map((r) => `
    <div class="right-item">
      <strong>${escapeHtml(r.title)}</strong>
      <span>${escapeHtml(r.text)}</span>
    </div>`).join("");

  const pb = safe.penalty_and_bail;
  const penaltyEl = document.getElementById("resPenalty");
  if (pb && typeof pb === "object") {
    penaltyEl.innerHTML = `
      <div><span class="gold-badge">${escapeHtml(pb.bail_status || "Check Bail Status")}</span></div>
      ${pb.punishment ? `<div><strong>Punishment:</strong> ${escapeHtml(pb.punishment)}</div>` : ""}
      ${pb.fine ? `<div><strong>Fine:</strong> ${escapeHtml(pb.fine)}</div>` : ""}
      ${pb.details ? `<div>${escapeHtml(pb.details)}</div>` : ""}
    `;
  } else {
    penaltyEl.textContent = pb || "Consult a registered Advocate regarding penalty and bail.";
  }

  const rf = safe.recommended_forum;
  document.getElementById("resForum").innerHTML = typeof rf === "object"
    ? `<strong>${escapeHtml(rf.authority || rf.name || "")}</strong><div>${escapeHtml(rf.details || rf.explanation || "")}</div>`
    : `<strong>${escapeHtml(rf || "")}</strong>`;

  const steps = Array.isArray(safe.step_by_step_action) ? safe.step_by_step_action : [];
  document.getElementById("resSteps").innerHTML = steps.map((s, idx) => `
    <li class="step-item">
      <span class="step-num">${idx + 1}</span>
      <span>${escapeHtml(String(s).replace(/^\d+[\.\)\-]\s*/, ""))}</span>
    </li>`).join("");

  updateApplicationPreview();
}

// ============================================================================
// Official Legal Application A4 PDF Generator & Print
// ============================================================================
function updateApplicationPreview() {
  const rawDraft = currentAnalysis?.result?.draft_application || "";
  const name = document.getElementById("applicantName").value.trim();
  const cnic = document.getElementById("applicantCnic").value.trim();
  const phone = document.getElementById("applicantPhone").value.trim();
  const city = document.getElementById("applicantCity").value.trim();
  const dateInput = document.getElementById("applicantDate").value;

  const formattedDate = dateInput
    ? new Date(dateInput + "T00:00:00").toLocaleDateString("en-PK", { day: "2-digit", month: "long", year: "numeric" })
    : new Date().toLocaleDateString("en-PK", { day: "2-digit", month: "long", year: "numeric" });

  let personalized = rawDraft;
  if (name) personalized = personalized.replace(/\[Your Name\]/gi, name);
  if (cnic) personalized = personalized.replace(/\[CNIC(?:\s*Number)?\]/gi, cnic);
  if (phone) personalized = personalized.replace(/\[(?:Phone|Contact|Mobile)(?:\s*Number)?\]/gi, phone);
  if (city) personalized = personalized.replace(/\[(?:City|Address|Court)\]/gi, city);
  personalized = personalized.replace(/\[Date\]/gi, formattedDate);

  document.getElementById("paperBody").textContent = personalized;
  document.getElementById("paperDate").textContent = formattedDate;
  document.getElementById("paperApplicantName").textContent = name || "[Your Name]";
  document.getElementById("paperApplicantCnic").textContent = cnic || "[CNIC]";
  document.getElementById("paperApplicantPhone").textContent = phone || "[Phone]";
  document.getElementById("paperApplicantCity").textContent = city || "[City / Court]";
}

async function copyDraft() {
  const text = document.getElementById("paperBody").innerText.trim();
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    const lbl = document.getElementById("copyDraftBtnText");
    lbl.textContent = currentLang === "roman_urdu" ? "Copy Ho Gaya!" : "Copied!";
    setTimeout(() => { lbl.textContent = UI_TEXT[currentLang].copyDraftBtnText; }, 1800);
  } catch {
    showAlert("Unable to copy automatically. Please select and copy manually.");
  }
}

async function downloadOfficialPDF() {
  const paper = document.getElementById("applicationPaper");
  if (!paper || typeof html2pdf === "undefined") {
    showAlert("PDF library is loading. Please try again or use Print Application.");
    return;
  }

  const btn = document.getElementById("downloadPdfBtn");
  const btnText = document.getElementById("downloadPdfBtnText");
  btn.disabled = true;
  btnText.textContent = "Generating A4 PDF...";

  try {
    const opt = {
      margin: [12, 12, 12, 12],
      filename: "HaqooqAI-Official-Legal-Application.pdf",
      image: { type: "jpeg", quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff" },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait" }
    };
    await html2pdf().set(opt).from(paper).save();
  } catch {
    showAlert("Could not generate PDF directly. Please use Print Application -> Save as PDF.");
  } finally {
    btn.disabled = false;
    btnText.textContent = UI_TEXT[currentLang].downloadPdfBtnText;
  }
}

function shareWhatsApp() {
  if (!currentAnalysis?.result) return;
  const r = currentAnalysis.result;
  const laws = (r.applicable_laws || []).slice(0, 4).map((l) => `• *${l.code}*: ${l.title}`).join("\n");
  const steps = (r.step_by_step_action || []).slice(0, 4).map((s, i) => `${i + 1}. ${String(s).replace(/^\d+[\.\)\-]\s*/, "")}`).join("\n");
  const text = `*HaqooqAI — Pakistani Legal Rights*\n\n*Issue:* ${r.issue_summary || ""}\n\n*Laws:*\n${laws}\n\n*Forum:* ${r.recommended_forum || ""}\n\n*Steps:*\n${steps}\n\n_Educational legal information under Pakistani law._`;
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
}

// ============================================================================
// Interactive All-Pakistan Courts, FIA & Police Map
// ============================================================================
function initMap(lat, lng, zoom = 5) {
  if (typeof L === "undefined") return;
  if (!leafletMap) {
    leafletMap = L.map("legalMap").setView([lat, lng], zoom);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors"
    }).addTo(leafletMap);
    mapMarkersLayer = L.layerGroup().addTo(leafletMap);
  } else {
    leafletMap.setView([lat, lng], zoom);
  }
  setTimeout(() => { if (leafletMap) leafletMap.invalidateSize(); }, 150);
}

function createPinIcon(type) {
  const color = type === "court" ? "#0B192C" : type === "legal" ? "#D97706" : "#DC2626";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="34" viewBox="0 0 28 36"><path d="M14 1C6.8 1 1 6.8 1 14c0 9.6 13 21 13 21s13-11.4 13-21C27 6.8 21.2 1 14 1z" fill="${color}" stroke="#ffffff" stroke-width="1.6"/><circle cx="14" cy="13.5" r="4.5" fill="#fff"/></svg>`;
  return L.divIcon({ className: "", html: svg, iconSize: [26, 34], iconAnchor: [13, 33], popupAnchor: [0, -30] });
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function setMapStatus(msg) {
  const el = document.getElementById("mapStatus");
  el.textContent = msg;
  el.classList.remove("hidden");
}

function renderCityQuickButtons() {
  document.getElementById("cityQuickButtons").innerHTML = Object.entries(PAKISTAN_CITIES).map(([key, c]) => `
    <button type="button" class="city-chip ${key === activeCityKey ? "active" : ""}" onclick="jumpToCity('${key}')">${escapeHtml(c.name)}</button>
  `).join("");
}

function setMapCategoryFilter(filterKey) {
  activeCategoryFilter = filterKey;
  ["all", "court", "legal", "police"].forEach((k) => {
    const mapId = { all: "filterAllBtn", court: "filterCourtBtn", legal: "filterLegalBtn", police: "filterPoliceBtn" }[k];
    document.getElementById(mapId)?.classList.toggle("active", k === filterKey);
  });
  renderFilteredMapPlaces(true);
}

function showAllPakistanDirectory() {
  activeCityKey = "all";
  document.getElementById("citySelect").value = "all";
  renderCityQuickButtons();
  mapRefCoords = null;
  initMap(PAKISTAN_CITIES.all.lat, PAKISTAN_CITIES.all.lng, 5);
  allLoadedPlaces = VERIFIED_DIRECTORY.map((d) => ({ ...d, distance: null }));
  setMapStatus(`Showing ${allLoadedPlaces.length} verified Pakistani Courts, High Courts & FIA/NCCIA Offices. Select a city or tap GPS.`);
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
    if (!Array.isArray(data) || !data.length) {
      setMapStatus(`No location found for "${q}" in Pakistan.`);
      return;
    }
    activeCityKey = "";
    renderCityQuickButtons();
    await loadLegalFacilitiesNear(parseFloat(data[0].lat), parseFloat(data[0].lon), data[0].display_name.split(",")[0], 13);
  } catch {
    setMapStatus("Unable to search location right now.");
  }
}

function findNearestByGPS(isAuto = false) {
  if (!navigator.geolocation) {
    if (!isAuto) setMapStatus("GPS not supported in this browser. Please select a city.");
    return;
  }
  if (!isAuto) setMapStatus("Detecting your GPS location anywhere in Pakistan...");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      activeCityKey = "";
      renderCityQuickButtons();
      loadLegalFacilitiesNear(pos.coords.latitude, pos.coords.longitude, "Your GPS Location", 13);
    },
    () => {
      if (!isAuto) setMapStatus("GPS unavailable. Select any city or search above.");
    },
    { enableHighAccuracy: true, timeout: 7000 }
  );
}

function classifyPlace(tags, name) {
  const amenity = (tags.amenity || "").toLowerCase();
  const office = (tags.office || "").toLowerCase();
  const txt = `${name} ${tags.operator || ""}`;
  if (amenity === "courthouse" || /\b(high court|supreme court|sessions|civil court|district court|judicial|katchery|tribunal|magistrate|adalat)\b/i.test(txt)) {
    return { type: "court", badge: "Court / Tribunal" };
  }
  if (office === "lawyer" || /\b(fia|nccia|cyber|bar council|bar association|legal|ombudsman|advocate|lawyer)\b/i.test(txt)) {
    return { type: "legal", badge: /\b(fia|nccia|cyber)\b/i.test(txt) ? "FIA / NCCIA" : "Bar / Legal Office" };
  }
  if (amenity === "police" || /\b(police|thana)\b/i.test(txt)) {
    return { type: "police", badge: "Police Station" };
  }
  return null;
}

async function loadLegalFacilitiesNear(lat, lng, label, zoom = 13) {
  mapRefCoords = { lat, lng, label };
  initMap(lat, lng, zoom);
  document.getElementById("nearbyList").innerHTML = `<p>Scanning 15 km around ${escapeHtml(label)}...</p>`;

  const dirMatches = VERIFIED_DIRECTORY
    .map((d) => ({ ...d, distance: haversineKm(lat, lng, d.lat, d.lng) }))
    .filter((d) => d.distance <= 35);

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
        const cls = classifyPlace(tags, name);
        if (!cls) return null;
        return {
          id: `osm-${el.id || i}`,
          name: name || cls.badge,
          type: cls.type,
          badge: cls.badge,
          city: tags["addr:city"] || label,
          address: [tags["addr:street"], tags["addr:city"]].filter(Boolean).join(", ") || label,
          lat: pLat,
          lng: pLon,
          distance: haversineKm(lat, lng, pLat, pLon)
        };
      }).filter(Boolean);
    }
  } catch { /* fallback to directory */ }

  const merged = [...dirMatches, ...osmPlaces];
  const deduped = [];
  merged.forEach((item) => {
    const dup = deduped.some((e) => haversineKm(e.lat, e.lng, item.lat, item.lng) < 0.25 && e.type === item.type);
    if (!dup) deduped.push(item);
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

  if (mapRefCoords) {
    L.circleMarker([mapRefCoords.lat, mapRefCoords.lng], { radius: 8, color: "#0B192C", fillColor: "#059669", fillOpacity: 0.9, weight: 2 })
      .addTo(mapMarkersLayer)
      .bindPopup(`<strong>${escapeHtml(mapRefCoords.label)}</strong>`);
    bounds.extend([mapRefCoords.lat, mapRefCoords.lng]);
  }

  const list = activeCategoryFilter === "all"
    ? allLoadedPlaces
    : allLoadedPlaces.filter((p) => p.type === activeCategoryFilter);

  document.getElementById("visiblePinsCount").textContent = `${list.length} shown`;

  const listEl = document.getElementById("nearbyList");
  if (!list.length) {
    listEl.innerHTML = `<p>No facilities match this filter. Try "All Locations" or another city.</p>`;
    return;
  }

  listEl.innerHTML = list.slice(0, 40).map((p, idx) => {
    const gmaps = `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
    const badgeCls = p.type === "legal" ? "gold-badge" : p.type === "court" ? "navy-code-badge" : "emerald-badge";
    const marker = L.marker([p.lat, p.lng], { icon: createPinIcon(p.type) }).addTo(mapMarkersLayer);
    marker.bindPopup(`<strong>${escapeHtml(p.name)}</strong><br/><small>${escapeHtml(p.badge)} • ${escapeHtml(p.address)}</small><br/><a href="${gmaps}" target="_blank" rel="noopener noreferrer" style="color:#059669;font-weight:700;">Get Directions (Google Maps) &rarr;</a>`);
    markerRefsById[p.id] = marker;
    bounds.extend([p.lat, p.lng]);

    return `
      <div class="place-card" onclick="focusMapPlace('${escapeHtml(p.id)}', ${p.lat}, ${p.lng})">
        <div class="place-card-top">
          <span class="${badgeCls}">${escapeHtml(p.badge)}</span>
          <span>${p.distance !== null ? `${p.distance.toFixed(1)} km` : escapeHtml(p.city || "")}</span>
        </div>
        <h4>${idx + 1}. ${escapeHtml(p.name)}</h4>
        <p>${escapeHtml(p.address)}</p>
        <a href="${gmaps}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">Get Directions (Google Maps) &rarr;</a>
      </div>`;
  }).join("");

  if (shouldFit && bounds.isValid()) {
    leafletMap.fitBounds(bounds, { padding: [28, 28], maxZoom: 14 });
  }
}

function focusMapPlace(id, lat, lng) {
  if (!leafletMap) return;
  leafletMap.setView([lat, lng], 15, { animate: true });
  if (markerRefsById[id]) markerRefsById[id].openPopup();
}

// ============================================================================
// Bootstrap & Service Worker Registration
// ============================================================================
document.addEventListener("DOMContentLoaded", () => {
  const dateField = document.getElementById("applicantDate");
  if (dateField) dateField.value = new Date().toISOString().split("T")[0];

  setLanguage("en");
  showAllPakistanDirectory();
  findNearestByGPS(true);

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("Service worker registration skipped:", err);
    });
  }
});