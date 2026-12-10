'use strict';
/* DocNest frontend: login, document list, rich-text editor with autosave, sharing, import. */

const $ = (id) => document.getElementById(id);
const state = {
  user: null,
  docs: { owned: [], shared: [] },
  currentId: null,
  currentRole: null,
  saveTimer: null,
  saving: false,
  dirty: false,
};

/* ---------- helpers ---------- */
async function api(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    ...options,
  });
  let body = null;
  try { body = await res.json(); } catch { /* no body */ }
  if (!res.ok) throw new Error(body?.error || `Request failed (${res.status})`);
  return body;
}

function toast(message, isError = false) {
  const el = $('toast');
  el.textContent = message;
  el.classList.toggle('err', isError);
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 3200);
}

function setSaveStatus(text, cls = '') {
  const el = $('save-status');
  el.textContent = text;
  el.className = `save-status ${cls}`;
}

/* ---------- auth ---------- */
async function boot() {
  try {
    const me = await api('/auth/me');
    state.user = me.user;
    showApp();
    await refreshDocs();
  } catch {
    $('login-view').classList.remove('hidden');
  }
}

function showApp() {
  $('login-view').classList.add('hidden');
  $('app-view').classList.remove('hidden');
  $('user-chip').textContent = `${state.user.name} · ${state.user.email}`;
}

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('login-error').classList.add('hidden');
  try {
    const result = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: $('login-email').value, password: $('login-password').value }),
    });
    state.user = result.user;
    showApp();
    await refreshDocs();
  } catch (err) {
    $('login-error').textContent = err.message;
    $('login-error').classList.remove('hidden');
  }
});

document.querySelectorAll('.seed').forEach((btn) => {
  btn.addEventListener('click', () => {
    $('login-email').value = btn.dataset.email;
    $('login-password').value = 'demo1234';
  });
});

$('logout-btn').addEventListener('click', async () => {
  await api('/auth/logout', { method: 'POST' });
  location.reload();
});

/* ---------- document list ---------- */
async function refreshDocs() {
  const result = await api('/documents');
  state.docs = result;
  renderList();
}

function renderList() {
  const render = (items, container, emptyText) => {
    container.innerHTML = '';
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'empty-list';
      li.textContent = emptyText;
      container.appendChild(li);
      return;
    }
    for (const doc of items) {
      const li = document.createElement('li');
      li.className = `doc-item${doc.id === state.currentId ? ' active' : ''}`;
      li.dataset.id = doc.id;
      const badgeClass = doc.role === 'owner' ? 'owner' : doc.role;
      const who = doc.role === 'owner' ? '' : `from ${doc.ownerName}`;
      li.innerHTML = `
        <span class="name"></span>
        <span class="meta"><span class="badge ${badgeClass}">${doc.role}</span>${who}</span>`;
      li.querySelector('.name').textContent = doc.title;
      li.addEventListener('click', () => openDoc(doc.id));
      container.appendChild(li);
    }
  };
  render(state.docs.owned, $('owned-list'), 'No documents yet');
  render(state.docs.shared, $('shared-list'), 'Nothing shared with you');
}

/* ---------- editor ---------- */
async function openDoc(id) {
  flushSave(true); // persist any pending edits before switching
  try {
    const result = await api(`/documents/${id}`);
    const doc = result.document;
    state.currentId = doc.id;
    state.currentRole = doc.role;
    $('doc-title').value = doc.title;
    $('doc-title').disabled = doc.role === 'viewer';
    $('editor').innerHTML = doc.content || '<p><br></p>';
    $('editor').setAttribute('contenteditable', doc.role !== 'viewer');
    $('toolbar').classList.remove('hidden');
    $('editor').classList.remove('hidden');
    $('empty-state').classList.add('hidden');
    $('share-btn').disabled = false;
    $('share-btn').style.visibility = doc.role === 'owner' ? 'visible' : 'hidden';
    setSaveStatus(doc.role === 'viewer' ? 'View only' : 'Saved', doc.role === 'viewer' ? '' : 'ok');
    renderList();
  } catch (err) {
    toast(err.message, true);
  }
}

function scheduleSave() {
  if (state.currentRole === 'viewer') return;
  state.dirty = true;
  setSaveStatus('Editing…');
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(() => flushSave(), 900);
}

