/* WatchaPay (爱猹收) entitlement check — founder tier only.
 *
 * Model (same as the 念念 worker): entitlement-query, not
 * order+callback. The server asks POST /v1/entitlements/access
 * with the server API key whether this user may use the product;
 * unpaid users get a hosted purchase entry (purchase.url /
 * purchase.qr_code_url, paid in Alipay), and re-checking after
 * payment returns access:"granted". No async notification, no
 * callback signature to verify.
 *
 * Only the founder tier (¥29 lifetime, limited to 200) is on
 * sale. Early-bird ¥49, standard ¥88 and the ¥12 30-day pass are
 * preset below with no entitlement id and purchasable:false —
 * nothing may sell them until the maintainer lists them and
 * flips the flag with a real entitlement id.
 *
 * The API key comes only from env.WATCHA_API_KEY (a Pages
 * secret). Missing/short key = fail closed: callers answer 503
 * and the page degrades to the WeChat manual channel. The key
 * is never logged, never returned, never in this repo.
 */
export const WATCHA_TIERS = {
  founder: {
    priceCny: 29,
    entitlementId: "ent_01mb0t32bk1krxhvy67szpaqv6",
    purchasable: true,
  },
  earlyBird: { priceCny: 49, entitlementId: null, purchasable: false },
  standard: { priceCny: 88, entitlementId: null, purchasable: false },
  pass30: { priceCny: 12, entitlementId: null, purchasable: false },
};

const WATCHA_ACCESS_URL = "https://pay.watcha.cn/v1/entitlements/access";

/* Founder seat brake: 200 total, counting seats already
   paid through the manual channel (counted live from the
   private ledger, never published). WatchaPay has no cap
   field, so the ledger below is the brake: every granted
   entitlement is recorded once in D1 (unique per GitHub uid +
   entitlement), and purchase links stop being minted at 200.
   At 180 the handler logs a warning for the operator. Manual
   seats claimed later bind their GitHub uid in
   founder_manual_bindings (one row per claimed seat, written by
   the claim flow / operator) so a bound manual buyer is told
   already_granted instead of being sold a second seat; unbound
   manual buyers are covered by the page copy warning. */
export const FOUNDER_SEAT_LIMIT = 200;
export const FOUNDER_SEAT_WARN_AT = 180;

