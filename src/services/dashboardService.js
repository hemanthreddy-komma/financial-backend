"use strict";
const { getDb } = require("../database");

function buildWhere(extra = []) {
  const conds = ["deleted_at IS NULL", ...extra];
  return "WHERE " + conds.join(" AND ");
}

function getSummary({ dateFrom, dateTo } = {}) {
  const db = getDb();
  const conds = [], params = [];
  if (dateFrom) { conds.push("date>=?"); params.push(dateFrom); }
  if (dateTo)   { conds.push("date<=?"); params.push(dateTo); }
  const where = buildWhere(conds);

  const row = db.prepare(
    `SELECT
       SUM(CASE WHEN type='income'  THEN amount ELSE 0 END) AS total_income,
       SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) AS total_expenses,
       COUNT(*) AS record_count
     FROM financial_records ${where}`
  ).get(...params);

  const income   = row.total_income   || 0;
  const expenses = row.total_expenses || 0;
  return { total_income: income, total_expenses: expenses, net_balance: income - expenses, record_count: row.record_count };
}

function getCategoryBreakdown({ type, dateFrom, dateTo } = {}) {
  const db = getDb();
  const conds = [], params = [];
  if (type)     { conds.push("type=?");  params.push(type); }
  if (dateFrom) { conds.push("date>=?"); params.push(dateFrom); }
  if (dateTo)   { conds.push("date<=?"); params.push(dateTo); }
  const where = buildWhere(conds);

  return db.prepare(
    `SELECT category, type, SUM(amount) AS total, COUNT(*) AS count
     FROM financial_records ${where}
     GROUP BY category, type ORDER BY total DESC`
  ).all(...params);
}

function getMonthlyTrends({ year } = {}) {
  const db = getDb();
  const y = String(year || new Date().getFullYear());
  return db.prepare(
    `SELECT strftime('%Y-%m',date) AS month,
            SUM(CASE WHEN type='income'  THEN amount ELSE 0 END) AS income,
            SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) AS expenses,
            SUM(CASE WHEN type='income'  THEN amount ELSE -amount END) AS net
     FROM financial_records WHERE deleted_at IS NULL AND strftime('%Y',date)=?
     GROUP BY month ORDER BY month`
  ).all(y);
}

function getWeeklyTrends({ weeks = 8 } = {}) {
  return getDb().prepare(
    `SELECT strftime('%Y-W%W',date) AS week,
            SUM(CASE WHEN type='income'  THEN amount ELSE 0 END) AS income,
            SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) AS expenses
     FROM financial_records
     WHERE deleted_at IS NULL AND date >= date('now',?)
     GROUP BY week ORDER BY week`
  ).all(`-${weeks * 7} days`);
}

function getRecentActivity(limit = 10) {
  return getDb().prepare(
    `SELECT r.id,r.amount,r.type,r.category,r.date,r.notes,u.name AS created_by_name
     FROM financial_records r JOIN users u ON r.created_by=u.id
     WHERE r.deleted_at IS NULL ORDER BY r.created_at DESC LIMIT ?`
  ).all(limit);
}

module.exports = { getSummary, getCategoryBreakdown, getMonthlyTrends, getWeeklyTrends, getRecentActivity };
