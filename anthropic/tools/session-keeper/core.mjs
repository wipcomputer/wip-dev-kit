// wip-session-keeper core: config, state, discovery, and the tick plan.
// MIT. Pure where possible; every shell call goes through makeAdapter().

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// tmux session names can't contain '.' or ':', and seat names double as
// tmux session names, so the allowed set is narrow on purpose. No leading
// '-', or claude would read the name as a flag.
export const NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9_-]{0,99}$/;

export function isValidName(name) {
  return typeof name === 'string' && NAME_RE.test(name);
}

// After failure n (1-based, below MAX_FAILURES), wait BACKOFF_MINUTES[n - 1]
// before the next try. At MAX_FAILURES the seat is marked needs-attention and
// is not retried until `retry <name>` (PRD amendment A5).
export const BACKOFF_MINUTES = [2, 4];
export const MAX_FAILURES = 3;

export const DEFAULT_CONFIG = Object.freeze({
  enabled: false,
  tickSeconds: 120,
  shell: '/bin/zsh',
  // -i as well as -l: PATH additions that live in ~/.zshrc (often where the
  // claude installer puts ~/.local/bin) are read only by interactive shells.
  shellArgs: ['-lic'],
  lang: 'en_US.UTF-8',
  // The keeper's own tmux server (tmux -L). A tmux server first started
  // from inside a Claude session would carry that session's identity (A10).
  tmuxSocket: 'wip-session-keeper',
  door: { enabled: false, name: null, dir: null, spawn: 'same-dir', settings: null },
  crew: [],
});

// The only options a seat's extraArgs may carry: ones that shape the session
// without choosing its conversation, where it runs, or how it is driven. The
// keeper sets --resume, --name and --remote-control itself.
export const EXTRA_ARGS_ALLOWED = new Set([
  '--model', '--effort', '--permission-mode', '--agent', '--add-dir', '--settings', '--setting-sources',
  '--mcp-config', '--strict-mcp-config', '--allowedTools', '--disallowedTools', '--tools',
  '--append-system-prompt', '--plugin-dir', '--chrome', '--no-chrome', '--ide', '--verbose',
  '--dangerously-skip-permissions', '--allow-dangerously-skip-permissions',
  '--dangerously-load-development-channels',
]);

// ps shows a command line as one string, split on spaces when classified. A
// value word that starts with "-" would be read as an option there.
function hasOptionWord(text) {
  return String(text).split(/\s+/).some((w) => w.startsWith('-'));
}

export function checkExtraArgs(args) {
  for (const a of args) {
    if (a.startsWith('-')) {
      const flag = a.split('=')[0];
      if (!EXTRA_ARGS_ALLOWED.has(flag)) return `${flag} is not an allowed extra option`;
      if (a.includes('=') && hasOptionWord(a.slice(flag.length + 1))) return `the value of ${flag} may not contain words starting with "-"`;
    } else if (hasOptionWord(a)) {
      return `the value "${a}" may not contain words starting with "-"`;
    }
  }
  return null;
}

const DEFAULT_STATE = Object.freeze({ seats: {}, keeper: {}, lastRecovery: null });

// Claude Code subcommands. A claude process whose first argument is one of
// these is a tool invocation, not a session.
const SUBCOMMANDS = new Set([
  'accept-program', 'agents', 'attach', 'auth', 'auto-mode', 'daemon', 'doctor',
  'gateway', 'import', 'install', 'kill', 'logs', 'mcp', 'plugin', 'plugins',
  'purge', 'rc', 'remote-control', 'respawn', 'rm', 'setup-token', 'stop',
  'ultrareview', 'update', 'upgrade',
]);

// ---------------------------------------------------------------- paths

export function paths(env = process.env) {
  const home = env.HOME || os.homedir();
  const dir = env.WIP_SESSION_KEEPER_HOME || path.join(home, '.config', 'wip-session-keeper');
  const logDir = env.WIP_SESSION_KEEPER_LOG_DIR || path.join(home, 'Library', 'Logs', 'wip-session-keeper');
  const claudeDir = env.CLAUDE_CONFIG_DIR || path.join(home, '.claude');
  return {
    dir,
    config: path.join(dir, 'config.json'),
    state: path.join(dir, 'state.json'),
    lock: path.join(dir, 'keeper.lock'),
    logDir,
    log: path.join(logDir, 'keeper.log'),
    projects: env.WIP_SESSION_KEEPER_PROJECTS_DIR || path.join(claudeDir, 'projects'),
  };
}

// ---------------------------------------------------------------- json files

function readJson(file, fallback) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return structuredClone(fallback);
    throw err;
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error(`${file} is not valid JSON: ${err.message}`);
  }
}

function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

export function loadConfig(p = paths()) {
  const raw = readJson(p.config, DEFAULT_CONFIG);
  const config = {
    ...structuredClone(DEFAULT_CONFIG),
    ...raw,
    door: { ...structuredClone(DEFAULT_CONFIG.door), ...(raw.door || {}) },
    crew: Array.isArray(raw.crew) ? raw.crew : [],
  };
  const seen = new Set();
  for (const seat of config.crew) {
    if (!isValidName(seat.name)) throw new Error(`crew seat has an invalid name: ${JSON.stringify(seat.name)}`);
    if (typeof seat.dir !== 'string' || !path.isAbsolute(seat.dir)) {
      throw new Error(`crew seat ${seat.name} needs an absolute dir`);
    }
    if (seen.has(seat.name)) throw new Error(`crew seat ${seat.name} is listed twice`);
    seen.add(seat.name);
    seat.paused = Boolean(seat.paused);
    if (seat.extraArgs !== undefined) {
      if (!Array.isArray(seat.extraArgs) || !seat.extraArgs.every((a) => typeof a === 'string' && a && !/[\0\n\r]/.test(a))) {
        throw new Error(`crew seat ${seat.name}: extraArgs must be a list of non-empty one-line strings`);
      }
      const bad = checkExtraArgs(seat.extraArgs);
      if (bad) throw new Error(`crew seat ${seat.name}: extraArgs: ${bad}`);
    }
    if (seat.initialPrompt !== undefined && seat.initialPrompt !== null) {
      if (typeof seat.initialPrompt !== 'string' || !seat.initialPrompt.trim() || seat.initialPrompt.length > 2000 || /\0/.test(seat.initialPrompt)) {
        throw new Error(`crew seat ${seat.name}: initialPrompt must be a non-empty string under 2000 characters`);
      }
      // ps shows the command line as one string; a word that looks like an
      // option would be read as one when the keeper classifies the process.
      if (hasOptionWord(seat.initialPrompt)) {
        throw new Error(`crew seat ${seat.name}: initialPrompt may not contain words starting with "-"`);
      }
    }
  }
  if (config.tmuxSocket !== null && !isValidName(config.tmuxSocket)) {
    throw new Error(`tmuxSocket must be a plain name (letters, digits, - and _), or null for the default tmux server`);
  }
  if (config.door.enabled && !isValidName(config.door.name)) {
    throw new Error(`door has an invalid name: ${JSON.stringify(config.door.name)}`);
  }
  if (config.door.name && seen.has(config.door.name)) {
    throw new Error(`the door and a crew seat are both named ${config.door.name}; they would share one tmux session`);
  }
  return config;
}

