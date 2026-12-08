// Tests for colour themes in Settings › Appearance (issue #9).
// public/app.js is a browser script, so its Theme section runs here in a vm context against a
// small fake DOM and a fake localStorage.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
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
// CSSOM style declaration (allowed by the CSP, unlike an inline style attribute).
class Style {
  constructor() { this.props = {}; }
  setProperty(k, v) { this.props[k] = String(v); }
  getPropertyValue(k) { return this.props[k] || ''; }
}
class Element extends Node {
  constructor(tag) { super(); this.nodeType = 1; this.tagName = tag.toUpperCase(); this.attrs = {}; this.dataset = {}; this.listeners = {}; this.style = new Style(); }
  get className() { return this.attrs.class || ''; }
  set className(v) { this.attrs.class = String(v); }
  get classList() { return { contains: (n) => this.className.split(/\s+/).includes(n) }; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  click() { for (const fn of this.listeners.click || []) fn({ type: 'click', target: this }); }
  // Only used by icon(): one SVG element whose markup is kept as-is.
  set innerHTML(html) { this.content = new Node(); const svg = new Element('svg'); svg.html = html; this.content.appendChild(svg); }
}

function load({ stored = {}, systemDark = false } = {}) {
  const store = { ...stored };
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
  };
  const documentElement = new Element('html');
  const elements = { 'theme-toggle': new Element('button') };
  const document = { documentElement, createElement: (t) => new Element(t) };
  const context = {
    Node, document, localStorage,
    window: { matchMedia: () => ({ matches: systemDark, addEventListener() {} }) },
  };
  vm.createContext(context);
  vm.runInContext([
    "'use strict';",
    extractBlock('const ICONS = {') + ';',
    extractLine('const icon = (name) =>'),
    extractLine('const setIcon = (el, name) =>'),
    extractBlock('function h(tag, props = {}, ...children) {'),
    'const $ = (id) => ELEMENTS[id];',
    extractSection('// ---------- Theme ----------', '// ---------- Auth ----------'),
    'this.api = { ACCENTS, currentAccent, applyAccent, accentPicker, applyTheme, currentTheme };',
  ].join('\n'), Object.assign(context, { ELEMENTS: elements }));
  return { ...context.api, store, root: documentElement, toggle: elements['theme-toggle'] };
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
function extractSection(from, to) {
  const start = APP.indexOf(from);
  const end = APP.indexOf(to, start);
  assert.ok(start !== -1 && end !== -1, `section not found in app.js: ${from}`);
  return APP.slice(start, end);
}

const IDS = ['green', 'blue', 'purple', 'rose', 'orange', 'teal'];
const LABELS = ['Green', 'Blue', 'Purple', 'Rose', 'Orange', 'Teal'];

// ---------- Settings › Appearance swatches ----------
test('ACCENTS lists the six themes, Green first', () => {
  const { ACCENTS } = load();
  // Arrays made inside the vm context belong to another realm; copy them before deepStrictEqual.
  assert.deepStrictEqual(Array.from(ACCENTS, (a) => a.id), IDS);
  assert.deepStrictEqual(Array.from(ACCENTS, (a) => a.label), LABELS);
  for (const a of ACCENTS) assert.match(a.color, /^#[0-9a-f]{6}$/);
});

test('picker: a radiogroup "Colour theme" with one labelled radio button per theme', () => {
  const { accentPicker, ACCENTS } = load();
  const group = accentPicker();
  assert.strictEqual(group.getAttribute('role'), 'radiogroup');
  assert.strictEqual(group.getAttribute('aria-label'), 'Colour theme');
  assert.ok(group.classList.contains('accent-swatches'));
  const btns = group.children;
  assert.strictEqual(btns.length, 6);
  btns.forEach((b, i) => {
    assert.strictEqual(b.tagName, 'BUTTON');
    assert.strictEqual(b.getAttribute('type'), 'button');
    assert.strictEqual(b.getAttribute('role'), 'radio');
    assert.strictEqual(b.getAttribute('title'), LABELS[i]);
    assert.strictEqual(b.getAttribute('aria-label'), LABELS[i]);
    assert.strictEqual(b.style.getPropertyValue('--swatch'), ACCENTS[i].color);
    // No inline style attribute: the CSP (style-src 'self') would block it.
    assert.strictEqual(b.getAttribute('style'), null);
  });
});

test('picker: the swatch colour is set through CSSOM, never an inline style attribute (CSP)', () => {
  assert.ok(!/style:\s*`--swatch/.test(APP), 'no style prop passed to h()');
  assert.match(extractBlock('function accentPicker() {'), /\.style\.setProperty\('--swatch', a\.color\)/);
});

test('Settings › Appearance shows the Colour heading and picker after the Theme buttons', () => {
  const body = extractBlock('function openSettings() {');
  const appearance = body.slice(body.indexOf("{ id: 'appearance'"), body.indexOf("{ id: 'security'"));
  assert.match(appearance, /seg,\s*h\('h4', \{ class: 'settings-gap' \}, 'Colour'\),\s*h\('p', \{ class: 'tiny' \}, [^)]*\),\s*accentPicker\(\)\]/);
});

const selected = (group) => group.children.filter((b) => b.getAttribute('aria-checked') === 'true').map((b) => b.getAttribute('title'));

test('default: no saved choice selects Green and sets data-accent="green"', () => {
  const env = load();
  assert.strictEqual(env.currentAccent(), 'green');
  env.applyAccent();
  assert.strictEqual(env.root.dataset.accent, 'green');
  const group = env.accentPicker();
  assert.deepStrictEqual(selected(group), ['Green']);
  assert.ok(group.children[0].classList.contains('on'));
  assert.strictEqual(group.children.filter((b) => b.classList.contains('on')).length, 1);
  assert.strictEqual(group.children[0].children.length, 1, 'check mark on the selected swatch');
  assert.strictEqual(group.children[1].children.length, 0);
});

test('clicking a swatch saves it, applies it at once and selects only that swatch', () => {
  const env = load();
  env.applyAccent();
  const group = env.accentPicker();
  group.children[1].click();
  assert.strictEqual(env.store.accent, 'blue');
  assert.strictEqual(env.root.dataset.accent, 'blue');
  assert.deepStrictEqual(selected(group), ['Blue']);
  assert.deepStrictEqual(group.children.filter((b) => b.classList.contains('on')).map((b) => b.getAttribute('title')), ['Blue']);
  group.children[5].click();
  assert.strictEqual(env.store.accent, 'teal');
  assert.strictEqual(env.root.dataset.accent, 'teal');
  assert.deepStrictEqual(selected(group), ['Teal']);
});

test('a saved theme is applied at startup, together with applyTheme()', () => {
  for (const id of IDS) {
    const env = load({ stored: { accent: id } });
    env.applyAccent();
    assert.strictEqual(env.root.dataset.accent, id);
    assert.deepStrictEqual(selected(env.accentPicker()), [LABELS[IDS.indexOf(id)]]);
  }
  const boot = APP.slice(APP.indexOf('// ---------- Boot ----------'));
  assert.match(boot, /^\/\/ ---------- Boot ----------\r?\n\s*applyTheme\(\);\r?\n\s*applyAccent\(\);/, 'applied right next to applyTheme, before the unlock screen is shown');
});

test('unknown or tampered values fall back to Green and are never written to the DOM', () => {
  for (const bad of ['hotpink', '"><x', '', 'GREEN', 'blue ', 'constructor', '__proto__']) {
    const env = load({ stored: { accent: bad } });
    assert.strictEqual(env.currentAccent(), 'green', `fallback for ${JSON.stringify(bad)}`);
    env.applyAccent();
    assert.strictEqual(env.root.dataset.accent, 'green');
    assert.deepStrictEqual(selected(env.accentPicker()), ['Green']);
  }
});

test('colour theme and light/dark mode are independent', () => {
  const env = load({ stored: { accent: 'purple', theme: 'light' } });
  env.applyTheme(); env.applyAccent();
  assert.strictEqual(env.root.dataset.theme, 'light');
  assert.strictEqual(env.root.dataset.accent, 'purple');

  // The header toggle only switches light/dark.
  env.toggle.click();
  assert.strictEqual(env.store.theme, 'dark');
  assert.strictEqual(env.root.dataset.theme, 'dark');
  assert.strictEqual(env.store.accent, 'purple');
  assert.strictEqual(env.root.dataset.accent, 'purple');

  // Picking System/Light/Dark (what the Theme buttons do) keeps the colour.
  env.store.theme = 'system';
  env.applyTheme();
  assert.strictEqual(env.root.dataset.accent, 'purple');

  // Picking a colour keeps the light/dark choice.
  env.store.theme = 'dark';
  env.applyTheme();
  env.accentPicker().children[3].click();
  assert.strictEqual(env.store.theme, 'dark');
  assert.strictEqual(env.root.dataset.theme, 'dark');
  assert.strictEqual(env.root.dataset.accent, 'rose');
});

// ---------- Styles ----------
const VARS = ['--accent', '--accent-2', '--accent-soft', '--accent-text'];
function rule(selector) {
  const at = CSS.indexOf(selector + ' {');
  assert.ok(at !== -1, `missing CSS rule ${selector}`);
  const body = CSS.slice(CSS.indexOf('{', at) + 1, CSS.indexOf('}', at));
  const out = {};
  for (const m of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}
const lightVars = (id) => ({ ...rule(':root'), ...(id === 'green' ? {} : rule(`:root[data-accent="${id}"]`)) });
const darkVars = (id) => ({ ...lightVars(id), ...rule(':root[data-theme="dark"]'), ...(id === 'green' ? {} : rule(`:root[data-theme="dark"][data-accent="${id}"]`)) });

test('CSS: every non-default theme has a light rule and a compound dark rule setting all accent variables', () => {
  for (const id of IDS.slice(1)) {
    const light = rule(`:root[data-accent="${id}"]`);
    const dark = rule(`:root[data-theme="dark"][data-accent="${id}"]`);
    for (const v of VARS) {
      assert.match(light[v] || '', /^#[0-9a-f]{6}$/, `${id} light ${v}`);
      assert.match(dark[v] || '', /^#[0-9a-f]{6}$/, `${id} dark ${v}`);
    }
    assert.match(light['--accent-grad'] || '', /^#[0-9a-f]{6}$/, `${id} --accent-grad`);
  }
  // The dark accent rules come after the plain dark block.
  assert.ok(CSS.indexOf(':root[data-theme="dark"][data-accent=') > CSS.indexOf(':root[data-theme="dark"] {'));
  assert.ok(!CSS.includes(':root[data-accent="green"]'), 'green uses the default values');
});

test('CSS: Green keeps today\'s colours', () => {
  assert.deepStrictEqual(VARS.map((v) => lightVars('green')[v]), ['#34a865', '#2a9356', '#e0f4e7', '#1f7a45']);
  assert.deepStrictEqual(VARS.map((v) => darkVars('green')[v]), ['#5fd08c', '#7adca0', '#1c3a27', '#8fe6b1']);
  assert.strictEqual(lightVars('green')['--accent-grad'], '#8fd694');
});

test('CSS: swatch colours in app.js match each theme\'s light --accent', () => {
  const { ACCENTS } = load();
  for (const a of ACCENTS) assert.strictEqual(lightVars(a.id)['--accent'], a.color, a.id);
});

test('CSS: no hard-coded accent colours left; gradients and the primary-button shadow follow the theme', () => {
  assert.strictEqual((CSS.match(/#8fd694/g) || []).length, 1, 'only the --accent-grad default');
  assert.ok(!CSS.includes('rgba(30,130,70'));
  assert.strictEqual((CSS.match(/linear-gradient\(135deg, var\(--accent\), var\(--accent-grad\)\)/g) || []).length, 3);
  assert.match(CSS, /\.btn-primary \{[^}]*box-shadow: 0 1px 2px color-mix\(in oklab, var\(--accent\) 25%, transparent\);/);
});

const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('CSS: new themes meet WCAG AA (4.5:1) for button text and accent text, light and dark', () => {
  // Green is excluded: it must stay exactly as it is today (see the PR notes).
  for (const id of IDS.slice(1)) {
    for (const [mode, vars] of [['light', lightVars(id)], ['dark', darkVars(id)]]) {
      for (const bg of ['--accent', '--accent-2']) {
        const r = contrast('#ffffff', vars[bg]);
        assert.ok(r >= 4.5, `${id} ${mode}: white on ${bg} is ${r.toFixed(2)}`);
      }
      const r = contrast(vars['--accent-text'], vars['--accent-soft']);
      assert.ok(r >= 4.5, `${id} ${mode}: --accent-text on --accent-soft is ${r.toFixed(2)}`);
    }
  }
});

test('CSS: swatch styles, selected ring and keyboard focus outline', () => {
  assert.match(CSS, /\.accent-swatches \{[^}]*display: flex;/);
  assert.match(CSS, /\.accent-swatch \{[^}]*background: var\(--swatch\);/);
  assert.match(CSS, /\.accent-swatch\.on \{[^}]*box-shadow:[^}]*var\(--swatch\)/);
  assert.match(CSS, /\.accent-swatch:focus-visible \{[^}]*outline:/);
});

test('README describes colour themes', () => {
  assert.match(README, /\*\*Colour themes:\*\* in \*\*Settings › Appearance\*\*/);
});
