"use strict";
const { verifyJwt } = require("../crypto");
const { getDb } = require("../database");

const ROLE_LEVEL = { viewer: 1, analyst: 2, admin: 3 };

function authenticate(req, res, next) {
  const auth = req.headers["authorization"] || "";
  if (!auth.startsWith("Bearer ")) return res.json(401, { error: "Authentication required" });
  try {
    const payload = verifyJwt(auth.slice(7));
    const user = getDb()
      .prepare("SELECT id, name, email, role, status FROM users WHERE id = ?")
      .get(payload.userId);
    if (!user)           return res.json(401, { error: "User not found" });
    if (user.status === "inactive") return res.json(403, { error: "Account inactive" });
    req.user = user;
    next();
  } catch {
    res.json(401, { error: "Invalid or expired token" });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role))
      return res.json(403, { error: `Access denied. Required role: ${roles.join(" or ")}` });
    next();
  };
}

function requireMinRole(minRole) {
  return (req, res, next) => {
    if (ROLE_LEVEL[req.user.role] < ROLE_LEVEL[minRole])
      return res.json(403, { error: `Access denied. Minimum role required: ${minRole}` });
    next();
  };
}

module.exports = { authenticate, requireRole, requireMinRole };
