/* POST /api/watcha/founder — founder tier (¥29 lifetime),
   full-auto claim-email flow via WatchaPay.
   Body: { intent:"purchase"|"check", email }.
   Buyer fills a claim email (page confirms it first); the
   entitlement binds to that email (HMAC user_id upstream,
   plaintext only in the private admin D1). GitHub sign-in is
   optional: a signed-in buyer's uid binds to the seat too.
   "check" never returns a purchase link. Fail-closed ladder:
   no key 503, bad email 400, ledger/upstream failure 502 —
   every rung degrades to the WeChat manual channel, never
   sells blind. Already-granted / manual-ledger emails and
   the 200 brake stop new links; granted finalizes one seat
   row + one confirmation-mail queue row (idempotent). */
import {
  json, sameOrigin, sessionGate, readJsonBody, chargeIp,
  rateLimitedResponse,
} from "../../_lib/session.js";
import {
  watchaCheckFounder, watchaFounderConfig, normalizeEmail,
  emailHash, founderEmailState, reserveWatchaSeat,
  finalizeWatchaSeat, founderLedgerState,
} from "../../_lib/watcha.js";

export async function onRequestPost(ctx) {
  /* Never leak a bare 500 HTML page to the download page: any
     unexpected throw becomes the same fail-closed 502 the page
     already degrades to the WeChat manual channel for. */
  try { return await handleFounder(ctx); }
  catch {
    return json({ error: "watcha_unavailable", access: "unavailable",
      fallback: "wechat" }, 502);
  }
}

async function handleFounder({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "cross-origin" }, 403);
  if (!watchaFounderConfig(env))
    return json({ error: "watcha_not_configured", access: "unavailable",
      fallback: "wechat" }, 503);
  const body = await readJsonBody(request, 1024);
  const intent = body?.intent === undefined ? "purchase" : body.intent;
  if (intent !== "purchase" && intent !== "check")
    return json({ error: "bad intent" }, 400);
  const retry = chargeIp(request, intent === "purchase" ? "write" : "light",
    intent === "purchase" ? 6 : 2);
  if (retry !== null) return rateLimitedResponse(retry);
  const email = normalizeEmail(body?.email);
  if (!email)
    return json({ error: "bad_email", access: "bad_email" }, 400);
  /* Optional GitHub binding: signed-in uid rides along, an
     anonymous buyer is never blocked. */
  let githubUid = null, headers = [];
  try {
    const gate = await sessionGate(env, request);
    if (!gate.response && gate.sess?.uid) {
      githubUid = gate.sess.uid; headers = gate.headers || [];
    }
  } catch { /* anonymous purchase proceeds */ }
  const hash = await emailHash(env, email);
  let state = null;
  try { state = await founderEmailState(env, email, hash); }
  catch { state = null; }
  if (state?.alreadyGranted)
    return json({ access: "already_granted", tier: "founder",
      price_cny: 29, purchasable: false }, 200, headers);
  if (!state)
    return json({ error: "watcha_unavailable", access: "unavailable",
      fallback: "wechat" }, 502, headers);
  if (githubUid) {
    try {
      const legacy = await founderLedgerState(env, githubUid);
      if (legacy?.alreadyGranted)
        return json({ access: "already_granted", tier: "founder",
          price_cny: 29, purchasable: false }, 200, headers);
    } catch { /* legacy ledger unreadable: email ledger stands */ }
  }
  if (intent === "purchase") {
    if (state.soldOut)
      return json({ access: "sold_out", tier: "founder",
        price_cny: 29, purchasable: false }, 200, headers);
    let reserved = false;
    try {
      reserved = await reserveWatchaSeat(env, email, hash, state.manualTotal);
    }
    catch {
      return json({ error: "watcha_unavailable", access: "unavailable",
        fallback: "wechat" }, 502, headers);
    }
    if (!reserved)
      return json({ access: "sold_out", tier: "founder",
        price_cny: 29, purchasable: false }, 200, headers);
  } else if (state.row?.status === "pending") {
    /* Renew the reservation while the buyer pays/checks, so a
       slow payment cannot lose its seat to the brake. */
    try { await reserveWatchaSeat(env, email, hash, state.manualTotal); }
    catch { /* check still answers from upstream truth */ }
  }
  const result = await watchaCheckFounder(env, "email:" + hash);
  if (!result.ok)
    return json({ error: "watcha_unavailable", access: "unavailable",
      fallback: "wechat" }, 502, headers);
  if (result.access === "granted") {
    const orderNo = await finalizeWatchaSeat(env, email, hash);
    if (!orderNo)
      return json({ access: "payment_pending_confirmation", tier: "founder",
        price_cny: 29, purchasable: false }, 202, headers);
    return json({ access: "granted", tier: "founder", price_cny: 29,
      order_no: orderNo }, 200, headers);
  }
  if (intent === "check")
    return json({ access: "purchase_required", tier: "founder",
      price_cny: 29 }, 200, headers);
  const purchase = result.purchase || {};
  if (!purchase.url && !purchase.qr_code_url)
    return json({ error: "watcha_unavailable", access: "unavailable",
      fallback: "wechat" }, 502, headers);
  return json({ access: "purchase_required", tier: "founder",
    price_cny: 29, purchase }, 200, headers);
}
