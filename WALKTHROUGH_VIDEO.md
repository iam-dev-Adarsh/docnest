# Walkthrough Video — Recording Script (3–5 min)

Record with Loom (or unlisted YouTube) while narrating. Use the **live URL** (or `localhost:3000`). Suggested flow — speak to the bullets, don't read them verbatim:

---

## 0:00–0:30 — Intro & main user flow
- "This is **DocNest**, a lightweight collaborative document editor I built for this assignment."
- "The core loop is: sign in → create or import a document → edit rich text → it autosaves → share it with a teammate."
- Show the login screen; click a seeded account button (Ada) and sign in.

## 0:30–1:30 — Document creation & editing (what works end to end)
- Open the seeded "Welcome to DocNest" doc.
- Create a new document ("＋ New document"), rename it in the title bar.
- Type a heading (H2), a line with **bold** / *italic* / underline, then a bulleted and a numbered list.
- Point at the autosave indicator: "No save button — debounced autosave with a visible status."
- Refresh the page → content is still there: "persistence is real, SQLite-backed."

## 1:30–2:15 — File import
- Click "Import", upload a small `.md` (or `.docx`) file.
- "Supported types are .txt, .md, .docx — stated in the UI and README. Anything else gets a clear 415 error."
- Show the imported document renders headings/lists correctly.

## 2:15–3:15 — Sharing (second account)
- Open the Share panel as Ada; grant **Grace** "Can edit".
- Open an incognito window → sign in as Grace → "Shared with me" shows the doc with an *editor* badge and the owner's name.
- "Owned vs shared is visibly distinct; roles are enforced on the server, not just hidden in the UI." Mention viewers can't edit.

## 3:15–4:00 — Key implementation decisions
- Stack: Node + Express + SQLite (`node:sqlite`), vanilla JS editor — "no build step, `npm install && npm start`."
- Rich text via `contenteditable`/`execCommand` — deliberate, scoped-to-need choice; documented tradeoff vs ProseMirror.
- Sanitized HTML storage (stored-XSS defense) + server-side access rules.
- Tests: "5 API tests covering the full sharing state machine and sanitizer behavior — `npm test`."

## 4:00–4:45 — What I deprioritized & next steps
- Cut: real-time co-editing, comments, version history, PDF export — "depth over breadth in the timebox."
- Next with 2–4 more hours: Yjs co-editing, version history, export, Postgres + real auth.

## 4:45–5:00 — How AI supported the workflow (one or two sentences)
- "I used an AI coding agent as leverage — scaffolding, tests, E2E checks — while I owned scope, tradeoffs, and review. Details in AI_WORKFLOW.md."

---

**Tips:** record at 1080p, keep cursor visible, if the free-tier live URL is cold-starting use the local build for the demo and say so.
