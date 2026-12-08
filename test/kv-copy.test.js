// Tests for copying the key (and value) of a key/value pair in the read-only entry view.
// public/app.js is a browser script wrapped in a closure, so the pieces renderValues needs
// are cut out of the source and run against a small fake DOM.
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
    const ev = { type, target: this, stopped: false, stopPropagation() { this.stopped = true; } };
    for (let el = this; el && !ev.stopped; el = el.parent) for (const fn of el.listeners[type] || []) fn(ev);
    return ev;
  }
  set innerHTML(html) { const svg = new FakeElement('svg'); svg.html = html; this.content = { firstChild: svg }; }
  /** All descendants matching a single class name. */
  findAll(cls) {
    const out = [];
    const walk = (el) => { for (const c of el.children || []) { if (c instanceof FakeElement) { if (c.classList.has(cls)) out.push(c); walk(c); } } };
    walk(this);
    return out;
  }
}

function load({ clipboardFails = false } = {}) {
  const clipboard = [];
  const toasts = [];
  const timers = [];
  const context = {
    Node,
    document: {
      createElement: (tag) => new FakeElement(tag),
      createDocumentFragment: () => new FakeFragment(),
    },
    navigator: {
      clipboard: {
        writeText: async (text) => { if (clipboardFails) throw new Error('denied'); clipboard.push(text); },
      },
    },
    toast: (msg, isError) => toasts.push({ msg, isError }),
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    RichText: { render: (html) => html, toText: (html) => html, findUrls: () => [], openIcon: () => null },
  };
  const code = [
    "'use strict';",
    extractBlock('const ICONS = {') + ';',
    extractLine('const icon = (name) =>'),
    extractLine('const setIcon = (el, name) =>'),
    extractBlock('function h(tag, props = {}, ...children) {'),
    extractBlock('function highlight(text, q) {'),
    extractBlock('function linkify(text, q) {'),
    extractBlock('async function copyText(text, btn) {'),
    extractBlock('function renderValues(values, q = \'\', withCopy = true) {'),
    '({ renderValues, ICONS });',
  ].join('\n');
  const api = vm.runInNewContext(code, context);
  const render = (values, q, withCopy) => {
    const root = new FakeElement('div');
    root.append(...api.renderValues(values, q, withCopy));
    return root;
  };
  return { render, ICONS: api.ICONS, clipboard, toasts, timers };
}

const flush = () => new Promise((r) => setImmediate(r));
const keyCell = (root, i = 0) => root.findAll('kv-key')[i];
const valCell = (root, i = 0) => root.findAll('kv-val')[i];
const copyBtnIn = (cell) => cell.children.find((c) => c instanceof FakeElement && c.classList.has('copy-btn'));
const kv = (key, value, extra = {}) => ({ type: 'kv', key, value, ...extra });

test('key cell has a "Copy key" button styled like the value copy button', () => {
  const { render } = load();
  const root = render([kv('API_KEY', 'secret-123')]);
  const btn = copyBtnIn(keyCell(root));
  assert.ok(btn, 'key copy button rendered');
  assert.strictEqual(btn.tagName, 'BUTTON');
  assert.strictEqual(btn.className, 'icon-btn copy-btn');
  assert.strictEqual(btn.getAttribute('title'), 'Copy key');
  assert.strictEqual(btn.getAttribute('aria-label'), 'Copy key');
  const valBtn = copyBtnIn(valCell(root));
  assert.strictEqual(btn.className, valBtn.className, 'same classes as the value copy button');
  assert.strictEqual(btn.children[0].html, valBtn.children[0].html, 'same copy icon');
});

test('the key text sits in its own span next to the button', () => {
  const { render } = load();
  const cell = keyCell(render([kv('Username', 'bob')]));
  assert.strictEqual(cell.children[0].tagName, 'SPAN');
  assert.strictEqual(cell.children[0].textContent, 'Username');
  assert.strictEqual(cell.children.length, 2);
});

test('clicking "Copy key" copies the exact, untrimmed key, not the search-highlighted markup', async () => {
  const { render, clipboard } = load();
  const root = render([kv('  my Key  ', 'v')], 'key');
  const cell = keyCell(root);
  const span = cell.children[0];
  assert.ok(span.children.some((c) => c.tagName === 'MARK'), 'search match is highlighted in the key');
  copyBtnIn(cell).dispatch('click');
  await flush();
  assert.deepStrictEqual(clipboard, ['  my Key  ']);
});

