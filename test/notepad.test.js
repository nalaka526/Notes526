// Tests for the Notepad page (issue #12).
// public/app.js is a browser script, so the parts that drive the Notepad (navigation, rendering,
// autosave, flush on leave/lock, keyboard guard) run here in a vm context against a small fake DOM,
// a fake RichText editor, a fake api() and a fake clock.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const HTML = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
const README = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');

function extractBlock(marker) {
  const start = APP.indexOf(marker);
  assert.ok(start !== -1, `marker not found in app.js: ${marker}`);
  const open = APP.lastIndexOf('{', APP.indexOf('\n', start));
  let depth = 0;
  for (let i = open; i < APP.length; i++) {
    if (APP[i] === '{') depth++;
    else if (APP[i] === '}' && --depth === 0) return APP.slice(start, i + 1);
  }
  throw new Error(`unbalanced block: ${marker}`);
}
function extractSection(from, to) {
  const start = APP.indexOf(from);
  const end = APP.indexOf(to, start);
  assert.ok(start !== -1 && end !== -1, `section not found in app.js: ${from}`);
  return APP.slice(start, end);
}

// ---------- Fake DOM ----------
class El {
  constructor(id) {
    this.id = id; this.hidden = false; this.textContent = ''; this.title = ''; this.value = '';
    this.children = []; this.focused = 0; this.listeners = {}; this.attrs = {};
    const cls = new Set();
    this.classList = {
      contains: (n) => cls.has(n),
      add: (n) => cls.add(n),
      remove: (n) => cls.delete(n),
      toggle: (n, force) => { const on = force === undefined ? !cls.has(n) : !!force; if (on) cls.add(n); else cls.delete(n); return on; },
    };
  }
  replaceChildren(...c) { this.children = c; }
  focus() { this.focused++; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  querySelector() { return { scrollTop: 5 }; }
  addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); }
}

function load({ view = 'home' } = {}) {
  const els = {};
  const $ = (id) => (els[id] ||= new El(id));
  // Fake clock.
  let now = 0, seq = 0;
  const timers = new Map();
  const setTimeout = (fn, ms) => { const id = ++seq; timers.set(id, { at: now + (ms || 0), fn }); return id; };
  const clearTimeout = (id) => { timers.delete(id); };
  const tick = (ms) => {
    const end = now + ms;
    for (;;) {
      const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]); now = due[1].at; due[1].fn();
    }
    now = end;
  };

  const calls = [];
  const toasts = [];
  const editors = [];
  const env = {
    respond: (method, url, body) => Promise.resolve({ html: body.html, updatedAt: new Date().toISOString() }),
  };
  const api = (method, url, body) => { calls.push({ method, url, body }); return env.respond(method, url, body); };
  const RichText = {
    sanitize: (h) => String(h).replace(/<script>.*?<\/script>/g, ''),
    editor: (opts) => { const ed = { opts, el: new El('rt'), focused: 0, focus() { this.focused++; } }; editors.push(ed); return ed; },
  };
  const document = { activeElement: null, listeners: {}, addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); } };
  const window = { listeners: {}, addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); } };
  const context = {
    $, api, RichText, document, window, setTimeout, clearTimeout, Date, Event: class { constructor(t) { this.type = t; } },
    toast: (msg, err) => toasts.push({ msg, err: !!err }),
    promptDialog: async () => null,
    confirmDialog: async () => true,
    localStorage: { setItem() {} },
    log: [],
  };
  vm.createContext(context);
  vm.runInContext([
    "'use strict';",
    `const state = { data: { projects: [] }, projectId: null, editing: null, draft: null, dirty: false, sorting: false, view: ${JSON.stringify(view)},`
      + ' entryQuery: "", showArchivedEntries: false, notepad: null, notepadPending: null, notepadError: null, notepadEditor: null };',
    'let modalLocked = false;',
    'const guardDirty = async () => { log.push("guardDirty"); return true; };',
    'const render = () => { log.push("render"); renderMain(); };',
    'const renderHome = () => log.push("renderHome");',
    'const project = () => state.data.projects.find((p) => p.id === state.projectId) || null;',
    'const setIcon = () => {}; const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;',
    'const activeEntries = (p) => p.entries; const archivedEntries = () => [];',
    'const renderToolbar = () => {}; const renderEntries = () => log.push("renderEntries");',
    'const startEdit = (e) => log.push("startEdit"); const cancelSort = () => {}; const closeModal = () => {};',
    'const showAuth = (mode) => { log.push("showAuth"); resetNotepad(null); };',
    extractBlock('function relTime(iso) {'),
    extractSection('// ---------- Navigation ----------', 'async function toggleFavorite'),
    extractBlock('function renderSidebarNav() {'),
    extractBlock('function renderMain() {'),
    extractSection('// ---------- Notepad ----------', '// ---------- Sorting ----------'),
    extractBlock('async function lockNow() {'),
    extractBlock('async function enterApp() {'),
    extractBlock("document.addEventListener('keydown', (e) => {") + ');',
    APP.slice(APP.indexOf("window.addEventListener('beforeunload'"), APP.indexOf('\n', APP.indexOf("window.addEventListener('beforeunload'"))),
    'this.exported = { state, openNotepad, goHome, openProject, renderMain, resetNotepad, flushNotepad, lockNow, enterApp, notepadBusy: () => notepadBusy() };',
    'resetNotepad(null);', // what enterApp() does before the app is shown
  ].join('\n'), context);
  return { ...context.exported, $, els, calls, toasts, editors, tick, env, log: context.log, document, window };
}

