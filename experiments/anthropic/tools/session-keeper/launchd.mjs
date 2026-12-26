// wip-session-keeper: the one LaunchAgent that runs a tick every couple of
// minutes. Written and loaded only by `on`; unloaded and disabled by `off`.
// MIT.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanEnv } from './core.mjs';

export const DEFAULT_LABEL = 'computer.wip.session-keeper';
const LABEL_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;

// The label comes from WIP_SESSION_KEEPER_LABEL (tests and fixtures use their
// own); the plist folder from WIP_SESSION_KEEPER_AGENTS_DIR.
export function agentPaths(env = process.env) {
  const label = env.WIP_SESSION_KEEPER_LABEL || DEFAULT_LABEL;
  if (!LABEL_RE.test(label)) throw new Error(`invalid LaunchAgent label: ${label}`);
  const home = env.HOME || os.homedir();
  const dir = env.WIP_SESSION_KEEPER_AGENTS_DIR || path.join(home, 'Library', 'LaunchAgents');
  return { label, dir, plist: path.join(dir, `${label}.plist`) };
}

// The first executable `name` on PATH, as an absolute path, or null.
export function resolveBin(name, PATH = process.env.PATH || '') {
  for (const dir of PATH.split(':')) {
    if (!dir || !path.isAbsolute(dir)) continue;
    const file = path.join(dir, name);
    try {
      fs.accessSync(file, fs.constants.X_OK);
      if (fs.statSync(file).isFile()) return file;
    } catch { /* not here */ }
  }
  return null;
}

// The LaunchAgent's whole environment: launchd starts jobs with almost
// nothing, so PATH is built from where claude, tmux and node live on this
// machine. Seats get their own environment from the login shell, not this.
export function launchEnv({ env = process.env, bins, lang = 'en_US.UTF-8' }) {
  const dirs = [];
  for (const b of [bins.claude, bins.tmux, bins.node]) {
    const d = path.dirname(b);
    if (!dirs.includes(d)) dirs.push(d);
  }
  for (const d of ['/usr/bin', '/bin', '/usr/sbin', '/sbin']) if (!dirs.includes(d)) dirs.push(d);
  const out = {
    HOME: env.HOME || os.homedir(),
    USER: env.USER || os.userInfo().username,
    LANG: lang,
    PATH: dirs.join(':'),
  };
  for (const k of ['WIP_SESSION_KEEPER_HOME', 'WIP_SESSION_KEEPER_LOG_DIR', 'WIP_SESSION_KEEPER_PROJECTS_DIR', 'CLAUDE_CONFIG_DIR']) {
    if (env[k]) out[k] = env[k];
  }
  return out;
}

function xml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function buildPlist({ label, node, cli, env, logDir, intervalSeconds = 120 }) {
  const str = (s) => `<string>${xml(s)}</string>`;
  const envXml = Object.entries(env).map(([k, v]) => `\t\t<key>${xml(k)}</key>\n\t\t${str(v)}`).join('\n');
  const log = path.join(logDir, 'launchd.log');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>Label</key>
\t${str(label)}
\t<key>ProgramArguments</key>
\t<array>
\t\t${str(node)}
\t\t${str(cli)}
\t\t${str('tick')}
\t</array>
\t<key>EnvironmentVariables</key>
\t<dict>
${envXml}
\t</dict>
\t<key>StartInterval</key>
\t<integer>${Math.max(30, Math.round(intervalSeconds))}</integer>
\t<key>RunAtLoad</key>
\t<true/>
\t<key>AbandonProcessGroup</key>
\t<true/>
\t<key>StandardOutPath</key>
\t${str(log)}
\t<key>StandardErrorPath</key>
\t${str(log)}
</dict>
</plist>
`;
}

// A1: the door reads its settings once, at start, and refuses phone spawns
// if that file changes later. So it gets its own file, written here, with
// only defaultMode copied from the user's settings (read, never written).
export function writeDoorSettings({ keeperDir, claudeSettings }) {
  let defaultMode = null;
  try {
    defaultMode = JSON.parse(fs.readFileSync(claudeSettings, 'utf8'))?.permissions?.defaultMode || null;
  } catch { /* no user settings: the door uses Claude Code's defaults */ }
  const file = path.join(keeperDir, 'door-settings.json');
  const text = `${JSON.stringify(defaultMode ? { permissions: { defaultMode } } : {}, null, 2)}\n`;
  // A running door refuses phone spawns once its settings file changes, so
  // the file is written only when its content would differ.
  let current = null;
  try { current = fs.readFileSync(file, 'utf8'); } catch { /* none yet */ }
  if (current === text) return { file, defaultMode, changed: false };
  fs.mkdirSync(keeperDir, { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, { mode: 0o600 });
  fs.renameSync(tmp, file);
  return { file, defaultMode, changed: current !== null };
}

// Runs `tick --dry-run --json` with exactly the LaunchAgent's environment
// and nothing else (as `env -i` would). `on` refuses to load if this fails.
// Untrusted discovery fails the preflight too (the agent would load and then
// do nothing); `force` accepts an untrusted one, never a dry run that can't run.
export function preflight({ node, cli, env, force = false }) {
  const r = spawnSync(node, [cli, 'tick', '--dry-run', '--json'], { env, encoding: 'utf8', timeout: 60_000 });
  if (r.error) return { ok: false, reason: `the dry run could not start: ${r.error.code || r.error.message}` };
  if (r.status !== 0) return { ok: false, reason: `the dry run exited ${r.status}: ${(r.stderr || '').trim().slice(0, 500)}` };
  let plan;
  try { plan = JSON.parse(r.stdout); } catch { return { ok: false, reason: 'the dry run printed no plan' }; }
  if (!plan.trusted && (!force || /could not run|ENOENT/.test(plan.reason || ''))) {
    return { ok: false, reason: `discovery is untrusted under the LaunchAgent's environment: ${plan.reason}${force ? '' : ' (--force loads anyway, unless a command could not run)'}` };
  }
  return { ok: true, plan };
}

export function makeLaunchctl(env = process.env) {
  const uid = process.getuid();
  const run = (args) => {
    const r = spawnSync('launchctl', args, { env: cleanEnv(env), encoding: 'utf8', timeout: 20_000 });
    return { ok: !r.error && r.status === 0, status: r.status, out: (r.stdout || '').trim(), err: (r.stderr || r.error?.message || '').trim() };
  };
  const target = (label) => `gui/${uid}/${label}`;
  return {
    loaded: (label) => run(['print', target(label)]).ok,
    bootstrap: (plist) => run(['bootstrap', `gui/${uid}`, plist]),
    bootout: (label) => run(['bootout', target(label)]),
    enable: (label) => run(['enable', target(label)]),
    disable: (label) => run(['disable', target(label)]),
  };
}

export function writePlist(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, { mode: 0o644 });
  fs.renameSync(tmp, file);
}
