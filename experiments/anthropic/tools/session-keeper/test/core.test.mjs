import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  acquireLock, runTick, doorBackoffMinutes, cleanEnv, DOOR_READY_RE,
  classifyCommand, parseProcesses, parsePanes, paneHasClaude, discover, seatStatus,
  planTick, recordLaunchResult, planImport, seatLaunch, doorLaunch, isValidName,
  DEFAULT_CONFIG, MAX_FAILURES, addSeat, applyRecord, loadConfig, classifyPane, lastTitle, findConversation, summaryText,
} from '../core.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '22222222-2222-4222-8222-222222222222';

function config(extra = {}) {
  return { ...structuredClone(DEFAULT_CONFIG), enabled: true, ...extra };
}

function fakeAdapter({ sessions = [], ps = '', panes = '', agentsFail = null, tmuxMissing = false } = {}) {
  return {
    agents: () => (agentsFail ? { ok: false, reason: agentsFail } : { ok: true, sessions }),
    processes: () => ({ ok: true, processes: parseProcesses(ps) }),
    tmux: () => (tmuxMissing ? { ok: true, available: false, panes: [] } : { ok: true, available: true, panes: parsePanes(panes) }),
  };
}

test('classifyCommand tells sessions, subcommands, the door and the Desktop engine apart', () => {
  const s = classifyCommand(`claude --resume ${ID_A} --name seat-a --remote-control seat-a`);
  assert.equal(s.claude, true);
  assert.equal(s.session, true);
  assert.equal(s.resume, ID_A);
  assert.equal(s.name, 'seat-a');
  assert.equal(s.remoteControl, 'seat-a');

  assert.equal(classifyCommand('claude agents --json').session, false);
  assert.equal(classifyCommand('/opt/bin/claude daemon run').session, false);

  const door = classifyCommand('claude remote-control --name door-1 --spawn same-dir');
  assert.equal(door.server, true);
  assert.equal(door.name, 'door-1');

  const desk = classifyCommand('/Applications/Support Dir/claude-code/2.1.0/abc/claude.app/Contents/MacOS/claude --output-format stream-json --input-format stream-json');
  assert.equal(desk.claude, true);
  assert.equal(desk.desktop, true);

  assert.equal(classifyCommand('/bin/zsh -lc claude-notes').claude, false);
  assert.equal(classifyCommand('vim claude.md').claude, false);
});

test('isValidName rejects names tmux would rewrite', () => {
  assert.equal(isValidName('host--repo--partner'), true);
  assert.equal(isValidName('has.dot'), false);
  assert.equal(isValidName('has:colon'), false);
  assert.equal(isValidName("quote'"), false);
  assert.equal(isValidName(''), false);
});

test('paneHasClaude walks from a claude process up to the pane shell', () => {
  const procs = parseProcesses([
    '100 1 tmux',
    '200 100 /bin/zsh -lc claude',
    `300 200 claude --resume ${ID_A}`,
    '400 1 /bin/zsh',
  ].join('\n'));
  assert.equal(paneHasClaude({ session: 'a', panePid: 200 }, procs), true);
  assert.equal(paneHasClaude({ session: 'b', panePid: 400 }, procs), false);
});

test('discovery is untrusted when claude agents fails (B2)', () => {
  const disc = discover(fakeAdapter({ agentsFail: 'claude agents --json exited 1: boom' }));
  assert.equal(disc.ok, false);
  assert.match(disc.reason, /boom/);
});

test('discovery is untrusted when agents lists nothing but claude sessions run (B2)', () => {
  const disc = discover(fakeAdapter({ sessions: [], ps: '500 1 claude --name seat-a' }));
  assert.equal(disc.ok, false);
  assert.match(disc.reason, /no sessions while 1/);
  // A resume stalled on a prompt isn't listed yet; ps still accounts for it.
  assert.equal(discover(fakeAdapter({ sessions: [], ps: `501 1 claude --resume ${ID_A} --name seat-a` })).ok, true);
});

test('discovery with no sessions and no claude processes is trusted', () => {
  const disc = discover(fakeAdapter({ ps: '1 0 launchd\n500 1 claude agents --json' }));
  assert.equal(disc.ok, true);
});

test('an untrusted discovery plans nothing for any seat (B2)', () => {
  const cfg = config({ crew: [{ name: 'seat-a', dir: '/w/a', paused: false }] });
  const disc = discover(fakeAdapter({ agentsFail: 'down' }));
  const plan = planTick({ config: cfg, state: { seats: {}, keeper: {} }, disc });
  assert.equal(plan.trusted, false);
  assert.deepEqual(plan.seats.map((s) => s.action), ['none']);
  assert.equal(plan.door.action, 'none');
});

test('a renamed seat is still running and is never resumed again (B2)', () => {
  const cfg = config({ crew: [{ name: 'seat-a', dir: '/w/a', paused: false }] });
  const state = { seats: { 'seat-a': { sessionId: ID_A } }, keeper: {} };
  const disc = discover(fakeAdapter({
    sessions: [{ name: 'seat-a-new', sessionId: ID_A, cwd: '/w/a', pid: 500, kind: 'interactive', status: 'idle' }],
    ps: `500 1 claude --resume ${ID_A} --name seat-a-new`,
  }));
  const plan = planTick({ config: cfg, state, disc });
  assert.equal(plan.seats[0].action, 'renamed');
  assert.equal(plan.seats[0].command, undefined);
  assert.match(plan.seats[0].detail, /seat-a-new/);
});