const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
const notepadPuts = (calls) => calls.filter((c) => c.method === 'PUT' && c.url === '/api/notepad');

// ---------- Page structure ----------
test('index.html: Notepad nav item sits directly below Dashboard, with its own view in <main>', () => {
  const home = HTML.indexOf('id="nav-home"');
  const pad = HTML.indexOf('id="nav-notepad"');
  assert.ok(home !== -1 && pad !== -1);
  const between = HTML.slice(HTML.indexOf('</button>', home), pad);
  assert.match(between, /^<\/button>\s*<button $/, 'nothing between the two nav items');
  assert.match(HTML, /<button id="nav-notepad" class="nav-item" type="button"><span class="nav-ico"><\/span>Notepad<\/button>/);
  const main = HTML.slice(HTML.indexOf('<main class="main">'), HTML.indexOf('</main>'));
  assert.match(main, /<div id="notepad-view" class="notepad" hidden>/);
  assert.ok(main.indexOf('id="notepad-view"') > main.indexOf('id="project-view"'));
  assert.match(main, /id="notepad-status"/);
  assert.match(main, /id="notepad-editor"/);
});

test('app.js wires the Notepad nav item and its icon', () => {
  assert.match(APP, /\$\('nav-notepad'\)\.addEventListener\('click', openNotepad\);/);
  assert.match(APP, /document\.querySelector\('#nav-notepad \.nav-ico'\)\.replaceChildren\(icon\('notepad'\)\);/);
  assert.match(extractBlock('const ICONS = {'), /notepad: '<svg viewBox="0 0 24 24">/);
});

test('CSS: notepad view styles use theme variables and a tall editor', () => {
  assert.match(CSS, /\.notepad \{[^}]*max-width:/);
  assert.match(CSS, /\.notepad-editor \.rt-area \{[^}]*min-height: 60vh;[^}]*max-height: none;/);
  assert.match(CSS, /\.notepad-status\.failed \{ color: var\(--danger\); \}/);
});

test('README describes the Notepad', () => {
  assert.match(README, /\*\*Notepad:\*\* a single formatted scratch page/);
});

