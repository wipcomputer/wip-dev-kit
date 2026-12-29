// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Barbary Kit.
// Identity parsing, canonical origin/CSRF validation, and live SSE/MCP session revocation.

const LOGIN_RE = /^[a-z0-9][a-z0-9._@+-]{0,253}$/;
const SAFE_CONTROL_RE = /[\r\n\0]/;

export function normalizeLogin(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || SAFE_CONTROL_RE.test(trimmed) || !LOGIN_RE.test(trimmed)) return null;
  return trimmed;
}

function singleHeader(req, name) {
  const val = req.headers?.[name];
  if (Array.isArray(val)) return val.length === 1 ? val[0] : '';
  return typeof val === 'string' ? val : '';
}

function cleanDisplay(raw, maxLen = 80) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\0]/g, ' ').trim().slice(0, maxLen);
}

/**
 * Extract Tailscale identity headers injected by an isolated Tailscale Serve sidecar.
 * Must only be called on a listener bound to an owner-only Unix domain socket or isolated
 * container network namespace. Returns null when identity is missing (e.g., tagged clients),
 * so callers fail closed with 403.
 */
export function parseTailscaleIdentity(req) {
  const rawLogin = singleHeader(req, 'tailscale-user-login');
  const login = normalizeLogin(rawLogin);
  if (!login) return null;
  const name = cleanDisplay(singleHeader(req, 'tailscale-user-name')) || login;
  const picRaw = cleanDisplay(singleHeader(req, 'tailscale-user-profile-pic'), 500);
  let profilePic = null;
  if (picRaw) {
    try {
      const u = new URL(picRaw);
      if (u.protocol === 'https:') profilePic = u.href;
    } catch {}
  }
  return { login, name, profilePic };
}

/**
 * Validate a strict canonical http(s) origin with no path, query, fragment, credentials,
 * wildcards, or percent-encoding.
 */
export function validateCanonicalOrigin(raw, label = 'origin', { requireHttps = false } = {}) {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new Error(`Invalid ${label}: must be a non-empty origin URL`);
  }
  const value = raw.trim();
  if (value.includes('*') || value.includes('%') || SAFE_CONTROL_RE.test(value)) {
    throw new Error(`Invalid ${label}: wildcards, percent-encoding, and control characters are disallowed`);
  }
  let u;
  try {
    u = new URL(value);
  } catch {
    throw new Error(`Invalid ${label}: malformed URL`);
  }
  if (requireHttps && u.protocol !== 'https:') {
    throw new Error(`Invalid ${label}: must use https://`);
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    throw new Error(`Invalid ${label}: must use http:// or https://`);
  }
  if (u.username || u.password) {
    throw new Error(`Invalid ${label}: credentials are disallowed`);
  }
  if (u.pathname !== '/' || u.search || u.hash) {
    throw new Error(`Invalid ${label}: must not include path, query, or fragment`);
  }
  const normalized = u.origin;
  if (value !== normalized && value !== `${normalized}/`) {
    throw new Error(`Invalid ${label}: must already be in canonical origin form`);
  }
  return normalized;
}

export function buildOriginAllowlist(primaryOrigin, extras = []) {
  const allow = new Set();
  if (primaryOrigin) allow.add(validateCanonicalOrigin(primaryOrigin, 'primaryOrigin'));
  for (const item of extras) {
    if (item) allow.add(validateCanonicalOrigin(item, 'allowedOrigin'));
  }
  return allow;
}

/**
 * Enforce Sec-Fetch-Site and exact Origin allowlist on mutations and browser MCP calls.
 * Non-browser CLI/MCP callers without Origin and without cross-site Sec-Fetch-Site are allowed.
 * When Origin is present, it must exactly match allowedOrigins.
 */
export function isTrustedMutationOrigin(req, allowedOrigins) {
  const fetchSite = singleHeader(req, 'sec-fetch-site').trim().toLowerCase();
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
    return false;
  }
  const rawOrigin = singleHeader(req, 'origin').trim();
  if (!rawOrigin) {
    return true;
  }
  try {
    const origin = validateCanonicalOrigin(rawOrigin, 'Origin');
    return allowedOrigins.has(origin);
  } catch {
    return false;
  }
}

export function isLoopbackHost(host) {
  if (typeof host !== 'string') return false;
  const trimmed = host.trim().toLowerCase();
  return trimmed === '127.0.0.1' || trimmed === '::1' || trimmed === '[::1]' || trimmed === 'localhost';
}

/**
 * Tracks active SSE/MCP streams per Tailscale member login so revoking a member
 * immediately closes all live connections for that identity.
 */
export function createSessionRegistry() {
  const byUser = new Map();

  function register(login, res) {
    const key = normalizeLogin(login);
    if (!key || !res) return () => {};
    let set = byUser.get(key);
    if (!set) {
      set = new Set();
      byUser.set(key, set);
    }
    set.add(res);
    const cleanup = () => {
      const current = byUser.get(key);
      if (!current) return;
      current.delete(res);
      if (current.size === 0) byUser.delete(key);
    };
    res.once('close', cleanup);
    res.once('finish', cleanup);
    res.once('error', cleanup);
    return cleanup;
  }

  function terminateUser(login) {
    const key = normalizeLogin(login);
    if (!key) return 0;
    const set = byUser.get(key);
    if (!set) return 0;
    const targets = [...set];
    byUser.delete(key);
    for (const res of targets) {
      try {
        if (!res.writableEnded) res.end();
      } catch {}
      try {
        res.destroy();
      } catch {}
    }
    return targets.length;
  }

  function countForUser(login) {
    const key = normalizeLogin(login);
    return key ? (byUser.get(key)?.size || 0) : 0;
  }

  function totalCount() {
    let total = 0;
    for (const set of byUser.values()) total += set.size;
    return total;
  }

  function closeAll() {
    for (const key of [...byUser.keys()]) terminateUser(key);
  }

  return { register, terminateUser, countForUser, totalCount, closeAll };
}
