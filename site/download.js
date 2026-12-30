/* v412 (#107): same theme contract as the main site — manual
   dark/light wins, system follows the OS live (incl. old WebKit
   addListener), cross-tab changes apply, and the browser chrome
   (theme-color metas) matches the effective theme, not the OS. */
(function(){var mq=matchMedia("(prefers-color-scheme: dark)");
function pref(){try{var t=localStorage.getItem("gitgit:theme");return t==="dark"||t==="light"?t:"system";}catch(e){return "system";}}
function apply(){var p=pref();var dark=p==="dark"||(p==="system"&&mq.matches);
var e=document.documentElement;e.dataset.theme=dark?"dark":"light";e.style.colorScheme=dark?"dark":"light";
var ms=document.querySelectorAll('meta[name="theme-color"]');
for(var i=0;i<ms.length;i++)ms[i].content=dark?"#000000":"#ffffff";}
apply();
if(mq.addEventListener)mq.addEventListener("change",apply);
else if(mq.addListener)mq.addListener(apply);
addEventListener("pageshow",apply);
addEventListener("storage",function(e){if(e.key==="gitgit:theme")apply();});})();
(function () {
  var lang = "zh";
  try { lang = localStorage.getItem("gitgit:lang") || (navigator.language || "zh").slice(0, 2); } catch (e) {}
  if (lang !== "en") lang = "zh";
  function apply() {
    document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
    document.querySelectorAll("[data-zh]").forEach(function (el) {
      el.textContent = el.dataset[lang];
    });
    document.getElementById("langBtn").textContent = lang === "en" ? "中文" : "English";
  }
  document.getElementById("langBtn").addEventListener("click", function () {
    lang = lang === "en" ? "zh" : "en";
    try { localStorage.setItem("gitgit:lang", lang); } catch (e) {}
    apply();
  });
  apply();
})();

/* Founder tier purchase (WatchaPay entitlement check): the button
   asks our server, which asks 爱猹收. Unpaid -> hosted Alipay
   purchase link/QR; paid -> granted on re-check. Any failure
   (not configured yet, upstream down) degrades to the WeChat
   manual QR below instead of a dead button. Only the founder
   tier has a button; ¥49/¥88/¥12 are not on sale. */
