import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = (window.__HAQOOQ_SUPABASE_URL__ || "").trim();
const SUPABASE_ANON_KEY = (window.__HAQOOQ_SUPABASE_ANON_KEY__ || "").trim();

const CITIZEN_PENDING_STORAGE_KEY = "haqooq_pending_citizen_profile_v1";

const els = {
  navBtn: document.getElementById("citizenAccountNavBtn"),
  navLabel: document.getElementById("citizenAccountNavLabel"),
  backdrop: document.getElementById("citizenAuthDrawerBackdrop"),
  drawer: document.getElementById("citizenAuthDrawer"),

  tabs: document.getElementById("citizenAuthTabs"),
  tabSignIn: document.getElementById("citTabSignIn"),
  tabSignUp: document.getElementById("citTabSignUp"),
  authAlert: document.getElementById("citizenAuthAlert"),

  signInForm: document.getElementById("citSignInForm"),
  forgotForm: document.getElementById("citForgotForm"),
  signUpForm: document.getElementById("citSignUpForm"),
  profileView: document.getElementById("citizenProfileView"),

  loginEmail: document.getElementById("citLoginEmail"),
  loginPassword: document.getElementById("citLoginPassword"),
  loginSubmitBtn: document.getElementById("citLoginSubmitBtn"),
  loginSpinner: document.getElementById("citLoginSpinner"),
  loginBtnLabel: document.getElementById("citLoginBtnLabel"),

  resetEmail: document.getElementById("citResetEmail"),
  resetSubmitBtn: document.getElementById("citResetSubmitBtn"),
  resetSpinner: document.getElementById("citResetSpinner"),
  resetBtnLabel: document.getElementById("citResetBtnLabel"),

  regFullName: document.getElementById("citRegFullName"),
  regEmail: document.getElementById("citRegEmail"),
  regPassword: document.getElementById("citRegPassword"),
  regConfirmPassword: document.getElementById("citRegConfirmPassword"),
  regProvince: document.getElementById("citRegProvince"),
  regDistrict: document.getElementById("citRegDistrict"),
  regLanguage: document.getElementById("citRegLanguage"),
  regAttestation: document.getElementById("citRegAttestation"),
  regSubmitBtn: document.getElementById("citRegSubmitBtn"),
  regSpinner: document.getElementById("citRegSpinner"),
  regBtnLabel: document.getElementById("citRegBtnLabel"),

  statusPill: document.getElementById("citStatusPill"),
  profileId: document.getElementById("citProfileId"),
  pvName: document.getElementById("citPvName"),
  pvEmail: document.getElementById("citPvEmail"),
  pvProvince: document.getElementById("citPvProvince"),
  pvDistrict: document.getElementById("citPvDistrict"),
  pvLang: document.getElementById("citPvLang"),
  profileAlert: document.getElementById("citProfileAlert")
};

let supabase = null;
let currentMode = "signin";
let isRecoveryMode = false;
let isSubmittingSignIn = false;
let isSubmittingSignUp = false;
let isSubmittingReset = false;

function setVisible(el, visible) {
  if (!el) return;
  el.hidden = !visible;
  el.classList.toggle("hidden", !visible);
  el.style.display = "";
}

function setBanner(el, message, state = "info", actionConfig = null) {
  if (!el) return;
  el.innerHTML = "";
  el.classList.remove("error", "success", "warn");

  if (!message) {
    setVisible(el, false);
    return;
  }

  if (state === "error" || state === "success" || state === "warn") {
    el.classList.add(state);
  }

  const textEl = document.createElement("div");
  textEl.textContent = message;
  el.appendChild(textEl);

  if (actionConfig && typeof actionConfig.onClick === "function") {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-secondary";
    btn.style.width = "fit-content";
    btn.textContent = actionConfig.label || "Retry";
    btn.addEventListener("click", () => actionConfig.onClick(btn));
    el.appendChild(btn);
  }

  setVisible(el, true);
}