export function saveConfig(config, p = paths()) {
  writeJsonAtomic(p.config, config);
}

export function loadState(p = paths()) {
  const raw = readJson(p.state, DEFAULT_STATE);
  return {
    seats: raw.seats && typeof raw.seats === 'object' ? raw.seats : {},
    keeper: raw.keeper && typeof raw.keeper === 'object' ? raw.keeper : {},
    lastRecovery: raw.lastRecovery ?? null,
    door: raw.door && typeof raw.door === 'object' ? raw.door : {},
  };
}

export function saveState(state, p = paths()) {
  writeJsonAtomic(p.state, state);
}

// ---------------------------------------------------------------- shell quoting

export function shq(s) {
  const str = String(s);
  return /^[A-Za-z0-9_\-./=:@]+$/.test(str) ? str : `'${str.replace(/'/g, `'\\''`)}'`;
}

// ---------------------------------------------------------------- parsing

// Parses `ps -axo pid=,ppid=,command=`. Only claude processes are flagged;
// every process is kept so pane ancestry can be walked.
export function parseProcesses(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    const m = line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/);
    if (!m) continue;
    const pid = Number(m[1]);
    const ppid = Number(m[2]);
    const command = m[3].trim();
    out.push({ pid, ppid, command, ...classifyCommand(command) });
  }
  return out;
}

// argv[0] forms for the CLI: `claude`, `/any/path/claude`, or the real
// binary behind the installer's symlink, `/any/path/claude/versions/<ver>`.
const CLI_ARGV0 = /^(?:\S*\/)?claude(?:\/versions\/[^/\s]+)?(?=\s|$)/;
// The Desktop app's engine runs from an absolute path, with spaces, inside
// claude.app. The match stays inside argv[0]: it may not cross " -", so a
// prompt that mentions the path doesn't count.
const DESKTOP_ARGV0 = /^\/(?:(?! -).)*?\/claude\.app\/Contents\/MacOS\/claude(?=\s|$)/;

export function classifyCommand(command) {
  // Desktop first: its argv[0] also ends in /claude. DESKTOP_ARGV0 can't
  // reach past argv[0], so a CLI prompt mentioning the path stays CLI.
  const desktop = DESKTOP_ARGV0.test(command);
  const cli = !desktop && CLI_ARGV0.test(command);
  if (!desktop && !cli) return { claude: false };

  const rest = command.replace(desktop ? DESKTOP_ARGV0 : CLI_ARGV0, '');
  const args = rest.trim().split(/\s+/).filter(Boolean);
  const first = args[0];
  const sub = first && !first.startsWith('-') ? first : null;
  // Reads `--flag value` and `--flag=value`.
  const flag = (...names) => {
    for (const name of names) {
      const i = args.indexOf(name);
      if (i !== -1) {
        const v = args[i + 1];
        if (v && !v.startsWith('-')) return v;
      }
      const eq = args.find((a) => a.startsWith(`${name}=`));
      if (eq && eq.length > name.length + 1) return eq.slice(name.length + 1);
    }
    return null;
  };
  const print = args.some((a) => a === '-p' || a === '--print' || a.startsWith('--print='));
  // Agent SDK hosts drive claude over stream-json; like -p, not a crew seat.
  const sdk = args.some((a) => a === '--input-format=stream-json')
    || args.some((a, i) => a === '--input-format' && args[i + 1] === 'stream-json');
  const resume = flag('--resume', '-r');
  const resumeBare = !resume && args.some((a) => a === '--resume' || a === '-r');
  const cont = args.some((a) => a === '-c' || a === '--continue');
  const name = flag('--name', '-n');
  const remoteControl = flag('--remote-control');
  return {
    claude: true,
    desktop,
    server: sub === 'remote-control' || sub === 'rc',
    session: !sub || !SUBCOMMANDS.has(sub),
    print,
    sdk,
    resume,
    name,
    remoteControl,
    // Does the command line say which conversation this is? A resume id
    // does; a name does only when nothing else (-c, a bare --resume) picks
    // an existing conversation behind it.
    identified: Boolean(resume || ((name || remoteControl) && !cont && !resumeBare)),
  };
}

// A process that could be holding a crew conversation: an interactive CLI
// session (not a print run, an SDK host, a subcommand, the door's server or
// Desktop).
export function isCliSession(p) {
  return Boolean(p.claude && p.session && !p.server && !p.desktop && !p.print && !p.sdk);
}

export function descendsFrom(proc, ancestorPid, processes) {
  const byPid = new Map(processes.map((p) => [p.pid, p]));
  let cur = proc;
  for (let hops = 0; cur && hops < 64; hops++) {
    if (cur.pid === ancestorPid) return true;
    if (cur.ppid === cur.pid || cur.ppid <= 1) break;
    cur = byPid.get(cur.ppid);
  }
  return false;
}

// Parses `tmux list-panes -a -F '#{session_name}\t#{pane_pid}\t#{pane_dead}'`.
export function parsePanes(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    if (!line.trim()) continue;
    const [session, pid, dead] = line.split('\t');
    out.push({ session, panePid: Number(pid), dead: dead === '1' });
  }
  return out;
}

// ---------------------------------------------------------------- conversations (A9)

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Claude Code keeps a folder's transcripts in projects/<slug>, where the slug
// is the absolute folder path with every non-alphanumeric character as '-'.
export function projectSlug(dir) {
  return dir.replace(/[^A-Za-z0-9]/g, '-');
}

// The last title a transcript carries (a session's name is stored as its
// customTitle; a later rename appends a newer one).
export function lastTitle(text) {
  const re = /"customTitle":"((?:[^"\\]|\\.)*)"/g;
  let m;
  let last = null;
  while ((m = re.exec(text))) last = m[1];
  if (last === null) return null;
  try { return JSON.parse(`"${last}"`); } catch { return null; }
}

// Read-only: the newest conversation in `dir` whose current title is `name`.
// Returns { ok: true, sessionId } (null when none), or { ok: false, reason }
// when the folder can't be read or a transcript name looks unfamiliar.
// `cache` (optional, mutated) maps a transcript path to { mtime, size, title },
// so an unchanged transcript is never read twice.
export function findConversation(projectsDir, dir, name, { maxFiles = 400, cache = null } = {}) {
  const folder = path.join(projectsDir, projectSlug(dir));
  let entries;
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return { ok: true, sessionId: null };
    return { ok: false, reason: `can't read ${folder}: ${err.code || err.message}` };
  }
  const files = [];
  for (const e of entries) {
    if (!e.isFile() || !e.name.endsWith('.jsonl')) continue;
    const id = e.name.slice(0, -'.jsonl'.length);
    if (!UUID_RE.test(id)) return { ok: false, reason: `unfamiliar transcript name ${e.name} in ${folder}` };
    try {
      const st = fs.statSync(path.join(folder, e.name));
      files.push({ id, file: path.join(folder, e.name), mtime: st.mtimeMs, size: st.size });
    } catch { /* vanished between readdir and stat */ }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  if (cache) {
    const present = new Set(files.map((f) => f.file));
    for (const key of Object.keys(cache)) {
      if (path.dirname(key) === folder && !present.has(key)) delete cache[key];
    }
  }
  for (const f of files.slice(0, maxFiles)) {
    let title;
    const hit = cache?.[f.file];
    if (hit && hit.mtime === f.mtime && hit.size === f.size) {
      title = hit.title;
    } else {
      try { title = lastTitle(fs.readFileSync(f.file, 'utf8')); } catch { continue; }
      if (cache) cache[f.file] = { mtime: f.mtime, size: f.size, title };
    }
    if (title === name) return { ok: true, sessionId: f.id };
  }
  return { ok: true, sessionId: null };
}

