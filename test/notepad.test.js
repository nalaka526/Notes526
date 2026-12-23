// Tests for the Notepad page (issues #12 and #19: multiple titled notepads).
// public/app.js is a browser script, so the parts that drive the Notepad (navigation, list, rendering,
// autosave, new/select/rename/delete, flush on switch/leave/lock, keyboard guard) run here in a vm
// context against a small fake DOM, a fake RichText editor, a fake api() and a fake clock.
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
function cssRule(selector) {
  const i = CSS.indexOf(`\n${selector} {`);
  assert.ok(i !== -1, `CSS rule not found: ${selector}`);
  return CSS.slice(i, CSS.indexOf('}', i) + 1);
}

// ---------- Fake DOM ----------
class El {
  constructor(id, tagName = 'DIV') {
    this.id = id; this.tagName = tagName; this.hidden = false; this.textContent = ''; this.title = ''; this.value = '';
    this.className = ''; this.children = []; this.focused = 0; this.blurred = 0; this.selected = 0; this.readOnly = false;
    this.listeners = {}; this.attrs = {};
    const cls = new Set();
    this.classList = {
      contains: (n) => cls.has(n),
      add: (n) => cls.add(n),
      remove: (n) => cls.delete(n),
      toggle: (n, force) => { const on = force === undefined ? !cls.has(n) : !!force; if (on) cls.add(n); else cls.delete(n); return on; },
    };
  }
  replaceChildren(...c) { this.children = c; }
  focus() { this.focused++; this.hasFocus = true; this.valueAtFocus = this.value; }
  // Like a browser: leaving a focused field fires 'change' (if its value changed) and then 'blur'.
  blur() {
    this.blurred++;
    const wasFocused = this.hasFocus;
    this.hasFocus = false;
    if (wasFocused && this.value !== this.valueAtFocus) this.dispatch('change');
    if (wasFocused) this.dispatch('blur');
  }
  select() { this.selected++; }
  dispatch(type, ev = {}) {
    ev.type = type; ev.target = this;
    ev.preventDefault ||= function () { this.defaultPrevented = true; };
    for (const fn of this.listeners[type] || []) (this.results ||= []).push(fn(ev));
    return ev;
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  querySelector() { return { scrollTop: 5 }; }
  addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); }
}

const iso = () => new Date().toISOString();
const pad = (id, title, html = '', updatedAt = iso()) => ({ id, title, html, createdAt: updatedAt, updatedAt });