test('after a copy the key button shows the check icon for about 1.2s, then goes back', async () => {
  const { render, ICONS, timers } = load();
  const btn = copyBtnIn(keyCell(render([kv('k', 'v')])));
  assert.strictEqual(btn.children[0].html, ICONS.copy);
  btn.dispatch('click');
  await flush();
  assert.ok(btn.classList.has('copied'));
  assert.strictEqual(btn.children[0].html, ICONS.check);
  assert.strictEqual(timers.length, 1);
  assert.strictEqual(timers[0].ms, 1200);
  timers[0].fn();
  assert.ok(!btn.classList.has('copied'));
  assert.strictEqual(btn.children[0].html, ICONS.copy);
});

test('a failed clipboard write shows the "Copy failed" error toast', async () => {
  const { render, toasts } = load({ clipboardFails: true });
  const btn = copyBtnIn(keyCell(render([kv('k', 'v')])));
  btn.dispatch('click');
  await flush();
  assert.deepStrictEqual(toasts, [{ msg: 'Copy failed', isError: true }]);
  assert.ok(!btn.classList.has('copied'));
});

test('an empty key shows "—" and no key copy button', () => {
  const { render } = load();
  const root = render([kv('', 'only a value')]);
  const cell = keyCell(root);
  assert.strictEqual(cell.textContent, '—');
  assert.strictEqual(copyBtnIn(cell), undefined);
  assert.ok(copyBtnIn(valCell(root)), 'value copy still offered');
});

test('key copy works for a hidden value and does not reveal it', async () => {
  const { render, clipboard } = load();
  const root = render([kv('PASSWORD', 'hunter2', { hidden: true })]);
  const secret = valCell(root).findAll('secret')[0];
  assert.ok(secret.classList.has('concealed'));
  copyBtnIn(keyCell(root)).dispatch('click');
  await flush();
  assert.deepStrictEqual(clipboard, ['PASSWORD']);
  assert.ok(secret.classList.has('concealed'), 'value stays blurred');
  assert.strictEqual(secret.getAttribute('aria-hidden'), 'true');
});

test('the value copy button is unchanged', async () => {
  const { render, clipboard } = load();
  const root = render([kv('k', ' value with spaces ')]);
  const btn = copyBtnIn(valCell(root));
  assert.strictEqual(btn.getAttribute('title'), 'Copy value');
  assert.strictEqual(btn.getAttribute('aria-label'), 'Copy value');
  btn.dispatch('click');
  await flush();
  assert.deepStrictEqual(clipboard, [' value with spaces ']);
});

test('each row gets its own key copy button', async () => {
  const { render, clipboard } = load();
  const root = render([kv('first', '1'), kv('second', '2')]);
  copyBtnIn(keyCell(root, 1)).dispatch('click');
  await flush();
  assert.deepStrictEqual(clipboard, ['second']);
});

test('the history viewer (withCopy=false) renders no key copy button', () => {
  const { render } = load();
  const root = render([kv('k', 'v'), kv('h', 'x', { hidden: true })], '', false);
  assert.strictEqual(root.findAll('copy-btn').length, 0);
  assert.strictEqual(keyCell(root).textContent, 'k');
});

test('clicking key copy does not trigger the dblclick-to-edit handler', async () => {
  const { render } = load();
  const root = render([kv('k', 'v')]);
  let edits = 0;
  root.addEventListener('dblclick', () => edits++);
  copyBtnIn(keyCell(root)).dispatch('click');
  await flush();
  assert.strictEqual(edits, 0);
});

test('CSS: key cell is a wrapping flex row and its copy button reveals on hover/focus', () => {
  assert.match(CSS, /\.kv-key \{[^}]*display: flex;[^}]*align-items: flex-start;[^}]*gap: 8px;/);
  assert.match(CSS, /\.kv-key span \{[^}]*flex: 1;[^}]*overflow-wrap: anywhere;/);
  const hover = CSS.split('\n').find((l) => l.includes('.kv-val:hover .copy-btn'));
  assert.ok(hover.includes('.kv-key:hover .copy-btn'), 'key hover reveals the button');
  assert.ok(hover.includes('.copy-btn:focus-visible'), 'keyboard focus reveals the button');
});

test('CSS: copy buttons (including the key one) are always visible on narrow/touch layouts', () => {
  const start = CSS.indexOf('@media (max-width: 760px) {');
  const block = CSS.slice(start, CSS.indexOf('\n}', start));
  assert.match(block, /\.copy-btn[^{]*\{[^}]*opacity: 1;/);
});

test('README mentions copying both the key and the value', () => {
  assert.match(README, /copy buttons for both the key and the value/i);
});
