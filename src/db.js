'use strict';
/**
 * DocNest persistence layer.
 *
 * Storage decision (see ARCHITECTURE.md): SQLite via Node's built-in
 * `node:sqlite` module. Zero native dependencies, single file, trivially
 * swappable for Postgres later because all SQL lives behind this module's
 * small repository API.
 */
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  email      TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  password   TEXT NOT NULL,          -- scrypt hash: salt:hex
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS documents (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL DEFAULT 'Untitled document',
  content    TEXT NOT NULL DEFAULT '',   -- sanitized rich-text HTML
  owner_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS shares (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        TEXT NOT NULL CHECK (role IN ('viewer','editor')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (document_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_documents_owner ON documents(owner_id);
CREATE INDEX IF NOT EXISTS idx_shares_doc      ON shares(document_id);
CREATE INDEX IF NOT EXISTS idx_shares_user     ON shares(user_id);
`;

function hashPassword(password, salt) {
  salt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(candidate, 'hex'));
}

/** Seed accounts for reviewers (mocked auth is explicitly allowed). */
const SEED_USERS = [
  { email: 'ada@docnest.dev', name: 'Ada Lovelace', password: 'demo1234' },
  { email: 'grace@docnest.dev', name: 'Grace Hopper', password: 'demo1234' },
  { email: 'linus@docnest.dev', name: 'Linus Torvalds', password: 'demo1234' },
];

function openDatabase(dbPath) {
  if (dbPath && dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath || ':memory:');
  db.exec(SCHEMA);

  const insert = db.prepare('INSERT OR IGNORE INTO users (email, name, password) VALUES (?, ?, ?)');
  for (const u of SEED_USERS) {
    insert.run(u.email, u.name, hashPassword(u.password));
  }

  // One sample document per fresh database so reviewers see formatted
  // content immediately (never re-inserted on restart).
  const ada = db.prepare('SELECT id FROM users WHERE email = ?').get('ada@docnest.dev');
  const hasDocs = db.prepare('SELECT COUNT(*) AS n FROM documents').get().n;
  if (ada && Number(hasDocs) === 0) {
    db.prepare('INSERT INTO documents (title, content, owner_id) VALUES (?, ?, ?)').run(
      'Welcome to DocNest 👋',
      '<h1>Welcome to DocNest</h1><p>This is a <b>sample document</b> so you can see rich text in action.</p>' +
      '<h2>What works here</h2><ul><li><b>Bold</b>, <i>italic</i>, <u>underline</u></li><li>Headings and text sizes</li>' +
      '<li>Bulleted and numbered lists</li></ul><ol><li>Try editing this text</li><li>Watch the autosave status</li>' +
      '<li>Click <b>Share</b> to grant access to another demo user</li></ol>',
      ada.id,
    );
  }
  return db;
}

module.exports = { openDatabase, hashPassword, verifyPassword, SEED_USERS };
