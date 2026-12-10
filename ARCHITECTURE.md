# DocNest — Architecture Note

**Goal:** the strongest *coherent product slice* of a collaborative document editor within a ~4-hour timebox — not feature breadth.

## Stack & why

| Layer      | Choice | Rationale |
|------------|--------|-----------|
| Backend    | Node 24 + Express 5 | Fast to ship a clean REST API; zero build step keeps reviewers' setup to `npm install && npm start`. |
| Persistence| SQLite via built-in `node:sqlite` | No native compilation, single file, real SQL. All SQL is isolated behind `src/db.js` so moving to Postgres is a contained change. |
| Frontend   | Vanilla JS + `contenteditable` | The editor's core requirement is *basic* rich text. A framework or editor library (TipTap/ProseMirror) would add build tooling and bundle weight for formatting we can get natively. |
| Rich text  | `document.execCommand` (bold/italic/underline/formatBlock/lists) | Deprecated but universally supported and exactly scoped to the required formatting. Documented tradeoff: a serious product would adopt ProseMirror/TipTap to avoid browser quirks and get a proper document model. |
| Auth       | Seeded accounts + session cookie (scrypt-hashed passwords) | The brief explicitly allows mocked auth / seeded accounts. Keeping auth thin spent time on the editing and sharing experience instead. |

## Data model

```
users      (id, email, name, password)
sessions   (token → user_id)
documents  (id, title, content[HTML], owner_id, timestamps)
shares     (document_id, user_id, role ∈ {viewer, editor})   -- UNIQUE(doc, user)
```

Access rule evaluated in one place (`loadDoc`): *owner* → full control; *share row* → `editor` may edit, `viewer` read-only; everyone else → 403. Sharing is enforced **server-side** on every endpoint — the UI hides controls as a convenience, not as the security boundary.

## Key decisions & tradeoffs

1. **Store editor content as sanitized HTML.** The browser editor produces HTML; storing what the user sees guarantees round-trip fidelity for the required formatting. The server runs every save through an allowlist sanitizer (`src/sanitize.js`) to kill stored-XSS: fixed tag set, `href` restricted to http(s)/mailto, all other attributes stripped. Tradeoff: Markdown storage would be friendlier to diffs but would lossily round-trip formatting.
2. **Autosave over a save button.** Debounced (900 ms) PATCH with a visible "Saved at …" status mirrors real editor expectations and exercises concurrency basics (last-write-wins). Tradeoff: no conflict resolution — acceptable without simultaneous co-editing.
3. **Import as a first-class creation path.** `.txt` / `.md` / `.docx` upload creates a *new editable document*, matching the brief's first example. Supported types are declared in the UI *and* rejected loudly (415) otherwise. `.docx` parsing extracts paragraphs/headings/bold/italic/underline/simple lists — a deliberate cut vs. tables/images.
4. **Intentionally not built:** real-time co-editing (OT/CRDT — a project in itself), comments, version history, and PDF export. The brief rewards "depth in a few important areas"; I chose editing quality, sharing correctness, and import. Stretch ideas are listed in the README's "next" section.

## Testing strategy

`tests/api.test.js` (node:test + built-in fetch, no dev-dep bloat) covers the behavior that actually matters for this product:
- auth (good/bad credentials),
- CRUD + rich-content persistence incl. sanitizer behavior (XSS attempt asserted),
- the **entire sharing state machine** (grant, role change, read-only enforcement, non-grantee 403, revoke),
- import (markdown → HTML assertions, unsupported type rejection),
- validation errors.

## Deployment

Single Node process + one SQLite file: `npm install && npm start`. Deployed on Render free tier from GitHub (auto-deploy on push). Honest caveat: Render's free tier has an **ephemeral disk**, so the DB resets on redeploy/restart — fine for a demo, and the migration path (Postgres via `src/db.js`) is documented above.
