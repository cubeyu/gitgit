/* Founder tier WatchaPay guards: only ¥29 is sellable, missing
   secret fails closed to the WeChat channel, granted/purchase
   shapes are honoured, and no key material ever reaches the
   page. Imports the real handler with a stubbed upstream fetch;
   never calls the real payment platform, never pays. */
import { readFileSync } from "node:fs";
import { makeSessionCookie } from "../site/functions/_lib/session.js";
import { WATCHA_TIERS, watchaCheckFounder, watchaFounderConfig }
  from "../site/functions/_lib/watcha.js";
import { onRequestPost as founderPost }
  from "../site/functions/api/watcha/founder.js";

let fails = 0;
const check = (label, cond) => {
  console.log(label, cond ? "OK" : "FAIL");
  if (!cond) { fails++; process.exitCode = 1; }
};
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const dl = read("site/download.html");
const dlJs = read("site/download.js");
const lib = read("site/functions/_lib/watcha.js");
const handler = read("site/functions/api/watcha/founder.js");

/* --- tier preset: founder only --- */
check("founder tier purchasable ¥29 with entitlement",
  WATCHA_TIERS.founder.purchasable === true &&
  WATCHA_TIERS.founder.priceCny === 29 &&
  /^ent_[a-z0-9]+$/.test(WATCHA_TIERS.founder.entitlementId));
check("¥49/¥88/¥12 preset but not purchasable, no entitlement",
  [WATCHA_TIERS.earlyBird, WATCHA_TIERS.standard, WATCHA_TIERS.pass30]
    .every((t) => t.purchasable === false && t.entitlementId === null));
check("exactly one buy entry on download page, founder only",
  (dl.match(/data-watcha-buy=/g) || []).length === 1 &&
  dl.includes('data-watcha-buy="founder"'));
check("no buy entry attached to other tiers",
  !/data-watcha-buy="(earlyBird|standard|pass30)"/.test(dl + dlJs) &&
  !/earlyBird|pass30/.test(dlJs));
check("entitlement id stays server-side, never on the page",
  !dl.includes(WATCHA_TIERS.founder.entitlementId) &&
  !dlJs.includes(WATCHA_TIERS.founder.entitlementId));
