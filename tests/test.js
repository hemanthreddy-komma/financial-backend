"use strict";
/**
 * In-process test suite — no HTTP server needed.
 * Runs against an isolated test.db, deleted after completion.
 * Usage: node --experimental-sqlite tests/test.js
 */

const path = require("node:path");
const fs   = require("node:fs");

// Point to isolated test DB BEFORE requiring any src module
const TEST_DB = path.join(__dirname, "..", "test.db");
if (fs.existsSync(TEST_DB))       fs.unlinkSync(TEST_DB);
if (fs.existsSync(TEST_DB+"-wal")) fs.unlinkSync(TEST_DB+"-wal");
if (fs.existsSync(TEST_DB+"-shm")) fs.unlinkSync(TEST_DB+"-shm");
process.env.DB_PATH = TEST_DB;

// ── Harness ───────────────────────────────────────────────────────────────────
let passed = 0, failed = 0;
function assert(label, condition) {
  if (condition) { console.log(`  ✅  ${label}`); passed++; }
  else           { console.error(`  ❌  ${label}`); failed++; }
}
function section(name) { console.log(`\n── ${name} ──`); }

// ── Module imports (after DB env var set) ─────────────────────────────────────
const { getDb }    = require("../src/database");
const db           = getDb(); // triggers schema on test.db
const { hashPassword, verifyPassword, signJwt, verifyJwt } = require("../src/crypto");
const userSvc      = require("../src/services/userService");
const recordSvc    = require("../src/services/recordService");
const dashSvc      = require("../src/services/dashboardService");
const { validateUserCreate, validateRecordCreate, validateRecordUpdate } = require("../src/middleware/validate");

// ─────────────────────────────────────────────────────────────────────────────
section("Crypto utilities");
const pw     = "super-secret-99";
const hashed = hashPassword(pw);
assert("hashPassword produces salt:hash format",  hashed.includes(":") && hashed.split(":").length === 2);
assert("verifyPassword correct password",         verifyPassword(pw, hashed));
assert("verifyPassword wrong password → false",   !verifyPassword("wrong-pass", hashed));
assert("Two hashes of same pw differ (salted)",   hashPassword(pw) !== hashPassword(pw));

const token = signJwt({ userId: "test-id-123" });
assert("JWT is a 3-part string",                  token.split(".").length === 3);
const payload = verifyJwt(token);
assert("JWT payload round-trips userId",          payload.userId === "test-id-123");
assert("JWT payload has exp",                     typeof payload.exp === "number");
try   { verifyJwt("invalid.token.value"); assert("verifyJwt rejects invalid token", false); }
catch { assert("verifyJwt rejects invalid token", true); }
try   { verifyJwt("aaa.bbb.ccc"); assert("verifyJwt rejects wrong signature", false); }
catch { assert("verifyJwt rejects wrong signature", true); }

// ─────────────────────────────────────────────────────────────────────────────
section("User management");
const admin   = userSvc.createUser({ name:"Admin User", email:"admin@test.com",   password:"admin123", role:"admin"   });
const analyst = userSvc.createUser({ name:"Ana Analyst",email:"analyst@test.com", password:"pass1234", role:"analyst" });
const viewer  = userSvc.createUser({ name:"Vic Viewer", email:"viewer@test.com",  password:"pass1234", role:"viewer"  });

assert("createUser admin has id and role",        admin.id && admin.role === "admin");
assert("createUser analyst",                      analyst.id && analyst.role === "analyst");
assert("createUser viewer",                       viewer.id  && viewer.role  === "viewer");
assert("password_hash NOT returned",              !admin.password_hash);
assert("email stored lowercase",                  admin.email === "admin@test.com");

try   { userSvc.createUser({ name:"X", email:"ADMIN@TEST.COM", password:"pass123", role:"viewer" }); assert("Duplicate email rejected", false); }
catch(e) { assert("Duplicate email rejected (409)", e.status === 409); }

const loginResult = userSvc.login({ email:"admin@test.com", password:"admin123" });
assert("login returns JWT token",                 typeof loginResult.token === "string" && loginResult.token.split(".").length === 3);
assert("login returns user without hash",         loginResult.user.role === "admin" && !loginResult.user.password_hash);

