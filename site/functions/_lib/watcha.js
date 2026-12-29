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
