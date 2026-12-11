function t(key, subs) {
  return chrome.i18n.getMessage(key, subs) || key;
}

const VINTAGE_COLORS = [
  { id: "grey", labelKey: "colorGrey", hex: "#6b7380" },
  { id: "blue", labelKey: "colorBlue", hex: "#3b82a6" },
  { id: "red", labelKey: "colorRed", hex: "#b54848" },
  { id: "yellow", labelKey: "colorYellow", hex: "#d49a3a" },
  { id: "green", labelKey: "colorGreen", hex: "#4f8f63" },
  { id: "pink", labelKey: "colorPink", hex: "#b05a82" },
  { id: "purple", labelKey: "colorPurple", hex: "#8f6aa8" },
  { id: "cyan", labelKey: "colorCyan", hex: "#4fa8a5" },
  { id: "orange", labelKey: "colorOrange", hex: "#c97a34" },
];

const COLOR_HEX_MAP = Object.fromEntries(VINTAGE_COLORS.map((c) => [c.id, c.hex]));
const IS_IMPORT_WINDOW = new URLSearchParams(window.location.search).get("import") === "1";

if (IS_IMPORT_WINDOW) {
  document.body.classList.add("import-mode");
}

const state = {
  workspaces: [],
  bindings: {},
  currentWindowId: null,
  currentWorkspaceId: null,
  expandedIds: new Set(),
  openingId: null,
  confirmDeleteId: null,
  confirmBindId: null,
  formMode: null, // "create" | "edit" | null
  editingWorkspaceId: null,
  selectedColor: "blue",
};

const els = {
  toast: document.getElementById("toast"),
  formPanel: document.getElementById("formPanel"),
  formTitle: document.getElementById("formTitle"),
  wsForm: document.getElementById("wsForm"),
  wsNameInput: document.getElementById("wsNameInput"),
  colorPicker: document.getElementById("colorPicker"),
  captureRow: document.getElementById("captureRow"),
  wsFromCurrent: document.getElementById("wsFromCurrent"),
  btnSubmitForm: document.getElementById("btnSubmitForm"),
  btnCancelForm: document.getElementById("btnCancelForm"),
  importPanel: document.getElementById("importPanel"),
  importTextarea: document.getElementById("importTextarea"),
  btnPickFile: document.getElementById("btnPickFile"),
  importFileInput: document.getElementById("importFileInput"),
  btnApplyImport: document.getElementById("btnApplyImport"),
  btnCancelImport: document.getElementById("btnCancelImport"),
  workspaceList: document.getElementById("workspaceList"),
  statusLeft: document.getElementById("statusLeft"),
  btnNew: document.getElementById("btnNew"),
  btnExport: document.getElementById("btnExport"),
  btnImport: document.getElementById("btnImport"),
};

function applyStaticI18n() {
  document.documentElement.lang = chrome.i18n.getUILanguage();
  for (const el of document.querySelectorAll("[data-i18n]")) {
    el.textContent = t(el.dataset.i18n);
  }
  for (const el of document.querySelectorAll("[data-i18n-title]")) {
    el.title = t(el.dataset.i18nTitle);
  }
  for (const el of document.querySelectorAll("[data-i18n-placeholder]")) {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  }
  for (const el of document.querySelectorAll("[data-i18n-aria]")) {
    el.setAttribute("aria-label", t(el.dataset.i18nAria));
  }
}

function sendMsg(payload) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(payload, (resp) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!resp || !resp.ok) {
        reject(new Error(resp?.error || t("errRequestFailed")));
        return;
      }
      resolve(resp);
    });
  });
}

let toastTimer = null;
function showToast(message, isError = false) {
  if (toastTimer) clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.classList.toggle("error", isError);
  els.toast.classList.remove("hidden");
  toastTimer = setTimeout(() => {
    els.toast.classList.add("hidden");
  }, 3200);
}

function summarizeWorkspace(ws) {
  let groups = 0;
  let tabs = 0;
  for (const item of ws.items || []) {
    if (item.type === "group") {
      groups += 1;
      tabs += Array.isArray(item.tabs) ? item.tabs.length : 0;
    } else if (item.type === "tab") {
      tabs += 1;
    }
  }
  return { groups, tabs };
}

function findBoundWindowId(workspaceId) {
  for (const [wid, boundWsId] of Object.entries(state.bindings)) {
    if (boundWsId === workspaceId) return Number(wid);
  }
  return null;
}

function closeAllDrawers() {
  state.formMode = null;
  state.editingWorkspaceId = null;
  els.formPanel.classList.add("hidden");
  els.importPanel.classList.add("hidden");
}

