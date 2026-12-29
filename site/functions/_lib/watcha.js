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