function setButtonBusy(btn, spinnerEl, labelEl, busy, busyLabel) {
  if (!btn) return;
  if (labelEl && !labelEl.dataset.defaultText) {
    labelEl.dataset.defaultText = labelEl.textContent || "";
  }
  btn.disabled = busy;
  setVisible(spinnerEl, busy);
  if (labelEl) {
    labelEl.textContent = busy ? busyLabel : labelEl.dataset.defaultText || labelEl.textContent;
  }
}

function isEmailNotConfirmedError(err) {
  const code = String(err?.code || "").toLowerCase();
  const msg = String(err?.message || "").toLowerCase();
  return code === "email_not_confirmed" || msg.includes("email not confirmed");
}

function formatAuthErrorMessage(err, fallbackMsg) {
  const code = String(err?.code || "").toLowerCase();
  const msg = String(err?.message || "").toLowerCase();
  if (err?.status === 429 || code === "over_email_send_rate_limit" || msg.includes("email rate limit exceeded")) {
    return "Email sending limit reached. Please wait a few minutes before requesting another email.";
  }
  return err?.message || fallbackMsg;
}

function readPendingCitizenCache() {
  try {
    const raw = window.localStorage.getItem(CITIZEN_PENDING_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writePendingCitizenCache(payload) {
  try {
    if (!payload) {
      window.localStorage.removeItem(CITIZEN_PENDING_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(CITIZEN_PENDING_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage restriction
  }
}

function clearPendingCitizenCacheForEmail(email) {
  const cached = readPendingCitizenCache();
  if (!cached) return;
  if (!email || String(cached.email || "").toLowerCase() === String(email).toLowerCase()) {
    writePendingCitizenCache(null);
  }
}

function openCitizenAuthDrawer(mode = "signin") {
  if (typeof window.closeSheet === "function") {
    window.closeSheet("helplinesDrawer");
    window.closeSheet("getAppDrawer");
  }
  setVisible(els.backdrop, true);
  setVisible(els.drawer, true);
  if (els.profileView?.hidden !== false && mode) {
    switchCitizenAuthTab(mode);
  }
}

function closeCitizenAuthDrawer() {
  setVisible(els.backdrop, false);
  setVisible(els.drawer, false);
}

function switchCitizenAuthTab(mode = "signin") {
  const normalized = mode === "signup" ? "signup" : mode === "forgot" ? "forgot" : "signin";
  currentMode = normalized;

  const isSignIn = normalized === "signin";
  const isSignUp = normalized === "signup";
  const isForgot = normalized === "forgot";

  els.tabSignIn?.classList.toggle("active", isSignIn || isForgot);
  els.tabSignUp?.classList.toggle("active", isSignUp);
  els.tabSignIn?.setAttribute("aria-selected", String(isSignIn || isForgot));
  els.tabSignUp?.setAttribute("aria-selected", String(isSignUp));

  setVisible(els.tabs, true);
  setVisible(els.profileView, false);
  setVisible(els.signInForm, isSignIn);
  setVisible(els.signUpForm, isSignUp);
  setVisible(els.forgotForm, isForgot);

  if (isForgot && els.resetEmail && !els.resetEmail.value) {
    const loginVal = (els.loginEmail?.value || "").trim();
    if (loginVal.includes("@")) els.resetEmail.value = loginVal;
  }

  setBanner(els.authAlert, "");
}

function toggleCitizenPassword(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const showing = input.type === "text";
  input.type = showing ? "password" : "text";
  if (btn) {
    btn.textContent = showing ? "Show" : "Hide";
    btn.setAttribute("aria-label", showing ? "Show password" : "Hide password");
  }
}

function showSignedOutView(preserveAlert = false) {
  if (els.navBtn) els.navBtn.classList.remove("is-signed-in");
  if (els.navLabel) els.navLabel.textContent = "Citizen Sign In";
  setVisible(els.profileView, false);
  setVisible(els.tabs, true);
  switchCitizenAuthTab(currentMode);
  if (!preserveAlert) setBanner(els.authAlert, "");
}

function isAdvocateAccount(user) {
  const meta = user?.user_metadata || {};
  return meta.account_type === "advocate" || Boolean(String(meta.license_number || "").trim());
}

function buildCitizenPayloadFromSources(user) {
  if (isAdvocateAccount(user)) return null;

  const meta = user?.user_metadata || {};
  const cached = readPendingCitizenCache();
  const matchesCached =
    cached &&
    ((cached.userId && cached.userId === user.id) ||
      (cached.email && user.email && cached.email.toLowerCase() === user.email.toLowerCase()));

  const src = matchesCached ? { ...meta, ...cached } : meta;
  const acctType = String(src.account_type || "").toLowerCase();
  if (acctType && acctType !== "citizen") return null;

  const lang = src.preferred_language === "ur" ? "ur" : "en";

  return {
    id: user.id,
    full_name: String(src.full_name || "").trim() || (user.email ? user.email.split("@")[0] : "Citizen"),
    email: String(user.email || src.email || "").trim().toLowerCase(),
    province: String(src.province || "Islamabad").trim(),
    district: src.district ? String(src.district).trim() : null,
    preferred_language: lang,
    status: "active",
    attestation_accepted: true
  };
}

async function fetchCitizenProfile(userId) {
  const { data, error } = await supabase
    .from("citizen_profiles")
    .select("id, full_name, email, province, district, preferred_language, status, attestation_accepted, created_at, updated_at")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function ensureCitizenProfile(user, explicitPayload = null) {
  const existing = await fetchCitizenProfile(user.id);
  if (existing) {
    clearPendingCitizenCacheForEmail(user.email);
    return existing;
  }

  if (isAdvocateAccount(user)) {
    return null;
  }

  const payload = explicitPayload || buildCitizenPayloadFromSources(user);
  if (!payload) return null;

  const { error: insertErr } = await supabase.from("citizen_profiles").insert(payload);
  if (insertErr) {
    if (insertErr.code === "23505") {
      const retry = await fetchCitizenProfile(user.id);
      if (retry) {
        clearPendingCitizenCacheForEmail(user.email);
        return retry;
      }
      throw new Error(`This email (${payload.email}) is already linked to another profile.`);
    }
    throw insertErr;
  }

  clearPendingCitizenCacheForEmail(user.email);
  return await fetchCitizenProfile(user.id);
}

function prefillCitizenIntakeFields(profile) {
  if (!profile || profile.status !== "active") return;
  const nameInput = document.getElementById("applicantName");
  if (nameInput && !nameInput.value.trim() && profile.full_name) {
    nameInput.value = profile.full_name;
  }
}

function renderSignedInProfile(user, profile) {
  if (els.navBtn) els.navBtn.classList.add("is-signed-in");
  if (els.navLabel) els.navLabel.textContent = profile.full_name || user.email || "Citizen";

  setVisible(els.tabs, false);
  setVisible(els.signInForm, false);
  setVisible(els.signUpForm, false);
  setVisible(els.forgotForm, false);
  setBanner(els.authAlert, "");
  setVisible(els.profileView, true);

  const isSuspended = profile.status === "suspended";
  if (els.statusPill) {
    els.statusPill.className = isSuspended ? "crimson-badge" : "emerald-badge";
    els.statusPill.textContent = isSuspended ? "Suspended" : "Active Citizen";
  }
  if (els.profileId) {
    els.profileId.textContent = `ID: ${user.id.slice(0, 8).toUpperCase()}`;
  }

  if (els.pvName) els.pvName.textContent = profile.full_name || "—";
  if (els.pvEmail) els.pvEmail.textContent = profile.email || user.email || "—";
  if (els.pvProvince) els.pvProvince.textContent = profile.province || "—";
  if (els.pvDistrict) els.pvDistrict.textContent = profile.district || "—";
  if (els.pvLang) els.pvLang.textContent = profile.preferred_language === "ur" ? "Roman Urdu / Urdu" : "English";

  if (isSuspended) {
    setBanner(els.profileAlert, "This citizen account is currently suspended.", "error");
  } else {
    setBanner(els.profileAlert, "");
    prefillCitizenIntakeFields(profile);
  }
}

async function syncCitizenSession(session) {
  if (!supabase) return;

  if (!session?.user) {
    showSignedOutView(false);
    return;
  }

  if (isRecoveryMode) return;

  if (isAdvocateAccount(session.user)) {
    if (els.navBtn) els.navBtn.classList.remove("is-signed-in");
    if (els.navLabel) els.navLabel.textContent = "Advocate Account";
    setVisible(els.tabs, false);
    setVisible(els.signInForm, false);
    setVisible(els.signUpForm, false);
    setVisible(els.forgotForm, false);
    setVisible(els.profileView, true);
    if (els.statusPill) {
      els.statusPill.className = "crimson-badge";
      els.statusPill.textContent = "Wrong Portal";
    }
    if (els.pvName) els.pvName.textContent = session.user.user_metadata?.full_name || "—";
    if (els.pvEmail) els.pvEmail.textContent = session.user.email || "—";
    if (els.pvProvince) els.pvProvince.textContent = "—";
    if (els.pvDistrict) els.pvDistrict.textContent = "—";
    if (els.pvLang) els.pvLang.textContent = "—";
    setBanner(
      els.profileAlert,
      "This email is registered as an Advocate Chamber account. Please sign out here and use chamber.html.",
      "error"
    );
    return;
  }

  try {
    const profile = await ensureCitizenProfile(session.user);
    if (!profile) {
      showSignedOutView(true);
      setBanner(
        els.authAlert,
        "Citizen profile not found for this account. Please sign out or register a Citizen account.",
        "error"
      );
      return;
    }
    renderSignedInProfile(session.user, profile);
  } catch (err) {
    setVisible(els.tabs, false);
    setVisible(els.signInForm, false);
    setVisible(els.signUpForm, false);
    setVisible(els.forgotForm, false);
    setVisible(els.profileView, true);
    setBanner(
      els.profileAlert,
      err?.message || "Could not load your citizen profile. Please sign out and try again.",
      "error"
    );
  }
}

async function resendCitizenVerification(email, triggerBtn) {
  if (!supabase || !email) return;
  const defaultText = triggerBtn?.textContent || "Resend Verification Email";
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.textContent = "Sending...";
  }
  try {
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: window.location.href.split("#")[0] }
    });
    if (error) throw error;
    setBanner(
      els.authAlert,
      `Verification email resent to ${email}. Confirm your email, then sign in.`,
      "success"
    );
  } catch (err) {
    setBanner(
      els.authAlert,
      formatAuthErrorMessage(err, "Could not resend verification email."),
      "error"
    );
  } finally {
    if (triggerBtn && triggerBtn.isConnected) {
      triggerBtn.disabled = false;
      triggerBtn.textContent = defaultText;
    }
  }
}

function renderCitizenRecoveryPrompt() {
  openCitizenAuthDrawer("forgot");
  setBanner(
    els.authAlert,
    "Password recovery link verified. Enter a new password below.",
    "info"
  );

  if (!els.forgotForm || document.getElementById("citRecoveryWrap")) return;
  const wrap = document.createElement("div");
  wrap.id = "citRecoveryWrap";
  wrap.className = "citizen-form-stack";

  const field = document.createElement("div");
  field.className = "form-field";
  const label = document.createElement("label");
  label.htmlFor = "citNewRecoveryPassword";
  label.textContent = "New Password (min 8 chars)";
  const input = document.createElement("input");
  input.id = "citNewRecoveryPassword";
  input.type = "password";
  input.minLength = 8;
  input.placeholder = "Enter new password";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn btn-emerald full-width";
  btn.textContent = "Update Password & Sign In";
  btn.addEventListener("click", async () => {
    const pw = input.value || "";
    if (pw.length < 8) {
      setBanner(els.authAlert, "New password must be at least 8 characters.", "error");
      return;
    }
    btn.disabled = true;
    btn.textContent = "Updating...";
    try {
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (error) throw error;
      isRecoveryMode = false;
      wrap.remove();
      const { data } = await supabase.auth.getSession();
      await syncCitizenSession(data?.session || null);
    } catch (err) {
      setBanner(els.authAlert, err?.message || "Could not update password.", "error");
      btn.disabled = false;
      btn.textContent = "Update Password & Sign In";
    }
  });

  field.appendChild(label);
  field.appendChild(input);
  wrap.appendChild(field);
  wrap.appendChild(btn);
  els.forgotForm.prepend(wrap);
}

async function handleCitizenSignIn(event) {
  event?.preventDefault?.();
  if (isSubmittingSignIn || !supabase) return;

  setBanner(els.authAlert, "");
  const email = (els.loginEmail?.value || "").trim().toLowerCase();
  const password = els.loginPassword?.value || "";

  if (!email.includes("@")) {
    setBanner(els.authAlert, "Enter a valid email address.", "error");
    return;
  }
  if (!password) {
    setBanner(els.authAlert, "Password is required.", "error");
    return;
  }

  isSubmittingSignIn = true;
  setButtonBusy(els.loginSubmitBtn, els.loginSpinner, els.loginBtnLabel, true, "Signing in...");
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    if (data?.session?.user) {
      await syncCitizenSession(data.session);
    }
  } catch (err) {
    if (isEmailNotConfirmedError(err)) {
      setBanner(
        els.authAlert,
        `Your email (${email}) is not confirmed yet. Confirm via your inbox link or resend below.`,
        "warn",
        {
          label: "Resend Verification Email",
          onClick: (btn) => resendCitizenVerification(email, btn)
        }
      );
    } else {
      setBanner(els.authAlert, formatAuthErrorMessage(err, "Sign in failed."), "error");
    }
  } finally {
    isSubmittingSignIn = false;
    setButtonBusy(els.loginSubmitBtn, els.loginSpinner, els.loginBtnLabel, false, "Signing in...");
  }
}

async function handleCitizenSignUp(event) {
  event?.preventDefault?.();
  if (isSubmittingSignUp || !supabase) return;

  setBanner(els.authAlert, "");
  const fullName = (els.regFullName?.value || "").trim();
  const email = (els.regEmail?.value || "").trim().toLowerCase();
  const password = els.regPassword?.value || "";
  const confirmPassword = els.regConfirmPassword?.value || "";
  const province = (els.regProvince?.value || "Islamabad").trim();
  const district = (els.regDistrict?.value || "").trim();
  const preferredLanguage = els.regLanguage?.value === "ur" ? "ur" : "en";
  const attested = Boolean(els.regAttestation?.checked);

  if (fullName.length < 2) {
    setBanner(els.authAlert, "Enter your full name.", "error");
    return;
  }
  if (!email.includes("@")) {
    setBanner(els.authAlert, "Enter a valid email address.", "error");
    return;
  }
  if (password.length < 8 || password !== confirmPassword) {
    setBanner(els.authAlert, "Password must be at least 8 characters and match confirmation.", "error");
    return;
  }
  if (!attested) {
    setBanner(els.authAlert, "Please confirm the text-only screening notice.", "error");
    return;
  }

  const draft = {
    account_type: "citizen",
    email,
    full_name: fullName,
    province,
    district: district || null,
    preferred_language: preferredLanguage,
    attestation_accepted: true
  };

  isSubmittingSignUp = true;
  setButtonBusy(els.regSubmitBtn, els.regSpinner, els.regBtnLabel, true, "Creating...");

  try {
    writePendingCitizenCache(draft);

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: window.location.href.split("#")[0],
        data: {
          account_type: "citizen",
          full_name: fullName,
          province,
          district: district || null,
          preferred_language: preferredLanguage,
          attestation_accepted: true
        }
      }
    });
    if (error) throw error;

    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      clearPendingCitizenCacheForEmail(email);
      switchCitizenAuthTab("signin");
      if (els.loginEmail) els.loginEmail.value = email;
      setBanner(
        els.authAlert,
        "An account with this email already exists. Please sign in or reset your password.",
        "warn"
      );
      return;
    }

    if (data?.session?.user) {
      await ensureCitizenProfile(data.session.user, {
        id: data.session.user.id,
        full_name: fullName,
        email,
        province,
        district: district || null,
        preferred_language: preferredLanguage,
        status: "active",
        attestation_accepted: true
      });
      els.signUpForm?.reset();
      await syncCitizenSession(data.session);
      setBanner(els.profileAlert, "Citizen account created and active.", "success");
      return;
    }

    if (data?.user?.id) {
      writePendingCitizenCache({ ...draft, userId: data.user.id });
    }

    els.signUpForm?.reset();
    switchCitizenAuthTab("signin");
    if (els.loginEmail) els.loginEmail.value = email;
    setBanner(
      els.authAlert,
      `Account created for ${email}. Please confirm your email from your inbox, then sign in.`,
      "success",
      {
        label: "Resend Verification Email",
        onClick: (btn) => resendCitizenVerification(email, btn)
      }
    );
  } catch (err) {
    setBanner(
      els.authAlert,
      formatAuthErrorMessage(err, "Citizen registration failed."),
      "error"
    );
  } finally {
    isSubmittingSignUp = false;
    setButtonBusy(els.regSubmitBtn, els.regSpinner, els.regBtnLabel, false, "Creating...");
  }
}

