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

  const model = process.env.GROQ_MODEL || "qwen/qwen3.8-27b";

  const languageInstruction =
    language === "roman_urdu"
      ? `Write "issue_summary", every "explanation" inside "applicable_laws", all fields in "penalty_and_bail", "recommended_forum", and "step_by_step_action" in clear, natural, everyday Roman Urdu (easy for Pakistani citizens to read, keeping legal terms like FIR, Zamanat/Bailable, SHO, FIA, Civil Court accurate). Keep "code" and "title" of statutes in official English legal naming, and write "draft_application" in formal Pakistani English with [Your Name], [CNIC], [Date] placeholders so it can be submitted directly to Pakistani authorities.`
      : `Write all fields in clear, citizen-friendly English tailored to Pakistan, keeping "draft_application" formal and ready to file with [Your Name], [CNIC], [Date] placeholders.`;

  const systemPrompt = `You are HaqooqAI, an expert Pakistani Legal Rights & Law Assistant well-versed in:
- Constitution of Pakistan 1973 (Fundamental Rights Articles 8–28, Writ Jurisdiction Art. 199)
- Pakistan Penal Code (PPC, Act XLV of 1860)
- Code of Criminal Procedure (CrPC, Act V of 1898 — including FIR u/s 154, Justice of Peace u/s 22-A & 22-B, Bail u/s 497/498)
- Prevention of Electronic Crimes Act (PECA 2016) & FIA NR3C procedures
- Pakistani Family Laws (Muslim Family Laws Ordinance 1961, West Pakistan Family Courts Act 1964, Dissolution of Muslim Marriages Act 1939)
- Provincial Rent Laws (Sindh Rented Premises Ordinance 1979, Punjab Rented Premises Act 2009, etc.)
- Provincial Consumer Protection Acts (Punjab, Sindh, KP, Balochistan, Islamabad)
- Civil Procedure Code (CPC), Specific Relief Act 1877, and Contract Act 1872.

${languageInstruction}

Be legally accurate under Pakistani law—do NOT fabricate non-existent sections. Where provincial differences exist (e.g., Consumer Protection or Rent Laws), briefly note the relevant provincial law.

You MUST respond strictly as a valid JSON object matching this exact schema:
{
  "issue_summary": "Crisp 1-line summary of the legal matter",
  "applicable_laws": [
    {
      "code": "e.g., PPC Section 420 or Constitution Article 10-A or PECA 2016 Section 14",
      "title": "Official title of the section or article",
      "explanation": "Simple citizen-friendly explanation of how this law applies"
    }
  ],
  "penalty_and_bail": {
    "punishment": "Imprisonment term / civil remedy",
    "fine": "Fine or compensation details",
    "bail_status": "Bailable / Non-Bailable / Compoundable / Civil Matter (Not Applicable)",
    "details": "Brief practical note on arrest, bail, or civil relief"
  },
  "recommended_forum": "Exact legal authority/court to approach (e.g., Area Police Station (SHO) / Justice of Peace u/s 22-A CrPC, FIA Cyber Crime Wing (NR3C), Rent Controller, Consumer Court, Civil Court, or High Court u/s Art. 199)",
  "step_by_step_action": [
    "Clear practical step 1",
    "Clear practical step 2",
    "Clear practical step 3"
  ],
  "draft_application": "Formal complaint/application draft addressed to the appropriate Pakistani authority with [Your Name], [Father's/Husband's Name], [CNIC], [Address], [Phone], [Date] placeholders."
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
        temperature: 0.2,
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

    let rawContent = groqData?.choices?.[0]?.message?.content || "";
    // Strip any accidental reasoning tags or markdown code fences
    rawContent = rawContent
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/^```json\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    let parsed;
    try {
      parsed = JSON.parse(rawContent);
    } catch {
      return res.status(502).json({
        error: "AI returned malformed JSON. Please try again."
      });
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
    return res.status(500).json({
      error: err.message || "Unexpected server error while processing legal query."
    });
  }
};