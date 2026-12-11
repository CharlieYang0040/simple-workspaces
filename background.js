const STORAGE_KEY = "workspacesState";
const BINDINGS_KEY = "windowBindings";
const RESTORING_KEY = "restoringWindows";

function t(key, subs) {
  return chrome.i18n.getMessage(key, subs) || key;
}

const VALID_COLORS = new Set([
  "grey",
  "blue",
  "red",
  "yellow",
  "green",
  "pink",
  "purple",
  "cyan",
  "orange",
]);

const RETRO_BADGE_HEX = {
  grey: "#5a626e",
  blue: "#3b82a6",
  red: "#b54848",
  yellow: "#c49a38",
  green: "#4f8f63",
  pink: "#b05a82",
  purple: "#8f6aa8",
  cyan: "#3e8e8b",
  orange: "#c97a34",
};

const autoSaveTimers = new Map();
const restoringMemory = new Set();
let initPromise = null;
let stateQueue = Promise.resolve();

function runSerialized(fn) {
  const next = stateQueue.then(fn, fn);
  stateQueue = next.catch(() => {});
  return next;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeColor(color) {
  return VALID_COLORS.has(color) ? color : "grey";
}

function isSafeWakeUrl(url) {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  return /^(https?|file|ftp):\/\//i.test(trimmed);
}

function buildLazyUrl(url, title) {
  const base = chrome.runtime.getURL("lazy.html");
  return `${base}?url=${encodeURIComponent(url)}&title=${encodeURIComponent(title || url)}`;
}

function unwrapLazyTab(rawUrl, fallbackTitle = "") {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const base = chrome.runtime.getURL("lazy.html");
  if (!rawUrl.startsWith(base)) return null;
  try {
    const parsed = new URL(rawUrl);
    const realUrl = (parsed.searchParams.get("url") || "").trim();
    if (!isNavigableUrl(realUrl)) return null;
    const realTitle = (parsed.searchParams.get("title") || fallbackTitle || realUrl).trim();
    return { url: realUrl, title: realTitle };
  } catch {
    return null;
  }
}

function isSelfNonLazyUrl(url) {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (unwrapLazyTab(trimmed)) return false;
  const selfPrefix = chrome.runtime.getURL("");
  return Boolean(selfPrefix && trimmed.startsWith(selfPrefix));
}

function isNavigableUrl(url) {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  const selfPrefix = chrome.runtime.getURL("");
  if (selfPrefix && trimmed.startsWith(selfPrefix)) return false;
  return (
    /^(https?|file|chrome-extension|ftp):\/\//i.test(trimmed) ||
    trimmed.startsWith("chrome://") ||
    /^about:blank$/i.test(trimmed)
  );
}

function makeBadgeText(name) {
  const upper = String(name || "").trim().toUpperCase();
  if (upper === "WORKSPACE") return "WS";
  if (upper === "REFERENCE") return "REF";
  const compact = upper.replace(/\s+/g, "");
  return compact.slice(0, 3) || "WS";
}

async function ensureInitialized() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    if (
      stored &&
      stored[STORAGE_KEY] &&
      Array.isArray(stored[STORAGE_KEY].workspaces)
    ) {
      return stored[STORAGE_KEY];
    }
    const resp = await fetch(chrome.runtime.getURL("seed.json"));
    const seed = await resp.json();
    await chrome.storage.local.set({ [STORAGE_KEY]: seed });
    return seed;
  })().finally(() => {
    initPromise = null;
  });
  return initPromise;
}

async function getState() {
  await ensureInitialized();
  const res = await chrome.storage.local.get(STORAGE_KEY);
  const state = res[STORAGE_KEY] || { version: 1, workspaces: [] };
  if (!Array.isArray(state.workspaces)) {
    state.workspaces = [];
  }
  return state;
}

async function saveState(state) {
  await chrome.storage.local.set({ [STORAGE_KEY]: state });
}

async function getBindings() {
  const res = await chrome.storage.session.get(BINDINGS_KEY);
  return res[BINDINGS_KEY] || {};
}

async function setBindings(bindings) {
  await chrome.storage.session.set({ [BINDINGS_KEY]: bindings });
}

async function getRestoringMap() {
  const res = await chrome.storage.session.get(RESTORING_KEY);
  return res[RESTORING_KEY] || {};
}

