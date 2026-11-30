# Desktop Launcher Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Double-click a desktop or Start-menu icon to open the dashboard in its own window, with no terminal visible. The server stops on its own after the window is closed.

**Architecture:** A hidden VBScript launcher checks `/api/health`, starts `node server.js` hidden with `AUTO_EXIT=1` if needed, then opens Edge in `--app` mode. Pages send a heartbeat, and an auto-exit timer in the server stops it once no window has beaten for a while. A Node script generates the icon, and another creates and removes shortcuts through PowerShell's `WScript.Shell`.

**Tech Stack:** Existing Node 26 / Express 5 app; VBScript (`wscript.exe`); PowerShell 5.1 COM for shortcuts; `node:zlib` for the PNG/ICO icon. No new npm dependencies.

**Spec:** `docs/superpowers/specs/2026-12-01-desktop-launcher-design.md`

## Global Constraints

- No new npm dependencies. `npm start` keeps working, and **never** auto-exits unless `AUTO_EXIT=1`.
- The server still binds only to `127.0.0.1:3000`, and the Host check stays in place.
- `GET /api/health` returns exactly `{ "app": "finance-dashboard" }`.
- The server's log goes to `logs/server.log`, overwritten on each launch. `logs/` is git-ignored.
- Shortcut name: **Finance dashboard**. It's created on the Desktop (using the real Desktop path, which may be OneDrive-redirected) and in the Start menu's Programs folder. It targets `wscript.exe "<repo>\launcher\launch.vbs"` with icon `<repo>\launcher\icon.ico`.
- Commands: `npm run install-shortcut` and `npm run remove-shortcut`. Both are safe to run repeatedly.
- Every failure in the launcher ends in a message box titled `Finance dashboard`. It never fails silently.
- Icon colors come from the app tokens: ink `#1E2B45` and in-green `#23795A`.

## Review Focus

1. **A window left minimized or in the background:** Edge slows background timers down to about once a minute, so a 15-second heartbeat can arrive late. The server must **not** exit while a window is still open. That's why the timings are a 20-second heartbeat, a beat sent immediately whenever the window becomes visible again, and an idle timeout of 150 seconds. Pinned in Task 1 (`does not exit while beats arrive once a minute`).
2. **Launching while `npm start` is already running in a terminal:** expected to just open a window, with no second server and the running one left alone. Pinned in Task 3's manual verification.
3. **The server stopped while a window is still open** (for example after the PC slept): instead of failing silently, the page should show "The app has stopped. Close this window and double-click the icon to reopen it." Pinned in Task 2 (browser check).
4. **A broken data file, or Node missing from PATH:** a message box should say what's wrong. Pinned in Task 3's manual verification.
5. **A project path containing spaces:** the launcher and shortcut must quote every path. Pinned in Task 3's manual verification, which runs from a copy of the project in a folder with spaces.

---

### Task 1: Server health, heartbeat and auto-exit

**Files:**
- Create: `src/autoExit.js`
- Modify: `src/app.js` (add the health and heartbeat routes before the `/api` 404), `server.js`
- Test: `test/autoExit.test.js`, `test/api.health.test.js`

**Interfaces:**
- Produces `src/autoExit.js`:
  - `export const HEARTBEAT_MS = 20000; export const IDLE_MS = 150000; export const STARTUP_MS = 120000;`
  - `export function createAutoExit({ idleMs = IDLE_MS, startupMs = STARTUP_MS, onExit }): { beat(): void, stop(): void }`. It arms a `startupMs` timer immediately. Each `beat()` clears the current timer and arms an `idleMs` timer. When a timer fires, it calls `onExit()` once. `stop()` clears the timer. Timers are `unref()`'d so they never keep the process alive on their own.
- Produces `createApp({ store, autoExit })`, where `autoExit` is optional:
  - `GET /api/health` returns 200 `{ app: 'finance-dashboard' }`.
  - `POST /api/heartbeat` calls `autoExit?.beat()` and returns 204. It accepts an empty body.
- `server.js`: when `process.env.AUTO_EXIT === '1'`, it creates an auto-exit whose `onExit` logs `No open windows for a while; stopping.` and then runs `process.exit(0)`. Otherwise `autoExit` is `undefined`.

- [ ] **Step 1: Write failing tests**