// ---------------------------------------------------------------- pane screens (A4, A7, A9)

// What a freshly launched pane is waiting on, read from its screen. Nothing
// here is ever answered: the keeper reports and leaves the pane alone.
// Only the bottom of the screen counts: a prompt that is waiting is the last
// thing drawn, and older text further up (history that mentions a prompt)
// must not look like one.
export function classifyPane(text) {
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const tail = lines.slice(-12).join('\n');
  const end = lines.slice(-3).join('\n');
  if (/already served by the Claude app/i.test(tail)) return { kind: 'served-by-app', detail: 'the Claude app serves this folder' };
  if (/^Resume session$/m.test(tail) && /No sessions match/.test(tail)) return { kind: 'no-conversation', detail: 'the resume picker found no matching conversation' };
  if (!/Enter to confirm|Esc to cancel|\[y\/N\]\s*$/im.test(end)) return null;
  if (/Yes, I trust this folder|Quick safety check|Trust .*\? \[y\/N\]/i.test(tail)) {
    return { kind: 'untrusted-folder', detail: 'Claude Code is asking whether to trust this folder' };
  }
  return { kind: 'waiting-on-prompt', detail: `a prompt is waiting: ${lines.slice(-6).join(' / ').slice(0, 300)}` };
}

// ---------------------------------------------------------------- adapter

// A10: the environment every keeper child gets. A claude started from inside
// another session inherits that session's CLAUDE_* and CLAUDE_CODE_* values
// (its pid, session id, messaging socket and token); a relaunched seat must
// not. CLAUDE_CONFIG_DIR is user configuration, not identity, and stays.
// Besides CLAUDE*, Claude Code sets these for the commands it runs (checked
// against a plain login shell on Claude Code 2.1.337); the TERM_* and TMUX*
// ones point at the caller's terminal tab or tmux server.
const KEEP_CLAUDE_VARS = new Set(['CLAUDE_CONFIG_DIR']);
const STRIP_VARS = new Set([
  'AI_AGENT', 'GIT_EDITOR', 'COREPACK_ENABLE_AUTO_PIN', 'NoDefaultCurrentDirectoryInExePath', 'OSLogRateLimit',
  'TMUX', 'TMUX_PANE', 'TERM_PROGRAM', 'TERM_PROGRAM_VERSION', 'TERM_SESSION_ID',
]);
export function cleanEnv(env = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(env)) {
    if (/^CLAUDE/.test(k) && !KEEP_CLAUDE_VARS.has(k)) continue;
    if (STRIP_VARS.has(k)) continue;
    out[k] = v;
  }
  return out;
}

export function makeAdapter(rawEnv = process.env, { tmuxSocket = DEFAULT_CONFIG.tmuxSocket } = {}) {
  const env = cleanEnv(rawEnv);
  const sock = tmuxSocket ? ['-L', tmuxSocket] : [];
  const run = (cmd, args) => {
    const r = spawnSync(cmd, args, { env, encoding: 'utf8', timeout: 20000 });
    return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '', error: r.error };
  };
  return {
    agents() {
      const r = run('claude', ['agents', '--json']);
      if (r.error) return { ok: false, reason: `claude agents --json could not run: ${r.error.code || r.error.message}` };
      if (r.status !== 0) return { ok: false, reason: `claude agents --json exited ${r.status}: ${r.stderr.trim()}` };
      try {
        const sessions = JSON.parse(r.stdout);
        if (!Array.isArray(sessions)) return { ok: false, reason: 'claude agents --json did not return a list' };
        return { ok: true, sessions };
      } catch (err) {
        return { ok: false, reason: `claude agents --json did not parse: ${err.message}` };
      }
    },
    processes() {
      const r = run('ps', ['-axo', 'pid=,ppid=,command=']);
      if (r.error || r.status !== 0) return { ok: false, reason: `ps failed: ${r.stderr.trim() || r.error?.code}` };
      return { ok: true, processes: parseProcesses(r.stdout) };
    },
    tmux() {
      const r = run('tmux', [...sock, 'list-panes', '-a', '-F', '#{session_name}\t#{pane_pid}\t#{pane_dead}']);
      if (r.error && r.error.code === 'ENOENT') return { ok: true, available: false, panes: [] };
      if (r.error) return { ok: false, reason: `tmux could not run: ${r.error.code || r.error.message}` };
      if (r.status !== 0) {
        // No tmux server yet simply means no panes.
        if (/no server running|error connecting/i.test(r.stderr)) return { ok: true, available: true, panes: [] };
        return { ok: false, reason: `tmux list-panes exited ${r.status}: ${r.stderr.trim()}` };
      }
      return { ok: true, available: true, panes: parsePanes(r.stdout) };
    },
    launch(argv) {
      const r = run(argv[0], argv.slice(1));
      if (r.error) return { ok: false, reason: `${argv[0]} could not run: ${r.error.code || r.error.message}` };
      if (r.status !== 0) return { ok: false, reason: `${argv[0]} exited ${r.status}: ${r.stderr.trim()}` };
      return { ok: true };
    },
    capturePane(name) {
      const r = run('tmux', [...sock, 'capture-pane', '-p', '-t', `=${name}:`]);
      return r.status === 0 ? r.stdout : null;
    },
    attach(name) {
      const r = spawnSync('tmux', [...sock, 'attach', '-t', `=${name}`], { env, stdio: 'inherit' });
      return r.status ?? 1;
    },
    open(name) {
      // Only this command needs Terminal automation; a person runs it by hand.
      const script = `tell application "Terminal" to do script "tmux ${sock.join(' ')}${sock.length ? ' ' : ''}attach -t =${name}"`;
      const r = run('osascript', ['-e', script, '-e', 'tell application "Terminal" to activate']);
      return { ok: !r.error && r.status === 0, reason: r.stderr.trim() || r.error?.code };
    },
  };
}