function renderColorPicker() {
  els.colorPicker.innerHTML = "";
  for (const c of VINTAGE_COLORS) {
    const label = t(c.labelKey);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "color-swatch" + (state.selectedColor === c.id ? " selected" : "");
    btn.style.backgroundColor = c.hex;
    btn.title = label;
    btn.setAttribute("aria-label", label);
    btn.addEventListener("click", () => {
      state.selectedColor = c.id;
      renderColorPicker();
    });
    els.colorPicker.appendChild(btn);
  }
}

function openCreateForm() {
  closeAllDrawers();
  state.formMode = "create";
  state.editingWorkspaceId = null;
  state.selectedColor = "blue";
  els.formTitle.textContent = t("drawerNewTitle");
  els.wsNameInput.value = "";
  els.captureRow.classList.remove("hidden");
  els.wsFromCurrent.checked = true;
  els.btnSubmitForm.textContent = t("btnCreateUnit");
  els.formPanel.classList.remove("hidden");
  renderColorPicker();
  els.wsNameInput.focus();
}

function openEditForm(ws) {
  closeAllDrawers();
  state.formMode = "edit";
  state.editingWorkspaceId = ws.id;
  state.selectedColor = COLOR_HEX_MAP[ws.color] ? ws.color : "blue";
  els.formTitle.textContent = t("drawerEditTitle");
  els.wsNameInput.value = ws.name;
  els.captureRow.classList.add("hidden");
  els.btnSubmitForm.textContent = t("btnSaveConfig");
  els.formPanel.classList.remove("hidden");
  renderColorPicker();
  els.wsNameInput.focus();
}

function renderFooterStatus() {
  els.statusLeft.innerHTML = "";
  const currentWs = state.currentWorkspaceId
    ? state.workspaces.find((w) => w.id === state.currentWorkspaceId)
    : null;

  const info = document.createElement("div");
  info.className = "footer-info";

  const sq = document.createElement("span");
  sq.className = "signal-sq" + (currentWs ? "" : " off");

  const label = document.createElement("span");
  label.className = "footer-label";

  if (currentWs) {
    const strong = document.createElement("strong");
    strong.textContent = currentWs.name;
    label.append(strong, document.createTextNode(t("statusAutoSaving")));
    info.append(sq, label);

    const btnUnbind = document.createElement("button");
    btnUnbind.type = "button";
    btnUnbind.className = "term-btn mini";
    btnUnbind.textContent = t("btnUnbind");
    btnUnbind.addEventListener("click", async () => {
      try {
        await sendMsg({ type: "UNBIND_WINDOW", windowId: state.currentWindowId });
        showToast(t("toastUnbound"));
        await refreshState();
      } catch (err) {
        showToast(err.message, true);
      }
    });
    els.statusLeft.append(info, btnUnbind);
  } else {
    label.textContent = t("statusUnbound");
    info.append(sq, label);

    if (state.currentWindowId && !IS_IMPORT_WINDOW) {
      const btnQuickSave = document.createElement("button");
      btnQuickSave.type = "button";
      btnQuickSave.className = "term-btn mini";
      btnQuickSave.textContent = t("btnSaveCurrentWindow");
      btnQuickSave.addEventListener("click", openCreateForm);
      els.statusLeft.append(info, btnQuickSave);
    } else {
      els.statusLeft.append(info);
    }
  }
}

