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

export function createChamberAuth({ supabase, onAuthStateResolved }) {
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

  async function signIn(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password
    });
    if (error) throw error;
    const profile = await loadProfile(data.user.id);
    return { user: data.user, profile };
  }

  async function signUpAdvocate(form) {
    const cleanEmail = form.email.trim();
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password: form.password,
      options: {
        data: {
          full_name: form.fullName.trim(),
          bar_council: form.barCouncil || "Pakistan Bar Council",
          license_number: form.licenseNumber.trim(),
          requested_role: form.requestedRole || "associate_advocate"
        }
      }
    });
    if (error) throw error;

    let profileInserted = false;
    if (data.session?.user) {
      const { error: profileError } = await supabase.from("advocate_profiles").insert({
        id: data.session.user.id,
        full_name: form.fullName.trim(),
        email: cleanEmail,
        bar_council: form.barCouncil || "Pakistan Bar Council",
        license_number: form.licenseNumber.trim(),
        requested_role: form.requestedRole || "associate_advocate",
        verified_role: null,
        practice_city: form.city.trim(),
        practice_areas: form.practiceAreas.trim(),
        chamber_notes: (form.notes || "").trim(),
        verification_status: "pending_verification",
        attestation_accepted: true
      });
      if (profileError) throw profileError;
      profileInserted = true;
    }

    return { ...data, profileInserted };
  }

  async function resetPassword(email) {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
    if (error) throw error;
  }

  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }

  supabase.auth.onAuthStateChange(async (_event, session) => {
    if (!session?.user) {
      onAuthStateResolved?.({ user: null, profile: null });
      return;
    }
    try {
      const profile = await loadProfile(session.user.id);
      onAuthStateResolved?.({ user: session.user, profile });
    } catch (err) {
      onAuthStateResolved?.({ user: session.user, profile: null, error: err });
    }
  });

  return { loadProfile, signIn, signUpAdvocate, resetPassword, signOut };
}