async function setRestoring(windowId, active) {
  const key = String(windowId);
  if (active) {
    restoringMemory.add(windowId);
  } else {
    restoringMemory.delete(windowId);
  }
  const map = await getRestoringMap();
  if (active) {
    map[key] = true;
  } else {
    delete map[key];
  }
  await chrome.storage.session.set({ [RESTORING_KEY]: map });
}

async function isWindowRestoring(windowId) {
  if (restoringMemory.has(windowId)) return true;
  const map = await getRestoringMap();
  return Boolean(map[String(windowId)]);
}

async function pruneBindings() {
  const [windows, bindings] = await Promise.all([
    chrome.windows.getAll({ populate: false }),
    getBindings(),
  ]);
  const openIds = new Set(windows.map((w) => String(w.id)));
  let changed = false;
  const clean = {};
  for (const [wid, wsId] of Object.entries(bindings)) {
    if (openIds.has(wid)) {
      clean[wid] = wsId;
    } else {
      changed = true;
    }
  }
  if (changed) {
    await setBindings(clean);
  }
  return clean;
}

async function captureWindowItems(windowId) {
  const [rawTabs, rawGroups] = await Promise.all([
    chrome.tabs.query({ windowId }),
    chrome.tabGroups.query({ windowId }),
  ]);

  const sortedTabs = [...rawTabs].sort((a, b) => a.index - b.index);
  const groupById = new Map(rawGroups.map((g) => [g.id, g]));

  const resolvedTabs = sortedTabs.map((tab) => {
    const rawUrl = (tab.url || tab.pendingUrl || "").trim() || "chrome://newtab/";
    const lazy = unwrapLazyTab(rawUrl, tab.title);
    const url = lazy ? lazy.url : rawUrl;
    const title = lazy ? lazy.title : (tab.title || (url === "chrome://newtab/" ? "New Tab" : url));
    return { tab, rawUrl, url, title, isLazy: Boolean(lazy) };
  });

  const filteredTabs = resolvedTabs.filter((entry) => {
    if (!entry.url) return false;
    if (!entry.isLazy && isSelfNonLazyUrl(entry.rawUrl)) return false;
    return true;
  });

  const items = [];
  let currentGroupObj = null;
  let currentGroupId = chrome.tabGroups.TAB_GROUP_ID_NONE;
  let activeTabIndex = 0;

  filteredTabs.forEach(({ tab, url, title }, flatIndex) => {
    if (tab.active) {
      activeTabIndex = flatIndex;
    }
    const pinned = Boolean(tab.pinned);

    if (tab.groupId !== undefined && tab.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE && groupById.has(tab.groupId)) {
      if (tab.groupId !== currentGroupId || !currentGroupObj) {
        const meta = groupById.get(tab.groupId);
        currentGroupId = tab.groupId;
        currentGroupObj = {
          type: "group",
          title: meta.title || "",
          color: normalizeColor(meta.color),
          collapsed: Boolean(meta.collapsed),
          tabs: [],
        };
        items.push(currentGroupObj);
      }
      currentGroupObj.tabs.push({ title, url, pinned });
    } else {
      currentGroupId = chrome.tabGroups.TAB_GROUP_ID_NONE;
      currentGroupObj = null;
      items.push({ type: "tab", title, url, pinned });
    }
  });

  return { items, activeTabIndex };
}

function countItemsTabs(items) {
  let count = 0;
  for (const it of items) {
    if (it.type === "group") {
      count += Array.isArray(it.tabs) ? it.tabs.length : 0;
    } else {
      count += 1;
    }
  }
  return count;
}

async function updateBadgeForWindow(windowId) {
  if (!windowId || windowId === chrome.windows.WINDOW_ID_NONE) return;
  try {
    const [activeTabs, bindings, state] = await Promise.all([
      chrome.tabs.query({ windowId, active: true }),
      getBindings(),
      getState(),
    ]);
    const tab = activeTabs[0];
    if (!tab) return;

    const wsId = bindings[String(windowId)];
    const ws = wsId ? state.workspaces.find((w) => w.id === wsId) : null;

    if (ws) {
      await chrome.action.setBadgeText({ tabId: tab.id, text: makeBadgeText(ws.name) });
      await chrome.action.setBadgeBackgroundColor({
        tabId: tab.id,
        color: RETRO_BADGE_HEX[normalizeColor(ws.color)] || RETRO_BADGE_HEX.blue,
      });
    } else {
      await chrome.action.setBadgeText({ tabId: tab.id, text: "" });
    }
  } catch {
    // Window or tab may have just closed
  }
}

