/* Star lists (#104 / v416): membership reads paginate completely
   (updateUserListsForItem replaces membership, so a partial read
   would kick repos out of untouched lists), total upstream calls
   per request are hard-capped, GET is charged worst-case, new
   lists are private, and the broad `user` scope is accepted only
   from the intent-bound lists incremental consent. Stubbed
   fetch, local only. */
import {
  readLists, onRequestGet, onRequestPost, MAX_UPSTREAM_CALLS,
} from "../site/functions/api/star-lists.js";
import {
  grantPolicy, sessionNeedsReauthorize, makeSessionCookie,
  getSession,
} from "../site/functions/_lib/session.js";
import { onRequestGet as loginGet }
  from "../site/functions/api/auth/login.js";
import { onRequestGet as callbackGet }
  from "../site/functions/api/auth/callback.js";

let fails = 0;
const check = (label, cond) => {
  console.log(label, cond ? "OK" : "FAIL");
  if (!cond) { fails++; process.exitCode = 1; }
};
const repo = (name) => ({ nameWithOwner: name });
const page = (nodes, hasNextPage, endCursor = null) => ({
  pageInfo: { hasNextPage, endCursor }, nodes,
});
let handler = null;
let fetchCount = 0;
globalThis.fetch = async (url, init) => {
  fetchCount++;
  const body = init?.body ? JSON.parse(init.body) : {};
  const data = handler(String(url), body);
  return new Response(JSON.stringify(data?.__raw ?? { data }), {
    status: data?.__status ?? 200,
    headers: { "Content-Type": "application/json" },
  });
};
const gqlOnly = (fn) => (url, body) => fn(body);

/* repo on item page 2 of list A; list B does not contain it */
handler = gqlOnly(({ query, variables }) => {
  if (query.includes("viewer")) return { viewer: { lists: page([
    { id: "A", name: "a", isPrivate: false,
      items: page([repo("x/y")], true, "c1") },
    { id: "B", name: "b", isPrivate: true,
      items: page([repo("x/z")], false) },
  ], false) } };
  if (variables.id === "A" && variables.after === "c1")
    return { node: { items: page([repo("Owner/Repo")], false) } };
  throw new Error("unexpected query " + JSON.stringify(variables));
});
let r = await readLists("tok", "owner/repo");
check("item page 2 membership found (case-insensitive)",
  r.lists?.find((l) => l.id === "A")?.selected === true);
check("other list not selected",
  r.lists?.find((l) => l.id === "B")?.selected === false);

/* containing list on lists page 2 */
handler = gqlOnly(({ query, variables }) => {
  if (query.includes("viewer") && !variables.after)
    return { viewer: { lists: page([
      { id: "A", name: "a", isPrivate: false,
        items: page([repo("x/y")], false) },
    ], true, "lc1") } };
  if (query.includes("viewer") && variables.after === "lc1")
    return { viewer: { lists: page([
      { id: "C", name: "c", isPrivate: false,
        items: page([repo("owner/repo")], false) },
    ], false) } };
  throw new Error("unexpected query " + JSON.stringify(variables));
});
r = await readLists("tok", "owner/repo");
check("lists page 2 read, membership found",
  r.lists?.length === 2 &&
  r.lists.find((l) => l.id === "C")?.selected === true);

/* endless item pages: fail closed, never a partial union, and
   never more than the total-call hard cap upstream */
fetchCount = 0;
handler = gqlOnly(({ query }) => {
  if (query.includes("viewer")) return { viewer: { lists: page([
    { id: "A", name: "a", isPrivate: false,
      items: page([repo("x/y")], true, "c1") },
  ], false) } };
  return { node: { items: page([repo("x/y")], true, "cN") } };
});
r = await readLists("tok", "owner/repo");
check("unbounded items fail closed", r.error === "github" && !r.lists);
check("total upstream calls hard-capped",
  fetchCount <= MAX_UPSTREAM_CALLS);

/* many lists each needing item pages: cap binds across lists */
fetchCount = 0;
handler = gqlOnly(({ query, variables }) => {
  if (query.includes("viewer")) return { viewer: { lists: page(
    Array.from({ length: 100 }, (_, i) => ({
      id: "L" + i, name: "l" + i, isPrivate: false,
      items: page([repo("x/y")], true, "c1"),
    })), false) } };
  return { node: { items: page([repo("x/y")], true, "cN") } };
});
r = await readLists("tok", "owner/repo");
check("cap binds across lists, fail closed",
  r.error === "github" && fetchCount <= MAX_UPSTREAM_CALLS);

/* scope policy: `user` only with lists intent */
check("grantPolicy plain rejects user excess",
  grantPolicy("public_repo,user:follow,user").ok === false &&
  grantPolicy("public_repo,user:follow,user").excess.includes("user"));
check("grantPolicy lists intent accepts user",
  grantPolicy("public_repo,user:follow,user",
    { allowListsScope: true }).ok === true);
check("grantPolicy lists intent still rejects repo/admin",
  grantPolicy("public_repo,user:follow,user,repo",
    { allowListsScope: true }).ok === false &&
  grantPolicy("public_repo,user:follow,user,admin:org",
    { allowListsScope: true }).ok === false);
check("sealed lists session stays valid, legacy broad does not",
  sessionNeedsReauthorize(
    { scopes: ["public_repo", "user:follow", "user"] }) === false &&
  sessionNeedsReauthorize(
    { scopes: ["public_repo", "user:follow", "repo"] }) === true);

