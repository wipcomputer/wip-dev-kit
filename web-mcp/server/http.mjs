// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Web MCP Kit.
// Strictly read-only Streamable HTTP transport for /mcp (supports 2026-07-28 and 2025-11-25/06-18/03-26).

import http from 'node:http';
import { DISCOVER_VERSIONS, MODERN_VERSION, VERSION, handle, log, toolDefs } from './core.mjs';

const MAX_BATCH = 20;
const MAX_BUCKETS = 1024;
const NO_BATCH_VERSIONS = new Set([MODERN_VERSION, '2025-11-25', '2025-06-18']);
const NAMED_METHODS = new Set(['tools/call', 'resources/read', 'prompts/get']);
const isPlainObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const decodeHeaderName = (raw) => { try { return decodeURIComponent(String(raw)); } catch { return null; } };
const escHtml = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

function matchAcceptQ(accept, mediaType) {
  const [targetType, targetSub] = mediaType.toLowerCase().split('/');
  let bestSpec = 0;
  let bestQ = 0;
  for (const part of String(accept || '').toLowerCase().split(',')) {
    const [rawRange, ...params] = part.trim().split(';');
    const [rType, rSub] = rawRange.trim().split('/');
    if (!rType || !rSub) continue;
    let spec = 0;
    if (rType === targetType && rSub === targetSub) spec = 3;
    else if (rType === targetType && rSub === '*') spec = 2;
    else if (rType === '*' && rSub === '*') spec = 1;
    if (!spec) continue;
    let q = 1;
    for (const p of params) {
      const m = p.trim().match(/^q\s*=\s*([0-9.]+)$/);
      if (m) q = Number.isFinite(Number(m[1])) ? Number(m[1]) : 0;
    }
    if (spec > bestSpec || (spec === bestSpec && q > bestQ)) {
      bestSpec = spec;
      bestQ = q;
    }
  }
  return bestSpec ? bestQ : 0;
}

function hasExplicitMedia(accept, mediaType) {
  const target = mediaType.toLowerCase();
  return String(accept || '').toLowerCase().split(',').some((part) => part.trim().split(';')[0].trim() === target);
}

function createRateLimiter(limitPerMin) {
  const buckets = new Map();
  return (key) => {
    const now = Date.now();
    const winStart = now - 60000;
    let b = buckets.get(key);
    if (!b || b.reset <= winStart) {
      if (buckets.size >= MAX_BUCKETS) {
        for (const [k, v] of buckets) {
          if (v.reset <= winStart) buckets.delete(k);
        }
        if (buckets.size >= MAX_BUCKETS) buckets.delete(buckets.keys().next().value);
      }
      b = { count: 0, reset: now };
      buckets.set(key, b);
    }
    b.count++;
    return b.count <= limitPerMin;
  };
}

function sendJson(res, status, body, extraHeaders = {}) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(data);
}

function readJsonBody(req, maxBytes) {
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
        reject({ status: 413, message: 'Request body too large', closeConnection: true });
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
      reject({ status: 400, message: 'Request read error' });
    });
  });
}

function renderHtmlPage(site, endpoint, servingOrigin) {
  const tools = toolDefs(site);
  const host = new URL(site.cfg.baseUrl).host;
  const stats = `${site.entries.length} entr${site.entries.length === 1 ? 'y' : 'ies'}` +
    (site.graph ? ` · ${site.graph.nodes.size} graph nodes · ${site.graph.edges.length} links` : '');
  const toolRows = tools.map((t) => `<li><code>${escHtml(t.name)}</code>: ${escHtml(t.description)}</li>`).join('\n');
  const slug = site.cfg.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'site';
  const surfaceLinks = [
    ['/', 'Site'],
    ['/index.md', 'index.md'],
    ['/api', 'api'],
    ['/sitemap.md', 'sitemap.md'],
    ['/llms.txt', 'llms.txt'],
    ['/skills.md', 'skills.md'],
    ['/rss.xml', 'rss.xml'],
  ].map(([href, label]) => `<a href="${escHtml(servingOrigin + href)}">${escHtml(label)}</a>`).join(' · ');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(site.cfg.name)}: MCP Server</title>