try   { userSvc.login({ email:"admin@test.com", password:"wrongpass" }); assert("Wrong password rejected", false); }
catch(e) { assert("Wrong password rejected (401)",  e.status === 401); }
try   { userSvc.login({ email:"nobody@test.com", password:"pass" }); assert("Unknown email rejected", false); }
catch(e) { assert("Unknown email rejected (401)",   e.status === 401); }

const { users, pagination } = userSvc.listUsers({ page:1, limit:10 });
assert("listUsers total = 3",                     pagination.total === 3);
assert("listUsers returns array",                 Array.isArray(users) && users.length === 3);
assert("listUsers hides password_hash",           !users[0].password_hash);

const byRole = userSvc.listUsers({ role:"analyst" });
assert("listUsers filter by role=analyst",        byRole.pagination.total === 1);
const byStatus = userSvc.listUsers({ status:"active" });
assert("listUsers filter by status=active",       byStatus.pagination.total === 3);

const updatedViewer = userSvc.updateUser(viewer.id, { status:"inactive" }, admin);
assert("updateUser sets status=inactive",         updatedViewer.status === "inactive");
const updatedBack = userSvc.updateUser(viewer.id, { name:"Victor Viewer" }, admin);
assert("updateUser sets name",                    updatedBack.name === "Victor Viewer");

try   { userSvc.updateUser(admin.id, { role:"viewer" }, admin); assert("Admin cannot change own role", false); }
catch(e) { assert("Admin cannot change own role (403)", e.status === 403); }
try   { userSvc.updateUser("nonexistent-id", { name:"X" }, admin); assert("Update missing user 404", false); }
catch(e) { assert("Update missing user (404)",      e.status === 404); }

// ─────────────────────────────────────────────────────────────────────────────
section("Financial records — CRUD");
const r1 = recordSvc.createRecord({ amount:5000,  type:"income",  category:"Product Sales", date:"2025-01-15", notes:"Q1 revenue" }, admin.id);
const r2 = recordSvc.createRecord({ amount:1200,  type:"expense", category:"Salaries",      date:"2025-01-20" }, admin.id);
const r3 = recordSvc.createRecord({ amount:3000,  type:"income",  category:"Product Sales", date:"2025-02-10" }, admin.id);
const r4 = recordSvc.createRecord({ amount: 800,  type:"expense", category:"Marketing",     date:"2025-02-14" }, admin.id);
const r5 = recordSvc.createRecord({ amount:1500,  type:"income",  category:"Consulting",    date:"2025-02-20" }, admin.id);

assert("All 5 records created with UUIDs",        [r1,r2,r3,r4,r5].every(r => r.id && r.id.length === 36));
assert("Amount stored as float",                  r1.amount === 5000 && typeof r1.amount === "number");
assert("created_by_name joined from users",       r1.created_by_name === "Admin User");
assert("Notes stored correctly",                  r1.notes === "Q1 revenue");
assert("Notes null when omitted",                 r2.notes === null);

const fetched = recordSvc.getRecord(r1.id);
assert("getRecord fetches by id",                 fetched.id === r1.id && fetched.amount === 5000);
try   { recordSvc.getRecord("nonexistent-uuid"); assert("getRecord 404 on missing", false); }
catch(e) { assert("getRecord 404 on missing",    e.status === 404); }

const updatedRec = recordSvc.updateRecord(r1.id, { amount:5500, notes:"Updated Q1" });
assert("updateRecord: amount changed",            updatedRec.amount === 5500);
assert("updateRecord: notes changed",             updatedRec.notes  === "Updated Q1");
assert("updateRecord: type unchanged",            updatedRec.type   === "income");

try   { recordSvc.updateRecord("bad-id", { amount:999 }); assert("Update missing record 404", false); }
catch(e) { assert("Update missing record (404)", e.status === 404); }
try   { recordSvc.updateRecord(r1.id, { bad_field:"x" }); assert("Update no-valid-fields 400", false); }
catch(e) { assert("Update no-valid-fields (400)", e.status === 400); }

// ─────────────────────────────────────────────────────────────────────────────
section("Financial records — filtering & search");
const { pagination: allPg } = recordSvc.listRecords();
assert("listRecords total = 5",                   allPg.total === 5);

const { records: incomeRecs } = recordSvc.listRecords({ type:"income" });
assert("Filter type=income → 3 records",          incomeRecs.length === 3 && incomeRecs.every(r => r.type === "income"));

const { records: expenseRecs } = recordSvc.listRecords({ type:"expense" });
assert("Filter type=expense → 2 records",         expenseRecs.length === 2);