const ledgerReady = new WeakSet();
export async function ensureWatchaLedger(db) {
  if (!db || ledgerReady.has(db)) return !!db;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS watcha_entitlements (
      github_uid INTEGER NOT NULL,
      entitlement_id TEXT NOT NULL,
      granted_at INTEGER NOT NULL,
      UNIQUE(github_uid, entitlement_id))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS founder_manual_bindings (
      github_uid INTEGER PRIMARY KEY,
      bound_at INTEGER NOT NULL)`),
  ]);
  ledgerReady.add(db);
  return true;
}

/* Ledger state for one uid. Throws on D1 failure: callers fail
   closed for purchase (no link without a seat check) and only
   degrade check/granted paths, never the reverse. */
export async function founderLedgerState(env, uid) {
  const db = env?.DB;
  if (!db) return null;
  await ensureWatchaLedger(db);
  const ent = WATCHA_TIERS.founder.entitlementId;
  const mine = await db.prepare(
    `SELECT
       (SELECT COUNT(*) FROM watcha_entitlements
         WHERE github_uid=? AND entitlement_id=?) AS watcha_mine,
       (SELECT COUNT(*) FROM founder_manual_bindings
         WHERE github_uid=?) AS manual_mine,
       (SELECT COUNT(*) FROM watcha_entitlements
         WHERE entitlement_id=?) AS watcha_total`)
    .bind(uid, ent, uid, ent).first();
  const watchaTotal = Number(mine?.watcha_total) || 0;
  let manualTotal = Number(env?.FOUNDER_MANUAL_SEATS) || 0;
  try {
    const s = await db.prepare(`SELECT COUNT(*) AS n FROM seats`).first();
    if (Number(s?.n) > 0) manualTotal = Number(s.n);
  } catch { /* private ledger table absent: env count stands */ }
  const total = manualTotal + watchaTotal;
  return {
    alreadyGranted: (Number(mine?.watcha_mine) || 0) > 0 ||
      (Number(mine?.manual_mine) || 0) > 0,
    watchaTotal,
    total,
    soldOut: total >= FOUNDER_SEAT_LIMIT,
    nearLimit: total >= FOUNDER_SEAT_WARN_AT,
  };
}

/* Record one granted entitlement. INSERT OR IGNORE under the
   unique index: repeat grants for the same account stay one
   seat. One immediate retry, then an audit log line; the caller
   still answers granted (the entitlement truth is upstream) and
   the next check re-attempts the write. Returns true when the
   row is durably recorded. */
export async function recordWatchaGranted(env, uid) {
  const db = env?.DB;
  if (!db) {
    console.log("watcha granted ledger skipped: no DB binding uid=" + uid);
    return false;
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await ensureWatchaLedger(db);
      await db.prepare(
        `INSERT OR IGNORE INTO watcha_entitlements
           (github_uid, entitlement_id, granted_at) VALUES (?, ?, ?)`)
        .bind(uid, WATCHA_TIERS.founder.entitlementId,
          Math.floor(Date.now() / 1000)).run();
      return true;
    } catch {
      if (attempt === 1)
        console.log("watcha granted ledger write failed uid=" + uid +
          " (audit: retry on next check)");
    }
  }
  return false;
}

/* Purchase links may be https/http or an alipays:// wake-up URL
   (platform contract); anything else is dropped, never handed
   to the page. QR images are stricter: http(s) only, they land
   in an <img src>. Length-capped like the 念念 worker. */
export function watchaPurchaseUrlOk(u) {
  return typeof u === "string" && u.length <= 2048 &&
    /^(https:\/\/|http:\/\/|alipays:\/\/)/.test(u);
}
export function watchaQrUrlOk(u) {
  return typeof u === "string" && u.length <= 2048 &&
    /^(https:\/\/|http:\/\/)/.test(u);
}

/* Returns null when online purchase is not configured (fail
   closed), else { key, entitlementId } for the founder tier. */
export function watchaFounderConfig(env) {
  const key = typeof env?.WATCHA_API_KEY === "string"
    ? env.WATCHA_API_KEY.trim() : "";
  const tier = WATCHA_TIERS.founder;
  if (key.length < 16 || !tier.purchasable || !tier.entitlementId)
    return null;
  return { key, entitlementId: tier.entitlementId };
}

/* One entitlement check for one user. fetchImpl is injectable
   for tests; production uses the global fetch. Never throws:
   every failure is { ok:false } so callers fail closed with a
   human fallback instead of a 500. The key travels only in the
   Authorization header to the fixed https endpoint, redirects
   are not followed (a 3xx must not carry the key elsewhere). */
export async function watchaCheckFounder(env, userId, fetchImpl) {
  const cfg = watchaFounderConfig(env);
  if (!cfg) return { ok: false, configured: false };
  const doFetch = fetchImpl || globalThis.fetch;
  let res;
  try {
    res = await doFetch(WATCHA_ACCESS_URL, {
      method: "POST",
      redirect: "manual",
      headers: {
        Authorization: "Bearer " + cfg.key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        entitlement_id: cfg.entitlementId,
        user_id: String(userId),
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return { ok: false, configured: true };
  }
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON = fail closed */ }
  if (!res.ok || !data || typeof data.access !== "string")
    return { ok: false, configured: true };
  if (data.access === "granted")
    return { ok: true, configured: true, access: "granted" };
  if (data.access === "purchase_required") {
    const p = data.purchase && typeof data.purchase === "object"
      ? data.purchase : {};
    const purchase = {};
    if (watchaPurchaseUrlOk(p.url)) purchase.url = p.url;
    if (watchaQrUrlOk(p.qr_code_url)) purchase.qr_code_url = p.qr_code_url;
    return { ok: true, configured: true, access: "purchase_required", purchase };
  }
  return { ok: false, configured: true };
}

/* --- Manual claim-email flow (full-auto) ---
   Buyer fills a claim email; entitlement binds to that email
   (HMAC hash is the WatchaPay user_id, plaintext only in the
   private admin D1). GitHub sign-in is optional at purchase:
   a signed-in buyer's uid is bound to the seat, everyone else
   binds later with an email code at client launch. Granted
   seats land once (email_hash PK), a confirmation-mail queue
   row is written in the same finalize, and the 200 brake counts
   manual seats + granted/refunded + live 15-minute reservations. */
export function normalizeEmail(raw) {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase()
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\.+$/, "");
  if (email.length < 6 || email.length > 254) return null;
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email))
    return null;
  return email;
}
export async function emailHash(env, email) {
  const secret = env?.FOUNDER_EMAIL_HMAC || env?.GITHUB_CLIENT_SECRET ||
    env?.WATCHA_API_KEY || "";
  const key = await crypto.subtle.importKey("raw",
    new TextEncoder().encode(String(secret)),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key,
    new TextEncoder().encode("founder-email:" + email));
  return [...new Uint8Array(sig)]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
}
export function founderDb(env) { return env?.ADMIN_DB || null; }
/* Our own merchant order number, minted once at reservation and
   persisted on the seat row: the confirmation mail, the ledger
   and any refund lookup all quote this same number. WatchaPay's
   access API returns no Alipay trade number, so nothing here
   pretends to be one. */
export function newOrderNo(nowMs = Date.now()) {
  const d = new Date(nowMs + 8 * 3600 * 1000);
  const ymd = d.getUTCFullYear() +
    String(d.getUTCMonth() + 1).padStart(2, "0") +
    String(d.getUTCDate()).padStart(2, "0");
  const rand = [...crypto.getRandomValues(new Uint8Array(4))]
    .map((b) => b.toString(16).padStart(2, "0")).join("")
    .toUpperCase().slice(0, 6);
  return `GG${ymd}-${rand}`;
}
const seatReady = new WeakSet();
export async function ensureWatchaSeats(db) {
  if (!db || seatReady.has(db)) return !!db;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS watcha_seats (
      email_hash TEXT PRIMARY KEY, email TEXT NOT NULL,
      tier TEXT NOT NULL DEFAULT 'founder',
      status TEXT NOT NULL DEFAULT 'pending',
      github_uid INTEGER UNIQUE, amount_cny INTEGER NOT NULL DEFAULT 29,
      created_at INTEGER NOT NULL, expires_at INTEGER,
      granted_at INTEGER, confirm_status TEXT NOT NULL DEFAULT 'none',
      confirm_sent_at INTEGER, order_no TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS watcha_mail_queue (
      email_hash TEXT PRIMARY KEY, email TEXT NOT NULL,
      tier TEXT NOT NULL DEFAULT 'founder',
      status TEXT NOT NULL DEFAULT 'queued',
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL, sent_at INTEGER)`),
  ]);
  try { await db.prepare(
    `ALTER TABLE watcha_seats ADD COLUMN order_no TEXT`).run(); }
  catch { /* column already there */ }
  try { await db.prepare(
    `CREATE UNIQUE INDEX IF NOT EXISTS watcha_seats_order_no
       ON watcha_seats(order_no) WHERE order_no IS NOT NULL`).run(); }
  catch { /* index best-effort; uniqueness also by generation */ }
  seatReady.add(db);
  return true;
}
/* State for one claim email. Throws on D1 failure (fail closed). */
export async function founderEmailState(env, email, hash) {
  const db = founderDb(env);
  if (!db) return null;
  await ensureWatchaSeats(db);
  const now = Math.floor(Date.now() / 1000);
  const row = await db.prepare(
    `SELECT status, github_uid, order_no FROM watcha_seats WHERE email_hash=?`)
    .bind(hash).first();
  const c = await db.prepare(
    `SELECT COUNT(*) AS n FROM seat_contacts
      WHERE kind='email' AND lower(value)=?`).bind(email).first();
  const manualHit = Number(c?.n) > 0;
  const sRow = await db.prepare(`SELECT COUNT(*) AS n FROM seats`).first();
  const manualTotal = Number(sRow?.n) || 0;
  const counts = await db.prepare(
    `SELECT
       (SELECT COUNT(*) FROM watcha_seats
         WHERE status IN ('granted','refunded')) AS settled,
       (SELECT COUNT(*) FROM watcha_seats
         WHERE status='pending' AND expires_at>? AND email_hash<>?)
         AS reserved`).bind(now, hash).first();
  const total = manualTotal + (Number(counts?.settled) || 0) +
    (Number(counts?.reserved) || 0);
  return { row, manualHit, manualTotal, total,
    alreadyGranted: row?.status === "granted" || manualHit,
    soldOut: total >= FOUNDER_SEAT_LIMIT };
}
export async function reserveWatchaSeat(env, email, hash, manualTotal = 0) {
  const db = founderDb(env);
  const now = Math.floor(Date.now() / 1000);
  await ensureWatchaSeats(db);
  const r = await db.prepare(
    `INSERT INTO watcha_seats
       (email_hash,email,status,created_at,expires_at,order_no)
     SELECT ?,?, 'pending', ?, ?, ?
      WHERE ? + (SELECT COUNT(*) FROM watcha_seats
                   WHERE status IN ('granted','refunded')
                      OR (status='pending' AND expires_at>? AND email_hash<>?))
            < ${200}
     ON CONFLICT(email_hash) DO UPDATE SET
       email=excluded.email,
       status=CASE WHEN watcha_seats.status='granted'
         THEN 'granted' ELSE 'pending' END,
       expires_at=excluded.expires_at,
       order_no=COALESCE(watcha_seats.order_no, excluded.order_no)`)
    .bind(hash, email, now, now + 900, newOrderNo(),
      manualTotal, now, hash).run();
  return Number(r?.meta?.changes ?? 1) > 0;
}
export async function finalizeWatchaSeat(env, email, hash) {
  const db = founderDb(env);
  if (!db) return false;
  const now = Math.floor(Date.now() / 1000);
  try {
    await ensureWatchaSeats(db);
    await db.batch([
      db.prepare(
        `INSERT INTO watcha_seats
           (email_hash,email,status,created_at,granted_at,confirm_status,order_no)
         VALUES (?,?, 'granted', ?, ?, 'queued', ?)
         ON CONFLICT(email_hash) DO UPDATE SET
           status='granted', granted_at=COALESCE(watcha_seats.granted_at, excluded.granted_at),
           order_no=COALESCE(watcha_seats.order_no, excluded.order_no),
           confirm_status=CASE WHEN watcha_seats.confirm_status='sent'
             THEN 'sent' ELSE 'queued' END`)
        .bind(hash, email, now, now, newOrderNo()),
      db.prepare(
        `INSERT OR IGNORE INTO watcha_mail_queue
           (email_hash,email,created_at) VALUES (?,?,?)`)
        .bind(hash, email, now),
    ]);
    const row = await db.prepare(
      `SELECT status, order_no FROM watcha_seats WHERE email_hash=?`)
      .bind(hash).first();
    // The provider access result is not local entitlement fulfillment.
    // Read the durable grant before the public handler may say "granted".
    return row?.status === "granted" && typeof row.order_no === "string" &&
      /^GG\d{8}-[0-9A-F]{6}$/.test(row.order_no) ? row.order_no : false;
  } catch {
    console.log("watcha seat finalize failed (retry on next check)");
    return false;
  }
}
