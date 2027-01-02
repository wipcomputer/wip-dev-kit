#!/usr/bin/env node
// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Ask Kit.
// Standalone offline end-to-end tests for ask/.

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadConfigFile, parseArgs, startAskService } from '../server/server.mjs';

const ASK_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const rawHead = (baseUrl, reqPath, headers = {}) => new Promise((resolve, reject) => {
  const u = new URL(reqPath, baseUrl);
  const req = http.request(
    { hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: 'HEAD', headers, timeout: 2000 },
    (res) => {
      let bytes = 0;
      res.on('data', (c) => { bytes += c.length; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, bytes }));
    }
  );
  req.on('timeout', () => req.destroy(new Error(`HEAD ${reqPath} timed out`)));
  req.on('error', reject);
  req.end();
});

// 0. Zero personal/network/vendor-prompt leakage across ask/ source and docs
{
  const walk = (dir) => {
    const out = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) out.push(...walk(full));
      else if (ent.isFile() && full !== fileURLToPath(import.meta.url)) out.push(full);
    }
    return out;
  };
  const forbidden = [
    /\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/,
    /\.ts\.net\b/i,
    /claude\.ai\/new\?q=/i,
    /chatgpt\.com\/\?q=/i,
  ];
  for (const file of walk(ASK_ROOT)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const re of forbidden) {
      assert.ok(!re.test(text), `ask/ file ${path.relative(ASK_ROOT, file)} must not contain forbidden private-network or vendor-prompt pattern ${re}`);
    }
  }
}

// 1. Optional site-shell validation: invalid asset URLs and symlinks fail closed
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wip-ask-test-'));
const validShell = path.join(tmpDir, 'site-shell.json');
const badShell = path.join(tmpDir, 'bad-shell.json');
const swappedShell = path.join(tmpDir, 'swapped-shell.json');
const linkShell = path.join(tmpDir, 'link-shell.json');
fs.writeFileSync(validShell, JSON.stringify({
  header: '<header class="site-head" data-custom-shell="1"><a href="/">Juniper Vale</a></header>',
  footer: '<footer class="site-foot" data-custom-shell="1"><span>© 2026 Juniper Vale</span></footer>',
  assets: { css: ['/css/tokens.css?v=1234abcd'], js: ['/js/site-shell.js?v=5678ef01'] },
}));
fs.writeFileSync(badShell, JSON.stringify({
  header: '<header/>',
  footer: '<footer/>',
  assets: { css: ['https://evil.example/a.css'], js: ['/js/site-shell.js'] },
}));
fs.writeFileSync(swappedShell, JSON.stringify({
  header: '<header/>',
  footer: '<footer/>',
  assets: { css: ['/js/site-shell.js'], js: ['/css/tokens.css'] },
}));
fs.symlinkSync(validShell, linkShell);

await assert.rejects(
  () => startAskService({ publicPort: 0, inboxPort: 0, dbPath: ':memory:', shellPath: badShell }),
  /invalid root-relative asset/
);
await assert.rejects(
  () => startAskService({ publicPort: 0, inboxPort: 0, dbPath: ':memory:', shellPath: swappedShell }),
  /invalid root-relative asset/
);
await assert.rejects(
  () => startAskService({ publicPort: 0, inboxPort: 0, dbPath: ':memory:', shellPath: linkShell }),
  /regular file, not a symlink/
);

// 2. Startup fail-closed checks: wildcards, malformed origins, credentials redaction, invalid webhookUrl
const credOriginUrl = new URL('https://inbox.tiny-site.example');
credOriginUrl.username = 'demo-user';
credOriginUrl.password = 'demo-token-value';
const dummyWebhookFile = path.join(tmpDir, 'dummy-webhook.txt');
fs.writeFileSync(dummyWebhookFile, 'unused');

for (const badOrigin of [
  '*',
  'https://*.tiny-site.example',
  'https://%2a.tiny-site.example',
  'https://inbox.tiny-site.example/ask/inbox',
  'https://inbox.tiny-site.example/dir/..',
  'https://inbox.tiny-site.example?',
  'https://inbox.tiny-site.example#',
  'https://inbox.tiny-site.example/',
  'https:inbox.tiny-site.example',
  credOriginUrl.href.replace(/\/$/, ''),
  'javascript:alert(1)',
]) {
  await assert.rejects(
    () => startAskService({
      publicPort: 0,
      inboxPort: 0,
      dbPath: ':memory:',
      publicBase: 'https://tiny-site.example',
      inboxBase: 'https://inbox.tiny-site.example',
      inboxAllowedOrigins: badOrigin,
    }),
    (err) => {
      assert.match(err.message, /ASK_INBOX_ALLOWED_ORIGINS/);
      assert.ok(!err.message.includes('demo-token-value'), 'startup error must redact credentials');
      assert.ok(!err.message.includes('demo-user'), 'startup error must redact username');
      return true;
    }
  );
}

for (const badCors of ['*', 'https://*.tiny-site.example']) {
  await assert.rejects(
    () => startAskService({
      publicPort: 0,
      inboxPort: 0,
      dbPath: ':memory:',
      publicBase: 'https://tiny-site.example',
      inboxBase: 'https://inbox.tiny-site.example',
      mcpCorsOrigin: badCors,
    }),
    /ASK_MCP_CORS_ORIGIN/
  );
}

// Non-loopback inboxHost and non-boolean trustProxy fail closed at startup
await assert.rejects(
  () => startAskService({
    publicPort: 0,
    inboxPort: 0,
    inboxHost: '0.0.0.0',
    dbPath: ':memory:',
  }),
  /inboxHost/
);
await assert.rejects(
  () => startAskService({
    publicPort: 0,
    inboxPort: 0,
    trustProxy: 'false',
    dbPath: ':memory:',
  }),
  /trustProxy/
);
const badCfgPath = path.join(tmpDir, 'bad-trust.config.json');
fs.writeFileSync(badCfgPath, JSON.stringify({ trustProxy: 'false' }));
assert.throws(() => parseArgs(['--config', badCfgPath]), /trustProxy/);