const { records: salesRecs } = recordSvc.listRecords({ category:"Product Sales" });
assert("Filter category=Product Sales → 2",       salesRecs.length === 2);

const { records: partialCat } = recordSvc.listRecords({ category:"Sales" });
assert("Category partial match → 2",              partialCat.length === 2);

const { records: janRecs } = recordSvc.listRecords({ dateFrom:"2025-01-01", dateTo:"2025-01-31" });
assert("Date range Jan → 2 records",              janRecs.length === 2);

const { records: febRecs } = recordSvc.listRecords({ dateFrom:"2025-02-01", dateTo:"2025-02-28" });
assert("Date range Feb → 3 records",              febRecs.length === 3);

const { records: searched } = recordSvc.listRecords({ search:"Q1" });
assert("Search notes 'Q1' → 1 record",            searched.length === 1);

const { records: catSearch } = recordSvc.listRecords({ search:"Consulting" });
assert("Search category 'Consulting' → 1",        catSearch.length === 1);

const { records: combined } = recordSvc.listRecords({ type:"income", dateFrom:"2025-02-01" });
assert("Combined filter type+dateFrom → 2",       combined.length === 2);

// ─────────────────────────────────────────────────────────────────────────────
section("Soft delete");
recordSvc.deleteRecord(r4.id);
const { pagination: afterDel } = recordSvc.listRecords();
assert("Soft delete: list total drops to 4",      afterDel.total === 4);

const raw = db.prepare("SELECT deleted_at FROM financial_records WHERE id=?").get(r4.id);
assert("Soft delete: deleted_at IS NOT NULL",     raw.deleted_at !== null);

try   { recordSvc.deleteRecord(r4.id); assert("Double-delete rejected", false); }
catch(e) { assert("Double-delete rejected (404)", e.status === 404); }
try   { recordSvc.getRecord(r4.id); assert("getRecord after delete 404", false); }
catch(e) { assert("getRecord after soft-delete (404)", e.status === 404); }

// ─────────────────────────────────────────────────────────────────────────────
section("Dashboard analytics");
// Live records: r1=5500 income Jan, r2=1200 expense Jan, r3=3000 income Feb, r5=1500 income Feb
// r4 is soft-deleted
const summary = dashSvc.getSummary();
assert("Summary total_income = 10000",            summary.total_income   === 10000); // 5500+3000+1500
assert("Summary total_expenses = 1200",           summary.total_expenses === 1200);
assert("Summary net_balance = 8800",              summary.net_balance    === 8800);
assert("Summary record_count = 4",                summary.record_count   === 4);

const sumJan = dashSvc.getSummary({ dateFrom:"2025-01-01", dateTo:"2025-01-31" });
assert("Jan summary income = 5500",               sumJan.total_income   === 5500);
assert("Jan summary expenses = 1200",             sumJan.total_expenses === 1200);
assert("Jan summary net = 4300",                  sumJan.net_balance    === 4300);

const sumFeb = dashSvc.getSummary({ dateFrom:"2025-02-01", dateTo:"2025-02-28" });
assert("Feb summary income = 4500",               sumFeb.total_income   === 4500); // 3000+1500
assert("Feb summary expenses = 0",                sumFeb.total_expenses === 0);

const cats = dashSvc.getCategoryBreakdown();
assert("getCategoryBreakdown returns rows",        cats.length > 0);
const salesRow = cats.find(c => c.category === "Product Sales" && c.type === "income");
assert("Product Sales income total = 8500",        salesRow && salesRow.total === 8500); // 5500+3000
assert("Product Sales income count = 2",           salesRow && salesRow.count === 2);

const catExpense = dashSvc.getCategoryBreakdown({ type:"expense" });
assert("getCategoryBreakdown type=expense only",   catExpense.every(c => c.type === "expense"));
assert("No soft-deleted records in breakdown",     !catExpense.find(c => c.category === "Marketing" && c.total === 800));

const monthly = dashSvc.getMonthlyTrends({ year:2025 });
assert("Monthly trends returns 2 months",          monthly.length === 2);
const jan = monthly.find(m => m.month === "2025-01");
const feb = monthly.find(m => m.month === "2025-02");
assert("Jan income = 5500",                        jan?.income   === 5500);
assert("Jan expenses = 1200",                      jan?.expenses === 1200);
assert("Jan net = 4300",                           jan?.net      === 4300);
assert("Feb income = 4500",                        feb?.income   === 4500);
assert("Feb expenses = 0",                         feb?.expenses === 0);