async function handleCitizenForgotPassword(event) {
  event?.preventDefault?.();
  if (isSubmittingReset || !supabase) return;

  setBanner(els.authAlert, "");
  const email = (els.resetEmail?.value || els.loginEmail?.value || "").trim().toLowerCase();
  if (!email.includes("@")) {
    setBanner(els.authAlert, "Enter a valid registered email.", "error");
    return;
  }

  isSubmittingReset = true;
  setButtonBusy(els.resetSubmitBtn, els.resetSpinner, els.resetBtnLabel, true, "Sending...");
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.href.split("#")[0]
    });
    if (error) throw error;
    setBanner(els.authAlert, `Password reset link sent to ${email}.`, "success");
  } catch (err) {
    setBanner(
      els.authAlert,
      formatAuthErrorMessage(err, "Could not send password reset email."),
      "error"
    );
  } finally {
    isSubmittingReset = false;
    setButtonBusy(els.resetSubmitBtn, els.resetSpinner, els.resetBtnLabel, false, "Sending...");
  }
}

async function citizenLogout() {
  isRecoveryMode = false;
  if (supabase) {
    try {
      await supabase.auth.signOut();
    } catch {
      // Ignore signOut network failure and clear UI state
    }
  }
  showSignedOutView(false);
}

// Keep existing drawers clean if opened while Citizen Auth drawer is open
document.addEventListener("click", (e) => {
  const trigger = e.target.closest('button[onclick*="openHelplinesDrawer"], button[onclick*="openAppDrawer"]');
  if (trigger) closeCitizenAuthDrawer();
});