<style>
  body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; max-width: 720px; margin: 48px auto; padding: 0 20px; line-height: 1.6; color: #111; background: #fff; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.12em; margin: 28px 0 8px; color: #555; }
  p, li { font-size: 13px; }
  pre, code { background: #f4f4f6; border-radius: 4px; }
  code { padding: 1px 5px; }
  pre { padding: 12px 14px; overflow-x: auto; font-size: 12px; }
  a { color: #111; }
  .meta { color: #555; font-size: 12px; }
  @media (prefers-color-scheme: dark) {
    body { color: #eee; background: #111; }
    h2, .meta { color: #aaa; }
    pre, code { background: #1e1e22; }
    a { color: #eee; }
  }
</style>
</head>
<body>
  <h1>${escHtml(site.cfg.name)}: MCP Server</h1>
  <p>${escHtml(site.cfg.description || 'Read-only Model Context Protocol endpoint.')}</p>
  <p class="meta">Read-only · No authentication · Streamable HTTP (${escHtml(DISCOVER_VERSIONS.slice(0, 3).join(', '))}) · ${escHtml(stats)}</p>
  <h2>Endpoint</h2>
  <pre>${escHtml(endpoint)}</pre>
  <h2>Connect</h2>
  <ul>
    <li><strong>Claude (web / desktop custom connector):</strong> Settings → Connectors → Add custom connector → paste <code>${escHtml(endpoint)}</code>.</li>
    <li><strong>Claude Code:</strong> <code>claude mcp add --transport http ${escHtml(slug)} ${escHtml(endpoint)}</code></li>
    <li><strong>Cursor / Codex:</strong> Add <code>${escHtml(endpoint)}</code> as a remote Streamable HTTP MCP server.</li>
  </ul>
  <h2>Read-Only Tools</h2>
  <ul>${toolRows}</ul>
  <p>Resource template: <code>entry://${escHtml(host)}/{id}</code> (Markdown).</p>
  <h2>Discovery Surfaces</h2>
  <p>${surfaceLinks}</p>
</body>
</html>
`;
}

function getDocsPayload(site, endpoint, servingOrigin) {
  const host = new URL(site.cfg.baseUrl).host;
  const tools = toolDefs(site).map((t) => t.name);
  return {
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method not allowed. Send Streamable HTTP JSON-RPC POST requests to /mcp.' },
    documentation: {
      endpoint,
      api: `${servingOrigin}/api`,
      llms_txt: `${servingOrigin}/llms.txt`,
      sitemap_md: `${servingOrigin}/sitemap.md`,
      supported_versions: DISCOVER_VERSIONS,
      required_headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      tools,
      resource_template: `entry://${host}/{id}`,
      example_payloads: {
        discover: { jsonrpc: '2.0', id: 1, method: 'server/discover', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': MODERN_VERSION, 'io.modelcontextprotocol/clientCapabilities': {} } } },
        initialize: { jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'client', version: '1.0' } } },
        list_tools: { jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} },
        list_resources: { jsonrpc: '2.0', id: 4, method: 'resources/list', params: {} },
        search: { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'search', arguments: { query: 'music' } } },
      },
    },
    id: null,
  };
}

function expectedMcpName(msg) {
  if (msg.method === 'tools/call' || msg.method === 'prompts/get') return msg.params?.name;
  if (msg.method === 'resources/read') return msg.params?.uri;
  return undefined;
}

export function createHttpServer(state, opts = {}) {
  if (!state.readOnlyHttp || state.hasOwnerTools) {
    throw new Error('HTTP mode requires a strictly read-only state without owner tools.');
  }
  const servingRaw = opts.servingOrigin || state.cfg.origin;
  const parsedServing = new URL(servingRaw);
  if (parsedServing.protocol !== 'http:' && parsedServing.protocol !== 'https:') {
    throw new Error(`servingOrigin must be http(s): ${servingRaw}`);
  }
  const allowedOrigin = parsedServing.origin;
  const maxBodyBytes = opts.maxBodyBytes || 65536;
  const allowReq = createRateLimiter(opts.rateLimitPerMin || 120);

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', allowedOrigin);
      const pathname = url.pathname;
      const endpoint = `${allowedOrigin}/mcp`;

      const origin = req.headers.origin;
      const corsHeaders = {};
      if (origin !== undefined) {
        if (origin !== allowedOrigin) {
          sendJson(res, 403, { error: 'Invalid Origin' });
          return;
        }
        corsHeaders['Access-Control-Allow-Origin'] = allowedOrigin;
        corsHeaders.Vary = 'Origin';
      }

      if (pathname === '/healthz' && req.method === 'GET') {
        await state.fresh();
        const s = state.site;
        sendJson(res, 200, {
          ok: true,
          site: s.cfg.name,
          release: state.releaseId,
          entries: s.entries.length,
          graph: s.graph ? { nodes: s.graph.nodes.size, edges: s.graph.edges.length } : null,
          runtimeVersion: VERSION,
        }, corsHeaders);
        return;
      }

      if (pathname !== '/mcp') {
        sendJson(res, 404, { error: 'Not found' }, corsHeaders);
        return;
      }

      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          Allow: 'GET, POST, OPTIONS',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name',
          ...corsHeaders,
        });
        res.end();
        return;
      }

      if (req.method === 'DELETE') {
        sendJson(res, 405, { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Method not allowed. This server is stateless.' } }, { Allow: 'GET, POST, OPTIONS', ...corsHeaders });
        return;
      }

      if (req.method === 'GET') {
        await state.fresh();
        const accept = req.headers.accept || '';
        const htmlQ = matchAcceptQ(accept, 'text/html');
        const sseQ = matchAcceptQ(accept, 'text/event-stream');
        const jsonQ = matchAcceptQ(accept, 'application/json');
        if (hasExplicitMedia(accept, 'text/html') && htmlQ > 0 && htmlQ >= sseQ && htmlQ >= jsonQ) {
          const html = renderHtmlPage(state.site, endpoint, allowedOrigin);
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Length': Buffer.byteLength(html),
            'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            ...corsHeaders,
          });
          res.end(html);
          return;
        }
        sendJson(res, 405, getDocsPayload(state.site, endpoint, allowedOrigin), { Allow: 'POST, OPTIONS', ...corsHeaders });
        return;
      }

      if (req.method !== 'POST') {
        sendJson(res, 405, { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Method not allowed.' } }, { Allow: 'GET, POST, OPTIONS', ...corsHeaders });
        return;
      }

      if (!allowReq(req.socket.remoteAddress || 'unknown')) {
        sendJson(res, 429, { error: 'Too many requests' }, corsHeaders);
        return;
      }

      const accept = req.headers.accept;
      if (accept !== undefined && matchAcceptQ(accept, 'application/json') <= 0) {
        sendJson(res, 406, { error: 'Accept header must allow application/json' }, corsHeaders);
        return;
      }

      const ctype = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (ctype !== 'application/json') {
        sendJson(res, 415, { error: 'Content-Type must be application/json' }, corsHeaders);
        return;
      }

      const declaredLen = Number(req.headers['content-length']);
      if (Number.isFinite(declaredLen) && declaredLen > maxBodyBytes) {
        sendJson(res, 413, { error: 'Request body too large' }, corsHeaders);
        return;
      }

      const protoHeader = req.headers['mcp-protocol-version'];
      if (protoHeader !== undefined && !DISCOVER_VERSIONS.includes(String(protoHeader))) {
        sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32022, message: `Unsupported protocol version: ${protoHeader}`, data: { supportedVersions: DISCOVER_VERSIONS } } }, corsHeaders);
        return;
      }

      let rawBody;
      try {
        rawBody = await readJsonBody(req, maxBodyBytes);
      } catch (err) {
        if (err.closeConnection) {
          res.once('finish', () => req.destroy());
          sendJson(res, err.status || 413, { error: err.message || 'Request body too large' }, { Connection: 'close', ...corsHeaders });
        } else {
          sendJson(res, err.status || 400, { error: err.message || 'Bad request' }, corsHeaders);
        }
        return;
      }

      let msg;
      try {
        msg = JSON.parse(rawBody);
      } catch {
        sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, corsHeaders);
        return;
      }

      const methodHeader = req.headers['mcp-method'];
      const nameHeader = req.headers['mcp-name'];

      if (Array.isArray(msg)) {
        if (msg.length === 0 || msg.length > MAX_BATCH) {
          sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid batch size' } }, corsHeaders);
          return;
        }
        if (methodHeader !== undefined || nameHeader !== undefined) {
          sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32020, message: 'Mcp-Method and Mcp-Name headers are not valid on batch requests' } }, corsHeaders);
          return;
        }
        if (protoHeader !== undefined && NO_BATCH_VERSIONS.has(String(protoHeader))) {
          sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Batch requests are not supported in this protocol version' } }, corsHeaders);
          return;
        }
        for (const item of msg) {
          const itemMeta = isPlainObj(item?.params?._meta) ? item.params._meta : null;
          const rawItemVer = itemMeta ? itemMeta['io.modelcontextprotocol/protocolVersion'] : undefined;
          if (rawItemVer === undefined) continue;
          if (typeof rawItemVer !== 'string' || !DISCOVER_VERSIONS.includes(rawItemVer)) {
            sendJson(res, 400, { jsonrpc: '2.0', id: item?.id ?? null, error: { code: -32022, message: 'Unsupported protocol version', data: { supportedVersions: DISCOVER_VERSIONS } } }, corsHeaders);
            return;
          }
          if (protoHeader !== undefined && String(protoHeader) !== rawItemVer) {
            sendJson(res, 400, { jsonrpc: '2.0', id: item?.id ?? null, error: { code: -32020, message: 'MCP-Protocol-Version header does not match body protocolVersion' } }, corsHeaders);
            return;
          }
          if (NO_BATCH_VERSIONS.has(rawItemVer)) {
            sendJson(res, 400, { jsonrpc: '2.0', id: item?.id ?? null, error: { code: -32600, message: 'Batch requests are not supported in this protocol version' } }, corsHeaders);
            return;
          }
        }
        const out = (await Promise.all(msg.map((m) => handle(state, m && typeof m === 'object' ? m : {}, { protocolVersion: protoHeader ? String(protoHeader) : null })))).filter(Boolean);
        if (!out.length) {
          res.writeHead(202, { 'Cache-Control': 'no-store', ...corsHeaders });
          res.end();
          return;
        }
        const respVer = protoHeader ? String(protoHeader) : DISCOVER_VERSIONS[0];
        sendJson(res, 200, out, { 'MCP-Protocol-Version': respVer, ...corsHeaders });
        return;
      }

      if (!isPlainObj(msg)) {
        sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } }, corsHeaders);
        return;
      }

      const meta = isPlainObj(msg.params?._meta) ? msg.params._meta : null;
      const rawBodyVer = meta ? meta['io.modelcontextprotocol/protocolVersion'] : undefined;
      if (rawBodyVer !== undefined && (typeof rawBodyVer !== 'string' || !DISCOVER_VERSIONS.includes(rawBodyVer))) {
        sendJson(res, 400, { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32022, message: 'Unsupported protocol version', data: { supportedVersions: DISCOVER_VERSIONS } } }, corsHeaders);
        return;
      }
      const bodyVer = rawBodyVer;
      if (protoHeader !== undefined && bodyVer !== undefined && String(protoHeader) !== bodyVer) {
        sendJson(res, 400, { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32020, message: 'MCP-Protocol-Version header does not match body protocolVersion' } }, corsHeaders);
        return;
      }

      const reqVer = protoHeader ? String(protoHeader) : (bodyVer || (msg.method === 'server/discover' ? MODERN_VERSION : null));
      const isModern = reqVer === MODERN_VERSION;
      const isNamedMethod = NAMED_METHODS.has(msg.method);
      const targetName = expectedMcpName(msg);
      const isRequest = msg.id !== undefined && msg.id !== null;

      if (isModern) {
        if (methodHeader === undefined || String(methodHeader) !== msg.method) {
          sendJson(res, 400, { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32020, message: 'Mcp-Method header is required and must match body method' } }, corsHeaders);
          return;
        }
        if (isNamedMethod) {
          const decoded = nameHeader !== undefined ? decodeHeaderName(nameHeader) : null;
          if (decoded === null || typeof targetName !== 'string' || decoded !== targetName) {
            sendJson(res, 400, { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32020, message: 'Mcp-Name header is required and must match body name/uri' } }, corsHeaders);
            return;
          }
        } else if (nameHeader !== undefined) {
          sendJson(res, 400, { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32020, message: 'Mcp-Name header is not allowed for this method' } }, corsHeaders);
          return;
        }
        if (isRequest && (!meta || meta['io.modelcontextprotocol/protocolVersion'] !== MODERN_VERSION || !isPlainObj(meta['io.modelcontextprotocol/clientCapabilities']))) {
          sendJson(res, 400, { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32602, message: 'Missing required _meta protocolVersion or clientCapabilities' } }, corsHeaders);
          return;
        }
      } else {
        if (methodHeader !== undefined && String(methodHeader) !== msg.method) {
          sendJson(res, 400, { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32020, message: 'Mcp-Method header does not match body method' } }, corsHeaders);
          return;
        }
        if (nameHeader !== undefined) {
          const decoded = decodeHeaderName(nameHeader);
          if (!isNamedMethod || typeof targetName !== 'string' || decoded === null || decoded !== targetName) {
            sendJson(res, 400, { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32020, message: 'Mcp-Name header does not match body name/uri' } }, corsHeaders);
            return;
          }
        }
      }

      const out = await handle(state, msg, { protocolVersion: reqVer });
      if (!out) {
        res.writeHead(202, { 'Cache-Control': 'no-store', ...corsHeaders });
        res.end();
        return;
      }
      const respVer = out.result?.protocolVersion || reqVer || DISCOVER_VERSIONS[0];
      const status = isModern && out.error?.code === -32601 ? 404 : 200;
      sendJson(res, status, out, { 'MCP-Protocol-Version': DISCOVER_VERSIONS.includes(respVer) ? respVer : DISCOVER_VERSIONS[0], ...corsHeaders });
    } catch (err) {
      log('http error:', err && err.message ? err.message : String(err));
      if (!res.headersSent) sendJson(res, 500, { error: 'Internal server error' });
      else res.end();
    }
  });
}

export function serveHttp(state, opts = {}) {
  const host = opts.host || '127.0.0.1';
  const port = opts.port ?? 8787;
  const server = createHttpServer(state, opts);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      const addr = server.address();
      const serving = opts.servingOrigin || state.cfg.origin;
      log(`HTTP read-only server listening on http://${host}:${addr.port}/mcp (serving origin: ${serving}, release: ${state.releaseId || 'live'})`);
      resolve(server);
    });
  });
}