function load({ view = 'home', notepads = [pad('a', 'Note 1')] } = {}) {
  const els = {};
  const $ = (id) => (els[id] ||= new El(id, id === 'notepad-title' ? 'INPUT' : 'DIV'));
  // Fake h(): only what the notepad list needs.
  const h = (tag, props = {}, ...children) => {
    const el = new El(null, tag.toUpperCase());
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.attrs[k] = String(v);
    }
    el.children = children.flat().filter((c) => c != null && c !== false);
    return el;
  };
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
  const confirms = [];
  let created = 0;
  // A tiny stand-in for the server's notepad routes.
  const fakeServer = (method, url, body) => {
    if (method === 'POST' && url === '/api/notepads') { created++; return Promise.resolve(pad(`new${created}`, `Note ${9 + created}`, '')); }
    const m = /^\/api\/notepads\/([\w-]+)$/.exec(url);
    if (m && method === 'PATCH') return Promise.resolve({ id: m[1], title: body.title ?? 'server title', html: body.html ?? 'server html', updatedAt: iso() });
    return Promise.resolve({ ok: true });
  };
  const env = { respond: fakeServer, confirm: true };
  const api = (method, url, body) => { calls.push({ method, url, body }); return env.respond(method, url, body); };
  const RichText = {
    sanitize: (s) => String(s).replace(/<script>.*?<\/script>/g, ''),
    editor: (opts) => { const ed = { opts, el: new El('rt'), focused: 0, focus() { this.focused++; } }; editors.push(ed); return ed; },
  };
  const document = { activeElement: null, listeners: {}, addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); } };
  const window = { listeners: {}, addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); } };
  const context = {
    $, h, api, RichText, document, window, setTimeout, clearTimeout, Date, Event: class { constructor(t) { this.type = t; } },
    toast: (msg, err) => toasts.push({ msg, err: !!err }),
    promptDialog: async () => null,
    confirmDialog: async (...args) => { confirms.push(args); return env.confirm; },
    localStorage: { setItem() {} },
    initialNotepads: notepads,
    log: [],
  };
  vm.createContext(context);
  vm.runInContext([
    "'use strict';",
    `const state = { data: { projects: [], notepads: initialNotepads }, projectId: null, editing: null, draft: null, dirty: false, sorting: false, view: ${JSON.stringify(view)},`
      + ' entryQuery: "", showArchivedEntries: false, notepadId: null, notepadPending: null, notepadError: null, notepadEditor: null, notepadEditorId: null };',
    'let modalLocked = false;',
    'const guardDirty = async () => { log.push("guardDirty"); return true; };',
    'const render = () => { log.push("render"); renderMain(); };',
    'const renderHome = () => log.push("renderHome");',
    'const project = () => state.data.projects.find((p) => p.id === state.projectId) || null;',
    'const setIcon = () => {}; const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;',
    'const activeEntries = (p) => p.entries; const archivedEntries = () => [];',
    'const renderToolbar = () => {}; const renderEntries = () => log.push("renderEntries");',
    'const startEdit = (e) => log.push("startEdit"); const cancelSort = () => {}; const closeModal = () => {};',
    'const showAuth = (mode) => { log.push("showAuth"); state.data = null; resetNotepad(); };',
    extractBlock('function relTime(iso) {'),
    extractSection('// ---------- Navigation ----------', 'async function toggleFavorite'),
    extractBlock('function renderSidebarNav() {'),
    extractBlock('function renderMain() {'),
    extractSection('// ---------- Notepad ----------', '// ---------- Sorting ----------'),
    extractBlock('async function lockNow() {'),
    extractBlock('async function enterApp() {'),
    extractBlock("document.addEventListener('keydown', (e) => {") + ');',
    APP.slice(APP.indexOf("window.addEventListener('beforeunload'"), APP.indexOf('\n', APP.indexOf("window.addEventListener('beforeunload'"))),
    // The real wiring of the title field and its Edit/Save buttons.
    ...APP.split('\n').filter((l) => /^ {2}(setIcon\(\$\('(edit|save)-notepad-title'\)|\$\('(notepad-title|edit-notepad-title|save-notepad-title)'\)\.addEventListener\()/.test(l)),
    'this.exported = { state, openNotepad, goHome, openProject, renderMain, resetNotepad, flushNotepad, lockNow, enterApp,',
    '  selectNotepad, newNotepad, saveNotepadTitle, onNotepadTitleKey, startNotepadTitleEdit, endNotepadTitleEdit, deleteNotepad,',
    '  notepadBusy: () => notepadBusy() };',
    'resetNotepad();', // what enterApp() does before the app is shown
  ].join('\n'), context);
  return { ...context.exported, $, els, calls, toasts, editors, confirms, tick, env, fakeServer, log: context.log, document, window };
}

// Objects made inside the vm context have that context's prototypes; compare plain copies.
const plain = (o) => JSON.parse(JSON.stringify(o));
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
const patches = (calls, id) => calls.filter((c) => c.method === 'PATCH' && (!id || c.url === `/api/notepads/${id}`));
const htmlSaves = (calls, id) => patches(calls, id).filter((c) => 'html' in c.body);
const items = (t) => t.$('notepad-items').children.map((li) => {
  const btn = li.children[0];
  return { title: btn.children.join(''), active: btn.className.split(' ').includes('active'), current: btn.attrs['aria-current'], click: () => btn.listeners.click[0]() };
});
const editor = (t) => t.editors[t.editors.length - 1];
const item = (t, id) => t.state.data.notepads.find((n) => n.id === id);
// What the user sees as the title while not editing: the heading's text.
const heading = (t) => t.$('notepad-name').textContent;

// ---------- Page structure ----------
test('index.html: Notepad nav item sits directly below Dashboard, with its own view in <main>', () => {
  const home = HTML.indexOf('id="nav-home"');
  const navPad = HTML.indexOf('id="nav-notepad"');
  assert.ok(home !== -1 && navPad !== -1);
  const between = HTML.slice(HTML.indexOf('</button>', home), navPad);
  assert.match(between, /^<\/button>\s*<button $/, 'nothing between the two nav items');
  assert.match(HTML, /<button id="nav-notepad" class="nav-item" type="button"><span class="nav-ico"><\/span>Notepad<\/button>/);
  const main = HTML.slice(HTML.indexOf('<main class="main">'), HTML.indexOf('</main>'));
  assert.match(main, /<div id="notepad-view" class="notepad" hidden>/);
  assert.ok(main.indexOf('id="notepad-view"') > main.indexOf('id="project-view"'));
});

test('index.html: the Notepad view is a list of notepads on the left and the selected one on the right', () => {
  const view = HTML.slice(HTML.indexOf('<div id="notepad-view"'), HTML.indexOf('</main>'));
  const list = view.slice(view.indexOf('<aside class="notepad-list"'), view.indexOf('</aside>'));
  assert.ok(list.length > 0, 'list column');
  assert.match(list, /<button id="new-notepad" class="icon-btn" type="button" title="New notepad" aria-label="New notepad"><\/button>/);
  assert.match(list, /<ul id="notepad-items" class="notepad-items"><\/ul>/);
  const pane = view.slice(view.indexOf('<section class="notepad-pane">'), view.indexOf('</section>'));
  assert.ok(view.indexOf('<section class="notepad-pane">') > view.indexOf('</aside>'), 'pane after the list');
  assert.match(pane, /<h2 id="notepad-name" class="notepad-name"><\/h2>/);
  assert.match(pane, /<input id="notepad-title"[^>]*type="text"[^>]*maxlength="200"[^>]*aria-label="Notepad title"/);
  assert.match(pane, /id="notepad-status"[^>]*aria-live="polite"/);
  assert.match(pane, /<button id="delete-notepad" class="icon-btn" type="button" title="Delete notepad" aria-label="Delete notepad"><\/button>/);
  assert.match(pane, /<div id="notepad-editor" class="notepad-editor"><\/div>/);
  assert.match(pane, /<div id="notepad-empty"[^>]*hidden>/);
  assert.match(pane, /<button id="notepad-empty-new" class="btn btn-primary" type="button"><span class="ico-plus"><\/span>New notepad<\/button>/);
  // Title, status and delete sit above the editor.
  assert.ok(pane.indexOf('id="notepad-title"') < pane.indexOf('id="notepad-editor"'));
});

test('index.html: the title is a heading; the field is hidden and read-only, with Edit title and (hidden) Save title buttons next to it in the header', () => {
  const head = HTML.slice(HTML.indexOf('<header id="notepad-head"'), HTML.indexOf('</header>', HTML.indexOf('<header id="notepad-head"')));
  assert.match(head, /<h2 id="notepad-name" class="notepad-name"><\/h2>/);
  assert.match(head, /<input id="notepad-title"[^>]*\sreadonly[\s/>]/);
  assert.match(head, /<input id="notepad-title"[^>]*\shidden[\s/>]/);
  assert.match(head, /<button id="edit-notepad-title" class="icon-btn" type="button" title="Edit title" aria-label="Edit title"><\/button>/);
  assert.match(head, /<button id="save-notepad-title" class="icon-btn" type="button" title="Save title" aria-label="Save title" hidden><\/button>/);
  const at = (id) => head.indexOf(`id="${id}"`);
  assert.ok(at('notepad-name') !== -1 && at('notepad-name') < at('notepad-title'), 'heading before the field');
  assert.ok(at('notepad-title') < at('edit-notepad-title') && at('edit-notepad-title') < at('save-notepad-title'));
  assert.ok(at('save-notepad-title') < at('notepad-status'), 'buttons sit right next to the title');
});

test('app.js wires the Notepad nav item, list and title controls with their icons', () => {
  assert.match(APP, /\$\('nav-notepad'\)\.addEventListener\('click', openNotepad\);/);
  assert.match(APP, /document\.querySelector\('#nav-notepad \.nav-ico'\)\.replaceChildren\(icon\('notepad'\)\);/);
  assert.match(extractBlock('const ICONS = {'), /notepad: '<svg viewBox="0 0 24 24">/);
  assert.match(APP, /setIcon\(\$\('new-notepad'\), 'plus'\);/);
  assert.match(APP, /setIcon\(\$\('delete-notepad'\), 'trash'\);/);
  assert.match(APP, /\$\('new-notepad'\)\.addEventListener\('click', newNotepad\);/);
  assert.match(APP, /\$\('notepad-empty-new'\)\.addEventListener\('click', newNotepad\);/);
  assert.match(APP, /\$\('delete-notepad'\)\.addEventListener\('click', deleteNotepad\);/);
  assert.match(APP, /\$\('notepad-title'\)\.addEventListener\('change', saveNotepadTitle\);/);
  assert.match(APP, /\$\('notepad-title'\)\.addEventListener\('keydown', onNotepadTitleKey\);/);
  assert.match(APP, /\$\('notepad-title'\)\.addEventListener\('blur', endNotepadTitleEdit\);/);
  assert.match(APP, /setIcon\(\$\('edit-notepad-title'\), 'edit'\);/);
  assert.match(APP, /setIcon\(\$\('save-notepad-title'\), 'check'\);/);
  assert.match(APP, /\$\('edit-notepad-title'\)\.addEventListener\('click', startNotepadTitleEdit\);/);
  // Save keeps the focus on mousedown so its click is not lost to the blur that swaps the buttons.
  assert.match(APP, /\$\('save-notepad-title'\)\.addEventListener\('mousedown', \(e\) => e\.preventDefault\(\)\);/);
  assert.match(APP, /\$\('save-notepad-title'\)\.addEventListener\('click', \(\) => \$\('notepad-title'\)\.blur\(\)\);/);
  // 'change' (save) is registered before 'blur' (end edit mode); browsers fire change first anyway.
  assert.ok(APP.indexOf("$('notepad-title').addEventListener('change'") < APP.indexOf("$('notepad-title').addEventListener('blur'"));
});

test('CSS: the Notepad view fills the main area: list column + pane, no max-width; stacks on small screens', () => {
  const rule = cssRule('.notepad');
  assert.doesNotMatch(rule, /max-width/);
  assert.doesNotMatch(rule, /margin: 0 auto/);
  assert.match(rule, /display: grid;/);
  assert.match(rule, /grid-template-columns: 240px minmax\(0, 1fr\);/);
  assert.match(cssRule('.notepad-pane'), /min-width: 0;/);
  assert.doesNotMatch(cssRule('.notepad-pane'), /max-width/);
  const small = CSS.slice(CSS.indexOf('.notepad-empty .btn'));
  assert.match(small, /@media \(max-width: 760px\) \{\s*\.notepad \{ grid-template-columns: 1fr;/);
  assert.match(cssRule('.notepad-item'), /text-overflow: ellipsis;[^}]*white-space: nowrap;/);
  assert.match(CSS, /\.notepad-item\.active \{[^}]*background: var\(--accent-soft\)/);
  assert.match(cssRule('.notepad-title'), /font-size: 30px; font-weight: 750;/);
  assert.match(CSS, /\.notepad-editor \.rt-area \{[^}]*min-height: 60vh;[^}]*max-height: none;/);
  assert.match(CSS, /\.notepad-status\.failed \{ color: var\(--danger\); \}/);
});

test('CSS: the read-only title has the default cursor and no hover/focus border; the editable one keeps its focus style', () => {
  assert.match(CSS, /\.notepad-title\[readonly\] \{ cursor: default; \}/);
  assert.match(CSS, /\.notepad-title:not\(\[readonly\]\):hover \{ border-color: var\(--border\); \}/);
  assert.match(CSS, /\.notepad-title:not\(\[readonly\]\):focus \{ outline: none; border-color: var\(--border-strong\); background: var\(--bg-elev\); \}/);
  // No unconditional hover/focus border left over.
  assert.doesNotMatch(CSS, /\.notepad-title:(hover|focus) \{/);
  assert.match(cssRule('.notepad-title'), /border: 1px solid transparent;/);
});

test('CSS: the title heading matches the field (30px/750, 38px high, 24px on small screens) and cuts a long title off on one line', () => {
  const rule = cssRule('.notepad-name');
  assert.match(rule, /flex: 1; min-width: 0; margin: 0;/);
  assert.match(rule, /font-size: 30px; font-weight: 750;/);
  assert.match(rule, /line-height: 38px;/, 'same height as the 38px title field');
  assert.match(rule, /overflow: hidden; text-overflow: ellipsis; white-space: nowrap;/);
  assert.match(CSS, /input\[type="text"\][^{]*\{\s*width: 100%; height: 38px;/, 'the field is 38px high');
  const small = CSS.slice(CSS.indexOf('.notepad-empty .btn'));
  assert.match(small, /@media \(max-width: 760px\) \{[^}]*\}\s*\.notepad-name, \.notepad-title \{ font-size: 24px; \}/);
  // The field is hidden by the global [hidden] rule, which no display rule overrides.
  assert.match(CSS, /\[hidden\] \{ display: none !important; \}/);
});

test('README describes multiple notepads', () => {
  const line = README.split('\n').find((l) => l.startsWith('- **Notepad:**'));
  assert.ok(line);
  assert.match(line, /as many formatted scratch pages \(notepads\)/);
  assert.match(line, /listed on the left/);
  assert.match(line, /\*\*Note 1\*\*, \*\*Note 2\*\*/);
  assert.match(line, /rename/);
  assert.match(line, /click the pencil \(\*\*Edit title\*\*\)/);
  assert.match(line, /\*\*Save title\*\* \(Enter or clicking away also saves, Esc cancels\)/);
  assert.doesNotMatch(line, /click the title/);
  assert.match(line, /deletes the selected notepad permanently, after you confirm/);
  assert.match(line, /Each notepad holds up to 200,000 characters/);
  assert.match(line, /its content becomes \*\*Note 1\*\*/);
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

  t.state.data.projects.push({ id: 'p1', name: 'P', entries: [], updatedAt: iso() });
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

// ---------- List ----------
test('the list shows every notepad in order with the first selected; the pane shows its title and content', async () => {
  const t = load({ notepads: [pad('a', 'Note 1', '<p>one</p>'), pad('b', 'Shopping', '<p>two</p>'), pad('c', 'Note 3')] });
  await t.openNotepad();
  assert.deepStrictEqual(items(t).map((i) => [i.title, i.active, i.current]), [['Note 1', true, 'true'], ['Shopping', false, undefined], ['Note 3', false, undefined]]);
  assert.strictEqual(t.$('notepad-items').children[1].children[0].attrs.title, 'Shopping', 'full title on hover');
  assert.strictEqual(t.$('notepad-title').value, 'Note 1');
  assert.strictEqual(heading(t), 'Note 1');
  assert.strictEqual(t.$('notepad-name').hidden, false, 'the heading shows the title');
  assert.strictEqual(t.$('notepad-title').hidden, true, 'no text box while viewing');
  assert.strictEqual(t.editors.length, 1);
  assert.strictEqual(t.editors[0].opts.html, '<p>one</p>');
  assert.strictEqual(t.$('notepad-empty').hidden, true);
  assert.strictEqual(t.$('notepad-head').hidden, false);
  assert.strictEqual(t.$('notepad-editor').hidden, false);
});

test('with no notepads the pane shows an empty state with a New notepad button, which gets focus', async () => {
  const t = load({ notepads: [] });
  await t.openNotepad();
  assert.deepStrictEqual(items(t), []);
  assert.strictEqual(t.$('notepad-empty').hidden, false);
  assert.strictEqual(t.$('notepad-head').hidden, true);
  assert.strictEqual(t.$('notepad-editor').hidden, true);
  assert.strictEqual(t.editors.length, 0, 'no editor without a notepad');
  assert.strictEqual(t.$('notepad-status').textContent, '');
  t.tick(50);
  assert.strictEqual(t.$('notepad-empty-new').focused, 1);
});

// ---------- Editor ----------
test('the Notepad uses one RichText editor with the saved content, kept across renders', async () => {
  const t = load({ notepads: [pad('a', 'Note 1', '<p><b>hi</b></p>')] });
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

// ---------- Select ----------
test('clicking another notepad shows its title and content in a new editor (one mounted at a time)', async () => {
  const t = load({ notepads: [pad('a', 'Note 1', '<p>one</p>'), pad('b', 'Shopping', '<p>two</p>')] });
  await t.openNotepad();
  t.tick(50);
  items(t)[1].click();
  await flush();
  assert.strictEqual(t.state.notepadId, 'b');
  assert.strictEqual(t.editors.length, 2);
  assert.strictEqual(editor(t).opts.html, '<p>two</p>');
  assert.deepStrictEqual(t.$('notepad-editor').children, [editor(t).el], 'only the new editor is mounted');
  assert.strictEqual(t.$('notepad-title').value, 'Shopping');
  assert.strictEqual(heading(t), 'Shopping');
  assert.deepStrictEqual(items(t).map((i) => i.active), [false, true]);
  t.tick(50);
  assert.strictEqual(editor(t).focused, 1, 'its editor gets focus');
  // Clicking the selected one again does nothing.
  items(t)[1].click();
  await flush();
  assert.strictEqual(t.editors.length, 2);
  assert.deepStrictEqual(t.calls, [], 'nothing to save');
});

test('switching notepads first saves the pending change of the current one, to that notepad', async () => {
  const t = load({ notepads: [pad('a', 'Note 1'), pad('b', 'Note 2', '<p>b</p>')] });
  await t.openNotepad();
  t.editors[0].opts.onChange('<p>typed in a</p>');
  await t.selectNotepad('b');
  assert.deepStrictEqual(htmlSaves(t.calls).map((c) => [c.url, c.body.html]), [['/api/notepads/a', '<p>typed in a</p>']]);
  assert.strictEqual(item(t, 'a').html, '<p>typed in a</p>');
  assert.strictEqual(item(t, 'b').html, '<p>b</p>', 'the other notepad is untouched');
  assert.strictEqual(t.state.notepadId, 'b');
  assert.strictEqual(t.notepadBusy(), false);
  t.tick(5000);
  assert.strictEqual(htmlSaves(t.calls).length, 1, 'the debounce timer was cleared');
  // Typing now goes to b.
  editor(t).opts.onChange('<p>typed in b</p>');
  t.tick(1000);
  await flush();
  assert.deepStrictEqual(htmlSaves(t.calls).map((c) => c.url), ['/api/notepads/a', '/api/notepads/b']);
  assert.strictEqual(item(t, 'b').html, '<p>typed in b</p>');
});

test('a late change from an old editor still goes to the notepad it was typed in', async () => {
  const t = load({ notepads: [pad('a', 'Note 1'), pad('b', 'Note 2')] });
  await t.openNotepad();
  const oldChange = t.editors[0].opts.onChange;
  await t.selectNotepad('b');
  oldChange('<p>late a</p>');
  t.tick(1000);
  await flush();
  assert.deepStrictEqual(htmlSaves(t.calls).map((c) => c.url), ['/api/notepads/a']);
  assert.strictEqual(item(t, 'a').html, '<p>late a</p>');
  assert.strictEqual(item(t, 'b').html, '');
});

test('if the pending change cannot be saved, the notepad stays selected so the change is not lost', async () => {
  const t = load({ notepads: [pad('a', 'Note 1'), pad('b', 'Note 2')] });
  await t.openNotepad();
  t.env.respond = () => Promise.reject(Object.assign(new Error('Disk full'), { status: 500 }));
  t.editors[0].opts.onChange('<p>keep</p>');
  await t.selectNotepad('b');
  assert.strictEqual(t.state.notepadId, 'a');
  assert.strictEqual(t.editors.length, 1);
  assert.deepStrictEqual(plain(t.state.notepadPending), { id: 'a', html: '<p>keep</p>' });
  assert.strictEqual(t.$('notepad-status').textContent, 'Not saved: Disk full');
});

// ---------- New ----------
test('New notepad creates one via POST, adds it at the end, selects it and focuses its editor', async () => {
  const t = load({ notepads: [pad('a', 'Note 1'), pad('b', 'Note 2')] });
  await t.openNotepad();
  t.tick(50);
  await t.newNotepad();
  assert.deepStrictEqual(t.calls.map((c) => `${c.method} ${c.url}`), ['POST /api/notepads']);
  assert.deepStrictEqual(t.state.data.notepads.map((n) => n.id), ['a', 'b', 'new1']);
  assert.strictEqual(t.state.notepadId, 'new1');
  assert.deepStrictEqual(items(t).map((i) => [i.title, i.active]), [['Note 1', false], ['Note 2', false], ['Note 10', true]]);
  assert.strictEqual(t.$('notepad-title').value, 'Note 10', 'the title the server picked');
  assert.strictEqual(heading(t), 'Note 10');
  assert.strictEqual(editor(t).opts.html, '');
  assert.deepStrictEqual(t.$('notepad-editor').children, [editor(t).el]);
  t.tick(50);
  assert.strictEqual(editor(t).focused, 1);
});

test('New notepad from the empty state replaces it with the new notepad', async () => {
  const t = load({ notepads: [] });
  await t.openNotepad();
  await t.newNotepad();
  assert.strictEqual(t.$('notepad-empty').hidden, true);
  assert.strictEqual(t.$('notepad-head').hidden, false);
  assert.strictEqual(t.editors.length, 1);
  assert.deepStrictEqual(items(t).map((i) => i.title), ['Note 10']);
});

test('New notepad saves a pending change first; a failed create shows a toast and keeps the selection', async () => {
  const t = load();
  await t.openNotepad();
  t.editors[0].opts.onChange('<p>x</p>');
  t.env.respond = (m, u, b) => (m === 'POST' ? Promise.reject(Object.assign(new Error('Disk full'), { status: 500 })) : t.fakeServer(m, u, b));
  await t.newNotepad();
  assert.deepStrictEqual(t.calls.map((c) => `${c.method} ${c.url}`), ['PATCH /api/notepads/a', 'POST /api/notepads']);
  assert.deepStrictEqual(t.toasts, [{ msg: 'Disk full', err: true }]);
  assert.strictEqual(t.state.notepadId, 'a');
  assert.strictEqual(t.state.data.notepads.length, 1);
});

// ---------- Rename ----------
test('changing the title saves it (trimmed) with PATCH {title} and updates the list', async () => {
  const t = load({ notepads: [pad('a', 'Note 1'), pad('b', 'Note 2')] });
  await t.openNotepad();
  t.$('notepad-title').value = '  Groceries  ';
  await t.saveNotepadTitle();
  assert.deepStrictEqual(plain(t.calls.map((c) => [c.method, c.url, c.body])),[['PATCH', '/api/notepads/a', { title: 'Groceries' }]]);
  assert.strictEqual(item(t, 'a').title, 'Groceries');
  assert.strictEqual(item(t, 'a').html, '', 'content untouched by the rename response');
  assert.deepStrictEqual(items(t).map((i) => i.title), ['Groceries', 'Note 2']);
  assert.strictEqual(t.$('notepad-title').value, 'Groceries');
  assert.strictEqual(heading(t), 'Groceries');
  assert.strictEqual(t.editors.length, 1, 'the editor is not rebuilt (caret stays)');
  // Titles are capped at 200 characters.
  t.$('notepad-title').value = 'x'.repeat(250);
  await t.saveNotepadTitle();
  assert.strictEqual(t.calls[1].body.title.length, 200);
});

test('an empty, whitespace-only or unchanged title is not saved and the previous one comes back', async () => {
  const t = load();
  await t.openNotepad();
  for (const v of ['', '   ', 'Note 1', ' Note 1 ']) {
    t.$('notepad-title').value = v;
    await t.saveNotepadTitle();
    assert.strictEqual(t.$('notepad-title').value, 'Note 1');
    assert.strictEqual(heading(t), 'Note 1');
  }
  assert.deepStrictEqual(t.calls, []);
});

test('Enter in the title field commits it (blur); Esc restores the previous title', async () => {
  const t = load();
  await t.openNotepad();
  const input = t.$('notepad-title');
  const keyEv = (k) => ({ key: k, target: input, prevented: false, preventDefault() { this.prevented = true; } });
  input.value = 'Renamed';
  const enter = keyEv('Enter');
  t.onNotepadTitleKey(enter);
  assert.strictEqual(enter.prevented, true);
  assert.strictEqual(input.blurred, 1, 'leaving the field fires change, which saves');
  input.value = 'Oops';
  const esc = keyEv('Escape');
  t.onNotepadTitleKey(esc);
  assert.strictEqual(esc.prevented, true);
  assert.strictEqual(input.value, 'Note 1');
  assert.strictEqual(input.blurred, 2);
  assert.deepStrictEqual(t.calls, [], 'Esc saves nothing');
  // Other keys are left alone.
  const other = keyEv('a');
  t.onNotepadTitleKey(other);
  assert.strictEqual(other.prevented, false);
});

test('a failed rename shows a toast and the previous title comes back', async () => {
  const t = load();
  await t.openNotepad();
  t.env.respond = () => Promise.reject(Object.assign(new Error('Disk full'), { status: 500 }));
  t.$('notepad-title').value = 'New name';
  await t.saveNotepadTitle();
  assert.deepStrictEqual(t.toasts, [{ msg: 'Disk full', err: true }]);
  assert.strictEqual(item(t, 'a').title, 'Note 1');
  assert.strictEqual(t.$('notepad-title').value, 'Note 1');
  assert.strictEqual(heading(t), 'Note 1');
});

test('re-rendering never overwrites the title field while it has focus', async () => {
  const t = load({ notepads: [pad('a', 'Note 1'), pad('b', 'Note 2')] });
  await t.openNotepad();
  const input = t.$('notepad-title');
  t.document.activeElement = input;
  input.value = 'Half-typ';
  // e.g. a content save finishing, or the rename of another notepad re-rendering the list.
  t.editors[0].opts.onChange('<p>x</p>');
  t.tick(1000);
  await flush();
  t.renderMain();
  assert.strictEqual(input.value, 'Half-typ');
  t.document.activeElement = null;
  t.renderMain();
  assert.strictEqual(input.value, 'Note 1');
});

// ---------- Title edit mode (issue #21) ----------
// Viewing: only the heading shows (no text box). Editing: the field replaces the heading (issue #27).
const READ_ONLY = { readOnly: true, name: true, input: false, edit: true, save: false };
const EDITING = { readOnly: false, name: false, input: true, edit: false, save: true };
const titleMode = (t) => ({
  readOnly: t.$('notepad-title').readOnly,
  name: !t.$('notepad-name').hidden,
  input: !t.$('notepad-title').hidden,
  edit: !t.$('edit-notepad-title').hidden,
  save: !t.$('save-notepad-title').hidden,
});
// A browser ignores typing in a read-only field.
const typeTitle = (t, v) => { const input = t.$('notepad-title'); if (!input.readOnly) input.value = v; };
const clickEdit = (t) => t.$('edit-notepad-title').dispatch('click');
const clickSave = (t) => {
  const down = t.$('save-notepad-title').dispatch('mousedown');
  assert.strictEqual(down.defaultPrevented, true, 'mousedown on Save keeps the focus in the field');
  t.$('save-notepad-title').dispatch('click');
};
// Waits for the save started by the title's 'change' event.
const settleTitle = async (t) => { await Promise.all(t.$('notepad-title').results || []); await flush(); };

test('the title is read-only (typing changes nothing, no PATCH) after open, select, new and reset', async () => {
  const t = load({ notepads: [pad('a', 'Note 1'), pad('b', 'Note 2')] });
  assert.deepStrictEqual(titleMode(t), READ_ONLY, 'before the Notepad is opened');
  await t.openNotepad();
  assert.deepStrictEqual(titleMode(t), READ_ONLY, 'opened');
  const input = t.$('notepad-title');
  input.focus();
  typeTitle(t, 'Typed');
  input.blur();
  await settleTitle(t);
  assert.strictEqual(input.value, 'Note 1');
  assert.deepStrictEqual(t.calls, [], 'no PATCH');
  await t.selectNotepad('b');
  assert.deepStrictEqual(titleMode(t), READ_ONLY, 'selected');
  assert.strictEqual(heading(t), 'Note 2');
  await t.newNotepad();
  assert.deepStrictEqual(titleMode(t), READ_ONLY, 'created');
  assert.strictEqual(heading(t), 'Note 10');
  assert.strictEqual(t.$('notepad-title').focused, 1, 'a new notepad does not start editing its title');
  t.state.data = { projects: [], notepads: [pad('z', 'Next session')] };
  t.resetNotepad();
  assert.strictEqual(heading(t), '', 'heading cleared on reset');
  assert.strictEqual(t.$('notepad-name').title, '', 'tooltip cleared on reset');
  await t.openNotepad();
  t.renderMain(); // what enterApp() does after unlocking
  assert.deepStrictEqual(titleMode(t), READ_ONLY, 'shown after unlocking');
  assert.strictEqual(heading(t), 'Next session');
});

test('the heading carries the full title as its tooltip, for titles cut off with an ellipsis', async () => {
  const long = 'A very long notepad title '.repeat(7).trim();
  const t = load({ notepads: [pad('a', long), pad('b', 'Short')] });
  await t.openNotepad();
  assert.strictEqual(heading(t), long);
  assert.strictEqual(t.$('notepad-name').title, long);
  await t.selectNotepad('b');
  assert.strictEqual(t.$('notepad-name').title, 'Short', 'follows the selection');
});

test('the Edit title button sits in the header, so it is hidden with it in the empty state; Edit there does nothing', async () => {
  const t = load({ notepads: [] });
  await t.openNotepad();
  assert.strictEqual(t.$('notepad-head').hidden, true);
  t.startNotepadTitleEdit();
  assert.deepStrictEqual(titleMode(t), READ_ONLY);
  assert.strictEqual(t.$('notepad-title').focused, 0);
  await t.newNotepad();
  assert.strictEqual(t.$('notepad-head').hidden, false);
  assert.deepStrictEqual(titleMode(t), READ_ONLY, 'Edit is shown once a notepad is selected');
});

test('clicking Edit title unlocks the field, focuses it, selects its text and shows Save instead of Edit', async () => {
  const t = load();
  await t.openNotepad();
  clickEdit(t);
  const input = t.$('notepad-title');
  assert.deepStrictEqual(titleMode(t), EDITING, 'the field replaces the heading');
  assert.strictEqual(input.value, 'Note 1', 'the field holds the current title');
  assert.strictEqual(input.focused, 1);
  assert.strictEqual(input.selected, 1);
  typeTitle(t, 'Typed');
  assert.strictEqual(input.value, 'Typed', 'typing now works');
});

test('Save title saves the trimmed title with a single PATCH, updates the list and locks the field again', async () => {
  const t = load({ notepads: [pad('a', 'Note 1'), pad('b', 'Note 2')] });
  await t.openNotepad();
  clickEdit(t);
  typeTitle(t, '  Groceries  ');
  clickSave(t);
  assert.deepStrictEqual(titleMode(t), READ_ONLY);
  await settleTitle(t);
  assert.deepStrictEqual(plain(t.calls.map((c) => [c.method, c.url, c.body])), [['PATCH', '/api/notepads/a', { title: 'Groceries' }]]);
  assert.deepStrictEqual(items(t).map((i) => i.title), ['Groceries', 'Note 2']);
  assert.strictEqual(t.$('notepad-title').value, 'Groceries');
  assert.strictEqual(heading(t), 'Groceries');
  assert.strictEqual(t.$('notepad-name').title, 'Groceries');
  assert.deepStrictEqual(titleMode(t), READ_ONLY, 'Edit shows again');
  assert.strictEqual(t.$('notepad-title').focused, 1, 'Save does not reopen editing');
});

test('Enter while editing saves like Save title', async () => {
  const t = load();
  await t.openNotepad();
  clickEdit(t);
  typeTitle(t, 'Renamed');
  const ev = t.$('notepad-title').dispatch('keydown', { key: 'Enter' });
  assert.strictEqual(ev.defaultPrevented, true);
  await settleTitle(t);
  assert.deepStrictEqual(plain(patches(t.calls).map((c) => c.body)), [{ title: 'Renamed' }]);
  assert.strictEqual(item(t, 'a').title, 'Renamed');
  assert.strictEqual(heading(t), 'Renamed');
  assert.deepStrictEqual(titleMode(t), READ_ONLY);
});

test('Esc while editing brings the previous title back, sends no PATCH and locks the field', async () => {
  const t = load();
  await t.openNotepad();
  clickEdit(t);
  typeTitle(t, 'Oops');
  t.$('notepad-title').dispatch('keydown', { key: 'Escape' });
  await settleTitle(t);
  assert.strictEqual(t.$('notepad-title').value, 'Note 1');
  assert.strictEqual(heading(t), 'Note 1');
  assert.deepStrictEqual(t.calls, []);
  assert.deepStrictEqual(titleMode(t), READ_ONLY);
});

test('clicking elsewhere (even another notepad) while editing saves the title to the notepad being edited', async () => {
  const t = load({ notepads: [pad('a', 'Note 1'), pad('b', 'Note 2')] });
  await t.openNotepad();
  clickEdit(t);
  typeTitle(t, 'Edited A');
  t.$('notepad-title').blur(); // mousedown on the list item
  items(t)[1].click();
  await settleTitle(t);
  assert.deepStrictEqual(plain(patches(t.calls).map((c) => [c.url, c.body])), [['/api/notepads/a', { title: 'Edited A' }]]);
  assert.strictEqual(item(t, 'a').title, 'Edited A');
  assert.strictEqual(item(t, 'b').title, 'Note 2');
  assert.strictEqual(t.state.notepadId, 'b');
  assert.strictEqual(t.$('notepad-title').value, 'Note 2');
  assert.strictEqual(heading(t), 'Note 2');
  assert.deepStrictEqual(titleMode(t), READ_ONLY);
});

test('an empty, whitespace-only or unchanged title sends no PATCH, comes back and ends edit mode', async () => {
  const t = load();
  await t.openNotepad();
  for (const v of ['', '   ', 'Note 1', ' Note 1 ']) {
    clickEdit(t);
    typeTitle(t, v);
    clickSave(t);
    await settleTitle(t);
    assert.strictEqual(t.$('notepad-title').value, 'Note 1', JSON.stringify(v));
    assert.strictEqual(heading(t), 'Note 1', JSON.stringify(v));
    assert.deepStrictEqual(titleMode(t), READ_ONLY, JSON.stringify(v));
  }
  assert.deepStrictEqual(t.calls, []);
});

test('a failed save while editing shows the error toast, brings the previous title back and locks the field', async () => {
  const t = load();
  await t.openNotepad();
  t.env.respond = () => Promise.reject(Object.assign(new Error('Disk full'), { status: 500 }));
  clickEdit(t);
  typeTitle(t, 'New name');
  clickSave(t);
  await settleTitle(t);
  assert.deepStrictEqual(t.toasts, [{ msg: 'Disk full', err: true }]);
  assert.strictEqual(t.$('notepad-title').value, 'Note 1');
  assert.strictEqual(heading(t), 'Note 1');
  assert.deepStrictEqual(titleMode(t), READ_ONLY);
});

test('while the rename PATCH runs the heading already shows the new title; after a failure it goes back', async () => {
  const t = load();
  await t.openNotepad();
  let settle;
  t.env.respond = (m, u, b) => new Promise((resolve, reject) => { settle = { ok: () => resolve(t.fakeServer(m, u, b)), fail: () => reject(Object.assign(new Error('Disk full'), { status: 500 })) }; });
  clickEdit(t);
  typeTitle(t, '  Groceries  ');
  clickSave(t);
  await flush();
  assert.strictEqual(patches(t.calls).length, 1, 'PATCH in flight');
  assert.deepStrictEqual(titleMode(t), READ_ONLY);
  assert.strictEqual(heading(t), 'Groceries', 'no flash of the old title');
  settle.ok();
  await settleTitle(t);
  assert.strictEqual(heading(t), 'Groceries');

  clickEdit(t);
  typeTitle(t, 'Second');
  clickSave(t);
  await flush();
  assert.strictEqual(heading(t), 'Second');
  settle.fail();
  await settleTitle(t);
  assert.deepStrictEqual(t.toasts, [{ msg: 'Disk full', err: true }]);
  assert.strictEqual(heading(t), 'Groceries', 'back to the previous title');
  assert.strictEqual(t.$('notepad-name').title, 'Groceries');
});

test('a title over 200 characters is cut to 200 when saved from edit mode', async () => {
  const t = load();
  await t.openNotepad();
  clickEdit(t);
  typeTitle(t, 'y'.repeat(250));
  clickSave(t);
  await settleTitle(t);
  assert.strictEqual(patches(t.calls)[0].body.title, 'y'.repeat(200));
});

test('locking while editing the title leaves the next session read-only with Edit showing', async () => {
  const t = load();
  await t.openNotepad();
  clickEdit(t);
  assert.deepStrictEqual(titleMode(t), EDITING);
  t.state.data = { projects: [], notepads: [pad('a', 'Note 1')] };
  t.resetNotepad();
  assert.deepStrictEqual(titleMode(t), READ_ONLY);
  await t.openNotepad();
  assert.deepStrictEqual(titleMode(t), READ_ONLY);
});

// ---------- Delete ----------
test('deleting asks first; Cancel keeps the notepad', async () => {
  const t = load();
  await t.openNotepad();
  t.env.confirm = false;
  await t.deleteNotepad();
  assert.strictEqual(t.confirms.length, 1);
  assert.strictEqual(t.confirms[0][0], 'Delete notepad?');
  assert.match(t.confirms[0][1], /"Note 1" will be deleted permanently\. This can't be undone\./);
  assert.strictEqual(t.confirms[0][2], 'Delete');
  assert.deepStrictEqual(t.calls, []);
  assert.strictEqual(t.state.data.notepads.length, 1);
});

test('deleting removes the notepad and selects the next one, or the previous one if it was last', async () => {
  const t = load({ notepads: [pad('a', 'Note 1', '<p>a</p>'), pad('b', 'Note 2', '<p>b</p>'), pad('c', 'Note 3', '<p>c</p>')] });
  await t.openNotepad();
  await t.selectNotepad('b');
  await t.deleteNotepad();
  assert.deepStrictEqual(t.calls.map((c) => `${c.method} ${c.url}`), ['DELETE /api/notepads/b']);
  assert.deepStrictEqual(t.state.data.notepads.map((n) => n.id), ['a', 'c']);
  assert.strictEqual(t.state.notepadId, 'c', 'the next one');
  assert.strictEqual(editor(t).opts.html, '<p>c</p>');
  assert.deepStrictEqual(items(t).map((i) => [i.title, i.active]), [['Note 1', false], ['Note 3', true]]);
  assert.deepStrictEqual(t.toasts, [{ msg: 'Notepad deleted', err: false }]);

  await t.deleteNotepad();
  assert.strictEqual(t.state.notepadId, 'a', 'the previous one when the last is deleted');
  assert.strictEqual(t.$('notepad-title').value, 'Note 1');
});

test('deleting the only notepad shows the empty state', async () => {
  const t = load();
  await t.openNotepad();
  t.tick(50);
  await t.deleteNotepad();
  assert.deepStrictEqual(t.state.data.notepads, []);
  assert.strictEqual(t.state.notepadId, null);
  assert.strictEqual(t.state.notepadEditor, null);
  assert.deepStrictEqual(t.$('notepad-editor').children, []);
  assert.strictEqual(t.$('notepad-empty').hidden, false);
  assert.strictEqual(t.$('notepad-head').hidden, true);
  t.tick(50);
  assert.strictEqual(t.$('notepad-empty-new').focused, 1);
});

test('deleting drops its unsaved change instead of saving it', async () => {
  const t = load({ notepads: [pad('a', 'Note 1'), pad('b', 'Note 2')] });
  await t.openNotepad();
  t.editors[0].opts.onChange('<p>never mind</p>');
  await t.deleteNotepad();
  t.tick(5000);
  await flush();
  assert.deepStrictEqual(t.calls.map((c) => `${c.method} ${c.url}`), ['DELETE /api/notepads/a']);
  assert.strictEqual(t.notepadBusy(), false);
  assert.strictEqual(t.state.notepadId, 'b');
});

test('a save in flight finishes before the delete, and its response does not bring the notepad back', async () => {
  const t = load({ notepads: [pad('a', 'Note 1'), pad('b', 'Note 2')] });
  await t.openNotepad();
  let finish;
  t.env.respond = (m, u, b) => (m === 'PATCH' ? new Promise((r) => { finish = () => r({ id: 'a', html: b.html, updatedAt: iso() }); }) : t.fakeServer(m, u, b));
  t.editors[0].opts.onChange('<p>in flight</p>');
  t.tick(1000);
  const deleting = t.deleteNotepad();
  await flush();
  assert.deepStrictEqual(t.calls.map((c) => c.method), ['PATCH'], 'DELETE waits for the save');
  finish();
  await deleting;
  assert.deepStrictEqual(t.calls.map((c) => c.method), ['PATCH', 'DELETE']);
  assert.deepStrictEqual(t.state.data.notepads.map((n) => n.id), ['b']);
});

test('a save response for a notepad deleted meanwhile is ignored', async () => {
  const t = load({ notepads: [pad('a', 'Note 1'), pad('b', 'Note 2')] });
  await t.openNotepad();
  let finish;
  t.env.respond = (m, u, b) => new Promise((r) => { finish = () => r({ id: 'a', html: b.html, updatedAt: iso() }); });
  t.editors[0].opts.onChange('<p>late</p>');
  t.tick(1000);
  t.state.data.notepads.splice(0, 1); // gone (e.g. deleted from another tab and reloaded)
  finish();
  await flush();
  assert.deepStrictEqual(t.state.data.notepads.map((n) => n.id), ['b']);
  assert.strictEqual(item(t, 'b').html, '');
});

// ---------- Autosave ----------
test('changes are saved about 1 s after the last edit via PATCH /api/notepads/:id, with Saving… then Saved', async () => {
  const t = load({ notepads: [pad('a', 'Note 1', '', null)] });
  await t.openNotepad();
  assert.strictEqual(t.$('notepad-status').textContent, 'Saved automatically as you type');
  const { onChange } = t.editors[0].opts;
  onChange('<p>a</p>');
  t.tick(600);
  onChange('<p>ab</p><script>x</script>');
  assert.strictEqual(t.$('notepad-status').textContent, 'Saving…');
  assert.ok(t.notepadBusy());
  t.tick(999);
  assert.strictEqual(patches(t.calls).length, 0, 'debounced');
  t.tick(1);
  assert.strictEqual(patches(t.calls).length, 1);
  assert.strictEqual(patches(t.calls)[0].url, '/api/notepads/a');
  assert.deepStrictEqual(Object.keys(patches(t.calls)[0].body), ['html']);
  assert.strictEqual(patches(t.calls)[0].body.html, '<p>ab</p>', 'sanitised before saving');
  await flush();
  assert.strictEqual(t.$('notepad-status').textContent, 'Saved · just now');
  assert.strictEqual(t.$('notepad-status').classList.contains('failed'), false);
  assert.strictEqual(item(t, 'a').html, '<p>ab</p>');
  assert.strictEqual(item(t, 'a').title, 'Note 1', 'a content save leaves the title alone');
  assert.strictEqual(t.notepadBusy(), false);
});

test('only one save runs at a time; a newer change is saved after it', async () => {
  const t = load();
  await t.openNotepad();
  const { onChange } = t.editors[0].opts;
  const pending = [];
  t.env.respond = (m, u, body) => new Promise((r) => pending.push(() => r({ html: body.html, updatedAt: iso() })));
  onChange('<p>1</p>');
  t.tick(1000);
  assert.strictEqual(patches(t.calls).length, 1);
  onChange('<p>12</p>');
  t.tick(1000);
  await flush();
  assert.strictEqual(patches(t.calls).length, 1, 'waits for the first save');
  pending.shift()();
  await flush();
  assert.strictEqual(patches(t.calls).length, 2);
  assert.strictEqual(patches(t.calls)[1].body.html, '<p>12</p>');
  assert.strictEqual(t.$('notepad-status').textContent, 'Saving…');
  pending.shift()();
  await flush();
  assert.strictEqual(item(t, 'a').html, '<p>12</p>');
  assert.strictEqual(t.$('notepad-status').textContent, 'Saved · just now');
});

test('a failed save shows an error toast and status, keeps the change and retries on the next edit', async () => {
  const t = load();
  await t.openNotepad();
  const { onChange } = t.editors[0].opts;
  t.env.respond = () => Promise.reject(Object.assign(new Error('Disk full'), { status: 500 }));
  onChange('<p>keep</p>');
  t.tick(1000);
  await flush();
  assert.deepStrictEqual(t.toasts, [{ msg: 'Disk full', err: true }]);
  assert.strictEqual(t.$('notepad-status').textContent, 'Not saved: Disk full');
  assert.strictEqual(t.$('notepad-status').classList.contains('failed'), true);
  assert.deepStrictEqual(plain(t.state.notepadPending), { id: 'a', html: '<p>keep</p>' });

  t.env.respond = t.fakeServer;
  onChange('<p>keep!</p>');
  t.tick(1000);
  await flush();
  assert.strictEqual(item(t, 'a').html, '<p>keep!</p>');
  assert.strictEqual(t.$('notepad-status').classList.contains('failed'), false);
});

test('a failed save that succeeds on retry (when leaving) no longer shows "Not saved"', async () => {
  const t = load();
  await t.openNotepad();
  t.env.respond = () => Promise.reject(Object.assign(new Error('Disk full'), { status: 500 }));
  t.editors[0].opts.onChange('<p>keep</p>');
  t.tick(1000);
  await flush();
  t.env.respond = t.fakeServer;
  await t.flushNotepad();
  assert.strictEqual(t.state.notepadError, null);
  assert.strictEqual(t.$('notepad-status').textContent, 'Saved · just now');
});

test('a 401 during save shows no extra error toast (api() already shows the unlock screen)', async () => {
  const t = load();
  await t.openNotepad();
  t.env.respond = () => Promise.reject(Object.assign(new Error('Locked'), { status: 401 }));
  t.editors[0].opts.onChange('<p>x</p>');
  t.tick(1000);
  await flush();
  assert.deepStrictEqual(t.toasts, []);
});

test('an oversized notepad is not sent cut short: it shows "Not saved" and keeps the change', async () => {
  const t = load();
  await t.openNotepad();
  // The editor holds more than the limit; RichText.sanitize() would have cut what onChange receives.
  let inner = '<p>' + 'x'.repeat(200000) + '</p>';
  t.editors[0].el.querySelector = (sel) => (sel === '.rt-area' ? { innerHTML: inner } : null);
  const fire = () => { const e = { prevented: false, preventDefault() { this.prevented = true; } }; t.window.listeners.beforeunload[0](e); return e.prevented; };
  t.editors[0].opts.onChange('<p>' + 'x'.repeat(199993) + '</p>');
  t.tick(1000);
  await flush();
  assert.strictEqual(patches(t.calls).length, 0, 'nothing is sent');
  assert.match(t.$('notepad-status').textContent, /^Not saved: Too long to save: the notepad is limited to 200,000 characters/);
  assert.strictEqual(t.$('notepad-status').classList.contains('failed'), true);
  assert.strictEqual(t.toasts.length, 1);
  assert.strictEqual(t.toasts[0].err, true);
  assert.ok(t.notepadBusy(), 'the change stays pending');
  assert.strictEqual(fire(), true, 'closing the tab is still guarded');
  await t.goHome();
  assert.strictEqual(patches(t.calls).length, 0, 'leaving does not send it cut short either');

  // After shortening, it saves normally.
  await t.openNotepad();
  inner = '<p>short</p>';
  t.editors[0].opts.onChange(inner);
  t.tick(1000);
  await flush();
  assert.strictEqual(patches(t.calls).length, 1);
  assert.strictEqual(item(t, 'a').html, '<p>short</p>');
  assert.strictEqual(t.$('notepad-status').textContent, 'Saved · just now');
});

test('a 413 from the server (content too long) shows "Not saved" and keeps the change', async () => {
  const t = load();
  await t.openNotepad();
  t.env.respond = () => Promise.reject(Object.assign(new Error('Too long to save: the notepad is limited to 200,000 characters of formatted text. Remove some text.'), { status: 413 }));
  t.editors[0].opts.onChange('<p>big</p>');
  t.tick(1000);
  await flush();
  assert.strictEqual(patches(t.calls).length, 1);
  assert.match(t.$('notepad-status').textContent, /^Not saved: Too long to save/);
  assert.strictEqual(t.$('notepad-status').classList.contains('failed'), true);
  assert.strictEqual(t.toasts.length, 1);
  assert.deepStrictEqual(plain(t.state.notepadPending), { id: 'a', html: '<p>big</p>' });
  assert.strictEqual(item(t, 'a').html, '', 'not reported as saved');
});

// ---------- Flush on leave / lock ----------
test('leaving the Notepad saves a pending change at once', async () => {
  for (const leave of [(t) => t.goHome(), (t) => t.openProject('p1')]) {
    const t = load();
    t.state.data.projects.push({ id: 'p1', name: 'P', entries: [], updatedAt: iso() });
    await t.openNotepad();
    t.editors[0].opts.onChange('<p>last second</p>');
    await leave(t);
    assert.strictEqual(patches(t.calls).length, 1);
    assert.strictEqual(patches(t.calls)[0].url, '/api/notepads/a');
    assert.strictEqual(patches(t.calls)[0].body.html, '<p>last second</p>');
    assert.strictEqual(t.notepadBusy(), false);
    t.tick(5000);
    assert.strictEqual(patches(t.calls).length, 1, 'the debounce timer was cleared');
  }
});

test('locking saves a pending change before /api/lock', async () => {
  const t = load({ notepads: [pad('a', 'Note 1'), pad('b', 'Note 2')] });
  await t.openNotepad();
  await t.selectNotepad('b');
  editor(t).opts.onChange('<p>before lock</p>');
  await t.lockNow();
  assert.deepStrictEqual(t.calls.map((c) => `${c.method} ${c.url}`), ['PATCH /api/notepads/b', 'POST /api/lock']);
  assert.strictEqual(t.calls[0].body.html, '<p>before lock</p>');
});

test('locking with nothing pending does not write a notepad', async () => {
  const t = load();
  await t.lockNow();
  assert.deepStrictEqual(t.calls.map((c) => `${c.method} ${c.url}`), ['POST /api/lock']);
});

test('Stop and the update restart also save a pending notepad change first', () => {
  assert.match(extractBlock('async function stopApp() {'), /await flushNotepad\(\);\s*try \{ await api\('POST', '\/api\/shutdown'\)/);
  assert.match(extractBlock('async function restartNow() {'), /await flushNotepad\(\);/);
  assert.match(APP, /const safeToReload = \(\) => [^\n]*!notepadBusy\(\)/);
});

test('closing the tab with a pending notepad save is blocked', async () => {
  const t = load();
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
test('unlocking loads the notepads from /api/data and a new session never shows the old ones', async () => {
  const t = load({ notepads: [] });
  t.env.respond = (m, url) => (url === '/api/data'
    ? Promise.resolve({ projects: [], notepads: [pad('v1', 'From vault', '<p>from vault</p>'), pad('v2', 'Second')] })
    : Promise.resolve({ ok: true }));
  await t.enterApp();
  assert.strictEqual(t.state.view, 'home');
  await t.openNotepad();
  assert.strictEqual(t.editors[0].opts.html, '<p>from vault</p>');
  assert.deepStrictEqual(items(t).map((i) => i.title), ['From vault', 'Second']);
  assert.strictEqual(t.$('notepad-title').value, 'From vault');
  assert.strictEqual(heading(t), 'From vault');
  assert.deepStrictEqual(t.calls.map((c) => c.url), ['/api/data'], 'no extra request for the notepads');

  await t.lockNow();
  assert.strictEqual(t.state.notepadEditor, null);
  assert.strictEqual(t.state.notepadId, null);
  assert.deepStrictEqual(t.$('notepad-editor').children, [], 'editor removed from the page');
  assert.deepStrictEqual(t.$('notepad-items').children, [], 'list cleared');
  assert.strictEqual(t.$('notepad-title').value, '', 'title cleared');
  assert.strictEqual(heading(t), '', 'heading cleared');
  assert.strictEqual(t.$('notepad-status').textContent, '');

  t.env.respond = () => Promise.resolve({ projects: [], notepads: [pad('w1', 'Other vault')] });
  await t.enterApp();
  await t.openNotepad();
  assert.strictEqual(t.editors.length, 2, 'a fresh editor for the new session');
  assert.deepStrictEqual(items(t).map((i) => i.title), ['Other vault']);
  assert.strictEqual(t.$('notepad-title').value, 'Other vault');
  assert.strictEqual(heading(t), 'Other vault');

  // A vault without the field (brand-new) shows the empty state.
  await t.lockNow();
  t.env.respond = () => Promise.resolve({ projects: [] });
  await t.enterApp();
  await t.openNotepad();
  assert.strictEqual(t.state.data.notepads.length, 0);
  assert.strictEqual(t.$('notepad-empty').hidden, false);
});

test('a save that finishes after locking does not leak into the next session', async () => {
  const t = load();
  await t.openNotepad();
  let finish;
  t.env.respond = (m, u, body) => (m === 'PATCH' ? new Promise((r) => { finish = () => r({ html: body.html, updatedAt: 'x' }); }) : Promise.resolve({ ok: true }));
  t.editors[0].opts.onChange('<p>old</p>');
  t.tick(1000);
  // What showAuth() + enterApp() do on auto-lock and unlock: same notepad id in the next session.
  t.state.data = { projects: [], notepads: [pad('a', 'Note 1')] };
  t.resetNotepad();
  finish();
  await flush();
  assert.strictEqual(item(t, 'a').html, '');
  assert.strictEqual(t.state.notepadError, null);
});

test('create, rename and delete that finish after locking do not touch the next session', async () => {
  for (const act of [(t) => t.newNotepad(), (t) => { t.$('notepad-title').value = 'X'; return t.saveNotepadTitle(); }, (t) => t.deleteNotepad()]) {
    const t = load();
    await t.openNotepad();
    let finish;
    t.env.respond = (m, u, b) => new Promise((r) => { finish = () => r(m === 'POST' ? pad('late', 'Late') : { ok: true, title: 'X', updatedAt: iso() }); });
    const p = act(t);
    await flush();
    const next = [pad('a', 'Note 1')];
    t.state.data = { projects: [], notepads: next };
    t.resetNotepad();
    finish();
    await p;
    assert.deepStrictEqual(t.state.data.notepads, [pad('a', 'Note 1', '', next[0].updatedAt)]);
  }
});

test('showAuth and enterApp reset the notepad state', () => {
  assert.match(extractBlock('function showAuth(mode) {'), /state\.data = null;[\s\S]*resetNotepad\(\);/);
  assert.match(extractBlock('async function enterApp() {'), /state\.data = await api\('GET', '\/api\/data'\);\s*if \(!Array\.isArray\(state\.data\.notepads\)\) state\.data\.notepads = \[\];\s*resetNotepad\(\);/);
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

test('typing "n" or "/" in the notepad title field or editor does not trigger the global shortcuts', async () => {
  const t = load();
  t.$('modal').hidden = true;
  t.$('app').hidden = false;
  await t.openNotepad();
  const title = t.$('notepad-title');
  const editable = { tagName: 'DIV', isContentEditable: true };
  assert.strictEqual(title.readOnly, true);
  for (const el of [title, editable]) {
    for (const k of ['n', 'N', '/']) assert.strictEqual(key(t, k, el, { target: el }).prevented, false, `${el.tagName} ${k}`);
  }
  t.startNotepadTitleEdit();
  assert.strictEqual(title.readOnly, false);
  for (const k of ['n', 'N', '/']) assert.strictEqual(key(t, k, title, { target: title }).prevented, false, `editable title ${k}`);
  assert.strictEqual(t.$('entry-search').focused, 0);
  assert.ok(!t.log.includes('startEdit'));
  assert.strictEqual(t.state.view, 'notepad');
});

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
  const t = projectView();
  const editable = { tagName: 'DIV', isContentEditable: true };
  assert.strictEqual(key(t, '/', editable).prevented, false);
  assert.strictEqual(t.$('entry-search').focused, 0);
  assert.strictEqual(key(t, 'n', editable).prevented, false);
  assert.ok(!t.log.includes('startEdit'));

  // Outside an editor the shortcuts still work.
  assert.strictEqual(key(t, '/', BODY).prevented, true);
  assert.strictEqual(t.$('entry-search').focused, 1);
  assert.strictEqual(key(t, 'n', BODY).prevented, true);
  assert.ok(t.log.includes('startEdit'));
  // And still not in plain inputs.
  assert.strictEqual(key(t, '/', { tagName: 'INPUT', type: 'text' }).prevented, false);
});