// ---------------------------------------------------------------- discovery

export function discover(adapter) {
  const agents = adapter.agents();
  const ps = adapter.processes();
  const tmux = adapter.tmux();
  const sessions = agents.ok ? agents.sessions : [];
  const processes = ps.ok ? ps.processes : [];
  const panes = tmux.ok ? tmux.panes : [];
  const result = {
    ok: true,
    reason: null,
    sessions,
    processes,
    panes,
    tmuxAvailable: tmux.ok ? tmux.available : null,
  };
  const fail = (reason) => Object.assign(result, { ok: false, reason });
  if (!agents.ok) return fail(agents.reason);
  if (!ps.ok) return fail(ps.reason);
  if (!tmux.ok) return fail(tmux.reason);
  // An empty list while sessions run means agents may be broken. A process
  // resuming an id is still accounted for by ps (a seat stalled on a prompt
  // isn't listed yet, e.g. the first seat back after a reboot), so only the
  // others count here.
  const sessionProcs = processes.filter((p) => isCliSession(p) && !p.resume);
  if (sessions.length === 0 && sessionProcs.length > 0) {
    return fail(`claude agents --json listed no sessions while ${sessionProcs.length} claude session process(es) without a resume id are running`);
  }
  // A CLI session that agents doesn't list and whose command line names no
  // conversation could be holding any seat's conversation. Don't guess.
  const listedPids = new Set(sessions.map((s) => s.pid));
  const unaccounted = processes.filter((p) => isCliSession(p) && !listedPids.has(p.pid) && !p.identified);
  if (unaccounted.length > 0) {
    return fail(`${unaccounted.length} claude session process(es) not listed by claude agents --json and not identifiable (pid ${unaccounted.map((p) => p.pid).join(', ')})`);
  }
  return result;
}

// True when a claude session process runs inside the pane (the pane's shell,
// or anything it started).
export function paneHasClaude(pane, processes) {
  return processes.some((proc) => proc.claude && descendsFrom(proc, pane.panePid, processes));
}

function paneFor(name, panes) {
  return panes.find((p) => p.session === name) || null;
}

// Where and whether a seat runs. A seat is running if its name, or the
// sessionId last recorded for it, shows in `claude agents --json`, or if a
// claude process carries its sessionId or name on the command line.
export function seatStatus(seat, seatState, disc) {
  const id = seatState?.sessionId || null;
  const byName = disc.sessions.find((s) => s.name === seat.name) || null;
  const byId = id ? disc.sessions.find((s) => s.sessionId === id) || null : null;
  const procs = disc.processes.filter((p) => isCliSession(p) || (p.claude && p.desktop));
  const procById = id ? procs.find((p) => p.resume === id) || null : null;
  const procByName = procs.find((p) => p.resume === seat.name || p.name === seat.name || p.remoteControl === seat.name) || null;

  const session = byName || byId;
  const proc = procById || procByName
    || (session ? procs.find((p) => p.pid === session.pid) || null : null);
  const running = Boolean(session || proc);
  const renamedTo = !byName && byId && byId.name && byId.name !== seat.name ? byId.name : null;

  const pane = paneFor(seat.name, disc.panes);
  const inTmux = Boolean(pane && paneHasClaude(pane, disc.processes));
  let where = null;
  if (running) {
    if (inTmux) where = 'tmux';
    else if (proc?.desktop) where = 'desktop';
    else where = 'elsewhere';
  }
  return {
    running,
    // Listed by `claude agents --json`. A seat running only by ps (its
    // command line) and not listed may be stalled on a prompt (A4).
    listed: Boolean(session),
    where,
    renamedTo,
    status: session?.status || null,
    sessionId: session?.sessionId || (procById ? id : null),
    cwd: session?.cwd || null,
    stalePane: Boolean(pane && !running),
  };
}

// ---------------------------------------------------------------- commands

// The launch for a seat. `sessionId` is the conversation to resume (recorded,
// or found by name); with none, only a never-launched `--new` seat starts
// fresh. Order: per-seat extraArgs come before --name and --remote-control,
// so the option right before the optional initial prompt always has its
// value, and the prompt can't be read as an option's value (A6).
export function seatLaunch(config, seat, seatState, sessionId = seatState?.sessionId || null) {
  let mode;
  const claudeArgs = [];
  if (sessionId) {
    mode = 'resume';
    claudeArgs.push('--resume', sessionId);
  } else if (seat.new && !seatState?.launchedOnce) {
    mode = 'fresh';
  } else {
    return { mode: 'no-conversation', argv: null };
  }
  if (seat.extraArgs) claudeArgs.push(...seat.extraArgs);
  claudeArgs.push('--name', seat.name, '--remote-control', seat.name);
  if (seat.initialPrompt) claudeArgs.push(seat.initialPrompt);
  const inner = ['claude', ...claudeArgs].map(shq).join(' ');
  return { mode, argv: tmuxArgv(config, seat.name, seat.dir, inner) };
}

function tmuxArgv(config, name, dir, inner) {
  const env = config.lang ? ['-e', `LANG=${config.lang}`] : [];
  const sock = config.tmuxSocket ? ['-L', config.tmuxSocket] : [];
  return ['tmux', ...sock, 'new-session', '-d', '-s', name, '-c', dir, ...env, config.shell, ...config.shellArgs, inner];
}

export function doorLaunch(config) {
  const door = config.door;
  const claudeArgs = ['remote-control', '--name', door.name, '--spawn', door.spawn || 'same-dir', '--no-create-session-in-dir'];
  if (door.settings) claudeArgs.push('--settings', door.settings);
  // If the server exits (e.g. the Claude app already serves the folder, A7),
  // keep its last words on screen briefly so the tick can read them.
  const inner = `${['claude', ...claudeArgs].map(shq).join(' ')}; echo "wsk-door-exit:$?"; sleep 20`;
  return { argv: tmuxArgv(config, door.name, door.dir, inner) };
}

export function formatArgv(argv) {
  return argv.map(shq).join(' ');
}

// ---------------------------------------------------------------- lock and log

// One writer at a time (tick, add, remove, pause, retry, import). The lock
// file holds the owner's pid; a lock whose pid is gone is stale and taken.
// Returns a release function, or null when another live process holds it.
// A lock is stale when its pid is gone, when it predates the last boot (a
// reused pid can't keep it), or when it is older than LOCK_MAX_AGE_MS (a tick
// takes at most ~2 minutes). Taking over a stale lock happens under a second
// lock file, so two takers can't both win.
export const LOCK_MAX_AGE_MS = 15 * 60_000;

