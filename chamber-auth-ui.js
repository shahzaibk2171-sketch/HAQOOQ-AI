export function createChamberAuth({ supabase, onAuthStateResolved }) {
  async function loadProfile(userId) {
    const { data, error } = await supabase
      .from("advocate_profiles")
      .select("id, full_name, email, bar_council, license_number, requested_role, verified_role, practice_city, practice_areas, verification_status")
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
    const { data, error } = await supabase.auth.signUp({
      email: form.email.trim(),
      password: form.password,
      options: {
        data: {
          full_name: form.fullName.trim(),
          bar_council: form.barCouncil,
          license_number: form.licenseNumber.trim(),
          requested_role: form.requestedRole
        }
      }
    });
    if (error) throw error;

    // Profile row created only when session exists; otherwise handle after email confirmation
    if (data.session?.user) {
      const { error: profileError } = await supabase.from("advocate_profiles").insert({
        id: data.session.user.id,
        full_name: form.fullName.trim(),
        email: form.email.trim(),
        bar_council: form.barCouncil,
        license_number: form.licenseNumber.trim(),
        requested_role: form.requestedRole,
        verified_role: null,
        practice_city: form.city.trim(),
        practice_areas: form.practiceAreas.trim(),
        chamber_notes: (form.notes || "").trim(),
        verification_status: "pending_verification",
        attestation_accepted: true
      });
      if (profileError) throw profileError;
    }

    return data;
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
