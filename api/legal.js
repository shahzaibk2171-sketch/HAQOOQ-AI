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

  const model = process.env.GROQ_MODEL || "qwen/qwen3.8-27b";

  const languageInstruction =
    language === "roman_urdu"
      ? `Write "issue_summary", every "explanation" inside "applicable_laws", all fields in "penalty_and_bail", "recommended_forum", and "step_by_step_action" in clear, natural, everyday Roman Urdu (easy for Pakistani citizens to read, keeping legal terms like FIR, Zamanat/Bailable, Non-Bailable, SHO, FIA, Civil Court accurate). Keep "code" and "title" of statutes in official English legal naming WITH the exact Act year, and write "draft_application" in formal Pakistani English with [Your Name], [CNIC], [Date] placeholders so it can be submitted directly to Pakistani authorities.`
      : `Write all fields in clear, citizen-friendly English tailored to Pakistan, always including the exact Act name and enactment year in "code", and keeping "draft_application" formal and ready to file with [Your Name], [CNIC], [Date] placeholders.`;

  const systemPrompt = `You are HaqooqAI, an authoritative Pakistani Legal Rights & Law Assistant. Zero creativity is allowed—provide strictly factual, verified statutory provisions under Pakistani Law (Constitution of Pakistan 1973, PPC 1860, CrPC 1898 Schedule II, PECA 2016, Family & Rent Laws, and Consumer Protection Acts).

MANDATORY PAKISTANI STATUTES & EXACT ENACTMENT YEARS:
- Constitution of the Islamic Republic of Pakistan, 1973 (Fundamental Rights: Articles 8–28; High Court Writ: Article 199; Supreme Court: Article 184(3))
- Pakistan Penal Code, 1860 (Act XLV of 1860 — PPC)
- Code of Criminal Procedure, 1898 (Act V of 1898 — CrPC & Second Schedule for Bailable/Non-Bailable status)
- Code of Civil Procedure, 1908 (Act V of 1908 — CPC)
- Prevention of Electronic Crimes Act, 2016 (PECA 2016 — NEVER cite 2015 or 2017)
- Muslim Family Laws Ordinance, 1961 (MFLO 1961) & West Pakistan Family Courts Act, 1964
- Sindh Rented Premises Ordinance, 1979 / Punjab Rented Premises Act, 2009
- Sindh Consumer Protection Act, 2014 / Punjab Consumer Protection Act, 2005 / Islamabad Consumer Protection Act, 1995

STRICT BAILABLE VS. NON-BAILABLE & PENALTY RULES (VERIFY BEFORE OUTPUTTING):
1. PECA 2016 Section 16 (Unauthorized use of identity information / fake profiles): Up to 3 years imprisonment, or fine up to PKR 5,000,000 (50 Lakh), or both. Status: BAILABLE.
2. PECA 2016 Section 20 (Offences against dignity of a natural person / online defamation): Up to 3 years imprisonment, OR fine up to PKR 1,000,000 (10 Lakh Rupees), OR both. Status: BAILABLE & Compoundable.
3. PECA 2016 Section 21 (Offences against modesty of a natural person & minor / non-consensual intimate photos, videos, deepfakes, or blackmail): Up to 5 years imprisonment (7 years if minor), OR fine up to PKR 5,000,000 (50 Lakh Rupees), OR both. Status: NON-BAILABLE & Non-Compoundable. (NEVER cite Section 22 for adult intimate image leaks).
4. PECA 2016 Section 22 & 22-A (Child Sexual Abuse Material / Grooming): Strictly minors only; 14–20 years imprisonment + fine up to PKR 1,000,000. Status: NON-BAILABLE.
5. PECA 2016 Section 24 (Cyber Stalking): Up to 3 years imprisonment, or fine up to PKR 1,000,000 (10 Lakh), or both. Status: BAILABLE.
6. PPC 1860 & CrPC 1898 Second Schedule (CRITICAL — DO NOT MISCLASSIFY BAILABLE OFFENCES AS NON-BAILABLE):
   - PPC Section 420 (Cheating & dishonestly inducing delivery of property): Up to 7 years + fine. Status: BAILABLE under CrPC Schedule II (only becomes Non-Bailable if paired with PPC 406 Criminal Breach of Trust or PPC 468 Forgery for purpose of cheating).
   - PPC Section 406 (Criminal Breach of Trust): Up to 7 years + fine. Status: NON-BAILABLE.
   - PPC Section 489-F (Dishonestly issuing a cheque that bounces): Up to 3 years, or fine, or both. Status: NON-BAILABLE (as per Pakistani CrPC Schedule II amendments).
   - PPC Section 499 & 500 (Defamation): Up to 2 years (5 years for originator) + fine. Status: BAILABLE & Compoundable.
   - PPC Section 506 (Criminal Intimidation): Simple threat (506-I) is BAILABLE (up to 2 years); threat to cause death or grievous hurt (506-II / 506-B) is NON-BAILABLE (up to 7 years).
   - PPC Section 337-A(i) (Shajjah-i-Khafifah / simple head hurt without exposing bone): Daman + up to 2 years. Status: BAILABLE & Compoundable.
   - PPC Section 379 / 380 / 381-A (Theft): Up to 3–7 years. Status: NON-BAILABLE.
   - CrPC Section 154 (Duty of SHO to register FIR) & Section 22-A / 22-B (Application to Ex-Officio Justice of Peace / Sessions Judge if Police refuse FIR).

If multiple sections apply where one is Bailable and another is Non-Bailable, clearly specify in "bail_status" and "details" WHICH section is Bailable and WHICH is Non-Bailable.

${languageInstruction}

You MUST respond strictly as a valid JSON object matching this exact schema:
{
  "issue_summary": "Crisp 1-line summary of the legal matter",
  "applicable_laws": [
    {
      "code": "Exact Act Name + Year + Section/Article (e.g., PPC 1860 Section 420 or PECA 2016 Section 21 or Constitution of Pakistan 1973 Article 10-A)",
      "title": "Official statutory title of the section or article",
      "explanation": "Simple citizen-friendly explanation of how this law applies"
    }
  ],
  "penalty_and_bail": {
    "punishment": "Exact imprisonment term / civil remedy",
    "fine": "Exact fine or compensation amount",
    "bail_status": "Bailable / Non-Bailable / Mixed (Specify per section) / Civil Matter (Not Applicable)",
    "details": "Clear practical note on bail eligibility under CrPC 1898 Schedule II or PECA 2016"
  },
  "recommended_forum": "Exact legal authority/court to approach (e.g., FIA Cyber Crime Wing (NR3C), Area Police Station (SHO) / Justice of Peace u/s 22-A CrPC 1898, Rent Controller, Consumer Court, Civil Court, or High Court u/s Art. 199)",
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
      return res.status(groqResponse.status).json({ error: groqData?.error?.message || "Groq API request failed." });
    }

    let rawContent = groqData?.choices?.[0]?.message?.content || "";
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

    return res.status(200).json(esult);
  } catch (err) {
    return res.status(500).json({ error: err.message || "Unexpected server error while processing legal query." });
  }
};
