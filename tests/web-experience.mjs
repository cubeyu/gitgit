import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { extractMediaList } from "../site/functions/_lib/enrich.js";
const app = readFileSync(new URL("../site/app.js", import.meta.url),"utf8");
function part(start,end) {
  const i=app.indexOf(start), j=app.indexOf(end,i+1);
  assert.ok(i>=0 && j>i,start);
  return app.slice(i,j);
}
const media = runInNewContext(
  part("function safeMedia(", "/* v293 ROUTES-BEGIN") +
  part("function extractMediaClient(", "const detailCache =") +
  part("function mediaDestination(", "function wireCarousel(") +
  "({extractMediaClient,mediaDestination})",{URL});
const asset="https://github.com/user-attachments/assets/11111111-2222-3333-4444-555555555555";
const docs=[
  '<img src=demo.gif width=100% height="90%">',
  '<video controls><source src="'+asset+'"></video>',
  '<picture><source src="wrong.png"><img src=preview.webp></picture>',
  '<img src="'+asset+'">',
  Array(65).fill("![badge](badge.png)").join("\n")+"\n![demo](app.gif)",
  '![example][demo]\n[demo]: ./preview.gif',
  '![demo](./clip.mp4)\n![demo](./clip.mp4)',
  asset
];
for(const [i,md] of docs.entries()){
  const result=media.extractMediaClient(md,"sample/project","main");
  assert.deepEqual(JSON.parse(JSON.stringify(result)),extractMediaList(md,"sample/project","main"));
  assert.equal(result.length,1);
  assert.equal(result[0].t,["gif","video","img","img","gif","gif","video","video"][i]);
}
for (const md of ["<img width=24 src=x.gif>",'![bad](http://localhost/a.png)',"<!-- ![bad](demo.png) -->"])
  assert.equal(media.extractMediaClient(md,"test/repo","main").length,0);
assert.match(media.extractMediaClient(docs[0],"test/repo","main","docs/zh/README.md")[0].u,/docs\/zh\/demo.gif$/);
for(const w of [320,360,390,430,768,1024,1440]){
  for(let i=0;i<5;i++){
    for(const sign of [-1,1]){
      const start=i*w, end=start+sign*w*.75;
      assert.equal(media.mediaDestination(start,end,w,5,-sign*1.3,false),Math.max(0,Math.min(4,i+sign)));
      assert.equal(media.mediaDestination(start,end,w,5,-sign,true),i);
    }
  }
}
console.log("Media selection, source context, one-slide limit and cancellation PASS");

function element(){
  return {hidden:true,style:{},dataset:{},classList:{add(){},remove(){},toggle(){}},
    setAttribute(){},addEventListener(){},appendChild(){},remove(){}};
}
const frames=[], timers=[], label=element(),icon=element(),receipt=element(),toast=element();
receipt.querySelector=q=>q.endsWith("-ic")?icon:label;
const notices=runInNewContext(
  part("let refreshNoticeTimer", "/* v114 gesture arbitration")+
  part("let refreshLoaderCount", "let realtimeBusy")+
  "({toast,showRefreshNotice,hideRefreshNotice})",{
    $:q=>q==="#toast"?toast:receipt, document:{getElementById:()=>null},
    MotionState:{releaseIndicator(){}},currentView:"home",feedMode:"home",channel:"ai",
    sheetOpen:false, LANG:"zh", reducedMotion:false,
    requestAnimationFrame:f=>frames.push(f), setTimeout:f=>timers.push(f), clearTimeout(){}
  });
notices.showRefreshNotice(1,"always");
notices.toast("登录成功");
notices.showRefreshNotice(5,"newOnly");
assert.ok(receipt.hidden && !toast.hidden);
notices.showRefreshNotice(0,"always");
while(frames.length) frames.shift()();
timers[0]();timers[1](); // simulate obsolete timers firing after replacement
assert.ok(toast.hidden && !receipt.hidden && icon.hidden);
assert.equal(label.textContent,"暂时没有新项目");
notices.hideRefreshNotice();
assert.ok(receipt.hidden);
console.log("Refresh receipt priority, stale callbacks and navigation PASS");

// Execute the shipped pointer listeners, including their synchronous reduced-motion
// commit. No synthetic click is available to hide a dropped destination.
const handlers={}, nav=element(), body=element(), feed=element(), chip=element();
const switches=[];
chip.dataset.channel="ai";
nav.querySelector=q=>q.includes('"ai"')?chip:null;
nav.querySelectorAll=()=>[chip];
feed.querySelector=()=>element();
feed.contains=target=>target.inFeed;
const context={
  document:{body,addEventListener:(k,fn)=>handlers[k]=fn,createElement:element},
  window:{},performance:{now:()=>100},innerWidth:390,feedEl:feed,
  addEventListener(){},setInterval(){},setTimeout(){},requestAnimationFrame(){},
  $:q=>q==="#channels"?nav:null,visibleChannels:()=>["recommend","ai"],
  channelQueues:{peek:()=>null,switchTo:c=>switches.push(c)},sessionSeed:1,
  feedMode:"home",currentView:"home",sheetState:"closed",sheetOpen:false,
  reducedMotion:true,channel:"recommend",feedPool:null,topicGen:0,esc:x=>x,T:{},
  MotionState:{begin(){this.owner="channel"},finish(){this.owner=null},blend(){}},
  snapshotChannel(){},hideRefreshNotice(){},bumpAuthIntent(){},showView(){},pushRoute(){},renderNewsCats(){},
  moveChipIndicator(){},fitChannels(){},isDesktop:()=>false,
  loadFeed(reset,opts){assert.ok(reset && opts.restore && opts.refreshReceipt==="newOnly")}
};
runInNewContext(part("const GestureArbiter =", "const sheetEl =")+
  part("function selectFeedChannel(", '$("#searchBtn")?.addEventListener'),context);
