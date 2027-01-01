const WINDOW_MS = Math.max(1000, Number(process.env.RATE_LIMIT_WINDOW_MS || 60000));
const MAX_REQUESTS = Math.max(1, Number(process.env.RATE_LIMIT_MAX || 30));

const memoryBuckets = new Map();

function getClientIp(req) {
  const fwd = req.headers?.["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  return req.headers?.["x-real-ip"] || req.socket?.remoteAddress || "unknown";
}

async function checkUpstashRateLimit(key) {
  const url = (process.env.UPSTASH_REDIS_REST_URL || "").trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();
  if (!url || !token) return null;

  try {
    const windowSec = Math.ceil(WINDOW_MS / 1000);
    const resp = await fetch(`${url.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify([
        ["INCR", key],
        ["EXPIRE", key, windowSec, "NX"],
        ["TTL", key]
      ])
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    const count = Number(data?.[0]?.result || 1);
    const ttl = Math.max(1, Number(data?.[2]?.result || windowSec));
    return {
      allowed: count <= MAX_REQUESTS,
      remaining: Math.max(0, MAX_REQUESTS - count),
      resetAt: Date.now() + ttl * 1000
    };
  } catch {
    return null;
  }
}

function checkMemoryRateLimit(key) {
  const now = Date.now();
  const existing = memoryBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    const fresh = { count: 1, resetAt: now + WINDOW_MS };
    memoryBuckets.set(key, fresh);
    if (memoryBuckets.size > 5000) {
      for (const [k, v] of memoryBuckets.entries()) {
        if (v.resetAt <= now) memoryBuckets.delete(k);
      }
    }
    return { allowed: true, remaining: MAX_REQUESTS - 1, resetAt: fresh.resetAt };
  }

  existing.count += 1;
  return {
    allowed: existing.count <= MAX_REQUESTS,
    remaining: Math.max(0, MAX_REQUESTS - existing.count),
    resetAt: existing.resetAt
  };
}

async function applyRateLimit(req, res, scope = "api") {
  const ip = getClientIp(req);
  const key = `hq:rl:${scope}:${ip}`;
  const result = (await checkUpstashRateLimit(key)) || checkMemoryRateLimit(key);

  res.setHeader("X-RateLimit-Limit", String(MAX_REQUESTS));
  res.setHeader("X-RateLimit-Remaining", String(result.remaining));
  res.setHeader("X-RateLimit-Reset", String(Math.ceil(result.resetAt / 1000)));

  if (!result.allowed) {
    res.status(429).json({
      error: "Rate limit exceeded. Please wait briefly before retrying.",
      code: "RATE_LIMIT_EXCEEDED",
      retryAfterSeconds: Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000))
    });
    return false;
  }
  return true;
}

module.exports = { applyRateLimit };