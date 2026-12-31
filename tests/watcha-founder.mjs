/* Founder tier WatchaPay guards: only ¥29 is sellable, missing
   secret fails closed to the WeChat channel, granted/purchase
   shapes are honoured, and no key material ever reaches the
   page. Imports the real handler with a stubbed upstream fetch;
   never calls the real payment platform, never pays. */
import { readFileSync } from "node:fs";
import {
  makeSessionCookie, safeReturnPath, readOauthSlots, sealOauthSlots,
} from "../site/functions/_lib/session.js";
import {
  WATCHA_TIERS, watchaCheckFounder, watchaFounderConfig,
  FOUNDER_SEAT_LIMIT, FOUNDER_SEAT_WARN_AT,
} from "../site/functions/_lib/watcha.js";
import { onRequestGet as loginGet }
  from "../site/functions/api/auth/login.js";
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
check("WeChat-paid told not to buy again, no seat count that goes stale",
  dl.includes("已微信付过的不要重复购买") &&
  dl.includes("Already paid via WeChat? Do not buy again.") &&
  !/\d+\s*席|\d+ seats|\d+ founder/.test(dl + dlJs));
const noteZh = [...dl.matchAll(/<p class="note" data-zh="([^"]*)"/g)]
  .map((m) => m[1]);
check("download notes stay short (zh <= 110 chars each)",
  noteZh.length >= 2 && noteZh.every((t) => t.length <= 110));
check("short founder copy, zh+en, passphrase demoted",
  dl.includes("已微信付过的不要重复购买。早鸟、正式、30 天版上架后再开，网页版免费。") &&
  dl.includes("Already paid via WeChat? Do not buy again.") &&
  dl.includes(".founder-login a{flex:none") &&
  dl.includes("支付宝口令仅自愿支持，不是购买入口。网页永远免费。"));
const appJs = read("site/app.js");
check("app.js download entry states Alipay+WeChat dual channel",
  appJs.includes("创始档支付宝/微信双通道") &&
  appJs.includes("founder tier via Alipay or WeChat"));
check("ledger SQL: unique index + insert-or-ignore + manual bindings",
  lib.includes("CREATE TABLE IF NOT EXISTS watcha_entitlements") &&
  lib.includes("UNIQUE(github_uid, entitlement_id)") &&
  lib.includes("INSERT OR IGNORE INTO watcha_entitlements") &&
  lib.includes("CREATE TABLE IF NOT EXISTS founder_manual_bindings"));
check("seat brake constants: limit and warn only, no published manual count",
  FOUNDER_SEAT_LIMIT === 200 && FOUNDER_SEAT_WARN_AT === 180);
check("WeChat manual fallback retained",
  dl.includes("qr-wechat-pay.jpg") && dl.includes("微信购买 · ¥29") && dl.includes("支付宝购买 · ¥29"));
