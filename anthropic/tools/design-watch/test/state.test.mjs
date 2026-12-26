import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Readable } from 'node:stream';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  parseThreads, arm, check, save, listWatches, newestHandoff, sessionStart, main,
  toCron, cleanReason, checkHandoff, watchKey, findWatch,
} from '../skills/design-watch/scripts/state.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const SCRIPT = join(HERE, '..', 'skills', 'design-watch', 'scripts', 'state.mjs');
const GUARD = join(HERE, '..', 'guard.mjs');
const LIVE = process.pid;          // a pid that is certainly alive
const DEAD = 999999;               // above the macOS and Linux default pid ceilings

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'design-watch-test-'));
  const dir = join(root, 'state');
  const cwd = join(root, 'site');
  mkdirSync(cwd);
  return { root, dir, cwd, done: () => rmSync(root, { recursive: true, force: true }) };
}

async function run(argv, dir, pid = null) {
  const lines = [];
  const code = await main(argv, { dir, pid, out: s => lines.push(s) });
  return { code, out: lines.join('\n') };
}

test('parseThreads reads id:count and the :c flag', () => {
  assert.deepEqual(parseThreads(''), {});
  assert.deepEqual(parseThreads('a1:2,b-2:1:c'), { a1: { count: 2, toClaude: false }, 'b-2': { count: 1, toClaude: true } });
});

test('parseThreads rejects anything that is not a server id', () => {
  assert.throws(() => parseThreads('a$(x):1'));
  assert.throws(() => parseThreads('a:1:z'));
  assert.throws(() => parseThreads('a:one'));
  assert.throws(() => parseThreads('a:1:c:extra'));
});

test('toCron maps allowed intervals and refuses seconds and uneven steps', () => {
  assert.equal(toCron('10m'), '*/10 * * * *');
  assert.equal(toCron('1m'), '* * * * *');
  assert.equal(toCron('30m'), '*/30 * * * *');
  assert.equal(toCron('1h'), '7 * * * *');
  assert.equal(toCron('6h'), '7 */6 * * *');
  assert.equal(toCron('1d'), '7 9 * * *');
  for (const bad of ['30s', '7m', '0m', '5h', '2d', '10', 'm']) assert.throws(() => toCron(bad), /bad interval/, bad);
});

test('cleanReason keeps only plain characters; checkHandoff refuses quotes and dashes', () => {
  assert.equal(cleanReason("couldn't reach it; $(rm -rf x) `y`"), 'couldn t reach it rm -rf x y');
  assert.equal(cleanReason('x'.repeat(500)).length, 120);
  assert.equal(checkHandoff('notes/handoff'), 'notes/handoff');
  assert.equal(checkHandoff(''), null);
  for (const bad of ["it's", 'a"b', '-x', 'a\nb', 'a`b']) assert.throws(() => checkHandoff(bad), /handoff path/, bad);
});

test('arm validates slug, version and interval, and records cron and owner', () => {
  assert.throws(() => arm({ slug: 'https://claude.ai/x', version: 'v1', cwd: '.' }), /slug/);
  assert.throws(() => arm({ slug: 's1', version: 'bad id', cwd: '.' }), /version/);
  assert.throws(() => arm({ slug: 's1', version: 'v1', cwd: '.', every: '30s' }), /interval/);
  const s = arm({ slug: 's1', version: 'v1', cwd: '.', owner: 42 });
  assert.equal(s.every, '15m');
  assert.equal(s.cron, '*/15 * * * *');
  assert.equal(s.owner, 42);
});

test('check is quiet when nothing changed', () => {
  const prev = arm({ slug: 's1', version: 'v1', threads: parseThreads('t1:1'), cwd: '.' });
  assert.equal(check(prev, { version: 'v1', threads: parseThreads('t1:1') }).changed, false);
});

