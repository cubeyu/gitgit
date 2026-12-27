/* v400 (#96) news partial-merge behavior: the merge is by source
   coverage, not list length. Extracts the real function from
   site/app.js so a logic regression cannot ship green. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../site/app.js", import.meta.url), "utf8");
const start = app.indexOf("function mergeNewsPartial(fresh, prev) {");
assert.ok(start >= 0, "mergeNewsPartial present");
const end = app.indexOf("\n}\n", start) + 3;
const mergeNewsPartial = eval(`(${app.slice(start, end)})`);

const item = (source, id, published) =>
  ({ source, owner: source, full_name: `news/${id}`, published });
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("PASS", name); };

ok("equal-size partial keeps unavailable-source history", () => {
  const prev = [item("A", "a1", 30), item("B", "b1", 20)];
  const fresh = [item("A", "a2", 40), item("A", "a3", 35)];
  const out = mergeNewsPartial(fresh, prev).map((x) => x.full_name);
  assert.deepEqual(out, ["news/a2", "news/a3", "news/b1"]);
});

ok("larger partial keeps unavailable-source history", () => {
  const prev = [item("A", "a1", 10), item("B", "b1", 20), item("C", "c1", 5)];
  const fresh = [item("A", "a2", 40), item("A", "a3", 39),
    item("A", "a4", 38), item("A", "a5", 37)];
  const out = mergeNewsPartial(fresh, prev).map((x) => x.full_name);
  assert.deepEqual(out,
    ["news/a2", "news/a3", "news/a4", "news/a5", "news/b1", "news/c1"]);
});

ok("superseded source items and duplicates are dropped", () => {
  const prev = [item("A", "a1", 30), item("B", "b1", 20)];
  const fresh = [item("A", "a1", 31), item("B", "b2", 32)];
  const out = mergeNewsPartial(fresh, prev).map((x) => x.full_name);
  assert.deepEqual(out, ["news/a1", "news/b2"]);
});

ok("kept history is newest-first and capped at 48", () => {
  const prev = Array.from({ length: 60 }, (_, i) => item("B", `b${i}`, i));
  const fresh = [item("A", "a1", 1000)];
  const out = mergeNewsPartial(fresh, prev);
  assert.equal(out.length, 48);
  assert.equal(out[1].full_name, "news/b59");
});

ok("no previous list is just fresh", () => {
  const fresh = [item("A", "a1", 1)];
  assert.deepEqual(mergeNewsPartial(fresh, null), fresh);
});

console.log(`news-lkg: ${n}/${n} PASS`);
