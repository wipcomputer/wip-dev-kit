// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Barbary Kit.
// SQLite-backed storage for members, chat messages, ownership challenges, and rooms.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { normalizeLogin } from '../door/auth.mjs';

export const DEFAULT_MAX_ROOMS_PER_MEMBER = 3;
export const DEFAULT_CHALLENGE_TTL_MS = 15 * 60 * 1000;
export const DEFAULT_ONLINE_WINDOW_MS = 15 * 60 * 1000;

const MEMBER_STATUSES = new Set(['pending', 'active', 'revoked']);
const ROOM_STATUSES = new Set(['active', 'hidden', 'delisted']);
const REVOKED_DIGEST = 'revoked';

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

function constantTimeHexEq(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || a.length !== 64) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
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

function httpErr(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function mapMember(row) {
  if (!row) return null;
  return {
    login: row.login,
    displayName: row.display_name,
    status: row.status,
    canRoom: row.can_room === 1,
    canTracker: row.can_tracker === 1,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMessage(row) {
  return {
    id: row.id,
    authorLogin: row.author_login,
    authorName: row.author_name,
    body: row.body,
    createdAt: row.created_at,
  };
}

function mapRoom(row, now, onlineWindowMs = DEFAULT_ONLINE_WINDOW_MS) {
  if (!row) return null;
  let tags = [];
  try {
    const parsed = JSON.parse(row.rooms_json);
    if (Array.isArray(parsed)) tags = parsed;
  } catch {}
  const lastHb = row.last_heartbeat_at ?? null;
  const isOnline = row.status === 'active' && lastHb !== null && (now - lastHb) <= onlineWindowMs && now >= lastHb;
  return {
    id: row.id,
    ownerLogin: row.owner_login,
    canonicalOrigin: row.canonical_origin,
    name: row.name,
    tagline: row.tagline,
    ownerName: row.owner_name,
    publicUrl: row.public_url,
    askUrl: row.ask_url,
    askMcpUrl: row.ask_mcp_url,
    llmsTxtUrl: row.llms_txt_url,
    privateUrl: row.private_url,
    rooms: tags,
    contactNote: row.contact_note,
    lastHeartbeatAt: lastHb,
    availability: isOnline ? 'online' : 'offline',
    availabilitySource: 'self-reported',
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function openBarbaryStore(dbPath = ':memory:', { nowFn = () => Date.now(), maxRoomsPerMember = DEFAULT_MAX_ROOMS_PER_MEMBER } = {}) {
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

      CREATE TABLE IF NOT EXISTS members (
        login TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        can_room INTEGER NOT NULL DEFAULT 0,
        can_tracker INTEGER NOT NULL DEFAULT 0,
        note TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        author_login TEXT NOT NULL,
        author_name TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS challenges (
        id TEXT PRIMARY KEY,
        member_login TEXT NOT NULL,
        canonical_origin TEXT NOT NULL,
        nonce TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        used_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS rooms (
        id TEXT PRIMARY KEY,
        owner_login TEXT NOT NULL,
        canonical_origin TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        tagline TEXT NOT NULL,
        owner_name TEXT NOT NULL,
        public_url TEXT NOT NULL,
        ask_url TEXT NOT NULL,
        ask_mcp_url TEXT NOT NULL,
        llms_txt_url TEXT NOT NULL,
        private_url TEXT,
        rooms_json TEXT NOT NULL,
        contact_note TEXT,
        heartbeat_digest TEXT NOT NULL,
        last_heartbeat_at INTEGER,
        status TEXT NOT NULL DEFAULT 'active',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
    if (resolvedDbPath) tightenDbPermissions(resolvedDbPath);
  } finally {
    if (prevUmask !== null) process.umask(prevUmask);
  }

  function now() {
    return nowFn();
  }

  function withImmediateTx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const res = fn();
      db.exec('COMMIT');
      return res;
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch {}
      throw err;
    }
  }

  function requireActiveMember(rawLogin, { needRoom = false, needTracker = false } = {}) {
    const login = normalizeLogin(rawLogin);
    if (!login) throw httpErr(403, 'Authenticated member login required.');
    const row = db.prepare('SELECT * FROM members WHERE login = ?').get(login);
    if (!row || row.status !== 'active') throw httpErr(403, 'Active member confirmation required.');
    if (needRoom && row.can_room !== 1) throw httpErr(403, 'Room access not enabled for this member.');
    if (needTracker && row.can_tracker !== 1) throw httpErr(403, 'Tracker access not enabled for this member.');
    return mapMember(row);
  }

  function getMember(rawLogin) {
    const login = normalizeLogin(rawLogin);
    if (!login) return null;
    return mapMember(db.prepare('SELECT * FROM members WHERE login = ?').get(login));
  }

  function recordPendingVisit(rawLogin, displayName = '') {
    const login = normalizeLogin(rawLogin);
    if (!login) throw httpErr(400, 'Invalid member login.');
    const existing = getMember(login);
    if (existing) return existing;
    const ts = now();
    const cleanName = (typeof displayName === 'string' && displayName.trim()) ? displayName.trim().slice(0, 80) : login;
    db.prepare(`
      INSERT INTO members (login, display_name, status, can_room, can_tracker, note, created_at, updated_at)
      VALUES (?, ?, 'pending', 0, 0, NULL, ?, ?)
    `).run(login, cleanName, ts, ts);
    return getMember(login);
  }

  function confirmMember({ login: rawLogin, displayName = '', canRoom = true, canTracker = true, note = undefined }) {
    const login = normalizeLogin(rawLogin);
    if (!login) throw httpErr(400, 'Invalid member login.');
    return withImmediateTx(() => {
      const ts = now();
      const existing = getMember(login);
      const name = (typeof displayName === 'string' && displayName.trim())
        ? displayName.trim().slice(0, 80)
        : (existing?.displayName || login);
      let cleanNote;
      if (note === undefined) {
        cleanNote = existing?.note ?? null;
      } else if (typeof note === 'string' && note.trim()) {
        cleanNote = note.trim().slice(0, 300);
      } else {
        cleanNote = null;
      }
      if (existing) {
        db.prepare(`
          UPDATE members
          SET display_name = ?, status = 'active', can_room = ?, can_tracker = ?, note = ?, updated_at = ?
          WHERE login = ?
        `).run(name, canRoom ? 1 : 0, canTracker ? 1 : 0, cleanNote, ts, login);
      } else {
        db.prepare(`
          INSERT INTO members (login, display_name, status, can_room, can_tracker, note, created_at, updated_at)
          VALUES (?, ?, 'active', ?, ?, ?, ?, ?)
        `).run(login, name, canRoom ? 1 : 0, canTracker ? 1 : 0, cleanNote, ts, ts);
      }
      // Removing Tracker permission immediately invalidates outstanding challenges and heartbeat credentials.
      if (!canTracker) {
        db.prepare('DELETE FROM challenges WHERE member_login = ?').run(login);
        db.prepare('UPDATE rooms SET heartbeat_digest = ?, updated_at = ? WHERE owner_login = ?')
          .run(REVOKED_DIGEST, ts, login);
      }
      return getMember(login);
    });
  }

  function revokeMember(rawLogin) {
    const login = normalizeLogin(rawLogin);
    if (!login) throw httpErr(400, 'Invalid member login.');
    return withImmediateTx(() => {
      const ts = now();
      const existing = getMember(login);
      if (!existing) {
        db.prepare(`
          INSERT INTO members (login, display_name, status, can_room, can_tracker, note, created_at, updated_at)
          VALUES (?, ?, 'revoked', 0, 0, NULL, ?, ?)
        `).run(login, login, ts, ts);
      } else {
        db.prepare(`
          UPDATE members
          SET status = 'revoked', can_room = 0, can_tracker = 0, updated_at = ?
          WHERE login = ?
        `).run(ts, login);
      }
      db.prepare('DELETE FROM challenges WHERE member_login = ?').run(login);
      db.prepare(`
        UPDATE rooms
        SET status = 'delisted', heartbeat_digest = ?, updated_at = ?
        WHERE owner_login = ?
      `).run(REVOKED_DIGEST, ts, login);
      return getMember(login);
    });
  }

  function listMembers() {
    return db.prepare('SELECT * FROM members ORDER BY created_at ASC, login ASC').all().map(mapMember);
  }

  function addMessage({ authorLogin, authorName, body }) {
    const member = requireActiveMember(authorLogin, { needRoom: true });
    const text = typeof body === 'string' ? body.replace(/\r\n?/g, '\n').trim() : '';
    if (!text) throw httpErr(400, 'Message cannot be empty.');
    if (text.length > 2000) throw httpErr(400, 'Message must be 2000 characters or fewer.');
    const name = typeof authorName === 'string' && authorName.trim() ? authorName.trim().slice(0, 80) : member.displayName;
    const ts = now();
    const res = db.prepare(`
      INSERT INTO messages (author_login, author_name, body, created_at)
      VALUES (?, ?, ?, ?)
    `).run(member.login, name, text, ts);
    return {
      id: Number(res.lastInsertRowid),
      authorLogin: member.login,
      authorName: name,
      body: text,
      createdAt: ts,
    };
  }

  function listMessages(limit = 50) {
    const bounded = Math.max(1, Math.min(200, Number.isInteger(limit) ? limit : 50));
    return db.prepare('SELECT * FROM messages ORDER BY id DESC LIMIT ?').all(bounded).reverse().map(mapMessage);
  }

  function createChallenge({ memberLogin, canonicalOrigin, ttlMs = DEFAULT_CHALLENGE_TTL_MS }) {
    const member = requireActiveMember(memberLogin, { needTracker: true });
    const id = crypto.randomUUID();
    const nonce = crypto.randomBytes(24).toString('base64url');
    const expiresAt = now() + ttlMs;
    db.prepare(`
      INSERT INTO challenges (id, member_login, canonical_origin, nonce, expires_at, used_at)
      VALUES (?, ?, ?, ?, ?, NULL)
    `).run(id, member.login, canonicalOrigin, nonce, expiresAt);
    return { id, memberLogin: member.login, canonicalOrigin, nonce, expiresAt };
  }

  function peekChallenge({ memberLogin, canonicalOrigin, nonce }) {
    const login = normalizeLogin(memberLogin);
    if (!login || typeof nonce !== 'string' || !nonce.trim()) return false;
    const row = db.prepare(`
      SELECT * FROM challenges
      WHERE member_login = ? AND canonical_origin = ? AND nonce = ? AND used_at IS NULL
      LIMIT 1
    `).get(login, canonicalOrigin, nonce.trim());
    if (!row) return false;
    return now() <= row.expires_at;
  }

  function countActiveRoomsByOwner(ownerLogin) {
    const login = normalizeLogin(ownerLogin);
    if (!login) return 0;
    const row = db.prepare(`SELECT COUNT(*) AS c FROM rooms WHERE owner_login = ? AND status = 'active'`).get(login);
    return Number(row?.c || 0);
  }

  /**
   * Atomically re-verify active Tracker authorization, challenge validity, moderation state,
   * origin uniqueness, and per-member room cap immediately before committing a registration.
   */
  function completeRoomRegistration({ ownerLogin, canonicalOrigin, nonce, manifest, maxRooms = maxRoomsPerMember }) {
    return withImmediateTx(() => {
      const member = requireActiveMember(ownerLogin, { needTracker: true });
      if (typeof nonce !== 'string' || !nonce.trim()) {
        throw httpErr(403, 'Valid registration challenge is required.');
      }
      const ch = db.prepare(`
        SELECT * FROM challenges
        WHERE member_login = ? AND canonical_origin = ? AND nonce = ?
        LIMIT 1
      `).get(member.login, canonicalOrigin, nonce.trim());
      if (!ch) throw httpErr(403, 'Challenge does not match member and origin.');
      if (ch.used_at !== null) throw httpErr(409, 'Challenge has already been used.');
      const ts = now();
      if (ts > ch.expires_at) throw httpErr(410, 'Challenge has expired.');

      const existing = db.prepare('SELECT * FROM rooms WHERE canonical_origin = ?').get(manifest.publicUrl);
      if (existing && existing.owner_login !== member.login) {
        throw httpErr(409, 'A room for this canonical origin is already registered by another member.');
      }
      if (existing && existing.status !== 'active') {
        throw httpErr(403, 'This origin has been moderated by the Tracker owner and cannot be re-activated.');
      }
      if (!existing && countActiveRoomsByOwner(member.login) >= maxRooms) {
        throw httpErr(429, `Active room limit reached (${maxRooms} rooms per member).`);
      }

      db.prepare('UPDATE challenges SET used_at = ? WHERE id = ?').run(ts, ch.id);

      const rawCredential = crypto.randomBytes(32).toString('base64url');
      const digest = sha256Hex(rawCredential);
      const id = existing ? existing.id : crypto.randomUUID();
      const tagsJson = JSON.stringify(manifest.rooms);
      if (existing) {
        db.prepare(`
          UPDATE rooms
          SET name = ?, tagline = ?, owner_name = ?, public_url = ?, ask_url = ?, ask_mcp_url = ?,
              llms_txt_url = ?, private_url = ?, rooms_json = ?, contact_note = ?,
              heartbeat_digest = ?, updated_at = ?
          WHERE id = ?
        `).run(
          manifest.name, manifest.tagline, manifest.ownerName, manifest.publicUrl,
          manifest.askUrl, manifest.askMcpUrl, manifest.llmsTxtUrl, manifest.privateUrl,
          tagsJson, manifest.contactNote, digest, ts, id
        );
      } else {
        db.prepare(`
          INSERT INTO rooms (
            id, owner_login, canonical_origin, name, tagline, owner_name,
            public_url, ask_url, ask_mcp_url, llms_txt_url, private_url,
            rooms_json, contact_note, heartbeat_digest, last_heartbeat_at, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'active', ?, ?)
        `).run(
          id, member.login, manifest.publicUrl, manifest.name, manifest.tagline, manifest.ownerName,
          manifest.publicUrl, manifest.askUrl, manifest.askMcpUrl, manifest.llmsTxtUrl, manifest.privateUrl,
          tagsJson, manifest.contactNote, digest, ts, ts
        );
      }
      const row = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id);
      return { room: mapRoom(row, ts), heartbeatCredential: rawCredential };
    });
  }

  function getRoom(id, onlineWindowMs = DEFAULT_ONLINE_WINDOW_MS) {
    if (typeof id !== 'string' || !id.trim()) return null;
    const row = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id.trim());
    return mapRoom(row, now(), onlineWindowMs);
  }

  function listVisibleRooms({ onlineWindowMs = DEFAULT_ONLINE_WINDOW_MS, availability = null, tag = null, query = null } = {}) {
    const ts = now();
    const rows = db.prepare(`SELECT * FROM rooms WHERE status = 'active' ORDER BY name COLLATE BINARY ASC, id ASC`).all();
    let list = rows.map((r) => mapRoom(r, ts, onlineWindowMs));
    if (availability === 'online' || availability === 'offline') {
      list = list.filter((r) => r.availability === availability);
    }
    if (typeof tag === 'string' && tag.trim()) {
      const needle = tag.trim().toLowerCase();
      list = list.filter((r) => r.rooms.includes(needle));
    }
    if (typeof query === 'string' && query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter((r) =>
        r.name.toLowerCase().includes(q)
        || r.tagline.toLowerCase().includes(q)
        || r.ownerName.toLowerCase().includes(q)
        || r.publicUrl.toLowerCase().includes(q)
        || r.rooms.some((t) => t.includes(q))
      );
    }
    return list;
  }

  function listAllRoomsForOwner(onlineWindowMs = DEFAULT_ONLINE_WINDOW_MS) {
    const ts = now();
    return db.prepare('SELECT * FROM rooms ORDER BY updated_at DESC, id ASC').all().map((r) => mapRoom(r, ts, onlineWindowMs));
  }

  function updateRoom({ id, ownerLogin, patch }) {
    const member = requireActiveMember(ownerLogin, { needTracker: true });
    const row = db.prepare('SELECT * FROM rooms WHERE id = ?').get(String(id || '').trim());
    if (!row) throw httpErr(404, 'Room not found.');
    if (row.owner_login !== member.login) throw httpErr(403, 'Only the room owner can modify this listing.');
    if (row.status !== 'active') throw httpErr(403, 'Moderated rooms cannot be edited by members.');
    const nextName = patch.name !== undefined ? patch.name : row.name;
    const nextTagline = patch.tagline !== undefined ? patch.tagline : row.tagline;
    const nextTags = patch.rooms !== undefined ? JSON.stringify(patch.rooms) : row.rooms_json;
    const nextContact = patch.contactNote !== undefined ? patch.contactNote : row.contact_note;
    const nextPrivate = patch.privateUrl !== undefined ? patch.privateUrl : row.private_url;
    const ts = now();
    db.prepare(`
      UPDATE rooms
      SET name = ?, tagline = ?, rooms_json = ?, contact_note = ?, private_url = ?, updated_at = ?
      WHERE id = ?
    `).run(nextName, nextTagline, nextTags, nextContact, nextPrivate, ts, row.id);
    return getRoom(row.id);
  }

  function rotateHeartbeat({ id, ownerLogin }) {
    const member = requireActiveMember(ownerLogin, { needTracker: true });
    const row = db.prepare('SELECT * FROM rooms WHERE id = ?').get(String(id || '').trim());
    if (!row) throw httpErr(404, 'Room not found.');
    if (row.owner_login !== member.login) throw httpErr(403, 'Only the room owner can rotate heartbeat credentials.');
    if (row.status !== 'active') throw httpErr(409, 'Only active rooms can rotate heartbeat credentials.');
    const rawCredential = crypto.randomBytes(32).toString('base64url');
    const digest = sha256Hex(rawCredential);
    const ts = now();
    db.prepare('UPDATE rooms SET heartbeat_digest = ?, updated_at = ? WHERE id = ?').run(digest, ts, row.id);
    return { room: getRoom(row.id), heartbeatCredential: rawCredential };
  }

  function removeRoom({ id, ownerLogin }) {
    const member = requireActiveMember(ownerLogin, { needTracker: true });
    const row = db.prepare('SELECT * FROM rooms WHERE id = ?').get(String(id || '').trim());
    if (!row) throw httpErr(404, 'Room not found.');
    if (row.owner_login !== member.login) throw httpErr(403, 'Only the room owner can remove this listing.');
    if (row.status !== 'active') {
      throw httpErr(403, 'Moderated room records cannot be removed by members.');
    }
    db.prepare('DELETE FROM rooms WHERE id = ?').run(row.id);
    return { removed: true, id: row.id };
  }

  function setRoomModeration({ id, status }) {
    if (!ROOM_STATUSES.has(status)) throw httpErr(400, 'Invalid moderation status.');
    return withImmediateTx(() => {
      const row = db.prepare('SELECT * FROM rooms WHERE id = ?').get(String(id || '').trim());
      if (!row) throw httpErr(404, 'Room not found.');
      if (status === 'active' && row.status !== 'active' && countActiveRoomsByOwner(row.owner_login) >= maxRoomsPerMember) {
        throw httpErr(429, `Cannot restore room: owner already has ${maxRoomsPerMember} active rooms.`);
      }
      const ts = now();
      if (status === 'delisted') {
        db.prepare('UPDATE rooms SET status = ?, heartbeat_digest = ?, updated_at = ? WHERE id = ?')
          .run(status, REVOKED_DIGEST, ts, row.id);
      } else {
        db.prepare('UPDATE rooms SET status = ?, updated_at = ? WHERE id = ?')
          .run(status, ts, row.id);
      }
      return getRoom(row.id);
    });
  }

  function verifyHeartbeatCredential({ roomId, bearer }) {
    if (typeof roomId !== 'string' || !roomId.trim() || typeof bearer !== 'string' || bearer.length < 16) {
      return { ok: false };
    }
    const row = db.prepare(`
      SELECT r.id, r.heartbeat_digest, r.status AS room_status,
             m.status AS member_status, m.can_tracker AS member_can_tracker
      FROM rooms r
      JOIN members m ON m.login = r.owner_login
      WHERE r.id = ?
    `).get(roomId.trim());
    if (!row || row.room_status !== 'active' || row.member_status !== 'active' || row.member_can_tracker !== 1) {
      return { ok: false };
    }
    if (row.heartbeat_digest === REVOKED_DIGEST) return { ok: false };
    const presentedDigest = sha256Hex(bearer);
    if (!constantTimeHexEq(presentedDigest, row.heartbeat_digest)) {
      return { ok: false };
    }
    return { ok: true, roomId: row.id };
  }

  function touchHeartbeat(roomId) {
    const ts = now();
    db.prepare('UPDATE rooms SET last_heartbeat_at = ?, updated_at = ? WHERE id = ?').run(ts, ts, roomId);
    return ts;
  }

  function close() {
    db.close();
  }

  return {
    MEMBER_STATUSES,
    ROOM_STATUSES,
    dbPath: resolvedDbPath || ':memory:',
    getMember,
    recordPendingVisit,
    confirmMember,
    revokeMember,
    listMembers,
    addMessage,
    listMessages,
    createChallenge,
    peekChallenge,
    countActiveRoomsByOwner,
    completeRoomRegistration,
    getRoom,
    listVisibleRooms,
    listAllRoomsForOwner,
    updateRoom,
    rotateHeartbeat,
    removeRoom,
    setRoomModeration,
    verifyHeartbeatCredential,
    touchHeartbeat,
    close,
  };
}
