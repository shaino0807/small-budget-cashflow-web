const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");
const { entitlementForProduct } = require("./payment-catalog");

const inputVersion = "cashflow-input-v2";
const reportVersion = "cashflow-report-v2";
const dataDir = path.resolve(process.env.CUSTOMER_DATA_DIR || path.join(__dirname, "private-data"));
const dbPath = path.join(dataDir, "customers.sqlite");
const retentionDays = Math.max(1, Math.min(3650, Number(process.env.CUSTOMER_RETENTION_DAYS || 365)));
const lineLedgerRetentionDays = Math.max(30, Math.min(3650, Number(process.env.LINE_LEDGER_RETENTION_DAYS || 1095)));
const authSessionDays = Math.max(1, Math.min(90, Number(process.env.AUTH_SESSION_DAYS || 30)));
const linePendingInputMinutes = Math.max(5, Math.min(120, Number(process.env.LINE_PENDING_INPUT_MINUTES || 30)));
const lineUndoMinutes = Math.max(1, Math.min(30, Number(process.env.LINE_UNDO_MINUTES || 10)));
const lineLedgerTypes = ["expense", "income", "investment", "investment_income"];

function requiredSecret(name, minimumLength = 32) {
  const value = String(process.env[name] || "");
  if (value.length < minimumLength) throw new Error(`${name} 尚未設定或長度不足`);
  return value;
}

function encryptionKey() {
  const raw = requiredSecret("CUSTOMER_DATA_KEY", 32);
  const decoded = Buffer.from(raw, "base64");
  return decoded.length === 32 ? decoded : crypto.createHash("sha256").update(raw).digest();
}

function encrypt(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, body]).toString("base64");
}

function decrypt(value) {
  const packed = Buffer.from(value, "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), packed.subarray(0, 12));
  decipher.setAuthTag(packed.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(packed.subarray(28)), decipher.final()]).toString("utf8"));
}

