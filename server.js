const http = require("http");
const fs = require("fs");
const path = require("path");
const { getRequestId, logEvent, safePublicError } = require("./api/_lib/logger");
const { getChamberSession } = require("./api/_lib/auth");

const PORT = Number(process.env.PORT || 3000);
const ROOT = process.cwd();

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

const API_ROUTES = {
  "/api/legal": "./api/legal.js",
  "/api/cases": "./api/cases.js",
  "/api/advocates": "./api/advocates.js",
  "/api/chamber-auth": "./api/chamber-auth.js",
  "/api/chamber-tasks": "./api/chamber-tasks.js",
  "/api/conflicts": "./api/conflicts.js",
  "/api/evidence": "./api/evidence.js",
  "/api/evidence/verify": "./api/evidence/verify.js",
  "/api/billing": "./api/billing.js",
  "/api/export": "./api/export.js",
  "/api/health": "./api/health.js"
};

function enhanceResponse(res) {
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (obj) => {
    if (obj && obj.code) res.localsErrorCode = obj.code;
    if (!res.headersSent) res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(obj));
  };
  res.send = (val) => {
    res.end(typeof val === "string" ? val : JSON.stringify(val));
  };
  return res;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 6 * 1024 * 1024) {
        reject(new Error("Payload too large"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(raw));
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;
  const requestId = getRequestId(req);
  const startMs = Date.now();
  res.setHeader("X-Request-Id", requestId);

  if (API_ROUTES[pathname]) {
    const session = getChamberSession(req);
    res.on("finish", () => {
      logEvent(res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info", "http_api_request", {
        requestId,
        route: pathname,
        method: req.method,
        status: res.statusCode,
        latencyMs: Date.now() - startMs,
        chamberId: session?.chamberId || null,
        errorCode: res.localsErrorCode || null
      });
    });

    try {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      const rawBody = req.method === "POST" || req.method === "PATCH" ? await readBody(req) : "";
      req.query = Object.fromEntries(url.searchParams.entries());
      if (rawBody) {
        try {
          req.body = JSON.parse(rawBody);
        } catch {
          req.body = rawBody;
        }
      } else {
        req.body = {};
      }
      const handler = require(path.join(ROOT, API_ROUTES[pathname]));
      await handler(req, enhanceResponse(res));
    } catch (err) {
      res.localsErrorCode = "UNHANDLED_SERVER_ERROR";
      logEvent("error", "api_unhandled_exception", {
        requestId,
        route: pathname,
        status: 500,
        latencyMs: Date.now() - startMs,
        chamberId: session?.chamberId || null,
        errorCode: "UNHANDLED_SERVER_ERROR",
        err
      });
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({
        error: safePublicError(err, "Internal Server Error"),
        code: "UNHANDLED_SERVER_ERROR",
        requestId
      }));
    }
    return;
  }

  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/data/") ||
    (pathname.startsWith("/.") && !pathname.startsWith("/.well-known/")) ||
    pathname.endsWith(".apk")
  ) {
    res.statusCode = 404;
    res.end("Not Found");
    return;
  }

  let filePath;
  if (pathname === "/" || pathname === "") {
    filePath = path.join(ROOT, "index.html");
  } else if (pathname === "/chamber" || pathname === "/chamber/") {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    filePath = path.join(ROOT, "chamber.html");
  } else {
    const safeRel = path.normalize(pathname).replace(/^(\.\.[/\\])+/, "");
    filePath = path.join(ROOT, safeRel);
  }

  if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.statusCode = 404;
    res.end("Not Found");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.setHeader("Content-Type", MIME_TYPES[ext] || "application/octet-stream");
  if (path.basename(filePath).startsWith("chamber")) {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  }
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, () => {
  logEvent("info", "server_started", { port: PORT, citizenRoute: "/", chamberRoute: "/chamber" });
});
