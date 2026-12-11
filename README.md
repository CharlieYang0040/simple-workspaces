# Simple Workspaces

**Edge-style Workspace manager for Google Chrome native tab groups with live auto-save — styled as a 1982 Esper / Cassette-Futurism retro-vintage terminal.**

Keep using your existing Chrome profile, logins (Google, YouTube, work SSO), bookmarks, and New Tab extension without signing up for third-party accounts or paying for cloud sync.

---

## Features

- **Edge Workspaces Workflow in Chrome**
  - Open any workspace as its own dedicated Chrome window from the toolbar button or **`Alt + W`**.
  - Clicking an already-open workspace focuses its existing window instead of opening duplicates.
- **Full Native Chrome Tab Group Support**
  - Saves and restores every tab group's **title, color, collapsed/expanded state, and tab order**.
  - Expand a workspace inside the popup (`▸`) to open a **single tab group** into your current window with one click.
- **Zero-Lag Lazy Loading & Active Tab Memory**
  - Opening a 100+ tab workspace loads **only the active tab** (the exact tab you were last viewing) immediately.
  - All other tabs stay sleeping with their real titles and cached site favicons at near-zero RAM/CPU via Chrome's native tab discard, and wake instantly when clicked.
  - Blank New Tabs (`chrome://newtab/`, `about:blank`) are also preserved when saving and restoring workspaces.
- **Live Auto-Save & Safe Window Closing**
  - Changes to tabs or tab groups in a linked workspace window auto-save after a 400ms debounce.
  - Closing a workspace window cleanly unbinds the window without wiping your saved workspace data.
  - Toolbar icon badges (`WS`, `REF`, etc.) indicate which workspace is actively synced to your current window.
- **Retro-Vintage Esper Terminal UI**
  - Smoked obsidian surfaces (`#0b0d10`), warm sodium-amber accents (`#e5a04b`), calm rain-teal live indicators (`#4fa8a5`), subtle CRT scanlines, and crisp pixel-art icons.
- **100% Local & Bilingual (EN / KO)**
  - Automatic English & Korean localization via Chrome `_locales`.
  - Zero external servers, zero analytics, and offline JSON **EXPORT / IMPORT** backup.

## Keyboard Shortcut

- **`Alt + W`** — Open Simple Workspaces popup *(customizable at `chrome://extensions/shortcuts`)*

## Installation (Developer Mode)

1. Clone or download this repository.
2. Open `chrome://extensions/` in Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select this folder.
4. Pin **Simple Workspaces** to your toolbar.

## Permissions & Privacy

- `tabs`, `tabGroups`, `storage`, `favicon` — used solely to save and restore your windows, native tab groups, and cached sleeping-tab favicons locally in your browser. See [PRIVACY.md](PRIVACY.md).

## License

[MIT](LICENSE)

---

## 한국어 안내

Microsoft Edge의 **워크스페이스(Workspaces)**처럼 Chrome 창과 **기본 탭 그룹(이름·색상·접힘 상태)**을 작업 공간 단위로 열고 실시간 자동 저장하는 초경량 확장 프로그램입니다.

- 별도 회원가입·유료 플랜·새 탭 덮어쓰기 없이 기존 Chrome 프로필과 로그인 상태를 그대로 유지합니다.
- **제로 렉 & 마지막 보던 탭 기억**: 100개 이상의 탭을 열 때도 마지막으로 보고 있던 바로 그 탭만 즉시 로드하고, 나머지 탭들은 실제 사이트 제목과 파비콘을 유지한 채 절전 상태로 대기하다가 클릭하는 순간 바로 열립니다. (빈 새 탭도 그대로 저장·복원됩니다.)
- **`Alt + W`** 또는 툴바 아이콘으로 바로 열고, 창을 `X`로 닫아도 저장된 워크스페이스 데이터는 유지됩니다.
- 모든 데이터는 로컬 브라우저에만 저장되며 `EXPORT` / `IMPORT`로 JSON 백업·복원이 가능합니다.
