#!/usr/bin/env node
// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Ask Kit.
// Split public + owner-inbox Ask server:
//   Public listener (default 127.0.0.1:8742):
//     GET|HEAD  /ask                       intake form + MCP connect link
//     GET|HEAD  /ask/<uuid>                shareable-by-link exchange page (noindex)
//     GET|HEAD  /ask/connect               multi-client MCP connection guide
//     GET|HEAD  /ask/mcp                   MCP info JSON (or HTML when Accept: text/html)
//     POST      /ask/mcp                   Streamable HTTP MCP endpoint
//     POST      /ask/api/submissions       create a submission (web / orb)
//     GET|HEAD  /ask/api/submissions/<id>  JSON status + reply
//     GET|HEAD  /healthz                   public readiness probe
//
//   Isolated owner inbox listener (default 127.0.0.1:8743, private network / auth proxy only):
//     GET|HEAD  /ask/inbox (and /)                     owner inbox UI
//     GET|HEAD  /ask/inbox/api/items                   paginated submissions + status counts
//     POST      /ask/inbox/api/items/<id>/reply        post or update owner reply
//     POST      /ask/inbox/api/items/<id>/pass         mark as passed (redacts reply publicly)
//     POST      /ask/inbox/api/items/<id>/unpass       restore passed submission
//     POST      /ask/inbox/api/items/<id>/hide         hide from public view (404s /ask/<id>)
//     POST      /ask/inbox/api/items/<id>/unhide       restore hidden submission
//     POST      /ask/inbox/api/items/<id>/pending      reset non-hidden submission to pending
//     GET|HEAD  /ask/inbox/api/events?after=<seq>      monotonic JSON alert feed
//     GET|HEAD  /ask/inbox/api/events/stream           SSE alert stream (supports Last-Event-ID)
//     GET|HEAD  /healthz                               inbox readiness probe

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createAskMcp, resolveReplyExpectation, resolveToolNames, resolveTopics } from './mcp.mjs';
import { createAlertHub } from './notify.mjs';
import {
  renderAskLanding,
  renderConnectPage,
  renderInboxPage,
  renderMcpBrowserPage,
  renderNotFoundPage,
  renderSubmissionPage,
} from './pages.mjs';
import { isUuid, openAskStore } from './store.mjs';

const MAX_BODY_BYTES = 16 * 1024;
const DEFAULT_RATE_LIMIT = 20;
const DEFAULT_GLOBAL_RATE_LIMIT = 200;
const MAX_SSE_SUBSCRIBERS = 32;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost']);
const CSS_ASSET_RE = /^\/css\/[a-zA-Z0-9._/-]+(?:\?v=[0-9a-f]+)?$/;
const JS_ASSET_RE = /^\/js\/[a-zA-Z0-9._/-]+(?:\?v=[0-9a-f]+)?$/;

function parseBooleanOption(value, label, { allowEnvStrings = false } = {}) {
  if (value === undefined || value === null) return false;
  if (typeof value === 'boolean') return value;
  if (allowEnvStrings && typeof value === 'string') {
    const norm = value.trim().toLowerCase();
    if (norm === '1' || norm === 'true') return true;
    if (norm === '0' || norm === 'false' || norm === '') return false;
  }
  throw new Error(`Invalid ${label}: expected a boolean`);
}

function validateInboxHost(raw) {
  const host = String(raw || '127.0.0.1').trim();
  if (!LOOPBACK_HOSTS.has(host)) {
    throw new Error('Invalid inboxHost: owner inbox listener must bind to loopback (127.0.0.1, ::1, or localhost)');
  }
  return host;
}