export function acquireLock(p = paths(), pid = process.pid, now = Date.now()) {
  fs.mkdirSync(path.dirname(p.lock), { recursive: true, mode: 0o700 });
  const release = () => { try { if (readLockPid(p.lock) === pid) fs.unlinkSync(p.lock); } catch { /* gone */ } };
  if (createLock(p.lock, pid)) return release;
  if (!lockIsStale(p.lock, now)) return null;
  const takeover = `${p.lock}.takeover`;
  if (!createLock(takeover, pid)) {
    if (!lockIsStale(takeover, now, 60_000)) return null;
    try { fs.unlinkSync(takeover); } catch { /* raced */ }
    if (!createLock(takeover, pid)) return null;
  }
  try {
    if (!lockIsStale(p.lock, now)) return null;
    try { fs.unlinkSync(p.lock); } catch { /* gone */ }
    return createLock(p.lock, pid) ? release : null;
  } finally {
    try { fs.unlinkSync(takeover); } catch { /* gone */ }
  }
}

function createLock(file, pid) {
  try {
    const fd = fs.openSync(file, 'wx', 0o600);
    fs.writeSync(fd, `${pid}\n`);
    fs.closeSync(fd);
    return true;
  } catch (err) {
    if (err.code === 'EEXIST') return false;
    throw err;
  }
}

function readLockPid(file) {
  return Number(String(fs.readFileSync(file, 'utf8')).trim()) || null;
}

function lockIsStale(file, now, maxAge = LOCK_MAX_AGE_MS) {
  let st;
  let owner;
  try { st = fs.statSync(file); owner = readLockPid(file); } catch { return true; }
  const bootedAt = now - os.uptime() * 1000;
  if (st.mtimeMs < bootedAt) return true;
  if (now - st.mtimeMs > maxAge) return true;
  return !owner || !pidAlive(owner);
}

function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (err) { return err.code === 'EPERM'; }
}

// Appends timestamped lines to the keeper log, rolling it at 1 MB.
export function makeLogger(p = paths(), now = () => new Date()) {
  return (line) => {
    try {
      fs.mkdirSync(p.logDir, { recursive: true, mode: 0o700 });
      try { if (fs.statSync(p.log).size > 1_000_000) fs.renameSync(p.log, `${p.log}.1`); } catch { /* no log yet */ }
      fs.appendFileSync(p.log, `${now().toISOString()} ${line}\n`, { mode: 0o600 });
    } catch { /* logging never breaks a tick */ }
  };
}

// ---------------------------------------------------------------- the plan

// What one tick would do, with nothing executed. `now` is a Date. `lookup`
// resolves a seat with no recorded conversation to the newest conversation
// titled with its name (A9): (name, dir) => { ok, sessionId, reason }.
export function planTick({ config, state, disc, now = new Date(), lookup = null }) {
  const plan = {
    enabled: config.enabled,
    trusted: disc.ok,
    reason: disc.reason,
    door: null,
    seats: [],
    record: {},
  };

  if (!disc.ok) {
    plan.door = { action: 'none', detail: 'discovery untrusted' };
    plan.seats = config.crew.map((s) => ({ name: s.name, action: 'none', detail: 'discovery untrusted' }));
    return plan;
  }
  const noTmux = disc.tmuxAvailable === false;

  // Conversations already running, and those this plan resumes, by id. No id
  // is ever resumed twice, or while it runs (B2).
  const runningIds = new Set(disc.sessions.map((s) => s.sessionId).filter(Boolean));
  // Any claude process resuming an id holds it, print runs and SDK hosts too.
  for (const p of disc.processes) if (p.claude && !p.server && p.resume) runningIds.add(p.resume);
  const plannedIds = new Map();

  for (const seat of config.crew) {
    const ss = state.seats[seat.name] || {};
    const st = seatStatus(seat, ss, disc);
    const entry = { name: seat.name, dir: seat.dir, where: st.where, status: st.status };

    if (st.running) {
      // Record only what runs under the seat's own name; a renamed
      // conversation belongs to its new name.
      if (st.sessionId && !st.renamedTo) plan.record[seat.name] = { sessionId: st.sessionId, cwd: st.cwd || seat.dir };
      if (st.renamedTo) {
        entry.action = 'renamed';
        entry.detail = `its conversation runs as ${st.renamedTo}; not resumed again`;
      } else if (!st.listed && ss.waitingOn) {
        entry.action = 'waiting-on-prompt';
        entry.detail = `${ss.waitingOn.detail}; nothing answers it: attach ${seat.name} to look`;
      } else {
        entry.action = 'running';
        // Started by the keeper, not listed yet: the tick reads its pane.
        if (!st.listed && st.where === 'tmux') entry.checkPane = true;
      }
    } else if (seat.paused) {
      entry.action = 'paused';
    } else if (ss.movedTo && !ss.sessionId) {
      entry.action = 'moved';
      entry.detail = `its conversation now belongs to ${ss.movedTo}; remove this seat, or retry to resume it by name`;
    } else if (ss.needsAttention) {
      entry.action = 'needs-attention';
      entry.detail = `${ss.failures || MAX_FAILURES} failed resumes; run retry ${seat.name}`;
    } else if (ss.nextRetryAt && now.getTime() < Date.parse(ss.nextRetryAt)) {
      entry.action = 'backoff';
      entry.detail = `next try after ${ss.nextRetryAt}`;
    } else if (st.stalePane) {
      entry.action = 'stale-pane';
      entry.detail = `a tmux session named ${seat.name} exists but this seat isn't running in it; left alone`;
    } else if (noTmux) {
      entry.action = 'none';
      entry.detail = 'tmux not installed';
    } else if (ss.noConversation && !ss.sessionId) {
      entry.action = ss.noConversation.kind;
      entry.detail = `${ss.noConversation.detail} (since ${ss.noConversation.at}; run retry ${seat.name} to look again)`;
    } else if (ss.sessionId && runningIds.has(ss.sessionId)) {
      entry.action = 'duplicate-id';
      entry.detail = `its conversation ${ss.sessionId} is already running; not resumed`;
    } else if (ss.sessionId && plannedIds.has(ss.sessionId)) {
      entry.action = 'duplicate-id';
      entry.detail = `its conversation ${ss.sessionId} is also recorded for ${plannedIds.get(ss.sessionId)}, which resumes it; not resumed twice`;
    } else {
      let id = ss.sessionId || null;
      let found = false;
      if (!id && !(seat.new && !ss.launchedOnce)) {
        // A9: never `--resume <name>` (with no match it waits in a picker).
        const r = lookup ? lookup(seat.name, seat.dir) : { ok: false, reason: 'no conversation lookup available' };
        if (!r.ok) {
          entry.action = 'lookup-failed';
          entry.detail = `${r.reason}; launched nothing`;
        } else if (!r.sessionId) {
          entry.action = 'no-conversation';
          entry.detail = `no conversation named ${seat.name} in ${seat.dir}; launched nothing (remove the seat, or add it again with --new)`;
        } else {
          id = r.sessionId;
          found = true;
        }
      }
      if (!entry.action && found && runningIds.has(id)) {
        entry.action = 'duplicate-id';
        entry.detail = `its conversation ${id}, found by name, is already running; not resumed`;
      } else if (!entry.action && found && plannedIds.has(id)) {
        entry.action = 'duplicate-id';
        entry.detail = `its conversation ${id}, found by name, is also resumed for ${plannedIds.get(id)}; not resumed twice`;
      }
      if (!entry.action) {
        const launch = seatLaunch(config, seat, ss, id);
        if (launch.mode === 'resume') {
          plannedIds.set(id, seat.name);
          entry.sessionId = id;
          if (found) entry.foundByName = true;
        }
        entry.action = launch.mode;
        entry.command = formatArgv(launch.argv);
        entry.argv = launch.argv;
      }
    }
    plan.seats.push(entry);
  }

  plan.door = noTmux ? { action: 'none', detail: 'tmux not installed' } : planDoor(config, disc, state, now);
  return plan;
}

