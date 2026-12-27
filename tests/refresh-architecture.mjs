// Refresh architecture property tests (issue #80, v394).
// Random supplement / refresh / channel-switch sequences against the
// exact queue core the feed ships (site/refresh-core.js), plus the
// serial GitHub gate with a fake clock. Run: node tests/refresh-architecture.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const RC = require("../site/refresh-core.js");
const live = require("../site/live-feed.js");

let pass = 0, fail = 0;
const check = (name, ok, extra = "") => {
  console.log((ok ? "PASS " : "FAIL ") + name + (ok || !extra ? "" : "  [" + extra + "]"));
  if (ok) pass++; else fail++;
};
// Deterministic PRNG: failures reproduce byte-for-byte.
let seed = 39480;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const ri = (n) => Math.floor(rnd() * n);

let uid = 0;
const mkItem = (owner, topic) => {
  uid++;
  return {
    full_name: `${owner || "owner" + (uid % 7)}/repo${uid}`,
    owner: owner || "owner" + (uid % 7),
    topics: topic ? [topic] : ["topic" + (uid % 5)],
    channels: ["recommend"],
  };
};
const names = (st) => st.items.map((x) => x.full_name);
const noDup = (arr) => new Set(arr).size === arr.length;

/* 1. Random sequences: no duplicates, current card never moves on
   supplement/silent refresh, channel state never bleeds across. */
{
  let ok = true, detail = "";
  for (let trial = 0; trial < 300 && ok; trial++) {
    const queues = RC.createChannelQueues();
    const chans = ["recommend", "ai", "news"];
    const recent = new Set();
    for (const c of chans) {
      const st = queues.get(c);
      RC.enqueue(st, Array.from({ length: 30 }, () => mkItem()),
        { preserveOrder: true, recentMode: "allow" });
      RC.take(st, 12);
    }
    for (let step = 0; step < 60 && ok; step++) {
      const chan = chans[ri(chans.length)];
      const st = queues.switchTo(chan);
      const before = names(st);
      const anchorIdx = st.scrollIndex;
      const anchorName = before[anchorIdx];
      const othersBefore = chans.filter((c) => c !== chan)
        .map((c) => names(queues.peek(c)).join(","));
      const act = rnd();
      if (act < 0.35) {
        // supplement batch, some already-seen names mixed in
        const batch = Array.from({ length: 1 + ri(15) }, () =>
          rnd() < 0.3 && before.length
            ? st.items[ri(before.length)] : mkItem());
        const added = RC.enqueue(st, batch, { recentSeen: recent });
        for (const it of added) {
          const idx = names(st).indexOf(it.full_name);
          if (!(idx >= anchorIdx + 1 + RC.INSERT_GAP ||
                idx === st.items.length - 1)) {
            ok = false; detail = `insert gap idx=${idx} anchor=${anchorIdx}`;
          }
        }
      } else if (act < 0.55) {
        RC.silentRefresh(st,
          Array.from({ length: 20 }, () => mkItem()),
          { preserveOrder: true });
        // handed region + anchor identical
        if (names(st).slice(0, st.cursor).join() !==
            before.slice(0, st.cursor).join()) {
          ok = false; detail = "silent refresh moved handed cards";
        }
      } else if (act < 0.75) {
        if (st.cursor < st.items.length) RC.take(st, 1 + ri(12));
        if (st.items.length)
          RC.setScroll(st, ri(Math.max(1, st.cursor)));
      } else if (act < 0.85) {
        // failed manual refresh keeps the old queue whole
        RC.beginManualRefresh(st);
        RC.failRefresh(st, new Error("boom"));
        if (names(st).join() !== before.join()) {
          ok = false; detail = "failed refresh cleared queue";
        }
      } else {
        // recent-seen arrivals are excluded (layer 2)
        const ghost = mkItem();
        recent.add(ghost.full_name);
        const added = RC.enqueue(st, [ghost], { recentSeen: recent });
        if (added.length) { ok = false; detail = "recent seen re-added"; }
        if (recent.size > RC.RECENT_SEEN_CAP) recent.clear();
      }
      if (!noDup(names(st))) { ok = false; detail = "duplicate in queue"; }
      if (act < 0.55 && anchorName &&
          names(st)[anchorIdx] !== anchorName) {
        ok = false; detail = "current card displaced";
      }
      const othersAfter = chans.filter((c) => c !== chan)
        .map((c) => names(queues.peek(c)).join(","));
      if (othersBefore.join("|") !== othersAfter.join("|")) {
        ok = false; detail = "channel state bled across switch";
      }
      // seen registration: everything in the queue is registered
      for (const n of names(st)) if (!st.seen.has(n)) {
        ok = false; detail = "enqueue did not register seen"; break;
      }
    }
  }
  check("property: random supplement/refresh/switch (300x60) no dup, " +
    "anchor stable, channels isolated", ok, detail);
}

