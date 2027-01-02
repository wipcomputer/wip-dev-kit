// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Ask Kit.
// SQLite-backed storage for Ask submissions and monotonic alert events.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const VALID_SOURCES = new Set(['orb', 'web', 'mcp']);
const VALID_STATUSES = new Set(['pending', 'answered', 'passed', 'hidden']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

function cleanStr(value, maxLen) {
  if (typeof value !== 'string') return null;
  const s = value.replace(/\r\n?/g, '\n').trim();
  if (!s) return null;
  return s.slice(0, maxLen);
}

function cleanUrl(value, allowedOrigins = null) {
  const s = cleanStr(value, 1000);
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (allowedOrigins && allowedOrigins.size > 0 && !allowedOrigins.has(u.origin)) {
      return null;
    }
    return u.href;
  } catch {
    return null;
  }
}

function buildAllowedOrigins(publicBase, extraOrigins = null) {
  const origins = new Set();
  if (publicBase) {
    try {
      origins.add(new URL(publicBase).origin);
    } catch {}
  }
  if (extraOrigins) {
    for (const o of extraOrigins) origins.add(o);
  }
  return origins;
}

function tightenDbPermissions(resolvedPath) {
  if (process.platform === 'win32') return;
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.chmodSync(resolvedPath + suffix, 0o600);
    } catch (err) {
      if (err && err.code !== 'ENOENT') throw err;
    }
  }
}

