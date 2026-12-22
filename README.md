<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/antigravity-lockup-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/antigravity-lockup.svg" />
    <img alt="Google Antigravity" src="assets/antigravity-lockup.svg" height="46" />
  </picture>

  <h1>agy-tern</h1>

  <p>
    Native <a href="https://docs.stencil.so/tern/protocol/index.md">Tern</a> terminal frontend for the official Antigravity CLI (<code>agy</code>) over the <a href="https://agentclientprotocol.com/">Agent Client Protocol (ACP)</a>.
  </p>

  <p>
    <a href="https://github.com/oktavsm/agy-tern/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/oktavsm/agy-tern/ci.yml?branch=main&style=flat-square&label=ci" /></a>
    <a href="https://github.com/oktavsm/agy-tern/releases"><img alt="Release" src="https://img.shields.io/github/v/release/oktavsm/agy-tern?include_prereleases&sort=semver&style=flat-square&color=1f6feb" /></a>
    <a href="https://github.com/oktavsm/agy-tern/stargazers"><img alt="GitHub Stars" src="https://img.shields.io/github/stars/oktavsm/agy-tern?style=flat-square&color=2da44e" /></a>
    <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-444d56?style=flat-square" /></a>
    <a href="https://bun.sh/"><img alt="Bun >= 1.2.22" src="https://img.shields.io/badge/bun-%3E%3D1.2.22-18181b?style=flat-square" /></a>
    <img alt="Platforms: Linux, macOS, Windows 11" src="https://img.shields.io/badge/platform-linux%20%7C%20macos%20%7C%20windows%2011-0f766e?style=flat-square" />
  </p>

  <p>
    <a href="https://agy-tern.oktaavsm.xyz">Website</a> ·
    <a href="https://agy-tern.oktaavsm.xyz/#film">Video</a> ·
    <a href="#install">Install</a> ·
    <a href="#architecture">Architecture</a> ·
    <a href="#features">Features</a> ·
    <a href="#usage">Usage</a> ·
    <a href="#updating">Updating</a> ·
    <a href="#platform-support">Platforms</a> ·
    <a href="#trust-boundary">Security</a> ·
    <a href="#star-history">Stars</a> ·
    <a href="#contributors">Contributors</a>
  </p>
</div>

> **Tern 1.0+ status (Maintenance Mode):** Tern `1.0+` now ships with a built-in native ACP chat surface for `agy` (run `agy` directly inside Tern; see `tern docs guide/agents`). For most users, Tern's first-party `agy` integration is the simplest path. `agy-tern` remains open and maintained for Antigravity-specific workflows (`/usage` 5h/weekly quota bars & heatmap, `/mcp` Bearer auth & plugin discovery, `Alt+O` Orchestrator config, `/rewind`, `/worktree`, `/btw`, instant SQLite `/sessions`, and `agy-tern-bridge`) and as an open-source TSP + ACP reference implementation.

> **Third-party notice:** `agy-tern` is an independent open-source frontend, not an official Google or Stencil product. Authentication, credentials, model routing, tool execution, and Google API traffic remain inside the official `agy` CLI.

<br />

<p align="center">
  <img src="assets/preview-conversation.png" alt="agy-tern active conversation with inline native diff, pinned collapsible plan dock, live tok/s throughput, and rounded composer over translucent Tern glass" width="100%" />
  <br />
  <sub><strong>Active Conversation, Inline Diffs &amp; Pinned Plan Dock</strong>: auto-named OSC 0 tab, native inline diff actions, collapsible <code>Plan</code> progress (<code>Alt+P</code>), and live <code>tok/s</code> throughput.</sub>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="assets/preview-startup.png" alt="agy-tern multi-stage startup animation with braille and ASCII aurora sky, Antigravity crest, and live ACP connection stages" />
      <br />
      <sub><strong>Multi-Stage Startup Intro</strong>: braille + ASCII aurora sky, Antigravity crest, flux energy filament, and live ACP session progress.</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/preview-ready.png" alt="Centered startup composer with aurora sky, quick-start chips, and clickable usage control bar in Tern" />
      <br />
      <sub><strong>Centered Startup Dock</strong>: 92ch rounded composer with quick-start chips, model, effort, mode, and quota controls.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="assets/preview-model-modal.png" alt="Grouped /model picker modal with Gemini, Orchestrator, and Claude tabs plus Planner and Executor settings" />
      <br />
      <sub><strong>Grouped <code>/model</code> &amp; Orchestrator Picker</strong>: live ACP model families with inline Planner/Executor details (<code>Alt+O</code>).</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/preview-followup-modal.png" alt="Interactive ACP elicitation/create follow-up question modal rendered over translucent Tern conversation" />
      <br />
      <sub><strong>ACP Follow-Up Modals</strong>: schema-validated <code>elicitation/create</code> forms and explicit keyboard approvals.</sub>
    </td>
  </tr>