(function () {
  var buyBtn = document.getElementById("founderBuyBtn");
  var emailEl = document.getElementById("founderEmail");
  if (!buyBtn) return;
  var statusEl = document.getElementById("founderStatus");
  var payBox = document.getElementById("founderPay");
  var qrImg = document.getElementById("founderQr");
  var payLink = document.getElementById("founderPayLink");
  var recheckBtn = document.getElementById("founderRecheckBtn");
  var state = "idle"; /* idle|busy|pay|granted|login|fallback|error */
  var pollTimer = null, pollLeft = 0;
  function lang() {
    try { return localStorage.getItem("gitgit:lang") === "en" ? "en" : "zh"; }
    catch (e) { return "zh"; }
  }
  var TEXT = {
    busy: ["正在确认购买状态…", "Checking purchase status…"],
    pay: ["用支付宝扫码或点按钮付款 ¥29，付完回本页点「我已付款，重新检查」，页面也会自动确认。权益绑你填的认领邮箱，确认函自动发到该邮箱。",
      "Scan with Alipay or tap the button to pay ¥29, then come back and tap “I have paid — check again”; this page also checks automatically. The entitlement binds to your claim email; the confirmation is emailed there automatically."],
    checking: ["正在确认到账…", "Confirming your payment…"],
    notYet: ["还没查到付款。如果刚付完，等几秒再点一次重新检查；没付的话用上方二维码或按钮付款。",
      "No payment found yet. If you just paid, wait a few seconds and check again; otherwise pay with the QR code or button above."],
    granted: ["已开通创始档终身权益，绑你的认领邮箱，确认函将自动发送到该邮箱，上架后凭邮箱认领。不用再付第二次。",
      "Founder lifetime access is active on your claim email; the confirmation will be emailed automatically. Claim with that email at launch. No second payment needed."],
    login: ["权益绑你的 GitHub 账号", "Entitlement binds to your GitHub account"],
    loginLink: ["去登录 GitHub", "Sign in with GitHub"],
    fallback: ["支付宝购买暂时不可用，可以先点微信购买扫码，付款时留下认领邮箱。已微信付过的不要重复购买。",
      "Alipay purchase is temporarily unavailable. Use the WeChat purchase QR and leave your claim email when paying. Already paid via WeChat? Do not buy again."],
    already: ["这个邮箱已有创始档权益，不用再付第二次。",
      "This email already has founder access. No second payment needed."],
    soldOut: ["创始档限量已售完。网页版永远免费，早鸟档上架后再开。",
      "The founder tier is sold out. The web version stays free; early bird opens after launch."],
    error: ["确认失败，请稍后再试；也可以点微信购买。", "The check failed. Try again later, or use WeChat purchase."],
    rate: ["点得太快了，等一会儿再检查。", "Too many checks — wait a moment and try again."],
    badEmail: ["先填对认领邮箱，权益绑这个邮箱。", "Enter a valid claim email first — the entitlement binds there."]
  };
  function render() {
    var i = lang() === "en" ? 1 : 0;
    if (emailEl) emailEl.placeholder = emailEl.dataset[i ? "enPh" : "zhPh"] || emailEl.placeholder;
    if (emailEl) emailEl.disabled = state === "pay" || state === "granted" || state === "already";
    buyBtn.disabled = state === "busy" || state === "granted" ||
      state === "already" || state === "soldOut";
    payBox.classList.toggle("open", state === "pay");
    if (state !== "login") statusEl.className = "founder-status";
    if (state === "idle") { statusEl.textContent = ""; return; }
    if (state === "login") {
      statusEl.textContent = "";
      statusEl.className = "founder-status founder-login";
      var span = document.createElement("span");
      span.textContent = TEXT.login[i];
      statusEl.appendChild(span);
      var a = document.createElement("a");
      a.href = "/api/auth/login?return=%2Fdownload";
      a.textContent = TEXT.loginLink[i];
      statusEl.appendChild(a);
      return;
    }
    statusEl.textContent = TEXT[state] ? TEXT[state][i] : "";
  }
  document.getElementById("langBtn").addEventListener("click", function () {
    setTimeout(render, 0);
  });
  function stopPoll() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }
  function startPoll() {
    stopPoll(); pollLeft = 36; /* ~3 minutes at 5s */
    pollTimer = setInterval(function () {
      if (--pollLeft <= 0) { stopPoll(); return; }
      check(true);
    }, 5000);
  }
  function callOnce(intent) {
    return fetch("/api/watcha/founder", {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json", "x-gitgit-fetch": "1" },
      body: JSON.stringify({ intent: intent, email: emailEl ? emailEl.value.trim() : "" })
    }).then(function (r) {
      return r.json().catch(function () { return {}; })
        .then(function (j) { return { status: r.status, body: j }; });
    });
  }
  function call(intent) {
    /* One silent retry on a network blip / bare 5xx (deploy
       propagation, in-app WebView hiccup): the buyer should
       never see a dead "确认失败" for a transient failure.
       Purchase is idempotent server-side (same email hash,
       same reservation), so retrying cannot double-sell. */
    return callOnce(intent).then(function (res) {
      if (res.status >= 500 && !(res.body && res.body.fallback))
        return retryCall(intent);
      return res;
    }, function () { return retryCall(intent); });
  }
  function retryCall(intent) {
    return new Promise(function (resolve) { setTimeout(resolve, 900); })
      .then(function () { return callOnce(intent); });
  }
  function fallback() {
    state = "fallback"; stopPoll(); render();
    var panel = document.getElementById("wechatPayPanel");
    if (panel) { panel.classList.add("open"); panel.scrollIntoView({ behavior: "smooth", block: "center" }); }
  }
  function handle(res, intent) {
    var j = res.body || {};
    if (res.status === 401 || j.access === "login_required") {
      state = "login"; stopPoll(); render(); return;
    }
    if (res.status === 429) { state = "rate"; render(); return; }
    if (j.access === "bad_email") { state = "badEmail"; render(); return; }
    if (j.access === "granted") {
      state = "granted"; stopPoll(); render(); return;
    }
    if (j.access === "already_granted") {
      state = "already"; stopPoll(); render(); return;
    }
    if (j.access === "sold_out") {
      state = "soldOut"; stopPoll(); render(); return;
    }
    if (j.access === "purchase_required") {
      if (intent === "check") {
        state = "pay"; statusEl.textContent = TEXT.notYet[lang() === "en" ? 1 : 0];
        payBox.classList.add("open"); buyBtn.disabled = false;
        return;
      }
      var p = j.purchase || {};
      if (p.qr_code_url) { qrImg.src = p.qr_code_url; qrImg.hidden = false; }
      else qrImg.hidden = true;
      if (p.url) { payLink.href = p.url; payLink.style.display = ""; }
      else payLink.style.display = "none";
      state = "pay"; render(); startPoll(); return;
    }
    if (res.status === 503 || res.status === 403 || j.fallback === "wechat") { fallback(); return; }
    state = "error"; render();
  }
  function buy() {
    var em = emailEl ? emailEl.value.trim() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
      state = "badEmail"; render(); if (emailEl) emailEl.focus(); return;
    }
    var ok = confirm(lang() === "en"
      ? "Entitlement binds to " + em + ". A wrong email cannot be claimed. Continue?"
      : "权益将绑到 " + em + "，填错将无法认领。确认无误？");
    if (!ok) return;
    state = "busy"; render();
    call("purchase").then(function (res) { handle(res, "purchase"); })
      .catch(function () { state = "error"; render(); });
  }
  function check(silent) {
    if (!silent) {
      statusEl.textContent = TEXT.checking[lang() === "en" ? 1 : 0];
    }
    call("check").then(function (res) { handle(res, "check"); })
      .catch(function () { if (!silent) { state = "error"; render(); } });
  }
  buyBtn.addEventListener("click", buy);
  recheckBtn.addEventListener("click", function () { check(false); });
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && state === "pay") check(true);
  });
  render();
  var wb = document.getElementById("wechatBuyBtn");
  if (wb) wb.addEventListener("click", function () {
    var panel = document.getElementById("wechatPayPanel");
    var open = panel.classList.toggle("open");
    wb.setAttribute("aria-expanded", open ? "true" : "false");
  });
})();