function renderWorkspaces() {
  els.workspaceList.innerHTML = "";

  if (state.workspaces.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.append(document.createTextNode(t("emptyTitle")));
    const sub = document.createElement("div");
    sub.className = "empty-sub";
    sub.textContent = t("emptySub");
    empty.appendChild(sub);
    els.workspaceList.appendChild(empty);
    return;
  }

  state.workspaces.forEach((ws, wsIdx) => {
    const boundWinId = findBoundWindowId(ws.id);
    const isOpen = boundWinId !== null;
    const isCurrentWindowWs = ws.id === state.currentWorkspaceId;
    const isOpening = state.openingId === ws.id;
    const { groups, tabs } = summarizeWorkspace(ws);
    const accentHex = COLOR_HEX_MAP[ws.color] || COLOR_HEX_MAP.blue;

    const unit = document.createElement("article");
    unit.className = "ws-unit" + (isCurrentWindowWs ? " current-bound" : "");
    unit.style.borderLeftColor = accentHex;

    const mainRow = document.createElement("div");
    mainRow.className = "ws-main";

    const groupItems = (ws.items || [])
      .map((item, idx) => ({ item, idx }))
      .filter((entry) => entry.item.type === "group");

    if (groupItems.length > 0) {
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "tree-btn";
      toggle.textContent = state.expandedIds.has(ws.id) ? "▾" : "▸";
      toggle.title = t("tooltipToggleGroups");
      toggle.addEventListener("click", () => {
        if (state.expandedIds.has(ws.id)) {
          state.expandedIds.delete(ws.id);
        } else {
          state.expandedIds.add(ws.id);
        }
        renderWorkspaces();
      });
      mainRow.appendChild(toggle);
    } else {
      const spacer = document.createElement("span");
      spacer.className = "tree-spacer";
      mainRow.appendChild(spacer);
    }

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "ws-trigger";
    trigger.disabled = isOpening;
    trigger.title = isOpen ? t("tooltipFocusOpen") : t("tooltipOpenNew");

    const topLine = document.createElement("div");
    topLine.className = "ws-top";

    const idxEl = document.createElement("span");
    idxEl.className = "ws-index";
    idxEl.textContent = String(wsIdx + 1).padStart(2, "0");

    const nameEl = document.createElement("span");
    nameEl.className = "ws-name";
    nameEl.textContent = ws.name;

    const statusEl = document.createElement("span");
    if (isOpening) {
      statusEl.className = "ws-status open";
      statusEl.textContent = t("statusLoading");
    } else if (isCurrentWindowWs) {
      statusEl.className = "ws-status active";
      statusEl.textContent = t("statusActive");
    } else if (isOpen) {
      statusEl.className = "ws-status open";
      statusEl.textContent = t("statusOpen");
    } else {
      statusEl.className = "ws-status stored";
      statusEl.textContent = t("statusStandby");
    }

    topLine.append(idxEl, nameEl, statusEl);

    const tele = document.createElement("div");
    tele.className = "ws-telemetry";
    tele.textContent = `${String(groups).padStart(2, "0")} GRP · ${String(tabs).padStart(2, "0")} TAB`;

    trigger.append(topLine, tele);

    trigger.addEventListener("click", async () => {
      state.openingId = ws.id;
      renderWorkspaces();
      try {
        await sendMsg({ type: "OPEN_WORKSPACE", workspaceId: ws.id });
        window.close();
      } catch (err) {
        state.openingId = null;
        showToast(err.message, true);
        await refreshState();
      }
    });

    const actions = document.createElement("div");
    actions.className = "ws-actions";

    if (!isCurrentWindowWs && state.currentWindowId && !IS_IMPORT_WINDOW) {
      const btnBind = document.createElement("button");
      btnBind.type = "button";
      const confirmingBind = state.confirmBindId === ws.id;
      btnBind.className = "term-btn mini" + (confirmingBind ? " confirm-bind" : "");
      btnBind.textContent = confirmingBind ? t("btnConfirmOverwrite") : t("btnBind");
      btnBind.title = t("tooltipBind");
      btnBind.addEventListener("click", async () => {
        if (!confirmingBind) {
          state.confirmBindId = ws.id;
          state.confirmDeleteId = null;
          renderWorkspaces();
          return;
        }
        try {
          state.confirmBindId = null;
          await sendMsg({
            type: "BIND_WINDOW",
            workspaceId: ws.id,
            windowId: state.currentWindowId,
            overwriteFromWindow: true,
          });
          showToast(t("toastBoundSaved", [ws.name]));
          await refreshState();
        } catch (err) {
          showToast(err.message, true);
        }
      });
      actions.appendChild(btnBind);
    }

    const btnEdit = document.createElement("button");
    btnEdit.type = "button";
    btnEdit.className = "term-btn mini";
    btnEdit.textContent = t("btnEdit");
    btnEdit.title = t("tooltipEdit");
    btnEdit.addEventListener("click", () => {
      state.confirmBindId = null;
      state.confirmDeleteId = null;
      openEditForm(ws);
    });
    actions.appendChild(btnEdit);

    const btnDel = document.createElement("button");
    btnDel.type = "button";
    const confirmingDel = state.confirmDeleteId === ws.id;
    btnDel.className = "term-btn mini" + (confirmingDel ? " confirm-del" : "");
    btnDel.textContent = confirmingDel ? t("btnConfirmDelete") : t("btnDelete");
    btnDel.title = t("tooltipDelete");
    btnDel.addEventListener("click", async () => {
      if (!confirmingDel) {
        state.confirmDeleteId = ws.id;
        state.confirmBindId = null;
        renderWorkspaces();
        return;
      }
      try {
        state.confirmDeleteId = null;
        await sendMsg({ type: "DELETE_WORKSPACE", workspaceId: ws.id });
        showToast(t("toastDeleted", [ws.name]));
        await refreshState();
      } catch (err) {
        showToast(err.message, true);
      }
    });
    actions.appendChild(btnDel);

    mainRow.append(trigger, actions);
    unit.appendChild(mainRow);

    if (state.expandedIds.has(ws.id) && groupItems.length > 0) {
      const drawer = document.createElement("div");
      drawer.className = "groups-drawer";

      const caption = document.createElement("div");
      caption.className = "groups-caption";
      caption.textContent = t("groupsCaption");

      const grid = document.createElement("div");
      grid.className = "groups-grid";

      for (const { item, idx } of groupItems) {
        const groupTitle = item.title || t("unnamedGroup");
        const tabLen = item.tabs ? item.tabs.length : 0;

        const gBtn = document.createElement("button");
        gBtn.type = "button";
        gBtn.className = "group-chip";
        gBtn.title = t("tooltipOpenGroup", [groupTitle, String(tabLen)]);

        const gBar = document.createElement("span");
        gBar.className = "group-bar";
        gBar.style.backgroundColor = COLOR_HEX_MAP[item.color] || COLOR_HEX_MAP.grey;

        const gTitle = document.createElement("span");
        gTitle.textContent = groupTitle;

        const gCnt = document.createElement("span");
        gCnt.className = "group-cnt";
        gCnt.textContent = String(tabLen);

        gBtn.append(gBar, gTitle, gCnt);
        gBtn.addEventListener("click", async () => {
          try {
            await sendMsg({
              type: "OPEN_SINGLE_GROUP",
              workspaceId: ws.id,
              itemIndex: idx,
              targetWindowId: state.currentWindowId,
            });
            showToast(t("toastGroupOpened", [groupTitle]));
          } catch (err) {
            showToast(err.message, true);
          }
        });
        grid.appendChild(gBtn);
      }

      drawer.append(caption, grid);
      unit.appendChild(drawer);
    }

    els.workspaceList.appendChild(unit);
  });
}

