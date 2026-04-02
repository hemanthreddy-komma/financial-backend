"use strict";
const { Router } = require("./router");
const { authenticate, requireRole, requireMinRole } = require("./middleware/auth");
const { guard, validateUserCreate, validateRecordCreate, validateRecordUpdate } = require("./middleware/validate");
const { createUser, login, safeUser, listUsers, updateUser } = require("./services/userService");
const { createRecord, getRecord, listRecords, updateRecord, deleteRecord } = require("./services/recordService");
const { getSummary, getCategoryBreakdown, getMonthlyTrends, getWeeklyTrends, getRecentActivity } = require("./services/dashboardService");

function handle(fn) {
  return async (req, res) => {
    try { fn(req, res); }
    catch (err) { res.json(err.status || 500, { error: err.message }); }
  };
}

// ── Auth ──────────────────────────────────────────────────────────────────────
const auth = new Router("/api/auth");

auth.post("/login", handle((req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.json(400, { error: "Email and password are required" });
  res.json(200, login({ email, password }));
}));

auth.post("/register", authenticate, requireRole("admin"), guard(validateUserCreate), handle((req, res) => {
  res.json(201, { user: createUser(req.body) });
}));

auth.get("/me", authenticate, handle((req, res) => {
  res.json(200, { user: req.user });
}));

// ── Users (admin only) ────────────────────────────────────────────────────────
const users = new Router("/api/users");
users.use(authenticate, requireRole("admin"));

users.get("/", handle((req, res) => {
  const { page, limit, role, status } = req.query;
  res.json(200, listUsers({ page: +page || 1, limit: Math.min(+limit || 20, 100), role, status }));
}));

users.get("/:id", handle((req, res) => {
  res.json(200, safeUser(req.params.id));
}));

users.patch("/:id", handle((req, res) => {
  res.json(200, updateUser(req.params.id, req.body, req.user));
}));

// ── Records ───────────────────────────────────────────────────────────────────
const records = new Router("/api/records");
records.use(authenticate);

records.get("/", requireMinRole("viewer"), handle((req, res) => {
  const { page, limit, type, category, dateFrom, dateTo, search } = req.query;
  res.json(200, listRecords({ page: +page||1, limit: Math.min(+limit||20,100), type, category, dateFrom, dateTo, search }));
}));

records.get("/:id", requireMinRole("viewer"), handle((req, res) => {
  res.json(200, getRecord(req.params.id));
}));

records.post("/", requireRole("admin"), guard(validateRecordCreate), handle((req, res) => {
  res.json(201, createRecord(req.body, req.user.id));
}));

records.patch("/:id", requireRole("admin"), guard(validateRecordUpdate), handle((req, res) => {
  res.json(200, updateRecord(req.params.id, req.body));
}));

records.delete("/:id", requireRole("admin"), handle((req, res) => {
  res.json(200, deleteRecord(req.params.id));
}));

// ── Dashboard (analyst + admin) ───────────────────────────────────────────────
const dashboard = new Router("/api/dashboard");
dashboard.use(authenticate, requireMinRole("analyst"));

dashboard.get("/summary", handle((req, res) => {
  res.json(200, getSummary(req.query));
}));

dashboard.get("/categories", handle((req, res) => {
  res.json(200, getCategoryBreakdown(req.query));
}));

dashboard.get("/monthly", handle((req, res) => {
  res.json(200, getMonthlyTrends(req.query));
}));

dashboard.get("/weekly", handle((req, res) => {
  res.json(200, getWeeklyTrends({ weeks: +req.query.weeks || 8 }));
}));

dashboard.get("/recent", handle((req, res) => {
  res.json(200, getRecentActivity(+req.query.limit || 10));
}));

module.exports = [auth, users, records, dashboard];
