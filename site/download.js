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
  var apkVersion = "";
  function apply() {
    document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
    document.querySelectorAll("[data-zh]").forEach(function (el) {
      if (el.id === "apkMeta" && apkVersion) return;
      el.textContent = el.dataset[lang];
    });
    document.getElementById("langBtn").textContent = lang === "en" ? "中文" : "English";
    if (apkVersion) {
      document.getElementById("apkMeta").textContent = lang === "en"
        ? "Official package · v" + apkVersion + " · installs over the old one"
        : "官方安装包 · v" + apkVersion + " · 覆盖安装不用卸载";
    }
  }
  document.getElementById("langBtn").addEventListener("click", function () {
    lang = lang === "en" ? "zh" : "en";
    try { localStorage.setItem("gitgit:lang", lang); } catch (e) {}
    apply();
  });
  apply();
  /* Current APK is read live from app-version.json so this page
     never points at a stale build; the stable /download/gitgit.apk
     alias stays as the fallback if the fetch fails. */
  fetch("/app-version.json", { cache: "no-cache" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (j) {
      if (!j || !j.versionName) return;
      apkVersion = j.versionName;
      document.getElementById("apkBtn").href = "/download/gitgit-" + apkVersion + ".apk";
      apply();
    })
    .catch(function () {});
})();

/* Founder tier purchase (WatchaPay entitlement check): the button
   asks our server, which asks 爱猹收. Unpaid -> hosted Alipay
   purchase link/QR; paid -> granted on re-check. Any failure
   (not configured yet, upstream down) degrades to the WeChat
   manual QR below instead of a dead button. Only the founder
   tier has a button; ¥49/¥88/¥12 are not on sale. */
(function () {
  var buyBtn = document.getElementById("founderBuyBtn");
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
    pay: ["用支付宝扫码或点按钮付款 ¥29，付完回本页点「我已付款，重新检查」，页面也会自动确认。权益绑当前登录的 GitHub 账号。",
      "Scan with Alipay or tap the button to pay ¥29, then come back and tap “I have paid — check again”; this page also checks automatically. The entitlement binds to the signed-in GitHub account."],
    checking: ["正在确认到账…", "Confirming your payment…"],
    notYet: ["还没查到付款。如果刚付完，等几秒再点一次重新检查；没付的话用上方二维码或按钮付款。",
      "No payment found yet. If you just paid, wait a few seconds and check again; otherwise pay with the QR code or button above."],
    granted: ["已开通创始档终身权益，绑当前 GitHub 账号，上架后按此账号开通。不用再付第二次。",
      "Founder lifetime access is active on this GitHub account and activates at launch under the same account. No second payment needed."],
    login: ["购买前先登录 GitHub，权益绑你的账号。", "Sign in with GitHub first — the entitlement binds to your account."],
    loginLink: ["去登录 GitHub", "Sign in with GitHub"],
    fallback: ["支付宝购买暂时不可用，可以先走下方微信经营扫码收款人工通道，付款时留下认领邮箱。已通过微信付过的 19 席不要重复购买。",
      "Alipay purchase is temporarily unavailable. Use the manual WeChat merchant QR below and leave your claim email when paying. The 19 seats already paid via WeChat must not buy again."],
    error: ["确认失败，请稍后再试；也可以走下方微信人工通道。", "The check failed. Try again later, or use the manual WeChat channel below."],
    rate: ["点得太快了，等一会儿再检查。", "Too many checks — wait a moment and try again."]
  };
  function render() {
    var i = lang() === "en" ? 1 : 0;
    buyBtn.disabled = state === "busy" || state === "granted";
    payBox.classList.toggle("open", state === "pay");
    if (state === "idle") { statusEl.textContent = ""; return; }
    if (state === "login") {
      statusEl.textContent = TEXT.login[i] + " ";
      var a = document.createElement("a");
      a.href = "/api/auth/login"; a.textContent = TEXT.loginLink[i];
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
  function call(intent) {
    return fetch("/api/watcha/founder", {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json", "x-gitgit-fetch": "1" },
      body: JSON.stringify({ intent: intent })
    }).then(function (r) {
      return r.json().catch(function () { return {}; })
        .then(function (j) { return { status: r.status, body: j }; });
    });
  }
  function fallback() {
    state = "fallback"; stopPoll(); render();
    var fig = document.getElementById("wechatPayFigure");
    if (fig) fig.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function handle(res, intent) {
    var j = res.body || {};
    if (res.status === 401 || j.access === "login_required") {
      state = "login"; stopPoll(); render(); return;
    }
    if (res.status === 429) { state = "rate"; render(); return; }
    if (j.access === "granted") {
      state = "granted"; stopPoll(); render(); return;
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
    if (res.status === 503 || j.fallback === "wechat") { fallback(); return; }
    state = "error"; render();
  }
  function buy() {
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
})();