// The server's own status line once it serves, as captured on 2.1.337:
// "·✔︎· Ready · <name>". Only marks may come before "Ready", so a line like
// "Not Ready" doesn't count.
export const DOOR_READY_RE = /^[^A-Za-z0-9\n]*Ready · \S/m;

// After the app is seen serving the door's folder, wait before checking
// again: 5, 10, 20, 40, then every 60 minutes.
export function doorBackoffMinutes(servedCount) {
  return Math.min(60, 5 * 2 ** Math.max(0, servedCount - 1));
}

function planDoor(config, disc, state = {}, now = new Date()) {
  const door = config.door;
  if (!door.enabled) return { action: 'disabled' };
  const server = disc.processes.find((p) => p.claude && p.server && p.name === door.name);
  const pane = paneFor(door.name, disc.panes);
  // A7: the Claude app already serves the folder. A refused server stays
  // alive (about a minute) and its pane lingers; neither is the door. Never
  // fight the app for the folder.
  const last = state.door?.servedByApp ? state.door : null;
  if (pane && last) return { action: 'served-by-app', name: door.name, detail: `the Claude app serves ${door.dir}; the keeper's door stays off` };
  if (server || (pane && paneHasClaude(pane, disc.processes))) return { action: 'running', name: door.name };
  if (pane) return { action: 'stale-pane', name: door.name, detail: `a tmux session named ${door.name} exists but the door isn't running in it; left alone` };
  if (last?.nextTryAt && now.getTime() < Date.parse(last.nextTryAt)) {
    return { action: 'served-by-app', name: door.name, detail: `the Claude app serves ${door.dir}; the keeper's door stays off (next check after ${last.nextTryAt})` };
  }
  const launch = doorLaunch(config);
  const entry = { action: 'start', name: door.name, command: formatArgv(launch.argv), argv: launch.argv };
  if (last) entry.detail = `the Claude app served ${door.dir} at ${last.at}; checking again`;
  return entry;
}

// ---------------------------------------------------------------- the real tick

