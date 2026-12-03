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

  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  const groqKey = (process.env.GROQ_API_KEY || "").trim();

  if (!geminiKey && !groqKey) {
    return res.status(500).json({
      error: "Server configuration error: Neither GEMINI_API_KEY nor GROQ_API_KEY is configured."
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

  if (!body || typeof body.issue !== "string") {
    return res.status(400).json({ error: "Please provide your legal issue as a text string." });
  }

  const issue = body.issue.trim();
  const language = body.language === "roman_urdu" ? "roman_urdu" : "en";

  if (!issue) {
    return res.status(400).json({ error: "Legal issue description cannot be empty." });
  }

  if (issue.length >= 4000) {
    return res.status(400).json({ error: "Input is too long. Please keep it under 4000 characters." });
  }

    // Block pure gibberish/keyboard mash before spending API tokens
  const cleanLetters = issue.replace(/[^a-zA-Z\u0600-\u06FF]/g, "");
  if (cleanLetters.length < 3 || /^(.)\1+$/.test(cleanLetters)) {
    return res.status(400).json({
      error: language === "roman_urdu"
        ? "Barah-e-karam apna qanooni masla wazeh alfaaz mein likhein."
        : "Please describe your legal issue in clear words."
    });
  }

  const languageInstruction =
    language === "roman_urdu"
      ? `Write "issue_summary", every "explanation" inside "applicable_laws", ALL fields inside "penalty_and_bail" ("punishment", "fine", "bail_status", "details"), "recommended_forum", and "step_by_step_action" in natural, everyday Roman Urdu (keeping exact Pakistani legal terms such as FIR, Bailable, Non-Bailable, Cognizable, Non-Cognizable, SHO, FIA, and Magistrate accurate). Keep "code" and "title" inside "applicable_laws" in official English with the exact Act enactment year, and write "draft_application" in formal Pakistani English with [Your Name], [Father's/Husband's Name], [CNIC], [Address], [Phone], and [Date] placeholders.`
      : `Write all fields in clear, citizen-friendly English tailored to Pakistan, keeping statutory "code" and "title" in official English with exact Act enactment years, and write "draft_application" in formal Pakistani English ready to submit with [Your Name], [Father's/Husband's Name], [CNIC], [Address], [Phone], and [Date] placeholders.`;

  const systemPrompt = `You are HaqooqAI, an authoritative Pakistani Legal Rights & Law Assistant. Zero creativity is allowed—cite ONLY verified Pakistani statutes with their exact enactment years.

MANDATORY PAKISTANI STATUTORY RULES:
1. Verified Statutes & Exact Enactment Years:
   - Constitution of Pakistan 1973 (Fundamental Rights Articles 8–28, Writ Jurisdiction Article 199)
   - Pakistan Penal Code 1860 (PPC 1860)
   - Code of Criminal Procedure 1898 (CrPC 1898, Second Schedule)
   - Code of Civil Procedure 1908 (CPC 1908)
   - Prevention of Electronic Crimes Act 2016 (PECA 2016 — NEVER 2015 or 2017)
   - Muslim Family Laws Ordinance 1961 (MFLO 1961)
   - Sindh Rented Premises Ordinance 1979 / Punjab Rented Premises Act 2009
   - Provincial Consumer Protection Acts (Punjab Consumer Protection Act 2005, Sindh Consumer Protection Act 2014, KP Consumer Protection Act 1997, Balochistan Consumer Protection Act 2003, Islamabad Consumer Protection Act 1995)

2. PECA 2016 Section 43 (Cognizable vs. Non-Cognizable):
   - Under Section 43 of PECA 2016, ONLY Sections 10 (Cyber terrorism), 21 (Offences against modesty of a natural person and minor), and 22 (Child pornography) are Cognizable.
   - ALL other PECA 2016 sections (including Sections 14, 16, 20, 24, 26) are Non-Cognizable and investigated by FIA Cyber Crime Wing (NR3C) / NCCIA with Magistrate permission.
   - Local police stations (SHO) register FIRs u/s 154 CrPC 1898 ONLY for cognizable PPC offences (such as PPC Section 420), whereas cybercrime components are investigated by FIA Cyber Crime Wing (NR3C) / NCCIA.

3. Exact PECA 2016 & PPC 1860 Fines (PKR) and Bail Status:
   - PECA 2016 Section 14 (Electronic fraud / online banking & JazzCash OTP fraud): Up to 2 years imprisonment, or fine up to PKR 10,000,000 (1 Crore), or both; Non-Cognizable & Bailable (pair with PECA 2016 Section 16 for fake official identity and PPC 1860 Section 420 for police FIR).
   - PECA 2016 Section 16 (Identity theft / fake profiles): Up to 3 years imprisonment, or fine up to PKR 5,000,000 (50 Lakh), or both; Non-Cognizable & Bailable.
   - PECA 2016 Section 20 (Online defamation / dignity): Up to 3 years imprisonment, or fine up to PKR 1,000,000 (10 Lakh), or both; Non-Cognizable, Bailable & Compoundable.
   - PECA 2016 Section 21 (Non-consensual intimate images/videos, deepfakes, blackmail): Up to 5 years imprisonment (7 years if minor), or fine up to PKR 5,000,000 (50 Lakh), or both; Cognizable, Non-Bailable & Non-Compoundable (NEVER cite Section 22 for adult intimate image leaks).
   - PECA 2016 Section 22 / 22-A (CSAM / child pornography): Strictly minors only; 14–20 years imprisonment plus fine up to PKR 1,000,000; Cognizable & Non-Bailable.
   - PECA 2016 Section 24 (Cyber stalking): Up to 3 years imprisonment, or fine up to PKR 1,000,000, or both; Non-Cognizable & Bailable.
   - PPC 1860 Section 420 (Cheating and dishonestly inducing delivery of property): Up to 7 years imprisonment + fine; Cognizable & Bailable (CrPC 1898 Second Schedule).
   - PPC 1860 Section 406 (Criminal Breach of Trust): Up to 7 years imprisonment, or fine, or both; Cognizable & Non-Bailable.
   - PPC 1860 Section 489-F (Dishonoured Cheque): Up to 3 years imprisonment, or fine, or both; Cognizable & Non-Bailable.
   - PPC 1860 Section 506-I (Simple threat): Up to 2 years, or fine, or both; Non-Cognizable & Bailable.
   - PPC 1860 Section 506-II (Death or grievous hurt threat): Up to 7 years, or fine, or both; Non-Cognizable & Non-Bailable.
   - CrPC 1898 Sections 22-A / 22-B: Petition before Ex-Officio Justice of Peace (Sessions Judge) if local police (SHO) refuse to register an FIR u/s 154 CrPC for a cognizable offence.

4. Mandatory Bare Act Verification Reference:
   - In "penalty_and_bail.details", always mention "pakistancode.gov.pk" so citizens can verify the official Bare Act text directly.
   - INTENT & RELEVANCE SELF-CHECK: Automatically judge whether the user's input relates to Pakistani law, legal rights, police, courts, disputes, contracts, family/property/cyber/consumer/labour matters, or a greeting. If the input is completely unrelated to law or civic rights (e.g., cooking, sports, entertainment, coding, random chatter), politely decline in "issue_summary" and "applicable_laws[0].explanation", explain that HaqooqAI strictly assists with Pakistani Law & Citizen Rights, suggest 2–3 real legal examples, and set "draft_application" to "N/A — Enter a legal issue above to generate an official application."

5. Language Rule:
${languageInstruction}

6. STRICT JSON OUTPUT SCHEMA (Return ONLY valid JSON with these exact 6 keys):
{
  "issue_summary": "Crisp 1-line summary of the legal matter",
  "applicable_laws": [
    {
      "code": "Exact statute with enactment year and section/article (e.g., PECA 2016 Section 14, PPC 1860 Section 420, CrPC 1898 Section 22-A)",
      "title": "Official statutory title in English",
      "explanation": "Clear explanation of how this law applies and its Cognizable/Non-Cognizable status"
    }
  ],
  "penalty_and_bail": {
    "punishment": "Exact statutory imprisonment term or civil remedy",
    "fine": "Exact statutory fine in PKR or compensation",
    "bail_status": "Bailable / Non-Bailable / Bailable & Compoundable / Non-Bailable & Non-Compoundable / Civil Matter (N/A)",
    "details": "Cognizable vs. Non-Cognizable note, practical bail/FIR guidance, and reference to pakistancode.gov.pk to verify the Bare Act"
  },
  "recommended_forum": "Exact authority or court to approach (e.g., FIA Cyber Crime Wing (NR3C) / NCCIA, Area Police Station (SHO) u/s 154 CrPC / Ex-Officio Justice of Peace u/s 22-A CrPC, Rent Controller, Consumer Court, Family Court, Civil Court, or High Court u/s Article 199)",
  "step_by_step_action": [
    "Practical step 1",
    "Practical step 2",
    "Practical step 3"
  ],
  "draft_application": "Formal complaint/application draft in Pakistani English addressed to the exact authority with [Your Name], [Father's/Husband's Name], [CNIC], [Address], [Phone], and [Date] placeholders."
}`;

  function parseAndNormalizeResponse(rawText) {
    if (!rawText || typeof rawText !== "string") return null;

    const cleaned = rawText
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    if (!cleaned) return null;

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

    if (!parsed || typeof parsed !== "object") return null;

    const bareActNote =
      language === "roman_urdu"
        ? "Asal Bare Act ki tasdeeq ke liye pakistancode.gov.pk dekhein."
        : "Verify the official Bare Act text at pakistancode.gov.pk.";

    let penaltyAndBail = parsed.penalty_and_bail;
    if (penaltyAndBail && typeof penaltyAndBail === "object") {
      const existingDetails = String(penaltyAndBail.details || "").trim();
      const updatedDetails = /pakistancode\.gov\.pk/i.test(existingDetails)
        ? existingDetails
        : [existingDetails, bareActNote].filter(Boolean).join(" ");

      penaltyAndBail = {
        punishment: penaltyAndBail.punishment || "",
        fine: penaltyAndBail.fine || "",
        bail_status: penaltyAndBail.bail_status || "",
        details: updatedDetails
      };
    } else {
      const textVal = String(penaltyAndBail || "").trim();
      penaltyAndBail = {
        punishment: textVal || "See statutory sections above",
        fine: "As prescribed under applicable statute",
        bail_status: "Consult applicable CrPC 1898 Second Schedule",
        details: /pakistancode\.gov\.pk/i.test(textVal) ? textVal : [textVal, bareActNote].filter(Boolean).join(" ")
      };
    }

    return {
      issue_summary: parsed.issue_summary || "Pakistani Legal Guidance",
      applicable_laws: Array.isArray(parsed.applicable_laws) ? parsed.applicable_laws : [],
      penalty_and_bail: penaltyAndBail,
      recommended_forum: parsed.recommended_forum || "Nearest Civil Court / Police Station / FIA Cyber Crime Wing (NR3C)",
      step_by_step_action: Array.isArray(parsed.step_by_step_action) ? parsed.step_by_step_action : [],
      draft_application: parsed.draft_application || ""
    };
  }

  let lastStatus = 503;
  let lastError = "Legal AI services are temporarily busy. Please try again shortly.";

  // ---------------------------------------------------------------------------
  // PRIMARY ENGINE: Google Gemini Free Tier Multi-Model Sequential Fallback
  // ---------------------------------------------------------------------------
  if (geminiKey) {
    const GEMINI_MODELS = [
      "gemini-3.8-flash",
      "gemini-3.6-flash",
      "gemini-3.5-flash-lite"
    ];

    const geminiPayload = {
      systemInstruction: {
        parts: [{ text: systemPrompt }]
      },
      contents: [
        {
          role: "user",
          parts: [{ text: `Citizen's legal issue: ${issue}` }]
        }
      ],
      generationConfig: {
        temperature: 0.0,
        responseMimeType: "application/json",
        thinkingConfig: { thinkingLevel: "LOW" }
      }
    };

            for (let i = 0; i < GEMINI_MODELS.length; i++) {
      const model = GEMINI_MODELS[i];
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

      try {
        const fetchOptions = {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": geminiKey.trim()
          },
          body: JSON.stringify(geminiPayload)
        };

        if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
          fetchOptions.signal = AbortSignal.timeout(4500);
        }

        const geminiResponse = await fetch(endpoint, fetchOptions);
        const geminiRaw = await geminiResponse.text();

        let geminiData = null;
        try {
          geminiData = JSON.parse(geminiRaw);
        } catch {
          lastStatus = 502;
          lastError = `Gemini (${model}) returned malformed HTTP response (${geminiResponse.status}).`;
          continue;
        }

        if (!geminiResponse.ok) {
          lastStatus = geminiResponse.status;
          lastError = geminiData?.error?.message || `Gemini (${model}) failed with HTTP ${geminiResponse.status}.`;
          if (geminiResponse.status === 503 || geminiResponse.status === 429 || geminiResponse.status === 404) {
            continue;
          }
          continue;
        }

        const parts = geminiData?.candidates?.[0]?.content?.parts || [];
        const rawContent = parts
          .filter((part) => !part?.thought && typeof part?.text === "string")
          .map((part) => part.text)
          .join("\n");

        const normalized = parseAndNormalizeResponse(rawContent);
        if (normalized) {
          return res.status(200).json(normalized);
        }

        lastStatus = 502;
        lastError = `Gemini (${model}) returned unparseable legal JSON.`;
      } catch (err) {
        lastStatus = 503;
        lastError = err?.message || `Timeout or network error contacting Gemini (${model}).`;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // AUTOMATIC BACKUP ENGINE: Groq Free Tier (qwen/qwen3.8-27b)
  // ---------------------------------------------------------------------------
  if (groqKey) {
    try {
      const groqFetchOptions = {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${groqKey.trim()}`

        },
        body: JSON.stringify({
          model: "qwen/qwen3.8-27b",
          temperature: 0.0,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: `Citizen's legal issue: ${issue}` }
          ]
        })
      };

      if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
        groqFetchOptions.signal = AbortSignal.timeout(8500);
      }

      const groqResponse = await fetch("https://api.groq.com/openai/v1/chat/completions", groqFetchOptions);
      const groqRaw = await groqResponse.text();

      let groqData = null;
      try {
        groqData = JSON.parse(groqRaw);
      } catch {
        return res.status(502).json({
          error: `Backup Groq API returned an invalid response (HTTP ${groqResponse.status}).`
        });
      }

      if (!groqResponse.ok) {
        return res.status(groqResponse.status).json({
          error: groqData?.error?.message || lastError
        });
      }

      const rawGroqContent = groqData?.choices?.[0]?.message?.content || "";
      const normalized = parseAndNormalizeResponse(rawGroqContent);

      if (normalized) {
        return res.status(200).json(normalized);
      }

      return res.status(502).json({
        error: "Backup engine returned malformed JSON. Please try again."
      });
    } catch (err) {
      lastStatus = 503;
      lastError = err?.message || lastError;
    }
  }

  return res.status(lastStatus).json({ error: lastError });
};
