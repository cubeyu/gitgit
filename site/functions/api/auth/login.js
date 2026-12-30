/* GET /api/auth/login — start GitHub OAuth (Authorization Code + PKCE).
   state + code_verifier are sealed into a 10-minute httpOnly cookie;
   nothing is written to KV, so callback verification cannot lose a race
   against KV eventual consistency. */
import {
  json, REDIRECT_URI, OAUTH_SCOPE, LISTS_SCOPE, safeReturnPath,
  randomToken, pkceChallenge, secretConfig,
  chargeIp, rateLimitedResponse, readOauthSlots, sealOauthSlots,
} from "../../_lib/session.js";

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const query = url.searchParams;
  /* #167: the OAuth callback is fixed on the canonical host, so a
     state cookie set on the pages.dev mirror can never be read back
     there and login always dies as reason=state. Start web login on
     the canonical host instead, carrying only the whitelisted
     lists/return intents; device-code sign-in stays on the mirror
     for networks that cannot reach the main site. */
  if (url.hostname === "gitgit.pages.dev") {
    const target = new URL("https://gitgit.songsong.win/api/auth/login");
    if (query.get("lists") === "1") target.searchParams.set("lists", "1");
    const returnTo = safeReturnPath(query.get("return"));
    if (returnTo) target.searchParams.set("return", returnTo);
    return new Response(null, {
      status: 302,
      headers: { Location: target.toString(), "Cache-Control": "no-store" },
    });
  }
  const retry = chargeIp(request, "auth", 1); /* v203 OAuth brake */
  if (retry !== null) return rateLimitedResponse(retry);
  /* v183: absent OR half-broken secret config is the same 503 —
     sealing with a too-short SESSION_SECRET used to throw a 500 */
  const cfg = secretConfig(env);
  if (!cfg.oauthConfigured || cfg.halfBroken) {
    return json({ error: "not_configured", message: "GitHub 登录即将开放" }, 503);
  }
  const state = randomToken(32);
  const verifier = randomToken(48);
  const challenge = await pkceChallenge(verifier);
  /* v218 multi-slot: keep other tabs' pending states alive */
  const slots = await readOauthSlots(env, request).catch(() => ({}));
  /* v228 15min state: CN authorize page can crawl; 10min expired
     mid-consent and callback failed as state/token confusion */
  /* v416 incremental consent: ?lists=1 is the ONLY path that asks
     for the broad `user` scope (star-list writes), and the intent
     is sealed into this state slot so the callback can tell a
     lists grant from a plain-login grant carrying excess `user`. */
  const listsIntent = query.get("lists") === "1";
  /* v446: ?return=/download (exact whitelist) rides the sealed
     state slot so the download page login lands back on
     /download; every other value is ignored, never reflected. */
  const returnTo = safeReturnPath(query.get("return"));
  slots[state] = { verifier, exp: Math.floor(Date.now() / 1000) + 900,
    ...(listsIntent ? { intent: "lists" } : {}),
    ...(returnTo ? { returnTo } : {}) };
  const cookie = await sealOauthSlots(env, slots);
  const params = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: listsIntent ? `${OAUTH_SCOPE} ${LISTS_SCOPE}` : OAUTH_SCOPE,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    allow_signup: "true",
  });
  return new Response(null, {
    status: 302,
    headers: {
      Location: `https://github.com/login/oauth/authorize?${params}`,
      "Set-Cookie": cookie,
      "Cache-Control": "no-store",
    },
  });
}