// ---------- Navigation ----------
test('opening the Notepad shows only its view and marks only its nav item active', async () => {
  const t = load({ view: 'home' });
  await t.openNotepad();
  assert.strictEqual(t.state.view, 'notepad');
  assert.strictEqual(t.$('notepad-view').hidden, false);
  assert.strictEqual(t.$('home-view').hidden, true);
  assert.strictEqual(t.$('project-view').hidden, true);
  assert.strictEqual(t.$('nav-notepad').classList.contains('active'), true);
  assert.strictEqual(t.$('nav-home').classList.contains('active'), false);
  assert.ok(t.log.includes('guardDirty'), 'an unsaved entry is guarded first');
  t.tick(50);
  assert.strictEqual(t.editors[0].focused, 1, 'the editor gets focus');
});

test('leaving the Notepad for the dashboard or a project deactivates it', async () => {
  const t = load({ view: 'home' });
  await t.openNotepad();
  await t.goHome();
  assert.strictEqual(t.state.view, 'home');
  assert.strictEqual(t.$('notepad-view').hidden, true);
  assert.strictEqual(t.$('home-view').hidden, false);
  assert.strictEqual(t.$('nav-notepad').classList.contains('active'), false);
  assert.strictEqual(t.$('nav-home').classList.contains('active'), true);

  t.state.data.projects.push({ id: 'p1', name: 'P', entries: [], updatedAt: new Date().toISOString() });
  await t.openNotepad();
  await t.openProject('p1');
  assert.strictEqual(t.state.view, 'project');
  assert.strictEqual(t.$('notepad-view').hidden, true);
  assert.strictEqual(t.$('project-view').hidden, false);
  assert.strictEqual(t.$('nav-notepad').classList.contains('active'), false);
  assert.strictEqual(t.$('nav-home').classList.contains('active'), false);
});

test('the brand link uses goHome, so it leaves the Notepad too', () => {
  assert.match(APP, /document\.querySelector\('\.brand'\)\.addEventListener\('click', goHome\);/);
});

test('a missing project still falls back to the dashboard, but the Notepad view is kept', async () => {
  const t = load({ view: 'project' });
  t.state.projectId = 'gone';
  t.renderMain();
  assert.strictEqual(t.state.view, 'home');
  await t.openNotepad();
  t.state.projectId = 'gone';
  t.renderMain();
  assert.strictEqual(t.state.view, 'notepad');
});

// ---------- Editor ----------
test('the Notepad uses one RichText editor with the saved content, kept across renders', async () => {
  const t = load();
  t.resetNotepad({ html: '<p><b>hi</b></p>', updatedAt: new Date().toISOString() });
  await t.openNotepad();
  assert.strictEqual(t.editors.length, 1);
  const { opts } = t.editors[0];
  assert.strictEqual(opts.html, '<p><b>hi</b></p>');
  assert.strictEqual(opts.placeholder, 'Paste or write anything…');
  assert.strictEqual(typeof opts.onChange, 'function');
  assert.strictEqual(typeof opts.askLink, 'function', 'link button works like in notes');
  assert.deepStrictEqual(t.$('notepad-editor').children, [t.editors[0].el]);
  t.renderMain(); t.renderMain();
  await t.goHome(); await t.openNotepad();
  assert.strictEqual(t.editors.length, 1, 'not rebuilt on re-render or navigation');
  assert.match(t.$('notepad-status').textContent, /^Saved · just now$/);
});