/* 2. Insertion spacing: author never adjacent, topic never 3 in a row
   when a satisfying slot exists; degradation appends, never drops. */
{
  const st = RC.createChannelState("recommend");
  const base = [
    mkItem("alice", "ai"), mkItem("bob", "web"), mkItem("carol", "ai"),
    mkItem("dan", "web"), mkItem("erin", "ai"), mkItem("fred", "web"),
    mkItem("gina", "ai"), mkItem("hank", "web"),
  ];
  RC.enqueue(st, base, { preserveOrder: true, recentMode: "allow" });
  RC.take(st, 8);
  RC.setScroll(st, 0);
  const added = RC.enqueue(st,
    [mkItem("alice", "ai"), mkItem("bob", "web"), mkItem("ivan", "ai")],
    {});
  let spacingOk = added.length === 3;
  for (let i = 1; i < st.items.length; i++) {
    if (RC.ownerOf(st.items[i]) === RC.ownerOf(st.items[i - 1]) &&
        i >= 4) spacingOk = false;
  }
  for (let i = 2; i < st.items.length; i++) {
    const win = st.items.slice(i - 2, i + 1);
    const shared = RC.topicsOf(win[0]).filter((t) =>
      RC.topicsOf(win[1]).includes(t) && RC.topicsOf(win[2]).includes(t));
    if (shared.length && i >= 4) spacingOk = false;
  }
  check("insertion: gap>=3, no same author adjacent, no topic x3",
    spacingOk, names(st).join(" "));
  // unsatisfiable spacing degrades to tail instead of dropping
  const st2 = RC.createChannelState("ai");
  RC.enqueue(st2, [mkItem("solo", "ai")],
    { preserveOrder: true, recentMode: "allow" });
  RC.take(st2, 1);
  const added2 = RC.enqueue(st2, [mkItem("solo", "ai")], {});
  check("insertion degradation keeps the item at the tail",
    added2.length === 1 && st2.items.length === 2);
}

/* 3. Prefetch watermark plan. */
{
  let ok = true;
  for (let ahead = 0; ahead <= 20; ahead++) {
    const plan = RC.prefetchPlan(ahead);
    if (ahead < RC.PREFETCH_AHEAD) {
      if (!plan.needed || plan.batch < 10 || plan.batch > 20) ok = false;
    } else if (plan.needed) ok = false;
  }
  check("prefetch watermark: <8 ahead tops up 10..20, >=8 idle", ok);
}

/* 4. Manual refresh keeps the previous queue + anchor for rollback;
   commit reorders whole queue with no duplicates. */
{
  const st = RC.createChannelState("recommend");
  RC.enqueue(st, Array.from({ length: 10 }, () => mkItem()),
    { preserveOrder: true, recentMode: "allow" });
  RC.take(st, 6);
  RC.setScroll(st, 3);
  const anchor = st.anchor;
  RC.beginManualRefresh(st);
  check("manual refresh snapshots anchor queue",
    st.previous && st.previous.anchor === anchor &&
    st.previous.items.length === 10);
  const fresh = Array.from({ length: 12 }, () => mkItem());
  RC.commitManualRefresh(st, [...fresh, fresh[0]], {});
  check("manual commit: whole reorder, deduped, scroll at new head",
    st.items.length === 12 && noDup(names(st)) && st.scrollIndex === 0);
  RC.beginManualRefresh(st);
  const keptNames = names(st).join();
  RC.failRefresh(st, new Error("offline"));
  check("manual failure: old queue retained, error recorded",
    names(st).join() === keptNames && !!st.error && !st.loading);
}

