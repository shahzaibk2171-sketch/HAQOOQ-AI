import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL =
  window.__HAQOOQ_SUPABASE_URL__ ||
  window.SUPABASE_URL ||
  document.querySelector('meta[name="supabase-url"]')?.content ||
  "";

const SUPABASE_ANON_KEY =
  window.__HAQOOQ_SUPABASE_ANON_KEY__ ||
  window.SUPABASE_ANON_KEY ||
  document.querySelector('meta[name="supabase-anon-key"]')?.content ||
  "";

const authAlert = document.getElementById("chamberAuthAlert");
const tabSignIn = document.getElementById("authTabSignIn");
const tabSignUp = document.getElementById("authTabSignUp");
const signInForm = document.getElementById("signInForm");
const signUpForm = document.getElementById("signUpForm");
const forgotBtn = document.getElementById("forgotPasswordBtn");
const forgotForm = document.getElementById("forgotPasswordForm");
const pendingView = document.getElementById("pendingVerificationView");
const pendingAlert = document.getElementById("pendingAlert");
const appShell = document.getElementById("chamberAppShell");
const userCard = document.getElementById("sidebarUserCard");
const approvalsBtn = document.getElementById("navApprovalsBtn");

function setAlert(el, msg, isError = false) {
  if (!el) return;
  el.textContent = msg || "";
  el.hidden = !msg;
  el.style.display = msg ? "block" : "none";
  el.dataset.state = isError ? "error" : "info";
}

function setBusy(btn, busy, label) {
  if (!btn) return;
  if (!btn.dataset.defaultText) btn.dataset.defaultText = btn.textContent;
  btn.disabled = busy;
  btn.textContent = busy ? label : btn.dataset.defaultText;
}

function showAuthMode(mode) {
  const isSignUp = mode === "signup";
  tabSignIn?.setAttribute("aria-selected", String(!isSignUp));
  tabSignUp?.setAttribute("aria-selected", String(isSignUp));
  tabSignIn?.classList.toggle("is-active", !isSignUp);
  tabSignUp?.classList.toggle("is-active", isSignUp);

  if (signInForm) {
    signInForm.hidden = isSignUp;
    signInForm.style.display = isSignUp ? "none" : "";
  }
  if (signUpForm) {
    signUpForm.hidden = !isSignUp;
    signUpForm.style.display = isSignUp ? "" : "none";
  }
  if (forgotForm) {
    forgotForm.hidden = true;
    forgotForm.style.display = "none";
  }
  setAlert(authAlert, "");
}

// 1) Show / Hide password buttons (works even before Supabase is ready)
document.addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  const label = (btn.textContent || "").trim().toLowerCase();
  if (label !== "show" && label !== "hide" && !btn.hasAttribute("data-toggle-password")) return;

  const wrap = btn.closest(".input-group, .password-field, .field, div") || btn.parentElement;
  const input =
    (btn.dataset.target && document.getElementById(btn.dataset.target)) ||
    wrap?.querySelector('input[type="password"], input[data-was-password="1"]');

  if (!input) return;
  const showing = input.type === "text";
  input.type = showing ? "password" : "text";
  input.dataset.wasPassword = "1";
  btn.textContent = showing ? "Show" : "Hide";
});

// 2) Tab switching
tabSignIn?.addEventListener("click", (e) => {
  e.preventDefault();
  showAuthMode("signin");
});
tabSignUp?.addEventListener("click", (e) => {
  e.preventDefault();
  showAuthMode("signup");
});

forgotBtn?.addEventListener("click", (e) => {
  e.preventDefault();
  if (!forgotForm) return;
  const nextHidden = !forgotForm.hidden;
  forgotForm.hidden = nextHidden;
  forgotForm.style.display = nextHidden ? "none" : "";
  if (!nextHidden) {
    const resetEmail = document.getElementById("resetEmail");
    const loginEmail = document.getElementById("loginEmail")?.value || "";
    if (resetEmail && loginEmail.includes("@")) resetEmail.value = loginEmail;
  }
});