test('a seat whose sessionId shows only in ps counts as running', () => {
  const cfg = config({ crew: [{ name: 'seat-a', dir: '/w/a', paused: false }] });
  const state = { seats: { 'seat-a': { sessionId: ID_A } }, keeper: {} };
  const disc = discover(fakeAdapter({
    sessions: [{ name: 'other', sessionId: ID_B, cwd: '/w/o', pid: 600 }],
    ps: `500 1 claude --resume ${ID_A}\n600 1 claude --name other`,
  }));
  const st = seatStatus(cfg.crew[0], state.seats['seat-a'], disc);
  assert.equal(st.running, true);
});

test('a missing seat with a recorded id is resumed by id, in tmux, through a login shell', () => {
  const cfg = config({ crew: [{ name: 'seat-a', dir: '/w/a b', paused: false }] });
  const state = { seats: { 'seat-a': { sessionId: ID_A } }, keeper: {} };
  const disc = discover(fakeAdapter({ sessions: [] }));
  const plan = planTick({ config: cfg, state, disc });
  const seat = plan.seats[0];
  assert.equal(seat.action, 'resume');
  assert.deepEqual(seat.argv.slice(0, 9), ['tmux', '-L', 'wip-session-keeper', 'new-session', '-d', '-s', 'seat-a', '-c', '/w/a b']);
  assert.deepEqual(seat.argv.slice(9, 13), ['-e', 'LANG=en_US.UTF-8', '/bin/zsh', '-lic']);
  assert.equal(seat.argv[13], `claude --resume ${ID_A} --name seat-a --remote-control seat-a`);
  assert.match(seat.command, /'\/w\/a b'/);
});

test('with no recorded id the conversation is found by name and resumed by id, never fresh (B1, A9)', () => {
  const cfg = config({ crew: [{ name: 'seat-a', dir: '/w/a', paused: false }] });
  const calls = [];
  const lookup = (name, dir) => { calls.push([name, dir]); return { ok: true, sessionId: ID_B }; };
  const plan = planTick({ config: cfg, state: { seats: {}, keeper: {} }, disc: discover(fakeAdapter()), lookup });
  assert.deepEqual(calls, [['seat-a', '/w/a']]);
  assert.equal(plan.seats[0].action, 'resume');
  assert.equal(plan.seats[0].foundByName, true);
  assert.match(plan.seats[0].argv.at(-1), new RegExp(`^claude --resume ${ID_B} --name seat-a`));
});

test('no conversation by that name, or a failed lookup, launches nothing (A9)', () => {
  const cfg = config({ crew: [{ name: 'seat-a', dir: '/w/a', paused: false }] });
  const none = planTick({ config: cfg, state: { seats: {}, keeper: {} }, disc: discover(fakeAdapter()), lookup: () => ({ ok: true, sessionId: null }) });
  assert.equal(none.seats[0].action, 'no-conversation');
  assert.equal(none.seats[0].argv, undefined);
  const bad = planTick({ config: cfg, state: { seats: {}, keeper: {} }, disc: discover(fakeAdapter()), lookup: () => ({ ok: false, reason: 'unfamiliar transcript name x' }) });
  assert.equal(bad.seats[0].action, 'lookup-failed');
  assert.equal(bad.seats[0].argv, undefined);
  const noLookup = planTick({ config: cfg, state: { seats: {}, keeper: {} }, disc: discover(fakeAdapter()) });
  assert.equal(noLookup.seats[0].action, 'lookup-failed');
});

test('a conversation found by name that is already running is not resumed (A9)', () => {
  const cfg = config({ crew: [{ name: 'seat-a', dir: '/w/a', paused: false }, { name: 'seat-b', dir: '/w/b', paused: false }] });
  const disc = discover(fakeAdapter({ sessions: [{ pid: 9, name: 'other', sessionId: ID_A, kind: 'interactive' }], ps: `9 1 claude --resume ${ID_A} --name other` }));
  const plan = planTick({ config: cfg, state: { seats: {}, keeper: {} }, disc, lookup: (name) => ({ ok: true, sessionId: name === 'seat-a' ? ID_A : ID_B }) });
  assert.equal(plan.seats[0].action, 'duplicate-id');
  assert.equal(plan.seats[1].action, 'resume');
});

test('only a seat added as new starts fresh, and only until it has a sessionId', () => {
  const seat = { name: 'seat-n', dir: '/w/n', paused: false, new: true };
  assert.equal(seatLaunch(config(), seat, {}).mode, 'fresh');
  assert.equal(seatLaunch(config(), seat, { sessionId: ID_A }).mode, 'resume');
});