// Runs one tick: discover, plan, record, launch, then confirm each launch for
// up to `confirmMs` in all (one batch cap, not per seat). Mutates and returns
// `state`; the caller holds the lock and saves state. `sleep(ms)` and `now()`
// are injected so tests run without waiting.
export async function runTick({
  config, state, adapter, lookup = null, log = () => {},
  now = () => new Date(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  confirmMs = 90_000, pollMs = 3_000,
}) {
  const started = now();
  const disc = discover(adapter);
  const plan = planTick({ config, state, disc, now: started, lookup });
  state.keeper = { ...(state.keeper || {}), lastTickAt: started.toISOString() };

  if (!plan.trusted) {
    state.keeper.lastTickResult = `untrusted: ${plan.reason}`;
    log(`tick: discovery untrusted, launched nothing: ${plan.reason}`);
    return { plan, summary: null };
  }
  applyRecord(state, plan.record);

  // Running seats the keeper started that aren't listed yet: read the pane.
  for (const e of plan.seats.filter((x) => x.checkPane)) {
    const found = classifyPane(adapter.capturePane(e.name));
    if (found && found.kind !== 'served-by-app') {
      state.seats[e.name] = recordLaunchResult(state.seats[e.name], { waitingOn: found, now: started });
      e.action = 'waiting-on-prompt';
      e.detail = found.detail;
      log(`tick: ${e.name} is waiting on a prompt: ${found.detail}`);
    }
  }

  if (!config.enabled) {
    state.keeper.lastTickResult = 'disabled: recorded running seats, launched nothing';
    log('tick: keeper is off; recorded running seats, launched nothing');
    return { plan, summary: null };
  }

  const launched = [];
  for (const e of plan.seats) {
    if (e.action !== 'resume' && e.action !== 'fresh') continue;
    const r = adapter.launch(e.argv);
    log(`tick: ${e.name}: ${e.action}${e.foundByName ? ' (conversation found by name)' : ''}: ${e.command}${r.ok ? '' : ` -> ${r.reason}`}`);
    if (r.ok) launched.push(e);
    else state.seats[e.name] = recordLaunchResult(state.seats[e.name], { ok: false, now: started });
  }
  let doorLaunched = false;
  if (plan.door?.action === 'start') {
    const r = adapter.launch(plan.door.argv);
    log(`tick: door ${plan.door.name}: start: ${plan.door.command}${r.ok ? '' : ` -> ${r.reason}`}`);
    doorLaunched = r.ok;
    if (!r.ok) state.door = { ...(state.door || {}), lastResult: 'failed', reason: r.reason, at: started.toISOString() };
  }

  // Confirm: listed by name in `claude agents --json`, or a prompt on screen
  // (A4, A9), or the pane gone (failed). One batch cap for everything.
  const pending = new Map(launched.map((e) => [e.name, e]));
  const outcome = { resumed: [], waiting: [], failed: [], unconfirmed: [] };
  let doorPending = doorLaunched;
  const deadline = started.getTime() + confirmMs;
  let trustedPolls = 0;
  while ((pending.size || doorPending) && now().getTime() < deadline) {
    await sleep(pollMs);
    const d = discover(adapter);
    // A poll whose discovery failed (a tmux or agents read error) decides
    // nothing; the next poll tries again.
    if (!d.ok) continue;
    trustedPolls++;
    for (const [name, e] of pending) {
      const s = d.sessions.find((x) => x.name === name);
      if (s) {
        state.seats[name] = recordLaunchResult(state.seats[name], { ok: true, sessionId: s.sessionId, cwd: s.cwd, now: now() });
        outcome.resumed.push({ name, mode: e.action });
        pending.delete(name);
        continue;
      }
      const screen = adapter.capturePane(name);
      const found = classifyPane(screen);
      if (found && found.kind !== 'served-by-app') {
        state.seats[name] = recordLaunchResult(state.seats[name], { waitingOn: found, sessionId: e.sessionId || null, now: now() });
        outcome.waiting.push({ name, detail: found.detail });
        pending.delete(name);
      } else if (screen === null && !d.panes.some((p) => p.session === name)) {
        state.seats[name] = recordLaunchResult(state.seats[name], { ok: false, now: now() });
        outcome.failed.push({ name, detail: 'its tmux session ended right after launch' });
        pending.delete(name);
      }
    }
    if (doorPending) {
      const server = d.processes.find((p) => p.claude && p.server && p.name === config.door.name);
      const doorScreen = adapter.capturePane(config.door.name) || '';
      const found = classifyPane(doorScreen);
      if (found?.kind === 'served-by-app') {
        const servedCount = (state.door?.servedByApp ? state.door.servedCount || 1 : 0) + 1;
        const at = now();
        state.door = {
          servedByApp: true, lastResult: 'served-by-app', servedCount, at: at.toISOString(),
          nextTryAt: new Date(at.getTime() + doorBackoffMinutes(servedCount) * 60_000).toISOString(),
        };
        log(`tick: door ${config.door.name}: the Claude app serves ${config.door.dir}; the keeper's door stays off`);
        doorPending = false;
      } else if (found) {
        state.door = { servedByApp: false, lastResult: 'waiting-on-prompt', detail: found.detail, at: now().toISOString() };
        log(`tick: door ${config.door.name}: ${found.detail}`);
        doorPending = false;
      } else if (!server && /wsk-door-exit:(\d+)/.test(doorScreen)) {
        const code = doorScreen.match(/wsk-door-exit:(\d+)/)[1];
        const last = doorScreen.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('wsk-door-exit')).slice(-2).join(' / ').slice(0, 300);
        state.door = { servedByApp: false, lastResult: 'exited', detail: `exited ${code}: ${last}`, at: now().toISOString() };
        log(`tick: door ${config.door.name}: exited ${code}: ${last}`);
        doorPending = false;
      } else if (server && DOOR_READY_RE.test(doorScreen)) {
        // Only the server's own "Ready" counts. A refused server lingers
        // about a minute before it exits, so being alive proves nothing.
        state.door = { servedByApp: false, lastResult: 'running', at: now().toISOString() };
        doorPending = false;
      }
    }
  }
  for (const [name] of pending) {
    if (trustedPolls === 0) {
      // No poll could read the sessions, so nothing is known: not a failure.
      // The next tick's discovery decides (a running seat is seen by ps).
      state.seats[name] = recordLaunchResult(state.seats[name], { unconfirmed: true, now: now() });
      outcome.unconfirmed.push({ name, detail: 'launched, but the sessions could not be read while confirming' });
    } else {
      state.seats[name] = recordLaunchResult(state.seats[name], { ok: false, now: now() });
      outcome.failed.push({ name, detail: `not listed by claude agents --json within ${Math.round(confirmMs / 1000)} s` });
    }
  }
  if (doorPending) state.door = { servedByApp: false, lastResult: 'unconfirmed', at: now().toISOString() };

  for (const f of outcome.failed) {
    const ss = state.seats[f.name];
    if (ss.needsAttention) f.detail += `; needs attention after ${ss.failures} failures`;
  }
  // Remember a failed lookup until retry, add or the seat running, so the
  // transcripts aren't scanned again every tick.
  const noConversation = [];
  for (const e of plan.seats) {
    if (e.action !== 'no-conversation' && e.action !== 'lookup-failed') continue;
    const ss = state.seats[e.name] || {};
    if (!ss.noConversation) {
      state.seats[e.name] = { ...ss, noConversation: { kind: e.action, detail: e.detail.replace(/; launched nothing.*$/, ''), at: started.toISOString() } };
      noConversation.push({ name: e.name, detail: e.detail });
      log(`tick: ${e.name}: ${e.action}: ${e.detail}`);
    }
  }
  let summary = null;
  // A summary only for a tick that launched something; quiet ticks log one line.
  if (launched.length || outcome.failed.length || doorLaunched || noConversation.length) {
    summary = {
      at: now().toISOString(),
      resumed: outcome.resumed,
      waiting: [...outcome.waiting, ...plan.seats.filter((e) => e.action === 'waiting-on-prompt' && !outcome.waiting.some((w) => w.name === e.name)).map((e) => ({ name: e.name, detail: e.detail }))],
      failed: outcome.failed,
      unconfirmed: outcome.unconfirmed,
      noConversation,
      text: null,
    };
    summary.text = summaryText(summary);
    if (launched.length || outcome.failed.length) state.lastRecovery = summary;
    for (const line of summary.text.split('\n')) log(`summary: ${line}`);
  }
  const parts = [];
  if (launched.length) parts.push(`launched ${launched.length}: ${outcome.resumed.length} resumed, ${outcome.waiting.length} waiting, ${outcome.failed.length} failed${outcome.unconfirmed.length ? `, ${outcome.unconfirmed.length} unconfirmed` : ''}`);
  if (doorLaunched) parts.push(`door ${state.door?.lastResult || 'started'}`);
  state.keeper.lastTickResult = parts.join('; ') || 'nothing to launch';
  if (!parts.length) log('tick: nothing to launch');
  return { plan, summary };
}

// The recovery summary the chief reads, plain lines.
export function summaryText(s) {
  const lines = [];
  if (s.resumed.length) lines.push(`Resumed: ${s.resumed.map((x) => x.name).join(', ')}.`);
  for (const w of s.waiting) lines.push(`Waiting on a prompt: ${w.name}: ${w.detail}.`);
  for (const f of s.failed) lines.push(`Failed: ${f.name}: ${f.detail}.`);
  for (const u of s.unconfirmed || []) lines.push(`Unconfirmed: ${u.name}: ${u.detail}.`);
  for (const n of s.noConversation) lines.push(`Not started: ${n.name}: ${n.detail}.`);
  return lines.join('\n') || 'Nothing to report.';
}

// ---------------------------------------------------------------- results (B1)

