import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {runInNewContext} from "node:vm";
import assert from "node:assert/strict";

const file = name => readFileSync(new URL("../site/"+name, import.meta.url), "utf8");
const script = file("index.html").match(/<script>([\s\S]*?)<\/script>/)[1];
assert.ok(file("_headers").includes("'sha256-"+createHash("sha256").update(script).digest("base64")+"'"));
for (const language of ["zh-CN","en-US"]) for (const onLine of [true,false]) {
  let fire, poll, box, reloaded=false;
  const button={}, window={GitgitAndroid:{}};
  const body={appendChild(x){box=x;x.parentNode=this},removeChild(){box=null}};
  const metas=[{content:""},{content:""}];
  const document={body,documentElement:{dataset:{},style:{}},
    getElementById(id){return id==="feed"?{querySelector:()=>true}:button},
    querySelectorAll(sel){assert.equal(sel,'meta[name="theme-color"]');return metas},
    createElement(){return {style:{},setAttribute(){}}}};
  runInNewContext(script,{window,document,navigator:{language,onLine},
    matchMedia:()=>({matches:true}),location:{hostname:"gitgit.songsong.win",reload(){reloaded=true}},
    setTimeout(fn,ms){assert.equal(ms,12000);fire=fn},setInterval(fn){poll=fn},clearInterval(){}});
  assert.equal(document.documentElement.dataset.theme,"dark");
  assert.ok(metas.every(m=>m.content==="#000000"));
  fire();
  assert.ok(box.innerHTML.includes(onLine?"TIMEOUT-APP":"OFFLINE-APP"));
  assert.ok(box.innerHTML.includes(language==="zh-CN"?"重试":"Retry"));
  assert.ok(box.innerHTML.includes('href="https://gitgit.pages.dev/"'));
  button.onclick();
  assert.ok(reloaded);
  window.__gitgitBooted=true;
  poll();
  assert.equal(box,null);
  fire();
  assert.equal(box,null);
}
console.log("Startup recovery PASS");
