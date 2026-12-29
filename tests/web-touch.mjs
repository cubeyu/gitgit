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
        const capture=async name=>{
          await page.evaluate(()=>document.fonts.ready.then(()=>true));
          await page.waitForTimeout(600);
          await page.screenshot({path:`artifacts/${name}-${width}-${colorScheme}-${locale}.png`});
        };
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
          await page.waitForFunction(()=>document.querySelector("#channels .chip.active")?.dataset.channel==="news");
          assert.equal(await page.evaluate(()=>document.querySelectorAll('#channels .chip[data-channel="following"]').length),0,"following chip still in top bar");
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
          await page.waitForFunction(()=>window.__motionState.phase==="idle" && document.querySelector("#channels .chip.active")?.dataset.channel==="news");
          await flick(1);
          await page.waitForFunction(()=>window.__motionState.phase==="idle" && document.querySelector("#channels .chip.active")?.dataset.channel==="recommend");
          /* v398 #94 cancel boundary: sheet-open cancel during the
             settle lands the decided switch synchronously; a later
             ordinary tap must not trigger a deferred switch. */
          await flick(-1);
          await page.evaluate(()=>window.__cancelChannelPager());
          assert.equal(await active(),"news","cancel deferred the decided switch");
          const tapBox=await tabs.boundingBox();
          await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:tapBox.x+tapBox.width/2,y:tapBox.y+tapBox.height/2,id:1}]});
          await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
          await page.waitForFunction(()=>window.__motionState.phase==="idle");
          assert.equal(await active(),"news","tap fired a deferred switch after cancel");
          await flick(1);
          await page.waitForFunction(()=>window.__motionState.phase==="idle" && document.querySelector("#channels .chip.active")?.dataset.channel==="recommend");
          if(width===390&&colorScheme==="dark"&&locale==="zh-CN") {
            /* v398 #94 QAQ FAIL 1: main-area (card text) swipes
               starting mid-settle landed on BODY.pager-active and
               Chromium pointercancelled every second swipe. Five
               consecutive main-area swipes 80ms apart must all land:
               recommend->news->ai->new->fun->today (v436 following hidden). */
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
            await page.waitForFunction(()=>window.__motionState.phase==="idle" && document.querySelector("#channels .chip.active")?.dataset.channel==="today");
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
            /* v424 #94 chip tap rides the pager transition: a
               cross-channel tap (ai -> recommend) mounts the target
               preview and slides, never hard-cuts; a second tap
               mid-settle retargets; a swipe mid-settle lands the
               tap then reverses. None may be swallowed. */
            await page.evaluate(()=>document.querySelector('#channels .chip[data-channel="recommend"]').click());
            await page.waitForFunction(()=>document.querySelector(".chan-preview") && document.body.classList.contains("pager-active"));
            await page.waitForFunction(()=>window.__motionState.phase==="idle" && document.querySelector("#channels .chip.active")?.dataset.channel==="recommend" && document.querySelector("#feed .card[data-full]"));
            await page.evaluate(()=>document.querySelector('#channels .chip[data-channel="ai"]').click());
            await page.waitForTimeout(60);
            await page.evaluate(()=>document.querySelector('#channels .chip[data-channel="news"]').click());
            /* news source is unreachable in this harness: landing
               is idle + active chip + a rendered state (empty-state
               here), not necessarily a card. */
            await page.waitForFunction(()=>window.__motionState.phase==="idle" && document.querySelector("#channels .chip.active")?.dataset.channel==="news" && document.querySelector("#feed .card[data-full], #feed .empty-state, #feed .feed-error"));
            await page.evaluate(()=>document.querySelector('#channels .chip[data-channel="ai"]').click());
            await page.waitForTimeout(60);
            await flick(1);
            await page.waitForFunction(()=>window.__motionState.phase==="idle" && document.querySelector("#channels .chip.active")?.dataset.channel==="news");
            await page.evaluate(()=>document.querySelector('#channels .chip[data-channel="recommend"]').click());
            await page.waitForFunction(()=>window.__motionState.phase==="idle" && document.querySelector("#channels .chip.active")?.dataset.channel==="recommend" && document.querySelector("#feed .card[data-full]"));
            cards=await feedCards();
            assert.ok(cards.length>=1&&cards.length<=13&&new Set(cards).size===cards.length,
              "chip-tap transition left a mixed/duplicated feed: "+cards.length);
          }
        }
        await page.evaluate(()=>{toast("OK"); showRefreshNotice(3,"always");});
        const receipt=page.locator("#refreshNotice");
        await receipt.waitFor();
        assert.equal(await page.locator("#toast").isVisible(),false);
        const box=await receipt.boundingBox();
        assert.ok(box.x>=0 && box.x+box.width<=width,"receipt overflow");
        await capture("web");
        if(width<1024){
          /* #94 channel strip contract: chips are never hidden at
             rest; edge chips may be partially clipped with a fade
             toward the real overflow direction. The active chip
             must sit fully inside the frame, and the fade flags
             must match actual scroll overflow. */
          const strip=await page.evaluate(()=>{
            const nav=document.querySelector("#channels");
            const frame=nav.getBoundingClientRect();
            const chips=[...nav.querySelectorAll(".chip")];
            const hidden=chips.filter(el=>{
              const cs=getComputedStyle(el);
              return cs.visibility==="hidden" || cs.opacity==="0";
            }).map(el=>el.textContent);
            const active=nav.querySelector(".chip.active");
            const ar=active?.getBoundingClientRect();
            const max=nav.scrollWidth-nav.clientWidth;
            return {
              hidden,
              activeClipped:!ar || ar.left<frame.left-1 || ar.right>frame.right+1,
              fadeLeft:nav.dataset.fadeLeft, fadeRight:nav.dataset.fadeRight,
              expectLeft:nav.scrollLeft>1?"1":"0",
              expectRight:max-nav.scrollLeft>1?"1":"0",
            };
          });
          assert.deepEqual(strip.hidden,[],"channel chips hidden at rest");
          assert.equal(strip.activeClipped,false,"active channel chip clipped");
          assert.equal(strip.fadeLeft,strip.expectLeft,"fade-left does not match overflow");
          assert.equal(strip.fadeRight,strip.expectRight,"fade-right does not match overflow");
        }
        if(width===390 || width===1440){
          let readmeAvailable=false;
          await page.route("**/*",route=>{
            const url=decodeURIComponent(route.request().url());
            if (!url.includes("sample/beta") || !url.toLowerCase().includes("readme")) return route.fallback();
            return route.fulfill({status:readmeAvailable?200:404,contentType:"text/plain",
              body:readmeAvailable?"# Beta\n\n## Usage\n\nThis example explains how to open a new project and keep the previous project separate from the current view.":"Missing"});
          });
          const result=await page.evaluate(async()=>{
            const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve()));
            const example={owner:"sample",description:"Project",stars:1,forks:1,topics:[],media:[],avatar:""};
            const a={...example,name:"alpha",full_name:"sample/alpha"};
            const b={...example,name:"beta",full_name:"sample/beta"};
            renderDetail(a);
            await frame();
            const body=document.querySelector("#sheetBody");
            const spacer=document.createElement("div");
            spacer.style.height="2000px";
            body.append(spacer);
            body.scrollTop=600;
            const offset=body.scrollTop;
            renderDetail(b,true,true);
            await frame();
            const link=body.querySelector(".repo-origin");
            const btn=body.querySelector(".follow-pill");
            const range=document.createRange();
            range.selectNodeContents(btn);
            const label=range.getBoundingClientRect(), box=btn.getBoundingClientRect();
            return {offset,top:body.scrollTop,url:link.href,visible:link.offsetWidth>0,
              center:Math.abs(label.left+label.width/2-box.left-box.width/2)};
          });
          assert.ok(result.offset>0,"fixture did not scroll");
          assert.equal(result.top,0);
          assert.equal(result.url,"https://github.com/sample/beta");
          assert.ok(result.visible && result.center<=1,JSON.stringify(result));
          const mediaContract=await page.evaluate(()=>{
            const host=document.createElement("div");
            host.innerHTML='<div class="carousel"><div class="slide slide-demo"><img class="slide-media"></div></div>'+repositoryLink({full_name:"sample/beta"});
            document.body.append(host);
            const slide=host.querySelector(".slide"),media=host.querySelector(".slide-media"),link=host.querySelector(".repo-origin"),label=host.querySelector(".repo-origin-label"),arrow=host.querySelector(".repo-origin-arrow");
            const out={objectFit:getComputedStyle(media).objectFit,mediaRadius:getComputedStyle(media).borderTopLeftRadius,
              before:getComputedStyle(slide,"::before").content,after:getComputedStyle(slide,"::after").content,
              slideBg:getComputedStyle(slide).backgroundColor,linkHeight:link.getBoundingClientRect().height,
              labelDecoration:getComputedStyle(label).textDecorationLine,arrowInside:label.contains(arrow),
              labelWidth:label.getBoundingClientRect().width,linkWidth:link.getBoundingClientRect().width};
            host.remove();return out;
          });
          assert.equal(mediaContract.objectFit,"contain",JSON.stringify(mediaContract));
          assert.equal(mediaContract.mediaRadius,"0px",JSON.stringify(mediaContract));
          assert.equal(mediaContract.before,"none",JSON.stringify(mediaContract));
          assert.equal(mediaContract.after,"none",JSON.stringify(mediaContract));
          assert.ok(mediaContract.linkHeight>=44,JSON.stringify(mediaContract));
          assert.equal(mediaContract.labelDecoration,"underline",JSON.stringify(mediaContract));
          assert.equal(mediaContract.arrowInside,true,JSON.stringify(mediaContract));
          assert.ok(mediaContract.labelWidth<=mediaContract.linkWidth,JSON.stringify(mediaContract));
          const retry=page.locator("#detailReadme [data-readme-retry]");
          await retry.waitFor();
          assert.equal(await page.locator("#sheetBody .gallery").first().evaluate(el=>el.offsetHeight),0);
          await capture("detail-error");
          readmeAvailable=true;
          await retry.click();
          await page.locator('#detailReadme[data-readme-loaded="sample/beta"] .readme-expand').waitFor();
          await capture("detail-ready");
          if(width===390){
            await page.evaluate(()=>renderDetail({name:"AutoGPT",owner:"Significant-Gravitas",
              full_name:"Significant-Gravitas/AutoGPT",description:"A toolkit for building agents.",
              stars:189000,forks:46000,language:"Python",topics:[],media:[],avatar:""},false,true));
            let previous;
            for(const on of [false,true]){
              await page.evaluate(on=>{
                const owner="Significant-Gravitas";
                followingSet[on?"add":"delete"](owner.toLowerCase());
                refreshFollowBtns(owner);
              },on);
              await capture(on?"following":"follow");
              const geometry=await page.locator("#sheet .follow-pill").evaluate(btn=>{
                const rect=btn.getBoundingClientRect(),range=document.createRange();
                range.selectNodeContents(btn);
                const label=range.getBoundingClientRect();
                return {x:rect.x,width:rect.width,on:btn.classList.contains("on"),
                  gap:rect.left-document.querySelector("#sheet .meta-author").getBoundingClientRect().right,
                  delta:Math.abs(label.x+label.width/2-rect.x-rect.width/2)};
              });
              assert.equal(geometry.on,on);
              assert.ok(geometry.delta<=1 && geometry.gap>=-1,JSON.stringify(geometry));
              if(previous) assert.deepEqual([geometry.x,geometry.width],[previous.x,previous.width]);
              previous=geometry;
            }
            await page.locator("#sheetClose").click();
            await page.locator("#sheetBackdrop").waitFor({state:"hidden"});
            await page.locator("#searchBtn").click();
            await page.locator("#searchInput").waitFor();
            await capture("search");
            assert.equal(await page.locator("#search .page-shell-head button").count(),1);
            assert.equal(await page.locator("#search .page-spacer").isVisible(),false);
          }
        }
        console.log("Web touch/layout PASS",width,colorScheme,locale);
      } finally {await ctx.close();}
    }
  }
} finally {await browser.close();}
