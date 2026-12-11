const params = new URLSearchParams(window.location.search);
const targetUrl = (params.get("url") || "").trim();
const targetTitle = (params.get("title") || "").trim();

function isSafeUrl(url) {
  return /^(https?|file|ftp):\/\//i.test(url) || /^chrome:\/\//i.test(url);
}

const titleEl = document.getElementById("lazyTitle");
const urlEl = document.getElementById("lazyUrl");
const btnLoadNow = document.getElementById("btnLoadNow");

const safe = isSafeUrl(targetUrl);
const displayTitle = targetTitle || (safe ? targetUrl : "Standby Tab");

document.title = displayTitle;
if (titleEl) titleEl.textContent = displayTitle;
if (urlEl) urlEl.textContent = safe ? targetUrl : "";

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
    setTimeout(() => {
      if (document.visibilityState !== "visible" && !waking) {
        chrome.runtime.sendMessage({ type: "LAZY_TAB_READY" }, () => {
          void chrome.runtime.lastError;
        });
      }
    }, 150);
  }
}
