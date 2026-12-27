// Canonical git icon guard (#91): shipped Web icon files must stay
// byte-identical to the approved brand assets (PR #89 manifest), so a
// legacy icon can never silently come back. Derived files (maskable,
// ico, og) are checked for shape only; their source is the same mark.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const read = (p) => readFileSync(new URL("../" + p, import.meta.url));
const sha = (p) => createHash("sha256").update(read(p)).digest("hex");
let fails = 0;
const check = (name, ok) => { console.log((ok ? "PASS" : "FAIL") + " " + name); if (!ok) fails++; };
const canonical = {
  "site/favicon.svg": "9c3dc8a9e043bd8fc4cf714a2c7cb1fa05a0a7fc435873da7be1bb77ad472109",
  "site/icon-180.png": "59290366a4af4f2192950243123310d1b1c68c74426aaa1618ad615bb9daf91a",
  "site/apple-touch-icon.png": "59290366a4af4f2192950243123310d1b1c68c74426aaa1618ad615bb9daf91a",
  "site/apple-touch-icon-precomposed.png": "59290366a4af4f2192950243123310d1b1c68c74426aaa1618ad615bb9daf91a",
  "site/icon-192.png": "b5ed7d09764ced32493fccc9d328606f454835a8e14915db693d0974f5acab8c",
  "site/icon-512.png": "e9df22c3d7953fae77728da68f3bfcf7996ea4d8fdca8f904dfe020e8a26dd6f",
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
check("adaptive favicon tracks colour scheme", read("site/favicon.svg").toString().includes("prefers-color-scheme"));
if (fails) process.exit(1);
console.log("icon-assets all PASS");
