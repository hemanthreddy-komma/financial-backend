"use strict";
// node src/seed.js  — bootstraps the database with users and sample records

const { getDb } = require("./database");
const { uuid, hashPassword } = require("./crypto");

const db = getDb();

if (db.prepare("SELECT id FROM users WHERE email='admin@finance.local'").get()) {
  console.log("Database already seeded. Skipping.");
  process.exit(0);
}

// ── Users ──────────────────────────────────────────────────────────────────
const adminId   = uuid();
const analystId = uuid();
const viewerId  = uuid();

db.prepare("INSERT INTO users (id,name,email,password_hash,role) VALUES (?,?,?,?,?)").run(
  adminId, "Super Admin", "admin@finance.local", hashPassword("admin123"), "admin"
);
db.prepare("INSERT INTO users (id,name,email,password_hash,role) VALUES (?,?,?,?,?)").run(
  analystId, "Alice Analyst", "alice@finance.local", hashPassword("alice123"), "analyst"
);
db.prepare("INSERT INTO users (id,name,email,password_hash,role) VALUES (?,?,?,?,?)").run(
  viewerId, "Bob Viewer", "bob@finance.local", hashPassword("bob123"), "viewer"
);

// ── Sample financial records ──────────────────────────────────────────────
const categories = {
  income:  ["Product Sales","Consulting","Subscriptions","Licensing","Grants"],
  expense: ["Salaries","Infrastructure","Marketing","Operations","Legal"],
};

const insert = db.prepare(
  "INSERT INTO financial_records (id,amount,type,category,date,notes,created_by) VALUES (?,?,?,?,?,?,?)"
);

for (let i = 0; i < 40; i++) {
  const type = Math.random() > 0.45 ? "income" : "expense";
  const cats = categories[type];
  const cat  = cats[Math.floor(Math.random() * cats.length)];
  const d    = new Date();
  d.setDate(d.getDate() - Math.floor(Math.random() * 200));
  insert.run(
    uuid(),
    parseFloat((Math.random() * 12000 + 500).toFixed(2)),
    type,
    cat,
    d.toISOString().split("T")[0],
    `Sample ${type} — ${cat}`,
    adminId
  );
}

console.log(`
✅  Seed complete!

Credentials:
  admin@finance.local  / admin123   (admin)
  alice@finance.local  / alice123   (analyst)
  bob@finance.local    / bob123     (viewer)

40 sample financial records added.
Start server: node src/server.js
`);
