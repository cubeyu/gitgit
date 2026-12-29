// Canonical git icon guard (#91): host-masked files (apple-touch,
// logo) stay byte-identical to the approved brand assets (PR #89
// manifest). Browser/PWA "any" icons are the same mark with rounded
// transparent corners (Firefox sidebar feedback 2026-12-27: a square
// master inside a round host slot looks broken); maskable stays
// full-bleed. Derived files are checked for shape + corner alpha.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";
const read = (p) => readFileSync(new URL("../" + p, import.meta.url));
const sha = (p) => createHash("sha256").update(read(p)).digest("hex");
let fails = 0;
const check = (name, ok) => { console.log((ok ? "PASS" : "FAIL") + " " + name); if (!ok) fails++; };
const canonical = {
  "site/apple-touch-icon.png": "59290366a4af4f2192950243123310d1b1c68c74426aaa1618ad615bb9daf91a",
  "site/apple-touch-icon-precomposed.png": "59290366a4af4f2192950243123310d1b1c68c74426aaa1618ad615bb9daf91a",
  "site/logo.png": "e9df22c3d7953fae77728da68f3bfcf7996ea4d8fdca8f904dfe020e8a26dd6f",
};
for (const [p, want] of Object.entries(canonical)) check(p + " canonical hash", sha(p) === want);
const pngSize = (p) => { const b = read(p); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
check("maskable 512x512", pngSize("site/icon-maskable-512.png").join("x") === "512x512");
check("og 1200x630", pngSize("site/og.png").join("x") === "1200x630");
const ico = read("site/favicon.ico");
check("favicon.ico has 16/32/48", ico.readUInt16LE(4) === 3 && [16, 32, 48].every((s, i) => ico[6 + i * 16] === s));
const index = read("site/index.html").toString();
const ver = (index.match(/styles\.css\?v=(\d+)/) || [])[1];
const manifest = JSON.parse(read("site/manifest.webmanifest").toString());
check("manifest icons same version key", manifest.icons.every((i) => i.src.endsWith("?v=" + ver)));
const fav = read("site/favicon.svg").toString();
check("favicon default black tile white git", fav.includes("--bg: #000; --ink: #fff;"));
check("favicon white tile only in dark scheme", /prefers-color-scheme: dark\) \{ :root \{ --bg: #fff; --ink: #000;/.test(fav));
for (const p of ["site/app.js", "site/styles.css", "site/favicon.svg", "ICON.md", "site/download.html"])
  check(p + " no old blue-purple", !/0265ff|2b1ed7|9144ce/i.test(read(p).toString()));
check("download icon same version key", read("site/download.html").toString().includes("/icon-512.png?v=" + ver));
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
