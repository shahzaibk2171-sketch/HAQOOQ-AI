import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = (window.__HAQOOQ_SUPABASE_URL__ || "").trim();
const SUPABASE_ANON_KEY = (window.__HAQOOQ_SUPABASE_ANON_KEY__ || "").trim();

const PENDING_PROFILE_STORAGE_KEY = "haqooq_pending_advocate_profile_v1";

const ROLE_LABELS = {
  senior_advocate: "Senior Advocate",
  associate_advocate: "Associate Advocate",
  chamber_clerk: "Chamber Clerk"
};

const els = {
  publicHeader: document.getElementById("publicChamberHeader"),
  loginView: document.getElementById("chamberLoginView"),
  pendingView: document.getElementById("pendingVerificationView"),
  appShell: document.getElementById("chamberAppShell"),

  authAlert: document.getElementById("chamberAuthAlert"),
  tabSignIn: document.getElementById("authTabSignIn"),
  tabSignUp: document.getElementById("authTabSignUp"),

  signInForm: document.getElementById("signInForm"),
  signUpForm: document.getElementById("signUpForm"),
  forgotForm: document.getElementById("forgotPasswordForm"),

  loginEmail: document.getElementById("loginEmail"),
  loginPassword: document.getElementById("loginPassword"),
  loginSubmitBtn: document.getElementById("loginSubmitBtn"),
  loginSpinner: document.getElementById("loginSpinner"),
  loginBtnLabel: document.getElementById("loginBtnLabel"),

  resetEmail: document.getElementById("resetEmail"),
  resetSubmitBtn: document.getElementById("resetSubmitBtn"),
  resetSpinner: document.getElementById("resetSpinner"),
  resetBtnLabel: document.getElementById("resetBtnLabel"),

  regFullName: document.getElementById("regFullName"),
  regEmail: document.getElementById("regEmail"),
  regPassword: document.getElementById("regPassword"),
  regConfirmPassword: document.getElementById("regConfirmPassword"),
  regBarCouncil: document.getElementById("regBarCouncil"),
  regLicenseNumber: document.getElementById("regLicenseNumber"),
  regRequestedRole: document.getElementById("regRequestedRole"),
  regPracticeCity: document.getElementById("regPracticeCity"),
  regPracticeAreas: document.getElementById("regPracticeAreas"),
  regChamberNotes: document.getElementById("regChamberNotes"),
  regAttestation: document.getElementById("regAttestation"),
  regSubmitBtn: document.getElementById("regSubmitBtn"),
  regSpinner: document.getElementById("regSpinner"),
  regBtnLabel: document.getElementById("regBtnLabel"),

  pendingStatusPill: document.getElementById("pendingStatusPill"),
  pendingProfileId: document.getElementById("pendingProfileId"),
  pendingTitle: document.getElementById("pendingTitle"),
  pendingMessage: document.getElementById("pendingMessage"),
  pendingAlert: document.getElementById("pendingAlert"),
  pvName: document.getElementById("pvName"),
  pvEmail: document.getElementById("pvEmail"),
  pvBarCouncil: document.getElementById("pvBarCouncil"),
  pvLicense: document.getElementById("pvLicense"),
  pvRole: document.getElementById("pvRole"),
  pvCity: document.getElementById("pvCity"),

  userCard: document.getElementById("sidebarUserCard"),
  approvalsBtn: document.getElementById("navApprovalsBtn"),
  activeChamberDisplay: document.getElementById("activeChamberDisplay")
};

let supabase = null;
let currentAuthMode = "signin";
let isSubmittingSignIn = false;
let isSubmittingSignUp = false;
let isSubmittingReset = false;
let isRecoveryMode = false;

function setVisible(el, visible) {
  if (!el) return;
  el.hidden = !visible;
  el.classList.toggle("hidden", !visible);
  el.style.display = "";
}