function accessHash(value) {
  return crypto.createHmac("sha256", requiredSecret("ACCESS_CODE_PEPPER", 24)).update(String(value)).digest("hex");
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function assertAdmin(value) {
  if (!safeEqual(value, requiredSecret("ADMIN_API_KEY", 24))) {
    const error = new Error("管理權限驗證失敗");
    error.statusCode = 401;
    throw error;
  }
}

function initialize() {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      line_user_hash TEXT NOT NULL UNIQUE,
      onboarding_completed_at TEXT,
      created_at TEXT NOT NULL,
      last_login_at TEXT
    );
    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      anonymous_id TEXT NOT NULL,
      access_hash TEXT NOT NULL,
      check_type TEXT NOT NULL,
      report_status TEXT NOT NULL,
      input_version TEXT NOT NULL,
      report_version TEXT NOT NULL,
      consent_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      contact_channel TEXT NOT NULL,
      contact_cipher TEXT,
      payload_cipher TEXT NOT NULL,
      followup_status TEXT NOT NULL DEFAULT 'new',
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_reports_created_at ON reports(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_reports_anonymous_id ON reports(anonymous_id);
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      anonymous_id TEXT NOT NULL,
      report_id TEXT,
      event_type TEXT NOT NULL,
      created_at TEXT NOT NULL,
      metadata_cipher TEXT,
      FOREIGN KEY(report_id) REFERENCES reports(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_events_type_created ON events(event_type, created_at DESC);
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL,
      product_type TEXT NOT NULL,
      amount INTEGER NOT NULL,
      currency TEXT NOT NULL,
      provider TEXT NOT NULL,
      status_token_hash TEXT,
      provider_trade_no TEXT,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      paid_at TEXT,
      failed_at TEXT,
      failure_reason TEXT,
      FOREIGN KEY(report_id) REFERENCES reports(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_orders_report_id ON orders(report_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at DESC);
    CREATE TABLE IF NOT EXISTS payment_events (
      id TEXT PRIMARY KEY,
      order_id TEXT,
      provider TEXT NOT NULL,
      event_type TEXT NOT NULL,
      valid_mac INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      raw_cipher TEXT NOT NULL,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_payment_events_order_id ON payment_events(order_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS report_entitlements (
      report_id TEXT NOT NULL,
      entitlement TEXT NOT NULL,
      source_order_id TEXT NOT NULL,
      granted_at TEXT NOT NULL,
      PRIMARY KEY(report_id, entitlement),
      FOREIGN KEY(report_id) REFERENCES reports(id) ON DELETE CASCADE,
      FOREIGN KEY(source_order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS line_ledger_entries (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      line_user_hash TEXT NOT NULL,
      entry_type TEXT NOT NULL,
      amount INTEGER NOT NULL,
      currency TEXT NOT NULL,
      category TEXT,
      ticker TEXT,
      occurred_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      note_cipher TEXT,
      source_cipher TEXT,
      source_message_id TEXT,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_line_ledger_user_month ON line_ledger_entries(line_user_hash, occurred_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_line_ledger_source_message ON line_ledger_entries(line_user_hash, source_message_id)
      WHERE source_message_id IS NOT NULL;
    CREATE TABLE IF NOT EXISTS line_command_receipts (
      id TEXT PRIMARY KEY,
      line_user_hash TEXT NOT NULL,
      source_message_id TEXT NOT NULL,
      command_type TEXT NOT NULL,
      created_at TEXT NOT NULL,
      result_cipher TEXT NOT NULL,
      UNIQUE(line_user_hash, source_message_id)
    );
    CREATE INDEX IF NOT EXISTS idx_line_command_receipts_created ON line_command_receipts(created_at DESC);
    CREATE TABLE IF NOT EXISTS line_pending_inputs (
      line_user_hash TEXT PRIMARY KEY,
      input_type TEXT NOT NULL,
      label TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      payload_cipher TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_line_pending_inputs_expiry ON line_pending_inputs(expires_at);
    CREATE TABLE IF NOT EXISTS line_voice_preferences (
      line_user_hash TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 0,
      consent_version TEXT,
      enabled_at TEXT,
      disabled_at TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS line_voice_daily_usage (
      line_user_hash TEXT NOT NULL,
      usage_date TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY(line_user_hash, usage_date)
    );
    CREATE INDEX IF NOT EXISTS idx_line_voice_daily_usage_date ON line_voice_daily_usage(usage_date);
    CREATE TABLE IF NOT EXISTS line_undo_targets (
      line_user_hash TEXT PRIMARY KEY,
      entry_ids TEXT NOT NULL,
      label TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_line_undo_targets_expiry ON line_undo_targets(expires_at);
    CREATE TABLE IF NOT EXISTS line_profiles (
      line_user_hash TEXT PRIMARY KEY,
      user_id TEXT UNIQUE,
      monthly_income INTEGER NOT NULL DEFAULT 0,
      fixed_expense INTEGER NOT NULL DEFAULT 0,
      insurance_expense INTEGER NOT NULL DEFAULT 0,
      loan_expense INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS line_holdings (
      line_user_hash TEXT NOT NULL,
      user_id TEXT,
      ticker TEXT NOT NULL,
      amount INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY(line_user_hash, ticker),
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_line_holdings_user ON line_holdings(line_user_hash, amount DESC);
    CREATE TABLE IF NOT EXISTS schema_migrations (
      migration_key TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS line_report_bindings (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL UNIQUE,
      code_hash TEXT NOT NULL UNIQUE,
      line_user_hash TEXT,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      bound_at TEXT,
      FOREIGN KEY(report_id) REFERENCES reports(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_line_report_bindings_code ON line_report_bindings(code_hash);
    CREATE INDEX IF NOT EXISTS idx_line_report_bindings_user ON line_report_bindings(line_user_hash, bound_at DESC);
    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      revoked_at TEXT,
      user_agent_hash TEXT,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id, expires_at DESC);
    CREATE INDEX IF NOT EXISTS idx_user_sessions_expiry ON user_sessions(expires_at);
    CREATE TABLE IF NOT EXISTS auth_challenges (
      state_hash TEXT PRIMARY KEY,
      payload_cipher TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_auth_challenges_expiry ON auth_challenges(expires_at);
  `);
  const reportColumns = db.prepare("PRAGMA table_info(reports)").all().map((row) => row.name);
  if (!reportColumns.includes("user_id")) db.exec("ALTER TABLE reports ADD COLUMN user_id TEXT");
  const orderColumns = db.prepare("PRAGMA table_info(orders)").all().map((row) => row.name);
  if (!orderColumns.includes("status_token_hash")) {
    db.exec("ALTER TABLE orders ADD COLUMN status_token_hash TEXT");
  }
  const ledgerColumns = db.prepare("PRAGMA table_info(line_ledger_entries)").all().map((row) => row.name);
  if (!ledgerColumns.includes("checked_at")) db.exec("ALTER TABLE line_ledger_entries ADD COLUMN checked_at TEXT");
  if (!ledgerColumns.includes("updated_at")) {
    db.exec("ALTER TABLE line_ledger_entries ADD COLUMN updated_at TEXT");
    db.prepare("UPDATE line_ledger_entries SET updated_at = created_at WHERE updated_at IS NULL").run();
  }
  if (!ledgerColumns.includes("user_id")) db.exec("ALTER TABLE line_ledger_entries ADD COLUMN user_id TEXT");
  const pendingInputColumns = db.prepare("PRAGMA table_info(line_pending_inputs)").all().map((row) => row.name);
  if (!pendingInputColumns.includes("payload_cipher")) db.exec("ALTER TABLE line_pending_inputs ADD COLUMN payload_cipher TEXT");
  const profileColumns = db.prepare("PRAGMA table_info(line_profiles)").all().map((row) => row.name);
  if (!profileColumns.includes("user_id")) db.exec("ALTER TABLE line_profiles ADD COLUMN user_id TEXT");
  const holdingColumns = db.prepare("PRAGMA table_info(line_holdings)").all().map((row) => row.name);
  if (!holdingColumns.includes("user_id")) db.exec("ALTER TABLE line_holdings ADD COLUMN user_id TEXT");
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_reports_user_id ON reports(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_line_ledger_user_id ON line_ledger_entries(user_id, occurred_at DESC);
    CREATE INDEX IF NOT EXISTS idx_line_holdings_user_id ON line_holdings(user_id, amount DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_line_profiles_user_id ON line_profiles(user_id) WHERE user_id IS NOT NULL;
  `);
  const holdingsMigration = db.prepare("SELECT 1 FROM schema_migrations WHERE migration_key = ?")
    .get("line-holdings-from-ledger-v1");
  if (!holdingsMigration) {
    db.exec(`
      INSERT INTO line_holdings (line_user_hash, ticker, amount, updated_at)
      SELECT line_user_hash, ticker, SUM(amount), MAX(COALESCE(updated_at, created_at))
      FROM line_ledger_entries
      WHERE entry_type = 'investment' AND ticker IS NOT NULL AND ticker <> ''
      GROUP BY line_user_hash, ticker
      ON CONFLICT(line_user_hash, ticker) DO NOTHING;
    `);
    db.prepare("INSERT INTO schema_migrations (migration_key, applied_at) VALUES (?, ?)")
      .run("line-holdings-from-ledger-v1", new Date().toISOString());
  }
  const memberMigration = db.prepare("SELECT 1 FROM schema_migrations WHERE migration_key = ?")
    .get("member-identity-backfill-v1");
  if (!memberMigration) {
    const hashes = db.prepare(`
      SELECT line_user_hash FROM line_ledger_entries
      UNION SELECT line_user_hash FROM line_profiles
      UNION SELECT line_user_hash FROM line_holdings
      UNION SELECT line_user_hash FROM line_report_bindings WHERE line_user_hash IS NOT NULL
    `).all().map((row) => row.line_user_hash).filter(Boolean);
    const insertUser = db.prepare(`
      INSERT OR IGNORE INTO users (id, line_user_hash, onboarding_completed_at, created_at, last_login_at)
      VALUES (?, ?, ?, ?, NULL)
    `);
    for (const lineUserHash of hashes) {
      const binding = db.prepare(`
        SELECT binding.report_id AS reportId, binding.bound_at AS boundAt, report.created_at AS reportCreatedAt
        FROM line_report_bindings binding
        JOIN reports report ON report.id = binding.report_id
        WHERE binding.line_user_hash = ? AND binding.bound_at IS NOT NULL
        ORDER BY binding.bound_at DESC LIMIT 1
      `).get(lineUserHash);
      const now = new Date().toISOString();
      insertUser.run(crypto.randomUUID(), lineUserHash, binding?.boundAt || null, binding?.reportCreatedAt || now);
      const user = db.prepare("SELECT id, onboarding_completed_at FROM users WHERE line_user_hash = ?").get(lineUserHash);
      if (binding?.boundAt && !user.onboarding_completed_at) {
        db.prepare("UPDATE users SET onboarding_completed_at = ? WHERE id = ?").run(binding.boundAt, user.id);
      }
      db.prepare("UPDATE line_ledger_entries SET user_id = ? WHERE line_user_hash = ? AND user_id IS NULL").run(user.id, lineUserHash);
      db.prepare("UPDATE line_profiles SET user_id = ? WHERE line_user_hash = ? AND user_id IS NULL").run(user.id, lineUserHash);
      db.prepare("UPDATE line_holdings SET user_id = ? WHERE line_user_hash = ? AND user_id IS NULL").run(user.id, lineUserHash);
      db.prepare(`
        UPDATE reports SET user_id = ?
        WHERE user_id IS NULL AND id IN (
          SELECT report_id FROM line_report_bindings WHERE line_user_hash = ? AND bound_at IS NOT NULL
        )
      `).run(user.id, lineUserHash);
    }
    db.prepare("INSERT INTO schema_migrations (migration_key, applied_at) VALUES (?, ?)")
      .run("member-identity-backfill-v1", new Date().toISOString());
  }
  return db;
}

function finiteMoney(value, field, allowZero = true) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || (!allowZero && number === 0) || number > 1000000000) {
    throw new Error(`${field} 格式不正確`);
  }
  return number;
}

function validateSubmission(body) {
  if (!body || typeof body !== "object") throw new Error("缺少報告資料");
  if (!["cashflow", "stock"].includes(body.checkType)) throw new Error("健檢類型不正確");
  if (body.consent?.accepted !== true) throw new Error("尚未同意保存健檢資料");
  const consentAt = new Date(body.consent.acceptedAt);
  if (!Number.isFinite(consentAt.getTime())) throw new Error("同意時間不正確");
  const profile = body.input?.profile || {};
  if (body.checkType === "cashflow") {
    finiteMoney(profile.monthlyIncome, "月收入", false);
    finiteMoney(profile.fixedExpense, "固定支出");
    finiteMoney(profile.cashSavings, "現金存款");
  } else {
    finiteMoney(body.input?.leadProfile?.stockMonthlyBudget, "股票投入金額", false);
    for (const key of ["stockReason", "stockDrop", "stockCount", "stockHorizon"]) {
      if (!String(body.input?.leadProfile?.[key] || "").trim()) throw new Error(`缺少 ${key}`);
    }
  }
  const serialized = JSON.stringify(body);
  if (Buffer.byteLength(serialized, "utf8") > 512000) throw new Error("報告資料超過大小限制");
  return body;
}

function taipeiMonthKey(date = new Date()) {
  return new Date(date.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 7);
}

function taipeiDateKey(date = new Date()) {
  return new Date(date.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function taipeiMonthRange(monthKey = taipeiMonthKey()) {
  const normalized = String(monthKey || "").match(/^\d{4}-\d{2}$/) ? monthKey : taipeiMonthKey();
  const [year, month] = normalized.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, 1) - 8 * 60 * 60 * 1000);
  const end = new Date(Date.UTC(year, month, 1) - 8 * 60 * 60 * 1000);
  return { monthKey: normalized, start: start.toISOString(), end: end.toISOString() };
}

function publicReport(row, entitlements = []) {
  const payload = decrypt(row.payload_cipher);
  return {
    id: row.id,
    anonymousId: row.anonymous_id,
    checkType: row.check_type,
    status: row.report_status,
    inputVersion: row.input_version,
    reportVersion: row.report_version,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    entitlements,
    payload
  };
}

// Rows are scoped to one account and one Taipei month before entering this function.
// The encrypted notes are decoded only for a text search or the page being returned.
function monthlyPage(rows, filters, revision, readEntry) {
  const {month, type='', category='', search='', unchecked=false, oldest=false, offset=0, limit=40} = filters;
  if (![type,category,search].every(x=>typeof x==='string' && x.length<=200) ||
      (type && !lineLedgerTypes.includes(type)) || typeof unchecked!=='boolean' || typeof oldest!=='boolean' ||
      !Number.isSafeInteger(offset) || offset<0 || !Number.isInteger(limit) || limit<1 || limit>100) {
    throw new Error('明細查詢條件不正確');
  }
  if (filters.revision && filters.revision!==revision) {
    throw Object.assign(new Error('本月紀錄已有變動，請重新整理明細。'),{statusCode:409});
  }
  const term=search.trim().normalize('NFKC').toLowerCase();
  const numeric=/^[\d,]+$/.test(term) ? term.replaceAll(',','') : '';
  const dates={}, categories=new Set(), matches=[];
  let checked=0;
  if(oldest) rows.reverse();
  for (const row of rows) {
    const day=new Date(Date.parse(row.occurred_at)+8*3600000).toISOString().slice(0,10);
    const daily=dates[day] ||= {income:0,expense:0,investment:0,investment_income:0,count:0};
    daily[row.entry_type]+=row.amount;
    daily.count++;
    if(row.checked_at)checked++;
    const label=monthCategory(row.entry_type,row.category);
    categories.add(label);
    if((unchecked && row.checked_at)||(type && row.entry_type!==type)||(category && label!==category))continue;
    let entry;
    if(term){
      entry=readEntry(row);
      if(![entry.note,entry.ticker,label,day].some(v=>String(v||'').normalize('NFKC').toLowerCase().includes(term))
          && !(numeric && String(entry.amount)===numeric)) continue;
    }
    matches.push({row,entry,day});
  }
  const start=Math.min(offset,Math.floor(Math.max(0,matches.length-1)/limit)*limit);
  const entries=matches.slice(start,start+limit).map(({row,entry,day})=>({...entry||readEntry(row),day}));
  return {month,revision,total:rows.length,checked,matched:matches.length,offset:start,limit,
    entries,dates,categories:[...categories].sort((a,b)=>a.localeCompare(b,'zh-Hant'))};
}
function monthCategory(type,category){
  const value=String(category||'').trim();
  if(type==='expense') return value==='餐飲'?'伙食':value||'其他支出';
  if(type==='income') return ['固定收入','月薪','薪水'].includes(value)?'本薪':!value||value==='收入'?'其他收入':value;
  return value||'未分類';
}


function createStore() {
  const db = initialize();
  db.exec(`CREATE TABLE IF NOT EXISTS member_access (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK(status IN ('active','revoked')), source TEXT NOT NULL,
    updated_by TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS member_access_audit (
      id INTEGER PRIMARY KEY, user_id TEXT NOT NULL, actor_id TEXT NOT NULL,
      action TEXT NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS user_roles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK(role='admin'), created_at TEXT NOT NULL);`);
  function migrateMemberAccess() {
    db.prepare(`INSERT OR IGNORE INTO member_access
      SELECT DISTINCT r.user_id, 'active', 'legacy_payment', 'migration', ?
      FROM report_entitlements e JOIN reports r ON r.id=e.report_id
      JOIN orders o ON o.id=e.source_order_id
      WHERE r.user_id IS NOT NULL AND e.entitlement='full_report' AND o.status='paid'`)
      .run(new Date().toISOString());
  }
  migrateMemberAccess();
  function memberAccess(userId) {
    const role = db.prepare('SELECT role FROM user_roles WHERE user_id=?').get(userId)?.role || 'member';
    const row = db.prepare('SELECT status, source, updated_at AS updatedAt FROM member_access WHERE user_id=?').get(userId);
    return { role, fullReport: role==='admin' || row?.status==='active',
      status: row?.status || 'free', expiresAt: null, source: row?.source || null, updatedAt: row?.updatedAt || null };
  }
  function assertMemberAdmin(actorId) {
    if(memberAccess(actorId).role!=='admin') {const e=Error('需要管理員權限');e.statusCode=403;throw e;}
  }
  function bootstrapAdmin(userId) {
    db.exec('BEGIN IMMEDIATE');
    try {
      if(db.prepare('SELECT 1 FROM user_roles LIMIT 1').get()) throw Error('管理員已設定，不能重複初始化');
      if(!db.prepare('SELECT 1 FROM users WHERE id=?').get(userId)) throw Error('找不到會員');
      const now=new Date().toISOString();
      db.prepare("INSERT INTO user_roles VALUES (?, 'admin', ?)").run(userId,now);
      db.prepare('INSERT INTO member_access_audit(user_id,actor_id,action,reason,created_at) VALUES (?,?,?,?,?)')
        .run(userId,'local-bootstrap','admin_created','首次管理員設定',now);
      db.exec('COMMIT');
    } catch(e) {db.exec('ROLLBACK');throw e;}
  }
  function listMembers(actorId, query='') {
    assertMemberAdmin(actorId);
    return db.prepare('SELECT id, created_at AS createdAt, last_login_at AS lastLoginAt FROM users WHERE id LIKE ? ORDER BY created_at DESC LIMIT 200')
      .all('%'+String(query).slice(0,80)+'%').map(row=>({...row,access:memberAccess(row.id)}));
  }
  function setMemberAccess(actorId,userId,active,reason) {
    assertMemberAdmin(actorId);
    if(typeof active!=='boolean' || typeof reason!=='string' || !reason.trim() || reason.length>300) {const e=Error('請填寫開通或撤銷原因');e.statusCode=400;throw e;}
    if(!db.prepare('SELECT 1 FROM users WHERE id=?').get(userId)) {const e=Error('找不到會員');e.statusCode=404;throw e;}
    if(memberAccess(userId).role==='admin') {const e=Error('管理員角色不透過會員開通操作變更');e.statusCode=409;throw e;}
    const status=active?'active':'revoked', now=new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      const previous=db.prepare('SELECT status FROM member_access WHERE user_id=?').get(userId)?.status;
      if(previous!==status) {
        db.prepare(`INSERT INTO member_access VALUES (?,?,'manual',?,?) ON CONFLICT(user_id) DO UPDATE SET
          status=excluded.status,source=excluded.source,updated_by=excluded.updated_by,updated_at=excluded.updated_at`).run(userId,status,actorId,now);
        db.prepare('INSERT INTO member_access_audit(user_id,actor_id,action,reason,created_at) VALUES (?,?,?,?,?)')
          .run(userId,actorId,status,reason.trim(),now);
      }
      db.exec('COMMIT');
    } catch(e) {db.exec('ROLLBACK');throw e;}
    return memberAccess(userId);
  }
  function memberAudit(actorId,userId) {
    assertMemberAdmin(actorId);
    return db.prepare('SELECT actor_id AS actorId,action,reason,created_at AS createdAt FROM member_access_audit WHERE user_id=? ORDER BY id DESC LIMIT 200').all(userId);
  }
  function reportForMember(row) {
    const full=row.user_id && memberAccess(row.user_id).fullReport;
    const entitlements=listEntitlements(row.id).filter(e=>e!=='full_report');
    if(full)entitlements.push('full_report');
    const result=publicReport(row,entitlements);
    if(!full && result.payload.report) {
      const r=result.payload.report;
      result.payload.report={reportVersion:r.reportVersion,generatedAt:r.generatedAt,score:r.score,status:r.status,breakdown:r.breakdown};
    }
    return result;
  }
  function claimLegacyReport(userId,id,code) {
    const row=assertReportAccess(id,code);
    if(row.user_id && row.user_id!==userId){const e=Error('報告已歸屬其他會員');e.statusCode=403;throw e;}
    db.prepare('UPDATE reports SET user_id=? WHERE id=? AND user_id IS NULL').run(userId,id);
    migrateMemberAccess();
    return getReportForUser(id,userId);
  }

  db.exec(`CREATE TABLE IF NOT EXISTS line_financial_settings (line_user_hash TEXT PRIMARY KEY, payload_cipher TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS line_image_preferences (line_user_hash TEXT PRIMARY KEY, enabled INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS line_image_attempts (line_user_hash TEXT NOT NULL, message_id TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY(line_user_hash, message_id));`);
  const insertReport = db.prepare(`
    INSERT INTO reports (
      id, user_id, anonymous_id, access_hash, check_type, report_status, input_version, report_version,
      consent_at, created_at, updated_at, expires_at, contact_channel, contact_cipher, payload_cipher
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertEvent = db.prepare(`
    INSERT INTO events (id, anonymous_id, report_id, event_type, created_at, metadata_cipher)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertOrder = db.prepare(`
    INSERT INTO orders (
      id, report_id, product_type, amount, currency, provider, status_token_hash, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertPaymentEvent = db.prepare(`
    INSERT INTO payment_events (id, order_id, provider, event_type, valid_mac, created_at, raw_cipher)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertLineLedgerEntry = db.prepare(`
    INSERT INTO line_ledger_entries (
      id, user_id, line_user_hash, entry_type, amount, currency, category, ticker,
      occurred_at, created_at, updated_at, note_cipher, source_cipher, source_message_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  function publicLineEntry(row) {
    if (!row) return null;
    const note = row.note_cipher ? decrypt(row.note_cipher)?.value : "";
    return {
      id: row.id,
      type: row.entry_type,
      checked: Boolean(row.checked_at),
      amount: Number(row.amount || 0),
      category: row.category,
      ticker: row.ticker,
      note: String(note || ""),
      occurredAt: row.occurred_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at || row.created_at
    };
  }

  function lineProfileByHash(lineUserHash) {
    const row = db.prepare("SELECT * FROM line_profiles WHERE line_user_hash = ?").get(lineUserHash);
    return {
      monthlyIncome: Number(row?.monthly_income || 0),
      fixedExpense: Number(row?.fixed_expense || 0),
      insuranceExpense: Number(row?.insurance_expense || 0),
      loanExpense: Number(row?.loan_expense || 0),
      updatedAt: row?.updated_at || null
    };
  }

  function lineHoldingsByHash(lineUserHash) {
    return db.prepare(`
      SELECT ticker, amount, updated_at AS updatedAt
      FROM line_holdings
      WHERE line_user_hash = ? AND amount > 0
      ORDER BY amount DESC, ticker ASC
    `).all(lineUserHash).map((row) => ({ ...row, amount: Number(row.amount || 0) }));
  }

  function userIdByLineHash(lineUserHash) {
    return db.prepare("SELECT id FROM users WHERE line_user_hash = ?").get(lineUserHash)?.id || null;
  }

  function adjustLineHolding(lineUserHash, ticker, delta, now = new Date().toISOString()) {
    const normalizedTicker = String(ticker || "").trim().toUpperCase().slice(0, 12);
    if (!normalizedTicker || !Number(delta)) return;
    db.prepare(`
      INSERT INTO line_holdings (line_user_hash, user_id, ticker, amount, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(line_user_hash, ticker) DO UPDATE SET
        user_id = COALESCE(line_holdings.user_id, excluded.user_id),
        amount = MAX(0, line_holdings.amount + excluded.amount),
        updated_at = excluded.updated_at
    `).run(lineUserHash, userIdByLineHash(lineUserHash), normalizedTicker, Math.round(Number(delta)), now);
    db.prepare("DELETE FROM line_holdings WHERE line_user_hash = ? AND ticker = ? AND amount <= 0")
      .run(lineUserHash, normalizedTicker);
  }

  function lineEntriesByHash(lineUserHash, monthKey = taipeiMonthKey(), limit = 8) {
    const range = taipeiMonthRange(monthKey);
    return db.prepare(`
      SELECT * FROM line_ledger_entries
      WHERE line_user_hash = ? AND occurred_at >= ? AND occurred_at < ?
      ORDER BY occurred_at DESC, created_at DESC
      LIMIT ?
    `).all(lineUserHash, range.start, range.end, Math.max(1, Math.min(20, Number(limit) || 8))).map(publicLineEntry);
  }

  function runLineCommandOnce({ lineUserHash, sourceMessageId, commandType, action }) {
    const messageId = String(sourceMessageId || "").slice(0, 80);
    if (!messageId) return action();
    const existing = db.prepare(`
      SELECT result_cipher FROM line_command_receipts
      WHERE line_user_hash = ? AND source_message_id = ?
    `).get(lineUserHash, messageId);
    if (existing) return { ...decrypt(existing.result_cipher), duplicate: true };

    db.exec("BEGIN IMMEDIATE");
    try {
      const repeated = db.prepare(`
        SELECT result_cipher FROM line_command_receipts
        WHERE line_user_hash = ? AND source_message_id = ?
      `).get(lineUserHash, messageId);
      if (repeated) {
        db.exec("COMMIT");
        return { ...decrypt(repeated.result_cipher), duplicate: true };
      }
      const result = action();
      db.prepare(`
        INSERT INTO line_command_receipts (id, line_user_hash, source_message_id, command_type, created_at, result_cipher)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(crypto.randomUUID(), lineUserHash, messageId, commandType, new Date().toISOString(), encrypt(result));
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  function pendingLineInputByHash(lineUserHash) {
    const now = new Date().toISOString();
    db.prepare("DELETE FROM line_pending_inputs WHERE line_user_hash = ? AND expires_at <= ?").run(lineUserHash, now);
    const row = db.prepare("SELECT * FROM line_pending_inputs WHERE line_user_hash = ?").get(lineUserHash);
    return row ? {
      type: row.input_type,
      label: row.label,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      payload: row.payload_cipher ? decrypt(row.payload_cipher) : null
    } : null;
  }

  function linePendingInput(lineUserId) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    return pendingLineInputByHash(accessHash(`line:${lineUserId}`));
  }

  function lineSourceMessageHandled({ lineUserId, sourceMessageId }) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    const messageId = String(sourceMessageId || "").slice(0, 80);
    if (!messageId) return false;
    const lineUserHash = accessHash(`line:${lineUserId}`);
    return Boolean(
      db.prepare("SELECT 1 FROM line_command_receipts WHERE line_user_hash = ? AND source_message_id = ?").get(lineUserHash, messageId)
      || db.prepare("SELECT 1 FROM line_ledger_entries WHERE line_user_hash = ? AND source_message_id = ?").get(lineUserHash, messageId)
    );
  }

  function startLinePendingInput({ lineUserId, type, label, sourceMessageId, payload = null }) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    const normalizedType = String(type || "").trim().slice(0, 40);
    const normalizedLabel = String(label || "目前項目").trim().slice(0, 80);
    if (!normalizedType) throw new Error("待輸入類型不正確");
    const lineUserHash = accessHash(`line:${lineUserId}`);
    return runLineCommandOnce({
      lineUserHash,
      sourceMessageId,
      commandType: `start_pending_${normalizedType}`,
      action: () => {
        const previous = pendingLineInputByHash(lineUserHash);
        const canceled = previous ? {
          type: previous.type,
          label: previous.label,
          createdAt: previous.createdAt,
          expiresAt: previous.expiresAt
        } : null;
        db.prepare("DELETE FROM line_undo_targets WHERE line_user_hash = ?").run(lineUserHash);
        const now = new Date();
        const expiresAt = new Date(now.getTime() + linePendingInputMinutes * 60000).toISOString();
        const payloadCipher = payload === null || payload === undefined ? null : encrypt(payload);
        db.prepare(`
          INSERT INTO line_pending_inputs (line_user_hash, input_type, label, created_at, updated_at, expires_at, payload_cipher)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(line_user_hash) DO UPDATE SET
            input_type = excluded.input_type,
            label = excluded.label,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at,
            expires_at = excluded.expires_at,
            payload_cipher = excluded.payload_cipher
        `).run(lineUserHash, normalizedType, normalizedLabel, now.toISOString(), now.toISOString(), expiresAt, payloadCipher);
        return {
          pending: { type: normalizedType, label: normalizedLabel, expiresAt },
          canceled
        };
      }
    });
  }

  function clearLinePendingInput({ lineUserId }) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    const lineUserHash = accessHash(`line:${lineUserId}`);
    const pending = pendingLineInputByHash(lineUserHash);
    if (pending) db.prepare("DELETE FROM line_pending_inputs WHERE line_user_hash = ?").run(lineUserHash);
    return pending;
  }

  function lineVoicePreference(lineUserId) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    const lineUserHash = accessHash(`line:${lineUserId}`);
    const row = db.prepare(`
      SELECT enabled, consent_version, enabled_at, disabled_at, updated_at
      FROM line_voice_preferences WHERE line_user_hash = ?
    `).get(lineUserHash);
    return row ? {
      enabled: row.enabled === 1,
      consentVersion: row.consent_version || null,
      enabledAt: row.enabled_at || null,
      disabledAt: row.disabled_at || null,
      updatedAt: row.updated_at
    } : {
      enabled: false,
      consentVersion: null,
      enabledAt: null,
      disabledAt: null,
      updatedAt: null
    };
  }

  function enableLineVoice({ lineUserId, consentVersion, sourceMessageId }) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    const version = String(consentVersion || "").trim().slice(0, 40);
    if (!version) throw new Error("語音同意版本不正確");
    const lineUserHash = accessHash(`line:${lineUserId}`);
    return runLineCommandOnce({
      lineUserHash,
      sourceMessageId,
      commandType: "enable_line_voice",
      action: () => {
        const now = new Date().toISOString();
        db.prepare(`
          INSERT INTO line_voice_preferences (
            line_user_hash, enabled, consent_version, enabled_at, disabled_at, updated_at
          ) VALUES (?, 1, ?, ?, NULL, ?)
          ON CONFLICT(line_user_hash) DO UPDATE SET
            enabled = 1,
            consent_version = excluded.consent_version,
            enabled_at = excluded.enabled_at,
            disabled_at = NULL,
            updated_at = excluded.updated_at
        `).run(lineUserHash, version, now, now);
        db.prepare(`
          DELETE FROM line_pending_inputs
          WHERE line_user_hash = ? AND input_type IN ('voice_confirmation', 'voice_pilot', 'voice_consent')
        `).run(lineUserHash);
        return { kind: "enabled", consentVersion: version, enabledAt: now };
      }
    });
  }

  function disableLineVoice({ lineUserId, sourceMessageId }) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    const lineUserHash = accessHash(`line:${lineUserId}`);
    return runLineCommandOnce({
      lineUserHash,
      sourceMessageId,
      commandType: "disable_line_voice",
      action: () => {
        const now = new Date().toISOString();
        db.prepare(`
          INSERT INTO line_voice_preferences (
            line_user_hash, enabled, consent_version, enabled_at, disabled_at, updated_at
          ) VALUES (?, 0, NULL, NULL, ?, ?)
          ON CONFLICT(line_user_hash) DO UPDATE SET
            enabled = 0,
            consent_version = NULL,
            disabled_at = excluded.disabled_at,
            updated_at = excluded.updated_at
        `).run(lineUserHash, now, now);
        db.prepare(`
          DELETE FROM line_pending_inputs
          WHERE line_user_hash = ? AND input_type IN ('voice_confirmation', 'voice_pilot', 'voice_consent')
        `).run(lineUserHash);
        return { kind: "disabled", disabledAt: now };
      }
    });
  }

  function consumeLineVoiceDailyAttempt({ lineUserId, dailyLimit, now = new Date() }) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    const limit = Math.max(1, Math.min(100, Math.round(Number(dailyLimit) || 30)));
    const lineUserHash = accessHash(`line:${lineUserId}`);
    const usageDate = taipeiDateKey(now);
    return immediateTransaction(() => {
      const current = db.prepare(`
        SELECT attempts FROM line_voice_daily_usage
        WHERE line_user_hash = ? AND usage_date = ?
      `).get(lineUserHash, usageDate);
      const attempts = Number(current?.attempts || 0);
      if (attempts >= limit) return { allowed: false, attempts, remaining: 0, limit, usageDate };
      const nextAttempts = attempts + 1;
      const updatedAt = new Date(now).toISOString();
      db.prepare(`
        INSERT INTO line_voice_daily_usage (line_user_hash, usage_date, attempts, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(line_user_hash, usage_date) DO UPDATE SET
          attempts = excluded.attempts,
          updated_at = excluded.updated_at
      `).run(lineUserHash, usageDate, nextAttempts, updatedAt);
      return { allowed: true, attempts: nextAttempts, remaining: limit - nextAttempts, limit, usageDate };
    });
  }

  function markLineUndoTarget({ lineUserId, entries = [] }) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    const normalized = (Array.isArray(entries) ? entries : [entries]).filter((entry) => entry?.id);
    const lineUserHash = accessHash(`line:${lineUserId}`);
    if (!normalized.length) {
      db.prepare("DELETE FROM line_undo_targets WHERE line_user_hash = ?").run(lineUserHash);
      return null;
    }
    const now = new Date();
    const expiresAt = new Date(now.getTime() + lineUndoMinutes * 60000).toISOString();
    const first = normalized[0];
    const label = normalized.length > 1
      ? `${normalized.length} 筆記帳`
      : String(first.ticker || first.note || first.category || first.type || "剛才的記帳").slice(0, 80);
    db.prepare(`
      INSERT INTO line_undo_targets (line_user_hash, entry_ids, label, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(line_user_hash) DO UPDATE SET
        entry_ids = excluded.entry_ids,
        label = excluded.label,
        created_at = excluded.created_at,
        expires_at = excluded.expires_at
    `).run(lineUserHash, JSON.stringify(normalized.map((entry) => entry.id)), label, now.toISOString(), expiresAt);
    return { label, expiresAt };
  }

  function cancelCurrentLineInput({ lineUserId, sourceMessageId }) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    const lineUserHash = accessHash(`line:${lineUserId}`);
    return runLineCommandOnce({
      lineUserHash,
      sourceMessageId,
      commandType: "cancel_current",
      action: () => {
        const pending = pendingLineInputByHash(lineUserHash);
        if (pending) {
          db.prepare("DELETE FROM line_pending_inputs WHERE line_user_hash = ?").run(lineUserHash);
          return { kind: "pending", label: pending.label };
        }
        const now = new Date().toISOString();
        db.prepare("DELETE FROM line_undo_targets WHERE line_user_hash = ? AND expires_at <= ?").run(lineUserHash, now);
        const target = db.prepare("SELECT * FROM line_undo_targets WHERE line_user_hash = ?").get(lineUserHash);
        if (!target) return { kind: "none" };
        db.prepare("DELETE FROM line_undo_targets WHERE line_user_hash = ?").run(lineUserHash);
        let entryIds = [];
        try {
          entryIds = JSON.parse(target.entry_ids);
        } catch {
          entryIds = [];
        }
        const entries = entryIds
          .map((entryId) => deleteLineLedgerEntryByHash({ lineUserHash, entryId }))
          .filter(Boolean);
        if (!entries.length) return { kind: "none" };
        return {
          kind: "entry",
          label: target.label,
          entry: entries[0],
          entries
        };
      }
    });
  }

  function ledgerMonthSummary(lineUserHash, monthKey) {
    const range = taipeiMonthRange(monthKey);
    const totals = db.prepare(`
      SELECT entry_type AS type, SUM(amount) AS total, COUNT(*) AS count
      FROM line_ledger_entries
      WHERE line_user_hash = ? AND occurred_at >= ? AND occurred_at < ?
      GROUP BY entry_type
    `).all(lineUserHash, range.start, range.end);
    const summary = {
      month: range.monthKey, source: "ledger", hasData: totals.length > 0,
      income: null, expense: null, investment: null, investmentIncome: null, remaining: null,
      counts: { income: 0, expense: 0, investment: 0, investment_income: 0 }
    };
    if (!summary.hasData) return summary;
    summary.income = summary.expense = summary.investment = summary.investmentIncome = 0;
    for (const row of totals) {
      const field = row.type === "investment_income" ? "investmentIncome" : row.type;
      summary[field] = Number(row.total);
      summary.counts[row.type] = Number(row.count);
    }
    summary.remaining = summary.income + summary.investmentIncome - summary.expense - summary.investment;
    return summary;
  }

  function lineSummaryByHash(lineUserHash, monthKey = taipeiMonthKey()) {
    const range = taipeiMonthRange(monthKey);
    const rows = db.prepare(`
      SELECT entry_type AS type, COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count, COUNT(checked_at) AS verified
      FROM line_ledger_entries
      WHERE line_user_hash = ? AND occurred_at >= ? AND occurred_at < ?
      GROUP BY entry_type
    `).all(lineUserHash, range.start, range.end);
    const summary = {
      month: range.monthKey,
      checkedCount: rows.reduce((n,row)=>n+Number(row.verified),0),
      income: 0,
      expense: 0,
      investment: 0,
      investmentIncome: 0,
      counts: { income: 0, expense: 0, investment: 0, investment_income: 0 }
    };
    rows.forEach((row) => {
      if (row.type === "income") summary.income = Number(row.total || 0);
      if (row.type === "expense") summary.expense = Number(row.total || 0);
      if (row.type === "investment") summary.investment = Number(row.total || 0);
      if (row.type === "investment_income") summary.investmentIncome = Number(row.total || 0);
      if (summary.counts[row.type] !== undefined) summary.counts[row.type] = Number(row.count || 0);
    });
    summary.expenseCategories = db.prepare(`
      SELECT CASE WHEN category = '餐飲' THEN '伙食' ELSE COALESCE(category, '其他支出') END AS category,
        COALESCE(SUM(amount), 0) AS amount, COUNT(*) AS count
      FROM line_ledger_entries
      WHERE line_user_hash = ? AND entry_type = 'expense' AND occurred_at >= ? AND occurred_at < ?
      GROUP BY CASE WHEN category = '餐飲' THEN '伙食' ELSE COALESCE(category, '其他支出') END
      ORDER BY amount DESC, category ASC
    `).all(lineUserHash, range.start, range.end).map((row) => ({
      category: row.category,
      amount: Number(row.amount || 0),
      count: Number(row.count || 0)
    }));
    summary.incomeCategories = db.prepare(`
      SELECT CASE
        WHEN category IN ('固定收入', '月薪', '薪水') THEN '本薪'
        WHEN category IS NULL OR category = '' OR category = '收入' THEN '其他收入'
        ELSE category
      END AS category, COALESCE(SUM(amount), 0) AS amount, COUNT(*) AS count
      FROM line_ledger_entries
      WHERE line_user_hash = ? AND entry_type = 'income' AND occurred_at >= ? AND occurred_at < ?
      GROUP BY CASE
        WHEN category IN ('固定收入', '月薪', '薪水') THEN '本薪'
        WHEN category IS NULL OR category = '' OR category = '收入' THEN '其他收入'
        ELSE category
      END
      ORDER BY amount DESC, category ASC
    `).all(lineUserHash, range.start, range.end).map((row) => ({
      category: row.category,
      amount: Number(row.amount || 0),
      count: Number(row.count || 0)
    }));
    const investmentCounts = db.prepare(`
      SELECT ticker, COUNT(*) AS count, MAX(occurred_at) AS lastOccurredAt
      FROM line_ledger_entries
      WHERE line_user_hash = ? AND entry_type = 'investment' AND ticker IS NOT NULL AND ticker <> ''
      GROUP BY ticker
    `).all(lineUserHash);
    const countByTicker = new Map(investmentCounts.map((row) => [row.ticker, row]));
    summary.etfPositions = lineHoldingsByHash(lineUserHash).map((holding) => ({
      ticker: holding.ticker,
      amount: holding.amount,
      count: Number(countByTicker.get(holding.ticker)?.count || 0),
      lastOccurredAt: countByTicker.get(holding.ticker)?.lastOccurredAt || holding.updatedAt
    }));
    summary.profile = lineProfileByHash(lineUserHash);
    const settings = db.prepare("SELECT payload_cipher, updated_at FROM line_financial_settings WHERE line_user_hash = ?").get(lineUserHash);
    summary.financialSettings = settings ? { ...decrypt(settings.payload_cipher), updatedAt: settings.updated_at } : null;
    summary.holdings = summary.etfPositions.map((position) => ({ ticker: position.ticker, amount: position.amount }));
    summary.recentEntries = lineEntriesByHash(lineUserHash, range.monthKey, 8);
    summary.remaining = summary.income + summary.investmentIncome - summary.expense - summary.investment;
    summary.source = "ledger";
    summary.hasData = Object.values(summary.counts).some((count) => count > 0);
    const year = Number(range.monthKey.slice(0, 4));
    summary.monthlySummaries = Object.fromEntries(Array.from({ length: 12 }, (_, index) => {
      const key = `${year}-${String(index + 1).padStart(2, "0")}`;
      return [key, ledgerMonthSummary(lineUserHash, key)];
    }));
    const month = Number(range.monthKey.slice(5, 7));
    const previousKey = month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
    summary.previousMonthSummary = ledgerMonthSummary(lineUserHash, previousKey);
    return summary;
  }

  function listEntitlements(reportId) {
    return db.prepare("SELECT entitlement FROM report_entitlements WHERE report_id = ? ORDER BY granted_at")
      .all(reportId)
      .map((row) => row.entitlement);
  }

  function assertReportAccess(reportId, code) {
    const row = db.prepare("SELECT * FROM reports WHERE id = ?").get(reportId);
    if (!row || !safeEqual(row.access_hash, accessHash(code)) || new Date(row.expires_at) < new Date()) {
      const error = new Error("找不到報告或存取碼不正確");
      error.statusCode = 404;
      throw error;
    }
    return row;
  }

  function assertUserReport(reportId, userId) {
    const row = db.prepare("SELECT * FROM reports WHERE id = ? AND user_id = ?").get(reportId, userId);
    if (!row || new Date(row.expires_at) < new Date()) {
      const error = new Error("找不到這個會員的報告");
      error.statusCode = 404;
      throw error;
    }
    return row;
  }

  function publicUser(row) {
    if (!row) return null;
    return {
      id: row.id,
      access: memberAccess(row.id),
      onboardingCompleted: Boolean(row.onboarding_completed_at),
      onboardingCompletedAt: row.onboarding_completed_at || null,
      createdAt: row.created_at,
      lastLoginAt: row.last_login_at || null
    };
  }

  function linkExistingLineData(userId, lineUserHash) {
    db.prepare("UPDATE line_ledger_entries SET user_id = ? WHERE line_user_hash = ? AND user_id IS NULL").run(userId, lineUserHash);
    db.prepare("UPDATE line_profiles SET user_id = ? WHERE line_user_hash = ? AND user_id IS NULL").run(userId, lineUserHash);
    db.prepare("UPDATE line_holdings SET user_id = ? WHERE line_user_hash = ? AND user_id IS NULL").run(userId, lineUserHash);
    db.prepare(`
      UPDATE reports SET user_id = ?
      WHERE user_id IS NULL AND id IN (
        SELECT report_id FROM line_report_bindings WHERE line_user_hash = ? AND bound_at IS NOT NULL
      )
    `).run(userId, lineUserHash);
    const boundAt = db.prepare(`
      SELECT MAX(bound_at) AS boundAt FROM line_report_bindings
      WHERE line_user_hash = ? AND bound_at IS NOT NULL
    `).get(lineUserHash)?.boundAt;
    if (boundAt) {
      db.prepare(`
        UPDATE users SET onboarding_completed_at = COALESCE(onboarding_completed_at, ?)
        WHERE id = ?
      `).run(boundAt, userId);
    }
  }

  function findOrCreateUserByLineId(lineUserId) {
    const lineUserHash = accessHash(`line:${lineUserId}`);
    const now = new Date().toISOString();
    let row = db.prepare("SELECT * FROM users WHERE line_user_hash = ?").get(lineUserHash);
    if (!row) {
      const id = crypto.randomUUID();
      db.prepare(`
        INSERT INTO users (id, line_user_hash, onboarding_completed_at, created_at, last_login_at)
        VALUES (?, ?, NULL, ?, ?)
      `).run(id, lineUserHash, now, now);
      row = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
    } else {
      db.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(now, row.id);
    }
    linkExistingLineData(row.id, lineUserHash);
    migrateMemberAccess();
    return publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(row.id));
  }

  function createAuthChallenge({ state, nonce, codeVerifier, browserBinding, returnTo = "inputView" }) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(browserBinding || "")) throw new Error("Missing OAuth browser binding");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 10 * 60000).toISOString();
    db.prepare(`
      INSERT INTO auth_challenges (state_hash, payload_cipher, created_at, expires_at)
      VALUES (?, ?, ?, ?)
    `).run(
      accessHash(`oauth-state:${state}`),
      encrypt({ nonce, codeVerifier, browserBindingHash: accessHash(`oauth-browser:${browserBinding}`), returnTo: String(returnTo || "inputView").slice(0, 80) }),
      now.toISOString(),
      expiresAt
    );
    return { expiresAt };
  }

  function consumeAuthChallenge(state, browserBinding) {
    const reject = () => {
      const error = new Error("LINE Login 驗證已過期，請重新登入");
      error.statusCode = 401;
      throw error;
    };
    if (!/^[A-Za-z0-9_-]{32}$/.test(state || "") || !/^[A-Za-z0-9_-]{43}$/.test(browserBinding || "")) reject();
    return immediateTransaction(() => {
      const stateHash = accessHash(`oauth-state:${state}`);
      const row = db.prepare("SELECT * FROM auth_challenges WHERE state_hash = ?").get(stateHash);
      if (!row || new Date(row.expires_at) <= new Date()) reject();
      const { browserBindingHash, ...challenge } = decrypt(row.payload_cipher);
      if (!browserBindingHash || !safeEqual(browserBindingHash, accessHash(`oauth-browser:${browserBinding}`))) reject();
      // Only the initiating browser may consume this one-time transaction.
      db.prepare("DELETE FROM auth_challenges WHERE state_hash = ?").run(stateHash);
      return challenge;
    });
  }

  function createUserSession(userId, userAgent = "") {
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
    if (!user) {
      const error = new Error("找不到會員");
      error.statusCode = 404;
      throw error;
    }
    const token = crypto.randomBytes(32).toString("base64url");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + authSessionDays * 86400000);
    db.prepare(`
      INSERT INTO user_sessions (
        id, user_id, token_hash, created_at, expires_at, last_seen_at, revoked_at, user_agent_hash
      ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)
    `).run(
      crypto.randomUUID(),
      userId,
      accessHash(`session:${token}`),
      now.toISOString(),
      expiresAt.toISOString(),
      now.toISOString(),
      userAgent ? crypto.createHash("sha256").update(String(userAgent).slice(0, 500)).digest("hex") : null
    );
    return { token, expiresAt: expiresAt.toISOString(), maxAgeSeconds: authSessionDays * 86400 };
  }

  function authenticatedUser(token, { touch = true } = {}) {
    if (String(token || "").length < 32) return null;
    const row = db.prepare(`
      SELECT session.id AS session_id, session.expires_at AS session_expires_at,
        session.last_seen_at AS session_last_seen_at, user.*
      FROM user_sessions session
      JOIN users user ON user.id = session.user_id
      WHERE session.token_hash = ? AND session.revoked_at IS NULL AND session.expires_at > ?
    `).get(accessHash(`session:${token}`), new Date().toISOString());
    if (!row) return null;
    if (touch) {
      const now = new Date();
      const lastSeen = new Date(row.session_last_seen_at).getTime();
      if (!Number.isFinite(lastSeen) || now.getTime() - lastSeen > 15 * 60000) {
        const expiresAt = new Date(now.getTime() + authSessionDays * 86400000).toISOString();
        db.prepare("UPDATE user_sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?")
          .run(now.toISOString(), expiresAt, row.session_id);
        row.session_expires_at = expiresAt;
      }
    }
    return {
      sessionId: row.session_id,
      sessionExpiresAt: row.session_expires_at,
      user: publicUser(row)
    };
  }

  function revokeUserSession(sessionId, userId) {
    return db.prepare(`
      UPDATE user_sessions SET revoked_at = ?
      WHERE id = ? AND user_id = ? AND revoked_at IS NULL
    `).run(new Date().toISOString(), sessionId, userId).changes > 0;
  }

  function revokeAllUserSessions(userId) {
    return db.prepare(`
      UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL
    `).run(new Date().toISOString(), userId).changes;
  }

  function memberLineUserHash(userId) {
    const row = db.prepare("SELECT line_user_hash FROM users WHERE id = ?").get(userId);
    if (!row) {
      const error = new Error("登入已失效");
      error.statusCode = 401;
      throw error;
    }
    return row.line_user_hash;
  }

  function latestReportForUser(userId) {
    const row = db.prepare(`
      SELECT * FROM reports WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC LIMIT 1
    `).get(userId, new Date().toISOString());
    return row ? reportForMember(row) : null;
  }

  function userBootstrap(userId, monthKey = taipeiMonthKey()) {
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
    if (!row) return null;
    const lineUserHash = row.line_user_hash;
    return {
      user: publicUser(row),
      report: latestReportForUser(userId),
      cashflow: {
        linked: true,
        linkedAt: row.created_at,
        ...lineSummaryByHash(lineUserHash, monthKey),
        entries: lineEntriesByHash(lineUserHash, monthKey, 20)
      }
    };
  }

  function completeUserOnboarding(userId, reportId) {
    const report = db.prepare("SELECT id FROM reports WHERE id = ? AND user_id = ?").get(reportId, userId);
    if (!report) {
      const error = new Error("找不到這個會員的健檢報告");
      error.statusCode = 404;
      throw error;
    }
    const completedAt = new Date().toISOString();
    db.prepare("UPDATE users SET onboarding_completed_at = ? WHERE id = ?").run(completedAt, userId);
    return publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(userId));
  }

  function lineCashflowForUser(userId, monthKey = taipeiMonthKey(), limit = 20) {
    const user = db.prepare("SELECT created_at, line_user_hash FROM users WHERE id = ?").get(userId);
    if (!user) return null;
    return {
      linked: true,
      linkedAt: user.created_at,
      ...lineSummaryByHash(user.line_user_hash, monthKey),
      entries: lineEntriesByHash(user.line_user_hash, monthKey, limit)
    };
  }

  function deleteUserAccount(userId) {
    const row = db.prepare("SELECT line_user_hash FROM users WHERE id = ?").get(userId);
    if (!row) return false;
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("DELETE FROM reports WHERE user_id = ?").run(userId);
      db.prepare("DELETE FROM line_ledger_entries WHERE line_user_hash = ?").run(row.line_user_hash);
      db.prepare("DELETE FROM line_holdings WHERE line_user_hash = ?").run(row.line_user_hash);
      db.prepare("DELETE FROM line_profiles WHERE line_user_hash = ?").run(row.line_user_hash);
      db.prepare("DELETE FROM line_financial_settings WHERE line_user_hash = ?").run(row.line_user_hash);
      db.prepare("DELETE FROM line_image_preferences WHERE line_user_hash = ?").run(row.line_user_hash);
      db.prepare("DELETE FROM line_image_attempts WHERE line_user_hash = ?").run(row.line_user_hash);
      db.prepare("DELETE FROM line_command_receipts WHERE line_user_hash = ?").run(row.line_user_hash);
      db.prepare("DELETE FROM line_pending_inputs WHERE line_user_hash = ?").run(row.line_user_hash);
      db.prepare("DELETE FROM line_voice_preferences WHERE line_user_hash = ?").run(row.line_user_hash);
      db.prepare("DELETE FROM line_voice_daily_usage WHERE line_user_hash = ?").run(row.line_user_hash);
      db.prepare("DELETE FROM line_undo_targets WHERE line_user_hash = ?").run(row.line_user_hash);
      db.prepare("DELETE FROM line_report_bindings WHERE line_user_hash = ?").run(row.line_user_hash);
      db.prepare("DELETE FROM user_sessions WHERE user_id = ?").run(userId);
      db.prepare("DELETE FROM users WHERE id = ?").run(userId);
      db.exec("COMMIT");
      return true;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  function publicOrder(row) {
    if (!row) return null;
    return {
      id: row.id,
      reportId: row.report_id,
      productType: row.product_type,
      amount: row.amount,
      currency: row.currency,
      provider: row.provider,
      status: row.status,
      providerTradeNo: row.provider_trade_no,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      paidAt: row.paid_at,
      failedAt: row.failed_at,
      failureReason: row.failure_reason,
      entitlements: listEntitlements(row.report_id)
    };
  }

  function addEvent({ anonymousId, reportId = null, eventType, metadata = {} }) {
    const allowedEvents = [
      "page_opened",
      "quiz_started",
      "report_generated",
      "report_reopened",
      "cta_clicked",
      "line_binding_code_created",
      "line_report_bound",
      "payment_checkout_started",
      "payment_paid",
      "payment_failed"
    ];
    if (!allowedEvents.includes(eventType)) throw new Error("事件類型不正確");
    insertEvent.run(
      crypto.randomUUID(),
      String(anonymousId || "anonymous").slice(0, 80),
      reportId,
      String(eventType).slice(0, 60),
      new Date().toISOString(),
      encrypt(metadata)
    );
  }

  function createReport(body, { userId = null } = {}) {
    purgeExpired();
    validateSubmission(body);
    const now = new Date();
    const expires = new Date(now.getTime() + retentionDays * 86400000);
    const id = crypto.randomUUID();
    const accessCode = crypto.randomBytes(9).toString("base64url");
    const anonymousId = String(body.anonymousId || crypto.randomUUID()).slice(0, 80);
    const channel = ["none", "line", "form", "email"].includes(body.contact?.channel) ? body.contact.channel : "none";
    const contact = String(body.contact?.value || "").trim().slice(0, 200);
    const status = String(body.report?.stockSafety?.level || body.report?.status || "generated").slice(0, 40);
    insertReport.run(
      id,
      userId,
      anonymousId,
      accessHash(accessCode),
      body.checkType,
      status,
      inputVersion,
      reportVersion,
      body.consent.acceptedAt,
      now.toISOString(),
      now.toISOString(),
      expires.toISOString(),
      channel,
      contact ? encrypt({ value: contact }) : null,
      encrypt(body)
    );
    addEvent({ anonymousId, reportId: id, eventType: "report_generated", metadata: { checkType: body.checkType, channel } });
    return { id, accessCode, anonymousId, createdAt: now.toISOString(), expiresAt: expires.toISOString(), inputVersion, reportVersion, entitlements: userId && memberAccess(userId).fullReport ? ["full_report"] : [] };
  }

  function getReport(id, code) {
    const row = db.prepare("SELECT * FROM reports WHERE id = ?").get(id);
    if (!row || !safeEqual(row.access_hash, accessHash(code))) return null;
    if (new Date(row.expires_at) < new Date()) return null;
    addEvent({ anonymousId: row.anonymous_id, reportId: id, eventType: "report_reopened" });
    return reportForMember(row);
  }

  function getReportForUser(id, userId) {
    const row = db.prepare("SELECT * FROM reports WHERE id = ? AND user_id = ?").get(id, userId);
    if (!row || new Date(row.expires_at) < new Date()) return null;
    addEvent({ anonymousId: row.anonymous_id, reportId: id, eventType: "report_reopened" });
    return reportForMember(row);
  }

  function deleteReport(id, code) {
    const row = db.prepare("SELECT anonymous_id, access_hash FROM reports WHERE id = ?").get(id);
    if (!row || !safeEqual(row.access_hash, accessHash(code))) return false;
    db.prepare("DELETE FROM reports WHERE id = ?").run(id);
    return true;
  }

  function deleteReportForUser(id, userId) {
    return db.prepare("DELETE FROM reports WHERE id = ? AND user_id = ?").run(id, userId).changes > 0;
  }

  function listReports(adminKey, limit = 100) {
    assertAdmin(adminKey);
    purgeExpired();
    return db.prepare(`
      SELECT id, anonymous_id AS anonymousId, check_type AS checkType, report_status AS status,
        consent_at AS consentAt, created_at AS createdAt, expires_at AS expiresAt,
        contact_channel AS contactChannel, followup_status AS followupStatus
      FROM reports ORDER BY created_at DESC LIMIT ?
    `).all(Math.max(1, Math.min(500, Number(limit) || 100)));
  }

  function getAdminReport(adminKey, id) {
    assertAdmin(adminKey);
    const row = db.prepare("SELECT * FROM reports WHERE id = ?").get(id);
    if (!row) return null;
    return {
      ...publicReport(row, listEntitlements(id)),
      contact: row.contact_cipher ? decrypt(row.contact_cipher) : null,
      followupStatus: row.followup_status
    };
  }

  function setFollowupStatus(adminKey, id, status) {
    assertAdmin(adminKey);
    const allowed = ["new", "contacted", "converted", "closed"];
    if (!allowed.includes(status)) throw new Error("追蹤狀態不正確");
    return db.prepare("UPDATE reports SET followup_status = ?, updated_at = ? WHERE id = ?")
      .run(status, new Date().toISOString(), id).changes > 0;
  }

  function analytics(adminKey) {
    assertAdmin(adminKey);
    const eventCounts = db.prepare("SELECT event_type AS eventType, COUNT(*) AS count FROM events GROUP BY event_type").all();
    const reportCounts = db.prepare("SELECT check_type AS checkType, COUNT(*) AS count FROM reports GROUP BY check_type").all();
    const conversions = db.prepare("SELECT followup_status AS status, COUNT(*) AS count FROM reports GROUP BY followup_status").all();
    return { eventCounts, reportCounts, conversions };
  }

  let transactionSerial = 0;
  function immediateTransaction(action) {
    const name = 'cashflow_' + (++transactionSerial);
    db.exec('SAVEPOINT ' + name);
    try {
      const result = action();
      db.exec('RELEASE ' + name);
      return result;
    } catch (error) {
      db.exec('ROLLBACK TO ' + name);
      db.exec('RELEASE ' + name);
      throw error;
    }
  }

  function normalizeLineProfile(profile = {}, current = {}) {
    const result = { ...current };
    const fields = ["monthlyIncome", "fixedExpense", "insuranceExpense", "loanExpense"];
    fields.forEach((field) => {
      if (!Object.prototype.hasOwnProperty.call(profile, field)) return;
      const value = Math.round(Number(profile[field]));
      if (!Number.isFinite(value) || value < 0 || value > 1000000000) throw new Error(`${field} 金額格式不正確`);
      result[field] = value;
    });
    return result;
  }

  function updateLineProfileByHash(lineUserHash, profile = {}) {
    const merged = normalizeLineProfile(profile, lineProfileByHash(lineUserHash));
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO line_profiles (
        line_user_hash, user_id, monthly_income, fixed_expense, insurance_expense, loan_expense, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(line_user_hash) DO UPDATE SET
        user_id = COALESCE(line_profiles.user_id, excluded.user_id),
        monthly_income = excluded.monthly_income,
        fixed_expense = excluded.fixed_expense,
        insurance_expense = excluded.insurance_expense,
        loan_expense = excluded.loan_expense,
        updated_at = excluded.updated_at
    `).run(
      lineUserHash,
      userIdByLineHash(lineUserHash),
      merged.monthlyIncome,
      merged.fixedExpense,
      merged.insuranceExpense,
      merged.loanExpense,
      now
    );
    const saved = db.prepare("SELECT payload_cipher FROM line_financial_settings WHERE line_user_hash = ?").get(lineUserHash);
    if (saved) {
      const settings = decrypt(saved.payload_cipher);
      for (const field of ["monthlyIncome", "fixedExpense", "insuranceExpense", "loanExpense"]) {
        if (!Object.prototype.hasOwnProperty.call(profile, field)) continue;
        settings.profile[field] = merged[field];
      }
      db.prepare("UPDATE line_financial_settings SET payload_cipher = ?, updated_at = ? WHERE line_user_hash = ?").run(encrypt(settings), now, lineUserHash);
    }
    return { ...merged, updatedAt: now };
  }

  function rebuildLineProfileByHash(lineUserHash) {
    const latestAmount = (type, categories) => {
      const placeholders = categories.map(() => "?").join(", ");
      const row = db.prepare(`
        SELECT amount
        FROM line_ledger_entries
        WHERE line_user_hash = ? AND entry_type = ? AND category IN (${placeholders})
        ORDER BY occurred_at DESC, created_at DESC
        LIMIT 1
      `).get(lineUserHash, type, ...categories);
      return Number(row?.amount || 0);
    };
    return updateLineProfileByHash(lineUserHash, {
      monthlyIncome: latestAmount("income", ["本薪", "固定收入"]),
      fixedExpense: latestAmount("expense", ["房租", "生活帳單", "固定支出"]),
      insuranceExpense: latestAmount("expense", ["保險"]),
      loanExpense: latestAmount("expense", ["貸款"])
    });
  }

  function replaceLineHoldingsByHash(lineUserHash, holdings = []) {
    if (!Array.isArray(holdings) || holdings.length > 100) throw new Error("ETF 部位格式不正確");
    const normalized = holdings.map((holding) => {
      const ticker = String(holding.ticker || "").trim().toUpperCase();
      const amount = Math.round(Number(holding.amount));
      if (!/^[A-Z0-9.-]{2,12}$/.test(ticker)) throw new Error("ETF 代碼格式不正確");
      if (!Number.isFinite(amount) || amount < 0 || amount > 1000000000) throw new Error(`${ticker} 部位金額格式不正確`);
      return { ticker, amount };
    });
    const merged = new Map();
    normalized.forEach(({ ticker, amount }) => merged.set(ticker, (merged.get(ticker) || 0) + amount));
    return immediateTransaction(() => {
      const now = new Date().toISOString();
      db.prepare("DELETE FROM line_holdings WHERE line_user_hash = ?").run(lineUserHash);
      const userId = userIdByLineHash(lineUserHash);
      const insert = db.prepare("INSERT INTO line_holdings (line_user_hash, user_id, ticker, amount, updated_at) VALUES (?, ?, ?, ?, ?)");
      for (const [ticker, amount] of merged.entries()) {
        if (amount > 0) insert.run(lineUserHash, userId, ticker, amount, now);
      }
      return lineHoldingsByHash(lineUserHash);
    });
  }

  function addLineLedgerEntryByHash({ lineUserHash, type, amount, category = null, ticker = null, note = "", source = {}, occurredAt = null, profilePatch = null }) {
    if (!lineLedgerTypes.includes(type)) throw new Error("記帳類型不正確");
    const numericAmount = Math.round(Number(amount));
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 1000000000) throw new Error("金額格式不正確");
    const now = new Date();
    const occurred = occurredAt ? new Date(occurredAt) : now;
    if (!Number.isFinite(occurred.getTime())) throw new Error("日期格式不正確");
    const sourceMessageId = source.messageId ? String(source.messageId).slice(0, 80) : null;
    const id = crypto.randomUUID();
    try {
      return immediateTransaction(() => {
        const normalizedTicker = ticker ? String(ticker).toUpperCase().slice(0, 12) : null;
        insertLineLedgerEntry.run(
          id,
          userIdByLineHash(lineUserHash),
          lineUserHash,
          type,
          numericAmount,
          "TWD",
          category ? String(category).slice(0, 60) : null,
          normalizedTicker,
          occurred.toISOString(),
          now.toISOString(),
          now.toISOString(),
          note ? encrypt({ value: String(note).slice(0, 300) }) : null,
          encrypt(source),
          sourceMessageId
        );
        if (type === "investment" && normalizedTicker) adjustLineHolding(lineUserHash, normalizedTicker, numericAmount, now.toISOString());
        if (profilePatch && Object.keys(profilePatch).length) updateLineProfileByHash(lineUserHash, profilePatch);
        return { id, type, amount: numericAmount, category, ticker: normalizedTicker, occurredAt: occurred.toISOString() };
      });
    } catch (error) {
      if (String(error.message || "").includes("UNIQUE")) {
        const duplicate = new Error("這筆 LINE 訊息已經記錄過");
        duplicate.statusCode = 409;
        throw duplicate;
      }
      throw error;
    }
  }

  function addLineLedgerEntry({ lineUserId, ...entry }) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    return addLineLedgerEntryByHash({ lineUserHash: accessHash(`line:${lineUserId}`), ...entry });
  }

  function lineLedgerSummary(lineUserId, monthKey = taipeiMonthKey()) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    const lineUserHash = accessHash(`line:${lineUserId}`);
    return lineSummaryByHash(lineUserHash, monthKey);
  }

  function lineLedgerEntries(lineUserId, monthKey = taipeiMonthKey(), limit = 8) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    return lineEntriesByHash(accessHash(`line:${lineUserId}`), monthKey, limit);
  }

  function lineDeleteCandidates({ lineUserId, query, dateKey = null, limit = 5 }) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    const normalizedQuery = String(query || "").trim().slice(0, 40);
    if (!normalizedQuery) return { query: "", dateKey: null, candidates: [], total: 0 };
    const normalizedDateKey = /^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || "")) ? String(dateKey) : null;
    const lineUserHash = accessHash(`line:${lineUserId}`);
    const recentStart = new Date(Date.now() - 90 * 86400000).toISOString();
    const rows = db.prepare(`
      SELECT * FROM line_ledger_entries
      WHERE line_user_hash = ? AND occurred_at >= ?
      ORDER BY occurred_at DESC, created_at DESC
      LIMIT 100
    `).all(lineUserHash, recentStart).map(publicLineEntry);
    const normalize = (value) => String(value || "")
      .toLowerCase()
      .replace(/[\s,，。.!！?？、的]/g, "");
    const needle = normalize(normalizedQuery);
    const entryDateKey = (entry) => new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date(entry.occurredAt));
    const typeLabel = { expense: "支出", income: "收入", investment: "投資買入", investment_income: "投資流入" };
    const matches = rows.filter((entry) => {
      if (normalizedDateKey && entryDateKey(entry) !== normalizedDateKey) return false;
      const categoryAlias = entry.category === "伙食" ? "伙食餐飲" : entry.category;
      const haystack = normalize([entry.note, categoryAlias, entry.ticker, typeLabel[entry.type]].filter(Boolean).join(" "));
      return Boolean(needle) && haystack.includes(needle);
    });
    return {
      query: normalizedQuery,
      dateKey: normalizedDateKey,
      candidates: matches.slice(0, Math.max(1, Math.min(5, Number(limit) || 5))),
      total: matches.length
    };
  }

  function updateLineLedgerEntryByHash({ lineUserHash, entryId, patch = {} }) {
    const row = db.prepare("SELECT * FROM line_ledger_entries WHERE id = ? AND line_user_hash = ?").get(entryId, lineUserHash);
    if (!row) return null;
    const type = patch.type === undefined ? row.entry_type : String(patch.type);
    if (!lineLedgerTypes.includes(type)) throw new Error("記帳類型不正確");
    const amount = patch.amount === undefined ? Number(row.amount) : Math.round(Number(patch.amount));
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000) throw new Error("金額格式不正確");
    const category = patch.category === undefined ? row.category : (patch.category ? String(patch.category).slice(0, 60) : null);
    const ticker = patch.ticker === undefined ? row.ticker : (patch.ticker ? String(patch.ticker).trim().toUpperCase().slice(0, 12) : null);
    const occurred = patch.occurredAt === undefined ? new Date(row.occurred_at) : new Date(patch.occurredAt);
    if (!Number.isFinite(occurred.getTime())) throw new Error("日期格式不正確");
    const noteCipher = patch.note === undefined
      ? row.note_cipher
      : (patch.note ? encrypt({ value: String(patch.note).slice(0, 300) }) : null);
    // updated_at is also the version shown by a pending LINE delete confirmation.
    // Two edits in the same millisecond must not share that version.
    const previousUpdate = Date.parse(row.updated_at || row.created_at);
    const now = new Date(Math.max(Date.now(), Number.isFinite(previousUpdate) ? previousUpdate + 1 : 0)).toISOString();
    if (row.entry_type === "investment" && row.ticker) adjustLineHolding(lineUserHash, row.ticker, -Number(row.amount), now);
    if (type === "investment" && ticker) adjustLineHolding(lineUserHash, ticker, amount, now);
    db.prepare(`
      UPDATE line_ledger_entries
      SET entry_type = ?, amount = ?, category = ?, ticker = ?, occurred_at = ?, updated_at = ?, checked_at = NULL, note_cipher = ?
      WHERE id = ? AND line_user_hash = ?
    `).run(type, amount, category, ticker, occurred.toISOString(), now, noteCipher, entryId, lineUserHash);
    rebuildLineProfileByHash(lineUserHash);
    return publicLineEntry(db.prepare("SELECT * FROM line_ledger_entries WHERE id = ?").get(entryId));
  }

  function deleteLineLedgerEntryByHash({ lineUserHash, entryId }) {
    const row = db.prepare("SELECT * FROM line_ledger_entries WHERE id = ? AND line_user_hash = ?").get(entryId, lineUserHash);
    if (!row) return null;
    if (row.entry_type === "investment" && row.ticker) adjustLineHolding(lineUserHash, row.ticker, -Number(row.amount));
    db.prepare("DELETE FROM line_ledger_entries WHERE id = ? AND line_user_hash = ?").run(entryId, lineUserHash);
    rebuildLineProfileByHash(lineUserHash);
    return publicLineEntry(row);
  }

  function indexedLineEntry(lineUserHash, index = 1, monthKey = taipeiMonthKey()) {
    const entries = lineEntriesByHash(lineUserHash, monthKey, 20);
    return entries[Math.max(0, Number(index || 1) - 1)] || null;
  }

  function updateIndexedLineLedgerEntry({ lineUserId, amount, index = 1, sourceMessageId }) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    const lineUserHash = accessHash(`line:${lineUserId}`);
    return runLineCommandOnce({
      lineUserHash,
      sourceMessageId,
      commandType: "update_indexed",
      action: () => {
        const entry = indexedLineEntry(lineUserHash, index);
        if (!entry) return { entry: null, index };
        return { entry: updateLineLedgerEntryByHash({ lineUserHash, entryId: entry.id, patch: { amount } }), index };
      }
    });
  }

  function deleteIndexedLineLedgerEntry({ lineUserId, index = 1, sourceMessageId }) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    const lineUserHash = accessHash(`line:${lineUserId}`);
    return runLineCommandOnce({
      lineUserHash,
      sourceMessageId,
      commandType: "delete_indexed",
      action: () => {
        const entry = indexedLineEntry(lineUserHash, index);
        if (!entry) return { entry: null, index };
        return { entry: deleteLineLedgerEntryByHash({ lineUserHash, entryId: entry.id }), index };
      }
    });
  }

  function updateLastLineLedgerEntry(options) {
    return updateIndexedLineLedgerEntry({ ...options, index: 1 });
  }

  function deleteLastLineLedgerEntry(options) {
    return deleteIndexedLineLedgerEntry({ ...options, index: 1 });
  }

  function createLineReportBinding({ reportId, accessCode }) {
    const report = assertReportAccess(reportId, accessCode);
    const now = new Date();
    const existing = db.prepare("SELECT * FROM line_report_bindings WHERE report_id = ?").get(reportId);
    if (existing?.bound_at) return { status: "linked", linkedAt: existing.bound_at };
    if (existing) db.prepare("DELETE FROM line_report_bindings WHERE report_id = ?").run(reportId);

    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
    let code = "";
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
      const exists = db.prepare("SELECT 1 FROM line_report_bindings WHERE code_hash = ?").get(accessHash(`line-bind:${candidate}`));
      if (!exists) {
        code = candidate;
        break;
      }
    }
    if (!code) throw new Error("暫時無法產生 LINE 綁定碼，請稍後再試");
    db.prepare(`
      INSERT INTO line_report_bindings (id, report_id, code_hash, line_user_hash, created_at, expires_at, bound_at)
      VALUES (?, ?, ?, NULL, ?, ?, NULL)
    `).run(crypto.randomUUID(), reportId, accessHash(`line-bind:${code}`), now.toISOString(), expiresAt);
    addEvent({ anonymousId: report.anonymous_id, reportId, eventType: "line_binding_code_created" });
    return { status: "pending", code, expiresAt };
  }

  function bindLineReport({ lineUserId, code }) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    const normalizedCode = String(code || "").trim();
    if (!/^\d{6}$/.test(normalizedCode)) {
      const error = new Error("綁定碼格式不正確，請回到網頁重新取得 6 位數綁定碼");
      error.statusCode = 400;
      throw error;
    }
    const now = new Date().toISOString();
    const row = db.prepare(`
      SELECT binding.*, reports.anonymous_id
      FROM line_report_bindings binding
      JOIN reports ON reports.id = binding.report_id
      WHERE binding.code_hash = ? AND binding.bound_at IS NULL AND binding.expires_at > ? AND reports.expires_at > ?
    `).get(accessHash(`line-bind:${normalizedCode}`), now, now);
    if (!row) {
      const error = new Error("綁定碼無效或已過期，請回到網頁重新產生");
      error.statusCode = 404;
      throw error;
    }
    db.prepare(`
      UPDATE line_report_bindings
      SET line_user_hash = ?, bound_at = ?
      WHERE id = ? AND bound_at IS NULL
    `).run(accessHash(`line:${lineUserId}`), now, row.id);
    addEvent({ anonymousId: row.anonymous_id, reportId: row.report_id, eventType: "line_report_bound" });
    return { reportId: row.report_id, boundAt: now };
  }

  function getLineReportSummary({ reportId, accessCode, monthKey = taipeiMonthKey() }) {
    assertReportAccess(reportId, accessCode);
    const binding = db.prepare(`
      SELECT line_user_hash, bound_at
      FROM line_report_bindings
      WHERE report_id = ? AND bound_at IS NOT NULL
    `).get(reportId);
    if (!binding?.line_user_hash) return { linked: false, month: taipeiMonthRange(monthKey).monthKey };
    return { linked: true, linkedAt: binding.bound_at, ...lineSummaryByHash(binding.line_user_hash, monthKey) };
  }

  function boundLineUserHash(reportId, accessCode) {
    assertReportAccess(reportId, accessCode);
    const binding = db.prepare(`
      SELECT line_user_hash
      FROM line_report_bindings
      WHERE report_id = ? AND bound_at IS NOT NULL
    `).get(reportId);
    if (!binding?.line_user_hash) {
      const error = new Error("這份報告尚未綁定 LINE");
      error.statusCode = 409;
      throw error;
    }
    return binding.line_user_hash;
  }

  function lineCashflowForReport({ reportId, accessCode, monthKey = taipeiMonthKey(), limit = 20 }) {
    const summary = getLineReportSummary({ reportId, accessCode, monthKey });
    if (!summary.linked) return { ...summary, entries: [] };
    const lineUserHash = boundLineUserHash(reportId, accessCode);
    return {
      ...summary,
      ...lineSummaryByHash(lineUserHash, monthKey),
      entries: lineEntriesByHash(lineUserHash, monthKey, limit)
    };
  }

  function addLineLedgerEntryForReport({ reportId, accessCode, ...entry }) {
    const lineUserHash = boundLineUserHash(reportId, accessCode);
    return addLineLedgerEntryByHash({ lineUserHash, ...entry });
  }

  function updateLineLedgerEntryForReport({ reportId, accessCode, entryId, patch }) {
    const lineUserHash = boundLineUserHash(reportId, accessCode);
    return immediateTransaction(() => updateLineLedgerEntryByHash({ lineUserHash, entryId, patch }));
  }

  function deleteLineLedgerEntryForReport({ reportId, accessCode, entryId }) {
    const lineUserHash = boundLineUserHash(reportId, accessCode);
    return immediateTransaction(() => deleteLineLedgerEntryByHash({ lineUserHash, entryId }));
  }

  function updateLineProfileForReport({ reportId, accessCode, profile }) {
    return updateLineProfileByHash(boundLineUserHash(reportId, accessCode), profile);
  }

  function replaceLineHoldingsForReport({ reportId, accessCode, holdings }) {
    return replaceLineHoldingsByHash(boundLineUserHash(reportId, accessCode), holdings);
  }

  function addLineLedgerEntryForUser({ userId, ...entry }) {
    return addLineLedgerEntryByHash({ lineUserHash: memberLineUserHash(userId), ...entry });
  }

  function monthEntriesForUser(userId, filters={}) {
    const owner=memberLineUserHash(userId);
    if(!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(filters.month||''))throw new Error('請選擇正確月份');
    const range=taipeiMonthRange(filters.month);
    const rows=db.prepare(`SELECT id,entry_type,amount,category,ticker,occurred_at,created_at,updated_at,checked_at,note_cipher
      FROM line_ledger_entries WHERE line_user_hash=? AND occurred_at>=? AND occurred_at<?
      ORDER BY occurred_at DESC, created_at DESC, rowid ASC`).all(owner,range.start,range.end);
    const revision=crypto.createHash('sha256').update(JSON.stringify(rows.map(r=>[r.id,r.updated_at,r.checked_at]))).digest('hex');
    return monthlyPage(rows,filters,revision,publicLineEntry);
  }

  function requireCurrentEntry(owner,entryId,expected) {
    const row=db.prepare('SELECT * FROM line_ledger_entries WHERE line_user_hash=? AND id=?').get(owner,entryId);
    if(!row)throw Object.assign(new Error('找不到這筆紀錄，請重新整理明細。'),{statusCode:404});
    if(expected!==undefined && expected!==(row.updated_at||row.created_at)){
      throw Object.assign(new Error('這筆紀錄已變更，請重新整理後核對。'),{statusCode:409});
    }
    return row;
  }

  function checkMonthEntry({userId,entryId,checked,version}) {
    if(typeof checked!=='boolean'||typeof version!=='string'||!version)throw new Error('請確認核對狀態及紀錄版本');
    const owner=memberLineUserHash(userId);
    return immediateTransaction(()=>{
      const row=requireCurrentEntry(owner,entryId,version);
      if(Boolean(row.checked_at)!==checked){
        db.prepare('UPDATE line_ledger_entries SET checked_at=? WHERE line_user_hash=? AND id=?')
          .run(checked?new Date().toISOString():null,owner,entryId);
      }
      return {id:entryId,checked};
    });
  }


  function updateLineLedgerEntryForUser({ userId, entryId, patch, version }) {
    const lineUserHash = memberLineUserHash(userId);
    return immediateTransaction(() => {
      if (version!==undefined) requireCurrentEntry(lineUserHash,entryId,version);
      return updateLineLedgerEntryByHash({ lineUserHash, entryId, patch });
    });
  }

  function deleteLineLedgerEntryForUser({ userId, entryId, version }) {
    const lineUserHash = memberLineUserHash(userId);
    return immediateTransaction(() => {
      if (version!==undefined) requireCurrentEntry(lineUserHash,entryId,version);
      return deleteLineLedgerEntryByHash({ lineUserHash, entryId });
    });
  }

  function updateLineProfileForUser({ userId, profile }) {
    return updateLineProfileByHash(memberLineUserHash(userId), profile);
  }

  function replaceLineHoldingsForUser({ userId, holdings }) {
    return replaceLineHoldingsByHash(memberLineUserHash(userId), holdings);
  }

  function deleteLineUserDataByHash(lineUserHash) {
    return immediateTransaction(() => {
      const deleted = {
        ledgerEntries: db.prepare("SELECT COUNT(*) AS count FROM line_ledger_entries WHERE line_user_hash = ?").get(lineUserHash).count,
        holdings: db.prepare("SELECT COUNT(*) AS count FROM line_holdings WHERE line_user_hash = ?").get(lineUserHash).count,
        profiles: db.prepare("SELECT COUNT(*) AS count FROM line_profiles WHERE line_user_hash = ?").get(lineUserHash).count,
        bindings: db.prepare("SELECT COUNT(*) AS count FROM line_report_bindings WHERE line_user_hash = ?").get(lineUserHash).count
      };
      db.prepare("DELETE FROM line_ledger_entries WHERE line_user_hash = ?").run(lineUserHash);
      db.prepare("DELETE FROM line_holdings WHERE line_user_hash = ?").run(lineUserHash);
      db.prepare("DELETE FROM line_profiles WHERE line_user_hash = ?").run(lineUserHash);
      db.prepare("DELETE FROM line_financial_settings WHERE line_user_hash = ?").run(lineUserHash);
      db.prepare("DELETE FROM line_image_preferences WHERE line_user_hash = ?").run(lineUserHash);
      db.prepare("DELETE FROM line_image_attempts WHERE line_user_hash = ?").run(lineUserHash);
      db.prepare("DELETE FROM line_command_receipts WHERE line_user_hash = ?").run(lineUserHash);
      db.prepare("DELETE FROM line_pending_inputs WHERE line_user_hash = ?").run(lineUserHash);
      db.prepare("DELETE FROM line_voice_preferences WHERE line_user_hash = ?").run(lineUserHash);
      db.prepare("DELETE FROM line_voice_daily_usage WHERE line_user_hash = ?").run(lineUserHash);
      db.prepare("DELETE FROM line_undo_targets WHERE line_user_hash = ?").run(lineUserHash);
      db.prepare("DELETE FROM line_report_bindings WHERE line_user_hash = ?").run(lineUserHash);
      return deleted;
    });
  }

  function deleteLineUserData({ lineUserId }) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    return deleteLineUserDataByHash(accessHash(`line:${lineUserId}`));
  }

  function deleteLineUserDataForReport({ reportId, accessCode }) {
    return deleteLineUserDataByHash(boundLineUserHash(reportId, accessCode));
  }

  function deleteLineUserDataForUser(userId) {
    return deleteLineUserDataByHash(memberLineUserHash(userId));
  }

  function createOrder({ id, reportId, accessCode, userId = null, productType, amount, currency = "TWD", provider = "linepay" }) {
    const report = userId ? assertUserReport(reportId, userId) : assertReportAccess(reportId, accessCode);
    const now = new Date().toISOString();
    const numericAmount = Math.round(Number(amount));
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) throw new Error("付款金額不正確");
    const statusToken = crypto.randomBytes(18).toString("base64url");
    insertOrder.run(
      id,
      reportId,
      String(productType).slice(0, 80),
      numericAmount,
      String(currency).slice(0, 8),
      String(provider).slice(0, 40),
      accessHash(statusToken),
      "pending",
      now,
      now
    );
    addEvent({
      anonymousId: report.anonymous_id,
      reportId,
      eventType: "payment_checkout_started",
      metadata: { orderId: id, productType, amount: numericAmount, currency, provider }
    });
    return { ...publicOrder(db.prepare("SELECT * FROM orders WHERE id = ?").get(id)), statusToken };
  }

  function getOrderStatus({ id, reportId, accessCode, statusToken, userId = null }) {
    const row = db.prepare("SELECT * FROM orders WHERE id = ? AND report_id = ?").get(id, reportId);
    if (!row) return null;
    if (statusToken) {
      if (!row.status_token_hash || !safeEqual(row.status_token_hash, accessHash(statusToken))) {
        const error = new Error("找不到付款訂單或付款查詢碼不正確");
        error.statusCode = 404;
        throw error;
      }
      return publicOrder(row);
    }
    if (userId) assertUserReport(reportId, userId);
    else assertReportAccess(reportId, accessCode);
    return publicOrder(row);
  }

  function recordPaymentEvent({ orderId = null, provider = "linepay", eventType, validMac, payload = {} }) {
    insertPaymentEvent.run(
      crypto.randomUUID(),
      orderId,
      String(provider).slice(0, 40),
      String(eventType).slice(0, 80),
      validMac ? 1 : 0,
      new Date().toISOString(),
      encrypt(payload)
    );
  }

  function saveFinancialSettings({ userId, reportId, accessCode, settings }) {
    const hash = userId ? memberLineUserHash(userId) : boundLineUserHash(reportId, accessCode);
    if (!settings || !settings.profile || !Array.isArray(settings.holdings) || settings.holdings.length > 100) throw new Error("財務設定格式不正確");
    const saved = db.prepare("SELECT payload_cipher FROM line_financial_settings WHERE line_user_hash = ?").get(hash);
    const previousSettings = saved ? decrypt(saved.payload_cipher) : {};
    const savedMonths = settings.monthlyCashflows ?? previousSettings.monthlyCashflows ?? {};
    const numeric = (value) => {
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1000000000) throw new Error("財務設定金額不正確");
      return value;
    };
    const fields = ["monthlyIncome", "fixedExpense", "insuranceExpense", "loanExpense", "cashSavings", "monthlyInvestment", "age", "retirementMonthlyNeed"];
    const profile = Object.fromEntries(fields.map((field) => [field, numeric(settings.profile[field])]));
    const retirementAge = Number(settings.profile.retirementAge);
    if (Number.isInteger(retirementAge) && retirementAge > profile.age && retirementAge <= 85) profile.retirementAge = retirementAge;
    const monthlyCashflows = {};
    for (let month = 1; month <= 12; month++) {
      monthlyCashflows[month] = Object.fromEntries(["monthlyIncome", "fixedExpense", "insuranceExpense", "loanExpense", "monthlyInvestment"].map((field) => {
        const value = savedMonths[month]?.[field];
        return [field, value === "" || value == null ? "" : numeric(value)];
      }));
    }
    if (JSON.stringify(settings.holdings).length > 80000) throw new Error("部位資料過大");
    const holdings = settings.holdings.map((holding) => {
      if (!holding || typeof holding.ticker !== "string" || !Array.isArray(holding.lots) || holding.lots.length > 100) throw new Error("部位資料不正確");
      numeric(holding.amount);
      holding.lots.forEach((lot) => { numeric(lot.amount); numeric(lot.price); });
      return holding;
    });
    return immediateTransaction(() => {
      updateLineProfileByHash(hash, profile);
      replaceLineHoldingsByHash(hash, holdings.filter((holding) => holding.assetKind === "etf" || /ETF/i.test(holding.type || "") || /^0\d{3,5}[A-Z]?$/.test(holding.ticker)).map((holding) => ({ ticker: holding.ticker, amount: holding.lots.reduce((sum, lot) => sum + lot.amount, 0) })));
      const updatedAt = new Date().toISOString();
      const payload = { profile, monthlyCashflows, holdings };
      db.prepare("INSERT INTO line_financial_settings VALUES (?, ?, ?) ON CONFLICT(line_user_hash) DO UPDATE SET payload_cipher = excluded.payload_cipher, updated_at = excluded.updated_at").run(hash, encrypt(payload), updatedAt);
      return { ...payload, updatedAt };
    });
  }

  function setLineImageConsent(lineUserId, enabled) {
    const hash = accessHash(`line:${lineUserId}`);
    db.prepare("INSERT INTO line_image_preferences VALUES (?, ?) ON CONFLICT(line_user_hash) DO UPDATE SET enabled = excluded.enabled").run(hash, enabled ? 1 : 0);
    if (!enabled) clearLinePendingInput({ lineUserId });
  }

  function lineImageConsent(lineUserId) {
    return db.prepare("SELECT enabled FROM line_image_preferences WHERE line_user_hash = ?").get(accessHash(`line:${lineUserId}`))?.enabled === 1;
  }

  function claimLineImageAttempt(lineUserId, messageId) {
    const hash = accessHash(`line:${lineUserId}`), day = taipeiDateKey(new Date());
    return immediateTransaction(() => {
      db.prepare("DELETE FROM line_image_attempts WHERE day < ?").run(day);
      if (db.prepare("SELECT 1 FROM line_image_attempts WHERE line_user_hash = ? AND message_id = ?").get(hash, messageId)) return false;
      if (db.prepare("SELECT COUNT(*) AS n FROM line_image_attempts WHERE line_user_hash = ? AND day = ?").get(hash, day).n >= 10) return false;
      db.prepare("INSERT INTO line_image_attempts VALUES (?, ?, ?)").run(hash, messageId, day);
      return true;
    });
  }

  function confirmLineBatch(lineUserId) {
    return immediateTransaction(() => {
      const pending = linePendingInput(lineUserId);
      if (pending?.type !== "batch_confirmation" || !pending.payload?.entries?.length) throw new Error("目前沒有待確認的明細，請重新傳送。");
      const payload = pending.payload;
      if (payload.parser === "statement_image" && (process.env.LINE_IMAGE_PARSER_ENABLED !== "1" || !lineImageConsent(lineUserId) || lineBatchDuplicateWarnings(lineUserId, payload.entries).length)) throw new Error("圖片功能或同意已停用，或已有疑似重複帳目，請重新核對。");
      const entries = payload.entries.map((entry, index) => addLineLedgerEntry({ lineUserId, ...entry,
        source: { platform: "line", parser: payload.parser, messageId: `${payload.sourceMessageId}:${index + 1}`, messageText: entry.note || "", sourceLine: entry.sourceLine || null } }));
      clearLinePendingInput({ lineUserId });
      markLineUndoTarget({ lineUserId, entries });
      return entries;
    });
  }

  function confirmLineVoiceBatch(lineUserId) {
    return immediateTransaction(() => {
      const pending = linePendingInput(lineUserId), payload = pending?.payload;
      if (pending?.type !== "voice_confirmation" || !Array.isArray(payload?.entries) || !payload.entries.length || payload.entries.length > 40) throw new Error("沒有完整待確認的語音明細。");
      const preference = lineVoicePreference(lineUserId);
      const pilot = payload.pilotMode === true && process.env.LINE_VOICE_PILOT_MODE === "1";
      if (process.env.LINE_VOICE_TRANSCRIPTION_ENABLED !== "1" || (!pilot && (!preference.enabled || preference.consentVersion !== payload.consentVersion || payload.consentVersion !== (process.env.LINE_VOICE_CONSENT_VERSION || "v1")))) throw new Error("語音功能或同意已停用，尚未入帳。");
      const entries = payload.entries.map((entry, index) => addLineLedgerEntry({ lineUserId, ...entry,
        source: { platform: "line", parser: "voice_rules", messageId: `${payload.sourceMessageId}:${index + 1}`, messageText: entry.note || "" } }));
      clearLinePendingInput({ lineUserId });
      markLineUndoTarget({ lineUserId, entries });
      return entries;
    });
  }

  function lineBatchDuplicateWarnings(lineUserId, entries) {
    const hash = accessHash(`line:${lineUserId}`);
    const seen = new Set();
    return entries.flatMap((entry, index) => {
      const key = `${taipeiDateKey(new Date(entry.occurredAt))}:${entry.amount}`;
      if (seen.has(key)) return [`第 ${index + 1} 筆與本張明細有同日、同金額紀錄，請先釐清是否重複。`];
      seen.add(key);
      const range = taipeiMonthRange(taipeiMonthKey(new Date(entry.occurredAt)));
      const matches = db.prepare("SELECT occurred_at FROM line_ledger_entries WHERE line_user_hash = ? AND amount = ? AND occurred_at >= ? AND occurred_at < ?").all(hash, entry.amount, range.start, range.end);
      return matches.some((row) => taipeiDateKey(new Date(row.occurred_at)) === taipeiDateKey(new Date(entry.occurredAt)))
        ? [`第 ${index + 1} 筆已有同日、同金額紀錄，請先查明細；若是另一筆交易，請用文字單獨記帳。`] : [];
    });
  }

  function deleteSelectedLineLedgerEntry({ lineUserId, entryId, expectedUpdatedAt, sourceMessageId }) {
    if (!lineUserId) throw new Error("缺少 LINE 使用者");
    const lineUserHash = accessHash(`line:${lineUserId}`);
    const normalizedEntryId = String(entryId || "").slice(0, 80);
    const normalizedExpectedUpdatedAt = String(expectedUpdatedAt || "").slice(0, 40);
    return runLineCommandOnce({
      lineUserHash,
      sourceMessageId,
      commandType: "delete_selected",
      action: () => {
        const row = db.prepare("SELECT * FROM line_ledger_entries WHERE id = ? AND line_user_hash = ?").get(normalizedEntryId, lineUserHash);
        if (!row) return { entry: null, reason: "missing" };
        const actualUpdatedAt = String(row.updated_at || row.created_at || "");
        if (!normalizedExpectedUpdatedAt || actualUpdatedAt !== normalizedExpectedUpdatedAt) {
          return { entry: null, reason: "stale" };
        }
        return { entry: deleteLineLedgerEntryByHash({ lineUserHash, entryId: normalizedEntryId }) };
      }
    });
  }

  function listOrders(adminKey, limit = 100) {
    assertAdmin(adminKey);
    const safeLimit = Math.max(1, Math.min(500, Number(limit || 100)));
    return db.prepare(`
      SELECT * FROM orders
      ORDER BY created_at DESC
      LIMIT ?
    `).all(safeLimit).map(publicOrder);
  }

  function authorizeAdmin(adminKey) {
    assertAdmin(adminKey);
    return true;
  }

  function providerOrder(id, provider = null) {
    const row = provider
      ? db.prepare("SELECT * FROM orders WHERE id = ? AND provider = ?").get(id, provider)
      : db.prepare("SELECT * FROM orders WHERE id = ?").get(id);
    return row ? publicOrder(row) : null;
  }

  function attachProviderTransaction({ orderId, provider, providerTradeNo, payload = {} }) {
    const row = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId);
    if (!row || row.provider !== provider) {
      const error = new Error("找不到對應的付款訂單");
      error.statusCode = 404;
      throw error;
    }
    const transactionId = String(providerTradeNo || "");
    if (!transactionId) throw new Error("付款交易編號不可為空");
    if (row.provider_trade_no && row.provider_trade_no !== transactionId) {
      const error = new Error("付款交易編號與訂單不一致");
      error.statusCode = 409;
      throw error;
    }
    const now = new Date().toISOString();
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(`
        UPDATE orders
        SET provider_trade_no = ?, updated_at = ?
        WHERE id = ? AND provider = ?
      `).run(transactionId, now, orderId, provider);
      recordPaymentEvent({
        orderId,
        provider,
        eventType: "payment_requested",
        validMac: true,
        payload
      });
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return providerOrder(orderId, provider);
  }

  function markProviderOrderFailed({ orderId, provider, reason, payload = {}, status = "failed" }) {
    if (!["failed", "cancelled"].includes(status)) throw new Error("付款失敗狀態不正確");
    const row = db.prepare("SELECT * FROM orders WHERE id = ? AND provider = ?").get(orderId, provider);
    if (!row) {
      const error = new Error("找不到對應的付款訂單");
      error.statusCode = 404;
      throw error;
    }
    if (row.status === "paid" || row.status === "refunded") return publicOrder(row);
    const now = new Date().toISOString();
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(`
        UPDATE orders
        SET status = ?, updated_at = ?, failed_at = ?, failure_reason = ?
        WHERE id = ? AND provider = ?
      `).run(status, now, now, String(reason || status).slice(0, 200), orderId, provider);
      recordPaymentEvent({
        orderId,
        provider,
        eventType: status,
        validMac: true,
        payload
      });
      const report = db.prepare("SELECT anonymous_id FROM reports WHERE id = ?").get(row.report_id);
      addEvent({
        anonymousId: report?.anonymous_id || row.report_id,
        reportId: row.report_id,
        eventType: "payment_failed",
        metadata: { orderId, provider, reason: String(reason || status).slice(0, 200) }
      });
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return providerOrder(orderId, provider);
  }

  function completeProviderPayment({
    orderId,
    provider,
    providerTradeNo,
    amount,
    currency = "TWD",
    paidAt = null,
    payload = {}
  }) {
    const row = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId);
    if (!row || row.provider !== provider) {
      const error = new Error("找不到對應的付款訂單");
      error.statusCode = 404;
      throw error;
    }
    const transactionId = String(providerTradeNo || "");
    if (!transactionId || (row.provider_trade_no && row.provider_trade_no !== transactionId)) {
      const error = new Error("付款交易編號與訂單不一致");
      error.statusCode = 409;
      throw error;
    }
    const numericAmount = Math.round(Number(amount));
    if (numericAmount !== Number(row.amount) || String(currency) !== String(row.currency)) {
      markProviderOrderFailed({
        orderId,
        provider,
        reason: numericAmount !== Number(row.amount) ? "amount_mismatch" : "currency_mismatch",
        payload
      });
      return { ok: false, order: providerOrder(orderId, provider) };
    }
    if (row.status === "refunded") {
      const error = new Error("退款完成的訂單不能重新標記為付款成功");
      error.statusCode = 409;
      throw error;
    }

    const now = new Date().toISOString();
    const entitlement = entitlementForProduct(row.product_type);
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(`
        UPDATE orders
        SET status = 'paid', provider_trade_no = ?, updated_at = ?, paid_at = ?,
            failed_at = NULL, failure_reason = NULL
        WHERE id = ? AND provider = ?
      `).run(transactionId, now, paidAt || now, orderId, provider);
      if (entitlement) {
        db.prepare(`
          INSERT OR IGNORE INTO report_entitlements (report_id, entitlement, source_order_id, granted_at)
          VALUES (?, ?, ?, ?)
        `).run(row.report_id, entitlement, orderId, now);
      }
      recordPaymentEvent({
        orderId,
        provider,
        eventType: row.status === "paid" ? "payment_confirmed_duplicate" : "payment_confirmed",
        validMac: true,
        payload
      });
      const report = db.prepare("SELECT anonymous_id FROM reports WHERE id = ?").get(row.report_id);
      if (row.status !== "paid") {
        addEvent({
          anonymousId: report?.anonymous_id || row.report_id,
          reportId: row.report_id,
          eventType: "payment_paid",
          metadata: { orderId, provider, providerTradeNo: transactionId }
        });
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    migrateMemberAccess();
    return {
      ok: true,
      order: providerOrder(orderId, provider),
      idempotent: row.status === "paid"
    };
  }

  function markProviderOrderRefunded({ orderId, provider, refundTransactionId, payload = {} }) {
    const row = db.prepare("SELECT * FROM orders WHERE id = ? AND provider = ?").get(orderId, provider);
    if (!row) {
      const error = new Error("找不到對應的付款訂單");
      error.statusCode = 404;
      throw error;
    }
    if (row.status === "refunded") return { order: publicOrder(row), idempotent: true };
    if (row.status !== "paid") {
      const error = new Error("只有已付款訂單可以退款");
      error.statusCode = 409;
      throw error;
    }
    const now = new Date().toISOString();
    const entitlement = entitlementForProduct(row.product_type);
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(`
        UPDATE orders
        SET status = 'refunded', updated_at = ?, failure_reason = NULL
        WHERE id = ? AND provider = ?
      `).run(now, orderId, provider);
      if (entitlement) {
        const replacement = db.prepare(`
          SELECT id FROM orders
          WHERE report_id = ? AND product_type = ? AND status = 'paid' AND id <> ?
          ORDER BY paid_at DESC LIMIT 1
        `).get(row.report_id, row.product_type, orderId);
        if (replacement) {
          db.prepare(`
            UPDATE report_entitlements
            SET source_order_id = ?, granted_at = ?
            WHERE report_id = ? AND entitlement = ? AND source_order_id = ?
          `).run(replacement.id, now, row.report_id, entitlement, orderId);
        } else {
          db.prepare(`
            DELETE FROM report_entitlements
            WHERE report_id = ? AND entitlement = ? AND source_order_id = ?
          `).run(row.report_id, entitlement, orderId);
        }
      }
      recordPaymentEvent({
        orderId,
        provider,
        eventType: "refunded",
        validMac: true,
        payload: { ...payload, refundTransactionId: String(refundTransactionId || "") }
      });
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return { order: providerOrder(orderId, provider), idempotent: false };
  }

  function applyPaymentNotification({ orderId, provider = "ecpay", providerTradeNo = null, amount, rtnCode, rtnMsg = "", paidAt = null, validMac, payload = {}, entitlement = null }) {
    const row = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId);
    recordPaymentEvent({
      orderId: row ? orderId : null,
      provider,
      eventType: validMac ? `rtn_${rtnCode}` : "invalid_mac",
      validMac,
      payload
    });
    if (!row || !validMac || row.provider !== provider) return { ok: false, order: row ? publicOrder(row) : null };
    if (String(rtnCode) !== "1") {
      return {
        ok: false,
        order: markProviderOrderFailed({
          orderId,
          provider,
          reason: String(rtnMsg || "payment_failed").slice(0, 200),
          payload
        })
      };
    }
    return completeProviderPayment({
      orderId,
      provider,
      providerTradeNo,
      amount,
      currency: row.currency,
      paidAt,
      payload
    });
  }

  function purgeExpired() {
    const now = new Date();
    const changes = db.prepare("DELETE FROM reports WHERE expires_at < ?").run(now.toISOString()).changes;
    db.prepare("DELETE FROM line_command_receipts WHERE created_at < ?")
      .run(new Date(now.getTime() - 90 * 86400000).toISOString());
    db.prepare("DELETE FROM line_pending_inputs WHERE expires_at < ?").run(now.toISOString());
    db.prepare("DELETE FROM line_image_attempts WHERE day < ?").run(taipeiDateKey(now));
    db.prepare("DELETE FROM line_voice_daily_usage WHERE usage_date < ?")
      .run(taipeiDateKey(new Date(now.getTime() - 90 * 86400000)));
    db.prepare("DELETE FROM line_undo_targets WHERE expires_at < ?").run(now.toISOString());
    db.prepare("DELETE FROM line_ledger_entries WHERE occurred_at < ?")
      .run(new Date(now.getTime() - lineLedgerRetentionDays * 86400000).toISOString());
    db.prepare("DELETE FROM auth_challenges WHERE expires_at < ?").run(now.toISOString());
    db.prepare("DELETE FROM user_sessions WHERE expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?)")
      .run(now.toISOString(), new Date(now.getTime() - 30 * 86400000).toISOString());
    return changes;
  }

  return {
    ...require('./manual-payments').createManualPayments({db,encrypt,decrypt,memberAccess,assertMemberAdmin}),
    memberAccess, assertMemberAdmin, bootstrapAdmin, listMembers, setMemberAccess, memberAudit, claimLegacyReport,
    addEvent,
    saveFinancialSettings,
    setLineImageConsent,
    lineImageConsent,
    claimLineImageAttempt,
    confirmLineBatch,
    confirmLineVoiceBatch,
    lineBatchDuplicateWarnings,
    addLineLedgerEntryForUser,
    analytics,
    applyPaymentNotification,
    attachProviderTransaction,
    authenticatedUser,
    authorizeAdmin,
    bindLineReport,
    cancelCurrentLineInput,
    clearLinePendingInput,
    consumeLineVoiceDailyAttempt,
    close: () => db.close(),
    createOrder,
    createLineReportBinding,
    createReport,
    createAuthChallenge,
    createUserSession,
    addLineLedgerEntryForReport,
    deleteIndexedLineLedgerEntry,
    deleteSelectedLineLedgerEntry,
    deleteLineLedgerEntryForReport,
    deleteLineUserData,
    deleteLineUserDataForReport,
    deleteLineUserDataForUser,
    deleteReport,
    deleteReportForUser,
    deleteUserAccount,
    deleteLastLineLedgerEntry,
    getAdminReport,
    getOrderStatus,
    providerOrder,
    getReport,
    getReportForUser,
    findOrCreateUserByLineId,
    addLineLedgerEntry,
    getLineReportSummary,
    lineCashflowForReport,
    lineCashflowForUser,
    monthEntriesForUser,
    checkMonthEntry,
    lineLedgerSummary,
    lineLedgerEntries,
    lineDeleteCandidates,
    linePendingInput,
    lineSourceMessageHandled,
    lineVoicePreference,
    listReports,
    listOrders,
    markLineUndoTarget,
    markProviderOrderFailed,
    markProviderOrderRefunded,
    completeProviderPayment,
    purgeExpired,
    consumeAuthChallenge,
    completeUserOnboarding,
    revokeAllUserSessions,
    revokeUserSession,
    setFollowupStatus,
    startLinePendingInput,
    enableLineVoice,
    disableLineVoice,
    replaceLineHoldingsForReport,
    replaceLineHoldingsForUser,
    updateIndexedLineLedgerEntry,
    updateLineLedgerEntryForReport,
    updateLineLedgerEntryForUser,
    updateLineProfileForReport,
    updateLineProfileForUser,
    userBootstrap,
    deleteLineLedgerEntryForUser,
    updateLastLineLedgerEntry
  };
}

module.exports = { authSessionDays, createStore, inputVersion, lineLedgerRetentionDays, reportVersion };