test('check reports a new version, new threads with counts, grown threads and to-Claude threads', () => {
  const prev = arm({ slug: 's1', version: 'v1', threads: parseThreads('t1:1,t2:3'), cwd: '.' });
  const r = check(prev, { version: 'v2', threads: parseThreads('t1:2:c,t2:3,t3:2') });
  assert.equal(r.changed, true);
  assert.deepEqual(r.changes.version, { from: 'v1', to: 'v2' });
  assert.deepEqual(r.changes.newThreads, [{ id: 't3', count: 2 }]);
  assert.deepEqual(r.changes.grownThreads, [{ id: 't1', from: 1, to: 2 }]);
  assert.deepEqual(r.changes.toClaude, ['t1']);
  assert.equal(r.next.version, 'v2');
});

test('check reports a thread that was just sent to Claude without new comments', () => {
  const prev = arm({ slug: 's1', version: 'v1', threads: parseThreads('t1:1'), cwd: '.' });
  const r = check(prev, { version: 'v1', threads: parseThreads('t1:1:c') });
  assert.equal(r.changed, true);
  assert.deepEqual(r.changes.toClaude, ['t1']);
  assert.equal(check(r.next, { version: 'v1', threads: parseThreads('t1:1:c') }).changed, false);
});

test('CLI: arm prints the cron line, quiet check, change, sanitized fail warning, stop', async () => {
  const f = fixture();
  try {
    let r = await run(['arm', 's1', '--version', 'v1', '--threads', '', '--cwd', f.cwd, '--every', '5m'], f.dir, LIVE);
    assert.equal(r.code, 0);
    assert.match(r.out, /armed s1 at version v1, every 5m\ncron: \*\/5 \* \* \* \*/);

    r = await run(['check', 's1', '--version', 'v1', '--threads', '', '--cwd', f.cwd], f.dir, LIVE);
    assert.match(r.out, /^quiet: s1/);

    r = await run(['check', 's1', '--version', 'v2', '--threads', 't9:1:c', '--cwd', f.cwd], f.dir, LIVE);
    const json = JSON.parse(r.out);
    assert.equal(json.changed, true);
    assert.deepEqual(json.toClaude, ['t9']);

    for (let i = 0; i < 2; i++) await run(['fail', 's1', '--reason', 'timeout', '--cwd', f.cwd], f.dir, LIVE);
    r = await run(['fail', 's1', '--reason', "couldn't `x`", '--cwd', f.cwd], f.dir, LIVE);
    assert.match(r.out, /WARNING: s1 has failed 3 ticks in a row \(last: couldn t x\)/);
    await run(['check', 's1', '--version', 'v2', '--threads', 't9:1:c', '--cwd', f.cwd], f.dir, LIVE);
    assert.equal(findWatch('s1', { dir: f.dir, cwd: f.cwd, pid: LIVE }).failures, 0);

    r = await run(['stop', 's1', '--cwd', f.cwd], f.dir, LIVE);
    assert.match(r.out, /stopped s1/);
    r = await run(['check', 's1', '--version', 'v2', '--cwd', f.cwd], f.dir, LIVE);
    assert.equal(r.code, 2);
    assert.match(r.out, /not watched/);
    assert.deepEqual(readdirSync(f.dir), [`${watchKey('s1', f.cwd)}.json`], 'stop keeps the state file and leaves no temp files');
  } finally { f.done(); }
});

test('arm refuses outside a Claude Code session, so no watch is left without an owner', async () => {
  const f = fixture();
  try {
    const r = await run(['arm', 's1', '--version', 'v1', '--cwd', f.cwd], f.dir, null);
    assert.equal(r.code, 1);
    assert.match(r.out, /CLAUDE_PID is not set/);
    assert.deepEqual(listWatches(f.dir), []);
  } finally { f.done(); }
});

test('the owning session finds its watch by pid even after changing folders', async () => {
  const f = fixture();
  try {
    await run(['arm', 's1', '--version', 'v1', '--cwd', f.cwd], f.dir, LIVE);
    const r = await run(['check', 's1', '--version', 'v1', '--cwd', join(f.root, 'elsewhere')], f.dir, LIVE);
    assert.match(r.out, /^quiet/);
  } finally { f.done(); }
});