export function openAskStore(dbPath, { eventSchema = 'wip.ask.alert.v1' } = {}) {
  const resolvedDbPath = dbPath !== ':memory:' ? path.resolve(dbPath) : null;
  if (resolvedDbPath) {
    fs.mkdirSync(path.dirname(resolvedDbPath), { recursive: true, mode: 0o700 });
    if (process.platform !== 'win32' && !fs.existsSync(resolvedDbPath)) {
      const fd = fs.openSync(resolvedDbPath, 'a', 0o600);
      fs.closeSync(fd);
    }
  }
  const prevUmask = resolvedDbPath && process.platform !== 'win32' ? process.umask(0o077) : null;
  let db;
  try {
    db = new DatabaseSync(dbPath);
    db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS submissions (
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
        private_note TEXT,
        follow_up_of TEXT,
        reply_text TEXT,
        replied_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_submissions_status_created
        ON submissions (status, created_at DESC);

      CREATE TABLE IF NOT EXISTS events (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        event_type TEXT NOT NULL,
        submission_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
    `);
  } finally {
    if (prevUmask !== null) process.umask(prevUmask);
  }
  if (resolvedDbPath) tightenDbPermissions(resolvedDbPath);

  const cols = new Set(db.prepare('PRAGMA table_info(submissions)').all().map((c) => c.name));
  if (!cols.has('prior_status')) {
    db.exec('ALTER TABLE submissions ADD COLUMN prior_status TEXT');
  }
  if (!cols.has('private_note')) {
    db.exec('ALTER TABLE submissions ADD COLUMN private_note TEXT');
  }

  const stmtInsert = db.prepare(`
    INSERT INTO submissions (
      id, created_at, updated_at, source, status,
      sender_name, section, url, quote, message, private_note, follow_up_of
    ) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtGet = db.prepare(`SELECT * FROM submissions WHERE id = ?`);
  const stmtInsertEvent = db.prepare(`
    INSERT INTO events (event_type, submission_id, created_at, payload_json)
    VALUES (?, ?, ?, ?)
  `);
  const stmtReply = db.prepare(`
    UPDATE submissions
    SET status = 'answered', prior_status = NULL, reply_text = ?, replied_at = ?, updated_at = ?
    WHERE id = ?
  `);
  const stmtStatus = db.prepare(`
    UPDATE submissions
    SET status = ?, prior_status = ?, updated_at = ?
    WHERE id = ?
  `);
  const stmtCounts = db.prepare(`
    SELECT status, COUNT(*) AS count FROM submissions GROUP BY status
  `);

  function rowToRecord(row) {
    if (!row) return null;
    return {
      id: row.id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      source: row.source,
      status: row.status,
      senderName: row.sender_name || null,
      section: row.section || null,
      url: row.url || null,
      quote: row.quote || null,
      message: row.message,
      privateNote: row.private_note || null,
      followUpOf: row.follow_up_of || null,
      replyText: row.reply_text || null,
      repliedAt: row.replied_at || null,
    };
  }

  function recordEvent(eventType, submission, extra = {}) {
    const now = new Date().toISOString();
    const payload = {
      schema: eventSchema,
      event: eventType,
      id: submission.id,
      createdAt: submission.createdAt,
      eventAt: now,
      status: submission.status,
      source: submission.source,
      senderName: submission.senderName,
      section: submission.section,
      url: submission.url,
      quote: submission.quote,
      message: submission.message,
      hasPrivateNote: Boolean(submission.privateNote),
      followUpOf: submission.followUpOf,
      replyText: submission.replyText,
      repliedAt: submission.repliedAt,
      ...extra,
    };
    const res = stmtInsertEvent.run(eventType, submission.id, now, JSON.stringify(payload));
    const seq = Number(res.lastInsertRowid);
    return { seq, ...payload };
  }

  function createSubmission(input, urls = {}) {
    const rawMsg = input?.message ?? input?.question ?? input?.text;
    if (rawMsg != null && typeof rawMsg !== 'string') {
      throw Object.assign(new Error('Message must be a string.'), { status: 400 });
    }
    const normMsg = rawMsg == null ? '' : rawMsg.replace(/\r\n?/g, '\n').trim();
    if (!normMsg) {
      throw Object.assign(new Error('Message is required.'), { status: 400 });
    }
    if (normMsg.length > 4000) {
      throw Object.assign(new Error('Message must be 4,000 characters or fewer.'), { status: 400 });
    }
    const hasCamelPrivate = input != null && Object.prototype.hasOwnProperty.call(input, 'privateNote') && input.privateNote !== undefined;
    const hasSnakePrivate = input != null && Object.prototype.hasOwnProperty.call(input, 'private_note') && input.private_note !== undefined;
    if (hasCamelPrivate && hasSnakePrivate) {
      throw Object.assign(new Error('Provide either privateNote or private_note, not both.'), { status: 400 });
    }
    const rawPrivate = hasCamelPrivate ? input.privateNote : (hasSnakePrivate ? input.private_note : undefined);
    if (rawPrivate != null && typeof rawPrivate !== 'string') {
      throw Object.assign(new Error('Private note must be a string.'), { status: 400 });
    }
    const normPrivate = rawPrivate == null ? '' : rawPrivate.replace(/\r\n?/g, '\n').trim();
    if (normPrivate.length > 1000) {
      throw Object.assign(new Error('Private note must be 1,000 characters or fewer.'), { status: 400 });
    }
    const privateNote = normPrivate || null;
    const allowedOrigins = buildAllowedOrigins(urls.publicBase, urls.allowedLinkOrigins);
    const message = normMsg;
    const source = VALID_SOURCES.has(input?.source) ? input.source : 'web';
    const senderName = cleanStr(input?.senderName ?? input?.name, 120);
    let section = cleanStr(input?.section ?? input?.label, 200);
    let url = cleanUrl(input?.url, allowedOrigins);
    let quote = cleanStr(input?.quote, 600);
    let followUpOf = null;

    const rawFollow = cleanStr(input?.followUpOf ?? input?.follow_up_of, 64);
    if (rawFollow) {
      if (!isUuid(rawFollow)) {
        throw Object.assign(new Error('Invalid follow_up_of id.'), { status: 400 });
      }
      const prior = rowToRecord(stmtGet.get(rawFollow));
      if (!prior || prior.status === 'hidden') {
        throw Object.assign(new Error('Referenced submission not found.'), { status: 404 });
      }
      followUpOf = prior.id;
      if (!section && prior.section) section = prior.section;
      if (!url && prior.url) url = cleanUrl(prior.url, allowedOrigins);
      if (!quote && prior.quote) quote = prior.quote;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    stmtInsert.run(id, now, now, source, senderName, section, url, quote, message, privateNote, followUpOf);
    const submission = rowToRecord(stmtGet.get(id));
    const replyUrl = urls.publicBase ? `${urls.publicBase.replace(/\/$/, '')}/ask/${id}` : `/ask/${id}`;
    const inboxUrl = urls.inboxBase ? `${urls.inboxBase.replace(/\/$/, '')}/ask/inbox#${id}` : `/ask/inbox#${id}`;
    const event = recordEvent('ask.created', submission, { replyUrl, inboxUrl });
    return { submission, event };
  }

  function getPublicSubmission(id) {
    if (!isUuid(id)) return null;
    const rec = rowToRecord(stmtGet.get(id));
    if (!rec || rec.status === 'hidden') return null;
    const { privateNote: _privateNote, ...pub } = rec;
    if (pub.status !== 'answered') {
      return { ...pub, replyText: null, repliedAt: null };
    }
    return pub;
  }

  function getCounts() {
    const counts = { pending: 0, answered: 0, passed: 0, hidden: 0, total: 0 };
    for (const r of stmtCounts.all()) {
      if (r.status in counts) counts[r.status] = Number(r.count);
      if (r.status !== 'hidden') counts.total += Number(r.count);
    }
    return counts;
  }

  function listInbox({ status = null, limit = 50, offset = 0 } = {}) {
    const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
    const safeOffset = Math.max(0, Math.floor(Number(offset) || 0));
    const fetchLimit = safeLimit + 1;
    const rows = status && VALID_STATUSES.has(status)
      ? db.prepare(`SELECT * FROM submissions WHERE status = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`).all(status, fetchLimit, safeOffset)
      : db.prepare(`SELECT * FROM submissions WHERE status != 'hidden' ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`).all(fetchLimit, safeOffset);
    const hasMore = rows.length > safeLimit;
    const pageRows = hasMore ? rows.slice(0, safeLimit) : rows;
    return {
      items: pageRows.map(rowToRecord),
      counts: getCounts(),
      offset: safeOffset,
      limit: safeLimit,
      hasMore,
      nextOffset: hasMore ? safeOffset + safeLimit : null,
    };
  }

  function replySubmission(id, replyText, urls = {}) {
    if (!isUuid(id)) throw Object.assign(new Error('Invalid id.'), { status: 400 });
    if (replyText != null && typeof replyText !== 'string') {
      throw Object.assign(new Error('Reply text must be a string.'), { status: 400 });
    }
    const text = replyText == null ? '' : replyText.replace(/\r\n?/g, '\n').trim();
    if (!text) throw Object.assign(new Error('Reply text is required.'), { status: 400 });
    if (text.length > 8000) {
      throw Object.assign(new Error('Reply must be 8,000 characters or fewer.'), { status: 400 });
    }
    const existing = rowToRecord(stmtGet.get(id));
    if (!existing) throw Object.assign(new Error('Submission not found.'), { status: 404 });
    if (existing.status === 'hidden') {
      throw Object.assign(new Error('Hidden submission must be unhidden before replying.'), { status: 409 });
    }
    const now = new Date().toISOString();
    stmtReply.run(text, now, now, id);
    const submission = rowToRecord(stmtGet.get(id));
    const replyUrl = urls.publicBase ? `${urls.publicBase.replace(/\/$/, '')}/ask/${id}` : `/ask/${id}`;
    const event = recordEvent('ask.answered', submission, { replyUrl });
    return { submission, event };
  }

  function setStatus(id, status, urls = {}) {
    if (!isUuid(id)) throw Object.assign(new Error('Invalid id.'), { status: 400 });
    if (!VALID_STATUSES.has(status) || status === 'answered') {
      throw Object.assign(new Error('Unsupported status.'), { status: 400 });
    }
    const rawExisting = stmtGet.get(id);
    const existing = rowToRecord(rawExisting);
    if (!existing) throw Object.assign(new Error('Submission not found.'), { status: 404 });
    if (existing.status === 'hidden' && status !== 'hidden') {
      throw Object.assign(new Error('Hidden submission must be explicitly unhidden first.'), { status: 409 });
    }
    const now = new Date().toISOString();
    const priorStatus = status === 'hidden'
      ? (existing.status === 'hidden' ? (rawExisting.prior_status || null) : existing.status)
      : null;
    stmtStatus.run(status, priorStatus, now, id);
    const submission = rowToRecord(stmtGet.get(id));
    const replyUrl = urls.publicBase ? `${urls.publicBase.replace(/\/$/, '')}/ask/${id}` : `/ask/${id}`;
    const event = recordEvent(`ask.${status}`, submission, { replyUrl });
    return { submission, event };
  }

  function unhideSubmission(id, urls = {}) {
    if (!isUuid(id)) throw Object.assign(new Error('Invalid id.'), { status: 400 });
    const rawExisting = stmtGet.get(id);
    const existing = rowToRecord(rawExisting);
    if (!existing) throw Object.assign(new Error('Submission not found.'), { status: 404 });
    if (existing.status !== 'hidden') {
      throw Object.assign(new Error('Only hidden submissions can be unhidden.'), { status: 409 });
    }
    const savedPrior = rawExisting.prior_status;
    // Fail closed whenever prior_status was not explicitly recorded (legacy or partially upgraded
    // hidden rows): keep stored replies redacted as 'passed' in the owner inbox until explicit unpass
    // so unhide never implicitly republishes a withdrawn reply, even under truncated or same-ms history.
    const nextStatus = (savedPrior === 'pending' || savedPrior === 'answered' || savedPrior === 'passed')
      ? savedPrior
      : (existing.replyText ? 'passed' : 'pending');
    const now = new Date().toISOString();
    stmtStatus.run(nextStatus, null, now, id);
    const submission = rowToRecord(stmtGet.get(id));
    const replyUrl = urls.publicBase ? `${urls.publicBase.replace(/\/$/, '')}/ask/${id}` : `/ask/${id}`;
    const event = recordEvent(`ask.${nextStatus}`, submission, { replyUrl });
    return { submission, event };
  }

  function unpassSubmission(id, urls = {}) {
    if (!isUuid(id)) throw Object.assign(new Error('Invalid id.'), { status: 400 });
    const existing = rowToRecord(stmtGet.get(id));
    if (!existing) throw Object.assign(new Error('Submission not found.'), { status: 404 });
    if (existing.status !== 'passed') {
      throw Object.assign(new Error('Only passed submissions can be unpassed.'), { status: 409 });
    }
    const nextStatus = existing.replyText ? 'answered' : 'pending';
    const now = new Date().toISOString();
    stmtStatus.run(nextStatus, null, now, id);
    const submission = rowToRecord(stmtGet.get(id));
    const replyUrl = urls.publicBase ? `${urls.publicBase.replace(/\/$/, '')}/ask/${id}` : `/ask/${id}`;
    const event = recordEvent(`ask.${nextStatus}`, submission, { replyUrl });
    return { submission, event };
  }

  function listEvents({ afterSeq = 0, limit = 100 } = {}) {
    const safeAfter = Math.max(0, Number(afterSeq) || 0);
    const safeLimit = Math.min(500, Math.max(1, Number(limit) || 100));
    const rows = db.prepare(`
      SELECT seq, payload_json FROM events WHERE seq > ? ORDER BY seq ASC LIMIT ?
    `).all(safeAfter, safeLimit);
    return rows.map((r) => ({ seq: Number(r.seq), ...JSON.parse(r.payload_json) }));
  }

  function close() {
    db.close();
  }

  return {
    createSubmission,
    getPublicSubmission,
    getCounts,
    listInbox,
    replySubmission,
    setStatus,
    unhideSubmission,
    unpassSubmission,
    listEvents,
    close,
  };
}