test('the formatting editor is the same RichText.editor as entry notes', () => {
  const section = extractSection('// ---------- Notepad ----------', '// ---------- Sorting ----------');
  assert.match(section, /RichText\.editor\(\{/);
  const noteAsk = /askLink: \(cur\) => promptDialog\(cur \? 'Edit link' : 'Add link', 'Web address \(leave empty to remove the link\)', cur \|\| '', 'Apply'\)/;
  assert.match(section, noteAsk);
  assert.match(extractBlock('function renderEditor(p, entry) {'), noteAsk);
});

// ---------- Autosave ----------
test('changes are saved about 1 s after the last edit, with Saving… then Saved', async () => {
  const t = load();
  t.resetNotepad(undefined);
  await t.openNotepad();
  assert.strictEqual(t.$('notepad-status').textContent, 'Saved automatically as you type');
  const { onChange } = t.editors[0].opts;
  onChange('<p>a</p>');
  t.tick(600);
  onChange('<p>ab</p><script>x</script>');
  assert.strictEqual(t.$('notepad-status').textContent, 'Saving…');
  assert.ok(t.notepadBusy());
  t.tick(999);
  assert.strictEqual(notepadPuts(t.calls).length, 0, 'debounced');
  t.tick(1);
  assert.strictEqual(notepadPuts(t.calls).length, 1);
  assert.deepStrictEqual(Object.keys(notepadPuts(t.calls)[0].body), ['html']);
  assert.strictEqual(notepadPuts(t.calls)[0].body.html, '<p>ab</p>', 'sanitised before saving');
  await flush();
  assert.strictEqual(t.$('notepad-status').textContent, 'Saved · just now');
  assert.strictEqual(t.$('notepad-status').classList.contains('failed'), false);
  assert.strictEqual(t.state.notepad.html, '<p>ab</p>');
  assert.strictEqual(t.notepadBusy(), false);
});

test('only one save runs at a time; a newer change is saved after it', async () => {
  const t = load();
  t.resetNotepad(null);
  await t.openNotepad();
  const { onChange } = t.editors[0].opts;
  const pending = [];
  t.env.respond = (m, u, body) => new Promise((r) => pending.push(() => r({ html: body.html, updatedAt: new Date().toISOString() })));
  onChange('<p>1</p>');
  t.tick(1000);
  assert.strictEqual(notepadPuts(t.calls).length, 1);
  onChange('<p>12</p>');
  t.tick(1000);
  await flush();
  assert.strictEqual(notepadPuts(t.calls).length, 1, 'waits for the first save');
  pending.shift()();
  await flush();
  assert.strictEqual(notepadPuts(t.calls).length, 2);
  assert.strictEqual(notepadPuts(t.calls)[1].body.html, '<p>12</p>');
  assert.strictEqual(t.$('notepad-status').textContent, 'Saving…');
  pending.shift()();
  await flush();
  assert.strictEqual(t.state.notepad.html, '<p>12</p>');
  assert.strictEqual(t.$('notepad-status').textContent, 'Saved · just now');
});

test('a failed save shows an error toast and status, keeps the change and retries on the next edit', async () => {
  const t = load();
  t.resetNotepad(null);
  await t.openNotepad();
  const { onChange } = t.editors[0].opts;
  t.env.respond = () => Promise.reject(Object.assign(new Error('Disk full'), { status: 500 }));
  onChange('<p>keep</p>');
  t.tick(1000);
  await flush();
  assert.deepStrictEqual(t.toasts, [{ msg: 'Disk full', err: true }]);
  assert.strictEqual(t.$('notepad-status').textContent, 'Not saved: Disk full');
  assert.strictEqual(t.$('notepad-status').classList.contains('failed'), true);
  assert.strictEqual(t.state.notepadPending, '<p>keep</p>');

  t.env.respond = (m, u, body) => Promise.resolve({ html: body.html, updatedAt: new Date().toISOString() });
  onChange('<p>keep!</p>');
  t.tick(1000);
  await flush();
  assert.strictEqual(t.state.notepad.html, '<p>keep!</p>');
  assert.strictEqual(t.$('notepad-status').classList.contains('failed'), false);
});

test('a 401 during save shows no extra error toast (api() already shows the unlock screen)', async () => {
  const t = load();
  t.resetNotepad(null);
  await t.openNotepad();
  t.env.respond = () => Promise.reject(Object.assign(new Error('Locked'), { status: 401 }));
  t.editors[0].opts.onChange('<p>x</p>');
  t.tick(1000);
  await flush();
  assert.deepStrictEqual(t.toasts, []);
});

test('an oversized notepad is not sent cut short: it shows "Not saved" and keeps the change', async () => {
  const t = load();
  t.resetNotepad(null);
  await t.openNotepad();
  // The editor holds more than the limit; RichText.sanitize() would have cut what onChange receives.
  let inner = '<p>' + 'x'.repeat(200000) + '</p>';
  t.editors[0].el.querySelector = (sel) => (sel === '.rt-area' ? { innerHTML: inner } : null);
  const fire = () => { const e = { prevented: false, preventDefault() { this.prevented = true; } }; t.window.listeners.beforeunload[0](e); return e.prevented; };
  t.editors[0].opts.onChange('<p>' + 'x'.repeat(199993) + '</p>');
  t.tick(1000);
  await flush();
  assert.strictEqual(notepadPuts(t.calls).length, 0, 'nothing is sent');
  assert.match(t.$('notepad-status').textContent, /^Not saved: Too long to save: the notepad is limited to 200,000 characters/);
  assert.strictEqual(t.$('notepad-status').classList.contains('failed'), true);
  assert.strictEqual(t.toasts.length, 1);
  assert.strictEqual(t.toasts[0].err, true);
  assert.ok(t.notepadBusy(), 'the change stays pending');
  assert.strictEqual(fire(), true, 'closing the tab is still guarded');
  await t.goHome();
  assert.strictEqual(notepadPuts(t.calls).length, 0, 'leaving does not send it cut short either');

  // After shortening, it saves normally.
  await t.openNotepad();
  inner = '<p>short</p>';
  t.editors[0].opts.onChange(inner);
  t.tick(1000);
  await flush();
  assert.strictEqual(notepadPuts(t.calls).length, 1);
  assert.strictEqual(t.state.notepad.html, '<p>short</p>');
  assert.strictEqual(t.$('notepad-status').textContent, 'Saved · just now');
});

test('a 413 from the server (content too long) shows "Not saved" and keeps the change', async () => {
  const t = load();
  t.resetNotepad(null);
  await t.openNotepad();
  t.env.respond = () => Promise.reject(Object.assign(new Error('Too long to save: the notepad is limited to 200,000 characters of formatted text. Remove some text.'), { status: 413 }));
  t.editors[0].opts.onChange('<p>big</p>');
  t.tick(1000);
  await flush();
  assert.strictEqual(notepadPuts(t.calls).length, 1);
  assert.match(t.$('notepad-status').textContent, /^Not saved: Too long to save/);
  assert.strictEqual(t.$('notepad-status').classList.contains('failed'), true);
  assert.strictEqual(t.toasts.length, 1);
  assert.strictEqual(t.state.notepadPending, '<p>big</p>');
  assert.strictEqual(t.state.notepad.html, '', 'not reported as saved');
});

// ---------- Flush on leave / lock ----------
test('leaving the Notepad saves a pending change at once', async () => {
  for (const leave of [(t) => t.goHome(), (t) => t.openProject('p1')]) {
    const t = load();
    t.state.data.projects.push({ id: 'p1', name: 'P', entries: [], updatedAt: new Date().toISOString() });
    t.resetNotepad(null);
    await t.openNotepad();
    t.editors[0].opts.onChange('<p>last second</p>');
    await leave(t);
    assert.strictEqual(notepadPuts(t.calls).length, 1);
    assert.strictEqual(notepadPuts(t.calls)[0].body.html, '<p>last second</p>');
    assert.strictEqual(t.notepadBusy(), false);
    t.tick(5000);
    assert.strictEqual(notepadPuts(t.calls).length, 1, 'the debounce timer was cleared');
  }
});

test('locking saves a pending change before /api/lock', async () => {
  const t = load();
  t.resetNotepad(null);
  await t.openNotepad();
  t.editors[0].opts.onChange('<p>before lock</p>');
  await t.lockNow();
  assert.deepStrictEqual(t.calls.map((c) => `${c.method} ${c.url}`), ['PUT /api/notepad', 'POST /api/lock']);
  assert.strictEqual(t.calls[0].body.html, '<p>before lock</p>');
});

test('locking with nothing pending does not write the notepad', async () => {
  const t = load();
  t.resetNotepad(null);
  await t.lockNow();
  assert.deepStrictEqual(t.calls.map((c) => `${c.method} ${c.url}`), ['POST /api/lock']);
});

test('closing the tab with a pending notepad save is blocked', async () => {
  const t = load();
  t.resetNotepad(null);
  await t.openNotepad();
  const fire = () => { const e = { prevented: false, preventDefault() { this.prevented = true; } }; t.window.listeners.beforeunload[0](e); return e.prevented; };
  assert.strictEqual(fire(), false);
  t.editors[0].opts.onChange('<p>x</p>');
  assert.strictEqual(fire(), true);
  t.tick(1000);
  await flush();
  assert.strictEqual(fire(), false);
});

// ---------- Sessions ----------
test('unlocking loads the notepad from /api/data and a new session never shows the old content', async () => {
  const t = load();
  t.env.respond = (m, url) => (url === '/api/data'
    ? Promise.resolve({ projects: [], notepad: { html: '<p>from vault</p>', updatedAt: '2026-01-01T00:00:00.000Z' } })
    : Promise.resolve({ ok: true }));
  await t.enterApp();
  assert.strictEqual(t.state.view, 'home');
  await t.openNotepad();
  assert.strictEqual(t.editors[0].opts.html, '<p>from vault</p>');
  assert.deepStrictEqual(t.calls.map((c) => c.url), ['/api/data'], 'no extra request for the notepad');

  await t.lockNow();
  assert.strictEqual(t.state.notepadEditor, null);
  assert.deepStrictEqual(t.$('notepad-editor').children, [], 'editor removed from the page');
  assert.strictEqual(t.state.notepad.html, '');

  t.env.respond = () => Promise.resolve({ projects: [] }); // a vault without a notepad
  await t.enterApp();
  await t.openNotepad();
  assert.strictEqual(t.editors.length, 2, 'a fresh editor for the new session');
  assert.strictEqual(t.editors[1].opts.html, '');
});

test('a save that finishes after locking does not leak into the next session', async () => {
  const t = load();
  t.resetNotepad(null);
  await t.openNotepad();
  let finish;
  t.env.respond = (m, u, body) => (u === '/api/notepad' ? new Promise((r) => { finish = () => r({ html: body.html, updatedAt: 'x' }); }) : Promise.resolve({ ok: true }));
  t.editors[0].opts.onChange('<p>old</p>');
  t.tick(1000);
  t.resetNotepad(null); // what showAuth() does on auto-lock
  finish();
  await flush();
  assert.strictEqual(t.state.notepad.html, '');
});

test('showAuth and enterApp reset the notepad state', () => {
  assert.match(extractBlock('function showAuth(mode) {'), /resetNotepad\(null\);/);
  assert.match(extractBlock('async function enterApp() {'), /resetNotepad\(state\.data\.notepad\);/);
});

// ---------- Keyboard ----------
function key(t, k, active, { target, ctrlKey = false } = {}) {
  t.document.activeElement = active;
  const e = { key: k, target, ctrlKey, metaKey: false, prevented: false, preventDefault() { this.prevented = true; } };
  t.document.listeners.keydown[0](e);
  return e;
}

function projectView() {
  const t = load({ view: 'project' });
  t.$('modal').hidden = true;
  t.$('app').hidden = false;
  t.state.data.projects.push({ id: 'p1', name: 'P', entries: [] });
  t.state.projectId = 'p1';
  return t;
}
const BODY = { tagName: 'BODY', isContentEditable: false };

test('typing "n" in entry editor fields (note, header, key/value, text, select) does not start a new entry', () => {
  const t = projectView();
  t.state.editing = 'e1';
  t.state.dirty = true;
  const note = { tagName: 'DIV', isContentEditable: true, closest: () => ({}) };
  const fields = [note, { tagName: 'INPUT', type: 'text' }, { tagName: 'TEXTAREA' }, { tagName: 'SELECT' }];
  for (const el of fields) {
    for (const k of ['n', 'N']) assert.strictEqual(key(t, k, el, { target: el }).prevented, false, `${el.tagName} ${k}`);
  }
  // A SELECT is a field even when nothing is being edited.
  t.state.editing = null;
  assert.strictEqual(key(t, 'n', { tagName: 'SELECT' }).prevented, false);
  assert.ok(!t.log.includes('startEdit'));
  assert.ok(!t.log.includes('guardDirty'));
});

test('"n" with focus on the page does nothing while an entry editor is open', () => {
  const t = projectView();
  t.state.editing = 'new';
  t.state.dirty = true;
  for (const k of ['n', 'N']) assert.strictEqual(key(t, k, BODY, { target: BODY }).prevented, false);
  assert.ok(!t.log.includes('startEdit'));
  assert.ok(!t.log.includes('guardDirty'));

  // Once the editor is closed, the shortcut works again.
  t.state.editing = null;
  t.state.dirty = false;
  assert.strictEqual(key(t, 'n', BODY, { target: BODY }).prevented, true);
  assert.ok(t.log.includes('startEdit'));
});

test('a key event from inside a contenteditable skips shortcuts even if activeElement differs', () => {
  const t = projectView();
  // A text node / child element inside the note editor: not itself editable-flagged, but has an editable ancestor.
  const child = { tagName: 'SPAN', isContentEditable: false, closest: (sel) => (/contenteditable/.test(sel) ? {} : null) };
  assert.strictEqual(key(t, 'n', BODY, { target: child }).prevented, false);
  assert.strictEqual(key(t, '/', BODY, { target: child }).prevented, false);
  assert.strictEqual(t.$('entry-search').focused, 0);
  // Target flagged editable directly, with a stale activeElement.
  const editable = { tagName: 'DIV', isContentEditable: true };
  assert.strictEqual(key(t, 'n', BODY, { target: editable }).prevented, false);
  assert.ok(!t.log.includes('startEdit'));
  // A non-editable target with no editable ancestor still gets the shortcuts.
  const plain = { tagName: 'DIV', isContentEditable: false, closest: () => null };
  assert.strictEqual(key(t, '/', BODY, { target: plain }).prevented, true);
  assert.strictEqual(t.$('entry-search').focused, 1);
});

test('Ctrl+L locks even from inside a note editor', async () => {
  const t = projectView();
  t.state.editing = 'e1';
  const note = { tagName: 'DIV', isContentEditable: true };
  const e = key(t, 'l', note, { target: note, ctrlKey: true });
  assert.strictEqual(e.prevented, true);
  await flush();
  assert.ok(t.log.includes('showAuth'));
});

test('typing "/" or "N" in a formatted editor does not trigger the global shortcuts', async () => {
  const t = load({ view: 'project' });
  t.$('modal').hidden = true;
  t.$('app').hidden = false;
  t.state.data.projects.push({ id: 'p1', name: 'P', entries: [] });
  t.state.projectId = 'p1';
  const editable = { tagName: 'DIV', isContentEditable: true };
  assert.strictEqual(key(t, '/', editable).prevented, false);
  assert.strictEqual(t.$('entry-search').focused, 0);
  assert.strictEqual(key(t, 'n', editable).prevented, false);
  assert.ok(!t.log.includes('startEdit'));

  // Outside an editor the shortcuts still work.
  const body = { tagName: 'BODY', isContentEditable: false };
  assert.strictEqual(key(t, '/', body).prevented, true);
  assert.strictEqual(t.$('entry-search').focused, 1);
  assert.strictEqual(key(t, 'n', body).prevented, true);
  assert.ok(t.log.includes('startEdit'));
  // And still not in plain inputs.
  assert.strictEqual(key(t, '/', { tagName: 'INPUT', type: 'text' }).prevented, false);
});
