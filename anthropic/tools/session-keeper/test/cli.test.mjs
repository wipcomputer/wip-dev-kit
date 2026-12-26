// CLI tests against fake `claude`, `tmux`, `ps` and `osascript` on PATH.
// Everything lives in a throwaway temp dir; nothing touches real sessions.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, '..', 'cli.mjs');
const ID_A = '11111111-1111-4111-8111-111111111111';

let root;
let bin;

function writeExe(name, body) {
  const file = path.join(bin, name);
  fs.writeFileSync(file, `#!/bin/sh\n${body}\n`);
  fs.chmodSync(file, 0o755);
}

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'wsk-test-'));
  bin = path.join(root, 'bin');
  fs.mkdirSync(bin);
  // claude agents --json: prints $FAKE_AGENTS, exits $FAKE_AGENTS_EXIT.
  writeExe('claude', [
    '[ -n "$FAKE_CALLS" ] && echo "claude $*" >> "$FAKE_CALLS"',
    'if [ "$1" = "agents" ]; then',
    '  [ -n "$FAKE_AGENTS_EXIT" ] && { echo "agents broke" >&2; exit "$FAKE_AGENTS_EXIT"; }',
    // Under a LaunchAgent-like env (the preflight) no FAKE_* is set: empty list.
    '  if [ -n "$FAKE_AGENTS" ]; then cat "$FAKE_AGENTS"; else echo "[]"; fi; exit 0',
    'fi',
    'echo "fake claude refuses to start a session in tests" >&2; exit 99',
  ].join('\n'));
  writeExe('ps', 'if [ -n "$FAKE_PS" ]; then cat "$FAKE_PS"; fi');
  // tmux new-session "starts" a session: it swaps in the after-launch agents
  // list and panes, if the case staged them. capture-pane prints $FAKE_SCREEN.
  writeExe('tmux', [
    '[ -n "$FAKE_CALLS" ] && echo "tmux $*" >> "$FAKE_CALLS"',
    // Every call must name the keeper's own server.
    'if [ "$1" = "-L" ]; then [ -n "$FAKE_SOCKETS" ] && echo "$2" >> "$FAKE_SOCKETS"; shift 2; else [ -n "$FAKE_SOCKETS" ] && echo "(default)" >> "$FAKE_SOCKETS"; fi',
    // What a launched seat would inherit (A10).
    '[ -n "$FAKE_ENVLOG" ] && env | grep -E "^(CLAUDE|TMUX|AI_AGENT|GIT_EDITOR|TERM_PROGRAM)" >> "$FAKE_ENVLOG"',
    'if [ "$1" = "list-panes" ]; then',
    '  if [ -s "$FAKE_PANES" ]; then cat "$FAKE_PANES"; exit 0; fi',
    '  echo "no server running on /tmp/tmux-test/default" >&2; exit 1',
    'fi',
    'if [ "$1" = "new-session" ]; then',
    '  [ -s "$FAKE_AGENTS_AFTER" ] && cp "$FAKE_AGENTS_AFTER" "$FAKE_AGENTS"',
    '  [ -s "$FAKE_PANES_AFTER" ] && cp "$FAKE_PANES_AFTER" "$FAKE_PANES"',
    '  exit 0',
    'fi',
    'if [ "$1" = "capture-pane" ]; then',
    '  if [ -s "$FAKE_SCREEN" ]; then cat "$FAKE_SCREEN"; exit 0; fi',
    '  echo "can\'t find pane" >&2; exit 1',
    'fi',
    'exit 0',
  ].join('\n'));
  writeExe('osascript', 'echo "osascript $*" >> "$FAKE_CALLS"');
  // launchctl: print succeeds while "loaded"; bootstrap loads, bootout unloads.
  writeExe('launchctl', [
    'echo "launchctl $*" >> "$FAKE_CALLS"',
    'case "$1" in',
    '  print) [ -f "$FAKE_LOADED" ] && exit 0; echo "Could not find service" >&2; exit 113 ;;',
    '  bootstrap) touch "$FAKE_LOADED"; exit 0 ;;',
    '  bootout) rm -f "$FAKE_LOADED"; exit 0 ;;',
    'esac',
    'exit 0',
  ].join('\n'));
});

