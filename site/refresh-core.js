/* gitgit refresh architecture core (v394, issue #80).
   Pure queue / dedupe / insertion / refresh-grading rules plus the
   single serial GitHub request gate. No DOM here: app.js owns cards,
   this module owns the invariants so property tests can run the exact
   code the feed uses. UMD like live-feed.js (browser global + Node). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GitGitRefreshCore = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var PREFETCH_AHEAD = 8;      /* keep at least this many cards ahead */
  var PREFETCH_BATCH_MIN = 10; /* one background top-up batch: 10..20 */
  var PREFETCH_BATCH_MAX = 20;
  var INSERT_GAP = 3;          /* new items land >=3 cards past current */
  var RECENT_SEEN_CAP = 800;   /* recent-seen layer size (app persists it) */
  var SEARCH_GAP_MS = 2000;    /* search quota: 30/min => >=2s apart */
  var CORE_LOW_RATIO = 0.10;   /* core remaining <10% stops increments */

  function nameOf(it) {
    return it && typeof it.full_name === "string" ? it.full_name : "";
  }
  function ownerOf(it) {
    if (!it) return "";
    var o = it.owner || nameOf(it).split("/")[0] || "";
    return String(o).toLowerCase();
  }
  function topicsOf(it) {
    var out = [];
    var list = it && Array.isArray(it.topics) ? it.topics : [];
    for (var i = 0; i < list.length; i++) {
      var t = String(list[i] || "").toLowerCase();
      if (t && out.indexOf(t) < 0) out.push(t);
    }
    return out;
  }
  function toSet(v) {
    if (!v) return new Set();
    if (v instanceof Set) return v;
    return new Set(v);
  }

  /* One channel's whole feed state. Switching channels only moves the
     pointer to another of these; nothing here is shared between two
     channels, so a slow channel can never clear or block a fast one. */
  function createChannelState(channel) {
    return {
      channel: String(channel || "recommend"),
      items: [],          /* handed (DOM/history) + unhanded, in order */
      cursor: 0,          /* items[0..cursor) already handed to the DOM */
      seen: new Set(),    /* every name ever enqueued in this channel */
      displayed: new Set(), /* session layer: handed out / shown here */
      loading: false,
      error: null,
      updatedAt: 0,
      scrollIndex: 0,     /* index of the settled card inside items */
      anchor: "",         /* settled card full_name (restore target) */
      key: "",            /* seed/pool generation the queue was built for */
      page: 0,
      hasMore: true,
      gen: 0,             /* per-channel load generation */
      previous: null,     /* snapshot kept across a manual refresh */
    };
  }
  function createChannelQueues() {
    var map = new Map();
    var current = "";
    return {
      get: function (channel) {
        var id = String(channel || "recommend");
        if (!map.has(id)) map.set(id, createChannelState(id));
        return map.get(id);
      },
      peek: function (channel) {
        return map.get(String(channel || "recommend")) || null;
      },
      /* Pointer switch only: the old state object is left untouched. */
      switchTo: function (channel) {
        current = String(channel || "recommend");
        return this.get(current);
      },
      currentId: function () { return current; },
      ids: function () { return Array.from(map.keys()); },
    };
  }

  function snapshotState(st) {
    if (!st) return null;
    return {
      items: st.items.slice(), cursor: st.cursor,
      seen: new Set(st.seen), displayed: new Set(st.displayed),
      scrollIndex: st.scrollIndex, anchor: st.anchor, key: st.key,
      page: st.page, hasMore: st.hasMore, updatedAt: st.updatedAt,
    };
  }
  function restoreSnapshot(st, snap) {
    if (!st || !snap) return st;
    st.items = snap.items.slice(); st.cursor = snap.cursor;
    st.seen = new Set(snap.seen); st.displayed = new Set(snap.displayed);
    st.scrollIndex = snap.scrollIndex; st.anchor = snap.anchor;
    st.key = snap.key; st.page = snap.page; st.hasMore = snap.hasMore;
    st.updatedAt = snap.updatedAt; st.error = null; st.loading = false;
    return st;
  }

  /* Placement constraint: no same author adjacent, and no three
     consecutive cards sharing a topic. Returns true when inserting
     `it` at `idx` keeps both rules against its future neighbours. */
  function placementOk(items, idx, it) {
    var owner = ownerOf(it);
    var prev = items[idx - 1], next = items[idx];
    if (owner && prev && ownerOf(prev) === owner) return false;
    if (owner && next && ownerOf(next) === owner) return false;
    var topics = topicsOf(it);
    if (topics.length) {
      var windows = [
        [items[idx - 2], items[idx - 1], it],
        [items[idx - 1], it, items[idx]],
        [it, items[idx], items[idx + 1]],
      ];
      for (var w = 0; w < windows.length; w++) {
        var win = windows[w];
        if (!win[0] || !win[1] || !win[2]) continue;
        var shared = topicsOf(win[0]).filter(function (t) {
          return topicsOf(win[1]).indexOf(t) >= 0 &&
            topicsOf(win[2]).indexOf(t) >= 0;
        });
        if (shared.length) return false;
      }
    }
    return true;
  }
  /* First constraint-satisfying slot at or after `earliest`; the tail
     is the degradation slot (never drop data to satisfy spacing). */
  function placeIndex(items, it, earliest) {
    var start = Math.max(0, Math.min(items.length, earliest || 0));
    for (var i = start; i < items.length; i++) {
      if (placementOk(items, i, it)) return i;
    }
    return items.length;
  }

  /* Three-layer dedupe on the way in:
     1. session displayed (this channel), 2. recent seen (last 800,
     excluded for arrivals, only down-weighted for the ranked pool —
     opts.recentMode), 3. batch + queue existing names.
     Enqueueing registers the name in state.seen immediately, so a
     refresh racing this batch cannot re-add the same card.
     opts.mode "safe" (default for arrivals): earliest slot is
     scrollIndex+1+INSERT_GAP and never inside the handed region, so
     the current card and the next three never move. "append" only
     guarantees the tail region. opts.preserveOrder keeps a ranked
     order byte-for-byte (the pool MMR already spaced authors/topics). */
  function enqueue(st, incoming, opts) {
    opts = opts || {};
    var displayed = toSet(opts.displayed);
    var recent = toSet(opts.recentSeen);
    var recentMode = opts.recentMode || "exclude";
    var gap = Number.isFinite(opts.gap) ? opts.gap : INSERT_GAP;
    var batchSeen = new Set();
    var added = [];
    var list = Array.isArray(incoming) ? incoming : [];
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      var name = nameOf(it);
      if (!name || batchSeen.has(name)) continue;
      batchSeen.add(name);
      if (st.seen.has(name) || st.displayed.has(name) ||
          displayed.has(name)) continue;
      if (recentMode === "exclude" && recent.has(name)) continue;
      if (opts.exclude && opts.exclude(it)) continue;
      var idx;
      if (opts.preserveOrder) {
        idx = st.items.length;
      } else {
        var earliest = opts.mode === "append"
          ? Math.max(st.cursor, st.items.length)
          : Math.max(st.cursor, st.scrollIndex + 1 + gap);
        idx = placeIndex(st.items, it, earliest);
      }
      st.items.splice(idx, 0, it);
      st.seen.add(name);
      added.push(it);
    }
    if (added.length) st.updatedAt = Date.now();
    return added;
  }

  /* Hand out the next batch from the cursor. Exclusions are rechecked
     at hand-out (a block/star after queueing must not resurrect), and
     handed names join the session-displayed layer at once. */
  function take(st, count, opts) {
    opts = opts || {};
    var displayed = toSet(opts.displayed);
    var batch = [];
    while (st.cursor < st.items.length && batch.length < count) {
      var it = st.items[st.cursor];
      st.cursor++;
      var name = nameOf(it);
      if (!name || st.displayed.has(name) || displayed.has(name)) continue;
      if (opts.exclude && opts.exclude(it)) continue;
      st.displayed.add(name);
      st.seen.add(name);
      batch.push(it);
    }
    return batch;
  }

  function aheadCount(st) {
    if (!st) return 0;
    return Math.max(0, st.items.length - st.scrollIndex - 1);
  }
  function unhandedCount(st) {
    if (!st) return 0;
    return Math.max(0, st.items.length - st.cursor);
  }
  /* Prefetch watermark: below 8 ahead, top up one 10..20 batch. */
  function prefetchPlan(ahead) {
    var n = Number.isFinite(ahead) ? ahead : 0;
    if (n >= PREFETCH_AHEAD) return { needed: false, batch: 0, ahead: n };
    var batch = Math.max(PREFETCH_BATCH_MIN,
      Math.min(PREFETCH_BATCH_MAX, PREFETCH_AHEAD - n + 10));
    return { needed: true, batch: batch, ahead: n };
  }
  function setScroll(st, index, anchor) {
    if (!st) return;
    var max = Math.max(0, st.items.length - 1);
    st.scrollIndex = Math.max(0, Math.min(max, index | 0));
    if (anchor) st.anchor = anchor;
    else if (st.items[st.scrollIndex]) st.anchor = nameOf(st.items[st.scrollIndex]);
  }

  /* Silent refresh: only the unhanded tail may change. Handed cards,
     cursor, scroll index and anchor are byte-identical afterwards,
     so the card on screen cannot move, flash or repeat. An empty or
     failed silent refresh changes nothing. */
  function silentRefresh(st, incoming, opts) {
    opts = opts || {};
    if (!Array.isArray(incoming) || !incoming.length) return [];
    var kept = st.items.slice(0, st.cursor);
    var keptNames = new Set(kept.map(nameOf));
    var tail = createChannelState(st.channel);
    tail.items = kept.slice();
    tail.cursor = kept.length;
    tail.scrollIndex = st.scrollIndex;
    tail.seen = new Set(st.seen);
    tail.displayed = new Set(st.displayed);
    /* Drop the old tail's seen registrations so refreshed names that
       were only queued (never shown) can re-enter in the new order;
       shown names stay registered forever in this session. */
    for (var i = st.cursor; i < st.items.length; i++) {
      var n = nameOf(st.items[i]);
      if (!st.displayed.has(n)) tail.seen.delete(n);
    }
    var added = enqueue(tail, incoming, {
      displayed: opts.displayed, recentSeen: opts.recentSeen,
      recentMode: opts.recentMode || "allow", exclude: opts.exclude,
      preserveOrder: !!opts.preserveOrder, mode: "append",
    });
    if (!added.length) return [];
    st.items = tail.items;
    st.seen = tail.seen;
    st.updatedAt = Date.now();
    st.error = null;
    return added.filter(function (it) { return !keptNames.has(nameOf(it)); });
  }

  /* Manual refresh: the only path allowed to reorder the whole queue.
     The previous queue (with the anchor card and its position) is kept
     as state.previous until the new head is on screen, so a failure
     rolls back to exactly what the user was looking at. */
  function beginManualRefresh(st) {
    if (st && st.items.length) st.previous = snapshotState(st);
    if (st) { st.loading = true; st.error = null; }
    return st ? st.previous : null;
  }
  function commitManualRefresh(st, incoming, opts) {
    opts = opts || {};
    var fresh = createChannelState(st.channel);
    fresh.key = opts.key || st.key;
    fresh.previous = st.previous;
    var added = enqueue(fresh, incoming, {
      displayed: opts.displayed, recentSeen: opts.recentSeen,
      recentMode: opts.recentMode || "allow", exclude: opts.exclude,
      preserveOrder: opts.preserveOrder !== false, mode: "append",
    });
    st.items = fresh.items; st.cursor = 0;
    st.seen = fresh.seen; st.displayed = fresh.displayed;
    st.scrollIndex = 0;
    st.anchor = added.length ? nameOf(added[0]) : "";
    st.key = fresh.key; st.loading = false; st.error = null;
    st.updatedAt = Date.now();
    return added;
  }
  /* Failure keeps the old queue: no clearing, no skeleton, anchor and
     scroll position survive for the retry. */
  function failRefresh(st, error) {
    if (!st) return;
    if (st.previous && !st.items.length) restoreSnapshot(st, st.previous);
    st.loading = false;
    st.error = error || new Error("refresh failed");
  }

  /* ---- single serial GitHub request gate ----
     Every GitHub request (core reads, search, live supplement) runs
     through one FIFO queue: secondary rate limits punish parallel
     bursts, so requests never overlap. Search starts are spaced
     >=2s. Incremental supplement work is refused (not queued into a
     storm) while signed out, while core remaining is under 10%, or
     during a 403/429 backoff window; explicit user actions still run
     serially. Rate state is learned from response headers the caller
     can actually read — the server proxy forwards remaining/limit/
     reset/etag (see functions/api/gh.js); where a header is absent
     the gate simply does not invent a value. */
  function headerValue(headers, name) {
    if (!headers) return null;
    if (typeof headers.get === "function") {
      try { return headers.get(name); } catch (e) { return null; }
    }
    var lower = name.toLowerCase();
    for (var k in headers) {
      if (Object.prototype.hasOwnProperty.call(headers, k) &&
          k.toLowerCase() === lower) return headers[k];
    }
    return null;
  }
  function createSerialGate(options) {
    options = options || {};
    var now = options.now || function () { return Date.now(); };
    var sleep = options.sleep || function (ms) {
      return new Promise(function (r) { setTimeout(r, ms); });
    };
    var searchGapMs = Number.isFinite(options.searchGapMs)
      ? options.searchGapMs : SEARCH_GAP_MS;
    var chain = Promise.resolve();
    var lastSearchStart = -Infinity;
    var rate = {
      core: { remaining: null, limit: null, resetAt: 0 },
      search: { remaining: null, limit: null, resetAt: 0 },
      cooldownUntil: 0,
    };
    function noteRate(kind, headers, status) {
      var slot = rate[kind === "search" ? "search" : "core"];
      var remaining = headerValue(headers, "x-ratelimit-remaining");
      var limit = headerValue(headers, "x-ratelimit-limit");
      var reset = Number(headerValue(headers, "x-ratelimit-reset") || 0);
      if (remaining !== null && remaining !== "" &&
          Number.isFinite(Number(remaining))) slot.remaining = Number(remaining);
      if (limit !== null && limit !== "" &&
          Number.isFinite(Number(limit)) && Number(limit) > 0)
        slot.limit = Number(limit);
      if (reset > 0) slot.resetAt = reset * 1000;
      if (status === 403 || status === 429) {
        var retryAfter = Number(headerValue(headers, "retry-after") || 0);
        var until = 0;
        if (retryAfter > 0) until = now() + retryAfter * 1000;
        else if (slot.resetAt > now()) until = slot.resetAt;
        else until = now() + 30000;
        if (until > rate.cooldownUntil) rate.cooldownUntil = until;
      }
      return rate;
    }
    function coreLow() {
      var c = rate.core;
      return c.remaining !== null && c.limit !== null && c.limit > 0 &&
        c.remaining / c.limit < CORE_LOW_RATIO;
    }
    function blockedReason(opts) {
      if (!opts || !opts.incremental) return "";
      if (opts.signedIn === false) return "signed_out";
      if (now() < rate.cooldownUntil) return "rate_limited";
      if (coreLow()) return "core_low";
      return "";
    }
    function run(task, opts) {
      opts = opts || {};
      var kind = opts.kind === "search" ? "search" : "core";
      var job = chain.then(async function () {
        var reason = blockedReason(opts);
        if (reason) {
          var err = new Error(reason);
          err.code = reason;
          err.rateLimited = reason === "rate_limited" || reason === "core_low";
          err.retryAfterSec = Math.max(1,
            Math.ceil((rate.cooldownUntil - now()) / 1000));
          throw err;
        }
        if (opts.signal && opts.signal.aborted) {
          var abortErr = new Error("aborted");
          abortErr.code = "aborted";
          throw abortErr;
        }
        if (kind === "search") {
          var wait = lastSearchStart + searchGapMs - now();
          if (wait > 0) await sleep(wait);
          if (opts.signal && opts.signal.aborted) {
            var abortErr2 = new Error("aborted");
            abortErr2.code = "aborted";
            throw abortErr2;
          }
          lastSearchStart = now();
        }
        return task();
      });
      /* The chain itself never rejects, so one failure cannot wedge
         every later request behind it. */
      chain = job.then(function () {}, function () {});
      return job;
    }
    return {
      run: run,
      noteRate: noteRate,
      coreLow: coreLow,
      blockedReason: blockedReason,
      rateState: function () {
        return {
          core: Object.assign({}, rate.core),
          search: Object.assign({}, rate.search),
          cooldownUntil: rate.cooldownUntil,
          lastSearchStart: lastSearchStart,
        };
      },
      /* Test/ops seam: seed a backoff window without a real 403. */
      coolDown: function (untilMs) {
        if (untilMs > rate.cooldownUntil) rate.cooldownUntil = untilMs;
      },
    };
  }

  return {
    PREFETCH_AHEAD: PREFETCH_AHEAD,
    PREFETCH_BATCH_MIN: PREFETCH_BATCH_MIN,
    PREFETCH_BATCH_MAX: PREFETCH_BATCH_MAX,
    INSERT_GAP: INSERT_GAP,
    RECENT_SEEN_CAP: RECENT_SEEN_CAP,
    SEARCH_GAP_MS: SEARCH_GAP_MS,
    CORE_LOW_RATIO: CORE_LOW_RATIO,
    nameOf: nameOf, ownerOf: ownerOf, topicsOf: topicsOf,
    createChannelState: createChannelState,
    createChannelQueues: createChannelQueues,
    snapshotState: snapshotState, restoreSnapshot: restoreSnapshot,
    placementOk: placementOk, placeIndex: placeIndex,
    enqueue: enqueue, take: take,
    aheadCount: aheadCount, unhandedCount: unhandedCount,
    prefetchPlan: prefetchPlan, setScroll: setScroll,
    silentRefresh: silentRefresh,
    beginManualRefresh: beginManualRefresh,
    commitManualRefresh: commitManualRefresh,
    failRefresh: failRefresh,
    headerValue: headerValue,
    createSerialGate: createSerialGate,
  };
});