async function refreshState() {
  const resp = await sendMsg({ type: "GET_STATE" });
  state.workspaces = resp.workspaces || [];
  state.bindings = resp.bindings || {};
  state.currentWindowId = resp.currentWindowId || null;
  state.currentWorkspaceId = resp.currentWorkspaceId || null;
  renderFooterStatus();
  renderWorkspaces();
}

applyStaticI18n();

els.btnNew.addEventListener("click", openCreateForm);
els.btnCancelForm.addEventListener("click", closeAllDrawers);

els.wsForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = els.wsNameInput.value.trim();
  if (!name) return;

  try {
    if (state.formMode === "create") {
      await sendMsg({
        type: "CREATE_WORKSPACE",
        name,
        color: state.selectedColor,
        fromCurrentWindow: els.wsFromCurrent.checked,
        windowId: state.currentWindowId,
      });
      showToast(t("toastCreated", [name]));
    } else if (state.formMode === "edit" && state.editingWorkspaceId) {
      await sendMsg({
        type: "UPDATE_WORKSPACE_META",
        workspaceId: state.editingWorkspaceId,
        name,
        color: state.selectedColor,
      });
      showToast(t("toastUpdated"));
    }
    closeAllDrawers();
    await refreshState();
  } catch (err) {
    showToast(err.message, true);
  }
});

els.btnExport.addEventListener("click", () => {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    workspaces: state.workspaces,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `chrome-workspaces-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(t("toastExported"));
});

els.btnImport.addEventListener("click", () => {
  const wasOpen = !els.importPanel.classList.contains("hidden");
  closeAllDrawers();
  if (!wasOpen) {
    els.importPanel.classList.remove("hidden");
    els.importTextarea.focus();
  }
});

els.btnCancelImport.addEventListener("click", closeAllDrawers);

els.btnPickFile.addEventListener("click", async () => {
  if (!IS_IMPORT_WINDOW) {
    await chrome.windows.create({
      url: chrome.runtime.getURL("popup.html?import=1"),
      type: "popup",
      width: 410,
      height: 440,
      focused: true,
    });
    window.close();
    return;
  }
  els.importFileInput.click();
});

els.importFileInput.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  els.importTextarea.value = await file.text();
  showToast(t("toastFileLoaded", [file.name]));
});

els.btnApplyImport.addEventListener("click", async () => {
  try {
    let parsed;
    try {
      parsed = JSON.parse(els.importTextarea.value.trim());
    } catch {
      throw new Error(t("errJsonParse"));
    }
    const resp = await sendMsg({ type: "IMPORT_STATE", state: parsed });
    closeAllDrawers();
    els.importTextarea.value = "";
    showToast(t("toastImported", [String(resp.count)]));
    await refreshState();
  } catch (err) {
    showToast(err.message || t("errJsonParse"), true);
  }
});

refreshState()
  .then(() => {
    if (IS_IMPORT_WINDOW) {
      els.importPanel.classList.remove("hidden");
    }
  })
  .catch((err) => {
    showToast(err.message, true);
  });