const weekly = dashSvc.getWeeklyTrends({ weeks:52 });
assert("getWeeklyTrends returns array",            Array.isArray(weekly));

const recent = dashSvc.getRecentActivity(3);
assert("getRecentActivity respects limit=3",       recent.length <= 3);
assert("Recent activity has created_by_name",      recent[0]?.created_by_name === "Admin User");
assert("getRecentActivity returns array", Array.isArray(recent));

// ─────────────────────────────────────────────────────────────────────────────
section("Input validation");
assert("User: rejects invalid role",        validateUserCreate({ name:"Jo", email:"j@j.com", password:"123456", role:"superadmin" }).length > 0);
assert("User: rejects short password",      validateUserCreate({ name:"Jo", email:"j@j.com", password:"12345",  role:"viewer"     }).length > 0);
assert("User: rejects invalid email",       validateUserCreate({ name:"Jo", email:"not-an-email", password:"123456", role:"viewer" }).length > 0);
assert("User: rejects short name",          validateUserCreate({ name:"J",  email:"j@j.com", password:"123456", role:"viewer"     }).length > 0);
assert("User: passes valid input",          validateUserCreate({ name:"Jo", email:"j@j.com", password:"123456", role:"viewer"     }).length === 0);

assert("Record: rejects zero amount",       validateRecordCreate({ amount:"0",   type:"income",  category:"X", date:"2025-01-01" }).length > 0);
assert("Record: rejects negative amount",   validateRecordCreate({ amount:"-50", type:"income",  category:"X", date:"2025-01-01" }).length > 0);
assert("Record: rejects missing category",  validateRecordCreate({ amount:"100", type:"income",  category:"",  date:"2025-01-01" }).length > 0);
assert("Record: rejects invalid type",      validateRecordCreate({ amount:"100", type:"revenue", category:"X", date:"2025-01-01" }).length > 0);
assert("Record: rejects invalid date",      validateRecordCreate({ amount:"100", type:"income",  category:"X", date:"32-13-2025" }).length > 0);
assert("Record: passes valid input",        validateRecordCreate({ amount:"100", type:"income",  category:"X", date:"2025-01-01" }).length === 0);

assert("Update: allows partial (notes only)", validateRecordUpdate({ notes:"hi" }).length === 0);
assert("Update: allows partial (amount)",     validateRecordUpdate({ amount: 500 }).length === 0);
assert("Update: rejects invalid type",        validateRecordUpdate({ type:"magic" }).length > 0);
assert("Update: rejects bad date",            validateRecordUpdate({ date:"not-a-date" }).length > 0);
assert("Update: rejects zero amount",         validateRecordUpdate({ amount: 0 }).length > 0);

// ─────────────────────────────────────────────────────────────────────────────
section("Pagination");
// Create 15 more records to get total = 4 + 15 = 19
for (let i = 1; i <= 15; i++)
  recordSvc.createRecord({ amount:100+i, type:"income", category:"Bulk", date:"2025-04-01" }, admin.id);

const pg1 = recordSvc.listRecords({ page:1, limit:5 });
const pg2 = recordSvc.listRecords({ page:2, limit:5 });
const pg4 = recordSvc.listRecords({ page:4, limit:5 });
assert("Page 1 has 5 records",               pg1.records.length === 5);
assert("Page 2 has 5 records",               pg2.records.length === 5);
assert("Page 4 has 4 records",               pg4.records.length === 4); // 19 total, last page
assert("Total = 19",                          pg1.pagination.total === 19);
assert("Pages = 4",                           pg1.pagination.pages === 4);
assert("Page 1 and 2 have different records", pg1.records[0].id !== pg2.records[0].id);
assert("Pagination metadata on page 2",       pg2.pagination.page === 2 && pg2.pagination.limit === 5);

// ─────────────────────────────────────────────────────────────────────────────
console.log(`\n${"═".repeat(47)}`);
console.log(`  Results: ${passed} passed, ${failed} failed out of ${passed+failed}`);
console.log(`${"═".repeat(47)}\n`);

// cleanup
[TEST_DB, TEST_DB+"-wal", TEST_DB+"-shm"].forEach(f => { try { fs.unlinkSync(f); } catch {} });
process.exit(failed > 0 ? 1 : 0);