window.openCitizenAuthDrawer = openCitizenAuthDrawer;
window.closeCitizenAuthDrawer = closeCitizenAuthDrawer;
window.switchCitizenAuthTab = switchCitizenAuthTab;
window.toggleCitizenPassword = toggleCitizenPassword;
window.handleCitizenSignIn = handleCitizenSignIn;
window.handleCitizenSignUp = handleCitizenSignUp;
window.handleCitizenForgotPassword = handleCitizenForgotPassword;
window.citizenLogout = citizenLogout;

switchCitizenAuthTab("signin");

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  setBanner(
    els.authAlert,
    "Supabase keys missing in index.html.",
    "error"
  );
} else {
  const clientFactory = window.supabase?.createClient || createClient;
  supabase = window.haqooqCitizenSupabase || clientFactory(SUPABASE_URL, SUPABASE_ANON_KEY);
  window.haqooqCitizenSupabase = supabase;

  supabase.auth.onAuthStateChange(async (event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      isRecoveryMode = true;
      renderCitizenRecoveryPrompt();
      return;
    }
    if (event === "SIGNED_OUT") {
      isRecoveryMode = false;
      showSignedOutView(false);
      return;
    }
    await syncCitizenSession(session);
  });

  supabase.auth
    .getSession()
    .then(({ data }) => syncCitizenSession(data?.session || null))
    .catch((err) => {
      showSignedOutView(true);
      setBanner(els.authAlert, err?.message || "Could not initialize citizen session.", "error");
    });
}