after(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function fixture({ sessions = [], ps = '', panes = '', agentsExit = '', agentsAfter = null, panesAfter = '', screen = '' } = {}) {
  const dir = fs.mkdtempSync(path.join(root, 'case-'));
  const files = {
    agents: path.join(dir, 'agents.json'),
    ps: path.join(dir, 'ps.txt'),
    panes: path.join(dir, 'panes.txt'),
    calls: path.join(dir, 'calls.txt'),
    agentsAfter: path.join(dir, 'agents-after.json'),
    panesAfter: path.join(dir, 'panes-after.txt'),
    screen: path.join(dir, 'screen.txt'),
    sockets: path.join(dir, 'sockets.txt'),
    envlog: path.join(dir, 'envlog.txt'),
  };
  fs.writeFileSync(files.sockets, '');
  fs.writeFileSync(files.envlog, '');
  fs.writeFileSync(files.agentsAfter, agentsAfter ? JSON.stringify(agentsAfter) : '');
  fs.writeFileSync(files.panesAfter, panesAfter);
  fs.writeFileSync(files.screen, screen);
  fs.writeFileSync(files.agents, JSON.stringify(sessions));
  fs.writeFileSync(files.ps, ps);
  fs.writeFileSync(files.panes, panes);
  fs.writeFileSync(files.calls, '');
  const env = {
    HOME: dir,
    PATH: `${bin}:${path.dirname(process.execPath)}:/usr/bin:/bin`,
    WIP_SESSION_KEEPER_HOME: path.join(dir, 'keeper'),
    WIP_SESSION_KEEPER_LOG_DIR: path.join(dir, 'logs'),
    FAKE_AGENTS: files.agents,
    FAKE_AGENTS_EXIT: agentsExit,
    FAKE_PS: files.ps,
    FAKE_PANES: files.panes,
    FAKE_CALLS: files.calls,
    FAKE_AGENTS_AFTER: files.agentsAfter,
    FAKE_PANES_AFTER: files.panesAfter,
    FAKE_SCREEN: files.screen,
    FAKE_SOCKETS: files.sockets,
    FAKE_LOADED: path.join(dir, 'launchd-loaded'),
    WIP_SESSION_KEEPER_LABEL: 'computer.wip.session-keeper.test',
    WIP_SESSION_KEEPER_AGENTS_DIR: path.join(dir, 'LaunchAgents'),
    FAKE_ENVLOG: files.envlog,
    WIP_SESSION_KEEPER_CONFIRM_MS: '600',
    WIP_SESSION_KEEPER_POLL_MS: '20',
  };
  const run = (...args) => {
    const r = spawnSync(process.execPath, [CLI, ...args], { env, encoding: 'utf8' });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  const calls = () => fs.readFileSync(files.calls, 'utf8');
  const config = () => JSON.parse(fs.readFileSync(path.join(env.WIP_SESSION_KEEPER_HOME, 'config.json'), 'utf8'));
  const state = () => JSON.parse(fs.readFileSync(path.join(env.WIP_SESSION_KEEPER_HOME, 'state.json'), 'utf8'));
  const setConfig = (patch) => {
    const file = path.join(env.WIP_SESSION_KEEPER_HOME, 'config.json');
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), ...patch }));
  };
  const setState = (st) => fs.writeFileSync(path.join(env.WIP_SESSION_KEEPER_HOME, 'state.json'), JSON.stringify({ keeper: {}, lastRecovery: null, ...st }));
  const log = () => fs.readFileSync(path.join(env.WIP_SESSION_KEEPER_LOG_DIR, 'keeper.log'), 'utf8');
  // A transcript as Claude Code stores it, titled with a session name.
  const transcript = (dirPath, id, title) => {
    const folder = path.join(dir, '.claude', 'projects', dirPath.replace(/[^A-Za-z0-9]/g, '-'));
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, `${id}.jsonl`), `{"type":"user"}\n{"type":"custom-title","customTitle":"${title}"}\n`);
  };
  const sockets = () => fs.readFileSync(files.sockets, 'utf8').split('\n').filter(Boolean);
  const envlog = () => fs.readFileSync(files.envlog, 'utf8');
  return { dir, env, run, calls, config, state, setConfig, setState, log, transcript, sockets, envlog };
}

