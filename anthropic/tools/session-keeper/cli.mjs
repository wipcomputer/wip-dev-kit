#!/usr/bin/env node
// wip-session-keeper CLI: a thin layer over core.mjs. MIT.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  agentPaths, resolveBin, launchEnv, buildPlist, writeDoorSettings, preflight, makeLaunchctl, writePlist,
} from './launchd.mjs';
import {
  paths, loadConfig, saveConfig, loadState, saveState, makeAdapter, discover,
  planTick, planImport, buildStatus, addSeat, removeSeat, setPaused, clearAttention,
  isValidName, runTick, findConversation, acquireLock, makeLogger, summaryText,
} from './core.mjs';

const USAGE = `wip-session-keeper: brings Claude Code CLI sessions back after a restart.

Usage:
  wip-session-keeper status [--json]          every crew seat, the door, the keeper's last tick
  wip-session-keeper tick [--json]            one tick: bring back missing seats (only when the keeper is on)
  wip-session-keeper tick --dry-run [--json]  what one tick would do (nothing is launched or written)
  wip-session-keeper summary                  the last recovery summary
  wip-session-keeper on [--force]             check the LaunchAgent's environment, then load it (a tick every 2 minutes)
  wip-session-keeper off                      unload and disable the LaunchAgent; nothing running is stopped
  wip-session-keeper add <name> <dir> [--new] put a seat on the crew list (--new: it has no conversation yet)
  wip-session-keeper remove <name>            take a seat off the list (do this before retiring a seat)
  wip-session-keeper pause <name>             stop relaunching a seat (before exiting it on purpose)
  wip-session-keeper unpause <name>
  wip-session-keeper retry <name>             clear needs-attention and the failure count
  wip-session-keeper import [--dry-run]       add every running named CLI session to the list
  wip-session-keeper attach <name>            tmux attach to a seat in this terminal
  wip-session-keeper open <name>              open a Terminal window attached to a seat

Config: ${paths().config}
Log:    ${paths().log}
LaunchAgent: ${safeAgentPlist()}`;

function safeAgentPlist() { try { return agentPaths().plist; } catch (err) { return err.message; } }

const WHERE = { tmux: 'in tmux', desktop: 'in the Desktop app', elsewhere: 'outside tmux' };

function out(text) { process.stdout.write(`${text}\n`); }
function die(msg, code = 1) { process.stderr.write(`wip-session-keeper: ${msg}\n`); process.exit(code); }

function parse(argv) {
  const flags = new Set();
  const args = [];
  for (const a of argv) {
    if (a.startsWith('--')) flags.add(a.slice(2));
    else args.push(a);
  }
  return { cmd: args[0], args: args.slice(1), flags };
}

function needName(name) {
  if (!name) die('missing <name>', 2);
  if (!isValidName(name)) die(`invalid name: ${name}`, 2);
  return name;
}

function cmdStatus({ flags }) {
  const p = paths();
  const config = loadConfig(p);
  const state = loadState(p);
  const disc = discover(adapterFor(config));
  const s = buildStatus({ config, state, disc });
  if (flags.has('json')) return out(JSON.stringify(s, null, 2));

  out(`keeper: ${s.enabled ? 'on' : 'off'}; last tick ${s.keeper.lastTickAt || 'never'}${s.keeper.lastTickResult ? ` (${s.keeper.lastTickResult})` : ''}`);
  const agent = agentPaths();
  out(`LaunchAgent ${agent.label}: ${makeLaunchctl().loaded(agent.label) ? 'loaded' : 'not loaded'}`);
  if (!s.discovery.trusted) out(`discovery untrusted: ${s.discovery.reason}`);
  if (s.discovery.tmuxAvailable === false) out('tmux: not installed');
  out(`door: ${s.door.action}${s.door.name ? ` (${s.door.name})` : ''}${s.door.detail ? `: ${s.door.detail}` : ''}`);
  if (s.lastRecovery) out(`last recovery (${s.lastRecovery.at}):\n${indent(s.lastRecovery.text || summaryText(s.lastRecovery))}`);
  if (!s.seats.length) out('crew: empty (add seats with add or import)');
  for (const seat of s.seats) {
    const bits = [];
    if (seat.running === null) bits.push('unknown');
    else if (seat.running && seat.waitingOn && !seat.listed) bits.push(`started ${WHERE[seat.where] || 'outside tmux'}, stopped at a prompt: ${seat.waitingOn.detail}`);
    else if (seat.running) bits.push(`running ${WHERE[seat.where] || 'outside tmux'}${seat.status ? `, ${seat.status}` : ''}`);
    else bits.push('not running');
    if (seat.renamedTo) bits.push(`renamed to ${seat.renamedTo}`);
    if (seat.movedTo) bits.push(`conversation moved to ${seat.movedTo}`);
    if (seat.paused) bits.push('paused');
    if (seat.needsAttention) bits.push('needs attention');
    else if (seat.failures) bits.push(`${seat.failures} failed`);
    out(`  ${seat.name}: ${bits.join('; ')}`);
  }
  if (s.notOnList.length) out(`running, not on the list: ${s.notOnList.join(', ')}`);
}

