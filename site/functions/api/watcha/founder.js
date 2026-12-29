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
 * The other tiers (¥49/¥88/¥12) have no endpoint and no page
 * entry; they are preset in _lib/watcha.js only.
 */
import {
  json, sameOrigin, sessionGate, readJsonBody, chargeUid,
  rateLimitedResponse,
} from "../../_lib/session.js";
import { watchaCheckFounder, watchaFounderConfig } from "../../_lib/watcha.js";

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
  const result = await watchaCheckFounder(env, "github:" + gate.sess.uid);
  const headers = gate.headers || [];
  if (!result.ok)
    return json({ error: "watcha_unavailable", access: "unavailable",
      fallback: "wechat" }, 502, headers);
  if (result.access === "granted")
    return json({ access: "granted", tier: "founder", price_cny: 29 },
      200, headers);
  /* purchase_required */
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
