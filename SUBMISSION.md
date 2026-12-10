# SUBMISSION — DocNest (Ajaia AI-Native Full Stack Developer Assignment)

**Candidate:** Adarsh kumar singh — iamvoid03@gmail.com
**Live product URL:** `<RENDER_URL — see VIDEO_URL.txt / portal submission>` (one-click fallback: https://render.com/deploy?repo=https://github.com/iam-dev-Adarsh/docnest)
**Source code (public repo):** https://github.com/iam-dev-Adarsh/docnest
**Walkthrough video:** see `VIDEO_URL.txt`

## Exactly what is included

| # | Item | Location |
|---|------|----------|
| 1 | Source code | repo root (`server.js`, `src/`, `public/`, `tests/`) |
| 2 | `README.md` — local setup & run instructions | repo root |
| 3 | Architecture note (Markdown) | `ARCHITECTURE.md` |
| 4 | AI workflow note (Markdown) | `AI_WORKFLOW.md` |
| 5 | `SUBMISSION.md` (this file) | repo root |
| 6 | Live product URL | `<RENDER_URL>` |
| 7 | Walkthrough video URL text file | `VIDEO_URL.txt` |
| 8 | Screenshots | `docs/screenshots/` (editor, sharing panel) |
| 9 | Automated tests | `tests/api.test.js` — run `npm test` |

## Reviewer quick start

1. Open the live URL (cold start may take ~50 s on the free tier).
2. Sign in with a seeded account (one-click buttons on the login page):
   - `ada@docnest.dev` / `grace@docnest.dev` / `linus@docnest.dev` — password `demo1234`
3. Try the sharing flow with two accounts (e.g. normal + incognito window):
   share a document from Ada to Grace, then sign in as Grace to see it under "Shared with me".
4. Local run: `npm install && npm start` (Node ≥ 22), tests: `npm test`.

## What is working

- Document create / rename / edit / reopen / delete
- Rich text: bold, italic, underline, H1–H3, bulleted & numbered lists, clear formatting
- Debounced autosave with visible status; content persists across refresh and server restart (local disk)
- File import: `.txt`, `.md`, `.docx` → new editable document (supported types stated in UI + README; others rejected with 415)
- Sharing: owner grants/changes/revokes **viewer** or **editor** by email; owned vs shared lists with badges; all enforced server-side
- Validation & JSON errors on every endpoint; HTML sanitizer blocks stored-XSS
- 5 automated API tests, all passing

## What is incomplete / intentionally cut

- Real-time co-editing (OT/CRDT) — cut deliberately; autosave is last-write-wins
- Comments, version history, PDF export (stretch items)
- Real signup/identity provider — seeded accounts + session cookies (brief allows this)
- `.docx` import covers paragraphs/headings/bold/italic/underline/simple lists — not tables/images
- Free-tier deployment has ephemeral disk (DB resets on service restart; auto-reseeds demo data) — documented tradeoff; local runs persist normally

## What I would build next (2–4 hours)

1. Real-time presence + co-editing (Yjs + WebSockets)
2. Version history with diff & restore
3. Export to PDF/Markdown
4. Postgres storage + real signup for multi-instance deployment
