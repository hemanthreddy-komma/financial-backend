"use strict";
const http  = require("node:http");
const { URL } = require("node:url");
const routers = require("./routes");

// ── Request body parser ───────────────────────────────────────────────────────
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", c => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString();
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch { reject(Object.assign(new Error("Invalid JSON body"), { status: 400 })); }
    });
    req.on("error", reject);
  });
}

// ── Response helpers attached to res ─────────────────────────────────────────
function decorateRes(res) {
  res.json = (status, body) => {
    const payload = JSON.stringify(body);
    res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) });
    res.end(payload);
  };
}

// ── Middleware runner ─────────────────────────────────────────────────────────
function runHandlers(handlers, req, res) {
  let i = 0;
  function next(err) {
    if (err) return res.json(err.status || 500, { error: err.message });
    if (i >= handlers.length) return res.json(500, { error: "No response sent" });
    try { handlers[i++](req, res, next); }
    catch (e) { res.json(e.status || 500, { error: e.message }); }
  }
  next();
}

// ── Server ────────────────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  decorateRes(res);

  // CORS headers (handy for local frontend)
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
  if (req.method === "OPTIONS") return res.json(204, {});

  const url = new URL(req.url, "http://localhost");
  req.query = Object.fromEntries(url.searchParams);

  // Health check
  if (req.method === "GET" && url.pathname === "/health")
    return res.json(200, { status: "ok", timestamp: new Date().toISOString() });

  // Parse body
  try {
    req.body = await readBody(req);
  } catch (e) {
    return res.json(400, { error: e.message });
  }

  // Log
  console.log(`[${new Date().toISOString()}] ${req.method} ${url.pathname}`);

  // Route matching
  for (const router of routers) {
    const match = router.match(req.method, url.pathname);
    if (match) {
      req.params = match.params;
      return runHandlers(match.handlers, req, res);
    }
  }

  res.json(404, { error: "Route not found" });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`\n🚀 Finance API running on http://localhost:${PORT}\n`));

module.exports = server;
