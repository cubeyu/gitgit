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
          if(width===390&&colorScheme==="dark"&&locale==="zh-CN") {
            /* v398 #94 QAQ FAIL 1: main-area (card text) swipes
               starting mid-settle landed on BODY.pager-active and
               Chromium pointercancelled every second swipe. Five
               consecutive main-area swipes 80ms apart must all land:
               recommend->following->news->ai->new->fun. */
            const mainPoint=()=>page.evaluate(()=>{
              const c=document.querySelector("#feed .card.settled")||document.querySelector("#feed .card[data-full]");
              const r=c.querySelector(".card-info").getBoundingClientRect();
              return {x:innerWidth*0.72,y:r.top+r.height*0.55};
            });
            const mainSwipe=async(dir)=>{
              const p=await mainPoint().catch(()=>({x:width*0.72,y:680}));
              const x0=dir<0?p.x:width*0.15, x1=dir<0?40:width*0.85;
              await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:x0,y:p.y,id:1}]});
              for(let i=1;i<=5;i++) {
                await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x0+(x1-x0)*i/5,y:p.y,id:1}]});
                await page.waitForTimeout(10);
              }
              await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
            };
            const feedCards=()=>page.evaluate(()=>
              [...document.querySelectorAll("#feed .card[data-full]")].map(c=>c.dataset.full));
            for(let i=0;i<5;i++) { await mainSwipe(-1); await page.waitForTimeout(80); }
            await page.waitForFunction(()=>window.__motionState.phase==="idle" && document.querySelector("#channels .chip.active")?.dataset.channel==="fun");
            await page.waitForTimeout(600);
            let cards=await feedCards();
            assert.ok(cards.length>=1&&cards.length<=13&&new Set(cards).size===cards.length,
              "five main-area swipes left a mixed/duplicated feed: "+cards.length);
            /* v398 #94 QAQ FAIL 2: ai ->(main) new ->(tabs) ai
               ->(tabs) new inside the settle windows left 24 cards
               headed by an ai card under the new chip. The feed must
               hold only the current channel, once each. */
            await page.evaluate(()=>document.querySelector('#channels .chip[data-channel="ai"]').click());
            await page.waitForFunction(()=>window.__motionState.phase==="idle" && document.querySelector("#channels .chip.active")?.dataset.channel==="ai" && document.querySelector("#feed .card[data-full]"));
            await page.waitForTimeout(400);
            const aiFirst=(await feedCards())[0];
            await mainSwipe(-1); await page.waitForTimeout(140);
            await flick(1); await page.waitForTimeout(140);
            await flick(-1);
            await page.waitForTimeout(1700);
            assert.equal(await active(),"new","reverse sequence did not land on new");
            cards=await feedCards();
            assert.ok(cards.length>=1&&cards.length<=13,
              "reverse sequence duplicated the feed: "+cards.length+" cards");
            assert.equal(new Set(cards).size,cards.length,"reverse sequence duplicated cards");
            assert.notEqual(cards[0],aiFirst,"feed still headed by the previous channel card");
            /* v398 #98 reverse fast swipe: ai text-area next, then
               prev 40/80ms later. The prev pointerdown lands on the
               outgoing page's rail buttons mid-settle; the idle
               button exclusion swallowed the whole gesture 6/6.
               Every trial must land back on ai. */
            for (const gap of [40,80]) for (let trial=0;trial<3;trial++) {
              await page.evaluate(()=>document.querySelector('#channels .chip[data-channel="ai"]').click());
              await page.waitForFunction(()=>window.__motionState.phase==="idle" && document.querySelector("#channels .chip.active")?.dataset.channel==="ai" && document.querySelector("#feed .card[data-full]"));
              await page.waitForTimeout(400);
              await mainSwipe(-1);
              await page.waitForTimeout(gap);
              await mainSwipe(1);
              await page.waitForFunction(()=>window.__motionState.phase==="idle",null,{timeout:4000}).catch(()=>{});
              await page.waitForTimeout(300);
              assert.equal(await active(),"ai",`reverse swipe ${gap}ms trial ${trial} swallowed`);
            }
          }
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