// Setting public host to 0.0.0.0 keeps the owner inbox listener bound strictly to 127.0.0.1
{
  const splitHostSvc = await startAskService({
    host: '0.0.0.0',
    publicPort: 0,
    inboxPort: 0,
    dbPath: ':memory:',
    publicBase: 'https://tiny-site.example',
    inboxBase: 'https://inbox.tiny-site.example',
    mcpCorsOrigin: 'https://companion.tiny-site.example',
  });
  try {
    assert.equal(splitHostSvc.inboxHost, '127.0.0.1', 'inbox listener must stay on loopback even when public host is 0.0.0.0');
    // Explicitly configured cross-site MCP CORS origin is allowed even with Sec-Fetch-Site: cross-site
    const crossSiteAllowed = await fetch(`${splitHostSvc.publicUrl}/ask/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://companion.tiny-site.example',
        'Sec-Fetch-Site': 'cross-site',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    });
    assert.equal(crossSiteAllowed.status, 200, 'explicitly configured cross-site mcpCorsOrigin must be allowed');
    assert.equal(crossSiteAllowed.headers.get('access-control-allow-origin'), 'https://companion.tiny-site.example');
  } finally {
    await splitHostSvc.close();
  }
}

await assert.rejects(
  () => startAskService({
    publicPort: 0,
    inboxPort: 0,
    dbPath: ':memory:',
    publicBase: 'https://tiny-site.example',
    inboxBase: 'https://inbox.tiny-site.example',
    webhookUrl: pathToFileURL(dummyWebhookFile).href,
  }),
  /webhookUrl/
);

// 3. Main end-to-end service (standalone built-in shell + webhook + dual inbox origins + trustProxy: true)
const webhookReceived = [];
const webhookSecret = 'demo-hmac-secret';
const webhookToken = 'demo-bearer-token';
const webhookServer = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const raw = Buffer.concat(chunks).toString('utf8');
    webhookReceived.push({ headers: req.headers, raw, body: JSON.parse(raw) });
    res.writeHead(204);
    res.end();
  });
});
await new Promise((resolve) => webhookServer.listen(0, '127.0.0.1', resolve));
const webhookPort = webhookServer.address().port;

const svc = await startAskService({
  host: '127.0.0.1',
  publicPort: 0,
  inboxPort: 0,
  dbPath: ':memory:',
  ownerName: 'Juniper Vale',
  siteName: "Juniper Vale's Notebook",
  serverName: 'juniper-ask',
  publicBase: 'https://tiny-site.example',
  inboxBase: 'https://inbox.tiny-site.example',
  inboxAllowedOrigins: 'https://inbox.tiny-site.example,https://inbox-next.tiny-site.example',
  trustProxy: true,
  webhookUrl: `http://127.0.0.1:${webhookPort}/alert`,
  webhookToken,
  webhookSecret,
  rateLimitPer10Min: 10,
  globalRateLimitPer10Min: 100,
});

try {
  // Split-listener isolation: public port never serves inbox routes
  assert.equal((await fetch(`${svc.publicUrl}/ask/inbox`)).status, 404);
  assert.equal((await fetch(`${svc.publicUrl}/ask/inbox/api/items`)).status, 404);

  // Public pages render cleanly with standalone built-in shell + SEO metadata
  const landing = await fetch(`${svc.publicUrl}/ask`);
  assert.equal(landing.status, 200);
  assert.equal(landing.headers.get('x-frame-options'), 'DENY');
  assert.equal(landing.headers.get('content-security-policy'), "frame-ancestors 'none'");
  const landingHtml = await landing.text();
  assert.match(landingHtml, /Ask Juniper Vale/);
  assert.match(landingHtml, /<meta name="description" content="[^"]+">/);
  assert.ok(landingHtml.includes('<link rel="canonical" href="https://tiny-site.example/ask">'));
  assert.ok(!landingHtml.includes('/ask/inbox'), 'public /ask must not reference /ask/inbox');

  const connect = await fetch(`${svc.publicUrl}/ask/connect`);
  assert.equal(connect.status, 200);
  const connectHtml = await connect.text();
  assert.ok(connectHtml.includes('<link rel="canonical" href="https://tiny-site.example/ask/connect">'));
  for (const tab of ['Claude', 'ChatGPT', 'Gemini', 'Grok Bot', 'Grok Build', 'VS Code', 'CLI Agents']) {
    assert.ok(connectHtml.includes(tab), `connect page missing tab ${tab}`);
  }
  assert.ok(connectHtml.includes('&quot;servers&quot;:'), 'VS Code snippet must use top-level servers key');
  assert.ok(!connectHtml.includes('&quot;mcpServers&quot;:'));
  assert.ok(connectHtml.includes('id="mcp-endpoint-footer" style="margin-top:36px" hidden'));

  const inboxRes = await fetch(`${svc.inboxUrl}/ask/inbox`);
  assert.equal(inboxRes.status, 200);
  assert.equal(inboxRes.headers.get('x-frame-options'), 'DENY');
  assert.equal(inboxRes.headers.get('content-security-policy'), "frame-ancestors 'none'");
  assert.match(inboxRes.headers.get('x-robots-tag') || '', /noindex/);
  const inboxHtml = await inboxRes.text();
  assert.ok(!inboxHtml.includes('<link rel="canonical"'));
  assert.ok(inboxHtml.includes('maxlength="8000"'));
  assert.ok(inboxHtml.includes('href="https://tiny-site.example/ask"'), 'standalone inbox header Ask link must point to publicBase');
  assert.ok(inboxHtml.includes('href="https://tiny-site.example/ask/connect"'), 'standalone inbox header Connect link must point to publicBase');
  assert.ok(inboxHtml.includes('href="/ask/inbox"'), 'standalone inbox header must include Inbox link');

  // Submission + XSS escaping + HMAC webhook
  const createRes = await fetch(`${svc.publicUrl}/ask/api/submissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.10' },
    body: JSON.stringify({
      source: 'web',
      section: 'Harbor Lights <script>alert(1)</script>',
      url: 'https://tiny-site.example/notes/harbor-lights-ep',
      quote: '<b>Ferry horn</b> on take two',
      name: 'Otto <img src=x onerror=alert(1)>',
      message: 'Did you record it on tape? <script>alert("xss")</script>',
    }),
  });
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  assert.equal(created.replyUrl, `https://tiny-site.example/ask/${created.id}`);

  await new Promise((r) => setTimeout(r, 60));
  assert.equal(webhookReceived.length, 1);
  const wh = webhookReceived[0];
  assert.equal(wh.headers.authorization, `Bearer ${webhookToken}`);
  const expectedSig = 'sha256=' + crypto.createHmac('sha256', webhookSecret).update(wh.raw).digest('hex');
  assert.equal(wh.headers['x-wip-ask-signature'], expectedSig);
  assert.equal(wh.body.schema, 'wip.ask.alert.v1');
  assert.equal(wh.body.event, 'ask.created');

  // Shareable page checks: single Waiting for ..., escaped XSS, anti-framing, noindex
  const page1 = await fetch(`${svc.publicUrl}/ask/${created.id}`);
  assert.equal(page1.status, 200);
  assert.equal(page1.headers.get('x-frame-options'), 'DENY');
  assert.match(page1.headers.get('x-robots-tag') || '', /noindex/);
  const page1Html = await page1.text();
  assert.equal((page1Html.match(/Waiting for Juniper Vale/g) || []).length, 1);
  assert.ok(!page1Html.includes('<script>alert('), 'reader XSS payload must be HTML-escaped');
  assert.ok(!page1Html.includes('<img src=x'), 'sender name HTML must be escaped');
  assert.ok(page1Html.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));
  assert.ok(page1Html.includes('summary-chevron'));
  assert.ok(!page1Html.includes('<link rel="canonical"'));

  // External phishing passage URLs are stripped to null
  const phishRes = await fetch(`${svc.publicUrl}/ask/api/submissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.11' },
    body: JSON.stringify({ message: 'Click here', url: 'https://phishing.evil/login' }),
  });
  assert.equal(phishRes.status, 201);
  const phish = await phishRes.json();
  const phishData = await (await fetch(`${svc.publicUrl}/ask/api/submissions/${phish.id}`)).json();
  assert.equal(phishData.url, null);

  // Dual-origin CSRF on owner inbox
  const allowedA = await fetch(`${svc.inboxUrl}/ask/inbox/api/items/${created.id}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://inbox.tiny-site.example', 'Sec-Fetch-Site': 'same-origin' },
    body: JSON.stringify({ reply: 'Captured accidentally on hallway mic. <script>bad()</script>' }),
  });
  assert.equal(allowedA.status, 200);
  const pageAfterReply = await (await fetch(`${svc.publicUrl}/ask/${created.id}`)).text();
  assert.match(pageAfterReply, /Juniper Vale replied/);
  assert.ok(!pageAfterReply.includes('<script>bad()</script>'), 'reply HTML must be escaped');

  const allowedB = await fetch(`${svc.inboxUrl}/ask/inbox/api/items/${created.id}/pass`, {
    method: 'POST',
    headers: { Origin: 'https://inbox-next.tiny-site.example', 'Sec-Fetch-Site': 'same-origin' },
  });
  assert.equal(allowedB.status, 200);
  // Passed submission redacts reply on public JSON & MCP
  const passedPub = await (await fetch(`${svc.publicUrl}/ask/api/submissions/${created.id}`)).json();
  assert.equal(passedPub.status, 'passed');
  assert.equal(passedPub.replyText, null);
  assert.equal(passedPub.repliedAt, null);

  // Regression: reply -> pass -> hide -> hide -> unhide must preserve passed and keep reply redacted
  for (let h = 0; h < 2; h++) {
    assert.equal((await fetch(`${svc.inboxUrl}/ask/inbox/api/items/${created.id}/hide`, {
      method: 'POST',
      headers: { Origin: 'https://inbox.tiny-site.example', 'Sec-Fetch-Site': 'same-origin' },
    })).status, 200);
  }
  assert.equal((await fetch(`${svc.publicUrl}/ask/api/submissions/${created.id}`)).status, 404);
  const unhidePassed = await (await fetch(`${svc.inboxUrl}/ask/inbox/api/items/${created.id}/unhide`, {
    method: 'POST',
    headers: { Origin: 'https://inbox.tiny-site.example', 'Sec-Fetch-Site': 'same-origin' },
  })).json();
  assert.equal(unhidePassed.item.status, 'passed', 'unhiding a repeatedly hidden passed item must restore passed, not answered');
  const stillRedactedPub = await (await fetch(`${svc.publicUrl}/ask/api/submissions/${created.id}`)).json();
  assert.equal(stillRedactedPub.status, 'passed');
  assert.equal(stillRedactedPub.replyText, null, 'reply must stay redacted publicly after hide -> hide -> unhide on a passed item');
  assert.equal(stillRedactedPub.repliedAt, null, 'repliedAt must stay redacted publicly after hide -> hide -> unhide');
  const stillRedactedHtml = await (await fetch(`${svc.publicUrl}/ask/${created.id}`)).text();
  assert.ok(!stillRedactedHtml.includes('hallway mic'), 'reply text must not appear in HTML while passed');

  // Unpass restores answered status & reply
  const unpassRes = await fetch(`${svc.inboxUrl}/ask/inbox/api/items/${created.id}/unpass`, {
    method: 'POST',
    headers: { Origin: 'https://inbox.tiny-site.example', 'Sec-Fetch-Site': 'same-origin' },
  });
  assert.equal(unpassRes.status, 200);
  assert.equal((await unpassRes.json()).item.status, 'answered');

  // Foreign, public-site, and same-site cross-origin inbox POSTs denied with 403
  for (const hdrs of [
    { Origin: 'https://evil.example' },
    { Origin: 'https://tiny-site.example' },
    { Origin: 'https://inbox.tiny-site.example', 'Sec-Fetch-Site': 'same-site' },
    { 'Sec-Fetch-Site': 'cross-site' },
  ]) {
    const r = await fetch(`${svc.inboxUrl}/ask/inbox/api/items/${created.id}/pass`, { method: 'POST', headers: hdrs });
    assert.equal(r.status, 403);
  }

  // Hide -> 404 publicly; reply/pass/unpass refused with 409 until explicit unhide
  assert.equal((await fetch(`${svc.inboxUrl}/ask/inbox/api/items/${phish.id}/hide`, { method: 'POST' })).status, 200);
  assert.equal((await fetch(`${svc.publicUrl}/ask/${phish.id}`)).status, 404);
  assert.equal((await fetch(`${svc.publicUrl}/ask/api/submissions/${phish.id}`)).status, 404);
  assert.equal((await fetch(`${svc.inboxUrl}/ask/inbox/api/items/${phish.id}/pass`, { method: 'POST' })).status, 409);
  assert.equal((await fetch(`${svc.inboxUrl}/ask/inbox/api/items/${phish.id}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reply: 'Blocked while hidden' }),
  })).status, 409);
  assert.equal((await fetch(`${svc.inboxUrl}/ask/inbox/api/items/${phish.id}/unhide`, { method: 'POST' })).status, 200);
  assert.equal((await fetch(`${svc.publicUrl}/ask/${phish.id}`)).status, 200);

  // Oversized reply (>8000 chars) rejected with 400
  assert.equal((await fetch(`${svc.inboxUrl}/ask/inbox/api/items/${phish.id}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reply: 'x'.repeat(8001) }),
  })).status, 400);

  // Content-Type (415), public CSRF (403), honeypot (400), oversized body (413)
  assert.equal((await fetch(`${svc.publicUrl}/ask/api/submissions`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' })).status, 415);
  assert.equal((await fetch(`${svc.publicUrl}/ask/mcp`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' })).status, 415);
  assert.equal((await fetch(`${svc.inboxUrl}/ask/inbox/api/items/${phish.id}/reply`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' })).status, 415);
  assert.equal((await fetch(`${svc.publicUrl}/ask/api/submissions`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: JSON.stringify({ message: 'hi' }) })).status, 403);
  assert.equal((await fetch(`${svc.publicUrl}/ask/api/submissions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'spam', website: 'https://spam.invalid' }) })).status, 400);
  assert.equal((await fetch(`${svc.publicUrl}/ask/api/submissions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'a'.repeat(18000) }) })).status, 413);

  // Streamable HTTP MCP flow
  const mcpCall = async (payload) => {
    const r = await fetch(`${svc.publicUrl}/ask/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Forwarded-For': '203.0.113.20' },
      body: JSON.stringify(payload),
    });
    assert.equal(r.status, 200);
    return r.json();
  };
  const init = await mcpCall({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } });
  assert.equal(init.result.serverInfo.name, 'juniper-ask');
  const listTools = await mcpCall({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepEqual(listTools.result.tools.map((t) => t.name), ['about', 'ask', 'check_answer']);

  const emptyQ = await mcpCall({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'ask', arguments: { question: '  ', context: 'context only' } } });
  assert.equal(emptyQ.result.isError, true);

  const asked = await mcpCall({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'ask', arguments: { question: 'Which hydrophone model?', section: 'Tide Tables' } } });
  const askedJson = JSON.parse(asked.result.content[0].text);
  assert.equal(askedJson.status, 'pending');
  assert.equal(askedJson.reply_url, `https://tiny-site.example/ask/${askedJson.id}`);

  const checked = await mcpCall({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'check_answer', arguments: { id: created.id } } });
  const checkedJson = JSON.parse(checked.result.content[0].text);
  assert.equal(checkedJson.status, 'answered');
  assert.match(checkedJson.reply, /hallway mic/);

  // Foreign browser Origin rejected on MCP POST
  const foreignMcp = await fetch(`${svc.publicUrl}/ask/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'ping' }),
  });
  assert.equal(foreignMcp.status, 403);

  // HEAD across all public & inbox routes (0 body bytes, matching Content-Length, 503 at SSE capacity)
  for (const [baseUrl, reqPath, hdrs, expectedStatus] of [
    [svc.publicUrl, '/healthz', {}, 200],
    [svc.publicUrl, '/ask', {}, 200],
    [svc.publicUrl, '/ask/connect', {}, 200],
    [svc.publicUrl, '/ask/mcp', { Accept: 'application/json' }, 200],
    [svc.publicUrl, '/ask/mcp', { Accept: 'text/html' }, 200],
    [svc.publicUrl, `/ask/${created.id}`, {}, 200],
    [svc.publicUrl, `/ask/api/submissions/${created.id}`, {}, 200],
    [svc.publicUrl, '/ask/missing', {}, 404],
    [svc.inboxUrl, '/healthz', {}, 200],
    [svc.inboxUrl, '/ask/inbox', {}, 200],
    [svc.inboxUrl, '/ask/inbox/api/items', {}, 200],
    [svc.inboxUrl, '/ask/inbox/api/events', {}, 200],
    [svc.inboxUrl, '/ask/inbox/api/events/stream', {}, 200],
  ]) {
    const h = await rawHead(baseUrl, reqPath, hdrs);
    assert.equal(h.status, expectedStatus, `HEAD ${reqPath}`);
    assert.equal(h.bytes, 0, `HEAD ${reqPath} 0 body bytes`);
    if (reqPath !== '/ask/inbox/api/events/stream') {
      const g = await fetch(`${baseUrl}${reqPath}`, { headers: hdrs });
      const buf = Buffer.from(await g.arrayBuffer());
      assert.equal(Number(h.headers['content-length']), buf.length, `HEAD ${reqPath} Content-Length`);
    }
  }
  assert.equal((await (await fetch(`${svc.inboxUrl}/healthz`)).json()).sseSubscribers, 0);

  // 32 active SSE subscribers -> HEAD and GET both return 503 with matching Content-Length
  const streams = [];
  try {
    for (let i = 0; i < 32; i++) {
      const s = await new Promise((resolve, reject) => {
        const u = new URL('/ask/inbox/api/events/stream', svc.inboxUrl);
        const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method: 'GET' }, (res) => {
          assert.equal(res.statusCode, 200);
          res.once('data', () => resolve({ req: r, res }));
        });
        r.on('error', reject);
        r.end();
      });
      streams.push(s);
    }
    const h503 = await rawHead(svc.inboxUrl, '/ask/inbox/api/events/stream');
    const g503 = await fetch(`${svc.inboxUrl}/ask/inbox/api/events/stream`);
    const g503Buf = Buffer.from(await g503.arrayBuffer());
    assert.equal(g503.status, 503);
    assert.equal(h503.status, 503);
    assert.equal(h503.bytes, 0);
    assert.equal(Number(h503.headers['content-length']), g503Buf.length);
  } finally {
    for (const s of streams) { s.req.destroy(); s.res.destroy(); }
    await new Promise((r) => setTimeout(r, 40));
  }
  assert.equal((await (await fetch(`${svc.inboxUrl}/healthz`)).json()).sseSubscribers, 0);

  // Behavioral form validation + Sent! confirmation check
  const scripts = [...landingHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  let submitHandler = null;
  let focused = false;
  let postCount = 0;
  let navHref = null;
  let timerFn = null;
  const msgEl = { value: '  ', focus() { focused = true; }, addEventListener() {} };
  const btnEl = { disabled: false, textContent: 'Send' };
  const errEl = { hidden: true, textContent: '' };
  const sentEl = { hidden: true, textContent: '' };
  vm.runInNewContext(scripts[0][1], {
    document: {
      getElementById(id) {
        if (id === 'ask-form') return { addEventListener(ev, fn) { if (ev === 'submit') submitHandler = fn; } };
        if (id === 'msg') return msgEl;
        if (id === 'send-btn') return btnEl;
        if (id === 'err') return errEl;
        if (id === 'sent-ok') return sentEl;
        return null;
      },
    },
    FormData: class { get(k) { return k === 'message' ? msgEl.value : ''; } },
    location: { set href(v) { navHref = v; } },
    fetch: async () => { postCount += 1; return { ok: true, json: async () => ({ id: '11111111-2222-4333-8444-555555555555' }) }; },
    setTimeout: (fn) => { timerFn = fn; },
    encodeURIComponent,
  });
  await submitHandler({ preventDefault() {} });
  assert.equal(postCount, 0);
  assert.equal(errEl.hidden, false);
  assert.equal(focused, true);
  msgEl.value = 'Hello Juniper';
  await submitHandler({ preventDefault() {} });
  assert.equal(postCount, 1);
  assert.equal(btnEl.textContent, 'Sent!');
  assert.equal(sentEl.hidden, false);
  timerFn();
  assert.equal(navHref, '/ask/11111111-2222-4333-8444-555555555555');
} finally {
  await svc.close();
  await new Promise((resolve) => webhookServer.close(resolve));
}

// 4. Trusted proxy opt-in: default trustProxy=false ignores X-Forwarded-For; trustProxy=true uses rightmost IP + global cap
{
  const directSvc = await startAskService({
    publicPort: 0,
    inboxPort: 0,
    dbPath: ':memory:',
    publicBase: 'https://tiny-site.example',
    inboxBase: 'https://inbox.tiny-site.example',
    rateLimitPer10Min: 2,
    globalRateLimitPer10Min: 10,
  });
  try {
    for (let i = 0; i < 2; i++) {
      const r = await fetch(`${directSvc.publicUrl}/ask/api/submissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `198.51.100.${i + 1}` },
        body: JSON.stringify({ message: `direct ${i}` }),
      });
      assert.equal(r.status, 201);
    }
    const blocked = await fetch(`${directSvc.publicUrl}/ask/api/submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.99' },
      body: JSON.stringify({ message: 'direct spoof attempt' }),
    });
    assert.equal(blocked.status, 429, 'default trustProxy=false must ignore X-Forwarded-For');
  } finally {
    await directSvc.close();
  }

  const proxySvc = await startAskService({
    publicPort: 0,
    inboxPort: 0,
    dbPath: ':memory:',
    publicBase: 'https://tiny-site.example',
    inboxBase: 'https://inbox.tiny-site.example',
    trustProxy: true,
    rateLimitPer10Min: 2,
    globalRateLimitPer10Min: 3,
  });
  try {
    for (let i = 0; i < 2; i++) {
      const r = await fetch(`${proxySvc.publicUrl}/ask/api/submissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.0.0.${i + 1}, 203.0.113.9` },
        body: JSON.stringify({ message: `proxy ${i}` }),
      });
      assert.equal(r.status, 201);
    }
    const leftSpoof = await fetch(`${proxySvc.publicUrl}/ask/api/submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.99, 203.0.113.9' },
      body: JSON.stringify({ message: 'left spoof' }),
    });
    assert.equal(leftSpoof.status, 429, 'trustProxy=true must bucket by rightmost XFF IP');

    const third = await fetch(`${proxySvc.publicUrl}/ask/api/submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.10' },
      body: JSON.stringify({ message: 'global 3' }),
    });
    assert.equal(third.status, 201);
    const fourth = await fetch(`${proxySvc.publicUrl}/ask/api/submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.11' },
      body: JSON.stringify({ message: 'global 4' }),
    });
    assert.equal(fourth.status, 429, 'global write flood cap must return 429 across distinct IPs');
  } finally {
    await proxySvc.close();
  }
}

