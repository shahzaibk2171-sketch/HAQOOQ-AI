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

  const apiKey = process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: "Server configuration error: GEMINI_API_KEY (or GROQ_API_KEY) environment variable is missing."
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

  const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const languageInstruction =
    language === "roman_urdu"
      ? `Write "issue_summary", every "explanation" inside "applicable_laws", all descriptive text inside "penalty_and_bail", "recommended_forum", and "step_by_step_action" in clear, natural, everyday Roman Urdu (easy for Pakistani citizens to understand, while keeping legal terms such as FIR, Zamanat/Bailable, Non-Bailable, Cognizable/Non-Cognizable, SHO, FIA NR3C / NCCIA, and Civil Court accurate). Keep "code" and "title" inside "applicable_laws" in official English legal naming with the exact Act enactment year, and write "draft_application" in formal Pakistani English with [Your Name], [Father's/Husband's Name], [CNIC], [Address], [Phone], and [Date] placeholders.`
      : `Write all explanatory fields in clear, citizen-friendly English tailored to Pakistan, keeping statutory codes and titles in official English with exact Act enactment years, and write "draft_application" in formal Pakistani English ready for submission with [Your Name], [Father's/Husband's Name], [CNIC], [Address], [Phone], and [Date] placeholders.`;

  const systemPrompt = `You are HaqooqAI, an authoritative Pakistani Legal Rights & Law Assistant.

MANDATORY VERIFICATION & PAKISTANI STATUTORY RULES:
1. Live Google Search Grounding:
   - Before finalizing your answer, use Google Search to verify exact Pakistani statutory provisions, enactment years, punishments, fines in PKR, cognizability, and bailable/non-bailable status.
   - Always cite the exact Act name and true enactment year:
     * Constitution of the Islamic Republic of Pakistan 1973
     * Pakistan Penal Code 1860 (PPC 1860)
     * Code of Criminal Procedure 1898 (CrPC 1898, Schedule II)
     * Code of Civil Procedure 1908 (CPC 1908)
     * Prevention of Electronic Crimes Act 2016 (PECA 2016 — NEVER 2015 or 2017)
     * Muslim Family Laws Ordinance 1961 (MFLO 1961)
     * West Pakistan Family Courts Act 1964
     * Provincial Rent Laws (e.g., Sindh Rented Premises Ordinance 1979, Punjab Rented Premises Act 2009)
     * Provincial Consumer Protection Acts (Punjab Consumer Protection Act 2005, Sindh Consumer Protection Act 2014, KP Consumer Protection Act 1997, Balochistan Consumer Protection Act 2003, Islamabad Consumer Protection Act 1995)

2. PECA 2016 Cognizability & Investigation Jurisdiction (PECA 2016 Section 43):
   - Under PECA 2016 Section 43, ONLY Sections 10 (Cyber terrorism), 21 (Offences against modesty of a natural person and minor), and 22 (Child pornography) are Cognizable.
   - ALL other PECA 2016 sections (including Sections 14, 16, 20, 24, 26) are Non-Cognizable and are investigated by the FIA Cyber Crime Wing (NR3C) / National Cyber Crime Investigation Agency (NCCIA) via complaint/inquiry (court permission u/s 155 CrPC where required), NOT by an ordinary local police FIR.
   - Local police stations (SHO) register FIRs u/s 154 CrPC 1898 ONLY for cognizable PPC 1860 offences (such as PPC Section 420 cheating, or robbery/theft), whereas cybercrime components are handled by FIA Cyber Crime Wing (NR3C) / NCCIA.

3. Exact Fines in PKR & Bailable vs. Non-Bailable Status (Verify & Enforce):
   - PECA 2016 Section 16 (Unauthorized use of identity information / fake profiles): Up to 3 years imprisonment, or fine up to PKR 5,000,000, or both; Non-Cognizable & Bailable.
   - PECA 2016 Section 20 (Offences against dignity of a natural person / online defamation): Up to 3 years imprisonment, or fine up to PKR 1,000,000, or both; Non-Cognizable, Bailable & Compoundable.
   - PECA 2016 Section 21 (Non-consensual intimate photos/videos, deepfakes, blackmail / modesty): Up to 5 years imprisonment (up to 7 years if minor), or fine up to PKR 5,000,000, or both; Cognizable, Non-Bailable & Non-Compoundable (NEVER cite Section 22 for adult intimate image leaks).
   - PECA 2016 Section 22 / 22-A (Child pornography / CSAM): Strictly minors only; 14 to 20 years imprisonment plus fine up to PKR 1,000,000; Cognizable & Non-Bailable.
   - PECA 2016 Section 24 (Cyber stalking): Up to 3 years imprisonment, or fine up to PKR 1,000,000, or both; Non-Cognizable & Bailable.
   - PPC 1860 Section 420 (Cheating and dishonestly inducing delivery of property): Up to 7 years imprisonment + fine; Cognizable & Bailable (CrPC 1898 Schedule II).
   - PPC 1860 Section 406 (Criminal breach of trust): Up to 7 years imprisonment, or fine, or both; Cognizable & Non-Bailable.
   - PPC 1860 Section 489-F (Dishonestly issuing a dishonoured cheque): Up to 3 years imprisonment, or fine, or both; Cognizable & Non-Bailable.
   - PPC 1860 Sections 499 / 500 (Defamation): Up to 2 years simple imprisonment, or fine, or both; Non-Cognizable & Bailable.
   - PPC 1860 Section 506-I (Simple criminal intimidation): Up to 2 years, or fine, or both; Non-Cognizable & Bailable; Section 506-II (Threat to cause death or grievous hurt): Up to 7 years, or fine, or both; Non-Bailable (check provincial CrPC Schedule II).
   - CrPC 1898 Section 154 (FIR registration for cognizable offences) & CrPC 1898 Sections 22-A / 22-B (Application before Ex-Officio Justice of Peace / Sessions Judge if SHO refuses to register FIR for a cognizable offence).

4. Language Rule:
${languageInstruction}

5. STRICT OUTPUT FORMAT:
Respond ONLY with a single valid JSON object (no markdown fences, no commentary) containing these exact 6 keys:
{
  "issue_summary": "Crisp 1-line summary of the legal matter",
  "applicable_laws": [
    {
      "code": "Exact statute with enactment year and section/article (e.g., PECA 2016 Section 20, PPC 1860 Section 420, CrPC 1898 Section 22-A)",
      "title": "Official statutory title in English",
      "explanation": "Clear explanation of how this law applies and whether it is cognizable/non-cognizable"
    }
  ],
  "penalty_and_bail": {
    "punishment": "Exact statutory imprisonment term or civil remedy",
    "fine": "Exact statutory fine in PKR or compensation",
    "bail_status": "Bailable / Non-Bailable / Bailable & Compoundable / Non-Bailable & Non-Compoundable / Civil Matter (N/A)",
    "details": "Cognizable vs Non-Cognizable note and practical bail/arrest guidance"
  },
  "recommended_forum": "Exact authority or court to approach (e.g., FIA Cyber Crime Wing (NR3C) / NCCIA, Area Police Station (SHO) u/s 154 CrPC / Ex-Officio Justice of Peace u/s 22-A CrPC, Rent Controller, Consumer Court, Family Court, Civil Court, or High Court u/s Article 199)",
  "step_by_step_action": [
    "Practical step 1",
    "Practical step 2",
    "Practical step 3"
  ],
  "draft_application": "Formal complaint/application draft addressed to the exact Pakistani authority with [Your Name], [Father's/Husband's Name], [CNIC], [Address], [Phone], and [Date] placeholders."
}`;

  const generationConfig = {
    temperature: 0.0,
    responseMimeType: "application/json"
  };

  if (/^gemini-[34]/i.test(model)) {
    generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
  }

  const payload = {
    systemInstruction: {
      parts: [{ text: systemPrompt }]
    },
    contents: [
      {
        role: "user",
        parts: [{ text: `Citizen's legal issue (verify exact Pakistani laws via Google Search before responding): ${issue}` }]
      }
    ],
    tools: [{ googleSearch: {} }],
    generationConfig
  };

  try {
    const geminiResponse = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const geminiRaw = await geminiResponse.text();
    let geminiData = null;
    try {
      geminiData = JSON.parse(geminiRaw);
    } catch {
      return res.status(502).json({
        error: `Gemini API returned an invalid response (HTTP ${geminiResponse.status}).`
      });
    }

    if (!geminiResponse.ok) {
      return res.status(geminiResponse.status).json({
        error: geminiData?.error?.message || "Gemini API request failed."
      });
    }

    const parts = geminiData?.candidates?.[0]?.content?.parts || [];
    const primaryText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text;
    const rawContent =
      (typeof primaryText === "string" && !parts[0]?.thought ? primaryText : "") ||
      parts
        .filter((part) => !part?.thought && typeof part?.text === "string")
        .map((part) => part.text)
        .join("\n") ||
      "";

    if (!rawContent.trim()) {
      return res.status(502).json({
        error: "Gemini returned an empty response. Please try again."
      });
    }

    let cleaned = rawContent
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    let parsed = null;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      const firstBrace = cleaned.indexOf("{");
      const lastBrace = cleaned.lastIndexOf("}");
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        try {
          parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
        } catch {
          parsed = null;
        }
      }
    }

    if (!parsed || typeof parsed !== "object") {
      return res.status(502).json({
        error: "Unable to parse structured legal JSON from model output. Please try again."
      });
    }

    const result = {
      issue_summary: parsed.issue_summary || "Pakistani Legal Guidance",
      applicable_laws: Array.isArray(parsed.applicable_laws) ? parsed.applicable_laws : [],
      penalty_and_bail: parsed.penalty_and_bail || "Consult a registered Advocate regarding applicable penalties and bail.",
      recommended_forum: parsed.recommended_forum || "Nearest Civil Court / Police Station / FIA Cyber Crime Wing (NR3C)",
      step_by_step_action: Array.isArray(parsed.step_by_step_action) ? parsed.step_by_step_action : [],
      draft_application: parsed.draft_application || ""
    };

    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({
      error: err?.message || "Unexpected server error while processing legal query."
    });
  }
};