test('backoff then needs-attention; the plan never turns a failure into a fresh start (B1)', () => {
  const t0 = new Date('2026-12-05T00:00:00Z');
  let ss = { sessionId: ID_A };
  ss = recordLaunchResult(ss, { ok: false, now: t0 });
  assert.equal(ss.failures, 1);
  assert.equal(ss.nextRetryAt, '2026-12-05T00:02:00.000Z');
  ss = recordLaunchResult(ss, { ok: false, now: t0 });
  assert.equal(ss.nextRetryAt, '2026-12-05T00:04:00.000Z');
  ss = recordLaunchResult(ss, { ok: false, now: t0 });
  assert.equal(ss.failures, MAX_FAILURES);
  assert.equal(ss.needsAttention, true);
  assert.equal(ss.sessionId, ID_A);

  const cfg = config({ crew: [{ name: 'seat-a', dir: '/w/a', paused: false }] });
  const disc = discover(fakeAdapter());
  const plan = planTick({ config: cfg, state: { seats: { 'seat-a': ss }, keeper: {} }, disc, now: t0 });
  assert.equal(plan.seats[0].action, 'needs-attention');

  const mid = recordLaunchResult({ sessionId: ID_A }, { ok: false, now: t0 });
  const during = planTick({ config: cfg, state: { seats: { 'seat-a': mid }, keeper: {} }, disc, now: new Date('2026-12-05T00:01:00Z') });
  assert.equal(during.seats[0].action, 'backoff');
  const after = planTick({ config: cfg, state: { seats: { 'seat-a': mid }, keeper: {} }, disc, now: new Date('2026-12-05T00:03:00Z') });
  assert.equal(after.seats[0].action, 'resume');
});

test('a success clears the failure count', () => {
  const ss = recordLaunchResult({ sessionId: ID_A, failures: 2, nextRetryAt: 'x' }, { ok: true, sessionId: ID_B });
  assert.equal(ss.failures, 0);
  assert.equal(ss.nextRetryAt, null);
  assert.equal(ss.sessionId, ID_B);
});

test('paused seats and stale panes are left alone', () => {
  const cfg = config({
    crew: [
      { name: 'seat-p', dir: '/w/p', paused: true },
      { name: 'seat-s', dir: '/w/s', paused: false },
    ],
  });
  const disc = discover(fakeAdapter({ panes: 'seat-s\t900\t0', ps: '900 1 /bin/zsh' }));
  const plan = planTick({ config: cfg, state: { seats: {}, keeper: {} }, disc });
  assert.deepEqual(plan.seats.map((s) => s.action), ['paused', 'stale-pane']);
  assert.ok(plan.seats.every((s) => !s.command));
});

test('running seats are recorded, and where they run is reported', () => {
  const cfg = config({ crew: [{ name: 'seat-a', dir: '/w/a', paused: false }, { name: 'seat-b', dir: '/w/b', paused: false }] });
  const disc = discover(fakeAdapter({
    sessions: [
      { name: 'seat-a', sessionId: ID_A, cwd: '/w/a', pid: 300, status: 'busy' },
      { name: 'seat-b', sessionId: ID_B, cwd: '/w/b', pid: 700, status: 'idle' },
    ],
    ps: ['100 1 tmux', '200 100 /bin/zsh -lc claude', `300 200 claude --resume ${ID_A}`, '700 1 claude --name seat-b'].join('\n'),
    panes: 'seat-a\t200\t0',
  }));
  const plan = planTick({ config: cfg, state: { seats: {}, keeper: {} }, disc });
  assert.deepEqual(plan.seats.map((s) => [s.action, s.where]), [['running', 'tmux'], ['running', 'elsewhere']]);
  assert.deepEqual(plan.record['seat-a'], { sessionId: ID_A, cwd: '/w/a' });
});

test('door: start when missing, running when its server is up', () => {
  const cfg = config({ door: { enabled: true, name: 'the-door', dir: '/w', spawn: 'same-dir', settings: '/cfg/door.json' } });
  const off = planTick({ config: cfg, state: { seats: {}, keeper: {} }, disc: discover(fakeAdapter()) });
  assert.equal(off.door.action, 'start');
  assert.match(off.door.argv.at(-1), /^claude remote-control --name the-door --spawn same-dir --no-create-session-in-dir --settings \/cfg\/door\.json; echo "wsk-door-exit:\$\?"; sleep 20$/);

  const on = planTick({ config: cfg, state: { seats: {}, keeper: {} }, disc: discover(fakeAdapter({ ps: '800 1 claude remote-control --name the-door' })) });
  assert.equal(on.door.action, 'running');

  assert.equal(doorLaunch(cfg).argv[6], 'the-door');
  const disabled = planTick({ config: config(), state: { seats: {}, keeper: {} }, disc: discover(fakeAdapter()) });
  assert.equal(disabled.door.action, 'disabled');
});

test('import adds named CLI sessions and skips Desktop, unnamed, listed and door sessions', () => {
  const cfg = config({ door: { enabled: true, name: 'the-door', dir: '/w', spawn: 'same-dir' } });
  addSeat(cfg, { name: 'listed', dir: '/w/l' });
  const disc = discover(fakeAdapter({
    sessions: [
      { name: 'seat-a', sessionId: ID_A, cwd: '/w/a', pid: 1, kind: 'interactive' },
      { name: 'listed', sessionId: ID_B, cwd: '/w/l', pid: 2, kind: 'interactive' },
      { name: 'desk', sessionId: 'd', cwd: '/w', pid: 3, kind: 'interactive' },
      { name: '', sessionId: 'u', cwd: '/w', pid: 4, kind: 'interactive' },
      { name: 'the-door', sessionId: 'x', cwd: '/w', pid: 5, kind: 'interactive' },
      { name: 'bg-one', sessionId: 'b', cwd: '/w', pid: 6, kind: 'background' },
    ],
    ps: [
      `1 0 claude --resume ${ID_A}`,
      `2 0 claude --resume ${ID_B}`,
      '3 0 /Apps/x/claude.app/Contents/MacOS/claude --input-format stream-json',
      '4 0 claude',
      '5 0 claude --name the-door',
      '6 0 claude --bg',
    ].join('\n'),
  }));
  const { add, skip } = planImport(cfg, disc);
  assert.deepEqual(add, [{ name: 'seat-a', dir: '/w/a', sessionId: ID_A }]);
  assert.deepEqual(skip.map((s) => s.why).sort(), ['Desktop app session', 'already on the list', 'kind background', 'no name', 'the door'].sort());
});

