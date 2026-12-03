module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed. Use POST." });

  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  const groqKey = (process.env.GROQ_API_KEY || "").trim();

  if (!geminiKey && !groqKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY or GROQ_API_KEY is missing in Vercel." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { return res.status(400).json({ error: "Invalid JSON body." }); }
  }

  if (!body || typeof body.issue !== "string") {
    return res.status(400).json({ error: "Please provide your legal issue as text." });
  }

  const issue = body.issue.trim();
  const language = body.language === "roman_urdu" ? "roman_urdu" : "en";

  if (!issue) return res.status(400).json({ error: "Legal issue cannot be empty." });
  if (issue.length >= 4000) return res.status(400).json({ error: "Keep input under 4000 characters." });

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
      ? 'Write "issue_summary", every "explanation" inside "applicable_laws", ALL fields inside "penalty_and_bail", "recommended_forum", and "step_by_step_action" in natural Roman Urdu (keeping exact Pakistani legal terms such as FIR, Bailable, Non-Bailable, Cognizable, Non-Cognizable, SHO, FIA, and Magistrate accurate). Keep "code" and "title" inside "applicable_laws" in official English with the exact Act enactment year, and write "draft_application" in formal Pakistani English with [Your Name], [Father\'s/Husband\'s Name], [CNIC], [Address], [Phone], and [Date] placeholders.'
      : 'Write all fields in clear, citizen-friendly English tailored to Pakistan, keeping statutory "code" and "title" in official English with exact Act enactment years, and write "draft_application" in formal Pakistani English ready to submit with [Your Name], [Father\'s/Husband\'s Name], [CNIC], [Address], [Phone], and [Date] placeholders.';

  const systemPrompt = `You are HaqooqAI, an authoritative Pakistani Legal Rights & Law Assistant. Cite ONLY verified Pakistani statutes with their exact enactment years: Constitution of Pakistan 1973, PPC 1860, CrPC 1898, CPC 1908, PECA 2016 (Section 43: only Sec 10, 21, 22 are Cognizable; Sec 14, 16, 20, 24 are Non-Cognizable & Bailable), MFLO 1961, Sindh Rented Premises Ordinance 1979, Punjab Rented Premises Act 2009, and Provincial Consumer Protection Acts. Always mention "pakistancode.gov.pk" in "penalty_and_bail.details".
INTENT & RELEVANCE SELF-CHECK: Automatically judge whether the input relates to Pakistani law, legal rights, police, courts, disputes, contracts, family/property/cyber/consumer/labour matters, or a greeting. If completely unrelated to law or civic rights (e.g., cooking, sports, coding, random chatter), politely decline in "issue_summary" and "applicable_laws[0].explanation", state HaqooqAI strictly assists with Pakistani Law & Citizen Rights, suggest 2-3 legal examples, and set "draft_application" to "N/A — Enter a legal issue above to generate an official application."
${languageInstruction}
Return ONLY valid JSON with these exact 6 keys: {"issue_summary":"","applicable_laws":[{"code":"","title":"","explanation":""}],"penalty_and_bail":{"punishment":"","fine":"","bail_status":"","details":""},"recommended_forum":"","step_by_step_action":[""],"draft_application":""}`;
  function parseAndNormalizeResponse(rawText) {
    if (!rawText || typeof rawText !== "string") return null;
    const cleaned = rawText.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim();
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace === -1 || lastBrace <= firstBrace) return null;
    let parsed = null;
    try { parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)); } catch { return null; }
    if (!parsed || typeof parsed !== "object") return null;

    const bareActNote = language === "roman_urdu"
      ? "Asal Bare Act ki tasdeeq ke liye pakistancode.gov.pk dekhein."
      : "Verify the official Bare Act text at pakistancode.gov.pk.";

    let pb = parsed.penalty_and_bail;
    if (pb && typeof pb === "object") {
      const det = String(pb.details || "").trim();
      pb = {
        punishment: pb.punishment || "",
        fine: pb.fine || "",
        bail_status: pb.bail_status || "",
        details: /pakistancode\.gov\.pk/i.test(det) ? det : [det, bareActNote].filter(Boolean).join(" ")
      };
    } else {
      const tv = String(pb || "").trim();
      pb = {
        punishment: tv || "See statutory sections above",
        fine: "As prescribed under applicable statute",
        bail_status: "Consult CrPC 1898 Second Schedule",
        details: /pakistancode\.gov\.pk/i.test(tv) ? tv : [tv, bareActNote].filter(Boolean).join(" ")
      };
    }

    return {
      issue_summary: parsed.issue_summary || "Pakistani Legal Guidance",
      applicable_laws: Array.isArray(parsed.applicable_laws) ? parsed.applicable_laws : [],
      penalty_and_bail: pb,
      recommended_forum: parsed.recommended_forum || "Nearest Civil Court / Police Station / FIA Cyber Crime Wing",
      step_by_step_action: Array.isArray(parsed.step_by_step_action) ? parsed.step_by_step_action : [],
      draft_application: parsed.draft_application || ""
    };
  }

  let lastStatus = 503;
  let lastError = "Legal AI services are temporarily busy. Please try again.";

      if (geminiKey) {
    const models = ["gemini-2.5-flash", "gemini-2.0-flash"];
    const isExpressKey = geminiKey.startsWith("AQ.");
    const payload = {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: `Citizen's legal issue: ${issue}` }] }],
      generationConfig: { temperature: 0.0, responseMimeType: "application/json" }
    };
    let geminiExactErr = "";
    for (let i = 0; i < models.length; i++) {
      const m = models.at(i);
         const u = new URL(isExpressKey ? "https://googleapis.com" : "https://googleapis.com");
      u.pathname = (isExpressKey ? "/v1/publishers/google/models/" : "/v1beta/models/") + m + ":generateContent";
      u.searchParams.set("key", geminiKey);
      const apiUrl = u.toString();
      try {
        const resp = await fetch(apiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const raw = await resp.text();
        if (!resp.ok) {
          geminiExactErr = `Gemini (${m}) HTTP ${resp.status}: ${raw.slice(0, 180)}`;
          continue;
        }
        const data = JSON.parse(raw);
        const parts = data?.candidates?.at(0)?.content?.parts || [];
        const text = parts.filter((p) => !p?.thought && typeof p?.text === "string").map((p) => p.text).join("\n");
        const norm = parseAndNormalizeResponse(text);
        if (norm) return res.status(200).json(norm);
        geminiExactErr = `Gemini (${m}) returned invalid JSON`;
      } catch (e) {
        geminiExactErr = `Gemini (${m}) fetch error: ${e?.message || "unknown"}`;
      }
    }
    return res.status(502).json({ error: geminiExactErr || "Gemini failed." });
  }

  if (groqKey) {
    try {
      const resp = await fetch("https://groq.com", {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": "HaqooqAI/1.0", Authorization: `Bearer ${groqKey}` },
        body: JSON.stringify({
          model: "qwen/qwen3-32b",
          temperature: 0.0,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: `Citizen's legal issue: ${issue}` }
          ]
        })
      });
      const raw = await resp.text();
      if (!resp.ok) return res.status(resp.status).json({ error: `Groq HTTP ${resp.status}: ${raw.slice(0, 120)}` });
      const data = JSON.parse(raw);
      const text = data?.choices?.at(0)?.message?.content || "";
      const norm = parseAndNormalizeResponse(text);
      if (norm) return res.status(200).json(norm);
    } catch (e) { lastStatus = 503; lastError = e?.message || "Groq error"; }
  }

  return res.status(lastStatus).json({ error: lastError });
};