const env = { GITHUB_CLIENT_ID: "test-client-id",
  GITHUB_CLIENT_SECRET: "s".repeat(48) };
const coreGrant = "public_repo,read:user,user:follow,notifications,user";
const tokenStub = (url) => String(url).includes("access_token")
  ? { __raw: { access_token: "token-star-lists-0123456789",
      token_type: "bearer", scope: coreGrant,
      refresh_token: "refresh-star-lists-token", expires_in: 28800 } }
  : { __raw: { login: "someone", id: 424270, avatar_url: "" } };

/* plain login: no user requested; a grant carrying user refused */
{
  const login = await loginGet({ env, request: new Request(
    "https://gitgit.songsong.win/api/auth/login",
    { headers: { "cf-connecting-ip": "198.51.110.1" } }) });
  const loc = new URL(login.headers.get("location"));
  check("plain login does not request user scope",
    !loc.searchParams.get("scope").split(" ").includes("user"));
  const cookie = login.headers.getSetCookie()
    .find((c) => c.startsWith("__Host-gg_oauth=")).split(";")[0];
  handler = tokenStub;
  const cb = await callbackGet({ env, request: new Request(
    "https://gitgit.songsong.win/api/auth/callback?code=abc&state=" +
      loc.searchParams.get("state"),
    { headers: { "cf-connecting-ip": "198.51.110.2", Cookie: cookie } }) });
  check("plain-login grant with user refused as scope",
    (cb.headers.get("location") || "")
      .includes("auth=error&reason=scope"));
}

/* lists login: intent sealed in state slot; user grant accepted */
{
  const login = await loginGet({ env, request: new Request(
    "https://gitgit.songsong.win/api/auth/login?lists=1",
    { headers: { "cf-connecting-ip": "198.51.110.3" } }) });
  const loc = new URL(login.headers.get("location"));
  check("lists login requests user scope incrementally",
    loc.searchParams.get("scope").split(" ").includes("user"));
  const cookie = login.headers.getSetCookie()
    .find((c) => c.startsWith("__Host-gg_oauth=")).split(";")[0];
  handler = tokenStub;
  const cb = await callbackGet({ env, request: new Request(
    "https://gitgit.songsong.win/api/auth/callback?code=abc&state=" +
      loc.searchParams.get("state"),
    { headers: { "cf-connecting-ip": "198.51.110.4", Cookie: cookie } }) });
  check("lists-intent grant with user accepted",
    (cb.headers.get("location") || "").includes("auth=ok"));
  const sessCookie = cb.headers.getSetCookie()
    .find((c) => c.startsWith("__Host-gg_session="))?.split(";")[0];
  const sess = sessCookie && await getSession(env, new Request(
    "https://gitgit.songsong.win/",
    { headers: { Cookie: sessCookie } }));
  check("lists session sealed with user scope",
    Array.isArray(sess?.scopes) && sess.scopes.includes("user"));
}

/* GET charging: worst-case priced, bucket drains, then 429 with
   zero further upstream */
{
  const uid = 910000000 + Math.floor(Math.random() * 9999999);
  const cookie = (await makeSessionCookie(env, {
    token: "test-token-0123456789", login: "someone", avatar: "",
    uid, scopes: ["public_repo", "user:follow", "user"],
  })).split(";")[0];
  handler = gqlOnly(() => ({ viewer: { lists: page([], false) } }));
  fetchCount = 0;
  let ok = 0, limited = null;
  for (let i = 0; i < 30; i++) {
    const res = await onRequestGet({ env, request: new Request(
      "https://gitgit.songsong.win/api/star-lists?full_name=owner%2Frepo",
      { headers: { Origin: "https://gitgit.songsong.win",
          "x-gitgit-fetch": "1", Cookie: cookie } }) });
    if (res.status === 200) ok++;
    else { limited = res; break; }
  }
  check("GET charged worst-case: burst bounded then 429",
    ok >= 15 && ok <= 21 && limited?.status === 429 &&
    fetchCount === ok);
}

/* POST create: new list is private, union write includes it */
{
  const uid = 920000000 + Math.floor(Math.random() * 9999999);
  const cookie = (await makeSessionCookie(env, {
    token: "test-token-0123456789", login: "someone", avatar: "",
    uid, scopes: ["public_repo", "user:follow", "user"],
  })).split(";")[0];
  let createQuery = "", updateVars = null;
  handler = (url, body) => {
    if (url.includes("/repos/")) return { __raw: { node_id: "R1" } };
    if (body.query.includes("createUserList")) {
      createQuery = body.query;
      return { createUserList: { list:
        { id: "NEW", name: body.variables.name, isPrivate: true } } };
    }
    if (body.query.includes("updateUserListsForItem")) {
      updateVars = body.variables;
      return { updateUserListsForItem: { user: { login: "someone" } } };
    }
    return { viewer: { lists: page([], false) } };
  };
  const res = await onRequestPost({ env, request: new Request(
    "https://gitgit.songsong.win/api/star-lists", {
      method: "POST",
      headers: { Origin: "https://gitgit.songsong.win",
        "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify(
        { full_name: "owner/repo", create_name: "mine" }),
    }) });
  const data = await res.json().catch(() => null);
  check("new list created private and labelled in response",
    res.status === 200 && data?.created_private === true &&
    createQuery.includes("isPrivate: true") &&
    !createQuery.includes("isPrivate: false"));
  check("union write includes the new private list",
    Array.isArray(updateVars?.listIds) &&
    updateVars.listIds.includes("NEW"));
}

console.log(fails ? `${fails} FAIL` : "star-lists all OK");
