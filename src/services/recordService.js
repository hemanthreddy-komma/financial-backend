"use strict";
const { getDb } = require("../database");
const { uuid } = require("../crypto");

const BASE = `SELECT r.*,u.name as created_by_name FROM financial_records r
              JOIN users u ON r.created_by=u.id WHERE r.deleted_at IS NULL`;

function createRecord({ amount, type, category, date, notes }, userId) {
  const db = getDb();
  const id = uuid();
  db.prepare("INSERT INTO financial_records (id,amount,type,category,date,notes,created_by) VALUES (?,?,?,?,?,?,?)")
    .run(id, parseFloat(amount), type, category.trim(), date, notes?.trim() || null, userId);
  return getRecord(id);
}

function getRecord(id) {
  const r = getDb().prepare(`${BASE} AND r.id=?`).get(id);
  if (!r) throw Object.assign(new Error("Record not found"), { status: 404 });
  return r;
}

function listRecords({ page=1, limit=20, type, category, dateFrom, dateTo, search } = {}) {
  const db = getDb();
  const conds = ["r.deleted_at IS NULL"], params = [];
  if (type)     { conds.push("r.type=?");              params.push(type); }
  if (category) { conds.push("r.category LIKE ?");     params.push(`%${category}%`); }
  if (dateFrom) { conds.push("r.date>=?");             params.push(dateFrom); }
  if (dateTo)   { conds.push("r.date<=?");             params.push(dateTo); }
  if (search)   { conds.push("(r.category LIKE ? OR r.notes LIKE ?)"); params.push(`%${search}%`, `%${search}%`); }

  const where = "WHERE " + conds.join(" AND ");
  const total = db.prepare(`SELECT COUNT(*) as c FROM financial_records r ${where}`).get(...params).c;
  const records = db.prepare(
    `SELECT r.*,u.name as created_by_name FROM financial_records r JOIN users u ON r.created_by=u.id
     ${where} ORDER BY r.date DESC, r.created_at DESC LIMIT ? OFFSET ?`
  ).all(...params, limit, (page-1)*limit);
  return { records, pagination: { total, page, limit, pages: Math.ceil(total/limit) } };
}

function updateRecord(id, updates) {
  const db = getDb();
  if (!db.prepare("SELECT id FROM financial_records WHERE id=? AND deleted_at IS NULL").get(id))
    throw Object.assign(new Error("Record not found"), { status: 404 });

  const allowed = ["amount","type","category","date","notes"];
  const fields  = Object.keys(updates).filter(k => allowed.includes(k));
  if (!fields.length) throw Object.assign(new Error("No valid fields to update"), { status: 400 });

  const values = fields.map(f => f === "amount" ? parseFloat(updates[f]) : (updates[f]?.trim?.() ?? updates[f]));
  db.prepare(`UPDATE financial_records SET ${fields.map(f=>`${f}=?`).join(",")}, updated_at=datetime('now') WHERE id=?`)
    .run(...values, id);
  return getRecord(id);
}

function deleteRecord(id) {
  const db = getDb();
  if (!db.prepare("SELECT id FROM financial_records WHERE id=? AND deleted_at IS NULL").get(id))
    throw Object.assign(new Error("Record not found"), { status: 404 });
  db.prepare("UPDATE financial_records SET deleted_at=datetime('now') WHERE id=?").run(id);
  return { message: "Record soft-deleted successfully" };
}

module.exports = { createRecord, getRecord, listRecords, updateRecord, deleteRecord };