/* 5. Serial gate: FIFO, no overlap, search starts >=2s apart,
   incremental refused signed-out / core-low / backoff, explicit runs. */
{
  let t = 1000000;
  const starts = [];
  let active = 0, maxActive = 0;
  const gate = RC.createSerialGate({
    now: () => t,
    sleep: async (ms) => { t += ms; },
  });
  const task = (label, ms) => async () => {
    active++; maxActive = Math.max(maxActive, active);
    starts.push({ label, at: t });
    t += ms; // work takes fake time
    active--;
    return label;
  };
  const results = await Promise.all([
    gate.run(task("s1", 100), { kind: "search", incremental: true, signedIn: true }),
    gate.run(task("c1", 50), { kind: "core" }),
    gate.run(task("s2", 100), { kind: "search", incremental: true, signedIn: true }),
    gate.run(task("s3", 0), { kind: "search", incremental: true, signedIn: true }),
  ]);
  const searchStarts = starts.filter((s) => s.label.startsWith("s"))
    .map((s) => s.at);
  check("serial gate: FIFO results, never overlapping",
    results.join() === "s1,c1,s2,s3" && maxActive === 1);
  check("serial gate: search starts >=2000ms apart",
    searchStarts.every((at, i) => i === 0 ||
      at - searchStarts[i - 1] >= RC.SEARCH_GAP_MS),
    searchStarts.join(","));

  let ran = false;
  await gate.run(async () => { ran = true; },
    { kind: "search", incremental: true, signedIn: false })
    .catch((e) => { if (e.code !== "signed_out") throw e; });
  check("serial gate: signed-out incremental search never runs", !ran);

  gate.noteRate("core", {
    "x-ratelimit-remaining": "400", "x-ratelimit-limit": "5000",
    "x-ratelimit-reset": String(Math.floor(t / 1000) + 600),
  }, 200);
  check("serial gate: core remaining 8% is low", gate.coreLow());
  ran = false;
  await gate.run(async () => { ran = true; },
    { kind: "search", incremental: true, signedIn: true })
    .catch((e) => { if (e.code !== "core_low") throw e; });
  check("serial gate: core-low stops incremental supplement", !ran);
  const explicit = await gate.run(async () => "ok", { kind: "core" });
  check("serial gate: explicit user action still runs when core low",
    explicit === "ok");

  gate.noteRate("core", {
    "x-ratelimit-remaining": "4999", "x-ratelimit-limit": "5000",
  }, 200);
  gate.noteRate("search", { "retry-after": "30" }, 429);
  ran = false;
  const blocked = await gate.run(async () => { ran = true; },
    { kind: "search", incremental: true, signedIn: true })
    .then(() => null, (e) => e);
  check("serial gate: 429 retry-after backoff refuses, no storm",
    !ran && blocked && blocked.code === "rate_limited" &&
    blocked.retryAfterSec >= 29);
  t += 31000;
  const after = await gate.run(async () => "resumed",
    { kind: "search", incremental: true, signedIn: true });
  check("serial gate: supplement resumes after backoff", after === "resumed");

  // 403 with reset header (no retry-after) backs off to reset
  gate.noteRate("search", {
    "x-ratelimit-remaining": "0",
    "x-ratelimit-reset": String(Math.floor(t / 1000) + 45),
  }, 403);
  const blocked2 = await gate.run(async () => "x",
    { kind: "search", incremental: true, signedIn: true })
    .then(() => null, (e) => e);
  check("serial gate: 403 reset header backs off to reset",
    blocked2 && blocked2.code === "rate_limited" &&
    blocked2.retryAfterSec >= 44);
}

/* 6. Live-feed engine honours the same spacing internally: two pulls
   on one engine start their searches >=2s apart (fake clock). */
{
  let t = Date.parse("2026-12-27T00:00:00Z");
  const starts = [];
  const rawRepo = (id) => ({
    id, full_name: "o" + id + "/r" + id, name: "r" + id,
    owner: { login: "o" + id, avatar_url: "https://avatars.githubusercontent.com/u/1?v=4" },
    description: "project " + id, stargazers_count: 500, forks_count: 5,
    language: "Go", topics: ["cli"],
    created_at: "2026-12-20T00:00:00Z", pushed_at: "2026-12-26T00:00:00Z",
    default_branch: "main",
  });
  let page = 0;
  const eng = live.createLiveFeed({
    now: () => t,
    sleep: async (ms) => { t += ms; },
    storage: null,
    fetch: async () => {
      starts.push(t);
      page++;
      return new Response(JSON.stringify({
        items: Array.from({ length: 100 }, (_, i) => rawRepo(page * 1000 + i)),
      }), { status: 200, headers: { "content-type": "application/json" } });
    },
  });
  await eng.pull({ channel: "recommend", limit: 12 });
  await eng.pull({ channel: "recommend", limit: 12 });
  check("live-feed: consecutive search starts >=2000ms apart",
    starts.length >= 2 && starts[1] - starts[0] >= 2000,
    starts.join(","));
}

console.log((fail ? "refresh-architecture: " + fail + " FAIL, " :
  "refresh-architecture: ") + pass + " PASS");
process.exit(fail ? 1 : 0);
