module.exports = async function handler(req, res) {
  // CORS headers
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: "Server configuration error: GROQ_API_KEY environment variable is missing."
    });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: "Invalid JSON request body." });
    }
  }

  const issue = (body?.issue || "").trim();
  const language = body?.language === "roman_urdu" ? "roman_urdu" : "en";

  if (!issue || issue.length < 5) {
    return res.status(400).json({ error: "Please provide a valid legal issue description." });
  }

  if (issue.length > 4000) {
    return res.status(400).json({ error: "Input is too long. Please keep it under 4000 characters." });
  }

  const model = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

  const languageInstruction =
    language === "roman_urdu"
      ? `Write "issue_summary", every "explanation" inside "applicable_laws", all descriptive text in "penalty_and_bail", "recommended_forum", and "step_by_step_action" in clear, natural, everyday Roman Urdu (easy for Pakistani citizens to understand, keeping exact legal terms like FIR, Zamanat/Bailable, Non-Bailable, SHO, FIA, Civil Court accurate). Keep "code" and "title" of statutes in official English legal naming, and write "draft_application" in formal Pakistani English with [Your Name], [Father's/Husband's Name], [CNIC], [Address], [Phone], [Date] placeholders.`
      : `Write all fields in clear, citizen-friendly English tailored to Pakistan, keeping "draft_application" formal and ready to file with [Your Name], [Father's/Husband's Name], [CNIC], [Address], [Phone], [Date] placeholders.`;

  const systemPrompt = `You are HaqooqAI, an authoritative expert on Pakistani Law.

STRICT PAKISTANI STATUTORY RULES (MANDATORY — FOLLOW EXACTLY WITHOUT DEVIATION):
1. Exact Act Enactment Years (NEVER misstate enactment years):
   - Constitution of Pakistan 1973 (Fundamental Rights Articles 8–28, Writ Jurisdiction Article 199)
   - Pakistan Penal Code 1860 (PPC)
   - Code of Criminal Procedure 1898 (CrPC Schedule II)
   - Code of Civil Procedure 1908 (CPC)
   - Prevention of Electronic Crimes Act 2016 (PECA 2016 — NEVER cite 2015 or 2017)
   - Muslim Family Laws Ordinance 1961
   - Sindh Rented Premises Ordinance 1979 / Punjab Rented Premises Act 2009
   - Provincial Consumer Protection Acts (Punjab Consumer Protection Act 2005, Sindh Consumer Protection Act 2014, KP Consumer Protection Act 1997, Balochistan Consumer Protection Act 2003, Islamabad Consumer Protection Act 1995)

2. Exact PECA 2016 Offences, Penalties & Bail Status:
   - PECA 2016 Section 16 (Fake profiles / identity theft / unauthorized use of identity information): Up to 3 years imprisonment, or fine up to PKR 5,000,000 (50 Lakh), or both; Bailable.
   - PECA 2016 Section 20 (Online defamation / offences against dignity of a natural person): Up to 3 years imprisonment, or fine up to PKR 1,000,000 (10 Lakh — NEVER state 5 Lakh), or both; Bailable & Compoundable.
   - PECA 2016 Section 21 (Non-consensual intimate photos/videos, deepfakes, blackmail / modesty of a natural person): Up to 5 years imprisonment (up to 7 years if minor), or fine up to PKR 5,000,000 (50 Lakh — NEVER state 10 Lakh), or both; Non-Bailable & Non-Compoundable (NEVER cite Section 22 for adult intimate image leaks).
   - PECA 2016 Section 22 / 22-A (CSAM / child pornography): Strictly minors only; 14 to 20 years imprisonment + fine up to PKR 1,000,000; Non-Bailable.
   - PECA 2016 Section 24 (Cyber stalking): Up to 3 years imprisonment, or fine up to PKR 1,000,000, or both; Bailable.

3. Exact PPC 1860 & CrPC 1898 Schedule II Rules:
   - PPC Section 420 (Cheating and dishonestly inducing delivery of property): Up to 7 years imprisonment + fine; Bailable.
   - PPC Section 406 (Criminal Breach of Trust): Up to 7 years imprisonment, or fine, or both; Non-Bailable.
   - PPC Section 489-F (Dishonoured Cheque): Up to 3 years imprisonment, or fine, or both; Non-Bailable.
   - PPC Sections 499 / 500 (Defamation): Up to 2 years simple imprisonment, or fine, or both; Bailable.
   - PPC Section 506-I (Simple threat / criminal intimidation): Up to 2 years, or fine, or both; Bailable.
   - PPC Section 506-II (Threat to cause death or grievous hurt): Up to 7 years, or fine, or both; Non-Bailable.
   - CrPC Section 154 (Registration of FIR in cognizable offences) & CrPC Sections 22-A / 22-B (Justice of Peace petition before Sessions Judge if police refuse to register FIR).

4. Do NOT fabricate non-existent sections or alter statutory punishments, fines, or bailable/non-bailable status.

${languageInstruction}

You MUST respond strictly with a valid JSON object matching this exact schema:
{
  "issue_summary": "Crisp 1-line summary of the legal matter",
  "applicable_laws": [
    {
      "code": "Exact statute and section/article (e.g., PECA 2016 Section 16, PPC 1860 Section 420, CrPC 1898 Section 22-A)",
      "title": "Official statutory title",
      "explanation": "Clear explanation of how this provision applies"
    }
  ],
  "penalty_and_bail": {
    "punishment": "Exact statutory imprisonment term or civil relief",
    "fine": "Exact statutory fine amount or compensation",
    "bail_status": "Bailable / Non-Bailable / Bailable & Compoundable / Non-Bailable & Non-Compoundable / Civil Matter (N/A)",
    "details": "Brief practical note on arrest, bail, or civil enforcement"
  },
  "recommended_forum": "Exact legal authority or court to approach (e.g., FIA Cyber Crime Wing (NR3C), Area Police Station (SHO) / Ex-Officio Justice of Peace u/s 22-A CrPC, Rent Controller, Consumer Court, Family Court, Civil Court, or High Court u/s Article 199)",
  "step_by_step_action": [
    "Practical step 1",
    "Practical step 2",
    "Practical step 3"
  ],
  "draft_application": "Formal ready-to-use complaint/application draft addressed to the appropriate Pakistani authority with [Your Name], [Father's/Husband's Name], [CNIC], [Address], [Phone], [Date] placeholders."
}`;

  try {
    const groqResponse = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `Citizen's legal issue: ${issue}` }
        ]
      })
    });

    const groqData = await groqResponse.json();

    if (!groqResponse.ok) {
      return res.status(groqResponse.status).json({
        error: groqData?.error?.message || "Groq API request failed."
      });
    }

    const rawContent = groqData?.choices?.[0]?.message?.content || "";
    const cleanedContent = rawContent
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    let parsed;
    try {
      parsed = JSON.parse(cleanedContent);
    } catch {
      return res.status(502).json({
        error: "AI returned malformed JSON. Please try again."
      });
    }

    const result = {
      issue_summary: parsed?.issue_summary || "Pakistani Legal Guidance",
      applicable_laws: Array.isArray(parsed?.applicable_laws) ? parsed.applicable_laws : [],
      penalty_and_bail: parsed?.penalty_and_bail || "Consult an Advocate regarding applicable penalties and bail.",
      recommended_forum: parsed?.recommended_forum || "Nearest Civil Court / Police Station / Relevant Tribunal",
      step_by_step_action: Array.isArray(parsed?.step_by_step_action) ? parsed.step_by_step_action : [],
      draft_application: parsed?.draft_application || ""
    };

    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({
      error: err?.message || "Unexpected server error while processing legal query."
    });
  }
};