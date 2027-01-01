// Tests for the "Open link in new tab" icon on web links (issue #7).
// public/richtext.js and public/app.js are browser scripts, so they run here in a vm context
// against a small fake DOM (with a tiny HTML parser good enough for the markup used below).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const RICH = fs.readFileSync(path.join(ROOT, 'public', 'richtext.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
const README = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');

// ---------- Fake DOM ----------
const VOID = new Set(['BR', 'IMG', 'INPUT', 'META', 'LINK', 'HR']);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => esc(s).replace(/"/g, '&quot;');
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

class Node {
  constructor() { this.parentNode = null; this.childNodes = []; }
  get firstChild() { return this.childNodes[0] || null; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(v) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; if (v !== '') this.appendChild(new Text(String(v))); }
  get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
  appendChild(n) {
    if (n instanceof Fragment) { for (const c of n.childNodes.slice()) this.appendChild(c); return n; }
    n.remove();
    n.parentNode = this;
    this.childNodes.push(n);
    return n;
  }
  append(...ns) { for (const n of ns) if (n != null) this.appendChild(n instanceof Node ? n : new Text(String(n))); }
  replaceChildren(...ns) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this.append(...ns); }
  remove() {
    const p = this.parentNode;
    if (!p) return;
    p.childNodes.splice(p.childNodes.indexOf(this), 1);
    this.parentNode = null;
  }
  replaceWith(...ns) {
    const p = this.parentNode;
    const at = p.childNodes.indexOf(this);
    const nodes = [];
    for (const n of ns) {
      if (n instanceof Fragment) nodes.push(...n.childNodes.splice(0));
      else nodes.push(n instanceof Node ? n : new Text(String(n)));
    }
    this.remove();
    for (const n of nodes) n.remove();
    p.childNodes.splice(at, 0, ...nodes);
    for (const n of nodes) n.parentNode = p;
  }
  contains(n) { for (; n; n = n.parentNode) if (n === this) return true; return false; }
  querySelectorAll(sel) {
    const out = [];
    const walk = (n) => { for (const c of n.childNodes) if (c.nodeType === 1) { if (c.matches(sel)) out.push(c); walk(c); } };
    walk(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
class Text extends Node {
  constructor(t) { super(); this.nodeValue = t; this.nodeType = 3; this.nodeName = '#text'; }
  get textContent() { return this.nodeValue; }
}
class Fragment extends Node {
  constructor() { super(); this.nodeType = 11; this.nodeName = '#document-fragment'; }
}
class Element extends Node {
  constructor(tag) {
    super();
    this.nodeType = 1;
    this.tagName = /^[a-z0-9]+$/i.test(tag) && tag !== 'svg' && tag !== 'path' ? tag.toUpperCase() : tag;
    this.nodeName = this.tagName;
    this.attrs = {};
    this.dataset = {};
    this.style = {};
    this.listeners = {};
    const self = this;
    this.classList = {
      contains: (n) => self.className.split(/\s+/).includes(n),
      add: (...ns) => { for (const n of ns) if (!self.classList.contains(n)) self.className = (self.className + ' ' + n).trim(); },
      remove: (...ns) => { self.className = self.className.split(/\s+/).filter((c) => c && !ns.includes(c)).join(' '); },
      toggle: (n, force) => {
        const on = force === undefined ? !self.classList.contains(n) : force;
        if (on) self.classList.add(n); else self.classList.remove(n);
        return on;
      },
    };
  }
  get className() { return this.attrs.class || ''; }
  set className(v) { this.attrs.class = String(v); }
  get title() { return this.attrs.title || ''; }
  set title(v) { this.attrs.title = String(v); }
  get target() { return this.attrs.target || ''; }
  set target(v) { this.attrs.target = String(v); }
  get rel() { return this.attrs.rel || ''; }
  set rel(v) { this.attrs.rel = String(v); }
  get type() { return this.attrs.type || ''; }
  set type(v) { this.attrs.type = String(v); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  matches(sel) {
    return sel.split(',').some((s) => {
      const m = /^([a-z0-9]*)(?:\.([\w-]+))?(?:\[([\w-]+)\])?$/i.exec(s.trim());
      if (!m) throw new Error('unsupported selector ' + s);
      return (!m[1] || this.tagName.toUpperCase() === m[1].toUpperCase())
        && (!m[2] || this.classList.contains(m[2]))
        && (!m[3] || m[3] in this.attrs);
    });
  }
  closest(sel) { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (n.matches(sel)) return n; return null; }
  get innerHTML() { return serialize(this.childNodes); }
  set innerHTML(html) {
    const parsed = parse(html);
    if (this.tagName === 'TEMPLATE') { this.content = new Fragment(); this.content.append(...parsed); }
    else this.replaceChildren(...parsed);
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  getBoundingClientRect() { return this._rect || { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  getClientRects() { return this._rects || []; }
  focus() {}
}

function serialize(nodes) {
  return nodes.map((n) => {
    if (n.nodeType === 3) return esc(n.nodeValue);
    const tag = n.tagName.toLowerCase();
    const attrs = Object.entries(n.attrs).map(([k, v]) => ` ${k}="${escAttr(v)}"`).join('');
    return VOID.has(n.tagName) ? `<${tag}${attrs}>` : `<${tag}${attrs}>${serialize(n.childNodes)}</${tag}>`;
  }).join('');
}

/** Tiny HTML parser for well-formed test markup (tags, double-quoted attributes, text). */
function parse(html) {
  const root = new Fragment();
  const stack = [root];
  const re = /<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1];
    if (m[1]) {
      const tag = m[1].toUpperCase();
      for (let i = stack.length - 1; i > 0; i--) if (stack[i].tagName.toUpperCase() === tag) { stack.length = i; break; }
    } else if (m[2]) {
      const el = new Element(m[2]);
      for (const a of m[3].matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) el.attrs[a[1]] = unesc(a[2] || '');
      top.appendChild(el);
      if (!m[4] && !VOID.has(el.tagName.toUpperCase())) stack.push(el);
    } else if (m[5]) {
      top.appendChild(new Text(unesc(m[5])));
    }
  }
  return root.childNodes.slice();
}

/** Dispatches an event; bubbling events walk up the parent chain. */
function fire(el, type, { bubbles = true, ...extra } = {}) {
  const ev = {
    type, target: el, defaultPrevented: false, stopped: false, ...extra,
    preventDefault() { this.defaultPrevented = true; },
    stopPropagation() { this.stopped = true; },
  };
  for (let n = el; n && !ev.stopped; n = bubbles ? n.parentNode : null) {
    ev.currentTarget = n;
    for (const fn of (n.listeners && n.listeners[type]) || []) fn(ev);
  }
  return ev;
}

/**
 * A small stand-in for Quill (public/quill.js can't run against the fake DOM). It records the
 * calls the editor makes, shows "loaded" HTML as-is in its root, and lets a test fire Quill's
 * events. Whether real Quill behaves is checked by hand in the browser.
 */
function makeFakeQuill() {
  class FakeQuill {
    constructor(container, options) {
      this.container = container;
      this.options = options;
      this.calls = [];
      this.handlers = {};
      this.range = { index: 0, length: 0 };
      this.formats = {};
      this.semantic = null; // what getSemanticHTML returns (default: the root's HTML)
      this.linkBlot = null; // [blot, offset] returned by scroll.descendant
      container.classList.add('ql-container');
      this.root = new Element('div');
      this.root.className = 'ql-editor ql-blank';
      container.appendChild(this.root);
      this.clipboard = { convert: (arg) => { this.calls.push(['convert', arg.html]); return { html: arg.html }; } };
      this.history = { clear: () => this.calls.push(['history.clear']) };
      this.selection = { getRange: () => [this.range, this.range] };
      this.scroll = { descendant: (type, index) => { this.calls.push(['descendant', type.imported, index]); return this.linkBlot || [null, -1]; } };
      FakeQuill.instances.push(this);
    }
    static import(name) { return { imported: name }; }
    on(name, fn) { (this.handlers[name] ||= []).push(fn); }
    /** Like Quill: 'editor-change' always, the named event only when the source isn't 'silent'. */
    emit(name, ...args) {
      for (const fn of this.handlers['editor-change'] || []) fn(name, ...args);
      if (args[args.length - 1] !== 'silent') for (const fn of this.handlers[name] || []) fn(...args);
    }
    setContents(delta, source) {
      this.calls.push(['setContents', delta.html, source]);
      this.root.innerHTML = delta.html;
      this.root.classList.toggle('ql-blank', !this.root.textContent.trim());
      this.emit('text-change', delta, {}, source);
    }
    getSemanticHTML() { return this.semantic ?? this.root.innerHTML; }
    getSelection(focus) { this.calls.push(['getSelection', !!focus]); return this.range; }
    getFormat() { return this.formats; }
    format(...a) { this.calls.push(['format', ...a]); }
    formatText(...a) { this.calls.push(['formatText', ...a]); }
    insertText(...a) { this.calls.push(['insertText', ...a]); }
    removeFormat(...a) { this.calls.push(['removeFormat', ...a]); }
    setSelection(...a) { this.calls.push(['setSelection', ...a]); }
    focus() { this.calls.push(['focus']); }
  }
  FakeQuill.instances = [];
  return FakeQuill;
}

function load() {
  const opened = [];
  const timers = [];
  const clipboard = [];
  const document = {
    createElement: (t) => new Element(t),
    createElementNS: (ns, t) => new Element(t),
    createTextNode: (t) => new Text(t),
    createDocumentFragment: () => new Fragment(),
    importNode: (n) => n,
    createTreeWalker: (root) => {
      const nodes = [];
      const walk = (n) => { for (const c of n.childNodes) { if (c.nodeType === 3) nodes.push(c); else walk(c); } };
      walk(root);
      let i = -1;
      return { get currentNode() { return nodes[i]; }, nextNode() { i++; return i < nodes.length ? nodes[i] : null; } };
    },
  };
  class DOMParser {
    parseFromString(str, mime) {
      const nodes = parse(str);
      if (mime === 'image/svg+xml') return { documentElement: nodes[0] };
      const body = new Element('body');
      body.append(...nodes);
      return { body };
    }
  }
  const context = {
    Node, document, DOMParser,
    NodeFilter: { SHOW_TEXT: 4 },
    setTimeout: (fn, ms) => { timers.push({ fn, ms, live: true }); return timers.length; },
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].live = false; },
    navigator: { clipboard: { writeText: async (t) => { clipboard.push(t); } } },
    toast: () => {},
  };
  const Quill = makeFakeQuill();
  context.window = {
    open: (...args) => { opened.push(args); },
    Quill,
  };
  vm.createContext(context);
  vm.runInContext(RICH, context);
  context.RichText = context.window.RichText;
  vm.runInContext([
    "'use strict';",
    extractBlock('const ICONS = {') + ';',
    extractLine('const icon = (name) =>'),
    extractLine('const setIcon = (el, name) =>'),
    extractBlock('function h(tag, props = {}, ...children) {'),
    extractBlock('function highlight(text, q) {'),
    extractBlock('function linkify(text, q) {'),
    extractBlock('async function copyText(text, btn) {'),
    extractBlock("function renderValues(values, q = '', withCopy = true) {"),
    'this.renderValues = renderValues;',
  ].join('\n'), context);
  const runTimers = () => { for (const t of timers.splice(0)) if (t.live) t.fn(); };
  const renderValues = (values, q, withCopy) => {
    const root = new Element('div');
    root.append(...context.renderValues(values, q, withCopy));
    return root;
  };
  return { RichText: context.RichText, renderValues, opened, runTimers, clipboard, Quill };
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

const OPEN_ARGS = (href) => [href, '_blank', 'noopener,noreferrer'];
// Arrays made inside the vm context belong to another realm; copy them before deepStrictEqual.
const findUrls = (text) => Array.from(load().RichText.findUrls(text), (u) => ({ start: u.start, end: u.end, href: u.href }));
const urls = (text) => findUrls(text).map((u) => ({ text: text.slice(u.start, u.end), href: u.href }));

// ---------- URL detection ----------
test('findUrls: http, https and www. addresses', () => {
  assert.deepStrictEqual(urls('go to https://example.com/a?b=1#c now'), [{ text: 'https://example.com/a?b=1#c', href: 'https://example.com/a?b=1#c' }]);
  assert.deepStrictEqual(urls('http://x.org'), [{ text: 'http://x.org', href: 'http://x.org' }]);
  assert.deepStrictEqual(urls('visit www.example.com/path today'), [{ text: 'www.example.com/path', href: 'https://www.example.com/path' }]);
  assert.deepStrictEqual(urls('HTTPS://EXAMPLE.COM'), [{ text: 'HTTPS://EXAMPLE.COM', href: 'HTTPS://EXAMPLE.COM' }]);
});

test('findUrls: trailing punctuation and unbalanced brackets are left out', () => {
  assert.deepStrictEqual(urls('see https://example.com/a.'), [{ text: 'https://example.com/a', href: 'https://example.com/a' }]);
  assert.deepStrictEqual(urls('(https://example.com)'), [{ text: 'https://example.com', href: 'https://example.com' }]);
  assert.deepStrictEqual(urls('[www.example.com]'), [{ text: 'www.example.com', href: 'https://www.example.com' }]);
  assert.deepStrictEqual(urls("is it https://a.com/x?!'"), [{ text: 'https://a.com/x', href: 'https://a.com/x' }]);
  assert.deepStrictEqual(urls('https://a.com/q?x=1;'), [{ text: 'https://a.com/q?x=1', href: 'https://a.com/q?x=1' }]);
  // Balanced brackets are part of the address.
  assert.deepStrictEqual(urls('https://en.wikipedia.org/wiki/Foo_(bar)'), [{ text: 'https://en.wikipedia.org/wiki/Foo_(bar)', href: 'https://en.wikipedia.org/wiki/Foo_(bar)' }]);
  assert.deepStrictEqual(urls('(see https://en.wikipedia.org/wiki/Foo_(bar)).'), [{ text: 'https://en.wikipedia.org/wiki/Foo_(bar)', href: 'https://en.wikipedia.org/wiki/Foo_(bar)' }]);
});

test('findUrls: several addresses with positions in the original text', () => {
  const text = 'a https://a.com, b "https://b.com" c www.c.net!';
  const found = findUrls(text);
  assert.deepStrictEqual(found.map((u) => text.slice(u.start, u.end)), ['https://a.com', 'https://b.com', 'www.c.net']);
  assert.deepStrictEqual(found.map((u) => u.href), ['https://a.com', 'https://b.com', 'https://www.c.net']);
});

test('findUrls: text that is not a web address is not linked', () => {
  for (const t of ['foo.bar', 'javascript:alert(1)', 'ftp://x', 'ftp://example.com', 'mailto:a@b.com', 'https://', 'www.', 'www.example',
    'xhttps://a.com', 'user@www.example.com', 'data:text/html,hi', '']) {
    assert.deepStrictEqual(urls(t), [], `should not link: ${t}`);
  }
  assert.deepStrictEqual(findUrls(null), []);
});

// ---------- Read-only note rendering ----------
function renderNote(html, q) {
  const { RichText, opened } = load();
  const box = new Element('div');
  box.appendChild(RichText.render(html, q));
  return { box, opened };
}

test('note view: an http(s) link gets an "Open link in new tab" button next to it', () => {
  const { box, opened } = renderNote('<p>Docs: <a href="https://example.com/docs">the docs</a> here</p>');
  const wrap = box.querySelector('.link-wrap');
  assert.ok(wrap, 'link is wrapped');
  const [a, btn] = wrap.children;
  assert.strictEqual(a.tagName, 'A');
  assert.strictEqual(a.target, '_blank');
  assert.strictEqual(a.rel, 'noopener noreferrer');
  assert.strictEqual(a.title, 'https://example.com/docs');
  assert.strictEqual(btn.tagName, 'BUTTON');
  assert.strictEqual(btn.type, 'button');
  assert.ok(btn.classList.contains('open-link-btn') && btn.classList.contains('icon-btn'));
  assert.strictEqual(btn.getAttribute('aria-label'), 'Open link in new tab');
  assert.strictEqual(btn.title, 'Open link in new tab');
  assert.strictEqual(btn.textContent, '', 'icon only, no text');
  assert.strictEqual(box.textContent, 'Docs: the docs here', 'text unchanged');

  const ev = fire(btn, 'click');
  assert.ok(ev.defaultPrevented);
  assert.ok(ev.stopped);
  assert.deepStrictEqual(opened, [OPEN_ARGS('https://example.com/docs')]);
});

test('note view: mailto links get no icon', () => {
  const { box } = renderNote('<p><a href="mailto:a@b.com">mail</a> <a href="http://x.org">x</a></p>');
  assert.strictEqual(box.querySelectorAll('.open-link-btn').length, 1);
  const mail = box.querySelectorAll('a').find((a) => a.getAttribute('href') === 'mailto:a@b.com');
  assert.strictEqual(mail.parentNode.tagName, 'P', 'mailto link not wrapped');
  assert.strictEqual(mail.target, '_blank', 'mailto link otherwise unchanged');
});

test('note view: search highlighting still marks text inside links, not in the button', () => {
  const { box } = renderNote('<p>find <a href="https://example.com">example link</a></p>', 'example');
  const a = box.querySelector('a');
  assert.strictEqual(a.querySelectorAll('mark').length, 1);
  assert.strictEqual(a.getAttribute('href'), 'https://example.com');
  assert.strictEqual(box.querySelector('.open-link-btn').querySelectorAll('mark').length, 0);
});

test('note view: double-clicking the icon does not start editing the entry', () => {
  const { box } = renderNote('<p><a href="https://example.com">x</a></p>');
  let edits = 0;
  box.addEventListener('dblclick', () => edits++);
  fire(box.querySelector('.open-link-btn'), 'dblclick');
  assert.strictEqual(edits, 0);
});

// ---------- Note editor ----------
function makeEditor(html, extra = {}) {
  const env = load();
  const changes = [];
  const ed = env.RichText.editor({ html, onChange: (h) => changes.push(h), ...extra });
  const wrap = ed.el;
  const area = wrap.querySelector('.rt-area');
  const btn = wrap.querySelector('.rt-open-link');
  const q = env.Quill.instances[0];
  return { ...env, ed, wrap, area, btn, changes, q };
}
const NOTE = '<p>See <a href="https://example.com/x">the link</a> and <a href="mailto:a@b.com">mail</a></p>';

test('editor: the floating button is appended to the wrapper, never to the editable area', () => {
  const { wrap, area, btn } = makeEditor(NOTE);
  assert.ok(btn, 'button exists');
  assert.strictEqual(btn.parentNode, wrap);
  assert.ok(!area.contains(btn));
  assert.ok(!btn.classList.contains('on'), 'hidden until a link is hovered');
  assert.strictEqual(btn.getAttribute('aria-label'), 'Open link in new tab');
});

test('editor: hovering a web link shows the button next to it; clicking it opens the link', () => {
  const { wrap, area, btn, opened } = makeEditor(NOTE);
  wrap._rect = { left: 100, top: 50, right: 600, bottom: 300, width: 500, height: 250 };
  const a = area.querySelector('a');
  a._rects = [{ left: 150, top: 80, right: 220, bottom: 100, width: 70, height: 20 }];
  fire(a, 'mouseover');
  assert.ok(btn.classList.contains('on'));
  assert.strictEqual(btn.dataset.href, 'https://example.com/x');
  assert.strictEqual(btn.style.left, '122px');
  assert.strictEqual(btn.style.top, '29px');

  assert.ok(fire(btn, 'mousedown').defaultPrevented, 'keeps focus and caret in the editor');
  fire(btn, 'click');
  assert.deepStrictEqual(opened, [OPEN_ARGS('https://example.com/x')]);
});

test('editor: the button stays inside the editor for a link at the right edge', () => {
  const { wrap, area, btn } = makeEditor(NOTE);
  wrap._rect = { left: 0, top: 0, right: 300, bottom: 200, width: 300, height: 200 };
  const a = area.querySelector('a');
  a._rects = [{ left: 200, top: 10, right: 299, bottom: 30, width: 99, height: 20 }];
  fire(a, 'mouseover');
  assert.ok(parseFloat(btn.style.left) + 22 <= 300);
});

test('editor: clicking the link text only places the caret (no navigation)', () => {
  const { area, opened } = makeEditor(NOTE);
  const ev = fire(area.querySelector('a'), 'click');
  assert.ok(ev.defaultPrevented);
  assert.deepStrictEqual(opened, []);
});

test('editor: mailto links do not show the button', () => {
  const { area, btn } = makeEditor(NOTE);
  fire(area.querySelectorAll('a')[1], 'mouseover');
  assert.ok(!btn.classList.contains('on'));
});

test('editor: the button hides on typing, scrolling, blur and keydown', () => {
  for (const type of ['input', 'scroll', 'blur', 'keydown']) {
    const { area, btn } = makeEditor(NOTE);
    fire(area.querySelector('a'), 'mouseover');
    assert.ok(btn.classList.contains('on'));
    fire(area, type, { bubbles: false, key: 'x' });
    assert.ok(!btn.classList.contains('on'), `hidden after ${type}`);
  }
});

test('editor: leaving the area hides the button after a short delay, unless the pointer moves onto it', () => {
  const { area, btn, runTimers } = makeEditor(NOTE);
  const a = area.querySelector('a');
  fire(a, 'mouseover');
  fire(area, 'mouseleave', { bubbles: false, relatedTarget: btn });
  runTimers();
  assert.ok(btn.classList.contains('on'), 'still shown while moving onto the button');

  fire(btn, 'mouseleave', { bubbles: false, relatedTarget: a });
  runTimers();
  assert.ok(btn.classList.contains('on'), 'moving back onto the link keeps it');

  fire(btn, 'mouseleave', { bubbles: false, relatedTarget: null });
  fire(btn, 'mouseenter', { bubbles: false });
  runTimers();
  assert.ok(btn.classList.contains('on'), 'coming back to the button cancels the hide');

  fire(area, 'mouseleave', { bubbles: false, relatedTarget: null });
  runTimers();
  assert.ok(!btn.classList.contains('on'), 'hidden once the pointer left both');
});

test('editor: hovering plain text after a link hides the button', () => {
  const { area, btn, runTimers } = makeEditor(NOTE);
  fire(area.querySelector('a'), 'mouseover');
  fire(area.querySelector('p'), 'mouseover');
  runTimers();
  assert.ok(!btn.classList.contains('on'));
});

test('editor: saved HTML and plain text are the same whether or not the button was shown', () => {
  const { RichText, area, changes, q } = makeEditor(NOTE);
  const before = RichText.sanitize(area.innerHTML);
  fire(area.querySelector('a'), 'mouseover');
  q.emit('text-change', {}, {}, 'user');
  assert.strictEqual(changes.at(-1), before);
  assert.ok(!/button|open-link/i.test(before));
  assert.strictEqual(RichText.toText(before), 'See the link and mail');
});

test('sanitize drops <button>, so the icon could never be saved into a note', () => {
  const { RichText } = load();
  const clean = RichText.sanitize('<p>a <button class="icon-btn open-link-btn" data-href="https://x.com"><svg><path d="M0 0"/></svg></button>b</p>');
  assert.strictEqual(clean, '<p>a b</p>');
});

// ---------- Note editor on Quill (issue #29) ----------
// A v1.2.2 note with every format the stored HTML allows.
const OLD_NOTE = '<h3>Title</h3><p><strong>b</strong> <em>i</em> <u>u</u> <s>s</s> <code>c</code> <a href="https://x.com/a">link</a><br>next</p>'
  + '<ul><li>one<ul><li>nested</li></ul></li><li>two</li></ul><ol><li>first</li></ol><blockquote>quoted</blockquote><pre>line 1\nline 2</pre>';
// What Quill 2.0.3's getSemanticHTML() gives for that note once it is loaded: spaces as &nbsp;,
// <br> split into paragraphs, target/rel on links, and "\n" around code block text.
const QUILL_OUT = '<h3>Title</h3><p><strong>b</strong>&nbsp;<em>i</em>&nbsp;<u>u</u>&nbsp;<s>s</s>&nbsp;<code>c</code>&nbsp;'
  + '<a href="https://x.com/a" rel="noopener noreferrer" target="_blank">link</a></p><p>next</p>'
  + '<ul><li>one<ul><li>nested</li></ul></li><li>two</li></ul><ol><li>first</li></ol><blockquote>quoted</blockquote><pre>\nline 1\nline 2\n</pre>';
const pressed = (wrap) => Object.fromEntries(wrap.querySelectorAll('button.rt-btn')
  .filter((b) => b.getAttribute('aria-pressed') != null).map((b) => [b.getAttribute('aria-label'), b.getAttribute('aria-pressed')]));
const button = (wrap, label) => wrap.querySelectorAll('button.rt-btn').find((b) => b.getAttribute('aria-label') === label);

test('Quill editor: built with no theme, no Quill toolbar and only the allowed formats', () => {
  const { q, wrap, area } = makeEditor('');
  assert.strictEqual(q.options.theme, undefined);
  assert.strictEqual(q.options.modules.toolbar, false);
  assert.deepStrictEqual([...q.options.formats].sort(),
    ['blockquote', 'bold', 'code', 'code-block', 'header', 'indent', 'italic', 'link', 'list', 'strike', 'underline']);
  assert.strictEqual(q.root, area, 'the editable element is Quill\'s root');
  assert.ok(area.classList.contains('rt-area') && area.classList.contains('ql-editor'));
  assert.strictEqual(area.getAttribute('role'), 'textbox');
  assert.strictEqual(area.getAttribute('aria-label'), 'Note');
  assert.strictEqual(q.container.parentNode, wrap);
  assert.strictEqual(wrap.className, 'rt');
  assert.strictEqual(wrap.children[0].className, 'rt-bar');
});

test('Quill editor: a stored note is loaded silently, as sanitized HTML, and is not reported as a change', () => {
  const { q, RichText, changes } = makeEditor(OLD_NOTE + '<img src="x"><script>bad()</script><p onclick="x()" style="color:red">p</p>');
  const convert = q.calls.find((c) => c[0] === 'convert');
  assert.strictEqual(convert[1], RichText.sanitize(OLD_NOTE + '<p>p</p>'));
  assert.ok(!/img|script|onclick|style/.test(convert[1]));
  assert.deepStrictEqual(q.calls.find((c) => c[0] === 'setContents'), ['setContents', convert[1], 'silent']);
  assert.ok(q.calls.some((c) => c[0] === 'history.clear'), 'undo cannot undo the load');
  assert.deepStrictEqual(changes, [], 'opening a note does not mark it as changed');
});

test('Quill editor: every user or api change is saved as RichText.sanitize of the editor output; silent ones are not', () => {
  const { q, RichText, changes } = makeEditor(OLD_NOTE);
  q.emit('text-change', {}, {}, 'silent');
  assert.deepStrictEqual(changes, []);
  q.semantic = '<p>typed</p><img src="x.png"><script>x()</script><p style="x" class="ql-indent-1">more</p>';
  q.emit('text-change', {}, {}, 'user');
  assert.deepStrictEqual(changes, ['<p>typed</p><p>more</p>']);
  assert.strictEqual(changes[0], RichText.sanitize(changes[0]));
  q.emit('text-change', {}, {}, 'api');
  assert.strictEqual(changes.length, 2);
});

test('Quill editor: saving an unedited note keeps its text, formats and plain text (search and copy)', () => {
  const { q, RichText, changes } = makeEditor(OLD_NOTE);
  q.semantic = QUILL_OUT;
  q.emit('text-change', {}, {}, 'user');
  const saved = changes[0];
  assert.strictEqual(saved, RichText.sanitize(saved), 'passes sanitize unchanged');
  assert.strictEqual(RichText.toText(saved), RichText.toText(OLD_NOTE));
  for (const tag of ['<h3>', '<strong>', '<em>', '<u>', '<s>', '<code>', '<a href="https://x.com/a">', '<ul>', '<li>', '<ol>', '<blockquote>', '<pre>']) {
    assert.ok(saved.includes(tag), `keeps ${tag}`);
  }
  assert.match(saved, /<li>one<ul><li>nested<\/li><\/ul><\/li>/, 'nested list kept');
  assert.match(saved, /line 1\nline 2<\/pre>/, 'code block keeps its line break and gains no empty line');
});

test('Quill editor: saved HTML has no Quill-internal markup and no &nbsp; for normal spaces', () => {
  const { q, changes } = makeEditor('');
  q.semantic = '<ul><li data-list="checked"><span class="ql-ui" contenteditable="false"></span>a&nbsp;b</li></ul>'
    + '<div class="ql-code-block-container" spellcheck="false"><div class="ql-code-block" data-language="plain">x</div></div>'
    + '<pre data-language="js">\ny&nbsp;=&nbsp;1\n</pre><p class="ql-indent-2">two&nbsp;&nbsp;spaces <a href="https://a.b" target="_blank" rel="noopener">l</a></p>';
  q.emit('text-change', {}, {}, 'user');
  const saved = changes[0];
  for (const bad of ['ql-', 'data-list', 'data-language', 'contenteditable', 'spellcheck', 'target', 'rel=', 'class=', '&nbsp;']) {
    assert.ok(!saved.includes(bad), `no ${bad} in ${saved}`);
  }
  assert.ok(saved.includes('<li>a b</li>'));
  assert.ok(saved.includes('y = 1</pre>'));
  assert.ok(saved.includes('two \u00a0spaces'), 'a run of spaces keeps showing: only the extra ones are non-breaking');
});

test('Quill editor: toolbar buttons toggle the matching Quill formats', () => {
  const cases = [
    ['Bold (Ctrl+B)', {}, ['bold', true]], ['Bold (Ctrl+B)', { bold: true }, ['bold', false]],
    ['Italic (Ctrl+I)', {}, ['italic', true]], ['Underline (Ctrl+U)', { underline: true }, ['underline', false]],
    ['Strikethrough', {}, ['strike', true]],
    ['Heading', {}, ['header', 3]], ['Heading', { header: 3 }, ['header', false]], ['Heading', { header: 1 }, ['header', 3]],
    ['Bulleted list', {}, ['list', 'bullet']], ['Bulleted list', { list: 'bullet' }, ['list', false]], ['Bulleted list', { list: 'ordered' }, ['list', 'bullet']],
    ['Numbered list', {}, ['list', 'ordered']], ['Numbered list', { list: 'ordered' }, ['list', false]],
    ['Quote', {}, ['blockquote', true]], ['Quote', { blockquote: true }, ['blockquote', false]],
    ['Inline code', {}, ['code', true]], ['Inline code', { code: true }, ['code', false]],
    ['Code block', {}, ['code-block', true]], ['Code block', { 'code-block': true }, ['code-block', false]],
  ];
  for (const [label, formats, [name, value]] of cases) {
    const { q, wrap } = makeEditor('<p>x</p>');
    q.formats = formats;
    const b = button(wrap, label);
    assert.ok(fire(b, 'mousedown').defaultPrevented, 'keeps the selection');
    fire(b, 'click');
    assert.ok(q.calls.some((c) => c[0] === 'getSelection' && c[1]), 'focuses the editor first');
    assert.deepStrictEqual(q.calls.filter((c) => c[0] === 'format'), [['format', name, value, 'user']], `${label} with ${JSON.stringify(formats)}`);
  }
});

test('Quill editor: Inline code and Code block are separate buttons, next to each other', () => {
  const { wrap } = makeEditor('');
  const labels = wrap.querySelectorAll('button.rt-btn').map((b) => b.getAttribute('aria-label'));
  assert.strictEqual(labels.indexOf('Code block'), labels.indexOf('Inline code') + 1);
  assert.ok(!labels.includes('Code'));
  assert.strictEqual(button(wrap, 'Code block').getAttribute('aria-pressed'), 'false');
});

test('Quill editor: Clear formatting removes all formats in the selection', () => {
  const { q, wrap } = makeEditor('<p>x</p>');
  q.range = { index: 2, length: 4 };
  fire(button(wrap, 'Clear formatting'), 'click');
  assert.deepStrictEqual(q.calls.filter((c) => c[0] === 'removeFormat'), [['removeFormat', 2, 4, 'user']]);
});

test('Quill editor: aria-pressed and the link button follow the formatting at the caret', () => {
  const { q, wrap } = makeEditor('<p>x</p>');
  const link = button(wrap, 'Link (Ctrl+K)');
  assert.strictEqual(link.getAttribute('aria-pressed'), null, 'link shows state with a class, not aria-pressed');
  q.formats = { bold: true, underline: true, header: 3, list: 'bullet', 'code-block': true, link: 'https://x.com' };
  q.emit('selection-change', { index: 1, length: 0 }, null, 'user');
  assert.deepStrictEqual(pressed(wrap), {
    'Bold (Ctrl+B)': 'true', 'Italic (Ctrl+I)': 'false', 'Underline (Ctrl+U)': 'true', Strikethrough: 'false', Heading: 'true',
    'Bulleted list': 'true', 'Numbered list': 'false', Quote: 'false', 'Inline code': 'false', 'Code block': 'true',
  });
  assert.ok(link.classList.contains('on'));

  q.formats = { list: 'ordered', blockquote: true, code: true, strike: true, italic: true };
  q.emit('text-change', {}, {}, 'user');
  assert.deepStrictEqual(pressed(wrap), {
    'Bold (Ctrl+B)': 'false', 'Italic (Ctrl+I)': 'true', 'Underline (Ctrl+U)': 'false', Strikethrough: 'true', Heading: 'false',
    'Bulleted list': 'false', 'Numbered list': 'true', Quote: 'true', 'Inline code': 'true', 'Code block': 'false',
  });
  assert.ok(!link.classList.contains('on'));

  // Leaving the editor (no selection) keeps the last state.
  q.formats = {};
  q.emit('selection-change', null, { index: 1, length: 0 }, 'user');
  assert.strictEqual(button(wrap, 'Numbered list').getAttribute('aria-pressed'), 'true');
});

test('Quill editor: Ctrl+K is bound to the link dialog; B/I/U are left to Quill', async () => {
  const asked = [];
  const { q } = makeEditor('<p>x</p>', { askLink: async (cur) => { asked.push(cur); return null; } });
  const { bindings } = q.options.modules.keyboard;
  assert.strictEqual(bindings.link.key, 'k');
  assert.strictEqual(bindings.link.shortKey, true);
  assert.strictEqual(bindings.link.handler(), false, 'the key press is handled');
  await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(asked, ['']);
  assert.ok(!('bold' in bindings) && !('italic' in bindings) && !('underline' in bindings), 'Quill\'s own Ctrl+B/I/U bindings stay');
});

async function linkWith(answer, { formats = {}, range = { index: 0, length: 0 }, blot = null, viaKey = false } = {}) {
  const asked = [];
  const env = makeEditor('<p>x</p>', { askLink: async (cur) => { asked.push(cur); return answer; } });
  env.q.formats = formats;
  env.q.range = range;
  env.q.linkBlot = blot;
  if (viaKey) env.q.options.modules.keyboard.bindings.link.handler();
  else fire(button(env.wrap, 'Link (Ctrl+K)'), 'click');
  await new Promise((r) => setImmediate(r));
  const edits = env.q.calls.filter((c) => ['format', 'formatText', 'insertText'].includes(c[0]));
  return { asked, edits, q: env.q };
}

test('Quill editor: the link button and Ctrl+K link the selection, with https:// / mailto: added', async () => {
  for (const viaKey of [false, true]) {
    let r = await linkWith('example.com/a', { range: { index: 2, length: 5 }, viaKey });
    assert.deepStrictEqual(r.asked, ['']);
    assert.deepStrictEqual(r.edits, [['formatText', 2, 5, 'link', 'https://example.com/a', 'user']]);
    r = await linkWith('  me@example.com ', { range: { index: 1, length: 3 }, viaKey });
    assert.deepStrictEqual(r.edits, [['formatText', 1, 3, 'link', 'mailto:me@example.com', 'user']]);
    r = await linkWith('http://x.org', { range: { index: 1, length: 3 }, viaKey });
    assert.deepStrictEqual(r.edits, [['formatText', 1, 3, 'link', 'http://x.org', 'user']]);
  }
});

test('Quill editor: with no selection the address is inserted as linked text', async () => {
  const { edits, q } = await linkWith('www.example.com', { range: { index: 4, length: 0 } });
  assert.deepStrictEqual(edits, [['insertText', 4, 'www.example.com', 'link', 'https://www.example.com', 'user']]);
  assert.deepStrictEqual(q.calls.filter((c) => c[0] === 'setSelection').at(-1), ['setSelection', 19, 0, 'silent'], 'caret after the new link');
});

test('Quill editor: editing a link at the caret covers the whole link; an empty answer removes it', async () => {
  const blot = [{ length: () => 8 }, 3];
  let r = await linkWith('https://new.example', { formats: { link: 'https://old.example' }, range: { index: 10, length: 0 }, blot });
  assert.deepStrictEqual(r.asked, ['https://old.example']);
  assert.ok(r.q.calls.some((c) => c[0] === 'descendant' && c[1] === 'formats/link' && c[2] === 10));
  assert.deepStrictEqual(r.edits, [['formatText', 7, 8, 'link', 'https://new.example', 'user']]);
  r = await linkWith('  ', { formats: { link: 'https://old.example' }, range: { index: 10, length: 0 }, blot });
  assert.deepStrictEqual(r.edits, [['formatText', 7, 8, 'link', false, 'user']]);
});

test('Quill editor: cancelled or unsafe link answers change nothing', async () => {
  for (const answer of [null, 'javascript:alert(1)', 'ftp://x.org', 'data:text/html,x', '']) {
    const { edits } = await linkWith(answer, { range: { index: 1, length: 2 } });
    assert.deepStrictEqual(edits, [], `answer ${answer}`);
  }
});

test('Quill editor: Tab / Shift+Tab indent and outdent a list item wherever the caret is', () => {
  const { q } = makeEditor('<ul><li>a</li></ul>');
  const { indent, outdent } = q.options.modules.keyboard.bindings;
  assert.strictEqual(indent.key, 'Tab');
  assert.strictEqual(outdent.key, 'Tab');
  assert.strictEqual(outdent.shiftKey, true);
  assert.deepStrictEqual([...indent.format], ['blockquote', 'indent', 'list'], 'same shape as Quill\'s default, so it replaces it');
  const mid = { collapsed: true, offset: 3, format: { list: 'bullet' } };
  assert.strictEqual(indent.handler({}, mid), false);
  assert.strictEqual(outdent.handler({}, mid), false);
  assert.deepStrictEqual(q.calls.filter((c) => c[0] === 'format'), [['format', 'indent', '+1', 'user'], ['format', 'indent', '-1', 'user']]);
  // Outside a list, a Tab in the middle of a line is left to Quill (inserts a tab).
  assert.strictEqual(indent.handler({}, { collapsed: true, offset: 3, format: { blockquote: true } }), true);
  assert.strictEqual(q.calls.filter((c) => c[0] === 'format').length, 2);
});

test('Quill editor: pasted or dropped files are ignored (no images in notes)', () => {
  const { q } = makeEditor('');
  assert.strictEqual(typeof q.options.modules.uploader.handler, 'function');
  assert.strictEqual(q.options.modules.uploader.handler(), undefined);
});

test('Quill editor: the placeholder shows while Quill reports the editor blank', () => {
  let { q, area } = makeEditor('', { placeholder: 'Paste or write anything…' });
  assert.strictEqual(area.dataset.placeholder, 'Paste or write anything…');
  assert.ok(area.classList.contains('is-empty'));
  area.classList.remove('ql-blank');
  q.emit('text-change', {}, {}, 'user');
  assert.ok(!area.classList.contains('is-empty'));
  area.classList.add('ql-blank');
  q.emit('text-change', {}, {}, 'user');
  assert.ok(area.classList.contains('is-empty'));
  ({ area } = makeEditor('<p>text</p>'));
  assert.ok(!area.classList.contains('is-empty'));
  assert.strictEqual(area.dataset.placeholder, 'Write a note…');
});

test('Quill editor: focus() focuses Quill', () => {
  const { q, ed } = makeEditor('');
  ed.focus();
  assert.deepStrictEqual(q.calls.at(-1), ['focus']);
});

test('richtext.js no longer uses execCommand or hand-made zero-width-space code', () => {
  assert.ok(!/execCommand|queryCommandState|formatBlock/.test(RICH));
  assert.ok(!/ZW =|'\\u200b';/.test(RICH));
});

// ---------- Bundled Quill files ----------
const PUBLIC = path.join(ROOT, 'public');
const INDEX = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');

test('Quill 2 is bundled at the top level of public/ with its licence', () => {
  for (const f of ['quill.js', 'quill.core.css', 'QUILL-LICENSE.txt', 'quill.js.LICENSE.txt']) {
    assert.ok(fs.statSync(path.join(PUBLIC, f)).isFile(), `public/${f}`);
  }
  const js = fs.readFileSync(path.join(PUBLIC, 'quill.js'), 'utf8');
  assert.match(js, /For license information please see quill\.js\.LICENSE\.txt/);
  assert.match(fs.readFileSync(path.join(PUBLIC, 'quill.js.LICENSE.txt'), 'utf8'), /Quill Editor v2\.0\.(\d+)/);
  assert.match(fs.readFileSync(path.join(PUBLIC, 'quill.core.css'), 'utf8'), /Quill Editor v2\.0\.3/);
  assert.match(fs.readFileSync(path.join(PUBLIC, 'QUILL-LICENSE.txt'), 'utf8'), /Redistribution and use in source and binary forms/);
  // No theme CSS (snow/bubble): the app's own toolbar and styles are used.
  assert.ok(!fs.existsSync(path.join(PUBLIC, 'quill.snow.css')) && !fs.existsSync(path.join(PUBLIC, 'quill.bubble.css')));
});

test('index.html loads Quill before richtext.js, and its CSS before styles.css', () => {
  const at = (s) => { const i = INDEX.indexOf(s); assert.ok(i !== -1, s); return i; };
  assert.ok(at('<script src="quill.js"></script>') < at('<script src="richtext.js"></script>'));
  assert.ok(at('<script src="richtext.js"></script>') < at('<script src="app.js"></script>'));
  assert.ok(at('<link rel="stylesheet" href="quill.core.css" />') < at('<link rel="stylesheet" href="styles.css" />'));
  assert.ok(!/https?:\/\//.test(INDEX.replace(/xmlns="[^"]*"/g, '')), 'no CDN or other network resources');
});

test('the Content-Security-Policy is unchanged (no inline scripts or styles, no other origins)', () => {
  const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.ok(server.includes(`'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'"`));
});

test('no npm dependencies; release zips include the Quill files', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.deepStrictEqual(Object.keys(pkg.dependencies || {}), []);
  const { collectFiles } = require('../scripts/release.js');
  const names = collectFiles(ROOT).map((f) => f.name);
  for (const f of ['public/quill.js', 'public/quill.core.css', 'public/QUILL-LICENSE.txt']) assert.ok(names.includes(f), f);
});

test('CSS: Quill\'s core styles are overridden to keep the editor\'s look', () => {
  assert.match(CSS, /\.rt \.ql-container \{[^}]*font: inherit;/);
  assert.match(CSS, /\.rt-area\.ql-editor \{[^}]*padding: 9px 11px;[^}]*line-height: 1\.55;/);
  assert.match(CSS, /\.rt-area \.ql-code-block-container \{[^}]*font-family: var\(--mono\);[^}]*white-space: pre-wrap;/);
  assert.match(CSS, /\.rt-area\.ql-editor li\.ql-indent-1 \{/);
  // The notepad size rule and the hidden-value blur still target the editable element, and come later.
  assert.ok(CSS.indexOf('.notepad-editor .rt-area {') > CSS.indexOf('.rt-area.ql-editor {'));
  assert.match(CSS, /\.ed-row\.is-hidden [^{]*\.rt-area \{ color: transparent;/);
  assert.match(CSS, /\.rt-area\.is-empty::before \{ content: attr\(data-placeholder\);/);
});

test('README describes the Quill editor, quote and code block, and credits Quill\'s licence', () => {
  assert.match(README, /inline code, code block and links/);
  assert.match(README, /\*\*Quote\*\* and \*\*Code block\*\* work on whole lines/);
  assert.match(README, /BSD 3-Clause/);
  assert.match(README, /note editor library is bundled/);
});

// ---------- Key/Value and Text values ----------
const kv = (key, value, extra = {}) => ({ type: 'kv', key, value, ...extra });
const text = (t, extra = {}) => ({ type: 'text', text: t, ...extra });

test('Key/Value: web addresses in the value become links with the icon', () => {
  const { renderValues, opened } = load();
  const root = renderValues([kv('Site', 'see https://example.com/a. or www.test.org')]);
  const val = root.querySelector('.kv-val');
  const links = val.querySelectorAll('a');
  assert.deepStrictEqual(links.map((a) => a.getAttribute('href')), ['https://example.com/a', 'https://www.test.org']);
  for (const a of links) {
    assert.strictEqual(a.getAttribute('target'), '_blank');
    assert.strictEqual(a.getAttribute('rel'), 'noopener noreferrer');
    assert.strictEqual(a.getAttribute('title'), a.getAttribute('href'));
    assert.strictEqual(a.parentNode.className, 'link-wrap');
    assert.ok(a.parentNode.children[1].classList.contains('open-link-btn'));
  }
  assert.strictEqual(links[1].textContent, 'www.test.org', 'shown as written');
  assert.strictEqual(val.querySelector('span').textContent, 'see https://example.com/a. or www.test.org');

  fire(val.querySelectorAll('.open-link-btn')[1], 'click');
  assert.deepStrictEqual(opened, [OPEN_ARGS('https://www.test.org')]);
});

test('Key/Value: keys are never linked', () => {
  const { renderValues } = load();
  const root = renderValues([kv('https://key.com', 'v')]);
  assert.strictEqual(root.querySelector('.kv-key').querySelectorAll('a').length, 0);
  assert.strictEqual(root.querySelector('.kv-key').querySelectorAll('.open-link-btn').length, 0);
});

test('Text values: web addresses become links with the icon', () => {
  const { renderValues, opened } = load();
  const root = renderValues([text('Line one\n(https://example.com) end')]);
  const a = root.querySelector('.text-val').querySelector('a');
  assert.strictEqual(a.getAttribute('href'), 'https://example.com');
  assert.strictEqual(a.textContent, 'https://example.com');
  fire(root.querySelector('.text-val').querySelector('.open-link-btn'), 'click');
  assert.deepStrictEqual(opened, [OPEN_ARGS('https://example.com')]);
});

test('values with no web address render as before (no links, no icons)', () => {
  const { renderValues } = load();
  const root = renderValues([kv('k', 'foo.bar javascript:alert(1) ftp://x'), text('plain text')]);
  assert.strictEqual(root.querySelectorAll('a').length, 0);
  assert.strictEqual(root.querySelectorAll('.open-link-btn').length, 0);
});

test('search highlighting works inside and outside detected links; the full URL still opens', () => {
  const { renderValues } = load();
  const root = renderValues([kv('k', 'docs at https://docs.example.com/guide')], 'docs');
  const span = root.querySelector('.kv-val').querySelector('span');
  const marks = span.querySelectorAll('mark');
  assert.strictEqual(marks.length, 2);
  assert.strictEqual(marks[0].parentNode, span, 'match outside the link');
  assert.strictEqual(marks[1].parentNode.tagName, 'A', 'match inside the link');
  assert.strictEqual(span.querySelector('a').getAttribute('href'), 'https://docs.example.com/guide');
  assert.strictEqual(span.textContent, 'docs at https://docs.example.com/guide');
});

// While concealed, nothing may expose the URL: no href (hover status bar, middle-click,
// "Copy link address"), no title tooltip, no icon.
const assertNoLeak = (secret, url) => {
  assert.strictEqual(secret.querySelectorAll('a').length, 0, 'no link while concealed');
  assert.strictEqual(secret.querySelectorAll('.open-link-btn').length, 0, 'no icon while concealed');
  const all = [];
  const walk = (n) => { all.push(n); for (const c of n.children) walk(c); };
  walk(secret);
  for (const el of all) {
    for (const attr of ['href', 'title', 'data-href']) {
      const val = el.getAttribute(attr);
      assert.ok(!(val && val.includes(url)), `${el.tagName} ${attr} must not contain the URL`);
    }
  }
};

for (const [name, value] of [['Key/Value', kv('Secret URL', 'token https://secret.example.com/token', { hidden: true })],
  ['Text', text('token https://secret.example.com/token', { hidden: true })]]) {
  test(`hidden ${name} values: plain text while concealed, links only after reveal`, () => {
    const { renderValues, opened } = load();
    const root = renderValues([value], 'token');
    const secret = root.querySelector('.secret');
    const url = 'https://secret.example.com/token';
    assert.ok(secret.classList.contains('concealed'));
    assertNoLeak(secret, url);
    assert.strictEqual(secret.textContent, 'token https://secret.example.com/token');
    assert.ok(secret.querySelectorAll('mark').length > 0, 'search highlighting still applies while concealed');

    // Clicking the blurred value reveals it; nothing opens.
    fire(secret, 'click');
    assert.ok(!secret.classList.contains('concealed'), 'click revealed the value');
    assert.deepStrictEqual(opened, []);
    const a = secret.querySelector('a');
    assert.strictEqual(a.getAttribute('href'), url);
    assert.strictEqual(a.getAttribute('title'), url);
    assert.ok(!fire(a, 'click').defaultPrevented, 'revealed link is left alone');
    fire(secret.querySelector('.open-link-btn'), 'click');
    assert.deepStrictEqual(opened, [OPEN_ARGS(url)]);

    // Hiding again removes the link.
    fire(root.querySelector('.reveal-btn'), 'click');
    assert.ok(secret.classList.contains('concealed'));
    assertNoLeak(secret, url);
    assert.strictEqual(secret.textContent, 'token https://secret.example.com/token');
  });
}

test('history viewer (withCopy=false): no links and no icons', () => {
  const { renderValues } = load();
  const root = renderValues([kv('k', 'https://a.com'), text('www.b.com')], '', false);
  assert.strictEqual(root.querySelectorAll('a').length, 0);
  assert.strictEqual(root.querySelectorAll('.open-link-btn').length, 0);
  assert.strictEqual(root.querySelector('.kv-val').textContent, 'https://a.com');
});

test('copy buttons still copy the original plain text', async () => {
  const { renderValues, clipboard, opened } = load();
  const root = renderValues([kv('k', 'see https://a.com.'), text('(www.b.com)')]);
  const btns = root.querySelectorAll('.copy-btn');
  assert.deepStrictEqual(btns.map((b) => b.title), ['Copy key', 'Copy value', 'Copy text']);
  for (const b of btns) fire(b, 'click');
  await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(clipboard, ['k', 'see https://a.com.', '(www.b.com)']);
  assert.deepStrictEqual(opened, []);
});

// ---------- Styles and docs ----------
test('CSS: icon hidden until hover/focus, always visible without hover, hidden while concealed', () => {
  assert.match(CSS, /\.open-link-btn \{[^}]*opacity: 0;/);
  assert.match(CSS, /\.link-wrap:hover \.open-link-btn, \.open-link-btn:focus-visible \{ opacity: 1; \}/);
  assert.match(CSS, /\.concealed \.open-link-btn[^{]*\{[^}]*visibility: hidden;/);
  assert.match(CSS, /@media \(hover: none\) \{ \.open-link-btn \{ opacity: 1; \} \}/);
  const start = CSS.indexOf('@media (max-width: 760px) {');
  const block = CSS.slice(start, CSS.indexOf('\n}', start));
  assert.match(block, /\.open-link-btn[^{]*\{[^}]*opacity: 1;/);
});

test('CSS: the editor button floats inside the positioned editor wrapper', () => {
  assert.match(CSS, /\.rt \{ position: relative; \}/);
  assert.match(CSS, /\.rt-open-link \{[^}]*position: absolute;[^}]*display: none;/);
  assert.match(CSS, /\.rt-open-link\.on \{ display: inline-flex; \}/);
});

test('README describes opening links in a new tab', () => {
  assert.match(README, /Open links in a new tab/);
});
