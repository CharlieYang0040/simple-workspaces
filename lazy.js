const params = new URLSearchParams(window.location.search);
const targetUrl = (params.get("url") || "").trim();
const targetTitle = (params.get("title") || "").trim();

function isSafeUrl(url) {
  return /^(https?|file|ftp):\/\//i.test(url);
}

const titleEl = document.getElementById("lazyTitle");
const urlEl = document.getElementById("lazyUrl");
const btnLoadNow = document.getElementById("btnLoadNow");
const faviconEl = document.getElementById("lazyFavicon");

const safe = isSafeUrl(targetUrl);
const displayTitle = targetTitle || (safe ? targetUrl : "Standby Tab");

document.title = displayTitle;
if (titleEl) titleEl.textContent = displayTitle;
if (urlEl) urlEl.textContent = safe ? targetUrl : "";
if (faviconEl) {
  faviconEl.href =
    safe && typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.getURL
      ? chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(targetUrl)}&size=32`)
      : "icons/icon16.png";
}

let waking = false;
function wake() {
  if (waking || !safe) return;
  waking = true;
  window.location.replace(targetUrl);
}

if (btnLoadNow) {
  if (!safe) {
    btnLoadNow.disabled = true;
  } else {
    btnLoadNow.addEventListener("click", wake);
  }
}

if (safe) {
  if (document.visibilityState === "visible") {
    wake();
  } else {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        wake();
      }
    });
  }
}