export function parseOriginList(raw, label) {
  const origins = new Set();
  if (!raw) return origins;
  const items = Array.isArray(raw) ? raw : String(raw).split(',');
  for (const entry of items) {
    const trimmed = String(entry).trim();
    if (!trimmed) continue;
    if (trimmed.includes('*') || /%2a/i.test(trimmed)) {
      throw new Error(`Invalid ${label}: wildcard origins are not allowed`);
    }
    if (trimmed.includes('%')) {
      throw new Error(`Invalid ${label}: percent-encoded characters are not allowed in origins`);
    }
    let u;
    try {
      u = new URL(trimmed);
    } catch {
      throw new Error(`Invalid ${label}: must be an exact canonical http(s) origin`);
    }
    if (
      (u.protocol !== 'http:' && u.protocol !== 'https:') ||
      u.origin === 'null' ||
      u.username ||
      u.password ||
      u.pathname !== '/' ||
      u.search ||
      u.hash ||
      trimmed.toLowerCase() !== u.origin
    ) {
      throw new Error(`Invalid ${label}: must be an exact canonical http(s) origin without path, query, hash, or credentials`);
    }
    origins.add(u.origin);
  }
  return origins;
}

function validateBaseUrl(raw, label) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw new Error(`Invalid ${label}: must be a valid http(s) URL`);
  }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password) {
    throw new Error(`Invalid ${label}: must use http(s) without credentials`);
  }
  return u.href.replace(/\/$/, '');
}

function validateShellAssets(list, label, shellPath) {
  if (!Array.isArray(list)) {
    throw new Error(`${shellPath}: expected array "assets.${label}"`);
  }
  const re = label === 'css' ? CSS_ASSET_RE : JS_ASSET_RE;
  return list.map((item) => {
    if (typeof item !== 'string' || item.includes('..') || !re.test(item)) {
      throw new Error(`${shellPath}: invalid root-relative asset in assets.${label}`);
    }
    return item;
  });
}

function loadSiteShell(shellPath, { required = false } = {}) {
  if (!shellPath) {
    if (required) {
      throw new Error('--shell / ASK_SHELL_PATH is required (path to site-shell.json)');
    }
    return null;
  }
  const stat = fs.lstatSync(shellPath);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error(`${shellPath}: shell path must be a regular file, not a symlink`);
  }
  const raw = JSON.parse(fs.readFileSync(shellPath, 'utf8'));
  if (!raw || typeof raw.header !== 'string' || typeof raw.footer !== 'string' || !raw.header.trim() || !raw.footer.trim()) {
    throw new Error(`${shellPath}: expected JSON with non-empty string "header" and "footer"`);
  }
  if (!raw.assets || typeof raw.assets !== 'object') {
    throw new Error(`${shellPath}: expected JSON with "assets: { css: [], js: [] }"`);
  }
  const shellOut = {
    header: raw.header,
    footer: raw.footer,
    assets: {
      css: validateShellAssets(raw.assets.css, 'css', shellPath),
      js: validateShellAssets(raw.assets.js, 'js', shellPath),
    },
  };
  if (raw.connect != null) {
    if (typeof raw.connect !== 'object' || Array.isArray(raw.connect)) {
      throw new Error(`${shellPath}: expected object "connect: { css: [], js: [] }"`);
    }
    shellOut.connect = {
      css: validateShellAssets(raw.connect.css ?? [], 'css', shellPath),
      js: validateShellAssets(raw.connect.js ?? [], 'js', shellPath),
    };
  }
  return shellOut;
}

export function loadConfigFile(configPath) {
  const abs = path.resolve(configPath);
  const raw = JSON.parse(fs.readFileSync(abs, 'utf8'));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`${abs}: config must be a JSON object`);
  }
  const baseDir = path.dirname(abs);
  const out = { ...raw };
  if (out.dbPath && out.dbPath !== ':memory:') {
    out.dbPath = path.resolve(baseDir, out.dbPath);
  }
  if (out.shellPath) {
    out.shellPath = path.resolve(baseDir, out.shellPath);
  }
  return out;
}