async function refreshAllBadges() {
  const windows = await chrome.windows.getAll({ populate: false });
  await Promise.all(windows.map((w) => updateBadgeForWindow(w.id)));
}

async function saveBoundWindow(windowId) {
  if (!windowId || windowId === chrome.windows.WINDOW_ID_NONE) return;
  if (await isWindowRestoring(windowId)) return;

  const bindings = await getBindings();
  const wsId = bindings[String(windowId)];
  if (!wsId) return;

  try {
    await chrome.windows.get(windowId);
  } catch {
    return;
  }

  if (await isWindowRestoring(windowId)) return;

  const { items, activeTabIndex } = await captureWindowItems(windowId);
  const tabCount = countItemsTabs(items);
  if (tabCount === 0) {
    return;
  }

  await runSerialized(async () => {
    const state = await getState();
    const ws = state.workspaces.find((w) => w.id === wsId);
    if (!ws) return;
    ws.items = items;
    ws.activeTabIndex = activeTabIndex;
    ws.updatedAt = Date.now();
    await saveState(state);
  });
}

async function scheduleAutoSave(windowId) {
  if (!windowId || windowId === chrome.windows.WINDOW_ID_NONE) return;
  if (await isWindowRestoring(windowId)) return;

  const bindings = await getBindings();
  if (!bindings[String(windowId)]) return;

  const existing = autoSaveTimers.get(windowId);
  if (existing) clearTimeout(existing);

  const timer = setTimeout(() => {
    autoSaveTimers.delete(windowId);
    saveBoundWindow(windowId).catch((err) => {
      console.error("Auto-save failed:", err);
    });
  }, 400);
  autoSaveTimers.set(windowId, timer);
}

async function discardLazyTabsInWindow(windowId, maxWaitMs = 2500) {
  try {
    const startedAt = Date.now();
    await sleep(300);

    while (Date.now() - startedAt < maxWaitMs) {
      const elapsed = Date.now() - startedAt;
      const tabs = await chrome.tabs.query({ windowId });
      const pendingLazy = tabs.filter(
        (tab) =>
          !tab.active &&
          !tab.discarded &&
          tab.id !== undefined &&
          unwrapLazyTab(tab.url || "")
      );
      if (pendingLazy.length === 0) return;

      let readyCount = 0;
      for (const tab of pendingLazy) {
        if (tab.status === "complete" && (Boolean(tab.favIconUrl) || elapsed >= maxWaitMs / 2)) {
          readyCount += 1;
          try {
            await chrome.tabs.discard(tab.id);
          } catch {
            // Ignore individual discard errors
          }
        }
      }

      if (readyCount >= pendingLazy.length) return;
      await sleep(200);
    }

    const remainingTabs = await chrome.tabs.query({ windowId });
    for (const tab of remainingTabs) {
      if (
        !tab.active &&
        !tab.discarded &&
        tab.id !== undefined &&
        unwrapLazyTab(tab.url || "")
      ) {
        try {
          await chrome.tabs.discard(tab.id);
        } catch {
          // Ignore individual discard errors
        }
      }
    }
  } catch {
    // Window may have closed
  }
}