check("other tiers stated not on sale yet",
  dl.includes("上架后再开"));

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
let reqIp = 0;
const req = (body, withCookie = true) => new Request(
  "https://gitgit.songsong.win/api/watcha/founder", {
    method: "POST",
    headers: { Origin: "https://gitgit.songsong.win",
      "cf-connecting-ip": "203.0.113." + (++reqIp),
      "Content-Type": "application/json",
      ...(withCookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify({ email: "buyer@example.com", ...body }),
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
/* In-memory D1 stand-in honouring the ledger SQL shapes and the
   UNIQUE(github_uid, entitlement_id) ignore-on-conflict rule. */
function fakeDb(seedWatcha = 0, manualEmails = [], seedSeats = 0) {
  const rows = new Map(); const seats = new Map(); const queue = new Map();
  for (let i = 0; i < seedWatcha; i++)
    seats.set("seed" + i, { status: "granted" });
  const db = {
    rows, seats, queue,
    prepare(sql) {
      return { async run() { return { success: true }; },
        async first() { return this.bind().first(); }, bind(...args) { return {
        async first() {
          if (sql.includes("FROM watcha_seats WHERE email_hash"))
            return seats.get(args[0]) || null;
          if (sql.includes("FROM seat_contacts"))
            return { n: manualEmails.includes(args[0]) ? 1 : 0 };
          if (sql.includes("FROM seats")) return { n: seedSeats };
          if (sql.includes("AS settled")) {
            let settled = 0, reserved = 0;
            for (const [k, v] of seats) {
              if (v.status === "granted" || v.status === "refunded") settled++;
              if (v.status === "pending" && k !== args[1]) reserved++;
            }
            return { settled, reserved };
          }
          return null;
        },
        async run() {
          if (sql.includes("INSERT OR IGNORE INTO watcha_entitlements"))
            rows.set(args[0] + "|" + args[1], args[2]);
          else if (sql.includes("INSERT INTO watcha_seats")) {
            const cur = seats.get(args[0]);
            if (sql.includes("'granted', ?"))
              seats.set(args[0], { status: "granted", email: args[1],
                order_no: cur?.order_no || args[4] });
            else if (!cur || cur.status !== "granted")
              seats.set(args[0], { status: "pending", email: args[1],
                order_no: cur?.order_no || args[4] });
          } else if (sql.includes("INSERT OR IGNORE INTO watcha_mail_queue"))
            if (!queue.has(args[0])) queue.set(args[0], args[1]);
          return { success: true };
        },
      }; } };
    },
    async batch(stmts) { for (const st of stmts) await st.run(); },
  };
  return db;
}
const env = { ...baseEnv, WATCHA_API_KEY: "test-key-0123456789abcdef",
  ADMIN_DB: fakeDb() };
upstream = [];
const badEmail = await founderPost(
  { env, request: req({ email: "nope" }, false) });
check("bad email -> 400, zero upstream",
  badEmail.status === 400 && upstream.length === 0);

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
check("upstream fixed endpoint, founder id, email-hash user id",
  upstream[0].url === "https://pay.watcha.cn/v1/entitlements/access" &&
  sent.entitlement_id === WATCHA_TIERS.founder.entitlementId &&
  /^email:[0-9a-f]{64}$/.test(sent.user_id));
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

/* granted after payment: lands in the ledger exactly once */
globalThis.fetch = async () => Response.json({ access: "granted" });
const granted = await founderPost({ env, request: req({ intent: "check" }) });
const grantedBody = await granted.json();
check("granted passes through and records one ledger seat",
  granted.status === 200 && grantedBody.access === "granted" &&
  env.ADMIN_DB.seats.size === 1 && env.ADMIN_DB.queue.size === 1);
check("granted carries a real persisted order number",
  /^GG\d{8}-[0-9A-F]{6}$/.test(grantedBody.order_no || "") &&
  [...env.ADMIN_DB.seats.values()][0].order_no === grantedBody.order_no);
let upstreamAfterGrant = 0;
globalThis.fetch = async () => {
  upstreamAfterGrant++; return Response.json({ access: "granted" });
};
const again = await founderPost({ env, request: req({ intent: "purchase" }) });
const againBody = await again.json();
check("repeat purchase -> already_granted, no upstream, still one seat",
  againBody.access === "already_granted" &&
  upstreamAfterGrant === 0 && env.ADMIN_DB.seats.size === 1);
check("already_granted does not leak the order number",
  !againBody.order_no);

/* manual WeChat seat bound to this uid: never sold a second seat */
const manualEnv = { ...env, ADMIN_DB: fakeDb(0, ["buyer@example.com"]) };
upstreamAfterGrant = 0;
const manualBuy = await founderPost(
  { env: manualEnv, request: req({ intent: "purchase" }) });
check("manual-bound account -> already_granted, zero upstream",
  (await manualBuy.json()).access === "already_granted" &&
  upstreamAfterGrant === 0);

/* 200 brake: fictional manual count (env/private ledger, never a
   published constant) + recorded grants reaching the limit = sold out */
const soldEnv = { ...env, ADMIN_DB: fakeDb(190, [], 10) };
globalThis.fetch = async () => Response.json({
  access: "purchase_required",
  purchase: { url: "https://pay.example/checkout" } });
const sold = await founderPost(
  { env: soldEnv, request: req({ intent: "purchase" }) });
const soldBody = await sold.json();
check("at 200 seats purchase -> sold_out, no purchase link",
  soldBody.access === "sold_out" && soldBody.purchasable === false &&
  !soldBody.purchase);
const soldCheck = await founderPost(
  { env: soldEnv, request: req({ intent: "check" }) });
check("sold out check still answers purchase_required (no link)",
  (await soldCheck.json()).access === "purchase_required");
globalThis.fetch = async () => Response.json({ access: "granted" });
const paidAtCap = await founderPost(
  { env: soldEnv, request: req({ intent: "check" }) });
check("already-paid buyer at cap still sees granted, seat recorded",
  (await paidAtCap.json()).access === "granted" &&
  soldEnv.ADMIN_DB.seats.size === 191);

/* ledger unavailable: purchase fails closed, check still grants */
const noDbEnv = { ...baseEnv, WATCHA_API_KEY: "test-key-0123456789abcdef" };
let noDbUpstream = 0;
globalThis.fetch = async () => {
  noDbUpstream++; return Response.json({ access: "granted" });
};
const noDbBuy = await founderPost(
  { env: noDbEnv, request: req({ intent: "purchase" }) });
check("no DB -> purchase 502 wechat fallback, zero upstream",
  noDbBuy.status === 502 && (await noDbBuy.json()).fallback === "wechat" &&
  noDbUpstream === 0);
const noDbCheck = await founderPost(
  { env: noDbEnv, request: req({ intent: "check" }) });
check("no DB -> check also fails closed, zero upstream",
  noDbCheck.status === 502 && noDbUpstream === 0);

/* provider granted but durable finalize fails: 202 pending, never
   granted, never purchasable (no second payment path reopens) */
const failDb = fakeDb();
const realBatch = failDb.batch.bind(failDb);
let batchCalls = 0;
failDb.batch = async (stmts) => {
  if (++batchCalls > 1) throw new Error("d1 down");
  return realBatch(stmts);
};
globalThis.fetch = async () => Response.json({ access: "granted" });
const pending = await founderPost(
  { env: { ...env, ADMIN_DB: failDb }, request: req({ intent: "check" }) });
const pendingBody = await pending.json();
check("finalize failure -> 202 payment_pending_confirmation, not purchasable",
  pending.status === 202 &&
  pendingBody.access === "payment_pending_confirmation" &&
  pendingBody.purchasable === false && !pendingBody.purchase &&
  !pendingBody.order_no);
check("download page closes both pay paths on 202 pending",
  dlJs.includes("payment_pending_confirmation") &&
  dlJs.includes("noMorePayment"));
check("buy network failure cannot reopen pay paths after 202/granted",
  (dlJs.match(/state === "paymentPending" \|\| state === "granted"/g) || [])
    .length >= 2);

/* hostile/garbled upstream fails closed to WeChat (fresh ledger:
   the shared env uid is already granted by now) */
const freshEnv = { ...env, ADMIN_DB: fakeDb() };
globalThis.fetch = async () => Response.json({ access: "purchase_required",
  purchase: { url: "javascript:alert(1)", qr_code_url: "data:text/html,x" } });
const hostile = await founderPost({ env: freshEnv, request: req({}) });
check("bad purchase schemes dropped -> 502 wechat fallback",
  hostile.status === 502 && (await hostile.json()).fallback === "wechat");
globalThis.fetch = async () => { throw new Error("down"); };
const down = await founderPost({ env: freshEnv, request: req({}) });
check("upstream down -> 502, no crash", down.status === 502);
globalThis.fetch = async () => new Response("nope", { status: 500 });
const five = await founderPost({ env: freshEnv, request: req({}) });
check("upstream 500 -> 502, no crash", five.status === 502);

/* lib-level: missing key never fetches */
let libCalls = 0;
const libRes = await watchaCheckFounder({}, "github:1",
  async () => { libCalls++; return Response.json({ access: "granted" }); });
check("lib missing key fails closed without fetching",
  libRes.ok === false && libRes.configured === false && libCalls === 0);

/* login return whitelist: only exact /download survives */
check("safeReturnPath accepts only /download",
  safeReturnPath("/download") === "/download" &&
  ["/", "//evil.example", "https://evil.example", "/downloadx",
   "/download?x=1", "\\evil", "", null, undefined]
    .every((v) => safeReturnPath(v) === null));
const slotEnv = { ...baseEnv };
const sealed = await sealOauthSlots(slotEnv, {
  stateok123: { verifier: "v".repeat(48),
    exp: Math.floor(Date.now() / 1000) + 600, returnTo: "/download" },
  stateevil1: { verifier: "v".repeat(48),
    exp: Math.floor(Date.now() / 1000) + 600,
    returnTo: "https://evil.example" },
});
const slotsBack = await readOauthSlots(slotEnv, new Request(
  "https://gitgit.songsong.win/api/auth/callback",
  { headers: { Cookie: sealed.split(";")[0] } }));
check("sealed slot keeps /download, drops external return",
  slotsBack.stateok123?.returnTo === "/download" &&
  slotsBack.stateevil1 && !("returnTo" in slotsBack.stateevil1));
const loginRes = await loginGet({ env: slotEnv, request: new Request(
  "https://gitgit.songsong.win/api/auth/login?return=%2Fdownload") });
const loginState = new URL(loginRes.headers.get("location"))
  .searchParams.get("state");
const loginSlots = await readOauthSlots(slotEnv, new Request(
  "https://gitgit.songsong.win/api/auth/callback",
  { headers: { Cookie: loginRes.headers.get("set-cookie").split(";")[0] } }));
check("login ?return=/download seals return into its state slot",
  loginRes.status === 302 &&
  loginSlots[loginState]?.returnTo === "/download");
const evilLogin = await loginGet({ env: slotEnv, request: new Request(
  "https://gitgit.songsong.win/api/auth/login?return=https%3A%2F%2Fevil.example") });
const evilState = new URL(evilLogin.headers.get("location"))
  .searchParams.get("state");
const evilSlots = await readOauthSlots(slotEnv, new Request(
  "https://gitgit.songsong.win/api/auth/callback",
  { headers: { Cookie: evilLogin.headers.get("set-cookie").split(";")[0] } }));
check("login external return is ignored, never sealed or reflected",
  evilSlots[evilState] && !("returnTo" in evilSlots[evilState]) &&
  !evilLogin.headers.get("location").includes("evil"));
check("download page login link carries return=/download",
  dlJs.includes("/api/auth/login?return=%2Fdownload"));
check("callback re-validates return before redirecting",
  read("site/functions/api/auth/callback.js")
    .includes("safeReturnPath(pending.returnTo)") &&
  read("site/functions/api/auth/callback.js")
    .includes("https://gitgit.songsong.win/download?auth=ok"));

/* v450: transient failure must never dead-end as 确认失败 —
   client retries once, server wrapper converts throws to the
   fail-closed 502 fallback JSON. */
check("download purchase call retries once on transient failure",
  dlJs.includes("retryCall") && dlJs.includes("res.status >= 500"));
check("founder endpoint wraps throws into 502 fallback",
  read("site/functions/api/watcha/founder.js")
    .includes("try { return await handleFounder(ctx); }"));

console.log(fails ? `watcha-founder ${fails} FAIL` : "watcha-founder all OK");