export function parseArgs(argv) {
  let configPath = process.env.ASK_CONFIG || null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--config') configPath = argv[++i];
  }
  const fromFile = configPath ? loadConfigFile(configPath) : {};
  const o = {
    host: process.env.ASK_HOST || fromFile.host || '127.0.0.1',
    inboxHost: process.env.ASK_INBOX_HOST || fromFile.inboxHost || '127.0.0.1',
    publicPort: Number(process.env.ASK_PUBLIC_PORT ?? fromFile.publicPort ?? 8742),
    inboxPort: Number(process.env.ASK_INBOX_PORT ?? fromFile.inboxPort ?? 8743),
    dbPath: process.env.ASK_DB_PATH || fromFile.dbPath || './wip-ask.sqlite',
    shellPath: process.env.ASK_SHELL_PATH || fromFile.shellPath || null,
    ownerName: process.env.ASK_OWNER_NAME || fromFile.ownerName || 'Site Owner',
    siteName: process.env.ASK_SITE_NAME || fromFile.siteName || null,
    serverName: process.env.ASK_SERVER_NAME || fromFile.serverName || 'wip-ask',
    placeholder: process.env.ASK_PLACEHOLDER || fromFile.placeholder || null,
    replyExpectation: process.env.ASK_REPLY_EXPECTATION ?? fromFile.replyExpectation ?? null,
    topics: fromFile.topics ?? null,
    timeZone: process.env.ASK_TIME_ZONE || fromFile.timeZone || 'UTC',
    publicBase: process.env.ASK_PUBLIC_BASE || fromFile.publicBase || null,
    inboxBase: process.env.ASK_INBOX_BASE || fromFile.inboxBase || null,
    inboxAllowedOrigins: process.env.ASK_INBOX_ALLOWED_ORIGINS || fromFile.inboxAllowedOrigins || null,
    mcpCorsOrigin: process.env.ASK_MCP_CORS_ORIGIN ?? fromFile.mcpCorsOrigin ?? null,
    trustProxy: process.env.ASK_TRUST_PROXY != null
      ? parseBooleanOption(process.env.ASK_TRUST_PROXY, 'ASK_TRUST_PROXY', { allowEnvStrings: true })
      : parseBooleanOption(fromFile.trustProxy, 'trustProxy'),
    webhookUrl: process.env.ASK_ALERT_WEBHOOK_URL || fromFile.webhookUrl || null,
    webhookToken: process.env.ASK_ALERT_WEBHOOK_TOKEN || fromFile.webhookToken || null,
    webhookSecret: process.env.ASK_ALERT_WEBHOOK_SECRET || fromFile.webhookSecret || null,
    rateLimitPer10Min: Number(process.env.ASK_RATE_LIMIT ?? fromFile.rateLimitPer10Min ?? DEFAULT_RATE_LIMIT),
    globalRateLimitPer10Min: Number(process.env.ASK_GLOBAL_RATE_LIMIT ?? fromFile.globalRateLimitPer10Min ?? DEFAULT_GLOBAL_RATE_LIMIT),
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--config') i++;
    else if (a === '--host') o.host = argv[++i];
    else if (a === '--inbox-host') o.inboxHost = argv[++i];
    else if (a === '--public-port') o.publicPort = Number(argv[++i]);
    else if (a === '--inbox-port') o.inboxPort = Number(argv[++i]);
    else if (a === '--db') o.dbPath = argv[++i];
    else if (a === '--shell') o.shellPath = argv[++i];
    else if (a === '--owner-name') o.ownerName = argv[++i];
    else if (a === '--site-name') o.siteName = argv[++i];
    else if (a === '--server-name') o.serverName = argv[++i];
    else if (a === '--public-base') o.publicBase = argv[++i];
    else if (a === '--inbox-base') o.inboxBase = argv[++i];
    else if (a === '--inbox-allowed-origins') o.inboxAllowedOrigins = argv[++i];
    else if (a === '--mcp-cors-origin') o.mcpCorsOrigin = argv[++i];
    else if (a === '--trust-proxy') o.trustProxy = true;
    else if (a === '--webhook-url') o.webhookUrl = argv[++i];
    else if (a === '--rate-limit') o.rateLimitPer10Min = Number(argv[++i]);
    else if (a === '--global-rate-limit') o.globalRateLimitPer10Min = Number(argv[++i]);
  }
  return o;
}

function sendJson(res, status, body, extra = {}) {
  const data = JSON.stringify(body);
  const isHead = res.req?.method === 'HEAD';
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...extra,
  });
  if (isHead) res.end();
  else res.end(data);
}

function sendHtml(res, status, html, extra = {}) {
  const isHead = res.req?.method === 'HEAD';
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(html),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...extra,
  });
  if (isHead) res.end();
  else res.end(html);
}

function isJsonContentType(req) {
  const ct = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  return ct === 'application/json';
}