async function openWorkspace(workspaceId) {
  const bindings = await pruneBindings();
  for (const [widStr, boundWsId] of Object.entries(bindings)) {
    if (boundWsId === workspaceId) {
      const wid = Number(widStr);
      await chrome.windows.update(wid, { focused: true });
      await updateBadgeForWindow(wid);
      return { focusedExisting: true, windowId: wid };
    }
  }

  const state = await getState();
  const ws = state.workspaces.find((w) => w.id === workspaceId);
  if (!ws) {
    throw new Error(t("errWorkspaceNotFound"));
  }

  const flatTabs = [];
  const groupMetas = [];
  for (const item of ws.items || []) {
    if (item.type === "group") {
      const groupTabs = (item.tabs || []).filter((tab) => isNavigableUrl(tab.url));
      if (groupTabs.length > 0) {
        const groupIdx = groupMetas.length;
        groupMetas.push({
          title: item.title || "",
          color: normalizeColor(item.color),
          collapsed: Boolean(item.collapsed),
        });
        for (const tab of groupTabs) {
          flatTabs.push({ ...tab, groupIdx });
        }
      }
    } else if (item.type === "tab" && isNavigableUrl(item.url)) {
      flatTabs.push({ ...item, groupIdx: null });
    }
  }

  const targetActiveIdx =
    flatTabs.length > 0 && Number.isInteger(ws.activeTabIndex)
      ? Math.max(0, Math.min(flatTabs.length - 1, ws.activeTabIndex))
      : 0;
  const activeTabSpec = flatTabs[targetActiveIdx] || null;
  const win = await chrome.windows.create({
    url: activeTabSpec ? activeTabSpec.url : undefined,
    focused: true,
  });

  await setRestoring(win.id, true);

  try {
    if (activeTabSpec) {
      const initialTabs = await chrome.tabs.query({ windowId: win.id });
      const activeCreated = initialTabs[0];
      const createdTabIds = new Array(flatTabs.length);

      if (activeCreated) {
        if (activeTabSpec.pinned) {
          await chrome.tabs.update(activeCreated.id, { pinned: true });
        }
        createdTabIds[targetActiveIdx] = activeCreated.id;
      }

      for (let i = 0; i < targetActiveIdx; i++) {
        const tabSpec = flatTabs[i];
        const created = await chrome.tabs.create({
          windowId: win.id,
          url: isSafeWakeUrl(tabSpec.url)
            ? buildLazyUrl(tabSpec.url, tabSpec.title)
            : tabSpec.url,
          index: i,
          active: false,
          pinned: Boolean(tabSpec.pinned),
        });
        createdTabIds[i] = created.id;
      }

      for (let i = targetActiveIdx + 1; i < flatTabs.length; i++) {
        const tabSpec = flatTabs[i];
        const created = await chrome.tabs.create({
          windowId: win.id,
          url: isSafeWakeUrl(tabSpec.url)
            ? buildLazyUrl(tabSpec.url, tabSpec.title)
            : tabSpec.url,
          index: i,
          active: false,
          pinned: Boolean(tabSpec.pinned),
        });
        createdTabIds[i] = created.id;
      }

      const groupBuckets = groupMetas.map((meta) => ({
        meta,
        tabIds: [],
        containsActive: false,
      }));
      for (let i = 0; i < flatTabs.length; i++) {
        const gIdx = flatTabs[i].groupIdx;
        const tid = createdTabIds[i];
        if (gIdx !== null && tid !== undefined) {
          groupBuckets[gIdx].tabIds.push(tid);
          if (i === targetActiveIdx) {
            groupBuckets[gIdx].containsActive = true;
          }
        }
      }

      for (const bucket of groupBuckets) {
        if (bucket.tabIds.length === 0) continue;
        const groupId = await chrome.tabs.group({
          tabIds: bucket.tabIds,
          createProperties: { windowId: win.id },
        });
        await chrome.tabGroups.update(groupId, {
          title: bucket.meta.title,
          color: bucket.meta.color,
          collapsed: bucket.containsActive ? false : bucket.meta.collapsed,
        });
      }
    }

    const updatedBindings = await pruneBindings();
    updatedBindings[String(win.id)] = ws.id;
    await setBindings(updatedBindings);
    await updateBadgeForWindow(win.id);

    await discardLazyTabsInWindow(win.id, 2500);
    await sleep(200);
    return { created: true, windowId: win.id };
  } finally {
    await setRestoring(win.id, false);
  }
}

async function openSingleGroup(workspaceId, itemIndex, targetWindowId) {
  const state = await getState();
  const ws = state.workspaces.find((w) => w.id === workspaceId);
  if (!ws) throw new Error(t("errWorkspaceNotFound"));

  const item = (ws.items || [])[itemIndex];
  if (!item || item.type !== "group") {
    throw new Error(t("errGroupNotFound"));
  }

  const tabs = (item.tabs || []).filter((tab) => isNavigableUrl(tab.url));
  if (tabs.length === 0) {
    throw new Error(t("errNoTabsToOpen"));
  }

  const wasRestoring = await isWindowRestoring(targetWindowId);
  if (!wasRestoring) {
    await setRestoring(targetWindowId, true);
  }

  try {
    const existingTabs = await chrome.tabs.query({ windowId: targetWindowId });
    let nextIndex = existingTabs.length;
    const createdIds = [];

    for (let i = 0; i < tabs.length; i++) {
      const tabSpec = tabs[i];
      const isActive = i === 0;
      const created = await chrome.tabs.create({
        windowId: targetWindowId,
        url: isActive
          ? tabSpec.url
          : isSafeWakeUrl(tabSpec.url)
            ? buildLazyUrl(tabSpec.url, tabSpec.title)
            : tabSpec.url,
        index: nextIndex,
        active: isActive,
        pinned: false,
      });
      nextIndex += 1;
      createdIds.push(created.id);
    }

    const groupId = await chrome.tabs.group({
      tabIds: createdIds,
      createProperties: { windowId: targetWindowId },
    });
    await chrome.tabGroups.update(groupId, {
      title: item.title || "",
      color: normalizeColor(item.color),
      collapsed: false,
    });

    await discardLazyTabsInWindow(targetWindowId, 2000);

    return { groupId, openedTabs: createdIds.length };
  } finally {
    if (!wasRestoring) {
      await setRestoring(targetWindowId, false);
      scheduleAutoSave(targetWindowId);
    }
  }
}

