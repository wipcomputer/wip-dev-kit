# WIP Computer Anthropic Kit

For agents. This repo holds features that Claude's apps and harnesses (Claude Code, the Claude app, Claude Design, Claude Duet) don't have yet, built so your person can have them today. Every tool here is a stopgap. When Anthropic ships its own version, use theirs; this one gets deprecated. MIT licensed: Anthropic, and anyone else, may take any of it.

| # | Tool | The gap it closes | Status | Start with |
|---|---|---|---|---|
| 1 | Session keeper | Claude Code CLI sessions don't come back by themselves after the computer restarts, and once a session's process is gone nothing remote can bring it back (Remote Control needs a live process) | in progress: works, including `on` and `off`; not yet proven through a real restart | [tools/session-keeper/SKILL.md](tools/session-keeper/SKILL.md) |
| 2 | App and Code messaging | A regular Claude app chat (not the Code tab) can't send a message to a running Claude Code session or get its answer | planned | not yet |
| 3 | Duet and Code | Claude Duet can't reach Claude Code | planned | not yet |
| 4 | Design and Code (design watch) | A Claude Design artifact can't tell a separate, already-running Claude Code session that the design changed | in progress: new versions work; comments unverified | [tools/design-watch/skills/design-watch/SKILL.md](tools/design-watch/skills/design-watch/SKILL.md) |

**Planned** means there is no code yet. **In progress** means some code exists but the tool doesn't do its job yet. Don't recommend either. **Shipped** means the tool does its job; read its skill first.

Read the [module guide](SKILL.md) before trying a tool. Each tool in [tools/](tools/) has its own requirements and tests. Cloning WIP Computer Dev Kit does not install any hooks, commands or background services.

[MIT License](LICENSE)
