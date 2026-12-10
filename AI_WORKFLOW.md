# DocNest — AI-Native Workflow Note

This submission was built **with AI tools used intentionally and extensively**, per the brief. This note is an honest account of what AI did, what it didn't do, and how I kept engineering judgment in the loop.

## Which AI tools I used

- **DeepAI Code (Claude-based coding agent)** — my primary pair: scaffolding, code generation, test writing, browser-based smoke testing, and deployment automation. I drove it task-by-task from a plan, not one giant prompt.
- **Browser automation inside the agent** — used to exercise the actual app (login → create doc → edit → reload → verify persistence) as an end-to-end check, and to fill/submit the assignment portal.
- **No AI-generated stock answers for product decisions** — scope, stack, and tradeoffs were decided first (by me) and then implemented with AI.

## Where AI materially sped up the work

1. **Boilerplate velocity** — Express routes, SQL schema, cookie handling, and the rich-text editor shell came together in minutes instead of hours.
2. **The tedious correctness bits** — the HTML sanitizer and the `.docx` → HTML extractor are fiddly; AI drafted them and I reviewed the logic (allowlist strategy, unbalanced-tag handling) line by line.
3. **Test-first confidence** — I asked for the test suite to cover the sharing state machine (grant → role change → read-only enforcement → revoke) before trusting the feature. Tests run in ~1.3 s, so every change got verified immediately.
4. **Exploratory testing** — the agent drove the real UI in a browser to verify autosave and persistence rather than assuming the API tests were enough.

## What AI-generated output I changed or rejected

- **Rejected: a heavyweight editor framework (TipTap/ProseMirror).** AI's first instinct for "rich text editor" is a document-model library. I cut it — `contenteditable` + `execCommand` exactly covers the required formatting (bold/italic/underline/headings/lists) with zero frontend build step. The deprecation risk is documented in ARCHITECTURE.md as a known tradeoff.
- **Changed: a first-draft DB query bug** in document access loading (wrong placeholder count / duplicated query). Caught by tests + code review, fixed before it could ship. This is the "without outsourcing judgment" part: AI output is a draft, not a commit.
- **Changed: file-import scope.** AI initially proposed multiple import behaviors (attachments, merge-into-draft). I picked one — *upload → new editable document* — to keep the product slice coherent, matching the brief's own example.
- **Rejected: soft-failing unsupported file types.** I required a loud 415 with a clear message and put the supported-types statement in both the UI and README.

## How I verified correctness, UX quality, and reliability

1. **Automated:** `npm test` — 5 API tests including sanitizer XSS assertions (`<script>` and `javascript:` hrefs must be stripped), sharing permission matrices, and import validation. All green before submission.
2. **Manual/E2E in a real browser:** logged in as a seeded user, created a document, applied every formatting type, reloaded the page, and confirmed the content round-tripped byte-identical; confirmed the "Saved at …" autosave status and viewer read-only behavior.
3. **Failure-path checks:** bad password (401), unknown share email (404), invalid role (400), unsupported upload type (415), oversized body (413) — all return structured JSON errors, no crashes.
4. **Review pass over AI-generated code** — the sanitizer and docx extractor were read and corrected by me; I can explain every module in the repo.

## Summary

AI was leverage, not autopilot: it compressed implementation time so the budget could go to **product judgment (scope cuts), correctness (tests + review), and verification (real-browser E2E)** — the things the brief says it evaluates.