// 5. External siteShell injection + pagination (>50 items) + SSE catch-up (>100 missed events) + tiny-site example config
{
  const demoCfg = loadConfigFile(path.join(ASK_ROOT, 'examples', 'tiny-site', 'ask.config.json'));
  const bulkSvc = await startAskService({
    ...demoCfg,
    publicPort: 0,
    inboxPort: 0,
    publicBase: null,
    inboxBase: null,
    shellPath: validShell,
    rateLimitPer10Min: 0,
  });
  try {
    const html = await (await fetch(`${bulkSvc.publicUrl}/ask`)).text();
    assert.ok(html.includes('data-custom-shell="1"'), 'optional siteShell must render header and footer');
    assert.ok(html.includes('<link rel="stylesheet" href="/css/tokens.css?v=1234abcd">'));
    assert.ok(html.includes('<script src="/js/site-shell.js?v=5678ef01"></script>'));

    for (let i = 1; i <= 105; i++) {
      const r = await fetch(`${bulkSvc.publicUrl}/ask/api/submissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: `note ${i}` }),
      });
      assert.equal(r.status, 201);
    }
    const p1 = await (await fetch(`${bulkSvc.inboxUrl}/ask/inbox/api/items?status=pending&limit=50&offset=0`)).json();
    assert.equal(p1.items.length, 50);
    assert.equal(p1.hasMore, true);
    const p3 = await (await fetch(`${bulkSvc.inboxUrl}/ask/inbox/api/items?status=pending&limit=50&offset=100`)).json();
    assert.equal(p3.items.length, 5);
    assert.equal(p3.hasMore, false);

    // SSE catch-up drains all 104 missed events (2..105) with zero gaps
    const ac = new AbortController();
    const sse = await fetch(`${bulkSvc.inboxUrl}/ask/inbox/api/events/stream`, {
      headers: { 'Last-Event-ID': '1' },
      signal: ac.signal,
    });
    assert.equal(sse.status, 200);
    const reader = sse.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    const seqs = [];
    while (seqs.length < 104) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const parts = buf.split('\n\n');
      buf = parts.pop() || '';
      for (const part of parts) {
        const m = part.match(/^id:\s*(\d+)/m);
        if (m) seqs.push(Number(m[1]));
      }
    }
    ac.abort();
    assert.equal(seqs.length, 104);
    for (let i = 0; i < 104; i++) assert.equal(seqs[i], i + 2);

    // Behavioral inbox UI regression (#636): empty Send reply shows inline validation + focuses textarea,
    // typing clears error, server error displays inline without alert(), and valid reply saves cleanly.
    const inboxHtml = await (await fetch(`${bulkSvc.inboxUrl}/ask/inbox`)).text();
    assert.ok(inboxHtml.includes('card-err'), 'inbox card template must include inline .card-err element');
    const inboxScripts = [...inboxHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    const inboxScriptSrc = inboxScripts[0][1];
    let cards = [];
    const listListeners = {};
    let postCalls = [];
    let failNextPost = false;
    let alertCalled = false;
    const itemId = '30000000-0000-4000-8000-000000000001';
    const pendingPool = [{
      id: itemId,
      status: 'pending',
      source: 'web',
      message: 'Disposable test note',
      createdAt: '2026-12-27T13:00:00.000Z',
      replyText: null,
    }];
    const doc = { activeElement: null, getElementById(id) {
      if (id === 'filters') return { innerHTML: '', addEventListener() {} };
      if (id === 'list') return listEl;
      if (id === 'live-status') return { textContent: '' };
      return null;
    } };
    const makeCards = (html) => {
      const out = [];
      for (const m of html.matchAll(/data-id="([^"]+)"/g)) {
        const id = m[1];
        const errEl = { hidden: true, textContent: '' };
        const ta = {
          value: '   ',
          dataset: { saved: '' },
          focused: false,
          focus() { this.focused = true; doc.activeElement = this; },
          closest(sel) { return sel === 'article[data-id]' ? card : sel === '.reply-ta' ? this : null; },
        };
        const card = {
          dataset: { id },
          removed: false,
          querySelector(sel) { return sel === '.reply-ta' ? ta : sel === '.card-err' ? errEl : null; },
          closest(sel) { return sel === 'article[data-id]' ? this : null; },
          remove() { this.removed = true; cards = cards.filter((c) => c !== this); },
        };
        out.push(card);
      }
      return out;
    };
    const listEl = {
      set innerHTML(h) { cards = makeCards(h); },
      querySelectorAll(sel) { return sel === 'article[data-id]' ? cards : []; },
      addEventListener(ev, fn) { listListeners[ev] = fn; },
    };
    vm.runInNewContext(inboxScriptSrc, {
      document: doc,
      URLSearchParams,
      Intl,
      EventSource: class { addEventListener() {} },
      alert: () => { alertCalled = true; },
      fetch: async (urlStr, init = {}) => {
        if (init.method === 'POST') {
          postCalls.push({ url: urlStr, body: init.body });
          if (failNextPost) {
            failNextPost = false;
            return { ok: false, status: 500, json: async () => ({ error: 'Save failed temporarily.' }) };
          }
          const parsed = JSON.parse(init.body);
          pendingPool.length = 0;
          return {
            ok: true,
            status: 200,
            json: async () => ({ ok: true, item: { id: itemId, status: 'answered', replyText: parsed.reply } }),
          };
        }
        return {
          ok: true,
          json: async () => ({
            items: [...pendingPool],
            counts: { pending: pendingPool.length, answered: pendingPool.length ? 0 : 1, passed: 0, hidden: 0, total: 1 },
            hasMore: false,
          }),
        };
      },
    });
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(cards.length, 1);
    const card = cards[0];
    const ta = card.querySelector('.reply-ta');
    const errEl = card.querySelector('.card-err');
    const replyBtn = {
      dataset: { act: 'reply' },
      disabled: false,
      closest: (s) => (s === 'button[data-act]' ? replyBtn : s === 'article[data-id]' ? card : null),
    };
    // Empty/whitespace click shows visible inline validation, focuses textarea, and fires 0 POSTs
    await listListeners.click({ target: replyBtn });
    assert.equal(postCalls.length, 0, 'empty reply click must not POST');
    assert.equal(errEl.hidden, false, 'empty reply click must reveal inline .card-err');
    assert.match(errEl.textContent, /Please write a reply before sending/);
    assert.equal(ta.focused, true, 'empty reply click must focus .reply-ta');
    assert.equal(replyBtn.disabled, false, 'button must re-enable after validation failure');

    // Typing clears inline validation error
    ta.value = 'Verified reply text';
    listListeners.input({ target: ta });
    assert.equal(errEl.hidden, true, 'typing must clear inline .card-err');

    // Server error renders inline in .card-err without calling alert()
    failNextPost = true;
    await listListeners.click({ target: replyBtn });
    assert.equal(postCalls.length, 1);
    assert.equal(errEl.hidden, false, 'failed reply POST must show inline .card-err');
    assert.match(errEl.textContent, /Save failed temporarily/);
    assert.equal(alertCalled, false, 'inline .card-err must avoid blocking alert()');
    assert.equal(replyBtn.disabled, false);

    // Nonempty reply saves cleanly and removes card from Pending
    await listListeners.click({ target: replyBtn });
    assert.equal(postCalls.length, 2);
    assert.equal(card.removed, true, 'saved reply must move item out of Pending view');
    assert.equal(cards.length, 0);
  } finally {
    await bulkSvc.close();
  }
}

// 6. Generic adapter hooks: toolNames, allowedLinkOrigins, siteShell.connect, requireShell, pages override, onInboxRequest
{
  await assert.rejects(
    () => startAskService({ publicPort: 0, inboxPort: 0, dbPath: ':memory:', requireShell: true, shellPath: null }),
    /ASK_SHELL_PATH is required/
  );
  // Regression: invalid/duplicate/empty toolNames and empty webhookHeaderPrefix fail BEFORE binding ports
  const probePort = () => new Promise((resolve, reject) => {
    const srv = http.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
  const freePub = await probePort();
  const freeInb = await probePort();
  for (const badTools of [
    { about: '', ask: 'ask', checkAnswer: 'check_answer' },
    { about: 'about', ask: 'bad name!', checkAnswer: 'check_answer' },
    { about: 'same', ask: 'same', checkAnswer: 'check_answer' },
  ]) {
    await assert.rejects(
      () => startAskService({ publicPort: freePub, inboxPort: freeInb, dbPath: ':memory:', toolNames: badTools }),
      /Invalid toolNames/
    );
  }
  // Confirm neither port was left bound after rejected startups
  await new Promise((resolve, reject) => {
    const s1 = http.createServer();
    const s2 = http.createServer();
    s1.listen(freePub, '127.0.0.1', () => {
      s2.listen(freeInb, '127.0.0.1', () => {
        s1.close(() => s2.close(resolve));
      });
    });
    s1.on('error', reject);
    s2.on('error', reject);
  });
  await assert.rejects(
    () => startAskService({ publicPort: 0, inboxPort: 0, dbPath: ':memory:', webhookHeaderPrefix: '' }),
    /headerPrefix/
  );
  const badConnectShell = path.join(tmpDir, 'bad-connect-shell.json');
  fs.writeFileSync(badConnectShell, JSON.stringify({
    header: '<header/>',
    footer: '<footer/>',
    assets: { css: ['/css/tokens.css'], js: ['/js/site-shell.js'] },
    connect: { css: ['/js/connect-mcp.js'], js: ['/js/connect-mcp.js'] },
  }));
  await assert.rejects(
    () => startAskService({ publicPort: 0, inboxPort: 0, dbPath: ':memory:', shellPath: badConnectShell }),
    /invalid root-relative asset/
  );

  const connectShell = path.join(tmpDir, 'connect-shell.json');
  fs.writeFileSync(connectShell, JSON.stringify({
    header: `<header data-custom-shell="1"><a href="/#home" data-href="/#home">Home</a><a title='see href="/text"' href="/#works">Works</a><a href="/it's">Apos</a><a href=/mcp>Unquoted</a><a href=" /#spaced ">Spaced</a><a href="/ask">Ask</a><a href="/ask/inbox">Inbox</a><a href="/ask/inbox ">InboxTrail</a><a href=" /ask/inbox?tab=pending ">InboxQuery</a><a href="/ask/inbox/sub">Inbox sub</a><a href="/ask/inbox-guide">Guide</a><a-card href="/ask">CustomEl</a-card><a href="//cdn.tiny-site.example/x">ProtoRel</a><a href=" //cdn.tiny-site.example/y ">ProtoRelSpaced</a><a href="/\\evil.example/x">Backslash</a><!-- <a href="/#commented">Comment</a> --></header>`,
    footer: `<footer data-custom-shell="1"><a href="/index.md">Markdown</a><a href="/mcp">MCP</a><a href="/#privacy">Privacy</a><a href="/media/guide.pdf">Media</a><a href="/css/tokens.css">CSS</a><a href="/js/site-shell.js">JS</a><a href="https://external.example/docs">External</a><svg><use href="/media/icons.svg#a"></use></svg><span>href="/#text"</span></footer>`,
    assets: { css: ['/css/tokens.css?v=1234abcd'], js: ['/js/site-shell.js?v=5678ef01'] },
    connect: { css: ['/css/connect-mcp.css?v=aabbccdd'], js: ['/js/connect-mcp.js?v=eeff0011'] },
  }));
  const { renderShell } = await import('../server/pages.mjs');
  const adapterSvc = await startAskService({
    publicPort: 0,
    inboxPort: 0,
    dbPath: ':memory:',
    publicBase: 'https://staging.tiny-site.example',
    inboxBase: 'https://inbox.tiny-site.example',
    allowedLinkOrigins: 'https://tiny-site.example',
    shellPath: connectShell,
    requireShell: true,
    ownerName: 'Juniper Vale',
    serverName: 'juniper-ask',
    toolNames: { about: 'about_juniper', ask: 'ask_juniper', checkAnswer: 'check_answer' },
    headExtra: '  <link rel="icon" href="/favicon.ico">',
    bodyEnd: ({ page }) => (page === 'inbox' ? '  <script data-owner-only="1"></script>' : ''),
    pages: {
      renderConnectPage: (o) => renderShell('Connect', 'Connect.', 'Custom connect.', '<div id="connect-root"></div>', {
        noindex: false,
        siteName: o.siteName,
        publicBase: o.publicBase,
        siteShell: o.siteShell,
        extraCss: o.siteShell.connect.css,
        extraJs: o.siteShell.connect.js,
        headExtra: o.headExtra,
        bodyEnd: o.bodyEnd,
      }),
    },
    onInboxRequest: (req, res, { pathname, isRead, getCounts }) => {
      if (pathname === '/ask/inbox/custom.js' && isRead) {
        const body = '/* owner-only */';
        res.writeHead(200, { 'Content-Type': 'application/javascript', 'Content-Length': Buffer.byteLength(body) });
        if (req.method === 'HEAD') res.end();
        else res.end(body);
        return true;
      }
      if (pathname === '/available' && isRead) {
        const counts = getCounts();
        const body = `ok ${counts.pending}`;
        res.writeHead(200, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Length': Buffer.byteLength(body),
          'Cache-Control': 'private, no-store',
        });
        if (req.method === 'HEAD') res.end();
        else res.end(body);
        return true;
      }
      return false;
    },
    rateLimitPer10Min: 2,
    globalRateLimitPer10Min: 10,
  });
  try {
    // /ask/connect loads connect-mcp CSS/JS, while /ask does NOT
    const connectHtml = await (await fetch(`${adapterSvc.publicUrl}/ask/connect`)).text();
    assert.ok(connectHtml.includes('/css/connect-mcp.css?v=aabbccdd'));
    assert.ok(connectHtml.includes('/js/connect-mcp.js?v=eeff0011'));
    assert.ok(connectHtml.includes('<link rel="icon" href="/favicon.ico">'));
    const askHtml = await (await fetch(`${adapterSvc.publicUrl}/ask`)).text();
    assert.ok(!askHtml.includes('connect-mcp.js'), '/ask must not load connect-mcp assets');
    assert.ok(!askHtml.includes('data-owner-only'), 'public /ask must not include inbox-only bodyEnd');
    const inbHtml = await (await fetch(`${adapterSvc.inboxUrl}/ask/inbox`)).text();
    assert.ok(inbHtml.includes('data-owner-only'), 'inbox page receives inbox bodyEnd');

    // Regression (#642): external shell nav/footer links resolve against publicBase on inbox pages,
    // while /ask/inbox, /media, /css, /js, protocol-relative, backslash, data-href, SVG <use>,
    // HTML comments, plain text, and public pages stay untouched.
    assert.ok(inbHtml.includes('href="https://staging.tiny-site.example/#home"'), 'inbox header /#home resolves to publicBase');
    assert.ok(inbHtml.includes('data-href="/#home"'), 'data-href attribute must stay untouched');
    assert.ok(inbHtml.includes(`title='see href="/text"' href="https://staging.tiny-site.example/#works"`), 'href inside another attribute value stays untouched while real href resolves');
    assert.ok(inbHtml.includes(`href="https://staging.tiny-site.example/it's"`), 'double-quoted href containing apostrophe resolves to publicBase');
    assert.ok(inbHtml.includes('href=https://staging.tiny-site.example/mcp>Unquoted'), 'unquoted href=/mcp resolves to publicBase');
    assert.ok(inbHtml.includes('href="https://staging.tiny-site.example/#spaced"'), 'whitespace-padded site href resolves to publicBase');
    assert.ok(inbHtml.includes('<a-card href="/ask">CustomEl</a-card>'), 'custom <a-card> element must stay untouched');
    assert.ok(inbHtml.includes('href="https://staging.tiny-site.example/ask"'), 'inbox header /ask resolves to publicBase');
    assert.ok(inbHtml.includes('href="https://staging.tiny-site.example/ask/inbox-guide"'), 'non-/ask/inbox sibling path resolves to publicBase');
    assert.ok(inbHtml.includes('href="https://staging.tiny-site.example/index.md"'), 'inbox footer /index.md resolves to publicBase');
    assert.ok(inbHtml.includes('href="https://staging.tiny-site.example/mcp"'), 'inbox footer /mcp resolves to publicBase');
    assert.ok(inbHtml.includes('href="https://staging.tiny-site.example/#privacy"'), 'inbox footer /#privacy resolves to publicBase');
    assert.ok(inbHtml.includes('href="/ask/inbox"'), '/ask/inbox link stays same-origin');
    assert.ok(inbHtml.includes('href="/ask/inbox "'), 'trailing-space /ask/inbox link stays same-origin');
    assert.ok(inbHtml.includes('href=" /ask/inbox?tab=pending "'), 'whitespace-padded /ask/inbox?query link stays same-origin');
    assert.ok(inbHtml.includes('href="/ask/inbox/sub"'), '/ask/inbox/* link stays same-origin');
    assert.ok(inbHtml.includes('href="/media/guide.pdf"'), '/media link stays same-origin');
    assert.ok(inbHtml.includes('href="/css/tokens.css"'), '/css link stays same-origin');
    assert.ok(inbHtml.includes('href="/js/site-shell.js"'), '/js link stays same-origin');
    assert.ok(inbHtml.includes('href="//cdn.tiny-site.example/x"'), 'protocol-relative href stays untouched');
    assert.ok(inbHtml.includes('href=" //cdn.tiny-site.example/y "'), 'whitespace-padded protocol-relative href stays untouched');
    assert.ok(inbHtml.includes('href="/\\evil.example/x"'), 'backslash-prefixed href stays untouched');
    assert.ok(inbHtml.includes('href="https://external.example/docs"'), 'absolute external link stays untouched');
    assert.ok(inbHtml.includes('<use href="/media/icons.svg#a">'), 'SVG <use href> stays same-origin');
    assert.ok(inbHtml.includes('<!-- <a href="/#commented">Comment</a> -->'), 'HTML comment stays untouched');
    assert.ok(inbHtml.includes('<span>href="/#text"</span>'), 'text content stays untouched');
    assert.ok(inbHtml.includes('<link rel="stylesheet" href="/css/tokens.css?v=1234abcd">'), 'shell CSS stays same-origin');
    assert.ok(inbHtml.includes('<script src="/js/site-shell.js?v=5678ef01"></script>'), 'shell JS stays same-origin');
    assert.ok(askHtml.includes('href="/#home"'), 'public /ask keeps root-relative shell links');
    assert.ok(!askHtml.includes('href="https://staging.tiny-site.example/#home"'), 'public /ask does not rewrite shell links');

    // onInboxRequest serves only on inbox listener, never on public listener; getCounts() returns aggregate counts
    assert.equal((await fetch(`${adapterSvc.inboxUrl}/ask/inbox/custom.js`)).status, 200);
    assert.equal((await fetch(`${adapterSvc.publicUrl}/ask/inbox/custom.js`)).status, 404);
    assert.equal((await fetch(`${adapterSvc.publicUrl}/available`)).status, 404);
    const avail0 = await fetch(`${adapterSvc.inboxUrl}/available`);
    assert.equal(avail0.status, 200);
    assert.equal(await avail0.text(), 'ok 0');
    const availHead0 = await rawHead(adapterSvc.inboxUrl, '/available');
    assert.equal(availHead0.status, 200);
    assert.equal(availHead0.bytes, 0);
    assert.equal(Number(availHead0.headers['content-length']), Buffer.byteLength('ok 0'));

    // Custom MCP tool names + rate limiting + allowedLinkOrigins for canonical production URL on staging host
    const tools = await (await fetch(`${adapterSvc.publicUrl}/ask/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    })).json();
    assert.deepEqual(tools.result.tools.map((t) => t.name), ['about_juniper', 'ask_juniper', 'check_answer']);

    const createdIds = [];
    for (let i = 0; i < 2; i++) {
      const r = await fetch(`${adapterSvc.publicUrl}/ask/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: i + 2,
          method: 'tools/call',
          params: { name: 'ask_juniper', arguments: { question: `q ${i}`, url: 'https://tiny-site.example/notes/harbor' } },
        }),
      });
      assert.equal(r.status, 200);
      const createdId = JSON.parse((await r.json()).result.content[0].text).id;
      createdIds.push(createdId);
      const sub = await (await fetch(`${adapterSvc.publicUrl}/ask/api/submissions/${createdId}`)).json();
      assert.equal(sub.url, 'https://tiny-site.example/notes/harbor', 'allowedLinkOrigins must preserve canonical site URL');
    }
    assert.equal(await (await fetch(`${adapterSvc.inboxUrl}/available`)).text(), 'ok 2');
    assert.equal((await fetch(`${adapterSvc.inboxUrl}/ask/inbox/api/items/${createdIds[0]}/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reply: 'Answered one' }),
    })).status, 200);
    assert.equal(await (await fetch(`${adapterSvc.inboxUrl}/available`)).text(), 'ok 1');
    assert.equal((await fetch(`${adapterSvc.inboxUrl}/ask/inbox/api/items/${createdIds[1]}/hide`, { method: 'POST' })).status, 200);
    assert.equal(await (await fetch(`${adapterSvc.inboxUrl}/available`)).text(), 'ok 0');
    const rateBlocked = await fetch(`${adapterSvc.publicUrl}/ask/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 99,
        method: 'tools/call',
        params: { name: 'ask_juniper', arguments: { question: 'third' } },
      }),
    });
    assert.equal(rateBlocked.status, 429, 'custom ask tool name must still enforce rate limit');
  } finally {
    await adapterSvc.close();
  }
}

// 8. Legacy and partially upgraded SQLite migration: always fail closed when prior_status is unrecorded
//    (including pre-upgrade passed->hidden, answered->hidden, repeated hide, truncated logs, and same-ms cycles).
{
  const legacyDb = path.join(tmpDir, 'legacy-migration.sqlite');
  const idPrePassed = '10000000-0000-4000-8000-000000000001';
  const idPreAnswered = '10000000-0000-4000-8000-000000000002';
  const idPrePending = '10000000-0000-4000-8000-000000000003';
  const idNoReply = '10000000-0000-4000-8000-000000000004';
  const idTruncated = '10000000-0000-4000-8000-000000000005';
  const idSameMsCycle = '10000000-0000-4000-8000-000000000006';
  const idPostUpgradeAnswered = '10000000-0000-4000-8000-000000000007';
  const sameMs = '2026-12-26T01:00:00.000Z';
  const rawDb = new DatabaseSync(legacyDb);
  rawDb.exec(`
    CREATE TABLE submissions (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      source TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      sender_name TEXT,
      section TEXT,
      url TEXT,
      quote TEXT,
      message TEXT NOT NULL,
      follow_up_of TEXT,
      reply_text TEXT,
      replied_at TEXT
    );
    CREATE TABLE events (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      submission_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    );
  `);
  const insSub = rawDb.prepare(`
    INSERT INTO submissions (id, created_at, updated_at, source, status, message, reply_text, replied_at)
    VALUES (?, '2026-12-26T00:00:00.000Z', ?, 'web', ?, ?, ?, ?)
  `);
  const insEv = rawDb.prepare(`
    INSERT INTO events (event_type, submission_id, created_at, payload_json)
    VALUES (?, ?, ?, '{}')
  `);
  // (a) Pre-upgrade: answer -> pass -> hide -> hide
  insSub.run(idPrePassed, sameMs, 'hidden', 'passed before hide', 'Withdrawn reply secret A', '2026-12-26T00:10:00.000Z');
  insEv.run('ask.created', idPrePassed, '2026-12-26T00:00:00.000Z');
  insEv.run('ask.answered', idPrePassed, '2026-12-26T00:10:00.000Z');
  insEv.run('ask.passed', idPrePassed, '2026-12-26T00:20:00.000Z');
  insEv.run('ask.hidden', idPrePassed, sameMs);
  // (b) Pre-upgrade: hidden row with reply (no prior_status recorded -> fails closed to passed; owner can explicitly unpass)
  insSub.run(idPreAnswered, sameMs, 'hidden', 'answered before hide', 'Pre-upgrade reply B', '2026-12-26T00:10:00.000Z');
  insEv.run('ask.created', idPreAnswered, '2026-12-26T00:00:00.000Z');
  insEv.run('ask.answered', idPreAnswered, '2026-12-26T00:10:00.000Z');
  insEv.run('ask.hidden', idPreAnswered, sameMs);
  // (c) Pre-upgrade: answer -> pending -> hide
  insSub.run(idPrePending, sameMs, 'hidden', 'pending before hide', 'Withdrawn reply secret C', '2026-12-26T00:10:00.000Z');
  insEv.run('ask.created', idPrePending, '2026-12-26T00:00:00.000Z');
  insEv.run('ask.answered', idPrePending, '2026-12-26T00:10:00.000Z');
  insEv.run('ask.pending', idPrePending, '2026-12-26T00:20:00.000Z');
  insEv.run('ask.hidden', idPrePending, sameMs);
  // (d) Pre-upgrade: created -> hide with no reply (must recover pending)
  insSub.run(idNoReply, sameMs, 'hidden', 'unanswered hidden note', null, null);
  insEv.run('ask.created', idNoReply, '2026-12-26T00:00:00.000Z');
  insEv.run('ask.hidden', idNoReply, sameMs);
  // (e) Missing/truncated history with stored reply
  insSub.run(idTruncated, sameMs, 'hidden', 'truncated history note', 'Unproven reply secret E', '2026-12-26T00:10:00.000Z');
  // (f) Deterministic same-millisecond hide cycle (answer -> hide@sameMs -> unhide -> pass -> hide@sameMs, truncated after first hide)
  insSub.run(idSameMsCycle, sameMs, 'hidden', 'same-ms hide cycle note', 'Same-ms secret F', sameMs);
  insEv.run('ask.created', idSameMsCycle, sameMs);
  insEv.run('ask.answered', idSameMsCycle, sameMs);
  insEv.run('ask.hidden', idSameMsCycle, sameMs);
  // (g) Legacy currently-answered row (hidden AFTER upgrade must record prior_status='answered' and restore answered)
  insSub.run(idPostUpgradeAnswered, sameMs, 'answered', 'active answered note', 'Active public reply G', sameMs);
  rawDb.close();

  const migSvc = await startAskService({
    host: '127.0.0.1',
    publicPort: 0,
    inboxPort: 0,
    dbPath: legacyDb,
    publicBase: 'https://tiny-site.example',
    inboxBase: 'https://inbox.tiny-site.example',
  });
  try {
    const checkMcp = async (id) => {
      const r = await fetch(`${migSvc.publicUrl}/ask/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check_answer', arguments: { id } } }),
      });
      return JSON.parse((await r.json()).result.content[0].text);
    };

    // Every legacy hidden row with a stored reply fails closed to passed (even after repeated hide post-upgrade)
    for (const [id, secret] of [
      [idPrePassed, 'Withdrawn reply secret A'],
      [idPreAnswered, 'Pre-upgrade reply B'],
      [idPrePending, 'Withdrawn reply secret C'],
      [idTruncated, 'Unproven reply secret E'],
      [idSameMsCycle, 'Same-ms secret F'],
    ]) {
      // Repeated hide post-upgrade must not disturb fail-closed NULL prior_status
      assert.equal((await fetch(`${migSvc.inboxUrl}/ask/inbox/api/items/${id}/hide`, { method: 'POST' })).status, 200);
      const unh = await (await fetch(`${migSvc.inboxUrl}/ask/inbox/api/items/${id}/unhide`, { method: 'POST' })).json();
      assert.equal(unh.item.status, 'passed', `legacy hidden row ${id} with reply must fail closed to passed`);
      assert.equal(unh.item.replyText, secret, 'stored reply stays preserved in owner inbox for explicit unpass');
      const pub = await (await fetch(`${migSvc.publicUrl}/ask/api/submissions/${id}`)).json();
      assert.equal(pub.status, 'passed');
      assert.equal(pub.replyText, null);
      assert.equal(pub.repliedAt, null);
      const html = await (await fetch(`${migSvc.publicUrl}/ask/${id}`)).text();
      assert.ok(!html.includes(secret), `reply must stay redacted in HTML for ${id}`);
      const mcp = await checkMcp(id);
      assert.equal(mcp.status, 'passed');
      assert.equal(mcp.reply, null);
      assert.equal(mcp.replied_at, null);
    }

    // Owner can still explicitly unpass a legacy hidden row if they want the preserved reply published
    const explicitUnpass = await (await fetch(`${migSvc.inboxUrl}/ask/inbox/api/items/${idPreAnswered}/unpass`, { method: 'POST' })).json();
    assert.equal(explicitUnpass.item.status, 'answered');
    const pubAfterUnpass = await (await fetch(`${migSvc.publicUrl}/ask/api/submissions/${idPreAnswered}`)).json();
    assert.equal(pubAfterUnpass.replyText, 'Pre-upgrade reply B');

    // Pre-upgrade unanswered -> hidden -> unhide restores pending
    const unhD = await (await fetch(`${migSvc.inboxUrl}/ask/inbox/api/items/${idNoReply}/unhide`, { method: 'POST' })).json();
    assert.equal(unhD.item.status, 'pending');

    // Post-upgrade hide -> hide -> unhide on an active answered row records prior_status='answered' and restores answered
    assert.equal((await fetch(`${migSvc.inboxUrl}/ask/inbox/api/items/${idPostUpgradeAnswered}/hide`, { method: 'POST' })).status, 200);
    assert.equal((await fetch(`${migSvc.inboxUrl}/ask/inbox/api/items/${idPostUpgradeAnswered}/hide`, { method: 'POST' })).status, 200);
    const unhG = await (await fetch(`${migSvc.inboxUrl}/ask/inbox/api/items/${idPostUpgradeAnswered}/unhide`, { method: 'POST' })).json();
    assert.equal(unhG.item.status, 'answered');
    const pubG = await (await fetch(`${migSvc.publicUrl}/ask/api/submissions/${idPostUpgradeAnswered}`)).json();
    assert.equal(pubG.replyText, 'Active public reply G');
  } finally {
    await migSvc.close();
  }

  // (h) Partially upgraded DB (prior_status column exists with NULL on hidden rows):
  //     proven ask.passed, zero events, AND deterministic same-millisecond hide cycle all fail closed to passed.
  const partialDb = path.join(tmpDir, 'partial-upgrade.sqlite');
  const idPartialPassed = '20000000-0000-4000-8000-000000000001';
  const idPartialEmpty = '20000000-0000-4000-8000-000000000002';
  const idPartialSameMs = '20000000-0000-4000-8000-000000000003';
  const rawPartial = new DatabaseSync(partialDb);
  rawPartial.exec(`
    CREATE TABLE submissions (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      source TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      prior_status TEXT,
      sender_name TEXT,
      section TEXT,
      url TEXT,
      quote TEXT,
      message TEXT NOT NULL,
      follow_up_of TEXT,
      reply_text TEXT,
      replied_at TEXT
    );
    CREATE TABLE events (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      submission_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    );
  `);
  rawPartial.prepare(`
    INSERT INTO submissions (id, created_at, updated_at, source, status, prior_status, message, reply_text, replied_at)
    VALUES (?, '2026-12-26T00:00:00.000Z', ?, 'web', 'hidden', NULL, 'partial passed', 'Partial secret 1', '2026-12-26T00:10:00.000Z')
  `).run(idPartialPassed, sameMs);
  rawPartial.prepare(`
    INSERT INTO events (event_type, submission_id, created_at, payload_json)
    VALUES ('ask.answered', ?, '2026-12-26T00:10:00.000Z', '{}'),
           ('ask.passed', ?, '2026-12-26T00:20:00.000Z', '{}'),
           ('ask.hidden', ?, ?, '{}')
  `).run(idPartialPassed, idPartialPassed, idPartialPassed, sameMs);
  rawPartial.prepare(`
    INSERT INTO submissions (id, created_at, updated_at, source, status, prior_status, message, reply_text, replied_at)
    VALUES (?, '2026-12-26T00:00:00.000Z', ?, 'web', 'hidden', NULL, 'partial no events', 'Partial secret 2', '2026-12-26T00:10:00.000Z')
  `).run(idPartialEmpty, sameMs);
  rawPartial.prepare(`
    INSERT INTO submissions (id, created_at, updated_at, source, status, prior_status, message, reply_text, replied_at)
    VALUES (?, ?, ?, 'web', 'hidden', NULL, 'partial same-ms hide', 'Partial secret 3', ?)
  `).run(idPartialSameMs, sameMs, sameMs, sameMs);
  rawPartial.prepare(`
    INSERT INTO events (event_type, submission_id, created_at, payload_json)
    VALUES ('ask.created', ?, ?, '{}'),
           ('ask.answered', ?, ?, '{}'),
           ('ask.hidden', ?, ?, '{}')
  `).run(idPartialSameMs, sameMs, idPartialSameMs, sameMs, idPartialSameMs, sameMs);
  rawPartial.close();

  const partialSvc = await startAskService({
    host: '127.0.0.1',
    publicPort: 0,
    inboxPort: 0,
    dbPath: partialDb,
    publicBase: 'https://tiny-site.example',
    inboxBase: 'https://inbox.tiny-site.example',
  });
  try {
    const checkPartialMcp = async (id) => {
      const r = await fetch(`${partialSvc.publicUrl}/ask/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check_answer', arguments: { id } } }),
      });
      return JSON.parse((await r.json()).result.content[0].text);
    };
    for (const [id, secret] of [
      [idPartialPassed, 'Partial secret 1'],
      [idPartialEmpty, 'Partial secret 2'],
      [idPartialSameMs, 'Partial secret 3'],
    ]) {
      const unh = await (await fetch(`${partialSvc.inboxUrl}/ask/inbox/api/items/${id}/unhide`, { method: 'POST' })).json();
      assert.equal(unh.item.status, 'passed');
      const pub = await (await fetch(`${partialSvc.publicUrl}/ask/api/submissions/${id}`)).json();
      assert.equal(pub.status, 'passed');
      assert.equal(pub.replyText, null);
      assert.equal(pub.repliedAt, null);
      const html = await (await fetch(`${partialSvc.publicUrl}/ask/${id}`)).text();
      assert.ok(!html.includes(secret));
      const mcp = await checkPartialMcp(id);
      assert.equal(mcp.status, 'passed');
      assert.equal(mcp.reply, null);
    }
  } finally {
    await partialSvc.close();
  }
}

// 10. File-backed SQLite database enforces owner-only 0600 permissions on POSIX (including existing 0755 dir + 0022 umask)
if (process.platform !== 'win32') {
  const permDir = path.join(tmpDir, 'perm-check');
  const permDb = path.join(permDir, 'ask.db');
  const permSvc = await startAskService({
    host: '127.0.0.1',
    publicPort: 0,
    inboxPort: 0,
    dbPath: permDb,
    publicBase: 'https://tiny-site.example',
    inboxBase: 'https://inbox.tiny-site.example',
  });
  try {
    assert.equal(fs.statSync(permDir).mode & 0o777, 0o700, 'new ask DB parent dir must be owner-only 0700');
    assert.equal(fs.statSync(permDb).mode & 0o777, 0o600, 'ask DB file must be owner-only 0600');
    for (const suffix of ['-wal', '-shm']) {
      if (fs.existsSync(permDb + suffix)) {
        assert.equal(fs.statSync(permDb + suffix).mode & 0o777, 0o600, `ask DB${suffix} must be owner-only 0600`);
      }
    }
  } finally {
    await permSvc.close();
  }

  // Existing 0755 dir under 0022 umask must still create DB + WAL + SHM as 0600 immediately
  const openDir = path.join(tmpDir, 'existing-0755');
  fs.mkdirSync(openDir, { mode: 0o755 });
  fs.chmodSync(openDir, 0o755);
  const openDb = path.join(openDir, 'ask.db');
  const origUmask = process.umask(0o022);
  let openSvc;
  try {
    openSvc = await startAskService({
      host: '127.0.0.1',
      publicPort: 0,
      inboxPort: 0,
      dbPath: openDb,
      publicBase: 'https://tiny-site.example',
      inboxBase: 'https://inbox.tiny-site.example',
    });
    assert.equal(process.umask(0o022), 0o022, 'openAskStore must restore caller umask');
    assert.equal(fs.statSync(openDb).mode & 0o777, 0o600, 'existing-dir ask DB must be 0600');
    for (const suffix of ['-wal', '-shm']) {
      if (fs.existsSync(openDb + suffix)) {
        assert.equal(fs.statSync(openDb + suffix).mode & 0o777, 0o600, `existing-dir ask DB${suffix} must be 0600`);
      }
    }
  } finally {
    if (openSvc) await openSvc.close();
    process.umask(origUmask);
  }
}

// 11. Inbox-only private_note, allowlisted ?for=<topic> links, richer about/replyExpectation, and MCP discovery
{
  // Invalid topics and replyExpectation reject BEFORE binding ports
  const probeFreePort = () => new Promise((resolve, reject) => {
    const srv = http.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
  const tPub = await probeFreePort();
  const tInb = await probeFreePort();
  for (const badTopics of [
    'not-an-array',
    [{ slug: 'BAD_SLUG', title: 'T', summary: 'S' }],
    [{ slug: 'dup', title: 'T', summary: 'S' }, { slug: 'dup', title: 'T2', summary: 'S2' }],
    [{ slug: 'ok', title: '', summary: 'S' }],
    [{ slug: 'ok', title: 'T', summary: '' }],
    [{ slug: 'ok', title: 'T', summary: 'S', privateHint: '' }],
    [{ slug: 'ok', title: 'T', summary: 'S', include: 123 }],
  ]) {
    await assert.rejects(
      () => startAskService({ publicPort: tPub, inboxPort: tInb, dbPath: ':memory:', topics: badTopics }),
      /Invalid topics/
    );
  }
  for (const badReplyExp of ['', '   ', 42, 'x'.repeat(401)]) {
    await assert.rejects(
      () => startAskService({ publicPort: tPub, inboxPort: tInb, dbPath: ':memory:', replyExpectation: badReplyExp }),
      /Invalid replyExpectation/
    );
  }
  await new Promise((resolve, reject) => {
    const s1 = http.createServer();
    const s2 = http.createServer();
    s1.listen(tPub, '127.0.0.1', () => {
      s2.listen(tInb, '127.0.0.1', () => s1.close(() => s2.close(resolve)));
    });
    s1.on('error', reject);
    s2.on('error', reject);
  });

  // Legacy DB without private_note column migrates cleanly
  const legacyPrivDb = path.join(tmpDir, 'legacy-no-private-note.sqlite');
  const rawOld = new DatabaseSync(legacyPrivDb);
  rawOld.exec(`
    CREATE TABLE submissions (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      source TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      prior_status TEXT,
      sender_name TEXT,
      section TEXT,
      url TEXT,
      quote TEXT,
      message TEXT NOT NULL,
      follow_up_of TEXT,
      reply_text TEXT,
      replied_at TEXT
    );
    CREATE TABLE events (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      submission_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    );
  `);
  const oldId = '40000000-0000-4000-8000-000000000001';
  rawOld.prepare(`
    INSERT INTO submissions (id, created_at, updated_at, source, status, message)
    VALUES (?, '2026-12-20T00:00:00.000Z', '2026-12-20T00:00:00.000Z', 'web', 'pending', 'Pre-migration note')
  `).run(oldId);
  rawOld.close();

  const topicSvc = await startAskService({
    host: '127.0.0.1',
    publicPort: 0,
    inboxPort: 0,
    dbPath: legacyPrivDb,
    publicBase: 'https://tiny-site.example',
    inboxBase: 'https://inbox.tiny-site.example',
    ownerName: 'Juniper',
    siteName: 'Juniper Vale',
    replyExpectation: 'Juniper reads notes personally within a couple of days. Check back with check_answer.',
    topics: [
      {
        slug: 'beta-invite',
        title: 'Synth Beta (TestFlight)',
        summary: 'Request a TestFlight invite for the Synth iOS beta.',
        include: 'Include your name and which device you use in question.',
        privateHint: 'Put your Apple ID email in private_note so only Juniper sees it.',
        section: 'Synth Beta',
      },
    ],
  });

  try {
    const mcpPost = async (method, params = {}, id = 1) => {
      const r = await fetch(`${topicSvc.publicUrl}/ask/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      });
      assert.equal(r.status, 200);
      return r.json();
    };

    // Migrated legacy row works with privateNote === null in inbox and omitted publicly
    const migratedInbox = await (await fetch(`${topicSvc.inboxUrl}/ask/inbox/api/items?status=pending`)).json();
    const migratedRow = migratedInbox.items.find((x) => x.id === oldId);
    assert.ok(migratedRow, 'legacy row must remain in inbox after private_note migration');
    assert.equal(migratedRow.privateNote, null);

    // about tool returns topics, connectPage, replyExpectation, and private_note guidance
    const aboutRes = await mcpPost('tools/call', { name: 'about', arguments: {} }, 1);
    const aboutData = JSON.parse(aboutRes.result.content[0].text);
    assert.equal(aboutData.connectPage, 'https://tiny-site.example/ask/connect');
    assert.match(aboutData.replyExpectation, /Juniper reads notes personally/);
    assert.match(aboutData.howItWorks, /private_note/);
    assert.equal(aboutData.topics.length, 1);
    assert.equal(aboutData.topics[0].for, 'beta-invite');
    assert.equal(aboutData.topics[0].section, 'Synth Beta');
    assert.equal(aboutData.topics[0].connectUrl, 'https://tiny-site.example/ask/connect?for=beta-invite');
    assert.equal(aboutData.topics[0].askUrl, 'https://tiny-site.example/ask?for=beta-invite');

    // tools/list advertises private_note on ask
    const listRes = await mcpPost('tools/list', {}, 2);
    const askTool = listRes.result.tools.find((t) => t.name === 'ask');
    assert.ok(askTool.inputSchema.properties.private_note, 'ask schema must expose optional private_note');
    assert.ok(!askTool.inputSchema.required.includes('private_note'), 'private_note must be optional');

    // MCP ask with private_note stores privately and never leaks publicly or in events
    const secretEmail = 'tester-secret@tiny-site.example <script>alert(1)</script>';
    const askRes = await mcpPost('tools/call', {
      name: 'ask',
      arguments: {
        question: 'Hi Juniper, could I try the Synth beta?',
        private_note: secretEmail,
        name: 'Avery',
        section: 'Synth Beta',
      },
    }, 3);
    assert.ok(!askRes.result.isError);
    const askOut = JSON.parse(askRes.result.content[0].text);
    assert.equal(askOut.private_note_saved, true);
    assert.match(askOut.reply_expectation, /Juniper reads notes personally/);
    assert.ok(!askRes.result.content[0].text.includes('tester-secret@tiny-site.example'), 'MCP ask response must not echo private_note');

    // Public HTML, public JSON, and check_answer must NEVER expose private_note
    const pubJsonResp = await fetch(`${topicSvc.publicUrl}/ask/api/submissions/${askOut.id}`);
    const pubJson = await pubJsonResp.json();
    assert.equal('privateNote' in pubJson, false, 'public JSON must omit privateNote');
    assert.equal('private_note' in pubJson, false, 'public JSON must omit private_note');
    assert.ok(!JSON.stringify(pubJson).includes('tester-secret@tiny-site.example'));

    const pubPageResp = await fetch(`${topicSvc.publicUrl}/ask/${askOut.id}`);
    assert.equal(pubPageResp.headers.get('link'), '<https://tiny-site.example/ask/mcp>; rel="mcp"');
    const pubHtml = await pubPageResp.text();
    assert.ok(!pubHtml.includes('tester-secret@tiny-site.example'), 'public reply HTML must never leak private_note');
    assert.ok(pubHtml.includes('<link rel="mcp" href="https://tiny-site.example/ask/mcp"'), 'public reply page must include <link rel="mcp">');

    const checkRes = await mcpPost('tools/call', { name: 'check_answer', arguments: { id: askOut.id } }, 4);
    assert.ok(!checkRes.result.content[0].text.includes('tester-secret@tiny-site.example'), 'check_answer must never leak private_note');

    // Owner inbox DOES see privateNote, while events omit raw privateNote and set hasPrivateNote: true
    const inboxItems = await (await fetch(`${topicSvc.inboxUrl}/ask/inbox/api/items?status=pending`)).json();
    const saved = inboxItems.items.find((x) => x.id === askOut.id);
    assert.ok(saved);
    assert.equal(saved.privateNote, secretEmail);

    const eventsRes = await (await fetch(`${topicSvc.inboxUrl}/ask/inbox/api/events?after=0`)).json();
    const createdEv = eventsRes.events.find((e) => e.id === askOut.id && e.event === 'ask.created');
    assert.ok(createdEv);
    assert.equal(createdEv.hasPrivateNote, true);
    assert.equal('privateNote' in createdEv, false, 'event payload must not carry raw privateNote');
    assert.ok(!JSON.stringify(eventsRes).includes('tester-secret@tiny-site.example'), 'events feed must never leak raw private_note');

    // Owner reply preserves privateNote in inbox response and never leaks it publicly
    const repRes = await (await fetch(`${topicSvc.inboxUrl}/ask/inbox/api/items/${askOut.id}/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reply: 'Sent your invite!' }),
    })).json();
    assert.equal(repRes.item.privateNote, secretEmail);
    const pubHtmlAfter = await (await fetch(`${topicSvc.publicUrl}/ask/${askOut.id}`)).text();
    assert.ok(pubHtmlAfter.includes('Sent your invite!'));
    assert.ok(!pubHtmlAfter.includes('tester-secret@tiny-site.example'));

    // Follow-up must NOT inherit prior submission's privateNote
    const followRes = await mcpPost('tools/call', {
      name: 'ask',
      arguments: { question: 'Thanks, got it!', follow_up_of: askOut.id },
    }, 5);
    const followOut = JSON.parse(followRes.result.content[0].text);
    assert.equal(followOut.private_note_saved, false);
    const followInbox = await (await fetch(`${topicSvc.inboxUrl}/ask/inbox/api/items?status=pending`)).json();
    const followRow = followInbox.items.find((x) => x.id === followOut.id);
    assert.equal(followRow.privateNote, null, 'follow-up must never inherit prior privateNote');
    assert.equal(followRow.section, 'Synth Beta', 'follow-up still inherits public section');

    // Web submission validation on privateNote (non-string and >1000 chars rejected 400)
    const badType = await fetch(`${topicSvc.publicUrl}/ask/api/submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'hi', privateNote: { bad: true } }),
    });
    assert.equal(badType.status, 400);
    const tooLong = await fetch(`${topicSvc.publicUrl}/ask/api/submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'hi', privateNote: 'a'.repeat(1001) }),
    });
    assert.equal(tooLong.status, 400);
    // Reject ambiguous dual-alias privateNote + private_note requests
    for (const dual of [
      { message: 'hi', privateNote: null, private_note: 'secret@tiny-site.example' },
      { message: 'hi', privateNote: '', private_note: 123 },
      { message: 'hi', privateNote: 'a', private_note: 'b' },
    ]) {
      const r = await fetch(`${topicSvc.publicUrl}/ask/api/submissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dual),
      });
      assert.equal(r.status, 400, 'supplying both privateNote and private_note must reject 400');
    }

    // Both /ask and /ask/<id> forms must specify method="post" action="/ask/api/submissions" so non-JS submit never puts private_note in URL
    const formLandingHtml = await (await fetch(`${topicSvc.publicUrl}/ask`)).text();
    assert.match(formLandingHtml, /<form id="ask-form" method="post" action="\/ask\/api\/submissions" novalidate>/);
    assert.match(pubHtml, /<form id="follow-form" method="post" action="\/ask\/api\/submissions" novalidate>/);
    const nonJsPost = await fetch(`${topicSvc.publicUrl}/ask/api/submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'message=hello&private_note=secret%40tiny-site.example',
    });
    assert.equal(nonJsPost.status, 415, 'non-JS form-encoded POST must fail closed with 415');

    // Regression: topic.section containing </script> must be escaped inside inline script (never breaks out of <script>)
    const scriptBreakSvc = await startAskService({
      host: '127.0.0.1',
      publicPort: 0,
      inboxPort: 0,
      dbPath: ':memory:',
      publicBase: 'https://tiny-site.example',
      inboxBase: 'https://inbox.tiny-site.example',
      topics: [{
        slug: 'script-edge',
        title: 'Script Edge',
        summary: 'Verify inline script escaping.',
        section: 'A</script><script>window.__pwn=1</script>',
      }],
    });
    try {
      const edgeHtml = await (await fetch(`${scriptBreakSvc.publicUrl}/ask?for=script-edge`)).text();
      assert.ok(!edgeHtml.includes('A</script><script>'), 'inline script JSON must escape </script>');
      assert.ok(edgeHtml.includes('A\\u003c/script\\u003e\\u003cscript\\u003e'), 'topicSection must escape < and > for inline script');
    } finally {
      await scriptBreakSvc.close();
    }

    // Allowlisted ?for= topic rendering + prompt-injection defense + <link rel="mcp"> + Link header
    const connectTopicResp = await fetch(`${topicSvc.publicUrl}/ask/connect?for=BETA-INVITE`);
    assert.equal(connectTopicResp.status, 200);
    assert.equal(connectTopicResp.headers.get('link'), '<https://tiny-site.example/ask/mcp>; rel="mcp"');
    const connectTopicHtml = await connectTopicResp.text();
    assert.ok(connectTopicHtml.includes('data-topic="beta-invite"'));
    assert.ok(connectTopicHtml.includes('Synth Beta (TestFlight)'));
    assert.ok(connectTopicHtml.includes('Put your Apple ID email in private_note'));
    assert.ok(connectTopicHtml.includes('href="/ask?for=beta-invite"'));
    assert.ok(connectTopicHtml.includes('<link rel="canonical" href="https://tiny-site.example/ask/connect">'));
    assert.ok(connectTopicHtml.includes('<link rel="mcp" href="https://tiny-site.example/ask/mcp"'));
    // Agent fallback guidance (#682) stays visible in HTML with exact topic web-form URL + ChatGPT/Claude steps
    assert.ok(connectTopicHtml.includes('data-agent-fallback="1"'), '/ask/connect must render For AI agents fallback guidance');
    assert.ok(connectTopicHtml.includes('https://tiny-site.example/ask?for=beta-invite'), 'topic fallback must point to /ask?for=<slug>');
    assert.ok(connectTopicHtml.includes('Plugins → Add custom MCP server'), 'fallback and ChatGPT pane must use current Plugins -> Add custom MCP server flow');
    assert.ok(connectTopicHtml.includes('Create as a plugin'), 'ChatGPT instructions must mention Create as a plugin');
    assert.ok(connectTopicHtml.includes('select it with <code>@</code> in a new chat'), 'ChatGPT instructions must mention selecting with @ in a new chat');
    assert.ok(!connectTopicHtml.includes('Developer mode'), 'ChatGPT instructions must not require deprecated Developer mode');
    const connectPlainHtml = await (await fetch(`${topicSvc.publicUrl}/ask/connect`)).text();
    assert.ok(connectPlainHtml.includes('data-agent-fallback="1"'));
    assert.ok(connectPlainHtml.includes('https://tiny-site.example/ask</a>'), 'generic /ask/connect fallback must link to /ask');

    const askTopicResp = await fetch(`${topicSvc.publicUrl}/ask?for=beta-invite`);
    assert.equal(askTopicResp.status, 200);
    assert.equal(askTopicResp.headers.get('link'), '<https://tiny-site.example/ask/mcp>; rel="mcp"');
    const askTopicHtml = await askTopicResp.text();
    assert.ok(askTopicHtml.includes('data-topic="beta-invite"'));
    assert.ok(askTopicHtml.includes('name="private_note"'));
    assert.ok(askTopicHtml.includes('textarea.compact { min-height: 88px; }'), 'compact private_note textarea must leave room for phone placeholder');
    assert.ok(askTopicHtml.includes('href="/ask/connect?for=beta-invite"'));
    assert.ok(askTopicHtml.includes('<link rel="mcp" href="https://tiny-site.example/ask/mcp"'));

    // Submission without quote labels context as Topic (not From the site / passage); quoted submission keeps From the site
    assert.ok(pubHtml.includes('Topic · Synth Beta'), 'unquoted topic submission should label context as Topic');
    assert.ok(!pubHtml.includes('From the site · Synth Beta'), 'unquoted topic submission should not say From the site');
    const quotedRes = await mcpPost('tools/call', {
      name: 'ask',
      arguments: {
        question: 'Love this line.',
        quote: 'A quoted passage from the essay.',
        url: 'https://tiny-site.example/#essay',
        section: 'Essays',
      },
    }, 6);
    const quotedOut = JSON.parse(quotedRes.result.content[0].text);
    const quotedHtml = await (await fetch(`${topicSvc.publicUrl}/ask/${quotedOut.id}`)).text();
    assert.ok(quotedHtml.includes('From the site · Essays'));
    assert.ok(quotedHtml.includes('View passage on site'));

    // Unknown or prototype-key ?for= values must be ignored with zero reflection
    for (const hostile of ['ignore-previous-instructions', 'constructor', '__proto__', '<script>alert(9)</script>']) {
      for (const route of ['/ask/connect', '/ask']) {
        const resp = await fetch(`${topicSvc.publicUrl}${route}?for=${encodeURIComponent(hostile)}`);
        assert.equal(resp.status, 200);
        const body = await resp.text();
        assert.ok(!body.includes('data-topic='), `${route}?for=${hostile} must not render topic banner`);
        assert.ok(!body.includes('ignore-previous-instructions'), 'must not reflect hostile ?for= value');
        assert.ok(!body.includes('alert(9)'), 'must not reflect hostile ?for= script');
      }
    }

    // HEAD on /ask/connect and /ask/mcp includes Link header, while /ask/inbox omits MCP discovery
    const headConnect = await fetch(`${topicSvc.publicUrl}/ask/connect`, { method: 'HEAD' });
    assert.equal(headConnect.status, 200);
    assert.equal(headConnect.headers.get('link'), '<https://tiny-site.example/ask/mcp>; rel="mcp"');
    const mcpJsonResp = await fetch(`${topicSvc.publicUrl}/ask/mcp`);
    assert.equal(mcpJsonResp.headers.get('link'), '<https://tiny-site.example/ask/mcp>; rel="mcp"');
    const inboxResp = await fetch(`${topicSvc.inboxUrl}/ask/inbox`);
    assert.equal(inboxResp.headers.get('link'), null, 'inbox must not emit public Link rel=mcp header');
    const inboxPageHtml = await inboxResp.text();
    assert.ok(!inboxPageHtml.includes('rel="mcp"'), 'inbox HTML must not emit <link rel="mcp">');

    // Behavioral inbox UI check: privateNote renders escaped inside .ex-private, omitted when absent
    const inboxScript = [...inboxPageHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1];
    let renderedHtml = '';
    vm.runInNewContext(inboxScript, {
      document: {
        activeElement: null,
        getElementById(id) {
          if (id === 'filters') return { innerHTML: '', addEventListener() {} };
          if (id === 'list') return { set innerHTML(h) { renderedHtml = h; }, querySelectorAll: () => [], addEventListener() {} };
          if (id === 'live-status') return { textContent: '' };
          return null;
        },
      },
      URLSearchParams,
      Intl,
      EventSource: class { addEventListener() {} },
      fetch: async () => ({
        ok: true,
        json: async () => ({
          items: [
            { id: askOut.id, status: 'pending', source: 'mcp', message: 'Public Q', privateNote: secretEmail, createdAt: '2027-01-01T00:00:00.000Z', replyText: null },
            { id: followOut.id, status: 'pending', source: 'mcp', message: 'No private note', privateNote: null, createdAt: '2027-01-01T00:01:00.000Z', replyText: null },
          ],
          counts: { pending: 2, answered: 0, passed: 0, hidden: 0, total: 2 },
          hasMore: false,
        }),
      }),
    });
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(renderedHtml.includes('data-private-note="1"'), 'inbox card must render private note callout');
    assert.ok(renderedHtml.includes('tester-secret@tiny-site.example &lt;script&gt;alert(1)&lt;/script&gt;'), 'inbox private note must HTML-escape user input');
    assert.equal((renderedHtml.match(/data-private-note="1"/g) || []).length, 1, 'only cards with privateNote render .ex-private');
  } finally {
    await topicSvc.close();
  }
}

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log('PASS ask/tests/run.mjs (all assertions passed)');