function readBody(req, maxBytes = MAX_BODY_BYTES) {
  const declaredLen = Number(req.headers['content-length']);
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    return Promise.reject(Object.assign(new Error('Request body too large.'), { status: 413 }));
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let done = false;
    req.on('data', (chunk) => {
      if (done) return;
      total += chunk.length;
      if (total > maxBytes) {
        done = true;
        req.pause();
        reject(Object.assign(new Error('Request body too large.'), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', () => {
      if (done) return;
      done = true;
      reject(Object.assign(new Error('Request read error.'), { status: 400 }));
    });
  });
}

function createWindowLimiter(limit, windowMs = 10 * 60 * 1000) {
  const buckets = new Map();
  return (key) => {
    if (limit <= 0) return true;
    const now = Date.now();
    let entry = buckets.get(key);
    if (!entry || now - entry.start >= windowMs) {
      if (buckets.size > 1024) {
        for (const [k, v] of buckets) {
          if (now - v.start >= windowMs) buckets.delete(k);
        }
      }
      entry = { start: now, count: 0 };
      buckets.set(key, entry);
    }
    entry.count += 1;
    return entry.count <= limit;
  };
}

function clientKey(req, trustProxy) {
  if (trustProxy) {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) {
      const parts = fwd.split(',').map((s) => s.trim()).filter(Boolean);
      if (parts.length) return parts[parts.length - 1];
    }
  }
  return req.socket?.remoteAddress || 'unknown';
}