check("no key material in page, client script or server code",
  !/wpay_|WATCHA_API_KEY\s*=\s*["']/.test(dl + dlJs + lib + handler));
check("19 WeChat seats told not to buy again, no double charge",
  dl.includes("19 席不要重复购买") && dl.includes("不重复收费"));
check("WeChat manual fallback retained",
  dl.includes("qr-wechat-pay.jpg") && dl.includes("人工兜底"));
check("other tiers stated not on sale yet",
  dl.includes("暂未开售"));

/* --- config fail-closed --- */
check("missing key = not configured", watchaFounderConfig({}) === null);
check("short key = not configured",
  watchaFounderConfig({ WATCHA_API_KEY: "short" }) === null);
check("present key = configured",
  watchaFounderConfig({ WATCHA_API_KEY: "test-key-0123456789abcdef" }) !== null);

const baseEnv = {
  GITHUB_CLIENT_ID: "test-client-id",
  GITHUB_CLIENT_SECRET: "test-client-secret-0123456789",
  SESSION_SECRET: "test-session-secret-0123456789",
};
const uid = 910000000 + Math.floor(Math.random() * 9999999);
const cookie = (await makeSessionCookie(baseEnv, {
  token: "test-token-0123456789", login: "someone", avatar: "", uid,
  scopes: ["public_repo", "read:user", "user:follow"],
})).split(";")[0];
const req = (body, withCookie = true) => new Request(
  "https://gitgit.songsong.win/api/watcha/founder", {
    method: "POST",
    headers: { Origin: "https://gitgit.songsong.win",
      "Content-Type": "application/json",
      ...(withCookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });

/* missing secret: 503 fallback, zero upstream calls, no crash */
let upstream = [];
globalThis.fetch = async (url, init) => {
  upstream.push({ url: String(url), init });
  return new Response("{}", { status: 200 });
};
const noKey = await founderPost({ env: { ...baseEnv }, request: req({}) });
const noKeyBody = await noKey.json();
check("missing WATCHA_API_KEY -> 503 wechat fallback, zero upstream",
  noKey.status === 503 && noKeyBody.fallback === "wechat" &&
  upstream.length === 0);

/* anonymous with key configured: login first, zero upstream */
const env = { ...baseEnv, WATCHA_API_KEY: "test-key-0123456789abcdef" };
upstream = [];
const anon = await founderPost({ env, request: req({}, false) });
check("anonymous -> 401 login_required, zero upstream",
  anon.status === 401 && (await anon.json()).access === "login_required" &&
  upstream.length === 0);

/* purchase_required: hosted link + QR pass through, identity bound */
upstream = [];
globalThis.fetch = async (url, init) => {
  upstream.push({ url: String(url), init });
  return Response.json({ access: "purchase_required", purchase: {
    url: "https://pay.example/checkout", qr_code_url: "https://pay.example/qr.png",
  } });
};
const buy = await founderPost({ env, request: req({ intent: "purchase" }) });
const buyBody = await buy.json();
const sent = JSON.parse(upstream[0].init.body);
check("purchase_required returns url+qr",
  buy.status === 200 && buyBody.access === "purchase_required" &&
  buyBody.purchase.url === "https://pay.example/checkout" &&
  buyBody.purchase.qr_code_url === "https://pay.example/qr.png");
check("upstream is the fixed entitlement endpoint, founder id, github uid",
  upstream[0].url === "https://pay.watcha.cn/v1/entitlements/access" &&
  sent.entitlement_id === WATCHA_TIERS.founder.entitlementId &&
  sent.user_id === "github:" + uid);
check("key sent only as Bearer header, redirects not followed",
  upstream[0].init.headers.Authorization ===
    "Bearer test-key-0123456789abcdef" &&
  upstream[0].init.redirect === "manual");
check("key never echoed to the client",
  !JSON.stringify(buyBody).includes("test-key"));

/* check intent never returns a purchase link */
const recheck = await founderPost({ env, request: req({ intent: "check" }) });
const recheckBody = await recheck.json();
check("check intent withholds purchase link",
  recheckBody.access === "purchase_required" && !recheckBody.purchase);

/* granted after payment */
globalThis.fetch = async () => Response.json({ access: "granted" });
const granted = await founderPost({ env, request: req({ intent: "check" }) });
check("granted passes through",
  granted.status === 200 && (await granted.json()).access === "granted");

/* hostile/garbled upstream fails closed to WeChat */
globalThis.fetch = async () => Response.json({ access: "purchase_required",
  purchase: { url: "javascript:alert(1)", qr_code_url: "data:text/html,x" } });
const hostile = await founderPost({ env, request: req({}) });
check("bad purchase schemes dropped -> 502 wechat fallback",
  hostile.status === 502 && (await hostile.json()).fallback === "wechat");
globalThis.fetch = async () => { throw new Error("down"); };
const down = await founderPost({ env, request: req({}) });
check("upstream down -> 502, no crash", down.status === 502);
globalThis.fetch = async () => new Response("nope", { status: 500 });
const five = await founderPost({ env, request: req({}) });
check("upstream 500 -> 502, no crash", five.status === 502);

/* lib-level: missing key never fetches */
let libCalls = 0;
const libRes = await watchaCheckFounder({}, "github:1",
  async () => { libCalls++; return Response.json({ access: "granted" }); });
check("lib missing key fails closed without fetching",
  libRes.ok === false && libRes.configured === false && libCalls === 0);

console.log(fails ? `watcha-founder ${fails} FAIL` : "watcha-founder all OK");
