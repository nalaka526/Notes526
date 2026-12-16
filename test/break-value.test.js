// Tests for the "break" value type (a horizontal divider between an entry's values).
// public/app.js is a browser script wrapped in a closure, so the pieces under test are cut
// out of the source and run against a small fake DOM (same approach as kv-copy.test.js).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
const README = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');

/** Source of a block from `marker` to its matching closing brace (the body opens on the marker's line). */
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

function extractLine(marker) {
  const start = APP.indexOf(marker);
  assert.ok(start !== -1, `marker not found in app.js: ${marker}`);
  return APP.slice(start, APP.indexOf('\n', start));
}

// ---------- Minimal fake DOM ----------
class Node {
  get textContent() { return (this.children || []).map((c) => c.textContent).join(''); }
}
class FakeText extends Node {
  constructor(text) { super(); this.text = text; }
  get textContent() { return this.text; }
}
function appendTo(parent, items) {
  for (const c of items) {
    if (c instanceof FakeFragment) { appendTo(parent, c.children.splice(0)); continue; }
    const node = c instanceof Node ? c : new FakeText(String(c));
    node.parent = parent;
    parent.children.push(node);
  }
}
class FakeFragment extends Node {
  constructor() { super(); this.children = []; }
  append(...cs) { appendTo(this, cs); }
}
class FakeElement extends Node {
  constructor(tag) {
    super();
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.attrs = {};
    this.listeners = {};
    this.dataset = {};
    this.className = '';
    this.parent = null;
    this.style = {};
    const self = this;
    this.classList = {
      has: (n) => self.className.split(/\s+/).includes(n),
      contains: (n) => self.classList.has(n),
      add: (...ns) => { for (const n of ns) if (!self.classList.has(n)) self.className = (self.className + ' ' + n).trim(); },
      remove: (...ns) => { self.className = self.className.split(/\s+/).filter((c) => c && !ns.includes(c)).join(' '); },
      toggle: (n, force) => {
        const on = force === undefined ? !self.classList.has(n) : force;
        if (on) self.classList.add(n); else self.classList.remove(n);
        return on;
      },
    };
  }
  get title() { return this.attrs.title || ''; }
  set title(v) { this.attrs.title = String(v); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  append(...cs) { appendTo(this, cs); }
  replaceChildren(...cs) { this.children = []; appendTo(this, cs); }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  dispatch(type) {
    const ev = { type, target: this, stopped: false, stopPropagation() { this.stopped = true; }, preventDefault() {} };
    for (let el = this; el && !ev.stopped; el = el.parent) for (const fn of el.listeners[type] || []) fn(ev);
    return ev;
  }
  querySelector() { return null; }
  set innerHTML(html) { const svg = new FakeElement('svg'); svg.html = html; this.content = { firstChild: svg }; }
  /** All descendants matching a single class name. */
  findAll(cls) {
    const out = [];
    const walk = (el) => { for (const c of el.children || []) { if (c instanceof FakeElement) { if (c.classList.has(cls)) out.push(c); walk(c); } } };
    walk(this);
    return out;
  }
  /** All descendants with the given tag name. */
  findTag(tag) {
    const out = [];
    const walk = (el) => { for (const c of el.children || []) { if (c instanceof FakeElement) { if (c.tagName === tag.toUpperCase()) out.push(c); walk(c); } } };
    walk(this);
    return out;
  }
}

function load() {
  const clipboard = [];
  const apiCalls = [];
  const sortWrap = new FakeElement('div');
  const state = { editing: 'new', draft: null, dirty: false };
  const context = {
    Node,
    state,
    document: {
      createElement: (tag) => new FakeElement(tag),
      createDocumentFragment: () => new FakeFragment(),
    },
    navigator: { clipboard: { writeText: async (text) => { clipboard.push(text); } } },
    crypto: { randomUUID: (() => { let n = 0; return () => `id-${++n}`; })() },
    toast: () => {},
    setTimeout: () => 0,
    requestAnimationFrame: () => 0,
    $: (id) => (id === 'entries' ? sortWrap : new FakeElement('div')),
    api: async (method, url, body) => { apiCalls.push({ method, url, body }); return { id: 'new-entry', ...body }; },
    render: () => {},
    guardDirty: async () => true,
    cancelEdit: () => {},
    promptDialog: async () => null,
    refreshSortArrows: () => {},
    RichText: {
      render: (html) => html, toText: (html) => html, sanitize: (html) => html, findUrls: () => [], openIcon: () => null,
      editor: () => ({ el: new FakeElement('div') }),
    },
  };
  const code = [
    "'use strict';",
    extractBlock('const ICONS = {') + ';',
    extractLine('const icon = (name) =>'),
    extractLine('const setIcon = (el, name) =>'),
    extractBlock('function h(tag, props = {}, ...children) {'),
    extractLine('const activeEntries = (p) =>'),
    extractLine('const plural = (n, one, many) =>'),
    extractBlock('function highlight(text, q) {'),
    extractBlock('function linkify(text, q) {'),
    extractBlock('function entryMatches(entry, q) {'),
    extractBlock('function valueText(v) {'),
    extractBlock('async function copyText(text, btn) {'),
    extractBlock('function renderValues(values, q = \'\', withCopy = true) {'),
    extractBlock('function renderSortList(p) {'),
    extractLine('const uid = () =>'),
    extractBlock('function renderEditor(p, entry) {'),
    extractBlock('async function saveEntry(p, entry, btn) {'),
    '({ renderValues, entryMatches, valueText, renderSortList, renderEditor });',
  ].join('\n');
  const api = vm.runInNewContext(code, context);
  const render = (values, q, withCopy) => {
    const root = new FakeElement('div');
    root.append(...api.renderValues(values, q, withCopy));
    return root;
  };
  return { api, render, clipboard, apiCalls, sortWrap, state };
}

const flush = () => new Promise((r) => setImmediate(r));
const kv = (key, value) => ({ type: 'kv', key, value });
const brk = () => ({ id: 'b1', type: 'break' });

// ---------- Read-only view ----------
test('renderValues shows a break as <hr class="break-val"> in its position', () => {
  const { render } = load();
  const root = render([{ type: 'text', text: 'above' }, brk(), { type: 'text', text: 'below' }]);
  assert.deepStrictEqual(root.children.map((c) => c.tagName + '.' + c.className), ['DIV.text-val', 'HR.break-val', 'DIV.text-val']);
});

test('a break splits key/value pairs into two separate .kv-table blocks', () => {
  const { render } = load();
  const root = render([kv('a', '1'), kv('b', '2'), brk(), kv('c', '3')]);
  const tables = root.findAll('kv-table');
  assert.strictEqual(tables.length, 2);
  assert.strictEqual(tables[0].children.length, 2);
  assert.strictEqual(tables[1].children.length, 1);
  assert.deepStrictEqual(root.children.map((c) => c.className), ['kv-table', 'break-val', 'kv-table']);
});

test('a break has no copy or reveal button and no tools, even if stored with hidden: true', () => {
  const { render } = load();
  const root = render([{ id: 'x', type: 'break', hidden: true }]);
  assert.strictEqual(root.children.length, 1);
  const hr = root.children[0];
  assert.strictEqual(hr.tagName, 'HR');
  assert.strictEqual(hr.children.length, 0);
  assert.strictEqual(root.findAll('copy-btn').length, 0);
  assert.strictEqual(root.findAll('reveal-btn').length, 0);
  assert.strictEqual(root.findAll('val-tools').length, 0);
});

test('the history viewer (withCopy=false) also shows the break as a line', () => {
  const { render } = load();
  const root = render([kv('a', '1'), brk(), kv('b', '2')], '', false);
  assert.strictEqual(root.findAll('break-val').length, 1);
  assert.strictEqual(root.findAll('kv-table').length, 2);
});

test('search ignores breaks and valueText of a break is empty', () => {
  const { api } = load();
  // A stray text field on a break must never be read.
  const entry = { header: 'H', values: [{ type: 'break', text: 'needle' }] };
  assert.strictEqual(api.valueText({ type: 'break', text: 'needle' }), '');
  assert.strictEqual(api.entryMatches(entry, 'needle'), false);
  assert.strictEqual(api.entryMatches({ header: 'H', values: [brk(), { type: 'text', text: 'needle' }] }, 'needle'), true);
});

test('copy buttons next to a break copy only their own value', async () => {
  const { render, clipboard } = load();
  const root = render([{ type: 'text', text: 'hello' }, brk()]);
  const btns = root.findAll('copy-btn');
  assert.strictEqual(btns.length, 1);
  btns[0].dispatch('click');
  await flush();
  assert.deepStrictEqual(clipboard, ['hello']);
});

// ---------- Sort-mode summary ----------
test('sort summary does not count breaks; a break-only entry shows "No values"', () => {
  const { api, sortWrap } = load();
  api.renderSortList({ entries: [
    { id: 'e1', header: 'Only breaks', values: [brk(), { id: 'b2', type: 'break' }], archivedAt: null },
    { id: 'e2', header: 'Mixed', values: [kv('a', '1'), brk(), { type: 'text', text: 't' }], archivedAt: null },
  ] });
  const summaries = sortWrap.findAll('sort-text').map((t) => t.children[1].textContent);
  assert.deepStrictEqual(summaries, ['No values', '1 key/value · 1 text']);
});

// ---------- Editor ----------
function openEditor(values) {
  const env = load();
  env.state.draft = { header: 'H', values };
  const card = env.api.renderEditor({ id: 'p1', entries: [], updatedAt: null }, null);
  const btnByText = (text) => card.findTag('button').find((b) => b.textContent === text);
  const rows = () => card.findAll('ed-row');
  return { ...env, card, btnByText, rows };
}

test('the editor add row has a "Break" button next to Key / value, Text and Note', () => {
  const { card } = openEditor([]);
  const add = card.findAll('ed-add')[0];
  assert.deepStrictEqual(add.children.map((b) => b.textContent), ['Key / value', 'Text', 'Note', 'Break']);
});

test('clicking "Break" appends { type: "break" } to the draft and marks the editor dirty', () => {
  const { btnByText, state, rows } = openEditor([{ id: 't', type: 'text', text: 'x' }]);
  btnByText('Break').dispatch('click');
  assert.strictEqual(state.dirty, true);
  assert.strictEqual(state.draft.values.length, 2);
  const added = state.draft.values[1];
  assert.strictEqual(added.type, 'break');
  assert.deepStrictEqual(Object.keys(added).sort(), ['id', 'type']);
  assert.strictEqual(rows().length, 2);
});

test('a break row shows a Break badge and a line, and has Move up / Move down / Remove but no hide toggle', () => {
  const { rows } = openEditor([{ id: 't', type: 'text', text: 'x' }, brk()]);
  const row = rows()[1];
  const badge = row.findAll('badge')[0];
  assert.strictEqual(badge.className, 'badge break');
  assert.strictEqual(badge.textContent, 'Break');
  const fields = row.findAll('ed-fields')[0];
  assert.ok(fields.classList.has('break'));
  assert.strictEqual(fields.children[0].tagName, 'HR');
  assert.strictEqual(fields.children[0].className, 'break-val');
  const tools = row.findAll('ed-tools')[0].children.map((b) => b.getAttribute('aria-label'));
  assert.deepStrictEqual(tools, ['Move up', 'Move down', 'Remove value']);
  assert.strictEqual(row.findAll('hide-toggle').length, 0);
  // Other rows still have the hide toggle.
  assert.strictEqual(rows()[0].findAll('hide-toggle').length, 1);
});

test('break rows move up, move down and are removed like other rows', () => {
  const { rows, state } = openEditor([{ id: 't1', type: 'text', text: 'a' }, brk(), { id: 't2', type: 'text', text: 'b' }]);
  const btn = (row, label) => row.findAll('ed-tools')[0].children.find((b) => b.getAttribute('aria-label') === label);
  btn(rows()[1], 'Move up').dispatch('click');
  assert.deepStrictEqual(state.draft.values.map((v) => v.id), ['b1', 't1', 't2']);
  btn(rows()[0], 'Move down').dispatch('click');
  btn(rows()[1], 'Move down').dispatch('click');
  assert.deepStrictEqual(state.draft.values.map((v) => v.id), ['t1', 't2', 'b1']);
  btn(rows()[2], 'Remove value').dispatch('click');
  assert.deepStrictEqual(state.draft.values.map((v) => v.id), ['t1', 't2']);
  assert.strictEqual(state.dirty, true);
});

test('saving keeps breaks in place while still dropping empty rows', async () => {
  const { btnByText, apiCalls } = openEditor([
    kv('a', '1'), brk(), { id: 'empty', type: 'text', text: '  ' }, { id: 'b2', type: 'break' }, { type: 'text', text: 'end' },
  ]);
  btnByText('Save').dispatch('click');
  await flush();
  assert.strictEqual(apiCalls.length, 1);
  assert.strictEqual(apiCalls[0].method, 'POST');
  assert.deepStrictEqual(apiCalls[0].body.values.map((v) => v.type), ['kv', 'break', 'break', 'text']);
});

// ---------- CSS / docs ----------
test('CSS: the break line uses the theme border variable (works in light/dark and every accent)', () => {
  assert.match(CSS, /\.break-val \{[^}]*border-top: 1px solid var\(--border\);/);
  assert.match(CSS, /\.ed-fields\.break \{[^}]*display: flex;[^}]*align-items: center;/);
  assert.match(CSS, /\.badge\.break \{[^}]*var\(--text-2\)/);
});

test('README "How it works" mentions the break value', () => {
  const start = README.indexOf('## How it works');
  assert.ok(start !== -1);
  assert.match(README.slice(start), /\*break\* \(a horizontal line to separate values\)/);
});
