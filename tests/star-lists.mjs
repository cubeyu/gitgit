/* Star-list membership reads must paginate: updateUserListsForItem
   replaces membership, so a repo past item 100 of a list (or in a
   list past 100) must still read as selected, or the union write
   would kick it out. Stubbed GraphQL fetch, local only. */
import { readLists } from "../site/functions/api/star-lists.js";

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
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body);
  const data = handler(body);
  return new Response(JSON.stringify({ data }), {
    status: 200, headers: { "Content-Type": "application/json" },
  });
};

/* repo on item page 2 of list A; list B does not contain it */
handler = ({ query, variables }) => {
  if (query.includes("viewer")) return { viewer: { lists: page([
    { id: "A", name: "a", isPrivate: false,
      items: page([repo("x/y")], true, "c1") },
    { id: "B", name: "b", isPrivate: true,
      items: page([repo("x/z")], false) },
  ], false) } };
  if (variables.id === "A" && variables.after === "c1")
    return { node: { items: page([repo("Owner/Repo")], false) } };
  throw new Error("unexpected query " + JSON.stringify(variables));
};
let r = await readLists("tok", "owner/repo");
check("item page 2 membership found (case-insensitive)",
  r.lists?.find((l) => l.id === "A")?.selected === true);
check("other list not selected",
  r.lists?.find((l) => l.id === "B")?.selected === false);

/* containing list on lists page 2 */
handler = ({ query, variables }) => {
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
};
r = await readLists("tok", "owner/repo");
check("lists page 2 read, membership found",
  r.lists?.length === 2 &&
  r.lists.find((l) => l.id === "C")?.selected === true);

/* endless item pages: fail closed, never a partial union */
handler = ({ query }) => {
  if (query.includes("viewer")) return { viewer: { lists: page([
    { id: "A", name: "a", isPrivate: false,
      items: page([repo("x/y")], true, "c1") },
  ], false) } };
  return { node: { items: page([repo("x/y")], true, "cN") } };
};
r = await readLists("tok", "owner/repo");
check("unbounded items fail closed", r.error === "github" && !r.lists);

console.log(fails ? `${fails} FAIL` : "star-lists all OK");
