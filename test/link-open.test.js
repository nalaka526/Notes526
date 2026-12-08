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
    execCommand: () => true,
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
  context.window = {
    open: (...args) => { opened.push(args); },
    getSelection: () => ({ rangeCount: 0 }),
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
  return { RichText: context.RichText, renderValues, opened, runTimers, clipboard };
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
function makeEditor(html) {
  const env = load();
  const changes = [];
  const ed = env.RichText.editor({ html, onChange: (h) => changes.push(h) });
  const wrap = ed.el;
  const area = wrap.querySelector('.rt-area');
  const btn = wrap.querySelector('.rt-open-link');
  return { ...env, wrap, area, btn, changes };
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
  const { RichText, area, changes } = makeEditor(NOTE);
  const before = RichText.sanitize(area.innerHTML);
  fire(area.querySelector('a'), 'mouseover');
  fire(area, 'input', { bubbles: false });
  assert.strictEqual(changes.at(-1), before);
  assert.ok(!/button|open-link/i.test(before));
  assert.strictEqual(RichText.toText(before), 'See the link and mail');
});

test('sanitize drops <button>, so the icon could never be saved into a note', () => {
  const { RichText } = load();
  const clean = RichText.sanitize('<p>a <button class="icon-btn open-link-btn" data-href="https://x.com"><svg><path d="M0 0"/></svg></button>b</p>');
  assert.strictEqual(clean, '<p>a b</p>');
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