`test/autoExit.test.js` uses `mock.timers.enable({ apis: ['setTimeout'] })` from `node:test`:
- `exits if no window ever connects`: after `tick(STARTUP_MS - 1)`, `onExit` has been called 0 times; after `tick(1)` it has been called once.
- `each beat pushes the exit back`: `beat()`, then `tick(IDLE_MS - 1)`, then `beat()`, then `tick(IDLE_MS - 1)` gives 0 calls; then `tick(1)` gives 1 call.
- `does not exit while beats arrive once a minute` (Review Focus 1): ten rounds of `beat(); tick(60000)` give 0 calls.
- `stop cancels the exit`: `stop(); tick(STARTUP_MS)` gives 0 calls.
- `onExit is called only once`: `tick(STARTUP_MS * 3)` gives 1 call.

`test/api.health.test.js`:
- `health identifies the app`: `GET /api/health` returns 200 and deep-equals `{ app: 'finance-dashboard' }`.
- `heartbeat calls beat`: `createApp({ store, autoExit: { beat: () => n++ } })`; `POST /api/heartbeat` returns 204 and `n === 1`.
- `heartbeat without auto-exit is harmless`: the `makeApp()` app returns 204.

- [ ] **Step 2: Run `npm test`.** Expected: the new tests FAIL (module not found, or a 404).
- [ ] **Step 3: Implement `src/autoExit.js` and the routes, and wire up `server.js`.**
- [ ] **Step 4: Run `npm test`.** Expected: all tests PASS.
- [ ] **Step 5: Commit**: `feat: health check, heartbeat and auto-exit`

---

### Task 2: Page heartbeat, stopped banner, icon and favicon

**Files:**
- Create: `scripts/make-icon.js`, `launcher/icon.ico` (generated and committed), `public/favicon.png` (generated and committed)
- Modify: `public/js/nav.js` (heartbeat and banner), every `public/*.html` (`<link rel="icon" href="/favicon.png">`), `package.json` (script `"make-icon": "node scripts/make-icon.js"`)
- Test: `test/icon.test.js`

**Interfaces:**
- `scripts/make-icon.js` exports:
  - `renderIconPng(size: number): Buffer`, a valid RGBA PNG (signature, IHDR, IDAT via `zlib.deflateSync`, IEND, with correct CRC32s). The mark is a rounded ink square `#1E2B45` with three rising green `#23795A` bars, like a simple bar chart, scaled to `size`.
  - `buildIco(images: Array<{ size: number, png: Buffer }>): Buffer`, an ICO container that embeds each PNG directly. The header is `0,1,count`; each directory entry stores width/height (with 0 meaning 256), `planes=1`, `bpp=32`, the byte length and the offset.
  - When run directly, it writes `launcher/icon.ico` (sizes 16, 32, 48, 256) and `public/favicon.png` (size 64).
- `nav.js` heartbeat: right after `renderNav()`, it sends `fetch('/api/heartbeat', { method: 'POST' })` immediately, then every `20000` ms, and also on `visibilitychange` when the page becomes visible. After **2 failures in a row**, it inserts at the top of `<main>` a `div.message.error` with `role="alert"` and the exact text: `The app has stopped. Close this window and double-click the icon to reopen it.` A later success removes the banner.

- [ ] **Step 1: Write failing tests in `test/icon.test.js`**
- `renderIconPng returns a PNG of the requested size`: the first 8 bytes equal `89 50 4E 47 0D 0A 1A 0A`; the IHDR width and height (at offsets 16 and 20, big-endian) equal 32 for `renderIconPng(32)`.
- `PNG decodes`: `zlib.inflateSync` of the IDAT payload has length `size * (size * 4 + 1)`.
- `buildIco has a valid header and entries`: for `buildIco([{size:16,png:a},{size:256,png:b}])`, bytes 0–5 are `00 00 01 00 02 00`; entry 1's width byte is 16; entry 2's width byte is 0; entry 1's offset equals `6 + 16*2`; and the bytes at that offset start with the PNG signature.

- [ ] **Step 2: Run `npm test`.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement `scripts/make-icon.js` (write your own CRC32 table; no dependencies), run `npm run make-icon`, and add the favicon link and the heartbeat to the pages.**
- [ ] **Step 4: Run `npm test`.** Expected: PASS. Open `launcher/icon.ico` and confirm Windows shows it, for example as a file thumbnail or by setting it on a test shortcut.
- [ ] **Step 5: Browser check (Review Focus 3).** With the preview server running, confirm each page sends `POST /api/heartbeat` (204) on load, and the favicon loads. Then stop the server; within about 40 seconds the "app has stopped" banner appears. Start it again, and the banner goes away on the next beat.
- [ ] **Step 6: Commit**: `feat: app icon, favicon and page heartbeat`

---

### Task 3: Launcher, shortcuts and README

