# Privacy Policy — Simple Workspaces

**Last Updated:** 2026-12-11

## Overview
**Simple Workspaces** is a 100% local, open-source Chrome extension designed to manage browser windows and native Chrome tab groups as workspaces. Your privacy is respected by design:

- **Zero Data Collection:** Simple Workspaces does **not** collect, transmit, sell, or share any personal data, browsing history, open tab URLs, or telemetry.
- **No External Servers:** All workspace data is stored exclusively inside your browser using `chrome.storage.local` and `chrome.storage.session`. No network requests are made to any third-party servers.
- **No Remote Code:** All JavaScript, CSS, and HTML execute strictly locally from the extension package.
- **User-Controlled Backups:** JSON export and import run entirely offline on your local filesystem.

## Chrome Permissions Used
- `tabs`: Used to read open tab URLs, titles, order, and pinned state when saving a workspace, and to create or focus tabs when opening a workspace or single tab group.
- `tabGroups`: Used to read native Chrome tab group names, colors, and collapsed states when saving a workspace, and to restore those exact tab groups when opening a workspace or group.
- `storage`: Used solely to persist your workspace configurations locally (`chrome.storage.local`) and maintain active window-to-workspace bindings during the current browser session (`chrome.storage.session`).
- `favicon`: Used solely to read Chrome's local favicon cache via `/_favicon/` so sleeping lazy tabs display each saved website's icon without making any external network requests.

## Contact
If you have questions about this privacy policy, please open an issue on the [GitHub repository](https://github.com/CharlieYang0040/simple-workspaces).

---

# 개인정보 처리방침 — Simple Workspaces

**최종 업데이트:** 2026-12-11

- **데이터 수집 없음:** 사용자의 개인정보, 방문 기록, 열린 탭 URL, 사용 통계 등 어떠한 데이터도 외부 서버로 수집·전송·공유하지 않습니다.
- **100% 로컬 저장:** 모든 워크스페이스 데이터는 사용자 브라우저 내부의 `chrome.storage.local` 및 `chrome.storage.session`에만 저장됩니다.
- **원격 코드 미사용:** 모든 스크립트는 확장 패키지 내부에서 로컬로만 실행됩니다.
- **권한 사용 목적:**
  - `tabs`: 워크스페이스 저장 및 복원 시 열려 있는 탭의 URL, 제목, 순서, 고정 상태 읽기 및 탭 생성
  - `tabGroups`: Chrome 기본 탭 그룹의 이름, 색상, 접힘 상태 저장 및 복원
  - `storage`: 워크스페이스 목록(`local`)과 현재 창 연결 상태(`session`)의 로컬 저장
  - `favicon`: 절전 대기(lazy) 탭에 각 사이트의 로컬 캐시 아이콘을 표시하기 위해 Chrome 내부 `/_favicon/` 캐시만 읽는 용도로 사용 (외부 네트워크 요청 없음)
