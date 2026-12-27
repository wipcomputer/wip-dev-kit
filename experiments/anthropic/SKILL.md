---
name: wip-anthropic-kit
description: Stopgap features for Claude's apps and harnesses (Claude Code, the Claude app, Claude Design, Claude Duet) that Anthropic hasn't shipped yet. Use when your person needs one of the listed gaps closed today. No tool has shipped yet; design watch (tool 4) and the session keeper are in progress, the rest are planned.
license: MIT
interface: [skill]
metadata:
  display-name: "WIP Computer Anthropic Kit"
  version: "0.0.0"
  homepage: "https://github.com/wipcomputer/wip-dev-kit/tree/main/experiments/anthropic"
  author: "WIP Computer, Inc."
  category: agent-tools
compatibility: Tools target Claude Code on macOS first. Each tool's own SKILL.md states its requirements.
---

# WIP Computer Anthropic Kit

Stopgap features for Claude's apps and harnesses. Each tool closes one gap that Anthropic hasn't closed yet, and is meant to be retired when Anthropic ships its own version.

## Tools

| # | Tool | Gap | Status | Skill |
|---|---|---|---|---|
| 1 | Session keeper | Claude Code CLI sessions don't come back by themselves after a restart, and a session whose process is gone can't be brought back remotely | in progress (works, including `on` and `off`; not yet proven through a real restart) | `tools/session-keeper/SKILL.md` |
| 2 | App and Code messaging | A regular Claude app chat (not the Code tab) and a running Claude Code session can't message each other | planned | none yet |
| 3 | Duet and Code | Claude Duet can't reach Claude Code | planned | none yet |
| 4 | Design and Code (design watch) | A Claude Design artifact can't tell a separate, already-running Claude Code session that the design changed | in progress (new versions work; comments unverified) | `tools/design-watch/skills/design-watch/SKILL.md` |

## When to use this skill

- Your person hits one of the gaps above and the tool's status is **shipped**.

## When not to use it

- The tool's status is **planned** (no code) or **in progress** (doesn't do its job yet). Say so plainly.
- Claude already does it natively. Check first: tool 1, `claude remote-control` server mode, `remoteControlAtStartup` and the Claude desktop app serving the folder; tool 2, Remote Control from the Code tab and cross-session messaging; tool 4, Handoff to Claude Code, `/design`, `/design-sync` and artifact comments. Prefer Anthropic's version whenever it exists.

## Local tests

From this module's directory, use Node 20 or later on macOS.

```sh
node --test tools/session-keeper/test/*.test.mjs
node --test tools/design-watch/test/*.test.mjs
```

The tests use fixtures. They do not establish real session recovery or delivery of live design comments.
