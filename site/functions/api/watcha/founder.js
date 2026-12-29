/* POST /api/watcha/founder — founder tier (¥29 lifetime)
   entitlement check / Alipay purchase entry via WatchaPay.
 *
 * Body: { intent: "purchase" | "check" } (default "purchase").
 * "check" re-queries after payment and never returns a purchase
 * link, so polling cannot mint fresh payment entries.
 *
 * Identity is the signed-in GitHub account: the entitlement is
 * bound to `github:<uid>` (immutable numeric id, never the
 * login string), so the same account re-checking later — web
 * or client — sees granted. Anonymous visitors get 401 and the
 * page routes them through GitHub sign-in first.
 *
 * Fail-closed ladder, every rung degrades to the WeChat manual
 * channel on the page instead of selling anything:
 *   no WATCHA_API_KEY secret -> 503 watcha_not_configured
 *   upstream error/bad shape -> 502 watcha_unavailable
 *   purchase_required but no usable purchase link -> 502
 * Granted entitlements land in the D1 ledger (unique per uid),
 * already-granted / manually-bound accounts get
 * access:"already_granted", and at 200 seats (20 manual +
 * recorded grants) new purchase links stop with
 * access:"sold_out".
 * The other tiers (¥49/¥88/¥12) have no endpoint and no page
 * entry; they are preset in _lib/watcha.js only.
 */
import {
  json, sameOrigin, sessionGate, readJsonBody, chargeUid,
  rateLimitedResponse,
} from "../../_lib/session.js";
import {
  watchaCheckFounder, watchaFounderConfig,
  founderLedgerState, recordWatchaGranted,
} from "../../_lib/watcha.js";

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "cross-origin" }, 403);
  /* Config first: with no secret the page must degrade to the
     WeChat channel immediately, signed in or not — and no
     upstream call is ever made without a key. */
  if (!watchaFounderConfig(env))
    return json({ error: "watcha_not_configured", access: "unavailable",
      fallback: "wechat" }, 503);
  const body = await readJsonBody(request, 1024);
  const intent = body?.intent === undefined ? "purchase" : body.intent;
  if (intent !== "purchase" && intent !== "check")
    return json({ error: "bad intent" }, 400);
  const gate = await sessionGate(env, request);
  if (gate.response) {
    /* Page needs to tell "sign in first" apart from other 401s. */
    if (gate.response.status === 401)
      return json({ error: "login_required", access: "login_required" }, 401);
    return gate.response;
  }
  const retry = chargeUid(gate.sess.uid, [["core", 2]]);
  if (retry !== null) return rateLimitedResponse(retry);
  const headers = gate.headers || [];
  /* Seat ledger before any purchase link: an account already
     granted (WatchaPay row) or bound to a manual WeChat seat is
     never sold a second founder seat. No ledger (missing DB
     binding / D1 failure) fails closed for purchase; a check may
     still ask upstream so a paid user is never told to re-pay. */
  let ledger = null;
  try { ledger = await founderLedgerState(env, gate.sess.uid); }
  catch { ledger = null; }
  if (ledger?.alreadyGranted)
    return json({ access: "already_granted", tier: "founder",
      price_cny: 29, purchasable: false }, 200, headers);
  if (intent === "purchase" && !ledger)
    return json({ error: "watcha_unavailable", access: "unavailable",
      fallback: "wechat" }, 502, headers);
  if (ledger?.nearLimit)
    console.log("founder seats near limit: total=" + ledger.total +
      " (manual + watcha ledger)");
  const result = await watchaCheckFounder(env, "github:" + gate.sess.uid);
  if (!result.ok)
    return json({ error: "watcha_unavailable", access: "unavailable",
      fallback: "wechat" }, 502, headers);
  if (result.access === "granted") {
    /* 落账: one D1 row per account (unique index); a write
       failure never un-grants the buyer, it is audit-logged and
       retried on the next check. */
    await recordWatchaGranted(env, gate.sess.uid);
    return json({ access: "granted", tier: "founder", price_cny: 29 },
      200, headers);
  }
  /* purchase_required */
  if (intent === "check")
    return json({ access: "purchase_required", tier: "founder",
      price_cny: 29 }, 200, headers);
  /* 200 brake: manual seats + recorded WatchaPay grants. Checked
     after upstream so someone who already paid still sees
     granted above; only new purchase links stop. */
  if (ledger.soldOut)
    return json({ access: "sold_out", tier: "founder",
      price_cny: 29, purchasable: false }, 200, headers);
  const purchase = result.purchase || {};
  if (!purchase.url && !purchase.qr_code_url)
    return json({ error: "watcha_unavailable", access: "unavailable",
      fallback: "wechat" }, 502, headers);
  return json({ access: "purchase_required", tier: "founder",
    price_cny: 29, purchase }, 200, headers);
}
