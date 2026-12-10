// Tests for the Auto-lock On/Off setting in Settings › Security (issue #11).
// public/app.js is a browser script, so autoLockControl() and aboutPanel() run here in a vm
// context against a small fake DOM, with api() and toast() replaced by fakes.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const README = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');

// ---------- Fake DOM ----------
class Node {
  constructor() { this.parentNode = null; this.childNodes = []; }
  get firstChild() { return this.childNodes[0] || null; }
  get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  appendChild(n) { n.parentNode = this; this.childNodes.push(n); return n; }
  append(...ns) { for (const n of ns) if (n != null) this.appendChild(n instanceof Node ? n : new Text(String(n))); }
  replaceChildren(...ns) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this.append(...ns); }
}
class Text extends Node {
  constructor(t) { super(); this.nodeType = 3; this.nodeValue = t; }
  get textContent() { return this.nodeValue; }
}
class Element extends Node {
  constructor(tag) { super(); this.nodeType = 1; this.tagName = tag.toUpperCase(); this.attrs = {}; this.dataset = {}; this.listeners = {}; }
  get className() { return this.attrs.class || ''; }
  set className(v) { this.attrs.class = String(v); }
  get classList() { return { contains: (n) => this.className.split(/\s+/).includes(n) }; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  click() { return Promise.all((this.listeners.click || []).map((fn) => fn({ type: 'click', target: this }))); }
  set innerHTML(html) { this.content = new Node(); const svg = new Element('svg'); svg.html = html; this.content.appendChild(svg); }
}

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

function load({ data = { projects: [] }, serverStatus = { idleMinutes: 15 }, respond } = {}) {
  const calls = [];
  const toasts = [];
  const state = { data, serverStatus };
  const context = {
    Node, state,
    document: { createElement: (t) => new Element(t) },
    api: async (method, url, body) => { calls.push({ method, url, body }); return respond(body); },
    toast: (msg, isErr = false) => { toasts.push({ msg, isErr }); },
  };
  vm.createContext(context);
  vm.runInContext([
    "'use strict';",
    extractBlock('const ICONS = {') + ';',
    extractLine('const icon = (name) =>'),
    extractBlock('function h(tag, props = {}, ...children) {'),
    extractBlock('function aboutPanel() {'),
    extractBlock('function autoLockControl() {'),
    'this.ui = { aboutPanel, autoLockControl };',
  ].join('\n'), context);
  return { ...context.ui, state, calls, toasts };
}

const pressed = (seg) => seg.children.filter((b) => b.classList.contains('on')).map((b) => b.textContent);
const button = (seg, label) => seg.children.find((b) => b.textContent === label);

test('control: an On/Off .seg group labelled Auto-lock', () => {
  const { autoLockControl } = load();
  const seg = autoLockControl();
  assert.ok(seg.classList.contains('seg'));
  assert.strictEqual(seg.getAttribute('role'), 'group');
  assert.strictEqual(seg.getAttribute('aria-label'), 'Auto-lock');
  assert.deepStrictEqual(seg.children.map((b) => b.textContent), ['On', 'Off']);
  for (const b of seg.children) assert.strictEqual(b.getAttribute('type'), 'button');
});

test('control: shows the saved value (missing settings means On)', () => {
  assert.deepStrictEqual(pressed(load().autoLockControl()), ['On']);
  assert.deepStrictEqual(pressed(load({ data: { projects: [], settings: { autoLock: true } } }).autoLockControl()), ['On']);
  assert.deepStrictEqual(pressed(load({ data: { projects: [], settings: { autoLock: false } } }).autoLockControl()), ['Off']);
});

test('control: choosing Off calls PUT /api/settings, updates state.data.settings and toasts', async () => {
  const env = load({ respond: (body) => ({ autoLock: body.autoLock }) });
  const seg = env.autoLockControl();
  await button(seg, 'Off').click();
  assert.deepStrictEqual(env.calls.map((c) => [c.method, c.url, c.body.autoLock]), [['PUT', '/api/settings', false]]);
  assert.strictEqual(env.state.data.settings.autoLock, false);
  assert.deepStrictEqual(pressed(seg), ['Off']);
  assert.deepStrictEqual(env.toasts, [{ msg: 'Auto-lock off', isErr: false }]);

  await button(seg, 'On').click();
  assert.strictEqual(env.calls[1].body.autoLock, true);
  assert.strictEqual(env.state.data.settings.autoLock, true);
  assert.deepStrictEqual(pressed(seg), ['On']);
  assert.strictEqual(env.toasts[1].msg, 'Auto-lock on');
});

test('control: choosing the current value does nothing', async () => {
  const env = load({ respond: () => { throw new Error('should not be called'); } });
  await button(env.autoLockControl(), 'On').click();
  assert.strictEqual(env.calls.length, 0);
  assert.strictEqual(env.toasts.length, 0);
});

test('control: a failed save goes back to the previous value and shows the error', async () => {
  const env = load({ respond: () => { const e = new Error('Disk full'); e.status = 500; throw e; } });
  const seg = env.autoLockControl();
  await button(seg, 'Off').click();
  assert.deepStrictEqual(pressed(seg), ['On']);
  assert.strictEqual(env.state.data.settings, undefined);
  assert.deepStrictEqual(env.toasts, [{ msg: 'Disk full', isErr: true }]);
});

test('Settings › Security: Auto-lock section comes first, above Recovery code', () => {
  const body = extractBlock('function openSettings() {');
  const security = body.slice(body.indexOf("{ id: 'security'"), body.indexOf("{ id: 'app'"));
  assert.match(security, /body: \[\s*h\('h4', \{\}, 'Auto-lock'\),\s*h\('p', \{ class: 'tiny' \}, `Lock the vault after \$\{state\.serverStatus\?\.idleMinutes \?\? 15\} minutes without activity\.`\),\s*autoLockControl\(\),\s*h\('h4', \{ class: 'settings-gap' \}, 'Recovery code'\)/);
});

const keyFact = (env) => {
  const items = env.aboutPanel().flatMap((n) => (n.tagName === 'UL' ? n.children : []));
  const li = items.find((x) => x.children[0].textContent === 'Key in memory only');
  return li.children[1].textContent;
};

test('About: Key in memory only text follows the auto-lock setting', () => {
  assert.match(keyFact(load({ serverStatus: { idleMinutes: 15 } })), /It locks after 15 minutes idle, or when you press Lock\./);
  assert.match(keyFact(load({ data: { projects: [], settings: { autoLock: true } }, serverStatus: { idleMinutes: 7 } })), /It locks after 7 minutes idle, or when you press Lock\./);
  const off = keyFact(load({ data: { projects: [], settings: { autoLock: false } } }));
  assert.match(off, /Auto-lock is off, so it only locks when you press Lock or stop the app\./);
  assert.doesNotMatch(off, /minutes idle/);
});

test('README mentions turning auto-lock off', () => {
  assert.match(README, /Auto-lock can be turned off in \*\*Settings › Security\*\*/);
});