// Applies one launch outcome to a seat's state. Never turns a failure into a
// fresh start: the plan only resumes a seat that has a sessionId.
export function recordLaunchResult(seatState = {}, { ok, waitingOn = null, unconfirmed = false, sessionId = null, cwd = null, now = new Date() }) {
  const next = { ...seatState, launchedOnce: true };
  if (unconfirmed) {
    next.lastResult = 'unconfirmed';
    return next;
  }
  if (waitingOn) {
    // A4: a prompt on screen isn't a failed resume. Report it; nothing
    // answers it and the failure count doesn't move.
    next.waitingOn = { kind: waitingOn.kind, detail: waitingOn.detail, at: now.toISOString() };
    if (sessionId) next.sessionId = sessionId;
    next.lastResult = 'waiting-on-prompt';
    return next;
  }
  next.waitingOn = null;
  if (ok) {
    if (sessionId) next.sessionId = sessionId;
    if (cwd) next.cwd = cwd;
    next.failures = 0;
    next.nextRetryAt = null;
    next.needsAttention = false;
    next.lastResult = 'resumed';
    return next;
  }
  const failures = (seatState.failures || 0) + 1;
  next.failures = failures;
  next.lastResult = 'failed';
  if (failures >= MAX_FAILURES) {
    next.needsAttention = true;
    next.nextRetryAt = null;
  } else {
    const minutes = BACKOFF_MINUTES[failures - 1];
    next.nextRetryAt = new Date(now.getTime() + minutes * 60_000).toISOString();
  }
  return next;
}

// Writes the sessionIds the plan saw running into state. A record only comes
// from a session running under the seat's own name, so that seat owns the id.
// Any other seat still holding the same id loses it (marked movedTo), so one
// conversation is never recorded for two seats (B2).
export function applyRecord(state, record) {
  for (const [name, rec] of Object.entries(record)) {
    for (const [other, ss] of Object.entries(state.seats)) {
      if (other !== name && ss.sessionId === rec.sessionId) {
        state.seats[other] = { ...ss, sessionId: null, movedTo: name };
      }
    }
    const prev = state.seats[name] || {};
    state.seats[name] = { ...prev, sessionId: rec.sessionId, cwd: rec.cwd, movedTo: null, failures: 0, nextRetryAt: null, needsAttention: false, waitingOn: null, noConversation: null };
  }
  return state;
}

// The seat that holds a sessionId in state, if any.
export function seatHoldingId(state, sessionId) {
  if (!sessionId) return null;
  for (const [name, ss] of Object.entries(state.seats)) if (ss.sessionId === sessionId) return name;
  return null;
}

// ---------------------------------------------------------------- crew edits

export function addSeat(config, { name, dir, isNew = false }) {
  if (!isValidName(name)) throw new Error(`invalid seat name: ${name} (letters, digits, - and _ only)`);
  if (!path.isAbsolute(dir)) throw new Error(`dir must be absolute: ${dir}`);
  if (config.crew.some((s) => s.name === name)) throw new Error(`${name} is already on the crew list`);
  if (config.door?.name === name) throw new Error(`${name} is the door's name; a seat can't share it`);
  const seat = { name, dir, paused: false };
  if (isNew) seat.new = true;
  config.crew.push(seat);
  return seat;
}

export function removeSeat(config, name) {
  const i = config.crew.findIndex((s) => s.name === name);
  if (i === -1) throw new Error(`${name} is not on the crew list`);
  return config.crew.splice(i, 1)[0];
}

export function setPaused(config, name, paused) {
  const seat = config.crew.find((s) => s.name === name);
  if (!seat) throw new Error(`${name} is not on the crew list`);
  seat.paused = paused;
  return seat;
}

export function clearAttention(state, name) {
  const prev = state.seats[name] || {};
  state.seats[name] = { ...prev, failures: 0, nextRetryAt: null, needsAttention: false, movedTo: null, waitingOn: null, noConversation: null };
  return state.seats[name];
}

// Every running, named, interactive CLI session not already on the list.
// Desktop app sessions, the door and the sessions spawned through it stay
// out, and so does any conversation already recorded for a seat.
export function planImport(config, disc, state = { seats: {} }) {
  const add = [];
  const skip = [];
  const onList = new Set(config.crew.map((s) => s.name));
  const doorServers = disc.processes.filter((p) => p.claude && p.server);
  for (const s of disc.sessions) {
    const label = s.name || s.sessionId || '(unnamed)';
    if (s.kind && s.kind !== 'interactive') { skip.push({ name: label, why: `kind ${s.kind}` }); continue; }
    if (!s.name) { skip.push({ name: label, why: 'no name' }); continue; }
    if (!isValidName(s.name)) { skip.push({ name: s.name, why: 'name not usable as a tmux session name' }); continue; }
    if (onList.has(s.name)) { skip.push({ name: s.name, why: 'already on the list' }); continue; }
    if (config.door.name && s.name === config.door.name) { skip.push({ name: s.name, why: 'the door' }); continue; }
    const proc = disc.processes.find((p) => p.pid === s.pid);
    if (proc?.desktop) { skip.push({ name: s.name, why: 'Desktop app session' }); continue; }
    if (proc && doorServers.some((d) => descendsFrom(proc, d.pid, disc.processes))) {
      skip.push({ name: s.name, why: 'spawned through a remote-control server; add it by hand if it should stay' });
      continue;
    }
    const holder = seatHoldingId(state, s.sessionId);
    if (holder) { skip.push({ name: s.name, why: `its conversation is already recorded for ${holder}` }); continue; }
    if (!s.cwd || !path.isAbsolute(s.cwd)) { skip.push({ name: s.name, why: 'no folder' }); continue; }
    add.push({ name: s.name, dir: s.cwd, sessionId: s.sessionId || null });
  }
  return { add, skip };
}

// ---------------------------------------------------------------- status

export function buildStatus({ config, state, disc }) {
  const seats = config.crew.map((seat) => {
    const ss = state.seats[seat.name] || {};
    const st = disc.ok || disc.sessions.length ? seatStatus(seat, ss, disc) : null;
    return {
      name: seat.name,
      dir: seat.dir,
      running: st ? st.running : null,
      where: st?.where ?? null,
      status: st?.status ?? null,
      renamedTo: st?.renamedTo ?? null,
      paused: seat.paused,
      failures: ss.failures || 0,
      needsAttention: Boolean(ss.needsAttention),
      nextRetryAt: ss.nextRetryAt || null,
      sessionId: ss.sessionId || null,
      movedTo: ss.movedTo || null,
      waitingOn: ss.waitingOn || null,
      listed: st ? st.listed : null,
    };
  });
  const onList = new Set(config.crew.map((s) => s.name));
  const others = disc.sessions.filter((s) => s.name && !onList.has(s.name)).map((s) => s.name);
  return {
    enabled: config.enabled,
    discovery: { trusted: disc.ok, reason: disc.reason, tmuxAvailable: disc.tmuxAvailable },
    door: planDoor(config, disc, state),
    seats,
    notOnList: others,
    keeper: { lastTickAt: state.keeper.lastTickAt || null, lastTickResult: state.keeper.lastTickResult || null },
    lastRecovery: state.lastRecovery,
  };
}