test('one artifact watched from two folders keeps two separate watchers', async () => {
  const f = fixture();
  try {
    const other = join(f.root, 'other');
    mkdirSync(other);
    await run(['arm', 's1', '--version', 'v1', '--cwd', f.cwd], f.dir, DEAD);
    await run(['arm', 's1', '--version', 'v1', '--cwd', other], f.dir, DEAD + 1);
    // Neither owner pid is alive, so each folder ticks on its own.
    let r = await run(['check', 's1', '--version', 'v2', '--cwd', f.cwd], f.dir, null);
    assert.equal(JSON.parse(r.out).version.to, 'v2');
    r = await run(['check', 's1', '--version', 'v2', '--cwd', other], f.dir, null);
    assert.equal(JSON.parse(r.out).version.to, 'v2', 'the second folder still sees the change');
    assert.equal(listWatches(f.dir, { slug: 's1' }).length, 2);
  } finally { f.done(); }
});

test('a live owner keeps its watch: arm refuses without --take, check and resume stand aside', async () => {
  const f = fixture();
  try {
    await run(['arm', 's1', '--version', 'v1', '--cwd', f.cwd], f.dir, LIVE);
    let r = await run(['arm', 's1', '--version', 'v1', '--cwd', f.cwd], f.dir, 4242);
    assert.equal(r.code, 3);
    assert.match(r.out, /^busy: s1 is already watched/);
    r = await run(['check', 's1', '--version', 'v2', '--cwd', f.cwd], f.dir, 4242);
    assert.equal(r.code, 3);
    assert.match(r.out, /^not owner/);
    r = await run(['resume', '--cwd', f.cwd], f.dir, 4242);
    assert.deepEqual(JSON.parse(r.out), { arm: [], skipped: [{ slug: 's1', owner: LIVE }] });
    r = await run(['arm', 's1', '--version', 'v1', '--cwd', f.cwd, '--take'], f.dir, 4242);
    assert.equal(r.code, 0);
    assert.equal(findWatch('s1', { dir: f.dir, cwd: f.cwd, pid: 4242 }).owner, 4242);
  } finally { f.done(); }
});

test('arm again keeps interval and handoff unless given', async () => {
  const f = fixture();
  try {
    await run(['arm', 's1', '--version', 'v1', '--cwd', f.cwd, '--every', '30m', '--handoff', 'notes'], f.dir, LIVE);
    await run(['arm', 's1', '--version', 'v2', '--cwd', f.cwd], f.dir, LIVE);
    const s = findWatch('s1', { dir: f.dir, cwd: f.cwd, pid: LIVE });
    assert.equal(s.every, '30m');
    assert.equal(s.handoff, 'notes');
    assert.equal(s.version, 'v2');
  } finally { f.done(); }
});

test('resume is silent with nothing here, re-arms dead-owner watches in this folder only, and takes ownership', async () => {
  const f = fixture();
  try {
    let r = await run(['resume', '--cwd', f.cwd], f.dir, LIVE);
    assert.equal(r.out, '');
    const other = join(f.root, 'other');
    mkdirSync(other);
    await run(['arm', 'here1', '--version', 'v1', '--cwd', f.cwd], f.dir, DEAD);
    await run(['arm', 'there1', '--version', 'v1', '--cwd', other], f.dir, DEAD);
    await run(['arm', 'here2', '--version', 'v1', '--cwd', f.cwd, '--every', '1h'], f.dir, DEAD);
    await run(['stop', 'here2', '--cwd', f.cwd], f.dir, DEAD);
    r = await run(['resume', '--cwd', f.cwd], f.dir, LIVE);
    assert.deepEqual(JSON.parse(r.out), { arm: [{ slug: 'here1', every: '15m', cron: '*/15 * * * *' }], skipped: [] });
    assert.equal(findWatch('here1', { dir: f.dir, cwd: f.cwd, pid: LIVE }).owner, LIVE);
    // Running it again in the same session lists the same watch: the skill then finds the job in CronList.
    r = await run(['resume', '--cwd', f.cwd], f.dir, LIVE);
    assert.equal(JSON.parse(r.out).arm.length, 1);
  } finally { f.done(); }
});