export async function startAskService(opts = {}) {
  const log = (...a) => process.stderr.write(`[wip-ask] ${a.join(' ')}\n`);
  const host = opts.host || '127.0.0.1';
  const inboxHost = validateInboxHost(opts.inboxHost || '127.0.0.1');
  const publicPort = opts.publicPort ?? 8742;
  const inboxPort = opts.inboxPort ?? 8743;
  const ownerName = opts.ownerName || 'Site Owner';
  const siteName = opts.siteName || ownerName;
  const serverName = opts.serverName || 'wip-ask';
  const timeZone = opts.timeZone || 'UTC';
  const placeholder = opts.placeholder || null;
  const eventSchema = opts.eventSchema || 'wip.ask.alert.v1';

  const siteShell = loadSiteShell(opts.shellPath || null, { required: Boolean(opts.requireShell) });
  const extraInboxOrigins = parseOriginList(opts.inboxAllowedOrigins, 'ASK_INBOX_ALLOWED_ORIGINS');
  const allowedLinkOrigins = parseOriginList(opts.allowedLinkOrigins, 'ASK_ALLOWED_LINK_ORIGINS');
  const resolvedToolNames = resolveToolNames(opts.toolNames);
  const resolvedTopics = resolveTopics(opts.topics);
  const resolvedReplyExpectation = resolveReplyExpectation(opts.replyExpectation);
  let validatedCorsOrigin = null;
  if (opts.mcpCorsOrigin != null && opts.mcpCorsOrigin !== '') {
    const parsedCors = parseOriginList([opts.mcpCorsOrigin], 'ASK_MCP_CORS_ORIGIN');
    if (parsedCors.size !== 1) {
      throw new Error('Invalid ASK_MCP_CORS_ORIGIN: expected a single canonical http(s) origin');
    }
    validatedCorsOrigin = [...parsedCors][0];
  }
  const trustProxy = parseBooleanOption(opts.trustProxy, 'trustProxy');
  const validatedPublicBase = opts.publicBase ? validateBaseUrl(opts.publicBase, 'publicBase') : null;
  const validatedInboxBase = opts.inboxBase ? validateBaseUrl(opts.inboxBase, 'inboxBase') : null;
  const alerts = createAlertHub({
    webhookUrl: opts.webhookUrl || null,
    webhookToken: opts.webhookToken || null,
    webhookSecret: opts.webhookSecret || null,
    headerPrefix: opts.webhookHeaderPrefix === undefined ? 'X-WIP-Ask' : opts.webhookHeaderPrefix,
    log,
  });
  const store = openAskStore(opts.dbPath || ':memory:', { eventSchema });
  const renderers = {
    renderAskLanding,
    renderConnectPage,
    renderInboxPage,
    renderMcpBrowserPage,
    renderNotFoundPage,
    renderSubmissionPage,
    ...(opts.pages || {}),
  };
  const onInboxRequest = typeof opts.onInboxRequest === 'function' ? opts.onInboxRequest : null;
  const resolveBodyEnd = (ctx) => (typeof opts.bodyEnd === 'function' ? opts.bodyEnd(ctx) : (opts.bodyEnd || ''));
  const headExtra = opts.headExtra || '';

  let publicBase = validatedPublicBase;
  let inboxBase = validatedInboxBase;
  let publicOrigin = null;
  let inboxOrigins = new Set(extraInboxOrigins);
  let corsOrigin = validatedCorsOrigin;
  let corsHeaders = null;
  let mcp = null;

  const rateLimitPer10Min = opts.rateLimitPer10Min ?? DEFAULT_RATE_LIMIT;
  const globalRateLimitPer10Min = opts.globalRateLimitPer10Min ?? (rateLimitPer10Min === 0 ? 0 : DEFAULT_GLOBAL_RATE_LIMIT);
  const checkRate = createWindowLimiter(rateLimitPer10Min);
  const checkGlobalRate = createWindowLimiter(globalRateLimitPer10Min);
  const allowWrite = (req) => checkRate(clientKey(req, trustProxy)) && checkGlobalRate('global');

  const frameDenyHeaders = {
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "frame-ancestors 'none'",
  };
  const noindexHeaders = {
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
  };
  const inboxFrameHeaders = {
    ...noindexHeaders,
    ...frameDenyHeaders,
  };

  function isAllowedOrigin(req, expectedOrigin) {
    const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
    if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
      return false;
    }
    const origin = req.headers.origin;
    if (!origin) return true;
    return expectedOrigin instanceof Set ? expectedOrigin.has(origin) : origin === expectedOrigin;
  }

  function isAllowedMcpOrigin(req, allowedOrigin) {
    const origin = req.headers.origin;
    if (origin) return origin === allowedOrigin;
    const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
    return !fetchSite || fetchSite === 'same-origin' || fetchSite === 'none';
  }

  function sendError(res, err) {
    const status = err?.status && Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status >= 500) {
      log(`error ${status}: ${err?.stack || err?.message || err}`);
      return sendJson(res, status, { error: 'Internal server error.' });
    }
    return sendJson(res, status, { error: err.message || 'Request failed.' });
  }

  const pageOpts = (page = 'public', extra = {}) => ({
    publicBase,
    ownerName,
    siteName,
    serverName,
    toolNames: mcp?.toolNames || opts.toolNames || null,
    mcpEndpoint: (page === 'inbox' || page === 'not-found') ? null : `${publicBase}/ask/mcp`,
    placeholder,
    replyExpectation: resolvedReplyExpectation,
    timeZone,
    siteShell,
    headExtra,
    bodyEnd: resolveBodyEnd({ page, publicBase, inboxBase }),
    ...extra,
  });

  const resolveTopicForQuery = (u) => {
    const rawFor = u.searchParams.get('for');
    if (!rawFor) return null;
    return resolvedTopics.bySlug.get(rawFor.trim().toLowerCase()) || null;
  };

  const publicServer = http.createServer(async (req, res) => {
    try {
      if (!mcp) return sendJson(res, 503, { error: 'Starting.' });
      const u = new URL(req.url || '/', 'http://127.0.0.1');
      const p = u.pathname.replace(/\/+$/, '') || '/';
      const isRead = req.method === 'GET' || req.method === 'HEAD';

      if (p === '/healthz' && isRead) {
        return sendJson(res, 200, { ok: true, role: 'public' });
      }

      if (p === '/ask/mcp') {
        const mcpLinkHeaders = { Link: `<${publicBase}/ask/mcp>; rel="mcp"` };
        if (req.method === 'OPTIONS') {
          res.writeHead(204, corsHeaders);
          return res.end();
        }
        if (isRead) {
          const accept = String(req.headers.accept || '');
          if (accept.includes('text/html')) {
            return sendHtml(res, 200, renderers.renderMcpBrowserPage({ ...pageOpts('mcp'), tools: mcp.tools }), { ...frameDenyHeaders, ...mcpLinkHeaders });
          }
          return sendJson(res, 200, {
            name: serverName,
            endpoint: mcp.endpoint,
            transport: 'streamable-http',
            tools: mcp.tools.map((t) => t.name),
          }, { ...corsHeaders, ...mcpLinkHeaders });
        }
        if (req.method === 'POST') {
          if (corsOrigin && !isAllowedMcpOrigin(req, corsOrigin)) {
            return sendJson(res, 403, { error: 'Forbidden origin.' }, corsHeaders);
          }
          if (!isJsonContentType(req)) {
            return sendJson(res, 415, { error: 'Content-Type must be application/json.' }, corsHeaders);
          }
          const raw = await readBody(req);
          let payload;
          try {
            payload = JSON.parse(raw);
          } catch {
            return sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, corsHeaders);
          }
          if (payload?.method === 'tools/call' && payload?.params?.name === mcp.askToolName) {
            if (!allowWrite(req)) {
              return sendJson(res, 429, { jsonrpc: '2.0', id: payload.id ?? null, error: { code: -32000, message: 'Rate limit exceeded. Try again later.' } }, corsHeaders);
            }
          }
          const out = mcp.handleMessage(payload);
          if (out === null) {
            res.writeHead(202, corsHeaders);
            return res.end();
          }
          return sendJson(res, 200, out, corsHeaders);
        }
        return sendJson(res, 405, { error: 'Method not allowed.' }, corsHeaders);
      }

      if (p === '/ask' && isRead) {
        const topic = resolveTopicForQuery(u);
        return sendHtml(res, 200, renderers.renderAskLanding(pageOpts('landing', { topic })), {
          ...frameDenyHeaders,
          Link: `<${publicBase}/ask/mcp>; rel="mcp"`,
        });
      }

      if (p === '/ask/connect' && isRead) {
        const topic = resolveTopicForQuery(u);
        return sendHtml(res, 200, renderers.renderConnectPage(pageOpts('connect', { topic })), {
          ...frameDenyHeaders,
          Link: `<${publicBase}/ask/mcp>; rel="mcp"`,
        });
      }

      if (p === '/ask/api/submissions' && req.method === 'POST') {
        if (!isAllowedOrigin(req, publicOrigin)) {
          return sendJson(res, 403, { error: 'Forbidden origin.' });
        }
        if (!isJsonContentType(req)) {
          return sendJson(res, 415, { error: 'Content-Type must be application/json.' });
        }
        if (!allowWrite(req)) {
          return sendJson(res, 429, { error: 'Too many notes sent recently. Please try again in a few minutes.' });
        }
        const raw = await readBody(req);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          return sendJson(res, 400, { error: 'Invalid JSON.' });
        }
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          return sendJson(res, 400, { error: 'Expected JSON object.' });
        }
        if (body.website && String(body.website).trim()) {
          return sendJson(res, 400, { error: 'Rejected.' });
        }
        const { submission, event } = store.createSubmission(body, { publicBase, inboxBase, allowedLinkOrigins });
        alerts.emit(event);
        return sendJson(res, 201, {
          id: submission.id,
          status: submission.status,
          replyUrl: `${publicBase}/ask/${submission.id}`,
          checkUrl: `${publicBase}/ask/api/submissions/${submission.id}`,
          followUpOf: submission.followUpOf,
          privateNoteSaved: Boolean(submission.privateNote),
        });
      }

      const apiMatch = p.match(/^\/ask\/api\/submissions\/([^/]+)$/);
      if (apiMatch && isRead) {
        const sub = store.getPublicSubmission(apiMatch[1]);
        if (!sub) return sendJson(res, 404, { error: 'Not found.' }, noindexHeaders);
        return sendJson(res, 200, {
          id: sub.id,
          status: sub.status,
          createdAt: sub.createdAt,
          source: sub.source,
          senderName: sub.senderName,
          section: sub.section,
          url: sub.url,
          quote: sub.quote,
          message: sub.message,
          followUpOf: sub.followUpOf,
          replyText: sub.replyText,
          repliedAt: sub.repliedAt,
          replyUrl: `${publicBase}/ask/${sub.id}`,
        }, noindexHeaders);
      }

      const pageMatch = p.match(/^\/ask\/([^/]+)$/);
      if (pageMatch && isUuid(pageMatch[1]) && isRead) {
        const sub = store.getPublicSubmission(pageMatch[1]);
        if (!sub) return sendHtml(res, 404, renderers.renderNotFoundPage(pageOpts('not-found')), inboxFrameHeaders);
        return sendHtml(res, 200, renderers.renderSubmissionPage(sub, pageOpts('submission')), {
          ...inboxFrameHeaders,
          Link: `<${publicBase}/ask/mcp>; rel="mcp"`,
        });
      }

      return sendJson(res, 404, { error: 'Not found.' });
    } catch (err) {
      return sendError(res, err);
    }
  });
  publicServer.headersTimeout = 10_000;
  publicServer.requestTimeout = 15_000;
  publicServer.keepAliveTimeout = 5_000;

  const inboxServer = http.createServer(async (req, res) => {
    try {
      if (!mcp) return sendJson(res, 503, { error: 'Starting.' });
      const u = new URL(req.url || '/', 'http://127.0.0.1');
      const p = u.pathname.replace(/\/+$/, '') || '/';
      const isRead = req.method === 'GET' || req.method === 'HEAD';

      if (p === '/healthz' && isRead) {
        return sendJson(res, 200, { ok: true, role: 'inbox', sseSubscribers: alerts.subscriberCount() }, noindexHeaders);
      }

      if ((p === '/ask/inbox' || p === '/') && isRead) {
        return sendHtml(res, 200, renderers.renderInboxPage(pageOpts('inbox')), inboxFrameHeaders);
      }

      if (onInboxRequest) {
        const handled = await onInboxRequest(req, res, {
          pathname: p,
          isRead,
          noindexHeaders,
          inboxFrameHeaders,
          getCounts: () => store.getCounts(),
        });
        if (handled) return;
      }

      if (p === '/ask/inbox/api/items' && isRead) {
        const status = u.searchParams.get('status');
        const limit = u.searchParams.get('limit');
        const offset = u.searchParams.get('offset');
        return sendJson(res, 200, store.listInbox({ status, limit, offset }), noindexHeaders);
      }

      if (p === '/ask/inbox/api/events' && isRead) {
        const afterSeq = Number(u.searchParams.get('after') || 0);
        const limit = Number(u.searchParams.get('limit') || 100);
        const events = store.listEvents({ afterSeq, limit });
        return sendJson(res, 200, {
          schema: eventSchema,
          after: afterSeq,
          lastSeq: events.length ? events[events.length - 1].seq : afterSeq,
          events,
        }, noindexHeaders);
      }

      if (p === '/ask/inbox/api/events/stream' && isRead) {
        if (alerts.subscriberCount() >= MAX_SSE_SUBSCRIBERS) {
          return sendJson(res, 503, { error: 'Too many active event streams.' }, noindexHeaders);
        }
        if (req.method === 'HEAD') {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            'X-Accel-Buffering': 'no',
            ...noindexHeaders,
          });
          return res.end();
        }
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
          ...noindexHeaders,
        });
        res.write(': connected\n\n');
        const after = Math.max(0, Math.floor(Number(req.headers['last-event-id'] || u.searchParams.get('after') || 0) || 0));
        if (after > 0) {
          let cursor = after;
          while (true) {
            const batch = store.listEvents({ afterSeq: cursor, limit: 200 });
            if (!batch.length) break;
            for (const ev of batch) {
              res.write(`id: ${ev.seq}\nevent: ${ev.event}\ndata: ${JSON.stringify(ev)}\n\n`);
              cursor = ev.seq;
            }
            if (batch.length < 200) break;
          }
        }
        const unsub = alerts.subscribe(res);
        const ka = setInterval(() => { try { res.write(': ping\n\n'); } catch {} }, 25000);
        let cleaned = false;
        const cleanup = () => {
          if (cleaned) return;
          cleaned = true;
          clearInterval(ka);
          unsub();
        };
        req.on('close', cleanup);
        res.on('close', cleanup);
        res.on('error', cleanup);
        return;
      }

      const actionMatch = p.match(/^\/ask\/inbox\/api\/items\/([^/]+)\/(reply|pass|hide|unhide|unpass|pending)$/);
      if (actionMatch && req.method === 'POST') {
        if (!isAllowedOrigin(req, inboxOrigins)) {
          return sendJson(res, 403, { error: 'Forbidden origin.' }, noindexHeaders);
        }
        const [, id, action] = actionMatch;
        if (action === 'reply') {
          if (!isJsonContentType(req)) {
            return sendJson(res, 415, { error: 'Content-Type must be application/json.' }, noindexHeaders);
          }
          const raw = await readBody(req);
          let body;
          try { body = JSON.parse(raw); } catch { return sendJson(res, 400, { error: 'Invalid JSON.' }, noindexHeaders); }
          if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return sendJson(res, 400, { error: 'Expected JSON object.' }, noindexHeaders);
          }
          const { submission, event } = store.replySubmission(id, body.reply ?? body.text, { publicBase });
          alerts.emit(event);
          return sendJson(res, 200, { ok: true, item: submission }, noindexHeaders);
        }
        if (action === 'unhide') {
          const { submission, event } = store.unhideSubmission(id, { publicBase });
          alerts.emit(event);
          return sendJson(res, 200, { ok: true, item: submission }, noindexHeaders);
        }
        if (action === 'unpass') {
          const { submission, event } = store.unpassSubmission(id, { publicBase });
          alerts.emit(event);
          return sendJson(res, 200, { ok: true, item: submission }, noindexHeaders);
        }
        const statusMap = { pass: 'passed', hide: 'hidden', pending: 'pending' };
        const { submission, event } = store.setStatus(id, statusMap[action], { publicBase });
        alerts.emit(event);
        return sendJson(res, 200, { ok: true, item: submission }, noindexHeaders);
      }

      return sendJson(res, 404, { error: 'Not found.' }, noindexHeaders);
    } catch (err) {
      return sendError(res, err);
    }
  });
  inboxServer.headersTimeout = 10_000;
  inboxServer.keepAliveTimeout = 5_000;
  inboxServer.requestTimeout = 0;

  await Promise.all([
    new Promise((resolve) => publicServer.listen(publicPort, host, resolve)),
    new Promise((resolve) => inboxServer.listen(inboxPort, inboxHost, resolve)),
  ]);

  const pubAddr = publicServer.address();
  const inbAddr = inboxServer.address();
  const fmtHost = (h) => (h.includes(':') ? `[${h}]` : h);
  const publicUrl = `http://${fmtHost(host === '0.0.0.0' ? '127.0.0.1' : host)}:${pubAddr.port}`;
  const inboxUrl = `http://${fmtHost(inboxHost)}:${inbAddr.port}`;

  publicBase = publicBase || publicUrl;
  inboxBase = inboxBase || inboxUrl;
  publicOrigin = new URL(publicBase).origin;
  inboxOrigins.add(new URL(inboxBase).origin);

  corsOrigin = validatedCorsOrigin ?? publicOrigin;
  corsHeaders = {
    'Access-Control-Allow-Origin': corsOrigin,
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept, MCP-Protocol-Version',
  };
  mcp = createAskMcp({
    store,
    alerts,
    publicBase,
    inboxBase,
    ownerName,
    siteName,
    serverName,
    toolNames: resolvedToolNames,
    allowedLinkOrigins,
    topics: resolvedTopics,
    replyExpectation: resolvedReplyExpectation,
  });

  log(`public listening on ${publicUrl} | inbox listening on ${inboxUrl}`);

  async function close() {
    alerts.close();
    await Promise.all([
      new Promise((resolve) => publicServer.close(resolve)),
      new Promise((resolve) => inboxServer.close(resolve)),
    ]);
    store.close();
  }

  return {
    publicHost: pubAddr.address,
    inboxHost: inbAddr.address,
    publicPort: pubAddr.port,
    inboxPort: inbAddr.port,
    publicUrl,
    inboxUrl,
    publicBase,
    inboxBase,
    close,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const opts = parseArgs(process.argv.slice(2));
  const svc = await startAskService(opts);
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await svc.close();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
