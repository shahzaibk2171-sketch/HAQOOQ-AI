const { applyRateLimit } = require("./_lib/rate-limit");
const { createStorageAdapter } = require("./_lib/storage-adapter");
const {
  PRACTICE_AREAS,
  detectEmergencyPriority,
  enrichAnalysisForChamber,
  buildNewCaseRecord
} = require("./_lib/case-schema");

const store = createStorageAdapter();

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST.", code: "METHOD_NOT_ALLOWED" });
  }

  if (!(await applyRateLimit(req, res, "legal"))) return;

  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  const groqKey = (process.env.GROQ_API_KEY || "").trim();

  if (!geminiKey && !groqKey) {
    return res.status(503).json({
      error: "Server configuration error: Neither GEMINI_API_KEY nor GROQ_API_KEY is configured.",
      code: "MISSING_AI_CREDENTIALS"
    });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: "Invalid JSON request body.", code: "INVALID_JSON" });
    }
  }

  const hasFilePayload =
  Boolean(body?.contentBase64) ||
  Boolean(body?.vaultSealId) ||
  (Array.isArray(body?.attachments) && body.attachments.length > 0) ||
  (Array.isArray(body?.files) && body.files.length > 0) ||
  (Array.isArray(body?.stagedFiles) && body.stagedFiles.length > 0);