test('status on an empty install says the crew is empty and the keeper is off', () => {
  const f = fixture();
  const r = f.run('status');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /keeper: off/);
  assert.match(r.out, /crew: empty/);
  assert.match(r.out, /door: disabled/);
});

test('add, pause, unpause, remove edit only the config', () => {
  const f = fixture();
  assert.equal(f.run('add', 'seat-a', '/w/a').code, 0);
  assert.deepEqual(f.config().crew, [{ name: 'seat-a', dir: '/w/a', paused: false }]);
  assert.equal(f.run('pause', 'seat-a').code, 0);
  assert.equal(f.config().crew[0].paused, true);
  assert.equal(f.run('unpause', 'seat-a').code, 0);
  assert.equal(f.config().crew[0].paused, false);
  assert.equal(f.run('add', 'seat-a', '/w/a').code, 1);
  assert.equal(f.run('add', 'bad.name', '/w/a').code, 2);
  assert.equal(f.run('add', 'seat-b', 'relative/dir').code, 1);
  assert.equal(f.run('remove', 'seat-a').code, 0);
  assert.deepEqual(f.config().crew, []);
  assert.doesNotMatch(f.calls(), /new-session/);
});

test('a real tick with the keeper off records and launches nothing', () => {
  const f = fixture();
  f.run('add', 'seat-a', '/w/a');
  f.setState({ seats: { 'seat-a': { sessionId: ID_A } } });
  const r = f.run('tick');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /disabled/);
  assert.doesNotMatch(f.calls(), /new-session/);
  assert.match(f.log(), /keeper is off/);
});

test('a real tick resumes a missing seat, confirms it, and writes the summary', () => {
  const f = fixture({ agentsAfter: [{ name: 'seat-a', sessionId: ID_A, cwd: '/w/a', pid: 700, kind: 'interactive', status: 'idle' }] });
  f.run('add', 'seat-a', '/w/a');
  f.setConfig({ enabled: true });
  f.setState({ seats: { 'seat-a': { sessionId: ID_A, failures: 1 } } });
  const r = f.run('tick');
  assert.equal(r.code, 0, r.err);
  assert.match(f.calls(), new RegExp(`tmux -L wip-session-keeper new-session -d -s seat-a -c /w/a -e LANG=en_US.UTF-8 /bin/zsh -lic claude --resume ${ID_A} --name seat-a --remote-control seat-a`));
  const st = f.state();
  assert.equal(st.seats['seat-a'].failures, 0);
  assert.equal(st.seats['seat-a'].lastResult, 'resumed');
  assert.match(st.lastRecovery.text, /Resumed: seat-a\./);
  assert.match(f.run('summary').out, /Resumed: seat-a/);
  assert.match(f.log(), /summary: Resumed: seat-a/);
  assert.equal(fs.existsSync(path.join(f.env.WIP_SESSION_KEEPER_HOME, 'keeper.lock')), false);
});

test('a launch stalled on the trust prompt is reported, never answered, never counted (A4)', () => {
  const f = fixture({
    panesAfter: 'seat-a\t900\t0\n',
    screen: ' Quick safety check: Is this a project you created or one you trust?\n ❯ No, exit\n   Yes, I trust this folder\n Enter to confirm · Esc to cancel\n',
  });
  f.run('add', 'seat-a', '/w/a');
  f.setConfig({ enabled: true });
  f.setState({ seats: { 'seat-a': { sessionId: ID_A } } });
  const r = f.run('tick');
  assert.equal(r.code, 0, r.err);
  const ss = f.state().seats['seat-a'];
  assert.equal(ss.waitingOn.kind, 'untrusted-folder');
  assert.equal(ss.failures || 0, 0);
  assert.doesNotMatch(f.calls(), /send-keys/);
  assert.match(r.out, /Waiting on a prompt: seat-a/);
  fs.writeFileSync(f.env.FAKE_PS, `900 1 /bin/zsh\n901 900 claude --resume ${ID_A} --name seat-a --remote-control seat-a`);
  assert.match(f.run('status').out, /seat-a: started in tmux, stopped at a prompt/);
});

