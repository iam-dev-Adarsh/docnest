# DocNest 🪺

**A lightweight collaborative document editor** — Google-Docs-inspired, built for the Ajaia AI-Native Full Stack Developer Assignment.

**Live demo:** https://docnest-f9av.onrender.com (free tier — first load can take ~50 s)

Create and edit rich-text documents in the browser, import `.txt` / `.md` / `.docx` files as editable documents, and share documents with other users with **owner / editor / viewer** roles. Everything persists in SQLite.

---

## Quick start (local)

```bash
npm install     # only 3 runtime deps: express, multer, adm-zip
npm start       # serves http://localhost:3000
```

Requirements: **Node.js ≥ 22** (uses the built-in `node:sqlite` module — no native compilation).

### Seeded demo accounts

| Name         | Email               | Password   |
|--------------|---------------------|------------|
| Ada Lovelace | `ada@docnest.dev`   | `demo1234` |
| Grace Hopper | `grace@docnest.dev` | `demo1234` |
| Linus Torvalds | `linus@docnest.dev` | `demo1234` |

Use any two accounts (e.g. two browsers / one normal + one incognito) to try the sharing flow.

## Run the tests

```bash
npm test        # node:test suite — 5 tests, no extra dev dependencies
```

Covers: authentication, document CRUD, rich-content persistence, HTML sanitization (XSS), sharing roles and access control, file import, and validation errors.

## Features

### 1. Document creation & editing
- Create, rename, open, delete documents
- Rich-text editing: **bold**, *italic*, <u>underline</u>, H1–H3 headings, bulleted & numbered lists, clear formatting
- Debounced autosave with "Saved at …" status (no save button needed)

### 2. File upload → editable document
- Import **`.txt`**, **`.md`**, **`.docx`** via the sidebar "Import" button
- Each upload becomes a **new editable document** (title taken from the filename)
- `.md` → headings, lists, bold/italic/code/links; `.docx` → paragraphs, headings, bold/italic/underline, simple lists
- **Supported types are stated in the UI and here: `.txt`, `.md`, `.docx` only** (anything else is rejected with a clear 415 error)

### 3. Sharing
- Every document has an **owner**; owners share by email with a **viewer** or **editor** role
- Sidebar shows a visible distinction: **My documents** (owner badge) vs **Shared with me** (role badge + owner name)
- Share panel: grant access, change role, revoke access
- Enforced server-side: editors can edit, viewers are read-only, only owners manage sharing; unshared users get 403

### 4. Persistence
- SQLite (`node:sqlite`) stores users, sessions, documents, shares
- Documents survive refresh and server restarts (`data/docnest.db`)
- Rich-text HTML is sanitized before storage, so formatting round-trips safely

### 5. Engineering quality
- Clear setup above; validation and error handling on every endpoint (400/401/403/404/413/415 with JSON errors)
- 5 automated API tests (auth, CRUD, sharing, import, validation)
- [ARCHITECTURE.md](ARCHITECTURE.md) — decisions and tradeoffs
- [AI_WORKFLOW.md](AI_WORKFLOW.md) — how AI was used (and where it wasn't trusted blindly)

## Deployment

**One-click (Render free tier):**

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/iam-dev-Adarsh/docnest)

Or with Docker anywhere: `docker build -t docnest . && docker run -p 3000:3000 docnest`

> Honest caveat (also in ARCHITECTURE.md): Render's free plan has an **ephemeral disk**, so the SQLite file resets on service restart (e.g. cold start after idle). Demo accounts and a welcome doc auto-reseed so the app is always reviewable. Local runs persist normally in `./data/docnest.db`.

## Environment variables

| Var       | Default               | Purpose                     |
|-----------|-----------------------|-----------------------------|
| `PORT`    | `3000`                | HTTP port                   |
| `DB_PATH` | `./data/docnest.db`   | SQLite file (`:memory:` for tests) |

## Known scope cuts (honest list)

- **No real-time co-editing** — intentional: OT/CRDT is a product of its own (see ARCHITECTURE.md). Autosave + sharing covers the collaboration loop the brief asks for.
- **Mocked auth** — seeded accounts + session cookies (explicitly allowed by the brief). Passwords are scrypt-hashed; swapping in an identity provider is contained to `src/routes/api.js`.
- **`.docx` import is a pragmatic extractor**, not a full Word renderer (tables/images/track-changes out of scope).
- **Single-process deployment** — SQLite on local disk. For multi-instance production, swap `src/db.js` for Postgres; the repository API is deliberately small.

## What I would build next (2–4 hours)

1. Real-time presence + concurrent editing (Yjs over WebSockets)
2. Document version history with restore
3. Export to PDF/Markdown
4. Postgres-backed storage + proper user signup
