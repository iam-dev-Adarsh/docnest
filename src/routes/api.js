'use strict';
/**
 * DocNest REST API: auth (lightweight seeded login), document CRUD,
 * sharing, and file import. All persistence goes through src/db.js.
 */
const express = require('express');
const crypto = require('node:crypto');
const multer = require('multer');
const { hashPassword, verifyPassword } = require('../db');
const { sanitizeHtml } = require('../sanitize');
const { importFile } = require('../import');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
});

function createApi(db) {
  const router = express.Router();

  const findUserByEmail = db.prepare('SELECT * FROM users WHERE email = ?');
  const findUserById = db.prepare('SELECT id, email, name FROM users WHERE id = ?');
  const createSession = db.prepare('INSERT INTO sessions (token, user_id) VALUES (?, ?)');
  const findSession = db.prepare('SELECT user_id FROM sessions WHERE token = ?');
  const deleteSession = db.prepare('DELETE FROM sessions WHERE token = ?');

  // ---------- auth ----------
  function currentUser(req) {
    const token = req.cookies && req.cookies.session;
    if (!token) return null;
    const row = findSession.get(token);
    return row ? findUserById.get(row.user_id) : null;
  }

  function requireAuth(req, res, next) {
    const user = currentUser(req);
    if (!user) return res.status(401).json({ error: 'Not signed in' });
    req.user = user;
    next();
  }

  router.post('/auth/login', (req, res) => {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    const user = findUserByEmail.get(email.trim().toLowerCase());
    if (!user || !verifyPassword(password, user.password)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    const token = crypto.randomBytes(24).toString('hex');
    createSession.run(token, user.id);
    res.cookie('session', token, { httpOnly: true, sameSite: 'lax' });
    res.json({ user: { id: user.id, email: user.email, name: user.name } });
  });

  router.post('/auth/logout', (req, res) => {
    const token = req.cookies && req.cookies.session;
    if (token) deleteSession.run(token);
    res.clearCookie('session');
    res.json({ ok: true });
  });

  router.get('/auth/me', (req, res) => {
    const user = currentUser(req);
    if (!user) return res.status(401).json({ error: 'Not signed in' });
    res.json({ user });
  });

  // ---------- documents ----------
  function docWithMeta(row, userId) {
    return {
      id: row.id,
      title: row.title,
      content: row.content,
      owner: row.owner_id === userId ? 'me' : row.owner_email,
      ownerName: row.owner_name,
      role: row.owner_id === userId ? 'owner' : row.role,
      updatedAt: row.updated_at,
      createdAt: row.created_at,
    };
  }

  const LIST_SQL = `
    SELECT d.*, u.email AS owner_email, u.name AS owner_name,
           s.role AS role
    FROM documents d
    JOIN users u ON u.id = d.owner_id
    LEFT JOIN shares s ON s.document_id = d.id AND s.user_id = ?
    WHERE d.owner_id = ? OR s.user_id IS NOT NULL
    ORDER BY d.updated_at DESC`;

  router.get('/documents', requireAuth, (req, res) => {
    const rows = db.prepare(LIST_SQL).all(req.user.id, req.user.id);
    const owned = [];
    const shared = [];
    for (const row of rows) {
      const doc = { id: row.id, title: row.title, role: row.role || 'owner', ownerName: row.owner_name, updatedAt: row.updated_at };
      (row.owner_id === req.user.id ? owned : shared).push(doc);
    }
    res.json({ owned, shared });
  });

  router.post('/documents', requireAuth, (req, res) => {
    const title = typeof req.body?.title === 'string' && req.body.title.trim()
      ? req.body.title.trim().slice(0, 200)
      : 'Untitled document';
    const info = db
      .prepare('INSERT INTO documents (title, content, owner_id) VALUES (?, ?, ?)')
      .run(title, '', req.user.id);
    res.status(201).json({ id: Number(info.lastInsertRowid), title, content: '', role: 'owner', owner: 'me' });
  });

  function loadDoc(req, res) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid document id' });
      return null;
    }
    const row = db.prepare(`
        SELECT d.*, u.email AS owner_email, u.name AS owner_name, s.role AS role
        FROM documents d JOIN users u ON u.id = d.owner_id
        LEFT JOIN shares s ON s.document_id = d.id AND s.user_id = ?
        WHERE d.id = ?`).get(req.user.id, id);
    if (!row) {
      res.status(404).json({ error: 'Document not found' });
      return null;
    }
    const isOwner = row.owner_id === req.user.id;
    const role = isOwner ? 'owner' : row.role;
    if (!role) {
      res.status(403).json({ error: 'You do not have access to this document' });
      return null;
    }
    return { row, role, isOwner };
  }

  router.get('/documents/:id', requireAuth, (req, res) => {
    const loaded = loadDoc(req, res);
    if (!loaded) return;
    res.json({ document: docWithMeta(loaded.row, req.user.id) });
  });

  router.patch('/documents/:id', requireAuth, (req, res) => {
    const loaded = loadDoc(req, res);
    if (!loaded) return;
    const { role } = loaded;
    const { title, content } = req.body || {};

    if (title !== undefined) {
      if (typeof title !== 'string' || !title.trim() || title.length > 200) {
        return res.status(400).json({ error: 'Title must be 1-200 characters' });
      }
      if (role === 'viewer') return res.status(403).json({ error: 'Viewers cannot rename documents' });
      db.prepare("UPDATE documents SET title = ?, updated_at = datetime('now') WHERE id = ?")
        .run(title.trim(), loaded.row.id);
    }
    if (content !== undefined) {
      if (typeof content !== 'string') return res.status(400).json({ error: 'Content must be a string' });
      if (content.length > 500_000) return res.status(413).json({ error: 'Document too large' });
      if (role === 'viewer') return res.status(403).json({ error: 'Viewers cannot edit documents' });
      db.prepare("UPDATE documents SET content = ?, updated_at = datetime('now') WHERE id = ?")
        .run(sanitizeHtml(content), loaded.row.id);
    }
    const row = db.prepare(`
      SELECT d.*, u.email AS owner_email, u.name AS owner_name FROM documents d
      JOIN users u ON u.id = d.owner_id WHERE d.id = ?`).get(loaded.row.id);
    res.json({ document: docWithMeta(row, req.user.id) });
  });

  router.delete('/documents/:id', requireAuth, (req, res) => {
    const loaded = loadDoc(req, res);
    if (!loaded) return;
    if (!loaded.isOwner) return res.status(403).json({ error: 'Only the owner can delete a document' });
    db.prepare('DELETE FROM documents WHERE id = ?').run(loaded.row.id);
    res.json({ ok: true });
  });

  // ---------- sharing ----------
  router.get('/documents/:id/shares', requireAuth, (req, res) => {
    const loaded = loadDoc(req, res);
    if (!loaded) return;
    if (!loaded.isOwner) return res.status(403).json({ error: 'Only the owner can manage sharing' });
    const shares = db.prepare(`
      SELECT s.id, s.role, u.email, u.name FROM shares s
      JOIN users u ON u.id = s.user_id WHERE s.document_id = ?`).all(loaded.row.id);
    res.json({ shares });
  });

  router.post('/documents/:id/shares', requireAuth, (req, res) => {
    const loaded = loadDoc(req, res);
    if (!loaded) return;
    if (!loaded.isOwner) return res.status(403).json({ error: 'Only the owner can manage sharing' });

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const role = req.body?.role;
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return res.status(400).json({ error: 'A valid email is required' });
    }
    if (role !== 'viewer' && role !== 'editor') {
      return res.status(400).json({ error: "Role must be 'viewer' or 'editor'" });
    }
    const target = findUserByEmail.get(email);
    if (!target) return res.status(404).json({ error: 'No DocNest user with that email (seeded accounts only in this demo)' });
    if (target.id === req.user.id) return res.status(400).json({ error: 'You already own this document' });

    db.prepare(`INSERT INTO shares (document_id, user_id, role) VALUES (?, ?, ?)
                ON CONFLICT(document_id, user_id) DO UPDATE SET role = excluded.role`)
      .run(loaded.row.id, target.id, role);
    res.status(201).json({ share: { email: target.email, name: target.name, role } });
  });

  router.delete('/documents/:id/shares/:shareId', requireAuth, (req, res) => {
    const loaded = loadDoc(req, res);
    if (!loaded) return;
    if (!loaded.isOwner) return res.status(403).json({ error: 'Only the owner can manage sharing' });
    const info = db.prepare('DELETE FROM shares WHERE id = ? AND document_id = ?')
      .run(Number(req.params.shareId), loaded.row.id);
    if (info.changes === 0) return res.status(404).json({ error: 'Share not found' });
    res.json({ ok: true });
  });

  // ---------- file import ----------
  router.post('/documents/import', requireAuth, upload.single('file'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'A file is required (field name: file)' });
    let imported;
    try {
      imported = importFile(req.file);
    } catch (err) {
      return res.status(err.status || 400).json({ error: err.message || 'Could not import file' });
    }
    const info = db
      .prepare('INSERT INTO documents (title, content, owner_id) VALUES (?, ?, ?)')
      .run(imported.title.slice(0, 200), sanitizeHtml(imported.content), req.user.id);
    res.status(201).json({ id: Number(info.lastInsertRowid), title: imported.title, role: 'owner' });
  });

  return router;
}

module.exports = { createApi };
