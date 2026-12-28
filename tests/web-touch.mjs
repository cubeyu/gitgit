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
          await page.waitForFunction(()=>document.querySelector("#channels .chip.active")?.dataset.channel==="following");
          assert.equal(await page.evaluate(()=>window.__gesture.owner),null);
          await page.waitForFunction(()=>window.__motionState.phase==="idle");
          await swipe(await tabs.boundingBox(),1);
          await page.waitForFunction(()=>window.__motionState.phase==="idle" && document.querySelector("#channels .chip.active")?.dataset.channel==="recommend");
        }
        await page.evaluate(()=>{toast("OK"); showRefreshNotice(3,"always");});
        const receipt=page.locator("#refreshNotice");
        await receipt.waitFor();
        assert.equal(await page.locator("#toast").isVisible(),false);
        const box=await receipt.boundingBox();
        assert.ok(box.x>=0 && box.x+box.width<=width,"receipt overflow");
        await capture("web");
        if(width<1024){
          const clipped=await page.evaluate(()=>{
            const nav=document.querySelector("#channels");
            const frame=nav.getBoundingClientRect();
            return [...nav.querySelectorAll(".chip")].filter(el=>{
              const rect=el.getBoundingClientRect();
              if(getComputedStyle(el).visibility==="hidden") return el.classList.contains("active");
              return rect.left<frame.left-1 || rect.right>frame.right+1 || el.scrollWidth>el.clientWidth+1;
            }).map(el=>el.textContent);
          });
          assert.deepEqual(clipped,[],"clipped channel labels");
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
