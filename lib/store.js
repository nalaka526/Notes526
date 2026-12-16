'use strict';
const crypto = require('crypto');

const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const str = (v, max = 100000) => String(v ?? '').slice(0, max);

function notFound() { return new Error('NOT_FOUND'); }

function findProject(data, projectId) {
  const p = data.projects.find((x) => x.id === projectId);
  if (!p) throw notFound();
  return p;
}

function findEntry(project, entryId) {
  const e = project.entries.find((x) => x.id === entryId);
  if (!e) throw notFound();
  return e;
}

function cleanName(name, fallback) {
  const n = str(name, 200).trim();
  return n || fallback;
}

function sanitizeValues(values) {
  if (!Array.isArray(values)) return [];
  const out = [];
  for (const v of values) {
    if (!v || typeof v !== 'object') continue;
    const vid = typeof v.id === 'string' && v.id ? v.id.slice(0, 64) : id();
    // hidden: the value is shown blurred until revealed. Stored only when set.
    const hidden = v.hidden === true ? { hidden: true } : {};
    if (v.type === 'text') out.push({ id: vid, type: 'text', text: str(v.text), ...hidden });
    else if (v.type === 'note') out.push({ id: vid, type: 'note', html: str(v.html, 200000), ...hidden });
    else if (v.type === 'kv') out.push({ id: vid, type: 'kv', key: str(v.key, 500), value: str(v.value), ...hidden });
    // break: a horizontal divider between values. No content, so never hidden.
    else if (v.type === 'break') out.push({ id: vid, type: 'break' });
  }
  return out;
}

function addProject(data, name) {
  const p = { id: id(), name: cleanName(name, 'Untitled project'), favorite: false, archivedAt: null, createdAt: now(), updatedAt: now(), entries: [] };
  data.projects.push(p);
  return p;
}

function renameProject(data, projectId, name) {
  const p = findProject(data, projectId);
  p.name = cleanName(name, p.name);
  p.updatedAt = now();
  return p;
}

function setFavorite(data, projectId, favorite) {
  const p = findProject(data, projectId);
  p.favorite = !!favorite;
  return p;
}

const MAX_HISTORY = 50;

function reorderEntries(data, projectId, entryIds) {
  const p = findProject(data, projectId);
  const active = p.entries.filter((e) => !e.archivedAt);
  const archived = p.entries.filter((e) => e.archivedAt);
  const ids = Array.isArray(entryIds) ? entryIds : [];
  const byId = new Map(active.map((e) => [e.id, e]));
  if (ids.length !== active.length || new Set(ids).size !== ids.length || !ids.every((x) => byId.has(x))) {
    throw new Error('BAD_ORDER');
  }
  p.entries = [...ids.map((x) => byId.get(x)), ...archived];
  p.updatedAt = now();
  return p;
}

/**
 * Copies a project's active entries (with fresh ids) into a new project.
 * Archived entries, version history and the favourite flag are not copied.
 */
function duplicateProject(data, projectId, name) {
  const src = findProject(data, projectId);
  const copy = {
    id: id(),
    name: cleanName(name, `${src.name} (copy)`),
    favorite: false,
    archivedAt: null,
    createdAt: now(),
    updatedAt: now(),
    entries: src.entries.filter((e) => !e.archivedAt).map((e) => ({
      id: id(),
      header: e.header,
      values: e.values.map((v) => ({ ...v, id: id() })),
      createdAt: now(),
      updatedAt: now(),
      archivedAt: null,
      history: [],
    })),
  };
  data.projects.push(copy);
  return copy;
}

function archiveProject(data, projectId) {
  const p = findProject(data, projectId);
  p.archivedAt = now();
  return p;
}

function unarchiveProject(data, projectId) {
  const p = findProject(data, projectId);
  p.archivedAt = null;
  p.updatedAt = now();
  return p;
}

/** Permanent delete — only allowed once the project is archived. */
function deleteProject(data, projectId) {
  const p = findProject(data, projectId);
  if (!p.archivedAt) throw new Error('NOT_ARCHIVED');
  data.projects = data.projects.filter((x) => x.id !== projectId);
}

function addEntry(data, projectId, { header, values } = {}) {
  const p = findProject(data, projectId);
  const e = { id: id(), header: cleanName(header, 'Untitled'), values: sanitizeValues(values), createdAt: now(), updatedAt: now(), archivedAt: null, history: [] };
  p.entries.unshift(e);
  p.updatedAt = now();
  return e;
}

const sameContent = (a, b) => a.header === b.header && JSON.stringify(a.values) === JSON.stringify(b.values);