const swipe=(zone,cancel=false)=>{
  // zone: "#channels", or a slide count for a .media origin
  // (2+ multi-slide carousel, 1 single image, 0 news cover).
  const media=typeof zone==="number"
    ? {querySelectorAll:()=>Array.from({length:zone})} : null;
  const target={inFeed:typeof zone==="number",closest:q=>q==="#channels" ? zone==="#channels"
    : q===".media" ? media : null};
  for(const [type,x] of [["pointerdown",320],["pointermove",297],["pointermove",80],
      [cancel?"pointercancel":"pointerup",80]])
    handlers[type]({pointerType:"touch",pointerId:1,clientX:x,clientY:200,target,
      timeStamp:350-x,getCoalescedEvents:()=>[],preventDefault(){}});
};
swipe(2); swipe("#channels",true); swipe("outside-feed");
assert.deepEqual(switches,[],"multi-slide media must not switch channel");
swipe("#channels");
assert.deepEqual(switches,["ai"]);
context.channel="recommend"; swipe(1);
assert.deepEqual(switches,["ai","ai"],"single image must switch channel");
context.channel="recommend"; swipe(0);
assert.deepEqual(switches,["ai","ai","ai"],"news cover must switch channel");
assert.equal(context.window.__gesture.owner,null);
assert.equal(feed.style.transform,"");
console.log("Media isolation, cancelled gesture and instant tab commit PASS");

// Real-touch carousel regression: the browser implicitly captures a touch
// pointer to the slide child, so track.setPointerCapture() fires a bubbling
// lostpointercapture from that child. It must not cancel the drag; only the
// track itself losing capture does. Runs the shipped carousel listeners.
{
  const code = part("/* v127 manual carousel drag", "\n}\nfunction skeletonCard(")
    .replace(/^.*\n/, ""); // drop the comment line, keep the shipped listeners
  const run = (loseOnTrack) => {
    const handlers = {}, child = {};
    const track = { clientWidth: 390, scrollLeft: 0, style: {}, isConnected: true,
      classList: { add() {}, remove() {} },
      scrollTo(o) { this.scrollLeft = o.left; },
      addEventListener(k, fn) { handlers[k] = fn; },
      setPointerCapture() { // browsers dispatch lostpointercapture async
        pending = { type: "lostpointercapture", pointerId: 1,
          target: loseOnTrack ? track : child };
      } };
    let pending = null;
    runInNewContext("let pauseUntil=0,motionId=0;" + code, {
      slides: [{}, {}, {}, {}], track, media: { dataset: {} },
      MotionState: { owner: null }, reducedMotion: true,
      GestureArbiter: { steal: () => true, release() {},
        velocityX: s => (s.at(-1).x - s[0].x) / Math.max(1, s.at(-1).t - s[0].t) * 1000 },
      mediaDestination: media.mediaDestination,
      performance, requestAnimationFrame() {}, springStepper() {},
    });
    const ev = (type, x) => { handlers[type]({ type, pointerType: "touch",
      pointerId: 1, isPrimary: true, clientX: x, clientY: 200,
      target: child, preventDefault() {} });
      if (pending) { const p = pending; pending = null;
        handlers.lostpointercapture(p); } };
    ev("pointerdown", 320); ev("pointermove", 297);
    ev("pointermove", 80); ev("pointerup", 80);
    return track.scrollLeft;
  };
  assert.equal(run(false), 390,
    "child lostpointercapture must not cancel a real-touch carousel drag");
  assert.equal(run(true), 0,
    "track losing capture mid-drag cancels back to the start slide");
  console.log("Carousel real-touch capture transfer PASS");
}

// Real pool loader with deterministic responses. No network or store.
const now=Date.now(), waits=[];
const pool=runInNewContext(part("const FEED_URLS =", "function hashNum(")+
  "({loadFeedPool,checkPoolAge,read:()=>feedPool})",{
    window:{},document:{addEventListener(){}},addEventListener(){},setInterval(){},
    MIRROR_PREFIXES:["https://mirror.invalid/"],THIRD_PARTY_FEED_LINES:new Set(),
    sanitizePoolItem(){},weakNet:()=>false,netRoutePref:()=>"global",
    hedgeRace:()=>new Promise(resolve=>waits.push(minutes=>resolve({
      id:"feed-raw",value:{generated_at:new Date(now-minutes*60000).toISOString(),
        items:[{full_name:"test/pool"}]}
    })))
  });
const first=pool.loadFeedPool(), second=pool.loadFeedPool(true), third=pool.loadFeedPool(true);
assert.equal(waits.length,1);
waits.shift()(8);
await first;
await new Promise(resolve=>setImmediate(resolve));
assert.equal(waits.length,1);
waits.shift()(2);
const winner=await second;
assert.equal(await third,winner);
assert.equal(Date.parse(winner.generated_at),now-120000);
const stale=pool.loadFeedPool(true), joined=pool.loadFeedPool(true);
assert.equal(waits.length,1);
waits.shift()(12);
assert.equal(await stale,winner);
assert.equal(await joined,winner);
assert.equal(waits.length,0);
console.log("Force coalescing and stale pool rollback protection PASS");
