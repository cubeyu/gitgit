/* /api/star-lists — sync the viewer's GitHub star lists (UserList).
   REST has no list endpoints; GraphQL only. Writing lists requires
   the broad `user` scope, which login deliberately does not bundle:
   it is requested incrementally (?lists=1, intent sealed into the
   OAuth state slot) only when the user opens the list picker.
   updateUserListsForItem REPLACES membership, so every write first
   reads current membership and unions — never kicks the repo out
   of lists the user did not touch. New lists are created PRIVATE.
   Every request is charged worst-case (the hard upstream cap
   below) against the per-uid core bucket, GET included. */
import {
  json, ghFetch, validFullName, readJsonBody, sameOrigin,
  sessionGate, attachGate, chargeUid, rateLimitedResponse, strictQuery,
  coalescePrivate, tokenSlot,
} from "../_lib/session.js";

/* v416 hard cap on TOTAL upstream calls per request. Pagination
   alone was not a cap: 1000 lists x 50 item pages could burn tens
   of thousands of GraphQL calls from one picker open. The budget
   is shared across the whole request; running out fails closed
   ({error}) instead of writing a partial union. Requests are
   charged this worst case up front (core bucket), so the refill
   rate bounds sustained upstream spend per uid. */
export const MAX_UPSTREAM_CALLS = 12;

async function gql(token, query, variables, budget) {
  if (!budget || budget.left <= 0) return { error: "github" };
  budget.left--;
  const res = await ghFetch(token, "/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
    timeoutMs: 6000,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) return { error: "github", status: res.status };
  const errs = Array.isArray(data.errors) ? data.errors : [];
  if (errs.some((e) => e?.type === "INSUFFICIENT_SCOPES" ||
      /requires.*scope|INSUFFICIENT/i.test(e?.message || "")))
    return { error: "needs_reauth" };
  if (errs.length) return { error: "github" };
  return { data: data.data };
}

/* Membership must be read COMPLETELY before any write: the update
   mutation replaces membership, so a repo sitting past the first
   100 items of a list (or in a list past the first 100 lists) would
   be silently kicked out by a union built from page one only.
   Paginate both connections; if the page caps or the total-call
   budget are exceeded, fail closed ({error}) instead of writing
   a partial union. */
const MAX_LIST_PAGES = 10;   /* 1000 lists */
const MAX_ITEM_PAGES = 50;   /* 5000 items per list */

const LISTS_QUERY = `query($after: String) {
  viewer { lists(first: 100, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id name isPrivate
      items(first: 100) {
        pageInfo { hasNextPage endCursor }
        nodes { ... on Repository { nameWithOwner } }
      }
    }
  } }
}`;

const ITEMS_QUERY = `query($id: ID!, $after: String) {
  node(id: $id) { ... on UserList {
    items(first: 100, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes { ... on Repository { nameWithOwner } }
    }
  } }
}`;

const hasRepo = (nodes, lower) => (nodes || []).some(
  (n) => String(n?.nameWithOwner || "").toLowerCase() === lower);

export async function readLists(token, full,
    budget = { left: MAX_UPSTREAM_CALLS }) {
  const lower = full.toLowerCase();
  const lists = [];
  let after = null;
  for (let page = 0; ; page++) {
    if (page >= MAX_LIST_PAGES) return { error: "github" };
    const r = await gql(token, LISTS_QUERY, { after }, budget);
    if (r.error) return r;
    const conn = r.data?.viewer?.lists;
    if (!Array.isArray(conn?.nodes)) return { error: "github" };
    for (const l of conn.nodes) {
      let selected = hasRepo(l.items?.nodes, lower);
      let itemAfter = l.items?.pageInfo?.hasNextPage
        ? l.items.pageInfo.endCursor : null;
      for (let p = 0; !selected && itemAfter; p++) {
        if (p >= MAX_ITEM_PAGES) return { error: "github" };
        const ir = await gql(token, ITEMS_QUERY,
          { id: l.id, after: itemAfter }, budget);
        if (ir.error) return ir;
        const items = ir.data?.node?.items;
        if (!Array.isArray(items?.nodes)) return { error: "github" };
        selected = hasRepo(items.nodes, lower);
        itemAfter = items.pageInfo?.hasNextPage
          ? items.pageInfo.endCursor : null;
      }
      lists.push({ id: l.id, name: l.name,
        isPrivate: !!l.isPrivate, selected });
    }
    if (!conn.pageInfo?.hasNextPage) break;
    after = conn.pageInfo.endCursor;
    if (!after) return { error: "github" };
  }
  return { lists };
}

function scopeGate(sess) {
  return Array.isArray(sess.scopes) && sess.scopes.includes("user");
}