</table>

---

## Architecture

`agy-tern` sits strictly at the presentation boundary. Every prompt, permission prompt, tool invocation, and file operation travels over standard stdio ACP JSON-RPC into the official `agy` binary, while UI updates render natively via the Tern Surface Protocol (TSP) over APC (Linux/macOS) or ConPTY `OSC 877` (Windows 11).

```mermaid
flowchart LR
  Tern["Tern Terminal (Desktop / Web / Mobile)"]
  Frontend["agy-tern (Bun + TypeScript)"]
  CLI["agy acp (Official CLI)"]
  Google["Auth, Tools & Google APIs"]
  Bridge["agy-tern-bridge (Optional Luau Plugin)"]

  Tern <-- "TSP (APC on POSIX / OSC 877 on Windows ConPTY)" --> Frontend
  Frontend <-- "ACP v1 JSON-RPC (stdio)" --> CLI
  CLI --> Google
  Bridge -. "Mission Control, CLI Lenses, Carly, Clipboard" .-> Tern
```

---

## Install

Install the latest SHA-256 verified GitHub Release directly without cloning the repository. Both installers auto-detect OS/architecture and install [Bun](https://bun.sh/) (`>= 1.2.22`) automatically if missing:

**macOS, Linux & WSL:**
```sh
curl -fsSL https://agy-tern.oktaavsm.xyz/install.sh | bash
```

**Windows 11 (PowerShell, no WSL required):**
```powershell
irm https://agy-tern.oktaavsm.xyz/install.ps1 | iex
```

**Prerequisites:**
- [Bun](https://bun.sh/) `>= 1.2.22` (auto-installed if missing or outdated; pass `--no-auto-bun` / `-NoAutoBun` or set `AGY_TERN_AUTO_INSTALL_BUN=0` to skip)
- Official Antigravity CLI (`agy`) with `agy acp` support
- [Tern](https://docs.stencil.so/tern/protocol/index.md) terminal with Surface Protocol support (other terminals automatically delegate to `agy --sandbox`; Windows uses Tern's bundled ConPTY)

Sign in once via `agy acp --login` (or `/account` on first launch), then run inside any workspace:

```sh
agy-tern
```

<details>
<summary>Alternative install, raw GitHub URLs, uninstall, bridge plugin, and troubleshooting</summary>

- **Install a specific release tag**:
  ```sh
  curl -fsSL https://agy-tern.oktaavsm.xyz/install.sh | bash -s -- --version v3.2.1
  ```
  On Windows PowerShell: `.\scripts\install.ps1 -Version v3.2.1` (from a local checkout or downloaded script).
- **Direct GitHub raw installer URLs**:
  ```sh
  curl -fsSL https://raw.githubusercontent.com/oktavsm/agy-tern/main/scripts/install.sh | bash
  ```
  ```powershell
  irm https://raw.githubusercontent.com/oktavsm/agy-tern/main/scripts/install.ps1 | iex
  ```
- **Install from a local git clone**:
  ```sh
  git clone https://github.com/oktavsm/agy-tern.git
  cd agy-tern
  ./scripts/install.sh
  ```
  On Windows PowerShell inside a clone: `.\scripts\install.ps1 [-ConfigureTern] [-Force]`
- **Uninstall**:
  ```sh
  curl -fsSL https://agy-tern.oktaavsm.xyz/install.sh | bash -s -- --uninstall
  ```
  On Windows PowerShell: `.\scripts\install.ps1 -Uninstall`
- **`agy-tern: command not found`**:
  - Linux / macOS: `export PATH="$HOME/.local/bin:$PATH"`
  - Windows 11: open a new terminal after `install.ps1` adds `%LOCALAPPDATA%\agy-tern\bin` to your User `Path` (run `agy-tern.cmd` cleanly from PowerShell or `cmd.exe`).
- **Returning to a terminal on `Ctrl+C` or `Quit`**: When Tern launches `agy-tern` directly via `agent_command` or `tern new tab` (without a parent shell), pressing `Ctrl+C`, clicking **Quit**, or running `/quit` closes the surface and hands the pane to your interactive shell (`$SHELL` on Linux/macOS; `pwsh.exe`, `powershell.exe`, or `cmd.exe` on Windows) instead of closing the pane. Set `AGY_TERN_NO_SHELL_FALLBACK=1` to exit directly without spawning a shell. (If Tern maps `ctrl+q` to `close_session` in `settings.json`, Tern handles that shortcut at window level before reaching `agy-tern`.)
- **Clipboard image & text support**:
  - **macOS**: built-in `osascript` (or `pngpaste` if installed) for `Ctrl+V` / `Alt+V` / `/paste-image`, and `pbcopy` for text copy.
  - **Linux**: `scripts/install.sh` installs `wl-clipboard` (Wayland) or `xclip` (X11) when missing (pass `--no-clipboard-deps` to skip). `Ctrl+Shift+V` performs terminal paste (image paths auto-attach).
  - **Windows 11**: uses built-in PowerShell (`Set-Clipboard`, `Get-Clipboard`, `System.Windows.Forms.Clipboard`) and `clip.exe` without extra dependencies.
- **Optional Tern companion bridge (`agy-tern-bridge`)**: Both `install.sh` and `install.ps1` install `tern-plugin/agy-tern-bridge` (`plugin.toml`, `window.luau`, `host.luau`) into `~/.config/tern/plugins/agy-tern-bridge` (`%APPDATA%\Tern\plugins\agy-tern-bridge` on Windows; skip with `--no-tern-plugin` / `-NoTernPlugin`). Pass `--configure-tern` / `-ConfigureTern` to register `Antigravity (ACP)` and merge `agent_command: "agy-tern"` + `ctrl+a` into Tern's `settings.json` with a `.bak` backup.

</details>

---

## Updating

`agy-tern` checks for new releases passively once every 24 hours on startup and includes a cross-platform self-updater (`Linux`, `macOS`, and `Windows 11`):

```sh
agy-tern update          # Download and install the latest SHA-256 verified release
agy-tern update --check  # Check whether a newer tag exists without changing files
agy-tern update --force  # Reinstall even on matching version or custom launcher shim
```

- **Standalone release installs** (`~/.local/share/agy-tern/current` on Linux/macOS or `%LOCALAPPDATA%\agy-tern\data\current` on Windows 11): downloads `agy-tern-<tag>.tar.gz` and `SHA256SUMS.txt`, rejects unsafe archive paths (absolute, drive-letter, `..`, symlinks/devices) before extraction via `tar` / `tar.exe`, performs a retry-guarded swap, updates the launcher symlink or `agy-tern.cmd` shim, and refreshes `agy-tern-bridge` automatically if already installed.
- **Git checkouts**: inspects git status and runs fast-forward `git pull --ff-only`, `bun install --frozen-lockfile`, `bun run build`, and `agy-tern-bridge` refresh automatically. Set `AGY_TERN_NO_UPDATE_CHECK=1` to mute the 24-hour startup check.

---

## Features

Looking for the full catalog from `v0.1.0` through `v3.2.1`? See [FEATURES.md](FEATURES.md), [WHATS_NEW.md](WHATS_NEW.md), and [CHANGELOG.md](CHANGELOG.md).

| Area | Implemented Capabilities |
| --- | --- |
| **Surface & Composer** | Multi-stage startup aurora intro with live ACP/MCP diagnostics, `starburst` activity indicator, centered dock-lift composer (`92ch`), PTY-ordered input handling for mobile dictation, pinned collapsible Plan dock (`Alt+P`), live/exact `tok/s` throughput, `@` workspace + `[gitignored]` autocomplete, clipboard screenshots (`Alt+V`/`Ctrl+V`), prompt queue (`/queue`) with **Send now** (`Alt+Enter`), prompt templates (`/templates`), clickable verification & error recovery actions, auto-named `OSC 0` pane titles, and optional `--native-chat` mode (`Reader`/`Spine`/`Console`, `Fold Work`). |
| **Tool & Media UX** | Clickable tool steps (`Open file`, `Inspect`, `Inspect diff`, `Split`, `Copy`), syntax stacktrace parser with jump-to-split & **Fix this error**, foldable `<json>` trees, ANSI SGR logs, localhost `<web>` previews, inline `<doc>` review with margin comments, and right-side dock sheets (`Dock right`). |
| **`agy` & ACP Parity** | Native `session/fork` (`/fork`), grouped `/model` families (`All`, `Gemini`, `Orchestrator`, `Claude`), official `agy` model & effort inheritance plus per-conversation model recall (`session-models/`), `Alt+O` Orchestrator Planner/Executor settings synced to `~/.gemini/antigravity-cli/settings.json`, `update_steps` `<checklist>` rendering, `_meta.antigravity.autoReview` badges, `SubagentGroupCard`, `/mcp` (plugin MCPs, inline Bearer token auth, OAuth handoff), `/plugins` (`Discover` marketplace), `/usage` (`5h limit` / `Weekly limit` progress bars), `/skills`, `/hooks`, `/artifact`, `/codesearch`, `/btw`, and standalone `agy` / `-p` passthrough. |
| **Git & Sessions** | `git write-tree` checkpoints (`/rewind`), sticky pinned files (`/pin-file`), parallel git worktree tabs (`/worktree`), per-folder presets (`/profile`), configured stdio MCP filtering in live child `/tasks`, instant SQLite `/sessions` index with cross-workspace chat search and on-demand `Load full history`, daily quota & commit heatmaps (`/usage`, `/commits`), and context telemetry `<chart>` (`/context`). |
| **Tern Companion Bridge** | Persistent **Antigravity Mission Control** block (`[[blocks]]`, Desktop/Web/Mobile), `agy-cli` native shell lenses (`agy usage`, `conversations`, `mcp`, `plugin`), Carly exports (`list_panes`, `focus_waiting`, `dispatch`, `open_worktree`), `agy-deck` widget bar item, and Linux/macOS/Windows shortcut hooks. |
| **Explicit Safety** | `agy acp --sandbox` requested by default, explicit `--yolo` / `--no-yolo` opt-in (`defaultYolo` off by default and blocked from workspace profiles), zero local token/OAuth storage, and one-time tool approvals (`Tab`, `Ctrl+Y` allow once, `Ctrl+N` deny; `Enter` never auto-approves). |

---

## Usage

```sh
agy-tern                                          # Start a new interactive session in cwd
agy-tern -c                                       # Resume the latest session in this workspace
agy-tern --cwd /path/to/repo --add-dir ../shared  # Workspace + extra context directories
agy-tern --model gemini-4-hydrogen --thinking high --mode plan
agy-tern -p "Summarize repo changes" --output-format json   # Headless print mode via official agy CLI
agy-tern models                                   # Pass through official agy subcommands directly
agy-tern update                                   # Upgrade agy-tern in place (SHA-256 verified)
agy-tern --doctor                                 # Verify agy, tern, Bun, plugin, and clipboard tools
```

<details>
<summary>CLI Flags Reference</summary>

| Flag / Command | Description |
| --- | --- |
| `update [--check] [--force] [--version TAG]` | Check or install the latest verified release from GitHub Releases |
| `models \| usage \| changelog \| mcp \| plugin \| plugins \| conversations \| remote-control \| agents \| mic-serve \| acp \| install` | Pass standalone `agy` subcommands directly through to the official CLI |
| `-p`, `--print`, `--prompt`, `--output-format`, `--input-format`, `--json-schema`, `--settings`, `--remote-agent` | Execute headless/print or remote-agent modes via the official `agy` CLI |
| `--cwd <dir>` | Set primary workspace directory |
| `--add-dir <dir>` | Attach an additional workspace root (repeatable; forwarded to `agy` and indexed for `@file`) |
| `--agent <name>` | Select configured custom `agy` agent profile |
| `--model <id\|name>` | Apply initial ACP `model` session option once connected |
| `--mode <id\|name>` | Apply initial ACP `mode` session option once connected |
| `--thinking`, `--effort <level>` | Apply initial ACP reasoning effort option |
| `--append-system-prompt <text>` | Append instructions via ACP session metadata when advertised |
| `--yolo` / `--no-yolo` | Enable official permission bypass with terminal sandboxing off or request sandboxing for this launch |
| `--sandbox` / `--log-file <path>` | Request terminal sandboxing unless `--yolo` is present, or override the ACP log path |
| `--project <id>` / `--new-project` / `--remote-control` | Forward official Antigravity project selection and Remote Control startup options |
| `--max-fps <5-60>` | Cap streaming frame rate (default `25`; lower values such as `15` reduce CPU/battery load) |
| `--motion <auto\|full\|reduced>` | Override animation preference (`reduced` caps cadence at `<= 12` FPS) |
| `--native-chat` / `--screen` | Launch in Tern inline native chat mode (Reader/Spine/Console, Fold Work) or dedicated screen mode |
| `-c`, `--continue` | Resume the most recent ACP session in this workspace |
| `-r`, `--resume`, `--conversation <id>` | Load a specific saved ACP session ID |
| `-i`, `--prompt-interactive`, `[PROMPT]` | Start interactively with an initial prompt |
| `--agy <path>` | Override the `agy` executable path (absolute or `PATH`-resolved) |
| `--doctor [--json]` | Verify `agy`, `tern`, clipboard tools, and launcher installation |
| `-V`, `--version` | Print installed `agy-tern` version |
| `-h`, `--help` | Show CLI usage help |

</details>

<details>
<summary>Keyboard Controls &amp; Slash Commands</summary>

**Keyboard Controls**:
- **Send / Queue / `@` Attachments**: `Enter` sends (or queues follow-up prompts while busy); `Alt+Enter` (or **Send now**) interrupts the active turn and sends immediately; `Shift+Enter` inserts a newline; in `@` autocomplete press `Tab` on a directory to drill into its contents (auto-quoting folders with spaces as `@"..."`), `Enter` to attach, and search case-insensitively by tokens or subsequences.
- **Composer Editing**: `Ctrl+A` / `Ctrl+E` (line start/end, or toggle `Ctrl+A` select-all in `/settings`; `Meta+A` always selects all), `Ctrl+Left`/`Right` or `Alt+B`/`F` (word jump), `Up`/`Down` (wrapped lines or prompt history `History i/N`), `Ctrl+W`/`U`/`K`, `Ctrl+Z` (undo).
- **Quick Panels & Session Tabs**: `Ctrl+K` opens the command palette, `Shift+Tab` cycles session mode (`default` / `plan` / `auto-edit`), `Ctrl+O` toggles thought/tool card folds across the transcript, `Ctrl+R` opens `/artifact` session files, `Ctrl+D` exits on an empty draft, `Ctrl+Tab` / `Alt+1..6` switch open session tabs, and `/keys` shows the full shortcut reference.
- **Modals, Cancel & Quit**: `Esc` closes overlays without cancelling a running turn, or cancels an active turn when no modal is open; pressing `Esc` twice on an empty idle draft opens `/turns`. `Ctrl+C`, clicking **Quit**, or `/quit` exits `agy-tern` and drops into an interactive shell when launched directly inside Tern.
- **Transcript & Inspector**: `PgUp` / `PgDn`, `Ctrl+Home` / `Ctrl+End` (top/bottom), `Ctrl+Shift+Z` / `Alt+Up` (jump to latest reply), `Ctrl+Up`/`Ctrl+Down` (jump user turns), or mouse wheel / scrollbar drag scroll history; inside `InspectOverlay`, use `Up`/`Down`/`PgUp`/`PgDn`/`Home`/`End` to scroll, `c` to copy, `l` to toggle diff layout, `a` to attach, `s` to open in Tern split, and `u`/`Backspace` to go up a directory.

**Slash Commands**:

| Command | Behavior |
| --- | --- |
| `/sessions`, `/conversations`, `/resume`, `/switch` | Browse `This folder`, `All workspaces`, and `Local named` sessions; search chat text; load, fast-resume, rename, close, copy resume command, or check storage |
| `/fork` | Fork the active conversation via native ACP `session/fork` (with prompt fallback when unadvertised) |
| `/turns`, `/outline` | Browse conversation turns, filter pinned turns, reuse prompts, fork from any turn, or jump directly |
| `/doc [path]` | Open a Markdown file or latest reply in interactive `<doc>` review with margin comments |
| `/worktree [new <branch>\|remove <path>]` | Manage sibling git worktrees and launch parallel `agy-tern` panes in new Tern tabs or splits |
| `/rewind`, `/checkpoint` | Inspect lightweight `git write-tree` per-turn snapshots, preview diffs, and roll back tracked changes |
| `/pin-file [path\|clear]`, `/pin` | Pin or unpin sticky workspace files attached automatically across turns |
| `/profile [save\|clear\|account <email>]` | Save or clear per-workspace presets (model, effort, mode, `--add-dir`, `AGY_ACCOUNT` hint) |
| `/follow [on\|off]` | Toggle auto-preview of edited files and generated image artifacts in a Tern split |
| `/mic [start\|stop\|status]` | Manage loopback-only official `agy mic-serve` daemon (`127.0.0.1:4713`) |
| `/queue` | Inspect, reorder (`Move up`/`Move down`), edit back into draft, or drop queued prompts |
| `/usage`, `/quota` | Official `/usage` quota table, ACP context telemetry, and `Details` account/runtime view |
| `/model [id\|name [<prompt>]]` | Switch active ACP model (`Alt+O` configures Orchestrator Planner & Executor) or run one-shot prompt under a temporary model |
| `/settings`, `/theme`, `/statusline`, `/config` | Open 4-page `<prefs>` modal (`prefs.json`) |
| `/find [query]`, `/search [query]` | Search transcript messages, thoughts, tools, diffs, plans, and notices |
| `/codesearch [query]`, `/cs [query]` | Search workspace and `--add-dir` source code with click-to-inspect or Tern split jump |
| `/changes`, `/diff` | Inspect session edits and workspace `git status` diffs; stage, unstage, discard (confirmed), copy diff, or open in Tern split |
| `/commits`, `/heatmap` | View daily commit contribution heatmap, streak stats, and recent commit patches |
| `/tasks`, `/running`, `/ps` | Inspect live child processes and tool activity, view streaming command output (`Enter`), or kill running processes |
| `/templates [query]` | Save, search, insert, or delete workspace prompt templates |
| `/mcp`, `/plugins` (`/plugin`), `/skills`, `/hooks`, `/agents` | Manage `agy` MCP servers, plugins, `SKILL.md` skills across scopes, `hooks.json` rules, and agent profiles |
| `/artifact`, `/artifacts`, `/open [path]`, `/add-dir <dir>` | Browse brain artifacts, inspect workspace files safely in modal/split, or attach additional runtime roots |
| `/btw <question>`, `/copy [n\|btw]` | Ask side questions in an isolated overlay or copy the latest assistant reply / `/btw` answer |
| `/context` (`/ctx`, `/status`), `/effort`, `/thinking [on\|off]`, `/mode` | Inspect context usage, adjust thinking effort or toggle live thinking display, and switch session modes |
| `/remote-control` (`/rc`), `/agy` (`/official`) | Manage official `agy remote-control` daemon or hand off temporarily to official `agy` CLI |
| `/new` (`/clear`), `/rename [name]`, `/title [name]` | Start a new session or set a local display label |
| `/export [file.md\|json]` | Export transcript as Markdown or JSON inside the workspace |
| `/expand`, `/collapse` | Expand or collapse all thought, subagent group, and tool cards (`Ctrl+O`) |
| `/paste-image`, `/clip` | Attach clipboard image (`Ctrl+V` / `Alt+V`) |
| `/credits`, `/changelog`, `/account`, `/logout`, `/permissions`, `/help`, `/quit` | Official reports, sign-in/switch/logout flow, capability audit, command catalog, exit |

</details>

### Native Model Defaults

- New native chats inherit the model and reasoning effort saved by official `agy` (`~/.gemini/antigravity-cli/settings.json`) when the active ACP session advertises a matching choice, or fall back to ACP's reported model.
- Explicit CLI flags (`--model`, `--thinking`, `--mode`) outrank workspace profiles (`/profile`), and both outrank official `agy` saved defaults.
- With **Remember each conversation's model** enabled in `/settings`, `-c`, `--resume`, `/sessions`, `/fork`, and ACP reconnects restore the last confirmed main model ID for that workspace and conversation from `$XDG_STATE_HOME/agy-tern/session-models/` (unless overridden at launch), while leaving one-shot `/model` prompts and rejected switches intact. You can clear a single conversation anytime via **Forget this conversation's model** in `/settings`.

### YOLO Launch Permissions

- `agy-tern --yolo` forwards official `agy`'s `--dangerously-skip-permissions` flag for a single interactive launch with terminal sandboxing off. Any permission prompt still delivered to the frontend remains strictly interactive, and the composer, status bar, and `/permissions` panel display `YOLO` separately from ACP's session mode ([Antigravity ACP flags](https://antigravity.google/docs/ide/extensions/acp/#flags)).
- To opt in across future launches, enable **Start in YOLO by default** under `/settings` > **Permissions & Sandbox** (off by default; workspace profiles cannot enable permission bypass). Pass `--no-yolo` (or `--sandbox`) to request sandboxing for an individual launch.

---

## Platform Support

| Platform | Status | Runtime & Verification Notes |
| --- | --- | --- |
| **Linux (`x86_64` / `arm64`)** | Verified | Primary target; full unit suite, live PTY Tern E2E suite, `wl-copy`/`wl-paste` or `xclip`, and `install.sh` + `agy-tern update` verified in CI. |
| **macOS (`darwin`)** | Experimental | Typecheck, bundle build, and 23 cross-platform suites verified on `macos-15` CI; uses `pbcopy` + `osascript`/`pngpaste`. |
| **Windows 11 (native)** | Supported (Experimental) | Uses `@stencil-hq/tern` `OSC 877` ConPTY transport, PowerShell clipboard, `.cmd` spawn quoting, interactive shell handoff (`pwsh.exe`/`powershell.exe`/`cmd.exe`), `scripts/install.ps1`, and `agy-tern update`; typecheck, bundle build, `install.ps1 -Help`, and cross-platform suites (including self-update/CLI/platform `.cmd` spawn) verified on `windows-latest` CI. |
| **Windows (via WSL2)** | Supported | Run inside WSL2 Linux with Bun, `agy`, and Tern (`powershell.exe` fallback still supported for clipboard image paste). |

---

## Trust Boundary

- **Subprocess boundary**: `agy-tern` requests `agy acp --sandbox` by default. An explicitly enabled YOLO launch (`--yolo` or `defaultYolo`) instead forwards the official `--dangerously-skip-permissions` flag and leaves `agy`'s terminal sandbox off. Actual sandbox enforcement depends on `agy` and the host. Filesystem and terminal tools stay inside official `agy`.
- **Zero credential storage**: No tokens, OAuth state, or account pools are persisted by `agy-tern`. Sign-in, logout, and HTTP MCP Bearer headers modify `agy`'s shared configuration directly.
- **Explicit approvals**: Tool permission prompts allow only `allow_once` or `reject_once` actions backed by server-provided option IDs. Existing `agy` allow rules still apply inside the subprocess.
- **Local state & release paths (`0700` dir / `0600` file on POSIX)**: Preferences, session names (`session-names/`), per-conversation model IDs (`session-models/`), prompt history, sanitized transcript caches, templates, workspace profiles, and 24h update cache live under `$XDG_STATE_HOME/agy-tern/` (default `~/.local/state/agy-tern/`, or `%LOCALAPPDATA%\agy-tern\state` on Windows). Standalone releases install under `$XDG_DATA_HOME/agy-tern/` (default `~/.local/share/agy-tern/`, or `%LOCALAPPDATA%\agy-tern\data` on Windows).

---

## Development

```sh
bun install --frozen-lockfile
bun run typecheck
bun test
bun run build
bun run dist/cli.js --doctor
```

| Layer | Modules | Responsibility |
| --- | --- | --- |
| **Platform & ACP** | `src/platform.ts`, `src/contracts.ts`, `src/agent.ts`, `src/auth.ts`, `src/reports.ts`, `src/agy-settings.ts` | Cross-platform shell handoff, Windows `.cmd` quoting, ACP stdio lifecycle, OAuth login, CLI reports, and Orchestrator settings. |
| **State & Workspace** | `src/model.ts`, `src/history.ts`, `src/session-state.ts`, `src/draft.ts`, `src/files.ts`, `src/prefs.ts`, `src/session-names.ts`, `src/templates.ts`, `src/workspace-profiles.ts` | Transcript state machine, local persistent stores, multiline draft editing, clipboard attachment, and `@file` fuzzy indexing. |
| **CLI, Update & Monitoring** | `src/cli-args.ts`, `src/cli.tsx`, `src/yolo.ts`, `src/updater.ts`, `src/commands.ts`, `src/extensions.ts`, `src/task-monitor.ts`, `src/tern-window.ts`, `src/checkpoints.ts`, `src/worktrees.ts`, `src/turn-telemetry.ts`, `src/heatmap.ts`, `src/usage-heatmap.ts`, `src/git-history.ts` | Argument routing, YOLO permission flag guards, SHA-256 self-updater, slash command registry, process tree inspection, Tern splits/OSC signals, git checkpoints, worktrees, and heatmaps. |
| **Tern Surface UI & Bridge** | `src/tern-render.ts`, `src/ui-format.ts`, `src/ui-dock.tsx`, `src/transcript-view.tsx`, `src/panels.tsx`, `src/picker-nav.ts`, `src/settings-nav.ts`, `src/ui.tsx`, `src/doc-review.ts`, `src/subagents.ts`, `tern-plugin/agy-tern-bridge/*` | Adaptive TSP renderer, composer/status dock, overlay panels, `<doc>` comments, subagent grouping, and Luau bridge blocks/lenses/Carly exports. |

---

## Star History

<a href="https://www.star-history.com/#oktavsm/agy-tern&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=oktavsm/agy-tern&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=oktavsm/agy-tern&type=Date" />
    <img alt="agy-tern GitHub Star History" src="https://api.star-history.com/svg?repos=oktavsm/agy-tern&type=Date" width="100%" />
  </picture>
</a>

---

## Contributors

Thanks to everyone who has contributed to `agy-tern`:

| Contributor | Contributions |
| --- | --- |
| [@CandySunPlus](https://github.com/CandySunPlus) (Fengming Sun) | Configured stdio MCP helper classification in `/tasks` ([#5](https://github.com/oktavsm/agy-tern/pull/5)), inherit official `agy` saved model defaults ([#8](https://github.com/oktavsm/agy-tern/pull/8)), explicit `--yolo` / `--no-yolo` launch permissions ([#9](https://github.com/oktavsm/agy-tern/pull/9)), PTY-ordered composer edits for mobile dictation ([#11](https://github.com/oktavsm/agy-tern/pull/11)), and per-conversation model recall ([#13](https://github.com/oktavsm/agy-tern/pull/13)) |
| [@CNife](https://github.com/CNife) (潭渊) | Saved Gemini model label matching across ACP version differences ([#16](https://github.com/oktavsm/agy-tern/pull/16)), exec-rewritten and plugin stdio MCP helper classification in `/tasks` ([#17](https://github.com/oktavsm/agy-tern/pull/17)), and syncing model & effort changes back to official `settings.json` ([#18](https://github.com/oktavsm/agy-tern/pull/18)) |
| [@j0ltdevv](https://github.com/j0ltdevv) | Auto-derived session titles & `OSC 0` terminal pane titles ([#2](https://github.com/oktavsm/agy-tern/pull/2)), live & exact `tok/s` throughput in composer bar and `/context` ([#3](https://github.com/oktavsm/agy-tern/pull/3)) |

---

## Contributing & License

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), [AGENTS.md](AGENTS.md), and [SECURITY.md](SECURITY.md) before opening a pull request or reporting security issues. Release history lives in [CHANGELOG.md](CHANGELOG.md).

Licensed under the [MIT License](LICENSE).