/** Saves the previous content as a history version when anything actually changed. */
function updateEntry(data, projectId, entryId, { header, values } = {}) {
  const p = findProject(data, projectId);
  const e = findEntry(p, entryId);
  const next = {
    header: header !== undefined ? cleanName(header, 'Untitled') : e.header,
    values: values !== undefined ? sanitizeValues(values) : e.values,
  };
  if (sameContent(e, next)) return e;
  if (!Array.isArray(e.history)) e.history = [];
  e.history.unshift({ id: id(), header: e.header, values: e.values, savedAt: e.updatedAt });
  if (e.history.length > MAX_HISTORY) e.history.length = MAX_HISTORY;
  e.header = next.header;
  e.values = next.values;
  e.updatedAt = now();
  p.updatedAt = now();
  return e;
}

function restoreVersion(data, projectId, entryId, versionId) {
  const e = findEntry(findProject(data, projectId), entryId);
  const v = (e.history || []).find((x) => x.id === versionId);
  if (!v) throw notFound();
  return updateEntry(data, projectId, entryId, { header: v.header, values: v.values.map((x) => ({ ...x })) });
}

function archiveEntry(data, projectId, entryId) {
  const p = findProject(data, projectId);
  const e = findEntry(p, entryId);
  e.archivedAt = now();
  p.updatedAt = now();
  return e;
}

function unarchiveEntry(data, projectId, entryId) {
  const p = findProject(data, projectId);
  const e = findEntry(p, entryId);
  e.archivedAt = null;
  // Return it to the top of the active list.
  p.entries = [e, ...p.entries.filter((x) => x.id !== entryId)];
  p.updatedAt = now();
  return e;
}

/** Permanent delete — only allowed once the entry is archived. */
function deleteEntry(data, projectId, entryId) {
  const p = findProject(data, projectId);
  const e = findEntry(p, entryId);
  if (!e.archivedAt) throw new Error('NOT_ARCHIVED');
  p.entries = p.entries.filter((x) => x.id !== entryId);
  p.updatedAt = now();
}

// ---------- Notepads: titled formatted scratch pages. A missing `notepads` array means none. ----------
const NOTEPAD_MAX = 200000;

const notepadList = (data) => (Array.isArray(data.notepads) ? data.notepads : (data.notepads = []));

function findNotepad(data, notepadId) {
  const n = notepadList(data).find((x) => x.id === notepadId);
  if (!n) throw notFound();
  return n;
}

/** "Note N": N starts at the number of notepads + 1 and goes up past any title already in use. */
function nextNotepadTitle(data) {
  const list = notepadList(data);
  const used = new Set(list.map((n) => String(n.title).trim().toLowerCase()));
  let i = list.length + 1;
  while (used.has(`note ${i}`)) i++;
  return `Note ${i}`;
}

function addNotepad(data, title) {
  const n = { id: id(), title: cleanName(title, nextNotepadTitle(data)), html: '', createdAt: now(), updatedAt: now() };
  notepadList(data).push(n);
  return n;
}

/** Renames and/or saves a notepad. Content over NOTEPAD_MAX is rejected (TOO_LONG), never cut, so nothing pasted is silently lost. */
function updateNotepad(data, notepadId, { title, html } = {}) {
  const n = findNotepad(data, notepadId);
  let s;
  if (html !== undefined) {
    s = html == null ? '' : String(html);
    if (s.length > NOTEPAD_MAX) throw new Error('TOO_LONG');
  }
  if (title !== undefined) n.title = cleanName(title, n.title);
  if (s !== undefined) n.html = s;
  n.updatedAt = now();
  return n;
}

function deleteNotepad(data, notepadId) {
  findNotepad(data, notepadId);
  data.notepads = data.notepads.filter((x) => x.id !== notepadId);
}

/** Idle auto-lock is on unless the user turned it off (vaults without settings keep it on). */
function autoLockEnabled(data) {
  return data?.settings?.autoLock !== false;
}

function setAutoLock(data, on) {
  data.settings = { ...(data.settings || {}), autoLock: on };
  return data.settings;
}

module.exports = {
  findNotepad, nextNotepadTitle, addNotepad, updateNotepad, deleteNotepad, NOTEPAD_MAX,
  addProject, renameProject, setFavorite, reorderEntries, duplicateProject, archiveProject, unarchiveProject, deleteProject,
  addEntry, updateEntry, restoreVersion, archiveEntry, unarchiveEntry, deleteEntry, sanitizeValues, MAX_HISTORY,
  autoLockEnabled, setAutoLock,
};
