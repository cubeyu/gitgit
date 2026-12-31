// Canonical git icon guard (#91): host-masked files (apple-touch,
// logo) stay byte-identical to the approved brand assets (PR #89
// manifest). Browser/PWA "any" icons are the same mark with rounded
// transparent corners (Firefox sidebar feedback 2026-12-27: a square
// master inside a round host slot looks broken); maskable stays
// full-bleed. Derived files are checked for shape + corner alpha.
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";
const read = (p) => readFileSync(new URL("../" + p, import.meta.url));
const sha = (p) => createHash("sha256").update(read(p)).digest("hex");
const index = read("site/index.html").toString();
const ver = (index.match(/styles\.css\?v=(\d+)/) || [])[1];
let fails = 0;
const check = (name, ok) => { console.log((ok ? "PASS" : "FAIL") + " " + name); if (!ok) fails++; };
const canonical = {
  "site/apple-touch-icon.png": "59290366a4af4f2192950243123310d1b1c68c74426aaa1618ad615bb9daf91a",
  "site/apple-touch-icon-precomposed.png": "59290366a4af4f2192950243123310d1b1c68c74426aaa1618ad615bb9daf91a",
  "site/logo.png": "e9df22c3d7953fae77728da68f3bfcf7996ea4d8fdca8f904dfe020e8a26dd6f",
  "site/icon-180.png": "daf91f3d4280f0663c7d0a9414c42d847a6e4fc92e2332de6dfc492386c6d1e8",
  "site/icon-192.png": "f981aeef33f6f2a0f1960c98a87450d7c5d706073acdba5a2fd0bb6ed2059844",
  "site/icon-512.png": "f93bde196e1c02a83c17b7d1c52d8125313300e1eeeb0c18aa80ae7685f4d063",
  "site/icon-maskable-512.png": "0ed9ca6061c9bd3d3c6ecde159f26d896a6e200ee2e945257f24fdfc8bf09c93",
  "site/og.png": "2ab4ea7981fb090ea48992c0c47e3539d194e3c8274a1176e1aa04be1d1e39c7",
  [`site/og-v${ver}.png`]: "2ab4ea7981fb090ea48992c0c47e3539d194e3c8274a1176e1aa04be1d1e39c7",
  "site/favicon.ico": "84e0f041f68371a021502e1612055d5151e32c15febe1bd2bdaa76f59f96c9a1",
};
for (const [p, want] of Object.entries(canonical)) check(p + " canonical hash", sha(p) === want);
const pngSize = (p) => { const b = read(p); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
check("maskable 512x512", pngSize("site/icon-maskable-512.png").join("x") === "512x512");
check("og 1200x630", pngSize(`site/og-v${ver}.png`).join("x") === "1200x630");
const ico = read("site/favicon.ico");
check("favicon.ico has 16/32/48", ico.readUInt16LE(4) === 3 && [16, 32, 48].every((s, i) => ico[6 + i * 16] === s));
const manifest = JSON.parse(read("site/manifest.webmanifest").toString());
check("manifest icons same version key", manifest.icons.every((i) => i.src.endsWith("?v=" + ver)));
const fav = read("site/favicon.svg").toString();
check("favicon default black tile white git", fav.includes("--bg: #000; --ink: #fff;"));
check("favicon white tile only in dark scheme", /prefers-color-scheme: dark\) \{ :root \{ --bg: #fff; --ink: #000;/.test(fav));
const textFiles = [];
const walk = (dir) => { for (const e of readdirSync(new URL("../" + dir, import.meta.url), { withFileTypes: true })) {
  const p = dir + "/" + e.name;
  if (e.isDirectory()) walk(p);
  else if (/\.(html|js|css|svg|md|json|webmanifest|py|mjs|txt)$/.test(e.name) && p !== "tests/icon-assets.mjs") textFiles.push(p);
} };
for (const dir of ["site", "scripts", "tests"]) walk(dir);
textFiles.push("ICON.md", "README.md", "README.zh-CN.md", "CHANGELOG.md");
const blueHits = textFiles.filter((p) => /0265ff|2b1ed7|9144ce/i.test(read(p).toString()));
check("no old blue-purple anywhere (" + textFiles.length + " text files)" + (blueHits.length ? ": " + blueHits.join(",") : ""), blueHits.length === 0);
// v447 removed the download hero icon tile (single gitgit wordmark),
// so download.html no longer references icon-512. Lock every version
// key it still carries (favicon) to the site version instead.
check("download icon keys = site v (v447 hero icon removed)",
  [...read("site/download.html").toString().matchAll(/\/(?:favicon|icon-[\w-]+)\.(?:svg|png|ico)\?v=(\d+)/g)]
    .every((m) => m[1] === ver));
// v443 icon finish: every brand surface neutral black/white, every
// icon version key locked to the site version. Scoped to brand
// surfaces only: GitHub language colours (LANG_COLORS dots), the
// star gold and third-party platform marks are semantic, not brand,
// and stay. app.js/styles.css are therefore not blanket-scanned;
// the share-QR stroke is asserted directly instead.
const brandSurfaces = ["site/index.html", "site/download.html", "site/404.html",
  "site/widget.html", "site/sw.js", "site/manifest.webmanifest",
  "site/favicon.svg", "site/selftrack.js"];
const blueGrey = /7aa2ff|8b949e|010409|0d1117|1b2a4a|2f81f7|58a6ff|0969da|1f6feb|e6edf3|c9d1d9|f0f6fc|7d8590|59636e|1f2328|rgba\(13, ?17, ?23/i;
const greyHits = brandSurfaces.filter((f) => blueGrey.test(read(f).toString()));
check("no old blue-grey on brand surfaces" + (greyHits.length ? ": " + greyHits.join(",") : ""), greyHits.length === 0);
check("manifest theme/background #111111", manifest.theme_color === "#111111" && manifest.background_color === "#111111");
check("index theme-color dark black light white + og",
  index.includes('<meta name="theme-color" content="#111111" media="(prefers-color-scheme: dark)">') &&
  index.includes('<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">') &&
  index.includes(`<meta property="og:image" content="https://gitgit.songsong.win/og-v${ver}.png">`) &&
  index.includes("/favicon.svg?v=" + ver) && index.includes("/favicon.ico?v=" + ver) &&
  index.includes('href="/apple-touch-icon.png"'));
const dl = read("site/download.html").toString();
check("download favicon same version key + og + apple-touch default",
  dl.includes("/favicon.svg?v=" + ver) &&
  dl.includes(`<meta property="og:image" content="https://gitgit.songsong.win/og-v${ver}.png">`) &&
  dl.includes('href="/apple-touch-icon.png"'));
const nf = read("site/404.html").toString();
check("404 icon version key = site v, apple-touch default path",
  nf.includes("/favicon.svg?v=" + ver) && nf.includes('href="/apple-touch-icon.png"') &&
  [...nf.matchAll(/\?v=(\d+)/g)].every((m) => m[1] === ver));
const sw = read("site/sw.js").toString();
check("sw shell icon keys = site v, offline link white on black",
  sw.includes("/manifest.webmanifest?v=" + ver) && sw.includes("/favicon.svg?v=" + ver) &&
  sw.includes("/icon-180.png?v=" + ver) && sw.includes("background:#111111") &&
  sw.includes("color:#ffffff;text-decoration:underline"));
const app = read("site/app.js").toString();
check("share QR stroke neutral, language colours retained",
  app.includes('ctx.strokeStyle = "rgba(0,0,0,0.12)"') && !/rgba\(13, ?17, ?23/.test(app) &&
  app.includes("LANG_COLORS"));
check("favicon svg rounded transparent corners", /<rect class="background"[^>]*rx="229"/.test(read("site/favicon.svg").toString()));
// First-scanline alpha of an 8-bit RGBA PNG (prev row is zero, so every
// filter type is computable for row 0).
const cornerAlpha = (buf) => {
  let off = 8; const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off), type = buf.toString("ascii", off + 4, off + 8);
    if (type === "IDAT") idat.push(buf.subarray(off + 8, off + 8 + len));
    off += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)), filter = raw[0], px = Buffer.from(raw.subarray(1));
  for (let i = 0; i < px.length; i++) {
    const a = i >= 4 ? px[i - 4] : 0;
    if (filter === 1) px[i] = (px[i] + a) & 255;
    else if (filter === 3) px[i] = (px[i] + (a >> 1)) & 255;
    else if (filter === 4) px[i] = (px[i] + a) & 255; // Paeth with b=c=0 is a
  }
  return px[3];
};
for (const p of ["site/icon-180.png", "site/icon-192.png", "site/icon-512.png"])
  check(p + " transparent corner", read(p)[25] === 6 && cornerAlpha(read(p)) === 0);
check("maskable stays full-bleed", read("site/icon-maskable-512.png")[25] !== 6);
for (let i = 0; i < 3; i++) {
  const size = ico.readUInt32LE(6 + i * 16 + 8), at = ico.readUInt32LE(6 + i * 16 + 12);
  check("favicon.ico frame " + ico[6 + i * 16] + " transparent corner", cornerAlpha(ico.subarray(at, at + size)) === 0);
}
if (fails) process.exit(1);
console.log("icon-assets all PASS");