chrome.runtime.onInstalled.addListener(() => {
  ensureInitialized().then(refreshAllBadges).catch(console.error);
});

chrome.runtime.onStartup.addListener(() => {
  ensureInitialized().then(refreshAllBadges).catch(console.error);
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId !== chrome.windows.WINDOW_ID_NONE) {
    updateBadgeForWindow(windowId);
  }
});

chrome.windows.onRemoved.addListener(async (windowId) => {
  const timer = autoSaveTimers.get(windowId);
  if (timer) {
    clearTimeout(timer);
    autoSaveTimers.delete(windowId);
  }
  await setRestoring(windowId, false);
  const bindings = await getBindings();
  if (bindings[String(windowId)]) {
    delete bindings[String(windowId)];
    await setBindings(bindings);
  }
});

async function wakeLazyTabIfNeeded(tabId) {
  try {
    const tab = await chrome.tabs.get(tabId);
    const unwrapped = unwrapLazyTab(tab.url || tab.pendingUrl || "", tab.title);
    if (unwrapped) {
      await chrome.tabs.update(tabId, { url: unwrapped.url });
    }
  } catch {
    // Tab may have already closed
  }
}

chrome.tabs.onActivated.addListener((activeInfo) => {
  updateBadgeForWindow(activeInfo.windowId);
  wakeLazyTabIfNeeded(activeInfo.tabId);
  scheduleAutoSave(activeInfo.windowId);
});

chrome.tabs.onCreated.addListener((tab) => {
  scheduleAutoSave(tab.windowId);
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (
    changeInfo.url ||
    changeInfo.title ||
    changeInfo.pinned !== undefined ||
    changeInfo.status === "complete"
  ) {
    scheduleAutoSave(tab.windowId);
  }
});

chrome.tabs.onMoved.addListener((_tabId, moveInfo) => {
  scheduleAutoSave(moveInfo.windowId);
});

chrome.tabs.onAttached.addListener((_tabId, attachInfo) => {
  scheduleAutoSave(attachInfo.newWindowId);
});

chrome.tabs.onDetached.addListener((_tabId, detachInfo) => {
  scheduleAutoSave(detachInfo.oldWindowId);
});

chrome.tabs.onRemoved.addListener((_tabId, removeInfo) => {
  if (removeInfo.isWindowClosing) return;
  scheduleAutoSave(removeInfo.windowId);
});

chrome.tabGroups.onCreated.addListener((group) => {
  scheduleAutoSave(group.windowId);
});

chrome.tabGroups.onUpdated.addListener((group) => {
  scheduleAutoSave(group.windowId);
});

chrome.tabGroups.onMoved.addListener((group) => {
  scheduleAutoSave(group.windowId);
});

