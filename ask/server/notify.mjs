// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Ask Kit.
// Push alert hub: owner SSE subscribers + optional HMAC-SHA256 outbound webhook.

import crypto from 'node:crypto';

const HEADER_PREFIX_RE = /^[A-Za-z][A-Za-z0-9-]{0,31}$/;

export function createAlertHub({
  webhookUrl = null,
  webhookToken = null,
  webhookSecret = null,
  headerPrefix = 'X-WIP-Ask',
  log = () => {},
} = {}) {
  if (typeof headerPrefix !== 'string' || !HEADER_PREFIX_RE.test(headerPrefix)) {
    throw new Error('Invalid webhook headerPrefix');
  }
  let validatedWebhookUrl = null;
  if (webhookUrl) {
    let parsed;
    try {
      parsed = new URL(webhookUrl);
    } catch {
      throw new Error('Invalid webhookUrl: must be a valid http(s) URL');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Invalid webhookUrl: must use http or https');
    }
    validatedWebhookUrl = parsed.href;
  }
  const subscribers = new Set();

  function subscribe(res) {
    subscribers.add(res);
    return () => subscribers.delete(res);
  }

  function broadcastSse(event) {
    const frame = `id: ${event.seq}\nevent: ${event.event}\ndata: ${JSON.stringify(event)}\n\n`;
    for (const res of subscribers) {
      try {
        res.write(frame);
      } catch {
        subscribers.delete(res);
      }
    }
  }

  async function dispatchWebhook(event) {
    if (!validatedWebhookUrl) return { delivered: false, reason: 'unconfigured' };
    const body = JSON.stringify(event);
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'User-Agent': 'wip-ask-kit/0.1',
      [`${headerPrefix}-Event`]: event.event,
      [`${headerPrefix}-Seq`]: String(event.seq),
    };
    if (webhookToken) {
      headers.Authorization = `Bearer ${webhookToken}`;
    }
    if (webhookSecret) {
      const sig = crypto.createHmac('sha256', webhookSecret).update(body).digest('hex');
      headers[`${headerPrefix}-Signature`] = `sha256=${sig}`;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const r = await fetch(validatedWebhookUrl, {
        method: 'POST',
        headers,
        body,
        signal: ctrl.signal,
      });
      if (!r.ok) {
        log(`webhook HTTP ${r.status} for seq ${event.seq}`);
        return { delivered: false, status: r.status };
      }
      return { delivered: true, status: r.status };
    } catch (err) {
      log(`webhook error for seq ${event.seq}: ${err.message}`);
      return { delivered: false, error: err.message };
    } finally {
      clearTimeout(timer);
    }
  }

  function emit(event) {
    broadcastSse(event);
    if (validatedWebhookUrl && event.event === 'ask.created') {
      return dispatchWebhook(event);
    }
    return Promise.resolve({ delivered: false, reason: 'skipped' });
  }

  function close() {
    for (const res of subscribers) {
      try { res.end(); } catch {}
    }
    subscribers.clear();
  }

  return { subscribe, emit, close, subscriberCount: () => subscribers.size };
}