test('a launch never listed within the cap is a failure with backoff', () => {
  const f = fixture({ panesAfter: 'seat-a\t900\t0\n' });
  f.run('add', 'seat-a', '/w/a');
  f.setConfig({ enabled: true });
  f.setState({ seats: { 'seat-a': { sessionId: ID_A } } });
  const r = f.run('tick');
  assert.equal(r.code, 0, r.err);
  const ss = f.state().seats['seat-a'];
  assert.equal(ss.failures, 1);
  assert.ok(ss.nextRetryAt);
  assert.match(f.state().lastRecovery.text, /Failed: seat-a: not listed/);
});

test('with no recorded id the tick resumes the conversation found by name, or launches nothing (A9)', () => {
  const ID_T = '33333333-3333-4333-8333-333333333333';
  const f = fixture();
  f.run('add', 'seat-a', '/w/a');
  f.run('add', 'seat-b', '/w/b');
  f.transcript('/w/a', ID_T, 'seat-a');
  f.transcript('/w/b', ID_A, 'something-else');
  const r = f.run('tick', '--dry-run');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, new RegExp(`seat-a: resume[\\s\\S]*--resume ${ID_T} --name seat-a`));
  assert.match(r.out, /seat-b: no-conversation/);
  assert.doesNotMatch(r.out, /--resume seat-/);
});

test('a second keeper command waits for the lock', () => {
  const f = fixture();
  f.run('add', 'seat-a', '/w/a');
  fs.writeFileSync(path.join(f.env.WIP_SESSION_KEEPER_HOME, 'keeper.lock'), `${process.pid}\n`);
  const r = f.run('tick');
  assert.equal(r.code, 75);
  assert.match(r.err, /another keeper command is running/);
  assert.equal(f.run('add', 'seat-b', '/w/b').code, 75);
  // A lock left by a process that is gone is taken.
  fs.writeFileSync(path.join(f.env.WIP_SESSION_KEEPER_HOME, 'keeper.lock'), '999999\n');
  assert.equal(f.run('add', 'seat-b', '/w/b').code, 0);
});

test('review PR4 B1: the lock is held for the whole real tick; a writer mid-tick gets 75', async () => {
  const f = fixture({ panesAfter: 'seat-a\t900\t0\n' });
  f.run('add', 'seat-a', '/w/a');
  f.setConfig({ enabled: true });
  f.setState({ seats: { 'seat-a': { sessionId: ID_A } } });
  const env = { ...f.env, WIP_SESSION_KEEPER_CONFIRM_MS: '2500', WIP_SESSION_KEEPER_POLL_MS: '100' };
  const child = spawn(process.execPath, [CLI, 'tick'], { env, stdio: 'ignore' });
  const done = new Promise((resolve) => child.on('exit', resolve));
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(fs.existsSync(path.join(f.env.WIP_SESSION_KEEPER_HOME, 'keeper.lock')), true);
  assert.equal(f.run('add', 'seat-b', '/w/b').code, 75);
  assert.equal(await done, 0);
  assert.equal(fs.existsSync(path.join(f.env.WIP_SESSION_KEEPER_HOME, 'keeper.lock')), false);
  assert.equal(f.run('add', 'seat-b', '/w/b').code, 0);
});

test('an error inside a locked command still releases the lock', () => {
  const f = fixture();
  f.run('add', 'seat-a', '/w/a');
  assert.equal(f.run('retry', 'nobody').code, 1);
  assert.equal(fs.existsSync(path.join(f.env.WIP_SESSION_KEEPER_HOME, 'keeper.lock')), false);
});