chrome.tabGroups.onRemoved.addListener((group) => {
  scheduleAutoSave(group.windowId);
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    switch (msg.type) {
      case "GET_STATE": {
        const [state, bindings, restoring, win] = await Promise.all([
          getState(),
          pruneBindings(),
          getRestoringMap(),
          chrome.windows.getLastFocused({ populate: false }).catch(() => null),
        ]);
        const currentWindowId = win ? win.id : null;
        const currentWorkspaceId = currentWindowId
          ? bindings[String(currentWindowId)] || null
          : null;
        return {
          ok: true,
          workspaces: state.workspaces,
          bindings,
          restoring,
          currentWindowId,
          currentWorkspaceId,
        };
      }

      case "OPEN_WORKSPACE": {
        const res = await openWorkspace(msg.workspaceId);
        return { ok: true, ...res };
      }

      case "OPEN_SINGLE_GROUP": {
        const res = await openSingleGroup(
          msg.workspaceId,
          msg.itemIndex,
          msg.targetWindowId
        );
        return { ok: true, ...res };
      }

      case "CREATE_WORKSPACE": {
        const name = String(msg.name || "").trim();
        if (!name) throw new Error(t("errNameRequired"));
        const color = normalizeColor(msg.color || "blue");
        const captured = msg.fromCurrentWindow
          ? await captureWindowItems(msg.windowId)
          : { items: [], activeTabIndex: 0 };
        const newWs = {
          id: `ws-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name,
          color,
          updatedAt: Date.now(),
          activeTabIndex: captured.activeTabIndex,
          items: captured.items,
        };
        await runSerialized(async () => {
          const state = await getState();
          state.workspaces.push(newWs);
          await saveState(state);
        });
        if (msg.fromCurrentWindow && msg.windowId) {
          const bindings = await pruneBindings();
          bindings[String(msg.windowId)] = newWs.id;
          await setBindings(bindings);
          await updateBadgeForWindow(msg.windowId);
        }
        return { ok: true, workspace: newWs };
      }

      case "BIND_WINDOW": {
        const { workspaceId, windowId, overwriteFromWindow } = msg;
        if (!windowId) throw new Error(t("errWindowNotFound"));

        const bindings = await pruneBindings();
        for (const [wid, boundWsId] of Object.entries(bindings)) {
          if (boundWsId === workspaceId && wid !== String(windowId)) {
            delete bindings[wid];
          }
        }
        bindings[String(windowId)] = workspaceId;

        if (overwriteFromWindow) {
          const { items, activeTabIndex } = await captureWindowItems(windowId);
          await runSerialized(async () => {
            const state = await getState();
            const ws = state.workspaces.find((w) => w.id === workspaceId);
            if (!ws) throw new Error(t("errWorkspaceNotFound"));
            ws.items = items;
            ws.activeTabIndex = activeTabIndex;
            ws.updatedAt = Date.now();
            await saveState(state);
          });
        }

        await setBindings(bindings);
        await refreshAllBadges();
        return { ok: true };
      }

      case "UNBIND_WINDOW": {
        const { windowId } = msg;
        const bindings = await pruneBindings();
        delete bindings[String(windowId)];
        await setBindings(bindings);
        await updateBadgeForWindow(windowId);
        return { ok: true };
      }

      case "UPDATE_WORKSPACE_META": {
        const { workspaceId, name, color } = msg;
        const cleanName = String(name || "").trim();
        if (!cleanName) throw new Error(t("errNameRequired"));
        await runSerialized(async () => {
          const state = await getState();
          const ws = state.workspaces.find((w) => w.id === workspaceId);
          if (!ws) throw new Error(t("errWorkspaceNotFound"));
          ws.name = cleanName;
          ws.color = normalizeColor(color);
          ws.updatedAt = Date.now();
          await saveState(state);
        });
        await refreshAllBadges();
        return { ok: true };
      }

      case "DELETE_WORKSPACE": {
        const { workspaceId } = msg;
        await runSerialized(async () => {
          const state = await getState();
          state.workspaces = state.workspaces.filter((w) => w.id !== workspaceId);
          await saveState(state);
        });
        const bindings = await pruneBindings();
        for (const [wid, boundWsId] of Object.entries(bindings)) {
          if (boundWsId === workspaceId) {
            delete bindings[wid];
          }
        }
        await setBindings(bindings);
        await refreshAllBadges();
        return { ok: true };
      }

      case "IMPORT_STATE": {
        const incoming = msg.state;
        if (!incoming || !Array.isArray(incoming.workspaces)) {
          throw new Error(t("errInvalidBackup"));
        }
        const sanitized = {
          version: 1,
          workspaces: incoming.workspaces.map((w, idx) => ({
            id: String(w.id || `ws-imp-${Date.now()}-${idx}`),
            name: String(w.name || `Workspace ${idx + 1}`),
            color: normalizeColor(w.color),
            updatedAt: Number(w.updatedAt) || Date.now(),
            activeTabIndex: Number.isInteger(w.activeTabIndex) ? w.activeTabIndex : 0,
            items: Array.isArray(w.items) ? w.items : [],
          })),
        };
        await runSerialized(async () => {
          await saveState(sanitized);
        });
        await pruneBindings();
        await refreshAllBadges();
        return { ok: true, count: sanitized.workspaces.length };
      }

      default:
        return { ok: false, error: t("errUnknownMessage", [String(msg.type)]) };
    }
  })()
    .then((res) => sendResponse(res))
    .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
  return true;
});
