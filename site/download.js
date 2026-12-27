/* v404 (#107): same theme contract as the main site — manual
   dark/light wins, system follows the OS live (incl. old WebKit
   addListener), cross-tab changes apply, and the browser chrome
   (theme-color metas) matches the effective theme, not the OS. */
(function(){var mq=matchMedia("(prefers-color-scheme: dark)");
function pref(){try{var t=localStorage.getItem("gitgit:theme");return t==="dark"||t==="light"?t:"system";}catch(e){return "system";}}
function apply(){var p=pref();var dark=p==="dark"||(p==="system"&&mq.matches);
var e=document.documentElement;e.dataset.theme=dark?"dark":"light";e.style.colorScheme=dark?"dark":"light";
var ms=document.querySelectorAll('meta[name="theme-color"]');
for(var i=0;i<ms.length;i++)ms[i].content=dark?"#010409":"#ffffff";}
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
  var WECHAT_GROUP_EXPIRES = Date.parse("2027-01-04T00:00:00+08:00");
  function apply() {
    document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
    document.querySelectorAll("[data-zh]").forEach(function (el) {
      if (el.id === "apkMeta" && apkVersion) return;
      el.textContent = el.dataset[lang];
    });
    document.getElementById("langBtn").textContent = lang === "en" ? "中文" : "English";
    if (Date.now() >= WECHAT_GROUP_EXPIRES) {
      var qr = document.getElementById("wechatGroupQr");
      var valid = document.getElementById("wechatGroupValid");
      if (qr) qr.classList.add("qr-expired");
      if (valid) valid.textContent = lang === "en"
        ? "Group code expired, update pending"
        : "群码已过期，待更新";
    }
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