**Files:**
- Create: `launcher/launch.vbs`, `scripts/shortcut.js`
- Modify: `package.json` (scripts `install-shortcut`: `node scripts/shortcut.js install`, and `remove-shortcut`: `node scripts/shortcut.js remove`), `.gitignore` (add `logs/`), `README.md` (a "Desktop icon" section)

**Launcher behavior (`launch.vbs`):** the repo root is the parent of the script's folder, and every path is quoted.
1. `Health()`: GET `http://127.0.0.1:3000/api/health` with `MSXML2.ServerXMLHTTP.6.0`, using a 1-second timeout. It returns `"ours"` when the body contains `"app":"finance-dashboard"`, `"other"` for any other response, and `"none"` on a connection error.
2. On `"other"`, show the message box `Port 3000 is being used by another program, so the finance dashboard can't start. Close that program and try again.` and quit.
3. On `"none"`:
   - Check that `node` is on PATH (`where node`, run hidden, exit code 0). If it isn't, show `Node.js was not found. Install it from nodejs.org, then try again.` and quit.
   - Create `logs\`, then run `cmd /c "set AUTO_EXIT=1&& node server.js > logs\server.log 2>&1"` hidden (window style 0, don't wait) from the repo root.
   - Poll `Health()` every 250 ms for up to 10 seconds. If it isn't `"ours"`, show `The finance dashboard couldn't start:` followed by the last 5 non-empty lines of `logs\server.log`, then quit.
4. Open the window: use the first `msedge.exe` that exists under `%ProgramFiles(x86)%\Microsoft\Edge\Application\` or `%ProgramFiles%\Microsoft\Edge\Application\`, run as `"<edge>" --app=http://127.0.0.1:3000/`. Otherwise run `http://127.0.0.1:3000/` through the shell (the default browser).

**`scripts/shortcut.js`:** `node scripts/shortcut.js install|remove`. It runs one `powershell.exe -NoProfile -ExecutionPolicy Bypass -Command` script per call:
- `install`: for each folder (`[Environment]::GetFolderPath('Desktop')` and `[Environment]::GetFolderPath('Programs')`), it creates or overwrites `Finance dashboard.lnk`. It sets `TargetPath` to `"$env:WINDIR\System32\wscript.exe"`, `Arguments` to `"<repo>\launcher\launch.vbs"` (quoted), `WorkingDirectory` to `<repo>`, `IconLocation` to `<repo>\launcher\icon.ico,0` and `Description` to `Personal finance dashboard`. It prints each path it created.
- `remove`: deletes those two `.lnk` files if they exist and prints what it removed, or `No shortcuts found.`
- An unknown argument prints the usage and exits with code 1.

- [ ] **Step 1: Write `launch.vbs`, `shortcut.js`, the package scripts, the `.gitignore` entry and the README section.**
- [ ] **Step 2: Manual verification.** Stop any preview server first. Each check has an expected outcome.
  - `npm run install-shortcut` prints two paths, and both `.lnk` files exist with the app icon.
  - Run the shortcut (`Start-Process` on the Desktop `.lnk`). Within about 10 seconds, port 3000 answers `/api/health`, an `msedge` process with `--app=http://127.0.0.1:3000/` exists, no console window is visible, and `logs/server.log` contains `Finance dashboard running`.
  - Running it a second time leaves exactly one node process listening on 3000.
  - Close the Edge app windows. Within about 150 seconds the node process has exited, and the log ends with `No open windows for a while; stopping.`
  - (Review Focus 2) With `npm start` running in a terminal, the launcher opens a window and doesn't start a second server. After you close the window, the `npm start` server is still running, because it has no auto-exit.
  - (Review Focus 4) With `DATA_DIR` unchanged, temporarily rename `data\rules.json` to a broken copy (`{oops`) and run `launch.vbs`. The message box contains `rules.json is not valid JSON`. Restore the file afterwards. Message boxes block, so for automated checking run the script with `cscript //nologo` with a test hook `/dry`, where `WScript.Arguments` containing `/dry` makes it echo messages instead of showing a `MsgBox`.
  - (Review Focus 5) Copy the repo, without `node_modules` and `data`, to `%TEMP%\fin test copy\`, run `npm install --omit=dev` there, and run `cscript //nologo "<copy>\launcher\launch.vbs" /dry` on port 3000. It starts and answers health. Then stop it and delete the copy.
  - `npm run remove-shortcut` deletes both shortcuts, and a second run prints `No shortcuts found.`
  - Finally, `npm run install-shortcut` again, so the user ends up with working icons.
- [ ] **Step 3: Run `npm test`.** Expected: all PASS.
- [ ] **Step 4: Commit**: `feat: double-click desktop launcher`
