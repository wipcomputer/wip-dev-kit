# Changelog

## Unreleased

- Session keeper, slice 3 (in progress, not yet proven through a real restart):
  - `on` and `off` (launchd.mjs). `on` resolves claude, tmux and node; writes the door's own settings file (only `defaultMode` copied); runs a dry tick under exactly the LaunchAgent's environment and refuses if it fails; then loads the LaunchAgent, which ticks every 2 minutes with RunAtLoad and AbandonProcessGroup. `off` disables and unloads it, and stops nothing.
  - Clean launch environment: no CLAUDE*, CLAUDE_CODE*, TMUX or TMUX_PANE variables reach a seat, and tmux runs on the keeper's own server (`-L wip-session-keeper`).
  - The door counts as running only on its Ready line.
  - Slice 2 review, round 2 items: a dry run writes nothing; a confirm whose polls all failed to read the sessions is unconfirmed, not failed; cache pruning.
  - Slice 3 review, round 1: the preflight refuses untrusted discovery (`--force` to override); door settings are rewritten only on change; the agent loads after the lock is released, and enabled rolls back on failure; Claude Code's agent markers are stripped too; the Ready check is anchored to the real status line.
  - 81 tests.

- Session keeper, slice 2 (in progress, nothing scheduled yet): a real `tick`, which runs only with `enabled` set and launches, then confirms within one 90-second cap. It holds a lock for every writing command and logs to `~/Library/Logs/wip-session-keeper/keeper.log`. The recovery summary goes to state and `summary`. Seats with no recorded id resolve their name to the newest conversation in their folder titled with it, and are never resumed by name. The keeper detects prompts on a launched pane (trust this folder, an empty resume picker, other confirmations) and reports them without answering. The door steps aside when the Claude app already serves its folder. Per seat, `extraArgs` and `initialPrompt` are available. Seats start through `zsh -lic` with LANG set. Slice 1 review, round 2: stricter identification, the Desktop match anchored to argv[0], and Agent SDK hosts ignored. Slice 2 review, round 1: the lock is held for the whole async tick; failed lookups are remembered until retry, with a title cache; extraArgs uses an allowlist; only the bottom of a pane is read for prompts; the door backs off while the app serves its folder; stale locks are bounded by age and boot time; a failed poll never fails a launch. 66 tests.

- Tool 4, design watch (in progress: new versions work; comments unverified) (`tools/design-watch/`): a skill, a Claude Code plugin and a SessionStart reminder hook. A running Claude Code session checks a Claude Design artifact on a loop and notes a new version or a new comment sent to Claude. State lives in `~/.config/wip-design-watch/`. `/design-watch resume` re-arms after a restart.

- Session keeper, slice 1 (in progress, launches nothing): `tools/session-keeper/` with config and state, discovery from `claude agents --json`, `ps` and tmux, the tick plan (`tick --dry-run`), `status`, `add`, `remove`, `pause`, `unpause`, `retry`, `import`, `attach`, `open`, and 27 tests against fake `claude`, `tmux` and `ps`.
- Scaffold: agent-first README, SKILL.md, AGENTS.md, `tools/` layout, MIT LICENSE. No tools yet.