test('the door steps aside when the Claude app serves the folder (A7)', () => {
  const f = fixture({ panesAfter: 'the-door\t901\t0\n', screen: 'Error: This folder is already served by the Claude app on this device. Turn Remote Control off for it there first.\nwsk-door-exit:69\n' });
  f.run('status');
  fs.mkdirSync(f.env.WIP_SESSION_KEEPER_HOME, { recursive: true });
  fs.writeFileSync(path.join(f.env.WIP_SESSION_KEEPER_HOME, 'config.json'), JSON.stringify({ enabled: true, door: { enabled: true, name: 'the-door', dir: '/w', spawn: 'same-dir' }, crew: [] }));
  const r = f.run('tick');
  assert.equal(r.code, 0, r.err);
  assert.equal(f.state().door.servedByApp, true);
  assert.match(f.log(), /the Claude app serves \/w/);
  assert.match(f.run('status').out, /door: served-by-app/);
});

test('tick --dry-run prints the resume command and launches nothing', () => {
  const f = fixture();
  f.run('add', 'seat-a', '/w/a');
  const r = f.run('tick', '--dry-run');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /The keeper is off/);
  assert.match(r.out, /seat-a: no-conversation/);
  f.setState({ seats: { 'seat-a': { sessionId: ID_A } } });
  const r2 = f.run('tick', '--dry-run');
  assert.match(r2.out, new RegExp(`tmux -L wip-session-keeper new-session -d -s seat-a -c /w/a -e LANG=en_US.UTF-8 /bin/zsh -lic 'claude --resume ${ID_A} --name seat-a --remote-control seat-a'`));
  assert.doesNotMatch(f.calls(), /new-session/);
});

test('tick --dry-run with failing discovery says it would launch nothing', () => {
  const f = fixture({ agentsExit: '3' });
  f.run('add', 'seat-a', '/w/a');
  const r = f.run('tick', '--dry-run', '--json');
  assert.equal(r.code, 0, r.err);
  const plan = JSON.parse(r.out);
  assert.equal(plan.trusted, false);
  assert.match(plan.reason, /exited 3/);
  assert.equal(plan.seats[0].action, 'none');
});

test('import adds running CLI sessions with their ids and skips the Desktop app', () => {
  const f = fixture({
    sessions: [
      { name: 'seat-a', sessionId: ID_A, cwd: '/w/a', pid: 10, kind: 'interactive', status: 'idle' },
      { name: 'desk', sessionId: 'd', cwd: '/w', pid: 11, kind: 'interactive', status: 'idle' },
    ],
    ps: [
      `10 1 claude --resume ${ID_A} --remote-control seat-a`,
      '11 1 /Apps/x/claude.app/Contents/MacOS/claude --input-format stream-json',
    ].join('\n'),
  });
  const dry = f.run('import', '--dry-run');
  assert.equal(dry.code, 0, dry.err);
  assert.match(dry.out, /would add seat-a/);
  assert.match(dry.out, /skipped desk: Desktop app session/);
  assert.equal(fs.existsSync(path.join(f.env.WIP_SESSION_KEEPER_HOME, 'config.json')), false);

  const r = f.run('import');
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(f.config().crew, [{ name: 'seat-a', dir: '/w/a', paused: false }]);
  assert.equal(f.state().seats['seat-a'].sessionId, ID_A);

  const s = f.run('status');
  assert.match(s.out, /seat-a: running outside tmux, idle/);
  assert.match(s.out, /running, not on the list: desk/);
});

test('import refuses when discovery is untrusted', () => {
  const f = fixture({ sessions: [], ps: '10 1 claude --name seat-a' });
  const r = f.run('import');
  assert.equal(r.code, 1);
  assert.match(r.err, /discovery untrusted/);
});

