"use strict";

function validateUserCreate(body) {
  const e = [];
  if (!body.name || body.name.trim().length < 2)         e.push("name must be at least 2 characters");
  if (!body.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) e.push("valid email is required");
  if (!body.password || body.password.length < 6)        e.push("password must be at least 6 characters");
  if (!["viewer","analyst","admin"].includes(body.role)) e.push("role must be viewer, analyst, or admin");
  return e;
}

function validateRecordCreate(body) {
  const e = [];
  if (isNaN(parseFloat(body.amount)) || parseFloat(body.amount) <= 0) e.push("amount must be a positive number");
  if (!["income","expense"].includes(body.type))         e.push("type must be income or expense");
  if (!body.category || !body.category.trim())           e.push("category is required");
  if (!body.date || isNaN(Date.parse(body.date)))        e.push("date must be a valid date (YYYY-MM-DD)");
  return e;
}

function validateRecordUpdate(body) {
  const e = [];
  if (body.amount !== undefined && (isNaN(parseFloat(body.amount)) || parseFloat(body.amount) <= 0))
    e.push("amount must be a positive number");
  if (body.type !== undefined && !["income","expense"].includes(body.type))
    e.push("type must be income or expense");
  if (body.date !== undefined && isNaN(Date.parse(body.date)))
    e.push("date must be a valid date (YYYY-MM-DD)");
  return e;
}

function guard(validateFn) {
  return (req, res, next) => {
    const errors = validateFn(req.body);
    if (errors.length) return res.json(400, { error: "Validation failed", details: errors });
    next();
  };
}

module.exports = { guard, validateUserCreate, validateRecordCreate, validateRecordUpdate };