test('newestHandoff picks the newest .md in a folder, or a file', () => {
  const f = fixture();
  try {
    const notes = join(f.cwd, 'notes');
    mkdirSync(notes);
    writeFileSync(join(notes, 'old.md'), 'x');
    writeFileSync(join(notes, 'new.md'), 'y');
    writeFileSync(join(notes, 'skip.txt'), 'z');
    utimesSync(join(notes, 'old.md'), new Date(1000), new Date(1000));
    const s = arm({ slug: 's1', version: 'v1', cwd: f.cwd, handoff: 'notes' });
    assert.equal(newestHandoff(s).path.endsWith('new.md'), true);
    assert.equal(newestHandoff({ ...s, handoff: 'notes/old.md' }).path.endsWith('old.md'), true);
    assert.equal(newestHandoff({ ...s, handoff: 'missing' }), null);
    assert.equal(newestHandoff({ ...s, handoff: null }), null);
  } finally { f.done(); }
});

test('sessionStart reminds only for watches whose owner is gone, and never on compact or clear', async () => {
  const f = fixture();
  try {
    const outs = [];
    const write = s => outs.push(s);
    const input = extra => Readable.from([JSON.stringify({ cwd: f.cwd, ...extra })]);
    await sessionStart({ stdin: input(), dir: f.dir, pid: LIVE, write });
    assert.equal(outs.length, 0, 'nothing watched');
    save(arm({ slug: 's1', version: 'v1', cwd: f.cwd, owner: LIVE }), f.dir);
    await sessionStart({ stdin: input(), dir: f.dir, pid: 4242, write });
    assert.equal(outs.length, 0, 'the owner is alive, its loop is running');
    save(arm({ slug: 's1', version: 'v1', cwd: f.cwd, owner: DEAD }), f.dir);
    await sessionStart({ stdin: input({ source: 'resume' }), dir: f.dir, pid: 4242, write });
    const msg = JSON.parse(outs[0]);
    assert.equal(msg.hookSpecificOutput.hookEventName, 'SessionStart');
    assert.match(msg.hookSpecificOutput.additionalContext, /\/design-watch resume/);
    for (const source of ['compact', 'clear']) await sessionStart({ stdin: input({ source }), dir: f.dir, pid: 4242, write });
    await sessionStart({ stdin: Readable.from(['not json']), dir: join(f.root, 'nope'), pid: 4242, write });
    assert.equal(outs.length, 1);
  } finally { f.done(); }
});

test('guard.mjs runs as a hook process: silent elsewhere, reminder in a folder with an orphaned watch', () => {
  const f = fixture();
  try {
    const env = { ...process.env, WIP_DESIGN_WATCH_DIR: f.dir, CLAUDE_PID: String(LIVE) };
    let out = execFileSync('node', [GUARD], { input: JSON.stringify({ cwd: f.cwd }), env }).toString();
    assert.equal(out, '');
    save(arm({ slug: 's1', version: 'v1', cwd: f.cwd, owner: DEAD }), f.dir);
    out = execFileSync('node', [GUARD], { input: JSON.stringify({ cwd: f.cwd }), env }).toString();
    assert.match(out, /design-watch resume/);
    const bad = spawnSync('node', [SCRIPT, 'check', 'bad slug!'], { env });
    assert.equal(bad.status, 1);
    assert.match(bad.stdout.toString(), /^error: not a valid artifact slug/);
  } finally { f.done(); }
});

test('plugin and package manifests agree', () => {
  const pkg = JSON.parse(readFileSync(join(HERE, '..', 'package.json'), 'utf8'));
  const plugin = JSON.parse(readFileSync(join(HERE, '..', '.claude-plugin', 'plugin.json'), 'utf8'));
  const hooks = JSON.parse(readFileSync(join(HERE, '..', 'hooks', 'hooks.json'), 'utf8'));
  const skill = readFileSync(join(HERE, '..', 'skills', 'design-watch', 'SKILL.md'), 'utf8');
  assert.equal(plugin.version, pkg.version);
  assert.match(skill, new RegExp(`version: "${pkg.version}"`));
  assert.match(skill, /node "\$\{CLAUDE_SKILL_DIR\}\/scripts\/state\.mjs"/, 'the helper path is quoted');
  assert.equal(pkg.private, true);
  assert.ok(hooks.hooks.SessionStart[0].hooks[0].command.includes('${CLAUDE_PLUGIN_ROOT}/guard.mjs'));
  assert.equal(pkg.claudeCode.hooks[0].event, 'SessionStart');
});
