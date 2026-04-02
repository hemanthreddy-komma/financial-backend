"use strict";
const { getDb } = require("../database");
const { uuid, hashPassword, verifyPassword, signJwt } = require("../crypto");

function createUser({ name, email, password, role }) {
  const db = getDb();
  if (db.prepare("SELECT id FROM users WHERE email = ?").get(email.toLowerCase()))
    throw Object.assign(new Error("Email already registered"), { status: 409 });

  const id = uuid();
  db.prepare("INSERT INTO users (id,name,email,password_hash,role) VALUES (?,?,?,?,?)")
    .run(id, name.trim(), email.toLowerCase(), hashPassword(password), role);
  return safeUser(id);
}

function login({ email, password }) {
  const user = getDb()
    .prepare("SELECT * FROM users WHERE email = ? AND status = 'active'")
    .get(email.toLowerCase());
  if (!user || !verifyPassword(password, user.password_hash))
    throw Object.assign(new Error("Invalid email or password"), { status: 401 });

  const token = signJwt({ userId: user.id });
  return { token, user: { id: user.id, name: user.name, email: user.email, role: user.role } };
}

function safeUser(id) {
  const u = getDb()
    .prepare("SELECT id,name,email,role,status,created_at FROM users WHERE id = ?")
    .get(id);
  if (!u) throw Object.assign(new Error("User not found"), { status: 404 });
  return u;
}

function listUsers({ page = 1, limit = 20, role, status } = {}) {
  const db = getDb();
  const conds = [], params = [];
  if (role)   { conds.push("role = ?");   params.push(role); }
  if (status) { conds.push("status = ?"); params.push(status); }
  const where = conds.length ? "WHERE " + conds.join(" AND ") : "";
  const total = db.prepare(`SELECT COUNT(*) as c FROM users ${where}`).get(...params).c;
  const users = db.prepare(
    `SELECT id,name,email,role,status,created_at FROM users ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`
  ).all(...params, limit, (page - 1) * limit);
  return { users, pagination: { total, page, limit, pages: Math.ceil(total / limit) } };
}

function updateUser(id, updates, requestingUser) {
  const db = getDb();
  if (!db.prepare("SELECT id FROM users WHERE id = ?").get(id))
    throw Object.assign(new Error("User not found"), { status: 404 });
  if (updates.role && requestingUser.id === id)
    throw Object.assign(new Error("Cannot change your own role"), { status: 403 });

  const allowed = ["name", "role", "status"];
  const fields  = Object.keys(updates).filter(k => allowed.includes(k));
  if (!fields.length) throw Object.assign(new Error("No valid fields to update"), { status: 400 });

  db.prepare(
    `UPDATE users SET ${fields.map(f => `${f}=?`).join(",")}, updated_at=datetime('now') WHERE id=?`
  ).run(...fields.map(f => updates[f]), id);
  return safeUser(id);
}

module.exports = { createUser, login, safeUser, listUsers, updateUser };