if (hasFilePayload) {
  return res.status(400).json({
    error: "File or document attachments are disabled. Submit text-only screening data.",
    code: "FILES_NOT_ALLOWED"
  });
}
  
  const narrative = String(body?.narrative || body?.issue || "").trim();
  const language = body?.language === "roman_urdu" ? "roman_urdu" : "en";
  const practiceArea = PRACTICE_AREAS.includes(body?.practiceArea) ? body.practiceArea : "civil";
  const jurisdiction = body?.jurisdiction || {
    province: body?.province || "Sindh",
    district: body?.district || body?.city || "Hyderabad",
    city: body?.city || body?.district || "Hyderabad",
    tehsilOrArea: body?.tehsilOrArea || body?.area || ""
  };
  const incidentDate = body?.incidentDate || new Date().toISOString().slice(0, 10);

  if (!narrative || narrative.length < 10) {
    return res.status(400).json({
      error: "Please describe your legal issue in at least 10 characters.",
      code: "VALIDATION_ERROR"
    });
  }
  if (narrative.length > 4000) {
    return res.status(400).json({
      error: "Input is too long. Please keep it under 4000 characters.",
      code: "VALIDATION_ERROR"
    });
  }

  const emergencyProtocol = detectEmergencyPriority({ practiceArea, narrative });

  const languageInstruction =
    language === "roman_urdu"
      ? `Write "issue_summary", every "explanation" inside "applicable_laws", ALL fields inside "penalty_and_bail" ("punishment", "fine", "bail_status", "details"), "recommended_forum", and "step_by_step_action" in natural, everyday Roman Urdu (keeping exact Pakistani legal terms such as FIR, Bailable, Non-Bailable, Cognizable, Non-Cognizable, SHO, FIA, and Magistrate accurate). Keep "code" and "title" inside "applicable_laws" in official English with the exact Act enactment year, and write "draft_application" in formal Pakistani English with [Your Name], [Father's/Husband's Name], [CNIC], [Address], [Phone], and [Date] placeholders.`
      : `Write all fields in clear, citizen-friendly English tailored to Pakistan, keeping statutory "code" and "title" in official English with exact Act enactment years, and write "draft_application" in formal Pakistani English ready to submit with [Your Name], [Father's/Husband's Name], [CNIC], [Address], [Phone], and [Date] placeholders.`;

  const systemPrompt = `You are HaqooqAI, an authoritative Pakistani Legal Rights & Law Assistant. Zero creativity is allowed—cite ONLY verified Pakistani statutes with their exact enactment years.

MANDATORY PAKISTANI STATUTORY RULES:
1. Verified Statutes & Exact Enactment Years:
   - Constitution of Pakistan 1973 (Articles 4, 8–28, Writ Jurisdiction Article 199)
   - Pakistan Penal Code 1860 (PPC 1860 — including Sections 300/302 Qatl-i-Amd, 324 Attempt to Qatl, 420 Cheating, 406 Criminal Breach of Trust, 489-F Dishonoured Cheque, 506-I/II)
   - Code of Criminal Procedure 1898 (CrPC 1898, Second Schedule — Section 154 FIR, Sections 22-A/22-B Justice of Peace, 497/498 Bail)
   - Code of Civil Procedure 1908 (CPC 1908) & Specific Relief Act 1877 (Section 9)
   - Illegal Dispossession Act 2005 & Provincial Land Revenue / Rent Laws (Sindh Rented Premises Ordinance 1979, Punjab Rented Premises Act 2009)
   - Prevention of Electronic Crimes Act 2016 (PECA 2016 — NEVER 2015 or 2017)
   - Muslim Family Laws Ordinance 1961 (MFLO 1961) & West Pakistan Family Courts Act 1964
   - Provincial Consumer & Labour Protection Acts

2. PECA 2016 Section 43 (Cognizable vs. Non-Cognizable):
   - ONLY Sections 10, 21, and 22 of PECA 2016 are Cognizable; all other PECA sections (including 14, 16, 20, 24, 26) are Non-Cognizable and investigated by FIA Cyber Crime Wing (NR3C) / NCCIA with Magistrate permission.
   - Local police (SHO) register FIRs u/s 154 CrPC 1898 ONLY for cognizable PPC offences (such as PPC 302, 324, 420, 406, 489-F).

3. Exact Fines & Bail Status:
   - PECA 2016 Sec 14: up to 2 yrs or PKR 10,000,000; Non-Cognizable & Bailable.
   - PECA 2016 Sec 16: up to 3 yrs or PKR 5,000,000; Non-Cognizable & Bailable.
   - PECA 2016 Sec 20: up to 3 yrs or PKR 1,000,000; Non-Cognizable, Bailable & Compoundable.
   - PECA 2016 Sec 21: up to 5 yrs (7 yrs if minor) or PKR 5,000,000; Cognizable, Non-Bailable & Non-Compoundable.
   - PECA 2016 Sec 22/22-A: Strictly minors; 14–20 yrs + PKR 1,000,000; Cognizable & Non-Bailable.
   - PPC 1860 Sec 302: Qatl-i-Amd (Death / Life imprisonment / Tazir per Sec 302); Cognizable & Non-Bailable.
   - PPC 1860 Sec 420: Cognizable & Bailable; PPC 406 & 489-F: Cognizable & Non-Bailable.

4. Always reference "pakistancode.gov.pk" in "penalty_and_bail.details" so citizens and lawyers can verify the Bare Act.

5. Language Rule:
${languageInstruction}

6. STRICT JSON OUTPUT SCHEMA (Return ONLY valid JSON with these 6 keys):
{
  "issue_summary": "Crisp 1-line summary",
  "applicable_laws": [
    {
      "code": "Exact statute with enactment year and section/article",
      "title": "Official statutory title in English",
      "explanation": "Explanation of applicability and cognizable/non-cognizable status"
    }
  ],
  "penalty_and_bail": {
    "punishment": "Imprisonment term or civil remedy",
    "fine": "Statutory fine in PKR or compensation",
    "bail_status": "Bailable / Non-Bailable / Civil Matter (N/A)",
    "details": "Cognizable vs Non-Cognizable note + pakistancode.gov.pk verification note"
  },
  "recommended_forum": "Exact authority/court for the user's district & province",
  "step_by_step_action": ["Step 1", "Step 2", "Step 3"],
  "draft_application": "Formal application draft addressed to the exact authority in the user's district with [Your Name], [CNIC], [Phone], [Date] placeholders."
}`;

  const userPrompt = `Jurisdiction: ${jurisdiction.tehsilOrArea ? `${jurisdiction.tehsilOrArea}, ` : ""}${jurisdiction.district}, ${jurisdiction.province}
Practice Area: ${practiceArea}
Incident Date: ${incidentDate}
Intake Mode: Text-only screening (no files or documents collected).
Citizen Narrative: ${narrative}`;

  function parseAndNormalize(rawText) {
    if (!rawText || typeof rawText !== "string") return null;
    const cleaned = rawText
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    let parsed = null;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      const first = cleaned.indexOf("{");
      const last = cleaned.lastIndexOf("}");
      if (first !== -1 && last > first) {
        try {
          parsed = JSON.parse(cleaned.slice(first, last + 1));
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

    let pb = parsed.penalty_and_bail;
    if (pb && typeof pb === "object") {
      const details = String(pb.details || "").trim();
      pb = {
        punishment: pb.punishment || "",
        fine: pb.fine || "",
        bail_status: pb.bail_status || "",
        details: /pakistancode\.gov\.pk/i.test(details) ? details : [details, bareActNote].filter(Boolean).join(" ")
      };
    } else {
      const t = String(pb || "").trim();
      pb = {
        punishment: t || "See applicable statutory sections",
        fine: "As prescribed under statute",
        bail_status: "Refer to CrPC 1898 Second Schedule",
        details: /pakistancode\.gov\.pk/i.test(t) ? t : [t, bareActNote].filter(Boolean).join(" ")
      };
    }

    return enrichAnalysisForChamber(
      {
        issue_summary: parsed.issue_summary || "Pakistani Legal Assessment",
        applicable_laws: Array.isArray(parsed.applicable_laws) ? parsed.applicable_laws : [],
        penalty_and_bail: pb,
        recommended_forum: parsed.recommended_forum || "District & Sessions Court / Area Police Station",
        step_by_step_action: Array.isArray(parsed.step_by_step_action) ? parsed.step_by_step_action : [],
        draft_application: parsed.draft_application || ""
      },
      practiceArea
    );
  }

  let analysis = null;
  let lastStatus = 503;
  let lastError = "Legal AI engines are currently unavailable. Please retry.";

  // Primary Engine: Gemini Free Tier Fallback
  if (geminiKey) {
    const models = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"];
    for (const model of models) {
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
        const fetchOpts = {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: userPrompt }] }],
            generationConfig: {
              temperature: 0.0,
              responseMimeType: "application/json",
              thinkingConfig: { thinkingLevel: "LOW" }
            }
          })
        };
        if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
          fetchOpts.signal = AbortSignal.timeout(4800);
        }
        const resp = await fetch(endpoint, fetchOpts);
        const data = JSON.parse(await resp.text());
        if (!resp.ok) {
          lastStatus = resp.status;
          lastError = data?.error?.message || `Gemini (${model}) HTTP ${resp.status}`;
          continue;
        }
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const raw = parts.filter((p) => !p?.thought && typeof p?.text === "string").map((p) => p.text).join("\n");
        const parsed = parseAndNormalize(raw);
        if (parsed) {
          analysis = parsed;
          break;
        }
      } catch (err) {
        lastStatus = 503;
        lastError = err?.message || `Gemini (${model}) error`;
      }
    }
  }

  // Backup Engine: Groq
  if (!analysis && groqKey) {
    try {
      const fetchOpts = {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${groqKey}` },
        body: JSON.stringify({
          model: "qwen/qwen3.8-27b",
          temperature: 0.0,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt }
          ]
        })
      };
      if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
        fetchOpts.signal = AbortSignal.timeout(5000);
      }
      const resp = await fetch("https://api.groq.com/openai/v1/chat/completions", fetchOpts);
      const data = JSON.parse(await resp.text());
      if (resp.ok) {
        analysis = parseAndNormalize(data?.choices?.[0]?.message?.content || "");
      } else {
        lastStatus = resp.status;
        lastError = data?.error?.message || lastError;
      }
    } catch (err) {
      lastStatus = 503;
      lastError = err?.message || lastError;
    }
  }

  if (!analysis) {
    return res.status(lastStatus).json({ error: lastError, code: "AI_ENGINE_UNAVAILABLE" });
  }

  // Persist unified Case record when requested (or default true for structured intake)
  let caseRecord = null;
  if (body?.persistCase !== false) {
    const built = buildNewCaseRecord({
      jurisdiction,
      practiceArea,
      incidentDate,
      narrative,
      language,
      analysis
    });

    if (built.ok) {
      try {
        caseRecord = await store.createCase(built.value);
      } catch (err) {
        return res.status(500).json({
          error: `Analysis succeeded but case persistence failed: ${err?.message}`,
          code: "CASE_PERSIST_ERROR"
        });
      }
    }
  }

  return res.status(200).json({
    ...analysis,
    emergency_protocol: emergencyProtocol,
    caseId: caseRecord?.caseId || null,
    caseRecord
  });
};
