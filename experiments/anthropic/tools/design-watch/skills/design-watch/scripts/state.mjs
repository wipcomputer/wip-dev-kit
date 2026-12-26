#!/usr/bin/env node
// design-watch state helper. One small JSON file per watcher: an artifact watched
// from one folder. It never reads the artifact itself: the Claude session does that
// with the artifacts tools and passes in only server-made ids (version id, thread
// ids). It never deletes a file: stopping a watch marks it inactive.

import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, statSync, renameSync, realpathSync } from 'node:fs';
import { join, resolve, isAbsolute } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const SLUG_RE = /^[A-Za-z0-9_-]{1,128}$/;
const ID_RE = /^[A-Za-z0-9_.-]{1,128}$/;
const EVERY_RE = /^([1-9][0-9]?)([mhd])$/;
const MINUTES = [1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30];
const HOURS = [1, 2, 3, 4, 6, 8, 12];
export const FAILURE_WARN_AT = 3;
export const DEFAULT_EVERY = '15m';

export function stateDir(env = process.env) {
  if (env.WIP_DESIGN_WATCH_DIR) return env.WIP_DESIGN_WATCH_DIR;
  return join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'wip-design-watch');
}

// The Claude Code process this helper runs under, when there is one.
export function currentPid(env = process.env) {
  const n = Number(env.CLAUDE_PID);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function pidAlive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

function realDir(p) {
  try { return realpathSync(p); } catch { return resolve(p); }
}

function assertSlug(slug) {
  if (!SLUG_RE.test(slug || '')) throw new Error(`not a valid artifact slug: ${JSON.stringify(slug)}. Pass the slug get_artifact returns, not a URL.`);
}

function assertId(id, what) {
  if (!ID_RE.test(id || '')) throw new Error(`not a valid ${what}: ${JSON.stringify(id)}`);
}

// Free text from the session (a failure reason) keeps only plain characters.
export function cleanReason(s) {
  return String(s || '').replace(/[^A-Za-z0-9 .,-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
}

// A handoff path comes from the person. No quotes, no newlines, no leading dash.
export function checkHandoff(p) {
  if (p === null || p === undefined || p === '') return null;
  if (!/^[^'"`\n\r\0]{1,512}$/.test(p) || p.startsWith('-')) {
    throw new Error('handoff path must not contain quotes or newlines, or start with a dash. Rename it or pick its folder.');
  }
  return p;
}

// "10m" -> a cron expression for CronCreate. Only steps that divide evenly.
export function toCron(every) {
  const m = EVERY_RE.exec(every || '');
  if (!m) throw new Error(`bad interval ${JSON.stringify(every)}; use one of ${MINUTES.map(n => n + 'm').join(', ')}, ${HOURS.map(n => n + 'h').join(', ')}, 1d`);
  const n = Number(m[1]);
  if (m[2] === 'm' && MINUTES.includes(n)) return n === 1 ? '* * * * *' : `*/${n} * * * *`;
  if (m[2] === 'h' && HOURS.includes(n)) return n === 1 ? '7 * * * *' : `7 */${n} * * *`;
  if (m[2] === 'd' && n === 1) return '7 9 * * *';
  return toCron('bad');
}

// "id:count[:c],id:count" -> { id: { count, toClaude } }. ":c" marks a thread
// that has a comment sent to Claude (to_claude_at or sent_by_user).
export function parseThreads(str) {
  const out = {};
  if (!str) return out;
  for (const part of String(str).split(',')) {
    if (!part) continue;
    const [id, count, flag, extra] = part.split(':');
    assertId(id, 'thread id');
    if (extra !== undefined || (flag !== undefined && flag !== 'c') || !/^[0-9]{1,6}$/.test(count || '')) {
      throw new Error(`bad thread entry ${JSON.stringify(part)}; expected id:count or id:count:c`);
    }
    out[id] = { count: Number(count), toClaude: flag === 'c' };
  }
  return out;
}

export function watchKey(slug, cwd) {
  assertSlug(slug);
  return `${slug}--${createHash('sha256').update(realDir(cwd)).digest('hex').slice(0, 12)}`;
}

function keyPath(key, dir) { return join(dir, `${key}.json`); }

export function save(state, dir = stateDir()) {
  mkdirSync(dir, { recursive: true });
  const p = keyPath(state.key, dir);
  const tmp = `${p}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n');
  renameSync(tmp, p);
  return state;
}

export function loadKey(key, dir = stateDir()) {
  const p = keyPath(key, dir);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}

export function listWatches(dir = stateDir(), { cwd = null, slug = null, activeOnly = false } = {}) {
  if (!existsSync(dir)) return [];
  const want = cwd ? realDir(cwd) : null;
  const out = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    let s;
    try { s = JSON.parse(readFileSync(join(dir, name), 'utf8')); } catch { continue; }
    if (!s || !s.key) continue;
    if (activeOnly && !s.active) continue;
    if (want && s.cwd !== want) continue;
    if (slug && s.slug !== slug) continue;
    out.push(s);
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

// The watcher a command means: the one this session owns, else the one for this folder.
export function findWatch(slug, { dir = stateDir(), cwd = process.cwd(), pid = currentPid() } = {}) {
  assertSlug(slug);
  const mine = pid ? listWatches(dir, { slug, activeOnly: true }).find(s => s.owner === pid) : null;
  return mine || loadKey(watchKey(slug, cwd), dir);
}

// Another live session owns it: leave it alone.
export function ownedByOther(state, pid = currentPid()) {
  return Boolean(state.owner && state.owner !== pid && pidAlive(state.owner));
}

export function arm({ slug, version, threads = {}, cwd, every = DEFAULT_EVERY, handoff = null, owner = currentPid(), now = new Date().toISOString() }) {
  assertSlug(slug);
  assertId(version, 'version id');
  const cron = toCron(every);
  const dir = realDir(cwd || process.cwd());
  return {
    key: watchKey(slug, dir), slug, active: true, cwd: dir, every, cron, handoff: checkHandoff(handoff),
    owner, version, threads, armedAt: now, lastTick: now, failures: 0,
  };
}

// Compare a tick's ids with the saved state. Returns the changes and the next state.
export function check(prev, { version, threads = {}, now = new Date().toISOString() }) {
  assertId(version, 'version id');
  const changes = { version: null, newThreads: [], grownThreads: [], toClaude: [] };
  if (prev.version !== version) changes.version = { from: prev.version, to: version };
  for (const [id, t] of Object.entries(threads)) {
    const old = prev.threads?.[id];
    if (!old) changes.newThreads.push({ id, count: t.count });
    else if (t.count > old.count) changes.grownThreads.push({ id, from: old.count, to: t.count });
    // A thread is "to Claude" news when it is new or grew, or was just sent to Claude.
    if (t.toClaude && (!old || t.count > old.count || !old.toClaude)) changes.toClaude.push(id);
  }
  const changed = Boolean(changes.version || changes.newThreads.length || changes.grownThreads.length || changes.toClaude.length);
  const next = { ...prev, version, threads, lastTick: now, failures: 0 };
  return { changed, changes, next };
}

export function newestHandoff(state) {
  if (!state.handoff) return null;
  const p = isAbsolute(state.handoff) ? state.handoff : join(state.cwd, state.handoff);
  try {
    const st = statSync(p);
    if (st.isFile()) return { path: p, modified: st.mtime.toISOString() };
    let best = null;
    for (const name of readdirSync(p)) {
      if (!name.endsWith('.md')) continue;
      const s = statSync(join(p, name));
      if (!best || s.mtimeMs > best.mtimeMs) best = { path: join(p, name), mtimeMs: s.mtimeMs };
    }
    return best ? { path: best.path, modified: new Date(best.mtimeMs).toISOString() } : null;
  } catch {
    return null;
  }
}

// Watches in this folder whose loop died with an earlier session.
export function orphaned(dir, cwd, pid = currentPid()) {
  return listWatches(dir, { cwd, activeOnly: true }).filter(w => w.owner !== pid && !pidAlive(w.owner));
}

export function reminderText(watches) {
  const list = watches.map(w => `${w.slug} (every ${w.every})`).join(', ');
  return `design-watch: this folder has ${watches.length} design watch(es) whose loop stopped with an earlier session: ${list}. Run /design-watch resume to re-arm them.`;
}

// SessionStart hook body. Silent unless this folder has an orphaned watch. Never fails the session.
export async function sessionStart({ stdin = process.stdin, dir = stateDir(), pid = currentPid(), write = s => process.stdout.write(s) } = {}) {
  try {
    let raw = '';
    if (stdin && !stdin.isTTY) for await (const chunk of stdin) raw += chunk;
    let input = {};
    try { input = raw ? JSON.parse(raw) : {}; } catch { input = {}; }
    // Compaction and /clear keep the same process, so its loops are still running.
    if (input.source === 'compact' || input.source === 'clear') return;
    const watches = orphaned(dir, input.cwd || process.cwd(), pid);
    if (watches.length === 0) return;
    write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: reminderText(watches) } }) + '\n');
  } catch {
    // A reminder is never worth breaking session start.
  }
}

function parseArgs(argv) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) flags[key] = true;
      else { flags[key] = next; i++; }
    } else pos.push(a);
  }
  return { pos, flags };
}

function str(v) { return typeof v === 'string' ? v : ''; }

export async function main(argv = process.argv.slice(2), { dir = stateDir(), pid = currentPid(), out = s => process.stdout.write(s + '\n') } = {}) {
  const [cmd, ...rest] = argv;
  const { pos, flags } = parseArgs(rest);
  const slug = pos[0];
  const cwd = str(flags.cwd) || process.cwd();
  switch (cmd) {
    case 'arm': {
      // Without an owner pid, every session would see the watch as orphaned and any could tick it.
      if (!pid) { out('error: run arm from inside a Claude Code session (CLAUDE_PID is not set), so the watch has an owner.'); return 1; }
      const prev = loadKey(watchKey(slug, cwd), dir);
      if (prev?.active && ownedByOther(prev, pid) && !flags.take) {
        out(`busy: ${slug} is already watched from this folder by another live session (pid ${prev.owner}). Leave it, or arm with --take to move the watch to this session.`);
        return 3;
      }
      const s = arm({
        slug, version: str(flags.version), threads: parseThreads(str(flags.threads)), cwd,
        every: str(flags.every) || prev?.every || DEFAULT_EVERY,
        handoff: str(flags.handoff) || prev?.handoff || null, owner: pid,
      });
      save(s, dir);
      out(`armed ${slug} at version ${s.version}, every ${s.every}${s.handoff ? `, handoff ${s.handoff}` : ''}`);
      out(`cron: ${s.cron}`);
      return 0;
    }
    case 'check': {
      const prev = findWatch(slug, { dir, cwd, pid });
      if (!prev || !prev.active) { out(`not watched: ${slug}. Remove this loop's job.`); return 2; }
      if (ownedByOther(prev, pid)) { out(`not owner: ${slug} is watched by another live session (pid ${prev.owner}). Remove this loop's job.`); return 3; }
      const { changed, changes, next } = check(prev, { version: str(flags.version), threads: parseThreads(str(flags.threads)) });
      next.owner = pid || prev.owner || null;
      save(next, dir);
      if (!changed) { out(`quiet: ${slug} at version ${next.version}, no new version or comments`); return 0; }
      out(JSON.stringify({ slug, changed: true, ...changes, handoff: newestHandoff(next) }, null, 2));
      return 0;
    }
    case 'fail': {
      const prev = findWatch(slug, { dir, cwd, pid });
      if (!prev) { out(`not watched: ${slug}`); return 2; }
      const next = { ...prev, failures: (prev.failures || 0) + 1, lastError: cleanReason(flags.reason), lastTick: new Date().toISOString() };
      save(next, dir);
      out(next.failures >= FAILURE_WARN_AT
        ? `WARNING: ${slug} has failed ${next.failures} ticks in a row (last: ${next.lastError || 'unknown'}). Tell your person.`
        : `tick failed for ${slug} (${next.failures} in a row); will retry next tick`);
      return 0;
    }
    case 'resume': {
      const arms = [];
      const skipped = [];
      for (const w of listWatches(dir, { cwd, activeOnly: true })) {
        if (ownedByOther(w, pid)) { skipped.push({ slug: w.slug, owner: w.owner }); continue; }
        save({ ...w, owner: pid || w.owner || null, cron: w.cron || toCron(w.every) }, dir);
        arms.push({ slug: w.slug, every: w.every, cron: w.cron || toCron(w.every) });
      }
      if (arms.length || skipped.length) out(JSON.stringify({ arm: arms, skipped }));
      return 0;
    }
    case 'status': {
      const watches = listWatches(dir, { cwd: flags.all ? null : cwd });
      if (!watches.length) { out('no design watches here'); return 0; }
      for (const w of watches) {
        const who = w.owner === pid ? 'this session' : pidAlive(w.owner) ? `session pid ${w.owner}` : 'no live session';
        out(`${w.slug}  ${w.active ? 'active' : 'stopped'}  ${who}  version ${w.version}  every ${w.every} (cron ${w.cron || toCron(w.every)})  last tick ${w.lastTick}${w.failures ? `  failures ${w.failures}` : ''}${flags.all ? `  ${w.cwd}` : ''}`);
      }
      return 0;
    }
    case 'stop': {
      const targets = flags.all
        ? listWatches(dir, { cwd, activeOnly: true })
        : [findWatch(slug, { dir, cwd, pid })].filter(s => s && s.active);
      if (!targets.length) { out('nothing to stop'); return 0; }
      for (const t of targets) { save({ ...t, active: false, stoppedAt: new Date().toISOString() }, dir); out(`stopped ${t.slug}`); }
      return 0;
    }
    case 'session-start':
      await sessionStart({ dir, pid });
      return 0;
    default:
      out('usage: state.mjs arm|check|fail|resume|status|stop|session-start <slug> [--version V] [--threads id:count[:c],...] [--cwd DIR] [--every 15m] [--handoff PATH] [--reason TEXT] [--take] [--all]');
      return 1;
  }
}

if (process.argv[1] && realDir(process.argv[1]) === realDir(fileURLToPath(import.meta.url))) {
  try {
    process.exitCode = await main();
  } catch (e) {
    process.stdout.write(`error: ${e.message}\n`);
    process.exitCode = 1;
  }
}
