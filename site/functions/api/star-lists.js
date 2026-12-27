/* /api/star-lists — sync the viewer's GitHub star lists (UserList).
   REST has no list endpoints; GraphQL only. Writing lists requires
   the `user` scope, which login deliberately does not bundle: it is
   requested incrementally (?lists=1) only when the user opens the
   list picker. updateUserListsForItem REPLACES membership, so every
   write first reads current membership and unions — never kicks the
   repo out of lists the user did not touch. */
import {
  json, ghFetch, validFullName, readJsonBody, sameOrigin,
  sessionGate, attachGate, chargeUid, rateLimitedResponse, strictQuery,
} from "../_lib/session.js";

async function gql(token, query, variables) {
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

const LISTS_QUERY = `query {
  viewer { lists(first: 100) { nodes {
    id name isPrivate
    items(first: 100) { nodes { ... on Repository { nameWithOwner } } }
  } } }
}`;

async function readLists(token, full) {
  const r = await gql(token, LISTS_QUERY, {});
  if (r.error) return r;
  const nodes = r.data?.viewer?.lists?.nodes;
  if (!Array.isArray(nodes)) return { error: "github" };
  const lower = full.toLowerCase();
  return { lists: nodes.map((l) => ({
    id: l.id, name: l.name, isPrivate: !!l.isPrivate,
    selected: (l.items?.nodes || []).some(
      (n) => String(n?.nameWithOwner || "").toLowerCase() === lower),
  })) };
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
  const r = await readLists(gate.sess.token, q.get("full_name"));
  if (r.error === "needs_reauth")
    return attachGate(json({ error: "needs_reauth" }, 403), gate);
  if (r.error) return attachGate(json({ error: "github" }, 502), gate);
  return attachGate(json({ lists: r.lists }), gate);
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
    ? body.list_ids.filter((x) => typeof x === "string" && x.length <= 200)
    : [];
  if (!createName && !wantIds.length)
    return attachGate(json({ error: "nothing to add" }, 400), gate);
  if (!scopeGate(sess))
    return attachGate(json({ error: "needs_reauth" }, 403), gate);
  const retry = chargeUid(sess.uid, [["mutation", 1], ["social", 1]]);
  if (retry !== null) return attachGate(rateLimitedResponse(retry), gate);

  const cur = await readLists(sess.token, body.full_name);
  if (cur.error === "needs_reauth")
    return attachGate(json({ error: "needs_reauth" }, 403), gate);
  if (cur.error) return attachGate(json({ error: "github" }, 502), gate);
  const known = new Set(cur.lists.map((l) => l.id));
  const target = new Set(cur.lists.filter((l) => l.selected).map((l) => l.id));
  for (const id of wantIds) if (known.has(id)) target.add(id);

  if (createName) {
    const c = await gql(sess.token,
      `mutation($name: String!) {
         createUserList(input: { name: $name, isPrivate: false }) {
           list { id name } } }`, { name: createName });
    if (c.error === "needs_reauth")
      return attachGate(json({ error: "needs_reauth" }, 403), gate);
    const id = c.data?.createUserList?.list?.id;
    if (!id) return attachGate(json({ error: "github" }, 502), gate);
    target.add(id);
  }

  const repoRes = await ghFetch(sess.token, `/repos/${body.full_name}`);
  const repo = repoRes.ok ? await repoRes.json().catch(() => null) : null;
  if (!repo?.node_id) return attachGate(json({ error: "github" }, 502), gate);

  const m = await gql(sess.token,
    `mutation($itemId: ID!, $listIds: [ID!]!) {
       updateUserListsForItem(input: { itemId: $itemId, listIds: $listIds }) {
         user { login } } }`,
    { itemId: repo.node_id, listIds: [...target] });
  if (m.error === "needs_reauth")
    return attachGate(json({ error: "needs_reauth" }, 403), gate);
  if (m.error || !m.data?.updateUserListsForItem)
    return attachGate(json({ error: "github" }, 502), gate);
  return attachGate(json({ ok: true, full_name: body.full_name }), gate);
}
