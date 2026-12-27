// Browser regression for the real Web build. Run with Node 22+ and Playwright
// Core (no downloaded browsers needed on the Ubuntu Actions image).
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright-core");
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const browser = await chromium.launch({channel:"chrome"});
const origin="https://gitgit.test";
const assets=new Set(["index.html","styles.css","app.js","refresh-core.js","live-feed.js","feed-v1.js","feed.json"]);
try {
  for (const width of [360,390,430,768,1024,1440]) {
    for (const colorScheme of ["dark","light"]) for (const locale of ["zh-CN","en-US"]) {
      const ctx=await browser.newContext({viewport:{width,height:844},hasTouch:true,
        reducedMotion:colorScheme==="light"?"reduce":"no-preference",locale,colorScheme,serviceWorkers:"block"});
      try {
        await ctx.route("**/*",async route=>{
          const u=new URL(route.request().url());
          const path=u.pathname.slice(1)||"index.html";
          if(u.origin!==origin || !assets.has(path)) return route.abort();
          const type=path.endsWith(".js")?"text/javascript":path.endsWith(".css")?"text/css":
            path.endsWith(".json")?"application/json":"text/html";
          return route.fulfill({contentType:type+"; charset=utf-8",body:readFileSync(new URL("../site/"+path,import.meta.url))});
        });
        await ctx.addInitScript(()=>localStorage.setItem("gitgit:guideSeen","true"));
        const page=await ctx.newPage();
        page.setDefaultTimeout(8000);
        await page.goto(origin+"/",{waitUntil:"domcontentloaded"});
        await page.waitForFunction(()=>window.__gitgitBooted && document.querySelector("#feed .card[data-full]"));
        const active=()=>page.locator("#channels .chip.active").getAttribute("data-channel");
        if(width<1024) {
          const cdp=await ctx.newCDPSession(page);
          const swipe=async (box,direction)=>{
            const y=box.y+box.height/2;
            for (const [i,f] of [0.8,0.68,0.45,0.24,0.1].entries()) {
              const x=box.x+box.width*(direction<0?f:1-f);
              await cdp.send("Input.dispatchTouchEvent",{type:i?"touchMove":"touchStart",touchPoints:[{x,y,id:1}]});
              await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>r(true))));
            }
            await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
          };
          const before=await active();
          const carousel=page.locator("#feed .card.settled .carousel").first();
          await carousel.waitFor();
          await swipe(await carousel.boundingBox(),1);
          await page.waitForFunction(()=>!document.querySelector(".carousel.dragging,.carousel.snapping"));
          assert.equal(await active(),before,"edge swipe escaped carousel");
          const tabs=page.locator("#channels");
          assert.equal(await tabs.evaluate(n=>getComputedStyle(n).touchAction),"pan-y");
          await swipe(await tabs.boundingBox(),-1);
          await page.waitForFunction(()=>document.querySelector("#channels .chip.active")?.dataset.channel==="following");
          assert.equal(await page.evaluate(()=>window.__gesture.owner),null);
          await page.waitForFunction(()=>window.__motionState.phase==="idle");
          await swipe(await tabs.boundingBox(),1);
          await page.waitForFunction(()=>window.__motionState.phase==="idle" && document.querySelector("#channels .chip.active")?.dataset.channel==="recommend");
          /* v398 #94 fast flick: one move, immediate release (no rAF
             between), then an immediate reverse flick while the first
             switch is still settling — neither may be swallowed. */
          const flick=async(direction)=>{
            const box=await tabs.boundingBox(); const y=box.y+box.height/2;
            const x0=box.x+box.width*(direction<0?0.85:0.15);
            const x1=box.x+box.width*(direction<0?0.2:0.8);
            await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:x0,y,id:1}]});
            await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x1,y,id:1}]});
            await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
          };
          await flick(-1);
          await flick(1);
          await page.waitForFunction(()=>window.__motionState.phase==="idle" && document.querySelector("#channels .chip.active")?.dataset.channel==="recommend");
          await flick(-1);
          await page.waitForFunction(()=>window.__motionState.phase==="idle" && document.querySelector("#channels .chip.active")?.dataset.channel==="following");
          await flick(1);
          await page.waitForFunction(()=>window.__motionState.phase==="idle" && document.querySelector("#channels .chip.active")?.dataset.channel==="recommend");
          /* v398 #94 cancel boundary: sheet-open cancel during the
             settle lands the decided switch synchronously; a later
             ordinary tap must not trigger a deferred switch. */
          await flick(-1);
          await page.evaluate(()=>window.__cancelChannelPager());
          assert.equal(await active(),"following","cancel deferred the decided switch");
          const tapBox=await tabs.boundingBox();
          await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:tapBox.x+tapBox.width/2,y:tapBox.y+tapBox.height/2,id:1}]});
          await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
          await page.waitForFunction(()=>window.__motionState.phase==="idle");
          assert.equal(await active(),"following","tap fired a deferred switch after cancel");
          await flick(1);
          await page.waitForFunction(()=>window.__motionState.phase==="idle" && document.querySelector("#channels .chip.active")?.dataset.channel==="recommend");
        }
        await page.evaluate(()=>{toast("OK"); showRefreshNotice(3,"always");});
        const receipt=page.locator("#refreshNotice");
        await receipt.waitFor();
        assert.equal(await page.locator("#toast").isVisible(),false);
        const box=await receipt.boundingBox();
        assert.ok(box.x>=0 && box.x+box.width<=width,"receipt overflow");
        await page.screenshot({path:`artifacts/web-${width}-${colorScheme}-${locale}.png`});
        console.log("Web touch/layout PASS",width,colorScheme,locale);
      } finally {await ctx.close();}
    }
  }
} finally {await browser.close();}
