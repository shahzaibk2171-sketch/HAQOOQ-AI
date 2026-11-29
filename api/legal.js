module.exports = async function handler(req, res) {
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
    return res.status(500).json({ error: "Server configuration error: GROQ_API_KEY environment variable is missing." });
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

  const reasoningModel = process.env.GROQ_MODEL || "qwen/qwen3.8-27b";

  // STEP 1: Fast 4.5-Second Live Web Search (aborts safely before Vercel 10s limit)
  let liveLegalResearch = "";
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);

    const searchResponse = await fetch("https://groq.com", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: "groq/compound",
        temperature: 0.0,
        messages: [
          {
            role: "system",
            content:
              "Search Pakistani statutory law (pakistancode.gov.pk, PPC 1860, CrPC 1898 Schedule II, PECA 2016, Constitution 1973) and return concise verified facts: exact Act year, section numbers, fine in PKR, Cognizable vs Non-Cognizable (note PECA Section 43), and Bailable vs Non-Bailable status."
          },
          {
            role: "user",
            content: `Verify Pakistani law sections, fines, cognizable status, and bail status for: ${issue}`
          }
        ]
      })
    });

    clearTimeout(timeoutId);

    if (searchResponse.ok) {
      const searchData = await searchResponse.json();
      liveLegalResearch = searchData?.choices?.at(0)?.message?.content || "";
    }
  } catch {
    liveLegalResearch = "";
  }

  // STEP 2: Fast Structured Legal Output
  const languageInstruction =
    language === "roman_urdu"
      ? `Write "issue_summary", every "explanation" inside "applicable_laws", all fields in "penalty_and_bail", "recommended_forum", and "step_by_step_action" in clear, natural Roman Urdu (keeping legal terms like FIR, Zamanat/Bailable, Non-Bailable, Cognizable, Non-Cognizable, SHO, FIA, Civil Court accurate). Keep "code" and "title" in official English WITH the exact Act year, and write "draft_application" in formal Pakistani English with [Your Name], [CNIC], [Date] placeholders.`
      : `Write all fields in clear, citizen-friendly English tailored to Pakistan, always including the exact Act name and enactment year in "code", and keeping "draft_application" formal with [Your Name], [CNIC], [Date] placeholders.`;

  const systemPrompt = `You are HaqooqAI, an authoritative Pakistani Legal Rights & Law Assistant. Zero creativity is allowed—rely strictly on verified Pakistani statutory provisions.

UNIVERSAL PAKISTANI LEGAL ACCURACY PRINCIPLES:
1. Exact Act Name & Enactment Year: Always include the true enactment year (Constitution of Pakistan 1973, PPC 1860, CrPC 1898, CPC 1908, PECA 2016, MFLO 1961, Sindh Rented Premises Ordinance 1979). Never guess or fabricate a section or year.
2. Cognizable vs. Non-Cognizable Precision:
   - Never claim local police can register an FIR directly under a non-cognizable offence.
   - Under PECA 2016 Section 43, ONLY Sections 10, 21, and 22 are cognizable; all other PECA sections (including Sections 14, 16, 20, 24, 26) are Non-Cognizable and investigated by FIA Cyber Crime Wing (NR3C) / NCCIA, whereas local police register FIRs u/s 154 CrPC only for cognizable PPC offences (like PPC 420).
3. Bailable vs. Non-Bailable Precision:
   - Verify each section independently under CrPC 1898 Second Schedule or PECA 2016 (e.g., PECA 20 is Bailable with up to PKR 1,000,000 fine; PECA 21 is Non-Bailable with up to PKR 5,000,000 fine; PPC 420 is Bailable). If multiple sections apply with different bail statuses, specify clearly WHICH section is Bailable and WHICH is Non-Bailable.
4. Direct Verification Link: In "details" under "penalty_and_bail", remind the citizen they can verify the exact Bare Act text on pakistancode.gov.pk.

${liveLegalResearch ? `VERIFIED LIVE LEGAL RESEARCH:\n${liveLegalResearch}\n` : ""}

${languageInstruction}

Respond strictly as a valid JSON object matching this exact schema:
{
  "issue_summary": "Crisp 1-line summary",
  "applicable_laws": [
    {
      "code": "Exact Act Name + Year + Section/Article (e.g., PECA 2016 Section 14 or PPC 1860 Section 420)",
      "title": "Official statutory title",
      "explanation": "Simple citizen-friendly explanation including whether it is Cognizable or Non-Cognizable"
    }
  ],
  "penalty_and_bail": {
    "punishment": "Exact imprisonment term / civil remedy",
    "fine": "Exact fine or compensation amount in PKR",
    "bail_status": "Bailable / Non-Bailable / Mixed (Specify per section) / Civil Matter (Not Applicable)",
    "details": "Clear practical note on bail eligibility, cognizable status, and verification on pakistancode.gov.pk"
  },
  "recommended_forum": "Exact legal authority/court to approach",
  "step_by_step_action": [
    "Clear practical step 1",
    "Clear practical step 2",
    "Clear practical step 3"
  ],
  "draft_application": "Formal complaint/application draft addressed to the appropriate Pakistani authority with [Your Name], [Father's/Husband's Name], [CNIC], [Address], [Phone], [Date] placeholders."
}`;

  try {
    const groqResponse = await fetch("https://groq.com", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: reasoningModel,
        temperature: 0.0,
        max_tokens: 1800,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `Citizen's legal issue: ${issue}` }
        ]
      })
    });

    const rawText = await groqResponse.text();
    let groqData;
    try {
      groqData = JSON.parse(rawText);
    } catch {
      return res.status(502).json({ error: "Groq returned an incomplete response. Please try again." });
    }

    if (!groqResponse.ok) {
      return res.status(groqResponse.status).json({ error: groqData?.error?.message || "Groq API request failed." });
    }

    let rawContent = groqData?.choices?.at(0)?.message?.content || "";
    rawContent = rawContent
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/^```json\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    let parsed;
    try {
      parsed = JSON.parse(rawContent);
    } catch {
      return res.status(502).json({ error: "AI returned malformed JSON. Please try again." });
    }

    const result = {
      issue_summary: parsed.issue_summary || "Pakistani Legal Guidance",
      applicable_laws: Array.isArray(parsed.applicable_laws) ? parsed.applicable_laws : [],
      penalty_and_bail: parsed.penalty_and_bail || "Consult an Advocate regarding penalty and bail.",
      recommended_forum: parsed.recommended_forum || "Nearest Civil Court / Police Station / Relevant Tribunal",
      step_by_step_action: Array.isArray(parsed.step_by_step_action) ? parsed.step_by_step_action : [],
      draft_application: parsed.draft_application || ""
    };

    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({ error: err.message || "Unexpected server error while processing legal query." });
  }
};