export async function onRequestGet({ request, env }) {
  const q = strictQuery(request, { full_name: "encode" });
  if (!q || q.size !== 1 || !validFullName(q.get("full_name")))
    return json({ error: "bad full_name" }, 400);
  const gate = await sessionGate(env, request, { privateGet: true });
  if (gate.response) return gate.response;
  if (!scopeGate(gate.sess))
    return attachGate(json({ error: "needs_reauth" }, 403), gate);
  const full = q.get("full_name");
  /* v416 GET is charged like every other private producer:
     worst-case upstream count, single-flighted per token+repo so
     concurrent picker opens share one read (joiners ride free). */
  return attachGate(await coalescePrivate(
    `star-lists:${await tokenSlot(gate.sess)}:${full.toLowerCase()}`,
    0, async () => {
      const r = await readLists(gate.sess.token, full);
      if (r.error === "needs_reauth")
        return json({ error: "needs_reauth" }, 403);
      if (r.error) return json({ error: "github" }, 502);
      return json({ lists: r.lists });
    }, { uid: gate.sess.uid,
      charges: [["read", MAX_UPSTREAM_CALLS]] }), gate);
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "cross-origin" }, 403);
  const gate = await sessionGate(env, request);
  if (gate.response) return gate.response;
  const sess = gate.sess;
  const body = await readJsonBody(request);
  if (!body) return attachGate(json({ error: "bad json" }, 400), gate);
  if (Object.keys(body).some((k) =>
      !["full_name", "list_ids", "create_name"].includes(k)))
    return attachGate(json({ error: "bad field" }, 400), gate);
  if (!validFullName(body.full_name))
    return attachGate(json({ error: "bad full_name" }, 400), gate);
  const createName = typeof body.create_name === "string"
    ? body.create_name.trim().slice(0, 100) : "";
  const wantIds = Array.isArray(body.list_ids)
    ? body.list_ids.filter((x) =>
        typeof x === "string" && x.length <= 200).slice(0, 1000)
    : [];
  if (!createName && !wantIds.length)
    return attachGate(json({ error: "nothing to add" }, 400), gate);
  if (!scopeGate(sess))
    return attachGate(json({ error: "needs_reauth" }, 403), gate);
  /* worst-case priced: read + repo + create + update <= cap */
  const retry = chargeUid(sess.uid,
    [["mutation", MAX_UPSTREAM_CALLS], ["social", 1]]);
  if (retry !== null) return attachGate(rateLimitedResponse(retry), gate);

  /* reserve 3 of the cap for repo fetch + create + update */
  const budget = { left: MAX_UPSTREAM_CALLS - 3 };
  const cur = await readLists(sess.token, body.full_name, budget);
  if (cur.error === "needs_reauth")
    return attachGate(json({ error: "needs_reauth" }, 403), gate);
  if (cur.error) return attachGate(json({ error: "github" }, 502), gate);
  const known = new Set(cur.lists.map((l) => l.id));
  const target = new Set(cur.lists.filter((l) => l.selected).map((l) => l.id));
  for (const id of wantIds) if (known.has(id)) target.add(id);

  budget.left += 3; /* read done: release the reserve (repo+create+update) */
  const repoRes = await ghFetch(sess.token, `/repos/${body.full_name}`);
  const repo = repoRes.ok ? await repoRes.json().catch(() => null) : null;
  if (!repo?.node_id) return attachGate(json({ error: "github" }, 502), gate);

  if (createName) {
    /* v416 new lists default PRIVATE (the picker labels them so);
       a public list is a deliberate choice on GitHub, never a
       side effect of tapping save here. */
    const c = await gql(sess.token,
      `mutation($name: String!) {
         createUserList(input: { name: $name, isPrivate: true }) {
           list { id name isPrivate } } }`, { name: createName }, budget);
    if (c.error === "needs_reauth")
      return attachGate(json({ error: "needs_reauth" }, 403), gate);
    const id = c.data?.createUserList?.list?.id;
    if (!id) return attachGate(json({ error: "github" }, 502), gate);
    target.add(id);
  }

  const m = await gql(sess.token,
    `mutation($itemId: ID!, $listIds: [ID!]!) {
       updateUserListsForItem(input: { itemId: $itemId, listIds: $listIds }) {
         user { login } } }`,
    { itemId: repo.node_id, listIds: [...target] }, budget);
  if (m.error === "needs_reauth")
    return attachGate(json({ error: "needs_reauth" }, 403), gate);
  if (m.error || !m.data?.updateUserListsForItem)
    return attachGate(json({ error: "github" }, 502), gate);
  return attachGate(json({ ok: true, full_name: body.full_name,
    ...(createName ? { created_private: true } : {}) }), gate);
}
