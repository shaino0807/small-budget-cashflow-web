// Personal transfers are verified by an authenticated administrator, never by a client claim.
const crypto = require('node:crypto');
const manualPaymentProduct = Object.freeze({ amount: 1500, currency: 'TWD', recipient: 'chendino080077',
  method: 'LINE Pay 個人轉帳', reviewTime: '1–2 個工作日內', qrPath: '/assets/linepay-personal-qr.jpg' });

function createManualPayments({ db, encrypt, decrypt, memberAccess, assertMemberAdmin }) {
  // Preserve legacy fixed-price requests and audit rows in place. Both generations share the verified reference registry.
  db.exec(`CREATE TABLE IF NOT EXISTS manual_payment_requests (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount INTEGER NOT NULL CHECK(amount=300), status TEXT NOT NULL
      CHECK(status IN ('awaiting_payment','pending','approved','rejected')),
    details_cipher TEXT, verified_reference_hash TEXT UNIQUE, review_note TEXT,
    reviewed_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS manual_payment_open_user ON manual_payment_requests(user_id)
      WHERE status IN ('awaiting_payment','pending');
    CREATE TABLE IF NOT EXISTS manual_payment_audit (
      id INTEGER PRIMARY KEY, request_id TEXT NOT NULL REFERENCES manual_payment_requests(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL, action TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS manual_payment_v2_requests (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount INTEGER NOT NULL CHECK(amount=1500), status TEXT NOT NULL
      CHECK(status IN ('awaiting_payment','pending','approved','rejected')),
    details_cipher TEXT, verified_reference_hash TEXT UNIQUE, review_note TEXT,
    reviewed_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS manual_payment_v2_open_user ON manual_payment_v2_requests(user_id)
      WHERE status IN ('awaiting_payment','pending');
    CREATE TABLE IF NOT EXISTS manual_payment_v2_audit (
      id INTEGER PRIMARY KEY, request_id TEXT NOT NULL REFERENCES manual_payment_v2_requests(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL, action TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TEMP VIEW IF NOT EXISTS manual_all_requests AS
      SELECT rowid * 2 AS seq, * FROM manual_payment_requests UNION ALL
      SELECT rowid * 2 + 1 AS seq, * FROM manual_payment_v2_requests;
    CREATE TEMP VIEW IF NOT EXISTS manual_all_audit_events AS
      SELECT * FROM manual_payment_audit UNION ALL SELECT * FROM manual_payment_v2_audit;
    CREATE TABLE IF NOT EXISTS manual_payment_verified_refs (reference_hash TEXT PRIMARY KEY);`);
  function fail(message, statusCode = 400) { const e = new Error(message); e.statusCode = statusCode; throw e; }
  function publicRequest(row) {
    if (!row) return null;
    return { id: row.id, userId: row.user_id, amount: row.amount, status: row.status,
      details: row.details_cipher ? decrypt(row.details_cipher) : null,
      reviewNote: row.review_note || '', createdAt: row.created_at, updatedAt: row.updated_at };
  }
  function owned(userId, id) {
    const row = db.prepare('SELECT * FROM manual_all_requests WHERE id=? AND user_id=?').get(id, userId);
    if (!row) fail('找不到付款回報', 404);
    return row;
  }
  function tablePrefix(amount) { return amount === 300 ? 'manual_payment_' : 'manual_payment_v2_'; }
  function audit(id, actor, action, now, amount) {
    db.prepare(`INSERT INTO ${tablePrefix(amount)}audit(request_id,actor_id,action,created_at) VALUES (?,?,?,?)`).run(id, actor, action, now);
  }
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const value = fn(); db.exec('COMMIT'); return value; } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  function manualPaymentState(userId) {
    return { product: manualPaymentProduct, access: memberAccess(userId),
      request: publicRequest(db.prepare('SELECT * FROM manual_all_requests WHERE user_id=? ORDER BY created_at DESC, amount DESC, seq DESC LIMIT 1').get(userId)) };
  }
  function createManualPayment(userId) {
    return transaction(() => {
      if (memberAccess(userId).fullReport) fail('完整報告已開通，不需要重複付款', 409);
      const existing = db.prepare("SELECT * FROM manual_all_requests WHERE user_id=? AND status IN ('awaiting_payment','pending')").get(userId);
      if (existing) return publicRequest(existing);
      const id = 'MP' + crypto.randomBytes(12).toString('hex').toUpperCase(), now = new Date().toISOString();
      db.prepare("INSERT INTO manual_payment_v2_requests(id,user_id,amount,status,created_at,updated_at) VALUES (?,?,?,'awaiting_payment',?,?)").run(id,userId,manualPaymentProduct.amount,now,now);
      audit(id,userId,'created',now,manualPaymentProduct.amount);
      return publicRequest(owned(userId,id));
    });
  }
  function submitManualPayment(userId, id, body = {}) {
    return transaction(() => {
      const row = owned(userId,id);
      if (row.status === 'pending' || row.status === 'approved') return publicRequest(row);
      if (row.status !== 'awaiting_payment') fail('此回報已結案，請重新建立付款回報',409);
      if (memberAccess(userId).fullReport) fail('完整報告已開通，不需要重複付款',409);
      const payer = String(body.payer || '').trim(), reference = String(body.reference || '').trim();
      const paidAt = new Date(body.paidAt), now = new Date();
      if (!payer || payer.length > 80 || !reference || reference.length > 80) fail('請填寫轉帳顯示名稱與交易編號（各最多80字）');
      if (body.amount !== row.amount) fail('此方案應付 NT$'+row.amount.toLocaleString('en-US')+'，金額不同請先聯絡管理員');
      if (!Number.isFinite(paidAt.getTime()) || paidAt > now || paidAt < new Date('2020-01-01')) fail('請填寫有效且不晚於現在的轉帳時間');
      if (body.confirmed !== true) fail('請確認已完成轉帳');
      const iso = now.toISOString();
      db.prepare(`UPDATE ${tablePrefix(row.amount)}requests SET status='pending',details_cipher=?,updated_at=? WHERE id=?`)
        .run(encrypt({payer,reference,paidAt:paidAt.toISOString(),amount:row.amount}),iso,id);
      audit(id,userId,'submitted',iso,row.amount);
      return publicRequest(owned(userId,id));
    });
  }
  function listManualPayments(actorId, status = 'pending', before = '') {
    assertMemberAdmin(actorId);
    if (!['pending','approved','rejected','awaiting_payment'].includes(status)) fail('無效的核款狀態');
    // Cursor includes a row id so equal timestamps do not skip records.
    const cursor = Number(before || 0);
    if (!Number.isSafeInteger(cursor) || cursor < 0) fail('無效的查詢位置');
    const rows = db.prepare('SELECT seq AS cursor,* FROM manual_all_requests WHERE status=? AND (?=0 OR seq<?) ORDER BY seq DESC LIMIT 101').all(status,cursor,cursor);
    return { requests: rows.slice(0,100).map(publicRequest), nextCursor: rows.length>100 ? String(rows[99].cursor) : null };
  }
  function reviewManualPayment(actorId, id, body = {}) {
    assertMemberAdmin(actorId);
    if (!['approve','reject'].includes(body.action)) fail('請選擇核款結果');
    const note = String(body.note || '').trim();
    if (!note || note.length > 300) fail('請填寫核款說明（最多300字）');
    return transaction(() => {
      const row = db.prepare('SELECT * FROM manual_all_requests WHERE id=?').get(id);
      if (!row) fail('找不到付款回報',404);
      const target = body.action === 'approve' ? 'approved' : 'rejected';
      if (row.status === target) return publicRequest(row); // Never re-grant a later revoked membership.
      if (row.status !== 'pending') fail('此回報已處理或尚未送出，請重新整理',409);
      const now = new Date().toISOString();
      let hash = null;
      if (body.action === 'approve') {
        if (body.verified !== true || body.receivedAmount !== row.amount) fail('請核對實際收款 NT$'+row.amount.toLocaleString('en-US'));
        const reference = String(body.verifiedReference || '').trim().replace(/\s/g,'').toUpperCase();
        if (!reference || reference.length > 80) fail('請填寫收款紀錄上的交易編號');
        hash = crypto.createHash('sha256').update('linepay-personal:'+reference).digest('hex');
        if (db.prepare('SELECT 1 FROM manual_payment_verified_refs WHERE reference_hash=?').get(hash)) fail('這筆交易已核款，不能重複開通其他回報',409);
        if (memberAccess(row.user_id).fullReport) fail('此會員已開通，請先核對是否重複付款，再結案',409);
        db.prepare('INSERT INTO manual_payment_verified_refs(reference_hash) VALUES (?)').run(hash);
        db.prepare(`INSERT INTO member_access VALUES (?,'active','manual_transfer',?,?) ON CONFLICT(user_id) DO UPDATE SET
          status='active',source='manual_transfer',updated_by=excluded.updated_by,updated_at=excluded.updated_at`).run(row.user_id,actorId,now);
        db.prepare('INSERT INTO member_access_audit(user_id,actor_id,action,reason,created_at) VALUES (?,?,?,?,?)')
          .run(row.user_id,actorId,'active','核款 '+id+'：'+note,now);
      }
      db.prepare(`UPDATE ${tablePrefix(row.amount)}requests SET status=?,verified_reference_hash=?,review_note=?,reviewed_by=?,updated_at=? WHERE id=?`)
        .run(target,hash,note,actorId,now,id);
      audit(id,actorId,target,now,row.amount);
      return publicRequest(db.prepare('SELECT * FROM manual_all_requests WHERE id=?').get(id));
    });
  }
  function manualPaymentAudit(actorId,id) {
    assertMemberAdmin(actorId);
    return db.prepare('SELECT actor_id AS actorId,action,created_at AS createdAt FROM manual_all_audit_events WHERE request_id=? ORDER BY id').all(id);
  }
  return { manualPaymentState,createManualPayment,submitManualPayment,listManualPayments,reviewManualPayment,manualPaymentAudit };
}
module.exports = { createManualPayments, manualPaymentProduct };