// ---------------------------------------------------------------- review round 1

test('two seats holding one sessionId: only the first resumes it (review B1)', () => {
  const cfg = config({ crew: [{ name: 'seat-a', dir: '/w/a', paused: false }, { name: 'seat-b', dir: '/w/b', paused: false }] });
  const state = { seats: { 'seat-a': { sessionId: ID_A }, 'seat-b': { sessionId: ID_A } }, keeper: {} };
  const plan = planTick({ config: cfg, state, disc: discover(fakeAdapter()) });
  assert.equal(plan.seats[0].action, 'resume');
  assert.equal(plan.seats[1].action, 'duplicate-id');
  assert.match(plan.seats[1].detail, /seat-a/);
  assert.equal(plan.seats[1].command, undefined);
});

test('a seat whose recorded id is running under any process is never resumed (review B1)', () => {
  const cfg = config({ crew: [{ name: 'seat-a', dir: '/w/a', paused: false }] });
  const state = { seats: { 'seat-a': { sessionId: ID_A } }, keeper: {} };
  // agents lists an unrelated session; ps shows the conversation under a flag form.
  const disc = discover(fakeAdapter({
    sessions: [{ name: 'other', sessionId: ID_B, cwd: '/w/o', pid: 600 }],
    ps: `600 1 claude --name other\n700 1 claude --resume=${ID_A}`,
  }));
  const plan = planTick({ config: cfg, state, disc });
  assert.notEqual(plan.seats[0].action, 'resume');
  assert.equal(plan.seats[0].command, undefined);
});

test('a rename onto another listed seat moves the id; the old seat stops resuming it (review B1)', () => {
  const cfg = config({ crew: [{ name: 'seat-a', dir: '/w/a', paused: false }, { name: 'seat-b', dir: '/w/b', paused: false }] });
  const state = { seats: { 'seat-a': { sessionId: ID_A } }, keeper: {} };
  const running = discover(fakeAdapter({
    sessions: [{ name: 'seat-b', sessionId: ID_A, cwd: '/w/b', pid: 500 }],
    ps: `500 1 claude --resume ${ID_A} --name seat-b`,
  }));
  const plan = planTick({ config: cfg, state, disc: running });
  assert.deepEqual(plan.seats.map((s) => s.action), ['renamed', 'running']);
  assert.deepEqual(Object.keys(plan.record), ['seat-b']);
  applyRecord(state, plan.record);
  assert.equal(state.seats['seat-a'].sessionId, null);
  assert.equal(state.seats['seat-a'].movedTo, 'seat-b');
  assert.equal(state.seats['seat-b'].sessionId, ID_A);

  // Later the conversation stops: only seat-b resumes it; seat-a waits for a person.
  const later = planTick({ config: cfg, state, disc: discover(fakeAdapter()) });
  assert.equal(later.seats[0].action, 'moved');
  assert.equal(later.seats[1].action, 'resume');
  assert.match(later.seats[1].command, new RegExp(ID_A));
});

test('import skips a conversation already recorded for a seat (review B1)', () => {
  const cfg = config();
  addSeat(cfg, { name: 'seat-a', dir: '/w/a' });
  const state = { seats: { 'seat-a': { sessionId: ID_A } } };
  const disc = discover(fakeAdapter({
    sessions: [{ name: 'seat-a2', sessionId: ID_A, cwd: '/w/a', pid: 1, kind: 'interactive' }],
    ps: `1 0 claude --resume ${ID_A} --name seat-a2`,
  }));
  const { add, skip } = planImport(cfg, disc, state);
  assert.deepEqual(add, []);
  assert.match(skip[0].why, /already recorded for seat-a/);
});

test('an unlisted claude session with no identifying flags makes discovery untrusted (review B2)', () => {
  const disc = discover(fakeAdapter({
    sessions: [{ name: 'other', sessionId: ID_B, cwd: '/w/o', pid: 600 }],
    ps: '600 1 claude --name other\n700 1 claude -c',
  }));
  assert.equal(disc.ok, false);
  assert.match(disc.reason, /pid 700/);
  const cfg = config({ crew: [{ name: 'seat-a', dir: '/w/a', paused: false }] });
  const plan = planTick({ config: cfg, state: { seats: { 'seat-a': { sessionId: ID_A } }, keeper: {} }, disc });
  assert.equal(plan.seats[0].action, 'none');
});

test('print runs, subcommands, the door server and Desktop never make discovery untrusted (review B2)', () => {
  const disc = discover(fakeAdapter({
    sessions: [{ name: 'other', sessionId: ID_B, cwd: '/w/o', pid: 600 }],
    ps: [
      '600 1 claude --name other',
      '601 1 claude -p summarize this',
      '602 1 claude --print --output-format json',
      '603 1 claude agents --json',
      '604 1 claude remote-control --name the-door',
      '605 1 /Apps/x/claude.app/Contents/MacOS/claude --input-format stream-json',
    ].join('\n'),
  }));
  assert.equal(disc.ok, true, disc.reason);
});

