import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";

// Check tracked paths, not local build output. Public download links are allowed.
function privatePath(path) {
  return /^(android|ios|macos|windows|desktop|dsh-plugin|feed-worker|comments|billing|payments|entitlements|services|clients)\//i.test(path)
    || /\.(jks|keystore|p12|mobileprovision|p8|ipa|aab|swift|xcodeproj|kt|kts|csproj)$/i.test(path);
}
assert.ok(privatePath("ios/Client.swift") && privatePath("android/src/Main.java"));
assert.ok(privatePath("services/membership/access.mjs") && privatePath("src/UI.swift"));
assert.ok(privatePath("keys/upload.jks") && !privatePath("site/download.html"));
const paths = execFileSync("git", ["ls-files","-z"], {encoding:"utf8"}).split("\0");
if (paths.some(privatePath)) throw new Error("Client or signing material in Web tree. Split this change before merging.");
console.log("Web repository boundary PASS");