test('retry clears needs-attention for a listed seat', () => {
  const f = fixture();
  f.run('add', 'seat-a', '/w/a');
  fs.writeFileSync(path.join(f.env.WIP_SESSION_KEEPER_HOME, 'state.json'), JSON.stringify({
    seats: { 'seat-a': { sessionId: ID_A, failures: 3, needsAttention: true } }, keeper: {}, lastRecovery: null,
  }));
  assert.match(f.run('tick', '--dry-run').out, /seat-a: needs-attention/);
  assert.equal(f.run('retry', 'seat-a').code, 0);
  assert.equal(f.state().seats['seat-a'].needsAttention, false);
  assert.match(f.run('tick', '--dry-run').out, new RegExp(`seat-a: resume\\b[\\s\\S]*--resume ${ID_A}`));
  assert.equal(f.run('retry', 'nobody').code, 1);
});

test('open asks Terminal to attach to the exact tmux session', () => {
  const f = fixture();
  const r = f.run('open', 'seat-a');
  assert.equal(r.code, 0, r.err);
  assert.match(f.calls(), /osascript -e tell application "Terminal" to do script "tmux -L wip-session-keeper attach -t =seat-a"/);
  assert.equal(f.run('open', 'bad"name').code, 2);
});

test('loadConfig refuses a door that shares a seat name', () => {
  const f = fixture();
  f.run('add', 'seat-a', '/w/a');
  const cfgFile = path.join(f.env.WIP_SESSION_KEEPER_HOME, 'config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
  cfg.door = { enabled: true, name: 'seat-a', dir: '/w', spawn: 'same-dir' };
  fs.writeFileSync(cfgFile, JSON.stringify(cfg));
  const r = f.run('status');
  assert.equal(r.code, 1);
  assert.match(r.err, /share one tmux session/);
});

test('A10: seats never inherit the caller session identity, and tmux is always the keeper server', () => {
  const f = fixture({ agentsAfter: [{ name: 'seat-a', sessionId: ID_A, cwd: '/w/a', pid: 700, kind: 'interactive', status: 'idle' }] });
  f.run('add', 'seat-a', '/w/a');
  f.setConfig({ enabled: true });
  f.setState({ seats: { 'seat-a': { sessionId: ID_A } } });
  const caller = {
    ...f.env,
    CLAUDECODE: '1', CLAUDE_PID: '4242', CLAUDE_CODE_SESSION_ID: 'outer-session',
    CLAUDE_CODE_MESSAGING_SOCKET: '/tmp/outer.sock', CLAUDE_CODE_MESSAGING_TOKEN: 'outer-token',
    CLAUDE_CONFIG_DIR: path.join(f.dir, '.claude'), TMUX: '/tmp/tmux-501/default,1,0', TMUX_PANE: '%3',
    AI_AGENT: 'claude-code_agent', GIT_EDITOR: 'true', TERM_PROGRAM: 'Apple_Terminal',
  };
  const r = spawnSync(process.execPath, [CLI, 'tick'], { env: caller, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(f.calls(), /new-session/);
  const seen = f.envlog();
  assert.doesNotMatch(seen, /CLAUDE_CODE_MESSAGING_TOKEN|CLAUDE_CODE_MESSAGING_SOCKET|CLAUDE_CODE_SESSION_ID|CLAUDE_PID|CLAUDECODE|^TMUX|^AI_AGENT|^GIT_EDITOR|^TERM_PROGRAM/m);
  assert.match(seen, /^CLAUDE_CONFIG_DIR=/m);
  assert.ok(f.sockets().length > 0);
  assert.deepEqual([...new Set(f.sockets())], ['wip-session-keeper']);
});

test('PR4 round 2 (1): a dry run writes nothing, not even the title cache', () => {
  const f = fixture();
  f.run('add', 'seat-a', '/w/a');
  f.transcript('/w/a', '44444444-4444-4444-8444-444444444444', 'seat-a');
  const before = fs.readdirSync(f.env.WIP_SESSION_KEEPER_HOME).sort();
  const r = f.run('tick', '--dry-run');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /seat-a: resume/);
  assert.deepEqual(fs.readdirSync(f.env.WIP_SESSION_KEEPER_HOME).sort(), before);
});

test('on: preflight under the LaunchAgent environment, then the plist is written and loaded', () => {
  const f = fixture();
  f.run('add', 'seat-a', '/w/a');
  const r = f.run('on');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /preflight: ok/);
  const plistFile = path.join(f.env.WIP_SESSION_KEEPER_AGENTS_DIR, 'computer.wip.session-keeper.test.plist');
  const plist = fs.readFileSync(plistFile, 'utf8');
  assert.match(plist, /<key>Label<\/key>\s*<string>computer\.wip\.session-keeper\.test<\/string>/);
  assert.match(plist, /<key>AbandonProcessGroup<\/key>\s*<true\/>/);
  assert.match(plist, /<key>RunAtLoad<\/key>\s*<true\/>/);
  assert.match(plist, /<key>StartInterval<\/key>\s*<integer>120<\/integer>/);
  assert.match(plist, /<string>[^<]*cli\.mjs<\/string>\s*<string>tick<\/string>/);
  assert.match(plist, new RegExp(`<key>PATH</key>\\s*<string>${bin}:`));
  assert.match(plist, new RegExp(`<key>WIP_SESSION_KEEPER_HOME</key>\\s*<string>${f.env.WIP_SESSION_KEEPER_HOME}</string>`));
  assert.doesNotMatch(plist, /CLAUDE_CODE|CLAUDECODE/);
  assert.equal(f.config().enabled, true);
  assert.match(f.calls(), /launchctl enable gui\/\d+\/computer\.wip\.session-keeper\.test/);
  assert.match(f.calls(), /launchctl bootstrap gui\/\d+ .*computer\.wip\.session-keeper\.test\.plist/);
  assert.match(f.run('status').out, /LaunchAgent computer\.wip\.session-keeper\.test: loaded/);
});

test('off: disabled, unloaded, keeper off; the plist stays and nothing is stopped', () => {
  const f = fixture();
  f.run('add', 'seat-a', '/w/a');
  assert.equal(f.run('on').code, 0);
  const r = f.run('off');
  assert.equal(r.code, 0, r.err);
  assert.equal(f.config().enabled, false);
  assert.match(f.calls(), /launchctl disable gui\/\d+\/computer\.wip\.session-keeper\.test/);
  assert.match(f.calls(), /launchctl bootout gui\/\d+\/computer\.wip\.session-keeper\.test/);
  assert.ok(fs.existsSync(path.join(f.env.WIP_SESSION_KEEPER_AGENTS_DIR, 'computer.wip.session-keeper.test.plist')));
  assert.doesNotMatch(f.calls(), /kill-session|kill-server|send-keys/);
  assert.match(f.run('status').out, /LaunchAgent computer\.wip\.session-keeper\.test: not loaded/);
});

test('on: the door gets its own settings file with only defaultMode copied (A1)', () => {
  const f = fixture();
  fs.mkdirSync(path.join(f.dir, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(f.dir, '.claude', 'settings.json'), JSON.stringify({ permissions: { defaultMode: 'auto', allow: ['Bash(ls)'] }, hooks: {} }));
  f.run('status');
  fs.mkdirSync(f.env.WIP_SESSION_KEEPER_HOME, { recursive: true });
  fs.writeFileSync(path.join(f.env.WIP_SESSION_KEEPER_HOME, 'config.json'), JSON.stringify({ door: { enabled: true, name: 'the-door', dir: '/w', spawn: 'same-dir' }, crew: [] }));
  const r = f.run('on');
  assert.equal(r.code, 0, r.err);
  const doorFile = path.join(f.env.WIP_SESSION_KEEPER_HOME, 'door-settings.json');
  assert.deepEqual(JSON.parse(fs.readFileSync(doorFile, 'utf8')), { permissions: { defaultMode: 'auto' } });
  assert.equal(f.config().door.settings, doorFile);
  const plan = JSON.parse(f.run('tick', '--dry-run', '--json').out);
  assert.match(plan.door.command, new RegExp(`--settings ${doorFile.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
});

test('on refuses and loads nothing when claude is not on PATH', () => {
  const f = fixture();
  f.run('add', 'seat-a', '/w/a');
  const r = spawnSync(process.execPath, [CLI, 'on'], { env: { ...f.env, PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin` }, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /claude is not on PATH/);
  assert.equal(fs.existsSync(path.join(f.env.WIP_SESSION_KEEPER_AGENTS_DIR, 'computer.wip.session-keeper.test.plist')), false);
  assert.equal(f.config().enabled, false);
});

test('PR7 (1): on refuses when discovery is untrusted under the LaunchAgent env, unless --force', () => {
  const f = fixture();
  f.run('add', 'seat-a', '/w/a');
  // A claude whose agents list never parses, found first on PATH.
  const brokenBin = path.join(f.dir, 'broken-bin');
  fs.mkdirSync(brokenBin);
  fs.writeFileSync(path.join(brokenBin, 'claude'), '#!/bin/sh\necho "not json"\n');
  fs.chmodSync(path.join(brokenBin, 'claude'), 0o755);
  const env = { ...f.env, PATH: `${brokenBin}:${f.env.PATH}` };
  const r = spawnSync(process.execPath, [CLI, 'on'], { env, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /discovery is untrusted.*did not parse/);
  assert.equal(f.config().enabled, false);
  assert.equal(fs.existsSync(path.join(f.env.WIP_SESSION_KEEPER_AGENTS_DIR, 'computer.wip.session-keeper.test.plist')), false);
  const forced = spawnSync(process.execPath, [CLI, 'on', '--force'], { env, encoding: 'utf8' });
  assert.equal(forced.status, 0, forced.stderr);
  assert.match(forced.stdout, /loaded anyway with --force/);
});

test('PR7 (2): on leaves an unchanged door settings file alone', () => {
  const f = fixture();
  fs.mkdirSync(path.join(f.dir, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(f.dir, '.claude', 'settings.json'), JSON.stringify({ permissions: { defaultMode: 'auto' } }));
  f.run('status');
  fs.mkdirSync(f.env.WIP_SESSION_KEEPER_HOME, { recursive: true });
  fs.writeFileSync(path.join(f.env.WIP_SESSION_KEEPER_HOME, 'config.json'), JSON.stringify({ door: { enabled: true, name: 'the-door', dir: '/w', spawn: 'same-dir' }, crew: [] }));
  assert.equal(f.run('on').code, 0);
  const doorFile = path.join(f.env.WIP_SESSION_KEEPER_HOME, 'door-settings.json');
  const old = new Date('2026-01-01T00:00:00Z');
  fs.utimesSync(doorFile, old, old);
  const ino = fs.statSync(doorFile).ino;
  assert.equal(f.run('on').code, 0);
  assert.equal(fs.statSync(doorFile).ino, ino);
  assert.equal(fs.statSync(doorFile).mtimeMs, old.getTime());
});

test('PR7 (3): the LaunchAgent is loaded only after the lock is released', () => {
  const f = fixture();
  f.run('add', 'seat-a', '/w/a');
  // This launchctl records whether the keeper lock exists when bootstrap runs.
  const lcBin = path.join(f.dir, 'lc-bin');
  fs.mkdirSync(lcBin);
  fs.writeFileSync(path.join(lcBin, 'launchctl'), `#!/bin/sh\nif [ "$1" = bootstrap ]; then [ -f "${path.join(f.env.WIP_SESSION_KEEPER_HOME, 'keeper.lock')}" ] && echo locked >> "${path.join(f.dir, 'lc.txt')}" || echo free >> "${path.join(f.dir, 'lc.txt')}"; fi\n[ "$1" = print ] && exit 113\nexit 0\n`);
  fs.chmodSync(path.join(lcBin, 'launchctl'), 0o755);
  const r = spawnSync(process.execPath, [CLI, 'on'], { env: { ...f.env, PATH: `${lcBin}:${f.env.PATH}` }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(path.join(f.dir, 'lc.txt'), 'utf8').trim(), 'free');
});