// 3) Guard missing Supabase keys cleanly
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  setAlert(
    authAlert,
    "Supabase keys missing. Set window.__HAQOOQ_SUPABASE_URL__ and window.__HAQOOQ_SUPABASE_ANON_KEY__ in chamber.html.",
    true
  );
} else {
  const supabase = window.haqooqSupabase || createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  window.haqooqSupabase = supabase;

  async function loadProfile(userId) {
    const { data, error } = await supabase
      .from("advocate_profiles")
      .select(
        "id, full_name, email, bar_council, license_number, requested_role, verified_role, practice_city, practice_areas, verification_status"
      )
      .eq("id", userId)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  function applyAuthState({ user, profile, error }) {
    if (error) {
      setAlert(authAlert, error.message || "Could not verify advocate profile.", true);
      if (pendingView) pendingView.hidden = true;
      if (appShell) appShell.hidden = true;
      return;
    }
    if (!user) {
      if (pendingView) pendingView.hidden = true;
      if (appShell) appShell.hidden = true;
      if (userCard) userCard.textContent = "Not signed in";
      return;
    }

    const status = profile?.verification_status || "pending_verification";
    const isApproved = status === "approved";
    if (pendingView) pendingView.hidden = isApproved;
    if (appShell) appShell.hidden = !isApproved;

    if (userCard) {
      const role = profile?.verified_role || profile?.requested_role || status;
      userCard.textContent = `${profile?.full_name || user.email || "Advocate"} • ${role}`;
    }
    if (approvalsBtn) {
      approvalsBtn.hidden = profile?.verified_role !== "senior_advocate";
    }
    if (!isApproved && pendingAlert) {
      setAlert(
        pendingAlert,
        status === "rejected"
          ? "Verification rejected. Contact chamber administration."
          : "Pending verification. Case queue stays locked until approved.",
        status === "rejected"
      );
    }
  }

  supabase.auth.onAuthStateChange(async (_event, session) => {
    if (!session?.user) {
      applyAuthState({ user: null, profile: null });
      return;
    }
    try {
      const profile = await loadProfile(session.user.id);
      applyAuthState({ user: session.user, profile });
    } catch (err) {
      applyAuthState({ user: session.user, profile: null, error: err });
    }
  });

  const loginSubmitBtn = document.getElementById("loginSubmitBtn");
  signInForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    setAlert(authAlert, "");
    const email = (document.getElementById("loginEmail")?.value || "").trim();
    const password = document.getElementById("loginPassword")?.value || "";

    if (!email.includes("@")) {
      setAlert(authAlert, "Enter a valid chamber email address (not 'chamber-default').", true);
      return;
    }
    if (!password) {
      setAlert(authAlert, "Password is required.", true);
      return;
    }

    setBusy(loginSubmitBtn, true, "Signing in...");
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    } catch (err) {
      setAlert(authAlert, err.message || "Sign in failed.", true);
    } finally {
      setBusy(loginSubmitBtn, false);
    }
  });

  const resetSubmitBtn = document.getElementById("resetSubmitBtn");
  forgotForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    setAlert(authAlert, "");
    const email = (
      document.getElementById("resetEmail")?.value ||
      document.getElementById("loginEmail")?.value ||
      ""
    ).trim();
    if (!email.includes("@")) {
      setAlert(authAlert, "Enter a valid email for password reset.", true);
      return;
    }
    setBusy(resetSubmitBtn, true, "Sending...");
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email);
      if (error) throw error;
      setAlert(authAlert, "Reset link sent to your email.");
    } catch (err) {
      setAlert(authAlert, err.message || "Could not send reset link.", true);
    } finally {
      setBusy(resetSubmitBtn, false);
    }
  });

  const regSubmitBtn = document.getElementById("regSubmitBtn");
  signUpForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    setAlert(authAlert, "");

    const fullName = (document.getElementById("regFullName")?.value || "").trim();
    const email = (document.getElementById("regEmail")?.value || "").trim();
    const password = document.getElementById("regPassword")?.value || "";
    const confirmPassword = document.getElementById("regConfirmPassword")?.value || "";
    const licenseNumber = (document.getElementById("regLicenseNumber")?.value || "").trim();
    const city = (document.getElementById("regPracticeCity")?.value || "").trim();
    const practiceAreas = (document.getElementById("regPracticeAreas")?.value || "").trim();
    const attested = Boolean(document.getElementById("regAttestation")?.checked);

    if (!fullName || !email.includes("@") || !licenseNumber || !city || !practiceAreas) {
      setAlert(authAlert, "Fill all required advocate fields with a valid email.", true);
      return;
    }
    if (password.length < 8 || password !== confirmPassword) {
      setAlert(authAlert, "Password must be 8+ chars and match confirmation.", true);
      return;
    }
    if (!attested) {
      setAlert(authAlert, "Confirm the text-only bar attestation first.", true);
      return;
    }

    setBusy(regSubmitBtn, true, "Submitting...");
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName, license_number: licenseNumber }
        }
      });
      if (error) throw error;

      let inserted = false;
      if (data.session?.user) {
        const { error: pErr } = await supabase.from("advocate_profiles").insert({
          id: data.session.user.id,
          full_name: fullName,
          email,
          bar_council: document.getElementById("regBarCouncil")?.value || "Pakistan Bar Council",
          license_number: licenseNumber,
          requested_role: document.getElementById("regRole")?.value || "associate_advocate",
          verified_role: null,
          practice_city: city,
          practice_areas: practiceAreas,
          verification_status: "pending_verification",
          attestation_accepted: true
        });
        if (pErr) throw pErr;
        inserted = true;
      }

      setAlert(
        authAlert,
        inserted
          ? "Registration saved as pending verification."
          : "Account created. Confirm your email first, then sign in."
      );
      showAuthMode("signin");
    } catch (err) {
      setAlert(authAlert, err.message || "Registration failed.", true);
    } finally {
      setBusy(regSubmitBtn, false);
    }
  });

  window.haqooqChamberSignOut = () => supabase.auth.signOut().catch(() => {});
}

window.switchAuthTab = (mode) => showAuthMode(mode);
window.togglePasswordVisibility = (inputId, btn) => {
  const input = document.getElementById(inputId);
  if (!input) return;
  const showing = input.type === "text";
  input.type = showing ? "password" : "text";
  input.dataset.wasPassword = "1";
  if (btn) btn.textContent = showing ? "Show" : "Hide";
};

window.handleAdvocateSignIn = async (event) => {
  event?.preventDefault?.();
  const form = document.getElementById("signInForm");
  if (form) form.requestSubmit();
};

window.handleAdvocateSignUp = async (event) => {
  event?.preventDefault?.();
  const form = document.getElementById("signUpForm");
  if (form) form.requestSubmit();
};

window.handleForgotPassword = async (event) => {
  event?.preventDefault?.();
  const form = document.getElementById("forgotPasswordForm");
  if (form) form.requestSubmit();
};
