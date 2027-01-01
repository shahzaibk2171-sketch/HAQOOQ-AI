const { createStorageAdapter } = require("./_lib/storage-adapter");
const { getAuthConfigurationStatus, isProductionEnv } = require("./_lib/auth");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed.", code: "METHOD_NOT_ALLOWED" });
  }

  const store = createStorageAdapter();
  let storageCheck = { driver: store.driver, ok: false };
  try {
    storageCheck = await store.ping();
  } catch {
    storageCheck = { driver: store.driver, ok: false };
  }

  const geminiConfigured = Boolean((process.env.GEMINI_API_KEY || "").trim());
  const groqConfigured = Boolean((process.env.GROQ_API_KEY || "").trim());
  const anyAiConfigured = geminiConfigured || groqConfigured;

  const authStatus = getAuthConfigurationStatus();
  const upstashConfigured = Boolean(
    (process.env.UPSTASH_REDIS_REST_URL || "").trim() &&
    (process.env.UPSTASH_REDIS_REST_TOKEN || "").trim()
  );

  const sessionReady = !isProductionEnv() || authStatus.sessionSecretConfigured;
  const ready = Boolean(storageCheck.ok && anyAiConfigured && sessionReady);

  return res.status(ready ? 200 : 503).json({
    service: "haqooq-ai",
    status: ready ? "ready" : "degraded",
    timestamp: new Date().toISOString(),
    storage: {
      driver: storageCheck.driver,
      ok: Boolean(storageCheck.ok)
    },
    aiProviders: {
      geminiConfigured,
      groqConfigured,
      anyConfigured: anyAiConfigured
    },
    chamberAuth: {
      configured: authStatus.configured,
      sessionSecretConfigured: authStatus.sessionSecretConfigured,
      mode: authStatus.mode
    },
    rateLimiter: {
      mode: upstashConfigured ? "upstash_redis" : "in_memory",
      windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60000),
      maxRequests: Number(process.env.RATE_LIMIT_MAX || 30)
    }
  });
};