test('the real binary path behind the symlink is a claude process (review should-fix 4)', () => {
  const c = classifyCommand(`/opt/u/.local/share/claude/versions/2.1.337 --resume ${ID_A}`);
  assert.equal(c.claude, true);
  assert.equal(c.resume, ID_A);
  assert.equal(classifyCommand('/opt/u/.local/share/claude/versions/2.1.337 agents --json').session, false);
});

test('--flag=value forms are read (review should-fix 3)', () => {
  const c = classifyCommand(`claude --resume=${ID_A} --name=seat-a --remote-control=seat-a`);
  assert.equal(c.resume, ID_A);
  assert.equal(c.name, 'seat-a');
  assert.equal(c.remoteControl, 'seat-a');
});

test('names may not start with a dash (review should-fix 2)', () => {
  assert.equal(isValidName('-foo'), false);
  assert.equal(isValidName('_ok'), true);
});

test('a --new seat starts fresh once; after a failed first launch it is found by name (review should-fix 1)', () => {
  const seat = { name: 'seat-n', dir: '/w/n', paused: false, new: true };
  assert.equal(seatLaunch(config(), seat, {}).mode, 'fresh');
  const after = recordLaunchResult({}, { ok: false, now: new Date('2026-12-05T00:00:00Z') });
  assert.equal(after.launchedOnce, true);
  assert.equal(seatLaunch(config(), seat, after).mode, 'no-conversation');
  const cfg = config({ crew: [seat] });
  const plan = planTick({ config: cfg, state: { seats: { 'seat-n': after }, keeper: {} }, disc: discover(fakeAdapter()), lookup: () => ({ ok: true, sessionId: ID_A }) });
  assert.equal(plan.seats[0].action, 'resume');
});

test('the door may not share a seat name (review should-fix 5)', () => {
  const cfg = config({ door: { enabled: true, name: 'seat-a', dir: '/w', spawn: 'same-dir' } });
  assert.throws(() => addSeat(cfg, { name: 'seat-a', dir: '/w/a' }), /door/);
});

test('import skips sessions spawned through a remote-control server (review should-fix 6)', () => {
  const cfg = config();
  const disc = discover(fakeAdapter({
    sessions: [{ name: 'phone-1', sessionId: ID_A, cwd: '/w', pid: 801, kind: 'interactive' }],
    ps: `800 1 claude remote-control --name the-door\n801 800 claude --resume ${ID_A} --name phone-1`,
  }));
  const { add, skip } = planImport(cfg, disc);
  assert.deepEqual(add, []);
  assert.match(skip[0].why, /remote-control server/);
});

test('no launches are planned when tmux is not installed (review should-fix 7)', () => {
  const cfg = config({
    crew: [{ name: 'seat-a', dir: '/w/a', paused: false }],
    door: { enabled: true, name: 'the-door', dir: '/w', spawn: 'same-dir' },
  });
  const plan = planTick({ config: cfg, state: { seats: { 'seat-a': { sessionId: ID_A } }, keeper: {} }, disc: discover(fakeAdapter({ tmuxMissing: true })) });
  assert.equal(plan.seats[0].action, 'none');
  assert.match(plan.seats[0].detail, /tmux not installed/);
  assert.equal(plan.door.action, 'none');
});

test('review round 2 (1): only a resume id, or a name with nothing picking a conversation, identifies a process', () => {
  assert.equal(classifyCommand('claude --resume abc --name x').identified, true);
  assert.equal(classifyCommand('claude --name x').identified, true);
  assert.equal(classifyCommand('claude -c --remote-control foo').identified, false);
  assert.equal(classifyCommand('claude --continue --name foo').identified, false);
  assert.equal(classifyCommand('claude --resume --name foo').identified, false);
  assert.equal(classifyCommand('claude -r -n foo').identified, false);
  const disc = discover(fakeAdapter({ sessions: [{ pid: 1, name: 'z', sessionId: ID_B }], ps: '50 1 claude -c --remote-control foo' }));
  assert.equal(disc.ok, false);
});

test('review round 2 (2): a CLI prompt that mentions the Desktop path stays a CLI process', () => {
  const c = classifyCommand('claude --name seat-a look at /Applications/Claude.app/x/claude.app/Contents/MacOS/claude please');
  assert.equal(c.desktop, false);
  assert.equal(c.name, 'seat-a');
  const p = classifyCommand('/opt/x/claude -p see /a/claude.app/Contents/MacOS/claude --resume q');
  assert.equal(p.desktop, false);
  assert.equal(p.print, true);
});

test('review round 2 (3): an Agent SDK host is not a crew seat and never makes discovery untrusted', () => {
  const sdk = classifyCommand('claude --output-format stream-json --input-format stream-json --verbose');
  assert.equal(sdk.sdk, true);
  const disc = discover(fakeAdapter({ sessions: [{ pid: 1, name: 'z', sessionId: ID_B }], ps: '60 1 claude --input-format stream-json --output-format stream-json' }));
  assert.equal(disc.ok, true);
});

test('a conversation resumed by an SDK host or print run still counts as running', () => {
  const cfg = config({ crew: [{ name: 'seat-a', dir: '/w/a', paused: false }] });
  const disc = discover(fakeAdapter({ sessions: [{ pid: 1, name: 'z', sessionId: ID_B }], ps: `61 1 claude -p --resume ${ID_A} hello` }));
  const plan = planTick({ config: cfg, state: { seats: { 'seat-a': { sessionId: ID_A } }, keeper: {} }, disc });
  assert.notEqual(plan.seats[0].action, 'resume');
});