function adapterFor(config) {
  return makeAdapter(process.env, { tmuxSocket: config.tmuxSocket });
}

function indent(text) { return text.split('\n').map((l) => `  ${l}`).join('\n'); }

// Title cache for transcripts (path -> mtime, size, title), kept beside the
// state so a lookup never rereads an unchanged transcript.
function lookupFor(p) {
  const file = path.join(p.dir, 'title-cache.json');
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { /* none yet */ }
  const lookup = (name, dir) => findConversation(p.projects, dir, name, { cache });
  lookup.save = () => {
    // Drop entries for transcripts that no longer exist anywhere.
    for (const key of Object.keys(cache)) if (!fs.existsSync(key)) delete cache[key];
    const tmp = `${file}.${process.pid}.tmp`;
    try {
      fs.mkdirSync(p.dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(tmp, JSON.stringify(cache), { mode: 0o600 });
      fs.renameSync(tmp, file);
    } catch { try { fs.unlinkSync(tmp); } catch { /* none */ } }
  };
  return lookup;
}

// Every command that writes config or state holds the lock, for as long as
// it runs: fn may be async, and the lock is released only after it settles.
// Inside fn, throw instead of die(): die() exits without releasing.
async function locked(fn) {
  const p = paths();
  const release = acquireLock(p);
  if (!release) die('another keeper command is running; try again in a moment', 75);
  try { return await fn(p); } finally { release(); }
}

async function cmdTick(parsed) {
  const { flags } = parsed;
  if (!flags.has('dry-run')) return locked((p) => realTick(p, flags));
  const p = paths();
  const config = loadConfig(p);
  const state = loadState(p);
  const disc = discover(adapterFor(config));
  // A dry run writes nothing, not even the title cache.
  const plan = planTick({ config, state, disc, now: new Date(), lookup: lookupFor(p) });
  if (flags.has('json')) return out(JSON.stringify(plan, null, 2));

  out(`dry run: nothing is launched or written.${plan.enabled ? '' : ' The keeper is off, so a real tick would do nothing.'}`);
  if (!plan.trusted) out(`discovery untrusted, so a tick would launch nothing: ${plan.reason}`);
  const d = plan.door;
  out(`door: ${d.action}${d.command ? `\n    ${d.command}` : ''}${d.detail ? ` (${d.detail})` : ''}`);
  for (const seat of plan.seats) {
    out(`  ${seat.name}: ${seat.action}${seat.detail ? ` (${seat.detail})` : ''}`);
    if (seat.command) out(`    ${seat.command}`);
  }
}

async function realTick(p, flags) {
  const config = loadConfig(p);
  const state = loadState(p);
  const log = makeLogger(p);
  const confirmMs = Number(process.env.WIP_SESSION_KEEPER_CONFIRM_MS) || 90_000;
  const pollMs = Number(process.env.WIP_SESSION_KEEPER_POLL_MS) || 3_000;
  let result;
  try {
    const lookup = lookupFor(p);
    try {
      result = await runTick({ config, state, adapter: adapterFor(config), lookup, log, confirmMs, pollMs });
    } finally {
      lookup.save();
    }
  } finally {
    saveState(state, p);
  }
  if (flags.has('json')) return out(JSON.stringify({ result: state.keeper.lastTickResult, summary: result.summary, plan: result.plan }, null, 2));
  out(`tick: ${state.keeper.lastTickResult}`);
  if (result.summary) out(indent(result.summary.text));
}

function cmdSummary() {
  const s = loadState(paths()).lastRecovery;
  out(s ? `${s.at}\n${s.text || summaryText(s)}` : 'no recovery yet');
}

// `on`: resolve claude, tmux and node; write the door's own settings (A1);
// run a dry tick under exactly the LaunchAgent's environment and refuse if
// it fails; then set enabled, write the plist and load it.
async function cmdOn({ flags }) {
  const agent = agentPaths();
  const bins = { claude: resolveBin('claude'), tmux: resolveBin('tmux'), node: fs.realpathSync(process.execPath) };
  if (!bins.claude) throw new Error('claude is not on PATH; nothing was loaded');
  if (!bins.tmux) throw new Error('tmux is not on PATH; nothing was loaded');
  const cli = fs.realpathSync(fileURLToPath(import.meta.url));
  let intervalSeconds;
  await locked(async (p) => {
    const config = loadConfig(p);
    if (config.door.enabled) {
      const claudeDir = process.env.CLAUDE_CONFIG_DIR || path.join(process.env.HOME, '.claude');
      const door = writeDoorSettings({ keeperDir: p.dir, claudeSettings: path.join(claudeDir, 'settings.json') });
      config.door.settings = door.file;
      out(`door settings: ${door.file}${door.defaultMode ? ` (defaultMode ${door.defaultMode})` : ' (no defaultMode found; Claude Code defaults)'}`);
      if (door.changed) {
        const running = discover(adapterFor(config)).processes.some((x) => x.claude && x.server && x.name === config.door.name);
        if (running) out(`door settings changed while ${config.door.name} runs: it refuses phone spawns until it restarts (attach to it and exit; the next tick starts it again)`);
      }
    }
    saveConfig(config, p);
    const env = launchEnv({ env: process.env, bins, lang: config.lang || 'en_US.UTF-8' });
    // The dry run takes no lock, so it can run while this command holds it.
    const pre = preflight({ node: bins.node, cli, env, force: flags.has('force') });
    if (!pre.ok) throw new Error(`preflight failed, nothing was loaded: ${pre.reason}`);
    out(`preflight: ok (discovery ${pre.plan.trusted ? 'trusted' : `untrusted, loaded anyway with --force: ${pre.plan.reason}`})`);
    config.enabled = true;
    saveConfig(config, p);
    try {
      writePlist(agent.plist, buildPlist({ label: agent.label, node: bins.node, cli, env, logDir: p.logDir, intervalSeconds: config.tickSeconds }));
    } catch (err) {
      config.enabled = false;
      saveConfig(config, p);
      throw new Error(`could not write ${agent.plist}: ${err.message}; the keeper stays off`);
    }
    intervalSeconds = config.tickSeconds;
  });
  // Loaded only after the lock is released, so RunAtLoad's first tick can
  // take it instead of exiting 75.
  const lc = makeLaunchctl();
  if (lc.loaded(agent.label)) lc.bootout(agent.label);
  lc.enable(agent.label);
  const r = lc.bootstrap(agent.plist);
  if (!r.ok && !lc.loaded(agent.label)) {
    await locked((p) => { const c = loadConfig(p); c.enabled = false; saveConfig(c, p); });
    throw new Error(`launchctl bootstrap failed: ${r.err || r.status}; the keeper stays off`);
  }
  out(`on: ${agent.label} loaded from ${agent.plist}; a tick runs now and every ${intervalSeconds} s`);
}

// `off`: the kill switch. Disable, unload, and stop relaunching. The plist
// stays where it is, disabled, so a reboot doesn't load it; `on` turns it
// back on. Nothing the keeper started is stopped.
async function cmdOff() {
  const agent = agentPaths();
  await locked((p) => {
    const config = loadConfig(p);
    config.enabled = false;
    saveConfig(config, p);
  });
  const lc = makeLaunchctl();
  lc.disable(agent.label);
  if (lc.loaded(agent.label)) {
    const r = lc.bootout(agent.label);
    if (!r.ok && lc.loaded(agent.label)) throw new Error(`launchctl bootout failed: ${r.err || r.status}; the keeper is off (ticks do nothing) but still loaded`);
  }
  out(`off: ${agent.label} unloaded and disabled; nothing running was stopped`);
}

function withConfig(fn) {
  return locked((p) => {
    const config = loadConfig(p);
    const result = fn(config);
    saveConfig(config, p);
    return result;
  });
}

async function cmdAdd({ args, flags }) {
  const [name, dir] = args;
  needName(name);
  if (!dir) die('missing <dir>', 2);
  await locked((p) => {
    const config = loadConfig(p);
    addSeat(config, { name, dir, isNew: flags.has('new') });
    saveConfig(config, p);
    // A seat added again gets a fresh look for its conversation.
    const state = loadState(p);
    if (state.seats[name]?.noConversation) {
      state.seats[name] = { ...state.seats[name], noConversation: null };
      saveState(state, p);
    }
  });
  out(`added ${name} (${dir})${flags.has('new') ? ', starts fresh on first launch' : ''}`);
}

async function cmdRemove({ args }) {
  const name = needName(args[0]);
  await withConfig((config) => removeSeat(config, name));
  out(`removed ${name}; the keeper no longer brings it back (nothing was stopped)`);
}

async function cmdPause({ args }, paused) {
  const name = needName(args[0]);
  await withConfig((config) => setPaused(config, name, paused));
  out(paused ? `paused ${name}: it won't be relaunched` : `unpaused ${name}`);
}

async function cmdRetry({ args }) {
  const name = needName(args[0]);
  await locked((p) => {
    const config = loadConfig(p);
    if (!config.crew.some((s) => s.name === name)) throw new Error(`${name} is not on the crew list`);
    const state = loadState(p);
    clearAttention(state, name);
    saveState(state, p);
  });
  out(`cleared ${name}: the next tick tries it again`);
}

function cmdImport({ flags }) {
  if (flags.has('dry-run')) return importWith(paths(), flags);
  return locked((p) => importWith(p, flags));
}

function importWith(p, flags) {
  const config = loadConfig(p);
  const disc = discover(adapterFor(config));
  if (!disc.ok) throw new Error(`discovery untrusted, nothing imported: ${disc.reason}`);
  const state = loadState(p);
  const { add, skip } = planImport(config, disc, state);
  const dry = flags.has('dry-run');
  for (const a of add) out(`${dry ? 'would add' : 'added'} ${a.name} (${a.dir})`);
  for (const s of skip) out(`skipped ${s.name}: ${s.why}`);
  if (dry || !add.length) return;
  for (const a of add) {
    addSeat(config, { name: a.name, dir: a.dir });
    if (a.sessionId) state.seats[a.name] = { ...(state.seats[a.name] || {}), sessionId: a.sessionId, cwd: a.dir };
  }
  saveConfig(config, p);
  saveState(state, p);
}

function cmdAttach({ args }) {
  const name = needName(args[0]);
  process.exit(adapterFor(loadConfig()).attach(name));
}

function cmdOpen({ args }) {
  const name = needName(args[0]);
  const r = adapterFor(loadConfig()).open(name);
  if (!r.ok) die(`could not open Terminal: ${r.reason}`);
  out(`opened a Terminal window attached to ${name}`);
}

const COMMANDS = {
  status: cmdStatus,
  tick: cmdTick,
  summary: cmdSummary,
  on: cmdOn,
  off: cmdOff,
  add: cmdAdd,
  remove: cmdRemove,
  pause: (a) => cmdPause(a, true),
  unpause: (a) => cmdPause(a, false),
  retry: cmdRetry,
  import: cmdImport,
  attach: cmdAttach,
  open: cmdOpen,
};

const parsed = parse(process.argv.slice(2));
if (!parsed.cmd || parsed.cmd === 'help' || parsed.flags.has('help')) {
  out(USAGE);
  process.exit(parsed.cmd || parsed.flags.has('help') ? 0 : 2);
}
const fn = COMMANDS[parsed.cmd];
if (!fn) die(`unknown command: ${parsed.cmd}\n\n${USAGE}`, 2);
try {
  await fn(parsed);
} catch (err) {
  die(err.message);
}
