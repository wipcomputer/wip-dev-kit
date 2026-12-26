---
name: wip-session-keeper
description: Brings Claude Code CLI sessions back after the computer restarts, each in its own tmux session with the same name, the same conversation and Remote Control on. Use when your person's long-running Claude Code sessions die with a reboot and nothing brings them back. In progress: everything works, but it hasn't yet been proven through a real restart.
license: MIT
interface: [cli, module, skill]
metadata:
  display-name: "Session keeper"
  version: "0.1.0"
  homepage: "https://github.com/wipcomputer/wip-dev-kit/tree/main/experiments/anthropic/tools/session-keeper"
  author: "WIP Computer, Inc."
  category: agent-tools
compatibility: macOS, Claude Code CLI with `claude agents --json`, tmux, Node 20 or later.
---

# Session keeper

For agents. Claude Code sessions run as processes. When the computer restarts they all stop, and nothing brings them back: background sessions (`claude --bg`) stop too, and Remote Control can reach only a session whose process is running. The session keeper keeps a crew list (seat name, folder) and, on each tick, resumes any seat that isn't running, in its own detached tmux session, with `claude --resume <id> --name <name> --remote-control <name>`.

## Status: in progress

From this tool’s folder, use `node cli.mjs` in place of `wip-session-keeper` in the examples. Cloning does not enable scheduling. `on` loads a LaunchAgent that ticks every 2 minutes; `off` unloads it. What's still missing is a real restart test with a whole crew. Until that passes, tell your person it is in progress, and ask before running `on`.

## Check Claude Code first

Prefer Anthropic's own version whenever it exists. Before using this, check:

- Does Claude Code now restart sessions after a reboot by itself (agent view, `claude daemon`, the Desktop app)?
- `claude remote-control` server mode and the `remoteControlAtStartup` setting: can your person start what they need from the phone without this?
- Is the Claude desktop app already serving Remote Control for the folder? If it is, the app is already the phone door, and the keeper doesn't start its own there.

If Claude Code does it, use that and stop. Retire this tool when it does.

## Commands

```bash
wip-session-keeper status [--json]          # every crew seat: running or not, where, busy or idle
wip-session-keeper tick [--json]            # one tick: bring back missing seats (only when enabled)
wip-session-keeper tick --dry-run [--json]  # what one tick would launch; launches nothing, writes nothing
wip-session-keeper summary                  # the last recovery summary: resumed, waiting, failed, not started
wip-session-keeper on                       # check the LaunchAgent's environment, then load it (ask your person first)
wip-session-keeper off                      # the kill switch: unload and disable it; nothing running is stopped
wip-session-keeper import [--dry-run]       # put every running named CLI session on the list
wip-session-keeper add <name> <dir> [--new] # one seat; --new only for a seat with no conversation yet
wip-session-keeper remove <name>            # before retiring a seat, or the keeper brings it back
wip-session-keeper pause <name>             # before exiting a seat on purpose
wip-session-keeper unpause <name>
wip-session-keeper retry <name>             # after a seat is marked needs-attention
wip-session-keeper attach <name>            # tmux attach in this terminal
wip-session-keeper open <name>              # a new Terminal window attached to the seat
```

Seat names double as tmux session names: letters, digits, `-` and `_` only.

## What it never does