async function flushSave(immediate = false) {
  clearTimeout(state.saveTimer);
  if (!state.dirty || state.currentId == null) return;
  if (state.saving) { if (immediate) state.dirty = true; return; }
  state.saving = true;
  state.dirty = false;
  setSaveStatus('Saving…');
  try {
    await api(`/documents/${state.currentId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        title: $('doc-title').value.trim() || 'Untitled document',
        content: $('editor').innerHTML,
      }),
    });
    const t = new Date().toLocaleTimeString();
    setSaveStatus(`Saved ${t}`, 'ok');
    const item = [...document.querySelectorAll('.doc-item')].find((el) => Number(el.dataset.id) === state.currentId);
    if (item && item.querySelector('.name')) item.querySelector('.name').textContent = $('doc-title').value.trim() || 'Untitled document';
  } catch (err) {
    state.dirty = true;
    setSaveStatus(`Save failed: ${err.message}`, 'err');
  } finally {
    state.saving = false;
    if (state.dirty) scheduleSave();
  }
}

$('editor').addEventListener('input', scheduleSave);
$('doc-title').addEventListener('input', scheduleSave);
window.addEventListener('beforeunload', () => flushSave(true));

/* toolbar */
document.querySelectorAll('.tool-btn').forEach((btn) => {
  btn.addEventListener('mousedown', (e) => {
    e.preventDefault(); // keep editor selection
    document.execCommand(btn.dataset.cmd, false, null);
    $('editor').focus();
    scheduleSave();
    refreshToolbarState();
  });
});
$('block-format').addEventListener('change', (e) => {
  document.execCommand('formatBlock', false, e.target.value);
  $('editor').focus();
  scheduleSave();
});
function refreshToolbarState() {
  for (const cmd of ['bold', 'italic', 'underline', 'insertUnorderedList', 'insertOrderedList']) {
    const btn = document.querySelector(`.tool-btn[data-cmd="${cmd}"]`);
    if (!btn) continue;
    let active = false;
    try { active = document.queryCommandState(cmd); } catch { /* not supported */ }
    btn.classList.toggle('active', active);
  }
}
document.addEventListener('selectionchange', () => {
  if (document.activeElement === $('editor')) refreshToolbarState();
});

/* new document + import */
async function createDoc() {
  try {
    const doc = await api('/documents', { method: 'POST', body: JSON.stringify({}) });
    await refreshDocs();
    openDoc(doc.id);
    $('doc-title').focus();
    $('doc-title').select();
  } catch (err) {
    toast(err.message, true);
  }
}
$('new-doc-btn').addEventListener('click', createDoc);
$('empty-new-btn').addEventListener('click', createDoc);

$('import-btn').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const form = new FormData();
  form.append('file', file);
  setSaveStatus('Importing…');
  try {
    const res = await fetch('/api/documents/import', { method: 'POST', body: form, credentials: 'same-origin' });
    const body = await res.json();
    if (!res.ok) throw new Error(body?.error || 'Import failed');
    toast(`Imported “${body.title}”`);
    await refreshDocs();
    openDoc(body.id);
  } catch (err) {
    toast(err.message, true);
  }
});

/* ---------- sharing ---------- */
$('share-btn').addEventListener('click', async () => {
  $('share-panel').classList.remove('hidden');
  $('share-doc-title').textContent = $('doc-title').value || 'Untitled document';
  await renderShares();
});
$('share-close').addEventListener('click', () => $('share-panel').classList.add('hidden'));

async function renderShares() {
  const list = $('share-list');
  list.innerHTML = '';
  try {
    const result = await api(`/documents/${state.currentId}/shares`);
    for (const share of result.shares) {
      const li = document.createElement('li');
      li.className = 'share-row';
      li.innerHTML = `
        <div class="who"><div class="name"></div><div class="sub"></div></div>
        <div>
          <select>
            <option value="editor">editor</option>
            <option value="viewer">viewer</option>
          </select>
          <button class="rm" title="Remove access">✕</button>
        </div>`;
      li.querySelector('.name').textContent = share.name;
      li.querySelector('.sub').textContent = share.email;
      const select = li.querySelector('select');
      select.value = share.role;
      select.addEventListener('change', async () => {
        try {
          await api(`/documents/${state.currentId}/shares`, {
            method: 'POST',
            body: JSON.stringify({ email: share.email, role: select.value }),
          });
          toast(`${share.name} is now ${select.value}`);
        } catch (err) { toast(err.message, true); }
      });
      li.querySelector('.rm').addEventListener('click', async () => {
        try {
          await api(`/documents/${state.currentId}/shares/${share.id}`, { method: 'DELETE' });
          await renderShares();
        } catch (err) { toast(err.message, true); }
      });
      list.appendChild(li);
    }
    if (!result.shares.length) {
      const li = document.createElement('li');
      li.className = 'empty-list';
      li.textContent = 'Not shared with anyone yet';
      list.appendChild(li);
    }
  } catch (err) {
    toast(err.message, true);
  }
}

$('share-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('share-error').classList.add('hidden');
  try {
    const result = await api(`/documents/${state.currentId}/shares`, {
      method: 'POST',
      body: JSON.stringify({ email: $('share-email').value, role: $('share-role').value }),
    });
    toast(`Shared with ${result.share.name} (${result.share.role})`);
    $('share-email').value = '';
    await renderShares();
    await refreshDocs();
  } catch (err) {
    $('share-error').textContent = err.message;
    $('share-error').classList.remove('hidden');
  }
});

boot();