test('classifyPane reads trust prompts, the empty picker, the app-served door, and nothing else (A4, A7, A9)', () => {
  assert.equal(classifyPane('Quick safety check: ...\n ❯ No, exit\n   Yes, I trust this folder\n Enter to confirm · Esc to cancel').kind, 'untrusted-folder');
  assert.equal(classifyPane('Trust /x/y? [y/N]').kind, 'untrusted-folder');
  assert.equal(classifyPane('Delete it?\n ❯ Yes\n   No\n Enter to confirm · Esc to cancel').kind, 'waiting-on-prompt');
  assert.equal(classifyPane('  Resume session\n  ⌕ seat-x\n  No sessions match "seat-x".').kind, 'no-conversation');
  assert.equal(classifyPane('Error: This folder is already served by the Claude app on this device.').kind, 'served-by-app');
  assert.equal(classifyPane('❯ \n  Opus · high · 3% ctx'), null);
  assert.equal(classifyPane(null), null);
});

test('findConversation picks the newest transcript whose last title is the name, read-only (A9)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wsk-conv-'));
  try {
    const folder = path.join(root, '-w-a');
    fs.mkdirSync(folder);
    const write = (id, titles, mtime) => {
      const f = path.join(folder, `${id}.jsonl`);
      fs.writeFileSync(f, titles.map((t) => JSON.stringify({ type: 'custom-title', customTitle: t })).join('\n'));
      fs.utimesSync(f, mtime, mtime);
    };
    write(ID_A, ['seat-a'], new Date('2026-01-01'));
    write(ID_B, ['seat-a'], new Date('2026-02-01'));
    write('33333333-3333-4333-8333-333333333333', ['seat-a', 'renamed'], new Date('2026-03-01'));
    assert.deepEqual(findConversation(root, '/w/a', 'seat-a'), { ok: true, sessionId: ID_B });
    assert.deepEqual(findConversation(root, '/w/a', 'renamed'), { ok: true, sessionId: '33333333-3333-4333-8333-333333333333' });
    assert.deepEqual(findConversation(root, '/w/a', 'nobody'), { ok: true, sessionId: null });
    assert.deepEqual(findConversation(root, '/w/none', 'seat-a'), { ok: true, sessionId: null });
    fs.writeFileSync(path.join(folder, 'odd-name.jsonl'), '');
    assert.equal(findConversation(root, '/w/a', 'seat-a').ok, false);
    assert.equal(lastTitle('{"customTitle":"a \\"q\\""}'), 'a "q"');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('extraArgs go before the name, the initial prompt goes last, and only on relaunch (A6)', () => {
  const seat = { name: 'seat-a', dir: '/w/a', paused: false, extraArgs: ['--model', 'opus'], initialPrompt: 'Re-arm your watch.' };
  const l = seatLaunch(config(), seat, { sessionId: ID_A });
  assert.equal(l.argv.at(-1), `claude --resume ${ID_A} --model opus --name seat-a --remote-control seat-a 'Re-arm your watch.'`);
});

test('extraArgs may not choose the conversation, and the prompt may not hold option-like words', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsk-cfg-'));
  try {
    const p = { config: path.join(dir, 'config.json') };
    const save = (seat) => fs.writeFileSync(p.config, JSON.stringify({ crew: [{ name: 'seat-a', dir: '/w/a', ...seat }] }));
    for (const flag of ['--resume', '--continue', '-c', '--bg', '--from-pr', '--teleport', '--cloud', '--environment', '--no-session-persistence', '-w', '--worktree', '--tmux', '--name']) {
      save({ extraArgs: [flag, 'x'] });
      assert.throws(() => loadConfig(p), /is not an allowed extra option/, flag);
    }
    save({ extraArgs: ['--append-system-prompt', 'be brief --name x'] });
    assert.throws(() => loadConfig(p), /may not contain words starting with/);
    save({ extraArgs: ['--model=opus -n x'] });
    assert.throws(() => loadConfig(p), /may not contain words starting with/);
    save({ extraArgs: ['--dangerously-load-development-channels', 'server:bridge'] });
    assert.equal(loadConfig(p).crew[0].extraArgs[1], 'server:bridge');
    save({ initialPrompt: 'run with -p now' });
    assert.throws(() => loadConfig(p), /words starting with/);
    save({ extraArgs: ['--model', 'opus'], initialPrompt: 'Re-arm.' });
    assert.equal(loadConfig(p).crew[0].initialPrompt, 'Re-arm.');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('summaryText lists resumed, waiting, failed and not-started seats', () => {
  const t = summaryText({ resumed: [{ name: 'a' }, { name: 'b' }], waiting: [{ name: 'c', detail: 'trust' }], failed: [{ name: 'd', detail: 'x' }], noConversation: [] });
  assert.equal(t, 'Resumed: a, b.\nWaiting on a prompt: c: trust.\nFailed: d: x.');
});

test('review PR4 (4): prompt words in history above the bottom of the screen are not a waiting prompt', () => {
  const history = ['❯ check the trust flow', '⏺ It shows "Quick safety check" and asks [y/N] before Yes, I trust this folder.',
    'more text', 'and more', '', '❯ ', '──────', '  Opus 5.5 · high · 3% ctx', '  ⏵⏵ auto mode on'].join('\n');
  assert.equal(classifyPane(history), null);
});

test('review PR4 (1): a failed lookup is remembered, not repeated every tick, until retry', async () => {
  const cfg = config({ crew: [{ name: 'seat-a', dir: '/w/a', paused: false }] });
  const state = { seats: {}, keeper: {}, lastRecovery: null, door: {} };
  let calls = 0;
  const lookup = () => { calls++; return { ok: true, sessionId: null }; };
  const adapter = { ...fakeAdapter(), launch: () => ({ ok: true }), capturePane: () => null };
  await runTick({ config: cfg, state, adapter, lookup, sleep: async () => {}, confirmMs: 0 });
  assert.equal(calls, 1);
  assert.equal(state.seats['seat-a'].noConversation.kind, 'no-conversation');
  await runTick({ config: cfg, state, adapter, lookup, sleep: async () => {}, confirmMs: 0 });
  assert.equal(calls, 1);
  const plan = planTick({ config: cfg, state, disc: discover(fakeAdapter()), lookup });
  assert.equal(plan.seats[0].action, 'no-conversation');
  assert.match(plan.seats[0].detail, /run retry seat-a/);
});

test('review PR4 (1): an unchanged transcript is read once, then served from the cache', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wsk-cache-'));
  try {
    const folder = path.join(root, '-w-a');
    fs.mkdirSync(folder);
    const f = path.join(folder, `${ID_A}.jsonl`);
    fs.writeFileSync(f, '{"customTitle":"seat-a"}');
    const cache = {};
    assert.equal(findConversation(root, '/w/a', 'seat-a', { cache }).sessionId, ID_A);
    assert.equal(cache[f].title, 'seat-a');
    cache[f].title = 'from-cache';
    assert.equal(findConversation(root, '/w/a', 'from-cache', { cache }).sessionId, ID_A);
    fs.appendFileSync(f, '\n{"customTitle":"renamed"}');
    assert.equal(findConversation(root, '/w/a', 'renamed', { cache }).sessionId, ID_A);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('review PR4 (5): the door backs off while the app serves its folder', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 9].map(doorBackoffMinutes), [5, 10, 20, 40, 60, 60]);
  const cfg = config({ door: { enabled: true, name: 'the-door', dir: '/w', spawn: 'same-dir', settings: null } });
  const now = new Date('2026-12-05T00:00:00Z');
  const door = { servedByApp: true, servedCount: 1, at: '2026-12-04T23:58:00Z', nextTryAt: '2026-12-05T00:03:00Z' };
  const wait = planTick({ config: cfg, state: { seats: {}, keeper: {}, door }, disc: discover(fakeAdapter()), now });
  assert.equal(wait.door.action, 'served-by-app');
  const later = planTick({ config: cfg, state: { seats: {}, keeper: {}, door }, disc: discover(fakeAdapter()), now: new Date('2026-12-05T00:04:00Z') });
  assert.equal(later.door.action, 'start');
});

test('review PR4 (6): a lock from before boot or past its age is taken; a live one is not', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wsk-lock-'));
  try {
    const p = { lock: path.join(dir, 'keeper.lock') };
    const release = acquireLock(p, process.pid);
    assert.ok(release);
    assert.equal(acquireLock(p, 4242), null);
    // Same live pid, but the lock is older than the last boot: stale.
    const old = new Date(Date.now() - (os.uptime() + 60) * 1000);
    fs.utimesSync(p.lock, old, old);
    const again = acquireLock(p, 4243);
    assert.ok(again);
    assert.equal(fs.readFileSync(p.lock, 'utf8').trim(), '4243');
    assert.equal(fs.existsSync(`${p.lock}.takeover`), false);
    // A takeover in progress by someone else blocks a second taker.
    fs.writeFileSync(p.lock, `${process.pid}\n`);
    fs.utimesSync(p.lock, old, old);
    fs.writeFileSync(`${p.lock}.takeover`, `${process.pid}\n`);
    assert.equal(acquireLock(p, 4244), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('review PR4 (7): a poll whose discovery failed never fails a launch', async () => {
  const cfg = config({ crew: [{ name: 'seat-a', dir: '/w/a', paused: false }] });
  const state = { seats: { 'seat-a': { sessionId: ID_A } }, keeper: {}, lastRecovery: null, door: {} };
  let polls = 0;
  let t = 0;
  const base = fakeAdapter();
  const adapter = {
    ...base,
    tmux: () => (polls++ === 0 ? base.tmux() : { ok: false, reason: 'tmux list-panes exited 1: boom' }),
    launch: () => ({ ok: true }),
    capturePane: () => null,
  };
  await runTick({ config: cfg, state, adapter, sleep: async () => { t += 100; }, now: () => new Date(1_800_000_000_000 + t), confirmMs: 300 });
  // Every poll failed to read the sessions: unconfirmed, not a failure.
  assert.equal(state.lastRecovery.failed.length, 0);
  assert.equal(state.lastRecovery.unconfirmed[0].name, 'seat-a');
  assert.equal(state.seats['seat-a'].failures || 0, 0);
  assert.equal(state.seats['seat-a'].lastResult, 'unconfirmed');
});

test('PR4 round 2 (2): with at least one readable poll, a launch never listed is a failure', async () => {
  const cfg = config({ crew: [{ name: 'seat-a', dir: '/w/a', paused: false }] });
  const state = { seats: { 'seat-a': { sessionId: ID_A } }, keeper: {}, lastRecovery: null, door: {} };
  let polls = 0;
  let t = 0;
  const before = fakeAdapter();
  const after = fakeAdapter({ panes: 'seat-a\t900\t0\n' });
  const adapter = {
    ...before,
    // Call 0 plans (no pane yet), call 1 is a readable poll with the pane
    // up, every later poll fails to read tmux.
    tmux: () => { const n = polls++; return n === 0 ? before.tmux() : n === 1 ? after.tmux() : { ok: false, reason: 'boom' }; },
    launch: () => ({ ok: true }),
    capturePane: () => null,
  };
  await runTick({ config: cfg, state, adapter, sleep: async () => { t += 100; }, now: () => new Date(1_800_000_000_000 + t), confirmMs: 400 });
  assert.equal(state.seats['seat-a'].failures, 1);
  assert.match(state.lastRecovery.failed[0].detail, /not listed/);
});

test('PR4 round 2 (3): cache entries for vanished transcripts are pruned', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wsk-prune-'));
  try {
    const folder = path.join(root, '-w-a');
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, `${ID_A}.jsonl`), '{"customTitle":"seat-a"}');
    const gone = path.join(folder, `${ID_B}.jsonl`);
    const cache = { [gone]: { mtime: 1, size: 1, title: 'old' }, '/elsewhere/x.jsonl': { mtime: 1, size: 1, title: 'y' } };
    findConversation(root, '/w/a', 'seat-a', { cache });
    assert.equal(cache[gone], undefined);
    assert.ok(cache['/elsewhere/x.jsonl'], 'other folders are left to the save-time prune');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('A10: cleanEnv drops session identity and tmux pointers, keeps user config', () => {
  const out = cleanEnv({ PATH: '/bin', HOME: '/h', SSH_AUTH_SOCK: '/s', CLAUDECODE: '1', CLAUDE_PID: '1', CLAUDE_CODE_MESSAGING_TOKEN: 't', CLAUDE_EFFORT: 'high', CLAUDE_CONFIG_DIR: '/c', TMUX: 'x', TMUX_PANE: '%1',
    AI_AGENT: 'claude-code', GIT_EDITOR: 'true', COREPACK_ENABLE_AUTO_PIN: '0', NoDefaultCurrentDirectoryInExePath: '1', OSLogRateLimit: '64', TERM_PROGRAM: 'Apple_Terminal', TERM_PROGRAM_VERSION: '1', TERM_SESSION_ID: 'x' });
  assert.deepEqual(out, { PATH: '/bin', HOME: '/h', SSH_AUTH_SOCK: '/s', CLAUDE_CONFIG_DIR: '/c' });
});

test('preflight fails when the dry run does not run, and the label must be plain', async () => {
  const { preflight, agentPaths, resolveBin } = await import('../launchd.mjs');
  const r = preflight({ node: process.execPath, cli: '/nonexistent/cli.mjs', env: { PATH: '/usr/bin:/bin' } });
  assert.equal(r.ok, false);
  assert.match(r.reason, /exited/);
  assert.throws(() => agentPaths({ HOME: '/h', WIP_SESSION_KEEPER_LABEL: '../evil' }), /invalid LaunchAgent label/);
  assert.equal(agentPaths({ HOME: '/h' }).plist, '/h/Library/LaunchAgents/computer.wip.session-keeper.plist');
  assert.equal(resolveBin('sh', '/nonexistent:relative:/bin'), '/bin/sh');
});

test('a door server that is alive but refused is not the door; only its Ready line is (A7)', async () => {
  const cfg = config({ door: { enabled: true, name: 'the-door', dir: '/w', spawn: 'same-dir', settings: null } });
  const run = async (screen) => {
    const state = { seats: {}, keeper: {}, lastRecovery: null, door: {} };
    let n = 0;
    let t = 0;
    const before = fakeAdapter();
    const after = fakeAdapter({ ps: '700 1 claude remote-control --name the-door --spawn same-dir', panes: 'the-door\t690\t0\n' });
    const adapter = {
      ...before,
      processes: () => (n++ === 0 ? before.processes() : after.processes()),
      tmux: () => (n <= 1 ? before.tmux() : after.tmux()),
      launch: () => ({ ok: true }),
      capturePane: () => screen,
    };
    await runTick({ config: cfg, state, adapter, sleep: async () => { t += 5000; }, now: () => new Date(1_800_000_000_000 + t), confirmMs: 30_000 });
    return state.door;
  };
  const refused = await run('Error: This folder is already served by the Claude app on this device. Turn Remote Control off for it there first.\nExiting in about 60 seconds.');
  assert.equal(refused.servedByApp, true);
  const ready = await run('·✔︎· Ready · wsk\n    Capacity: 0/32 · New sessions will be created in the current directory');
  assert.equal(ready.lastResult, 'running');
  const silent = await run('·|· Connecting · wsk');
  assert.equal(silent.lastResult, 'unconfirmed');
});

test('PR7 (5): only the real Ready status line counts, not "Not Ready"', () => {
  assert.equal(DOOR_READY_RE.test('·✔︎· Ready · wsk-fixture\n    Capacity: 0/32'), true);
  assert.equal(DOOR_READY_RE.test('Not Ready · wsk'), false);
  assert.equal(DOOR_READY_RE.test('Error: Remote Control is not ready yet'), false);
  assert.equal(DOOR_READY_RE.test('Ready'), false);
});