- Never kills a session, and never starts a second copy of a conversation: a seat counts as running if its name or its last sessionId shows anywhere, no sessionId is resumed twice in one tick, and a conversation renamed onto another listed seat belongs to that seat.
- Never starts a fresh conversation for a seat that has had one. A seat with no recorded id gets the newest conversation in its folder whose title is the seat's name, read from the transcripts, and is resumed by that id. If there is none, or the transcripts look unfamiliar, it launches nothing and says so (`no-conversation`, `lookup-failed`), and doesn't look again until `retry`. Titles are cached by file, size and modification time, so unchanged transcripts aren't reread. It never runs `claude --resume <name>`: with no match, that waits forever in a picker.
- A launch counts only once `claude agents --json` lists it, checked for up to 90 seconds per tick for all launches together. A failed resume backs off (2, then 4 minutes), and after 3 failures the seat waits for `retry`.
- Never answers a prompt. If a launched pane stops at one (trust this folder, an empty resume picker, any other confirmation), the seat shows as stopped at a prompt; that isn't counted as a failure. Attach to the seat to answer it.
- Never launches anything when discovery looks wrong: `claude agents --json` fails, lists nothing while claude sessions without a resume id run, or misses a claude session whose command line doesn't say which conversation it holds.
- Never fights the Claude app: if the door's `claude remote-control` reports "already served by the Claude app", the door stays off and status says so. The door counts as running only once the server prints Ready; a refused server lingers about a minute, so being alive proves nothing. It checks again after 5 minutes, then 10, 20, 40, and then every hour. In testing, that refusal came whenever the Claude desktop app had Remote Control on and the server ran in a terminal (which includes tmux), whatever the folder. In that case the app is the phone door.
- Never hands a seat the identity of whoever ran it. Every child gets an environment without `CLAUDECODE`, `CLAUDE_*` and `CLAUDE_CODE_*` (session id, messaging socket and token); without the other markers Claude Code sets for its commands (`AI_AGENT`, `GIT_EDITOR`, `COREPACK_ENABLE_AUTO_PIN`, `NoDefaultCurrentDirectoryInExePath`, `OSLogRateLimit`); and without the caller's `TERM_PROGRAM`, `TERM_PROGRAM_VERSION`, `TERM_SESSION_ID`, `TMUX` and `TMUX_PANE`. `CLAUDE_CONFIG_DIR` stays. tmux always runs on the keeper's own server (`tmux -L wip-session-keeper`), never a default server that a Claude session may have started.
- Never types into a pane, and never kills one.

## Requirements and limits

- Desktop app sessions are reported but never relaunched (they'd become CLI sessions). `import` also leaves out sessions spawned through a remote-control server.
- Agent SDK hosts (`--input-format stream-json`) and print runs (`-p`) are never treated as crew seats. If one is resuming a seat's conversation, the seat counts as running.
- Seats are started through a login, interactive shell (`zsh -lic` by default), so PATH additions in `~/.zshrc` apply. LANG is set from the config (`en_US.UTF-8` by default).
- Per seat, the config may add `extraArgs` (more `claude` options from a short allowlist, such as `--model`, `--permission-mode`, `--settings`, `--add-dir` and `--dangerously-load-development-channels`; never ones that pick the conversation or where it runs; no value words starting with `-`) and `initialPrompt` (sent as the first message when the seat is relaunched; no words starting with `-`). Each relaunch then shows that prompt as a user turn.
- It runs under your person's normal Claude login. A `claude setup-token` token can't turn on Remote Control.
- After a reboot it can only run once the user is logged in. With FileVault on, macOS doesn't log in automatically, so nothing comes back until someone logs in.

## Files

- Config: `~/.config/wip-session-keeper/config.json` (crew, door, enabled). Override the folder with `WIP_SESSION_KEEPER_HOME`.
- State: `~/.config/wip-session-keeper/state.json` (last sessionId per seat, failures, prompts waiting, the door's last result, last tick, last recovery summary).
- Lock: `~/.config/wip-session-keeper/keeper.lock`. Every command that writes config or state holds it until it finishes; a second one exits 75. A lock whose process is gone, that predates the last boot, or that is over 15 minutes old is taken over.
- Title cache: `~/.config/wip-session-keeper/title-cache.json`.
- Log: `~/Library/Logs/wip-session-keeper/keeper.log`, rolled at 1 MB, plus `launchd.log` for the LaunchAgent's own output. Override the folder with `WIP_SESSION_KEEPER_LOG_DIR`.
- LaunchAgent: `~/Library/LaunchAgents/computer.wip.session-keeper.plist`, written only by `on`. StartInterval is `tickSeconds` (120), with RunAtLoad and AbandonProcessGroup set. Its environment holds HOME, USER, LANG and a PATH built from where claude, tmux and node live, and nothing else. Before loading, `on` runs a dry tick with exactly that environment and refuses if it fails or if discovery is untrusted (`--force` accepts untrusted discovery, but never a command that can't run). The agent is loaded after `on` releases its lock, so the first tick runs right away. `off` disables and unloads it but leaves the file. Override the label with `WIP_SESSION_KEEPER_LABEL` and the folder with `WIP_SESSION_KEEPER_AGENTS_DIR` (for tests).
- Door settings: `~/.config/wip-session-keeper/door-settings.json`, written by `on`, with only `defaultMode` copied from the user's settings. It's rewritten only when that changes. The door reads its settings once, at start, so it never points at a file that sessions keep rewriting, and `on` warns if a change needs a running door restarted.
- To see a seat: `wip-session-keeper attach <name>` or `open <name>`. Plain `tmux attach` needs `-L wip-session-keeper`.
- Nothing in `~/.claude` is written; transcripts and settings are only read.