function setBanner(el, message, state = "info", actionConfig = null) {
  if (!el) return;
  el.innerHTML = "";
  el.classList.remove("banner-error", "banner-success", "banner-warn", "banner-info");

  if (!message) {
    setVisible(el, false);
    return;
  }

  const stateClass =
    state === "error"
      ? "banner-error"
      : state === "success"
      ? "banner-success"
      : state === "warn"
      ? "banner-warn"
      : "banner-info";
  el.classList.add(stateClass);

  const contentWrap = document.createElement("div");
  contentWrap.style.flex = "1";

  const textNode = document.createElement("div");
  textNode.textContent = message;
  contentWrap.appendChild(textNode);

  if (actionConfig && typeof actionConfig.onClick === "function") {
    const actionsRow = document.createElement("div");
    actionsRow.className = "banner-actions";

    const actionBtn = document.createElement("button");
    actionBtn.type = "button";
    actionBtn.className = "btn btn-secondary btn-sm";
    actionBtn.textContent = actionConfig.label || "Retry";
    actionBtn.addEventListener("click", () => actionConfig.onClick(actionBtn));
    actionsRow.appendChild(actionBtn);
    contentWrap.appendChild(actionsRow);
  }

  el.appendChild(contentWrap);
  setVisible(el, true);
}

function setButtonBusy(btn, spinnerEl, labelEl, busy, busyText) {
  if (!btn) return;
  if (labelEl && !labelEl.dataset.defaultText) {
    labelEl.dataset.defaultText = labelEl.textContent || "";
  }
  btn.disabled = busy;
  if (spinnerEl) setVisible(spinnerEl, busy);
  if (labelEl) {
    labelEl.textContent = busy ? busyText : labelEl.dataset.defaultText || labelEl.textContent;
  }
}

function formatRoleLabel(role) {
  if (!role) return "—";
  return ROLE_LABELS[role] || role;
}