(() => {
  const authAlert = document.getElementById("chamberAuthAlert");
  const tabSignIn = document.getElementById("authTabSignIn");
  const tabSignUp = document.getElementById("authTabSignUp");
  const signInForm = document.getElementById("signInForm");
  const forgotBtn = document.getElementById("forgotPasswordBtn");
  const forgotForm = document.getElementById("forgotPasswordForm");
  const signUpForm = document.getElementById("signUpForm");
  const pendingView = document.getElementById("pendingVerificationView");
  const pendingAlert = document.getElementById("pendingAlert");
  const appShell = document.getElementById("chamberAppShell");
  const userCard = document.getElementById("sidebarUserCard");
  const approvalsBtn = document.getElementById("navApprovalsBtn");

  const setAlert = (el, msg, isError = false) => {
    if (!el) return;
    el.textContent = msg || "";
    el.hidden = !msg;
    el.dataset.state = isError ? "error" : "info";
  };

  const setBusy = (btn, busy, label) => {
    if (!btn) return;
    if (!btn.dataset.defaultText) btn.dataset.defaultText = btn.textContent;
    btn.disabled = busy;
    btn.textContent = busy ? label : btn.dataset.defaultText;
  };

  const showAuthMode = (mode) => {
    const isSignUp = mode === "signup";
    if (tabSignIn) tabSignIn.setAttribute("aria-selected", String(!isSignUp));
    if (tabSignUp) tabSignUp.setAttribute("aria-selected", String(isSignUp));
    if (signInForm) signInForm.hidden = isSignUp;
    if (signUpForm) signUpForm.hidden = !isSignUp;
    if (forgotForm) forgotForm.hidden = true;
    setAlert(authAlert, "");
  };

  tabSignIn?.addEventListener("click", () => showAuthMode("signin"));
  tabSignUp?.addEventListener("click", () => showAuthMode("signup"));

  forgotBtn?.addEventListener("click", () => {
    if (!forgotForm) return;
    const nextHidden = !forgotForm.hidden;
    forgotForm.hidden = nextHidden;
    if (!nextHidden) {
      const loginEmail = document.getElementById("loginEmail")?.value || "";
      const resetEmail = document.getElementById("resetEmail");
      if (resetEmail && loginEmail) resetEmail.value = loginEmail;
    }
  });

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    setAlert(
      authAlert,
      "Supabase public config missing. Set window.__HAQOOQ_SUPABASE_URL__ and window.__HAQOOQ_SUPABASE_ANON_KEY__.",
      true
    );
    return;
  }

  const supabase = window.haqooqSupabase || createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  window.haqooqSupabase = supabase;

  const auth = createChamberAuth({
    supabase,
    onAuthStateResolved: ({ user, profile, error }) => {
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
        const label = profile?.full_name || user.email || "Advocate";
        const role = profile?.verified_role || profile?.requested_role || status;
        userCard.textContent = `${label} • ${role}`;
      }

      if (approvalsBtn) {
        const canApprove = profile?.verified_role === "senior_advocate";
        approvalsBtn.hidden = !canApprove;
      }

      if (!isApproved && pendingAlert) {
        const msg =
          status === "rejected"
            ? "Your chamber verification request was rejected. Contact chamber administration."
            : "Account pending verification. Chamber case queue stays locked until approved.";
        setAlert(pendingAlert, msg, status === "rejected");
      }
    }
  });

  const loginSubmitBtn = document.getElementById("loginSubmitBtn");
  signInForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    setAlert(authAlert, "");
    const email = document.getElementById("loginEmail")?.value || "";
    const password = document.getElementById("loginPassword")?.value || "";
    if (!email.trim() || !password) {
      setAlert(authAlert, "Enter both chamber email and password.", true);
      return;
    }
    setBusy(loginSubmitBtn, true, "Signing in...");
    try {
      await auth.signIn(email, password);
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
    const email =
      document.getElementById("resetEmail")?.value ||
      document.getElementById("loginEmail")?.value ||
      "";
    if (!email.trim()) {
      setAlert(authAlert, "Enter your email address for password reset.", true);
      return;
    }
    setBusy(resetSubmitBtn, true, "Sending...");
    try {
      await auth.resetPassword(email);
      setAlert(authAlert, "Password reset link sent to your email.");
    } catch (err) {
      setAlert(authAlert, err.message || "Could not send reset email.", true);
    } finally {
      setBusy(resetSubmitBtn, false);
    }
  });

  const regSubmitBtn = document.getElementById("regSubmitBtn");
  signUpForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    setAlert(authAlert, "");

    const fullName = document.getElementById("regFullName")?.value || "";
    const email = document.getElementById("regEmail")?.value || "";
    const password = document.getElementById("regPassword")?.value || "";
    const confirmPassword = document.getElementById("regConfirmPassword")?.value || "";
    const licenseNumber = document.getElementById("regLicenseNumber")?.value || "";
    const city = document.getElementById("regPracticeCity")?.value || "";
    const practiceAreas = document.getElementById("regPracticeAreas")?.value || "";
    const attested = Boolean(document.getElementById("regAttestation")?.checked);

    if (password.length < 8) {
      setAlert(authAlert, "Password must be at least 8 characters.", true);
      return;
    }
    if (password !== confirmPassword) {
      setAlert(authAlert, "Password and confirm password do not match.", true);
      return;
    }
    if (!attested) {
      setAlert(authAlert, "Confirm the text-only bar attestation before submitting.", true);
      return;
    }

    setBusy(regSubmitBtn, true, "Submitting...");
    try {
      const result = await auth.signUpAdvocate({
        fullName,
        email,
        password,
        licenseNumber,
        city,
        practiceAreas
      });
      setAlert(
        authAlert,
        result.profileInserted
          ? "Registration saved as pending verification."
          : "Account created. Confirm your email first, then sign in to complete chamber review."
      );
      showAuthMode("signin");
    } catch (err) {
      setAlert(authAlert, err.message || "Registration failed.", true);
    } finally {
      setBusy(regSubmitBtn, false);
    }
  });

  window.haqooqChamberSignOut = () => auth.signOut().catch(() => {});
})();
