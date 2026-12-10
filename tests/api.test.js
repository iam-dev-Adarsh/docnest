'use strict';
/**
 * DocNest API tests (node:test + built-in fetch — no extra dev dependencies).
 * Covers auth, document CRUD, persistence of rich content, sharing roles,
 * access control, file import, and validation errors.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server');

function startServer() {
  const { app, db } = createApp({ dbPath: ':memory:' });
  const server = app.listen(0);
  const port = server.address().port;
  return { server, db, base: `http://127.0.0.1:${port}` };
}

function makeClient(base) {
  let cookie = '';
  return {
    async request(path, { method = 'GET', body, form } = {}) {
      const headers = {};
      if (cookie) headers.Cookie = cookie;
      let payload;
      if (form) {
        payload = form; // FormData: let fetch set the multipart boundary
      } else if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
        payload = JSON.stringify(body);
      }
      const res = await fetch(`${base}/api${path}`, { method, headers, body: payload, redirect: 'manual' });
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) {
        const session = /session=([^;]+)/.exec(setCookie);
        if (session) cookie = `session=${session[1]}`;
      }
      let json = null;
      try { json = await res.json(); } catch { /* empty body */ }
      return { status: res.status, body: json };
    },
  };
}

test('auth: seeded user can log in; bad password is rejected', async (t) => {
  const { server, base } = startServer();
  t.after(() => server.close());
  const client = makeClient(base);

  const bad = await client.request('/auth/login', { method: 'POST', body: { email: 'ada@docnest.dev', password: 'wrong' } });
  assert.equal(bad.status, 401);

  const ok = await client.request('/auth/login', { method: 'POST', body: { email: 'ada@docnest.dev', password: 'demo1234' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.email, 'ada@docnest.dev');

  const me = await client.request('/auth/me');
  assert.equal(me.status, 200);
});

test('documents: create, edit, rename, persist content, list, delete', async (t) => {
  const { server, base } = startServer();
  t.after(() => server.close());
  const client = makeClient(base);

  // Unauthenticated requests are rejected.
  assert.equal((await client.request('/documents')).status, 401);

  await client.request('/auth/login', { method: 'POST', body: { email: 'ada@docnest.dev', password: 'demo1234' } });

  const created = await client.request('/documents', { method: 'POST', body: { title: 'Project plan' } });
  assert.equal(created.status, 201);
  const id = created.body.id;

  // Edit content with rich text + an XSS attempt that must be sanitized.
  const content = '<h1>Goals</h1><p><b>Ship</b> <i>fast</i>.</p><script>alert(1)</script><a href="javascript:alert(2)">bad</a>';
  const patched = await client.request(`/documents/${id}`, { method: 'PATCH', body: { content } });
  assert.equal(patched.status, 200);
  assert.match(patched.body.document.content, /<h1>Goals<\/h1>/);
  assert.match(patched.body.document.content, /<b>Ship<\/b>/);
  assert.ok(!patched.body.document.content.includes('<script'), 'script tags must be stripped');
  assert.ok(!patched.body.document.content.includes('javascript:'), 'javascript: hrefs must be stripped');

  // Reopen (persistence within session) and rename.
  const fetched = await client.request(`/documents/${id}`);
  assert.equal(fetched.body.document.content, patched.body.document.content);
  await client.request(`/documents/${id}`, { method: 'PATCH', body: { title: 'Project plan v2' } });

  const list = await client.request('/documents');
  assert.equal(list.body.owned.length, 1);
  assert.equal(list.body.owned[0].title, 'Project plan v2');

  const del = await client.request(`/documents/${id}`, { method: 'DELETE' });
  assert.equal(del.status, 200);
  assert.equal((await client.request('/documents')).body.owned.length, 0);
});

test('sharing: owner grants access, roles are enforced, ownership is distinct', async (t) => {
  const { server, base } = startServer();
  t.after(() => server.close());
  const owner = makeClient(base);
  const ada = makeClient(base);
  const linus = makeClient(base);

  await owner.request('/auth/login', { method: 'POST', body: { email: 'grace@docnest.dev', password: 'demo1234' } });
  await ada.request('/auth/login', { method: 'POST', body: { email: 'ada@docnest.dev', password: 'demo1234' } });
  await linus.request('/auth/login', { method: 'POST', body: { email: 'linus@docnest.dev', password: 'demo1234' } });

  const doc = await owner.request('/documents', { method: 'POST', body: { title: 'Shared spec' } });
  const id = doc.body.id;

  // Unknown user / bad role are rejected.
  assert.equal((await owner.request(`/documents/${id}/shares`, { method: 'POST', body: { email: 'nobody@x.dev', role: 'editor' } })).status, 404);
  assert.equal((await owner.request(`/documents/${id}/shares`, { method: 'POST', body: { email: 'ada@docnest.dev', role: 'admin' } })).status, 400);

  // Share with Ada as editor.
  const share = await owner.request(`/documents/${id}/shares`, { method: 'POST', body: { email: 'ada@docnest.dev', role: 'editor' } });
  assert.equal(share.status, 201);

  // Ada sees it under "shared with me" with her role, not as owned.
  const adaList = await ada.request('/documents');
  assert.equal(adaList.body.owned.length, 0);
  assert.equal(adaList.body.shared.length, 1);
  assert.equal(adaList.body.shared[0].role, 'editor');
  assert.equal(adaList.body.shared[0].ownerName, 'Grace Hopper');

  // Ada (editor) can edit content.
  assert.equal((await ada.request(`/documents/${id}`, { method: 'PATCH', body: { content: '<p>edited</p>' } })).status, 200);

  // Linus has no access at all.
  assert.equal((await linus.request(`/documents/${id}`)).status, 403);
  // Only the owner can manage sharing.
  assert.equal((await ada.request(`/documents/${id}/shares`, { method: 'POST', body: { email: 'linus@docnest.dev', role: 'viewer' } })).status, 403);

  // Downgrade Ada to viewer: editing now forbidden.
  await owner.request(`/documents/${id}/shares`, { method: 'POST', body: { email: 'ada@docnest.dev', role: 'viewer' } });
  const readOnly = await ada.request(`/documents/${id}`, { method: 'PATCH', body: { content: '<p>nope</p>' } });
  assert.equal(readOnly.status, 403);

  // Viewer can still read.
  assert.equal((await ada.request(`/documents/${id}`)).status, 200);

  // Revoking access removes it from Ada's list.
  const shares = await owner.request(`/documents/${id}/shares`);
  const adaShare = shares.body.shares.find((s) => s.email === 'ada@docnest.dev');
  await owner.request(`/documents/${id}/shares/${adaShare.id}`, { method: 'DELETE' });
  assert.equal((await ada.request('/documents')).body.shared.length, 0);
});

test('import: .md and .txt become editable documents; bad types are rejected', async (t) => {
  const { server, base } = startServer();
  t.after(() => server.close());
  const client = makeClient(base);
  await client.request('/auth/login', { method: 'POST', body: { email: 'ada@docnest.dev', password: 'demo1234' } });

  const md = new FormData();
  md.append('file', new Blob(['# Hello\n\nThis is **bold** text.\n\n- one\n- two\n'], { type: 'text/markdown' }), 'notes.md');
  const imported = await client.request('/documents/import', { method: 'POST', form: md });
  assert.equal(imported.status, 201);
  assert.equal(imported.body.title, 'notes');

  const doc = await client.request(`/documents/${imported.body.id}`);
  assert.match(doc.body.document.content, /<h1>Hello<\/h1>/);
  assert.match(doc.body.document.content, /<b>bold<\/b>/);
  assert.match(doc.body.document.content, /<li>one<\/li>/);

  const bad = new FormData();
  bad.append('file', new Blob(['MZ...'], { type: 'application/octet-stream' }), 'virus.exe');
  const rejected = await client.request('/documents/import', { method: 'POST', form: bad });
  assert.equal(rejected.status, 415);
});

test('validation: malformed requests get 400s, not crashes', async (t) => {
  const { server, base } = startServer();
  t.after(() => server.close());
  const client = makeClient(base);
  await client.request('/auth/login', { method: 'POST', body: { email: 'ada@docnest.dev', password: 'demo1234' } });

  assert.equal((await client.request('/documents/not-a-number')).status, 400);
  assert.equal((await client.request('/documents', { method: 'POST', body: { title: '   ' } })).status, 201); // falls back to default title
  assert.equal((await client.request('/auth/login', { method: 'POST', body: {} })).status, 400);
});