function readPendingProfileCache() {
  try {
    const raw = window.localStorage.getItem(PENDING_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writePendingProfileCache(payload) {
  try {
    if (!payload) {
      window.localStorage.removeItem(PENDING_PROFILE_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(PENDING_PROFILE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

function clearPendingProfileCacheForEmail(email) {
  const cached = readPendingProfileCache();
  if (!cached) return;
  if (!email || String(cached.email || "").toLowerCase() === String(email).toLowerCase()) {
    writePendingProfileCache(null);
  }
}

function showAuthMode(mode = "signin") {
  const normalized = mode === "signup" ? "signup" : mode === "forgot" ? "forgot" : "signin";
  currentAuthMode = normalized;

  const isSignIn = normalized === "signin";
  const isSignUp = normalized === "signup";
  const isForgot = normalized === "forgot";

  els.tabSignIn?.classList.toggle("active", isSignIn || isForgot);
  els.tabSignUp?.classList.toggle("active", isSignUp);
  els.tabSignIn?.setAttribute("aria-selected", String(isSignIn || isForgot));
  els.tabSignUp?.setAttribute("aria-selected", String(isSignUp));

  setVisible(els.signInForm, isSignIn);
  setVisible(els.signUpForm, isSignUp);
  setVisible(els.forgotForm, isForgot);

  if (isForgot && els.resetEmail && !els.resetEmail.value) {
    const loginVal = (els.loginEmail?.value || "").trim();
    if (loginVal.includes("@")) {
      els.resetEmail.value = loginVal;
    }
  }

  setBanner(els.authAlert, "");
}

function togglePasswordVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const currentlyVisible = input.type === "text";
  input.type = currentlyVisible ? "password" : "text";
  if (btn) {
    btn.textContent = currentlyVisible ? "Show" : "Hide";
    btn.setAttribute("aria-label", currentlyVisible ? "Show password" : "Hide password");
  }
}

function showLoginScreen(preserveAlert = false) {
  setVisible(els.publicHeader, true);
  setVisible(els.loginView, true);
  setVisible(els.pendingView, false);
  setVisible(els.appShell, false);
  setVisible(els.approvalsBtn, false);
  if (els.userCard) els.userCard.textContent = "";
  if (!preserveAlert) {
    setBanner(els.authAlert, "");
  }
}

function populatePendingView(user, profile) {
  const status = profile?.verification_status || "pending_verification";
  const isRejected = status === "rejected";
  const isSuspended = status === "suspended";

  if (els.pendingStatusPill) {
    els.pendingStatusPill.classList.remove("pill-pending", "pill-rejected", "pill-approved");
    els.pendingStatusPill.classList.add(isRejected || isSuspended ? "pill-rejected" : "pill-pending");
    els.pendingStatusPill.textContent = isRejected
      ? "Verification Rejected"
      : isSuspended
      ? "Access Suspended"
      : "Pending Verification";
  }

  if (els.pendingProfileId) {
    els.pendingProfileId.textContent = user?.id ? `ID: ${user.id.slice(0, 8).toUpperCase()}` : "";
  }

  if (els.pendingTitle) {
    els.pendingTitle.textContent = isRejected
      ? "Advocate Verification Rejected"
      : isSuspended
      ? "Chamber Access Suspended"
      : "Advocate Verification Required";
  }

  if (els.pendingMessage) {
    els.pendingMessage.textContent = isRejected
      ? "Your registration could not be verified by a Senior Advocate / Chamber Administrator. Case dockets and operational queues remain locked."
      : isSuspended
      ? "Your chamber access has been suspended by a Senior Advocate / Chamber Administrator. Operational queues remain locked."
      : "Your registration is currently under review by an approved Senior Advocate / Chamber Administrator. Case dockets, cause lists, and conflict queues remain locked until your bar credentials are approved.";
  }

  const meta = user?.user_metadata || {};
  if (els.pvName) els.pvName.textContent = profile?.full_name || meta.full_name || "—";
  if (els.pvEmail) els.pvEmail.textContent = profile?.email || user?.email || "—";
  if (els.pvBarCouncil) els.pvBarCouncil.textContent = profile?.bar_council || meta.bar_council || "—";
  if (els.pvLicense) els.pvLicense.textContent = profile?.license_number || meta.license_number || "—";
  if (els.pvRole) {
    els.pvRole.textContent = formatRoleLabel(
      profile?.verified_role || profile?.requested_role || meta.requested_role
    );
  }
  if (els.pvCity) els.pvCity.textContent = profile?.practice_city || meta.practice_city || "—";

  setBanner(
    els.pendingAlert,
    isRejected
      ? "Verification rejected. Contact chamber administration."
      : isSuspended
      ? "Account suspended. Contact chamber administration."
      : "Pending Senior Advocate approval. Click 'Refresh Status' after verification.",
    isRejected || isSuspended ? "error" : "warn"
  );
}

function renderApprovedShell(user, profile, chamberSessionData = null) {
  setVisible(els.publicHeader, false);
  setVisible(els.loginView, false);
  setVisible(els.pendingView, false);
  setVisible(els.appShell, true);

  const chamberUser = chamberSessionData?.user || window.__HAQOOQ_CHAMBER_USER__ || {
    id: user.id,
    email: profile.email || user.email,
    name: profile.full_name || user.email || "Advocate",
    barLicenseNo: profile.license_number || "Verified",
    role: profile.verified_role || profile.requested_role || "associate_advocate",
    chamberId: "chamber-default",
    barCouncil: profile.bar_council || "Pakistan Bar Council (PBC)"
  };

  const displayName = chamberUser.name;
  const effectiveRole = formatRoleLabel(chamberUser.role);

  if (els.userCard) {
    els.userCard.innerHTML = "";
    const nameEl = document.createElement("strong");
    nameEl.textContent = displayName;
    const metaEl = document.createElement("small");
    metaEl.textContent = `${effectiveRole} • ${profile.license_number || "Verified"}`;
    els.userCard.appendChild(nameEl);
    els.userCard.appendChild(metaEl);
  }

  const isPlatformAdmin = user?.app_metadata?.role === "admin";
  setVisible(els.approvalsBtn, isPlatformAdmin);

  if (els.activeChamberDisplay) {
    els.activeChamberDisplay.innerHTML = "";
    const opt = document.createElement("option");
    opt.value = chamberUser.chamberId;
    opt.textContent = `${profile.bar_council || "Chamber"} (${chamberUser.chamberId})`;
    els.activeChamberDisplay.appendChild(opt);
  }

  window.dispatchEvent(
    new CustomEvent("haqooq:chamber-authenticated", {
      detail: {
        user: chamberUser,
        authUser: user,
        profile,
        supabase,
        token: chamberSessionData?.token || window.__HAQOOQ_CHAMBER_TOKEN__ || null
      }
    })
  );
}

function isEmailNotConfirmedError(err) {
  const code = String(err?.code || "").toLowerCase();
  const msg = String(err?.message || "").toLowerCase();
  return code === "email_not_confirmed" || msg.includes("email not confirmed");
}

function buildProfilePayloadFromSources(user) {
  const meta = user?.user_metadata || {};
  const cached = readPendingProfileCache();
  const matchesCached =
    cached &&
    ((cached.userId && cached.userId === user.id) ||
      (cached.email && user.email && cached.email.toLowerCase() === user.email.toLowerCase()));

  const src = matchesCached ? { ...meta, ...cached } : meta;
  const licenseNumber = String(src.license_number || "").trim();
  const fullName = String(src.full_name || "").trim();

  if (!licenseNumber) {
    return null;
  }

  const requestedRole = ["senior_advocate", "associate_advocate", "chamber_clerk"].includes(
    src.requested_role
  )
    ? src.requested_role
    : "associate_advocate";

  return {
    id: user.id,
    full_name: fullName || (user.email ? user.email.split("@")[0] : "Advocate"),
    email: String(user.email || src.email || "").trim().toLowerCase(),
    bar_council: String(src.bar_council || "Pakistan Bar Council (PBC)").trim(),
    license_number: licenseNumber,
    requested_role: requestedRole,
    verified_role: null,
    practice_city: String(src.practice_city || "Islamabad").trim(),
    practice_areas: String(src.practice_areas || "General Practice").trim(),
    chamber_notes: src.chamber_notes ? String(src.chamber_notes).trim() : null,
    verification_status: "pending_verification",
    attestation_accepted: true
  };
}

async function fetchAdvocateProfile(userId) {
  const { data, error } = await supabase
    .from("advocate_profiles")
    .select(
      "id, full_name, email, bar_council, license_number, requested_role, verified_role, practice_city, practice_areas, chamber_notes, verification_status, attestation_accepted, created_at, updated_at"
    )
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

async function exchangeSupabaseForChamberSession(accessToken) {
  const resp = await fetch("/api/chamber-supabase-session", {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`
    },
    body: JSON.stringify({ accessToken })
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.authenticated || !data?.user) {
    throw new Error(data?.error || `Failed to establish chamber API session (HTTP ${resp.status}).`);
  }
  window.__HAQOOQ_CHAMBER_USER__ = data.user;
  window.__HAQOOQ_CHAMBER_TOKEN__ = data.token;
  return data;
}

window.refreshChamberBackendSession = async () => {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) return null;
  return await exchangeSupabaseForChamberSession(token);
};

async function ensureAdvocateProfile(user, explicitPayload = null) {
  const existing = await fetchAdvocateProfile(user.id);
  if (existing) {
    clearPendingProfileCacheForEmail(user.email);
    return existing;
  }

  const payload = explicitPayload || buildProfilePayloadFromSources(user);
  if (!payload) {
    return null;
  }

  const { error: insertErr } = await supabase.from("advocate_profiles").insert(payload);
  if (insertErr) {
    if (insertErr.code === "23505") {
      const retryExisting = await fetchAdvocateProfile(user.id);
      if (retryExisting) {
        clearPendingProfileCacheForEmail(user.email);
        return retryExisting;
      }
      throw new Error(
        `This email (${payload.email}) or bar license number (${payload.license_number}) is already linked to another advocate profile.`
      );
    }
    throw insertErr;
  }

  clearPendingProfileCacheForEmail(user.email);
  return await fetchAdvocateProfile(user.id);
}

async function syncAuthenticatedState(session) {
  if (!supabase) return;

  if (!session?.user) {
    showLoginScreen(false);
    return;
  }

  if (isRecoveryMode) {
    showLoginScreen(true);
    return;
  }

  try {
    const profile = await ensureAdvocateProfile(session.user);

    if (!profile) {
      setVisible(els.publicHeader, true);
      setVisible(els.loginView, false);
      setVisible(els.pendingView, true);
      setVisible(els.appShell, false);
      populatePendingView(session.user, null);
      setBanner(
        els.pendingAlert,
        "Advocate profile record not found for this account. If this is not an enrolled advocate account, please sign out.",
        "error"
      );
      return;
    }

   if (profile.verification_status === "approved") {
      const chamberSessionData = await exchangeSupabaseForChamberSession(session.access_token);
      renderApprovedShell(session.user, profile, chamberSessionData);
    } else {
      window.__HAQOOQ_CHAMBER_USER__ = null;
      window.__HAQOOQ_CHAMBER_TOKEN__ = null;
      setVisible(els.publicHeader, true);
      setVisible(els.loginView, false);
      setVisible(els.pendingView, true);
      setVisible(els.appShell, false);
      populatePendingView(session.user, profile);
    }
  } catch (err) {
    setVisible(els.publicHeader, true);
    setVisible(els.loginView, false);
    setVisible(els.pendingView, true);
    setVisible(els.appShell, false);
    populatePendingView(session.user, null);
    setBanner(
      els.pendingAlert,
      err?.message || "Could not verify advocate profile status. Please refresh or sign out.",
      "error"
    );
  }
}

async function resendVerificationEmail(email, triggerBtn) {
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
      options: {
        emailRedirectTo: window.location.href.split("#")[0]
      }
    });
    if (error) throw error;
    setBanner(
      els.authAlert,
      `Verification email resent to ${email}. Please check your inbox and spam folder, confirm your email, then sign in.`,
      "success"
    );
  } catch (err) {
    setBanner(
      els.authAlert,
      err?.message || "Could not resend verification email. Please try again in a minute.",
      "error"
    );
  } finally {
    if (triggerBtn && triggerBtn.isConnected) {
      triggerBtn.disabled = false;
      triggerBtn.textContent = defaultText;
    }
  }
}

function renderPasswordUpdatePrompt() {
  showLoginScreen(true);
  showAuthMode("forgot");
  setBanner(
    els.authAlert,
    "Password recovery link verified. Enter a new password below to update your chamber credentials.",
    "info"
  );

  if (!els.forgotForm) return;
  const existingRecoveryWrap = document.getElementById("recoveryPasswordWrap");
  if (existingRecoveryWrap) return;

  const wrap = document.createElement("div");
  wrap.id = "recoveryPasswordWrap";
  wrap.className = "form-stack";

  const field = document.createElement("div");
  field.className = "field";
  const label = document.createElement("label");
  label.htmlFor = "newRecoveryPassword";
  label.textContent = "New Password (min 8 chars)";
  const input = document.createElement("input");
  input.id = "newRecoveryPassword";
  input.type = "password";
  input.minLength = 8;
  input.placeholder = "Enter new password";

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "btn btn-primary btn-block";
  saveBtn.textContent = "Update Password & Continue";
  saveBtn.addEventListener("click", async () => {
    const newPassword = input.value || "";
    if (newPassword.length < 8) {
      setBanner(els.authAlert, "New password must be at least 8 characters.", "error");
      return;
    }
    saveBtn.disabled = true;
    saveBtn.textContent = "Updating...";
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      isRecoveryMode = false;
      wrap.remove();
      const { data } = await supabase.auth.getSession();
      setBanner(els.authAlert, "Password updated successfully.", "success");
      await syncAuthenticatedState(data?.session || null);
    } catch (err) {
      setBanner(els.authAlert, err?.message || "Failed to update password.", "error");
      saveBtn.disabled = false;
      saveBtn.textContent = "Update Password & Continue";
    }
  });

  field.appendChild(label);
  field.appendChild(input);
  wrap.appendChild(field);
  wrap.appendChild(saveBtn);
  els.forgotForm.prepend(wrap);
}

async function handleAdvocateSignIn(event) {
  event?.preventDefault?.();
  if (isSubmittingSignIn) return;

  if (!supabase) {
    setBanner(
      els.authAlert,
      "Supabase configuration missing. Check window.__HAQOOQ_SUPABASE_URL__ and window.__HAQOOQ_SUPABASE_ANON_KEY__.",
      "error"
    );
    return;
  }

  setBanner(els.authAlert, "");
  const email = (els.loginEmail?.value || "").trim().toLowerCase();
  const password = els.loginPassword?.value || "";

  if (!email || !email.includes("@")) {
    setBanner(els.authAlert, "Enter a valid official chamber email address.", "error");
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
      await syncAuthenticatedState(data.session);
    }
  } catch (err) {
    if (isEmailNotConfirmedError(err)) {
      setBanner(
        els.authAlert,
        `Your email (${email}) is not confirmed yet. Confirm your account using the link sent to your inbox, or resend the verification email below.`,
        "warn",
        {
          label: "Resend Verification Email",
          onClick: (btn) => resendVerificationEmail(email, btn)
        }
      );
    } else {
      setBanner(els.authAlert, err?.message || "Sign in failed. Please check your credentials.", "error");
    }
  } finally {
    isSubmittingSignIn = false;
    setButtonBusy(els.loginSubmitBtn, els.loginSpinner, els.loginBtnLabel, false, "Signing in...");
  }
}

async function handleAdvocateSignUp(event) {
  event?.preventDefault?.();
  if (isSubmittingSignUp) return;

  if (!supabase) {
    setBanner(
      els.authAlert,
      "Supabase configuration missing. Check window.__HAQOOQ_SUPABASE_URL__ and window.__HAQOOQ_SUPABASE_ANON_KEY__.",
      "error"
    );
    return;
  }

  setBanner(els.authAlert, "");

  const fullName = (els.regFullName?.value || "").trim();
  const email = (els.regEmail?.value || "").trim().toLowerCase();
  const password = els.regPassword?.value || "";
  const confirmPassword = els.regConfirmPassword?.value || "";
  const barCouncil = (els.regBarCouncil?.value || "").trim();
  const licenseNumber = (els.regLicenseNumber?.value || "").trim();
  const requestedRole = (els.regRequestedRole?.value || "associate_advocate").trim();
  const practiceCity = (els.regPracticeCity?.value || "").trim();
  const practiceAreas = (els.regPracticeAreas?.value || "").trim();
  const chamberNotes = (els.regChamberNotes?.value || "").trim();
  const attestationAccepted = Boolean(els.regAttestation?.checked);

  if (fullName.length < 3) {
    setBanner(els.authAlert, "Enter your full name as listed on your bar license.", "error");
    return;
  }
  if (!email.includes("@")) {
    setBanner(els.authAlert, "Enter a valid official chamber email address.", "error");
    return;
  }
  if (password.length < 8) {
    setBanner(els.authAlert, "Password must be at least 8 characters long.", "error");
    return;
  }
  if (password !== confirmPassword) {
    setBanner(els.authAlert, "Password and Confirm Password do not match.", "error");
    return;
  }
  if (!barCouncil) {
    setBanner(els.authAlert, "Select your Bar Council jurisdiction.", "error");
    return;
  }
  if (licenseNumber.length < 3) {
    setBanner(els.authAlert, "Enter your Bar Enrollment / License Number.", "error");
    return;
  }
  if (!practiceCity || !practiceAreas) {
    setBanner(els.authAlert, "Primary Practice City and Practice Areas are required.", "error");
    return;
  }
  if (!attestationAccepted) {
    setBanner(
      els.authAlert,
      "Please confirm the text-only bar attestation and no-citizen-contact policy.",
      "error"
    );
    return;
  }

  const profileDraft = {
    email,
    full_name: fullName,
    bar_council: barCouncil,
    license_number: licenseNumber,
    requested_role: requestedRole,
    practice_city: practiceCity,
    practice_areas: practiceAreas,
    chamber_notes: chamberNotes || null,
    attestation_accepted: true
  };

  isSubmittingSignUp = true;
  setButtonBusy(els.regSubmitBtn, els.regSpinner, els.regBtnLabel, true, "Submitting...");

  try {
    writePendingProfileCache(profileDraft);

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: window.location.href.split("#")[0],
        data: {
          account_type: "advocate",
          full_name: fullName,
          bar_council: barCouncil,
          license_number: licenseNumber,
          requested_role: requestedRole,
          practice_city: practiceCity,
          practice_areas: practiceAreas,
          chamber_notes: chamberNotes || null,
          attestation_accepted: true
        }
      }
    });

    if (error) throw error;

    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      clearPendingProfileCacheForEmail(email);
      showAuthMode("signin");
      if (els.loginEmail) els.loginEmail.value = email;
      setBanner(
        els.authAlert,
        "An account with this email is already registered. Please sign in or use Forgot Password.",
        "warn"
      );
      return;
    }

    if (data?.session?.user) {
      const profile = await ensureAdvocateProfile(data.session.user, {
        id: data.session.user.id,
        full_name: fullName,
        email,
        bar_council: barCouncil,
        license_number: licenseNumber,
        requested_role: requestedRole,
        verified_role: null,
        practice_city: practiceCity,
        practice_areas: practiceAreas,
        chamber_notes: chamberNotes || null,
        verification_status: "pending_verification",
        attestation_accepted: true
      });
      els.signUpForm?.reset();
      await syncAuthenticatedState(data.session);
      if (profile && profile.verification_status !== "approved") {
        setBanner(
          els.pendingAlert,
          "Registration submitted. Your profile is pending Senior Advocate verification.",
          "success"
        );
      }
      return;
    }

    if (data?.user?.id) {
      writePendingProfileCache({ ...profileDraft, userId: data.user.id });
    }

    els.signUpForm?.reset();
    showAuthMode("signin");
    if (els.loginEmail) els.loginEmail.value = email;
    setBanner(
      els.authAlert,
      `Registration created for ${email}. Please confirm your email from your inbox first; once verified and signed in, your profile will enter Senior Advocate verification.`,
      "success",
      {
        label: "Resend Verification Email",
        onClick: (btn) => resendVerificationEmail(email, btn)
      }
    );
  } catch (err) {
    setBanner(els.authAlert, err?.message || "Advocate registration failed.", "error");
  } finally {
    isSubmittingSignUp = false;
    setButtonBusy(
      els.regSubmitBtn,
      els.regSpinner,
      els.regBtnLabel,
      false,
      "Submitting..."
    );
  }
}

async function handleForgotPassword(event) {
  event?.preventDefault?.();
  if (isSubmittingReset) return;

  if (!supabase) {
    setBanner(
      els.authAlert,
      "Supabase configuration missing. Check window.__HAQOOQ_SUPABASE_URL__ and window.__HAQOOQ_SUPABASE_ANON_KEY__.",
      "error"
    );
    return;
  }

  setBanner(els.authAlert, "");
  const email = (els.resetEmail?.value || els.loginEmail?.value || "").trim().toLowerCase();
  if (!email || !email.includes("@")) {
    setBanner(els.authAlert, "Enter a valid registered chamber email for password reset.", "error");
    return;
  }

  isSubmittingReset = true;
  setButtonBusy(els.resetSubmitBtn, els.resetSpinner, els.resetBtnLabel, true, "Sending...");
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.href.split("#")[0]
    });
    if (error) throw error;
    setBanner(
      els.authAlert,
      `Password reset link sent to ${email}. Check your inbox and spam folder.`,
      "success"
    );
  } catch (err) {
    setBanner(els.authAlert, err?.message || "Could not send password reset email.", "error");
  } finally {
    isSubmittingReset = false;
    setButtonBusy(els.resetSubmitBtn, els.resetSpinner, els.resetBtnLabel, false, "Sending...");
  }
}

async function refreshVerificationStatus() {
  if (!supabase) return;
  setBanner(els.pendingAlert, "Checking verification status...", "info");
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (!data?.session?.user) {
      showLoginScreen(false);
      return;
    }
    await syncAuthenticatedState(data.session);
  } catch (err) {
    setBanner(
      els.pendingAlert,
      err?.message || "Could not refresh verification status.",
      "error"
    );
  }
}

async function chamberLogout() {
  isRecoveryMode = false;
  window.__HAQOOQ_CHAMBER_USER__ = null;
  window.__HAQOOQ_CHAMBER_TOKEN__ = null;
  if (supabase) {
    try {
      await supabase.auth.signOut();
    } catch {
      // Ignore Supabase signOut error
    }
  }
  try {
    await fetch("/api/chamber-auth", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" })
    });
  } catch {
    // Ignore cookie clear error
  }
  window.dispatchEvent(new CustomEvent("haqooq:chamber-signed-out"));
  showLoginScreen(false);
  showAuthMode("signin");
}

// Expose global helpers required by inline attributes in chamber.html
window.switchAuthTab = showAuthMode;
window.togglePasswordVisibility = togglePasswordVisibility;
window.handleAdvocateSignIn = handleAdvocateSignIn;
window.handleAdvocateSignUp = handleAdvocateSignUp;
window.handleForgotPassword = handleForgotPassword;
window.refreshVerificationStatus = refreshVerificationStatus;
window.chamberLogout = chamberLogout;
window.haqooqChamberSignOut = chamberLogout;

// Initialize auth wiring on initial load
showAuthMode(currentAuthMode);

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  showLoginScreen(true);
  setBanner(
    els.authAlert,
    "Supabase keys missing. Set window.__HAQOOQ_SUPABASE_URL__ and window.__HAQOOQ_SUPABASE_ANON_KEY__ in chamber.html.",
    "error"
  );
} else {
  const clientFactory = window.supabase?.createClient || createClient;
  supabase = window.haqooqSupabase || clientFactory(SUPABASE_URL, SUPABASE_ANON_KEY);
  window.haqooqSupabase = supabase;

  supabase.auth.onAuthStateChange(async (event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      isRecoveryMode = true;
      renderPasswordUpdatePrompt();
      return;
    }
    if (event === "SIGNED_OUT") {
      isRecoveryMode = false;
      showLoginScreen(false);
      return;
    }
    await syncAuthenticatedState(session);
  });

  supabase.auth
    .getSession()
    .then(({ data }) => syncAuthenticatedState(data?.session || null))
    .catch((err) => {
      showLoginScreen(true);
      setBanner(els.authAlert, err?.message || "Failed to initialize chamber session.", "error");
    });
}
