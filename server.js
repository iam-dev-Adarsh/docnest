'use strict';
/**
 * DocNest server entry point.
 * Env: PORT (default 3000), DB_PATH (default ./data/docnest.db, ':memory:' for tests).
 */
const path = require('node:path');
const express = require('express');
const { openDatabase } = require('./src/db');
const { createApi } = require('./src/routes/api');

function createApp({ dbPath } = {}) {
  const db = openDatabase(dbPath);
  const app = express();

  app.use(express.json({ limit: '1mb' }));

  // Tiny cookie parser (no dependency needed for one cookie).
  app.use((req, res, next) => {
    req.cookies = {};
    const header = req.headers.cookie || '';
    for (const part of header.split(';')) {
      const idx = part.indexOf('=');
      if (idx > 0) req.cookies[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
    next();
  });

  app.use('/api', createApi(db));
  app.use(express.static(path.join(__dirname, 'public')));

  // JSON 404 for unknown API routes; SPA fallback otherwise.
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // Central error handler (multer errors, JSON parse errors, unexpected).
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body too large' });
    if (err.name === 'MulterError') return res.status(400).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return { app, db };
}

if (require.main === module) {
  const { app } = createApp({ dbPath: process.env.DB_PATH || path.join(__dirname, 'data', 'docnest.db') });
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => {
    console.log(`DocNest running at http://localhost:${port}`);
    console.log('Seeded reviewer accounts: ada@docnest.dev / grace@docnest.dev / linus@docnest.dev — password: demo1234');
  });
}

module.exports = { createApp };
