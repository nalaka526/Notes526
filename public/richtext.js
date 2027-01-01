/* Notes526 – rich "Note" values.
 *
 * Notes are stored as a small subset of HTML. Stored HTML is never inserted into the page as-is:
 * it is parsed in an inert document and rebuilt element by element from an allowlist
 * (bold, italic, underline, strike, heading, paragraph, lists, quote, code, links).
 * Everything else — scripts, styles, attributes, images, event handlers — is dropped.
 */
(function () {
  'use strict';

  const BLOCK = { P: 'p', DIV: 'p', H1: 'h3', H2: 'h3', H3: 'h3', H4: 'h3', H5: 'h3', H6: 'h3', UL: 'ul', OL: 'ol', LI: 'li', BLOCKQUOTE: 'blockquote', PRE: 'pre' };
  const INLINE = { B: 'strong', STRONG: 'strong', I: 'em', EM: 'em', U: 'u', S: 's', STRIKE: 's', DEL: 's', CODE: 'code', KBD: 'code', A: 'a', BR: 'br' };
  const DROP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'FRAME', 'OBJECT', 'EMBED', 'NOSCRIPT', 'HEAD', 'TITLE', 'META', 'LINK', 'SVG', 'MATH', 'IMG', 'PICTURE', 'VIDEO', 'AUDIO', 'CANVAS', 'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'FORM']);
  const BLOCKISH = new Set(['p', 'h3', 'ul', 'ol', 'li', 'blockquote', 'pre']);
  const MAX_LEN = 200000;

  function safeHref(raw) {
    const href = String(raw || '').trim();
    return /^(https?:\/\/|mailto:)[^\s"<>]+$/i.test(href) ? href : null;
  }

  /** The href if it is a safe http(s) web link (the only kind that gets an "open" icon), else null. */
  function webHref(raw) {
    const href = safeHref(raw);
    return href && /^https?:\/\//i.test(href) ? href : null;
  }

  const TRAIL = '.,;:!?\'"';
  const PAIRS = { ')': '(', ']': '[', '}': '{' };
  const count = (s, c) => s.split(c).length - 1;
  /**
   * Finds web addresses in plain text: http(s)://… and www.… (opened as https://).
   * Returns [{ start, end, href }] where text.slice(start, end) is the address as written.
   * Trailing punctuation and an unbalanced closing bracket are left out of the link.
   */
  function findUrls(text) {
    const out = [];
    const s = String(text || '');
    const re = /(?:https?:\/\/|www\.)[^\s<>"`]+/gi;
    let m;
    while ((m = re.exec(s))) {
      const start = m.index;
      if (start > 0 && /[\p{L}\p{N}_@.\/:-]/u.test(s[start - 1])) continue; // part of a longer word
      let url = m[0];
      for (;;) {
        const last = url[url.length - 1];
        if (TRAIL.includes(last)) url = url.slice(0, -1);
        else if (PAIRS[last] && count(url, PAIRS[last]) < count(url, last)) url = url.slice(0, -1);
        else break;
      }
      const www = /^www\./i.test(url);
      // Needs a host: "https://" alone or "www.example" (no dot after www.) is not a link.
      if (www ? !/^www\.[^./?#]+\.[^./?#]/i.test(url) : !/^https?:\/\/[^/?#.]/i.test(url)) continue;
      const href = webHref(www ? 'https://' + url : url);
      if (href) out.push({ start, end: start + url.length, href });
    }
    return out;
  }

  function cleanInto(src, out) {
    for (const n of Array.from(src.childNodes)) {
      if (n.nodeType === 3) { const t = n.nodeValue.replace(/\u200b/g, ''); if (t) out.appendChild(document.createTextNode(t)); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.tagName.toUpperCase();
      if (DROP.has(tag)) continue;
      // Pasted content often marks bold/italic with inline styles only.
      let name = BLOCK[tag] || INLINE[tag];
      if (!name && tag === 'SPAN') {
        const st = n.getAttribute('style') || '';
        if (/font-weight\s*:\s*(bold|[6-9]00)/i.test(st)) name = 'strong';
        else if (/font-style\s*:\s*italic/i.test(st)) name = 'em';
      }
      // A paragraph that wraps lists or other blocks would be invalid HTML: keep only its content.
      if (name === 'p' && n.querySelector('p, div, ul, ol, li, h1, h2, h3, h4, h5, h6, blockquote, pre')) name = null;
      if (!name) { cleanInto(n, out); continue; } // unknown wrapper: keep its content
      let href = null;
      if (name === 'a') {
        href = safeHref(n.getAttribute('href'));
        if (!href) { cleanInto(n, out); continue; }
      }
      const el = document.createElement(name);
      if (href) el.setAttribute('href', href);
      if (name !== 'br') cleanInto(n, el);
      out.appendChild(el);
    }
  }

  /** Parse stored HTML into a clean DocumentFragment (safe to insert). */
  function fragment(html) {
    const frag = document.createDocumentFragment();
    if (!html) return frag;
    const doc = new DOMParser().parseFromString(String(html).slice(0, MAX_LEN), 'text/html');
    cleanInto(doc.body, frag);
    return frag;
  }

  function textOf(node) {
    const lines = [];
    let cur = '';
    const breakLine = () => { if (cur.trim()) lines.push(cur.replace(/\s+$/, '')); cur = ''; };
    const walk = (n, depth) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) { cur += (cur.trim() ? c.nodeValue : c.nodeValue.replace(/^\s+/, '')).replace(/\s+/g, ' '); continue; }
        const name = c.nodeName.toLowerCase();
        if (name === 'br') { lines.push(cur.replace(/\s+$/, '')); cur = ''; continue; }
        if (!BLOCKISH.has(name)) { walk(c, depth); continue; }
        breakLine();
        if (name === 'li') {
          const list = c.parentNode;
          cur = '  '.repeat(Math.max(0, depth - 1)) + (list.nodeName === 'OL' ? `${Array.from(list.children).indexOf(c) + 1}. ` : '• ');
        }
        walk(c, name === 'ul' || name === 'ol' ? depth + 1 : depth);
        breakLine();
      }
    };
    walk(node, 0);
    breakLine();
    return lines.join('\n').trim();
  }

  /** Clean HTML string to store. Returns '' when the note has no text. */
  function sanitize(html) {
    const box = document.createElement('div');
    box.appendChild(fragment(html));
    if (!box.textContent.trim()) return '';
    return box.innerHTML;
  }

  const textCache = new Map();
  /** Plain-text version (for search, copy and summaries). */
  function toText(html) {
    if (!html) return '';
    let t = textCache.get(html);
    if (t === undefined) {
      const box = document.createElement('div');
      box.appendChild(fragment(html));
      t = textOf(box);
      if (textCache.size > 500) textCache.clear();
      textCache.set(html, t);
    }
    return t;
  }

  /** Read-only rendering, with search matches highlighted. */
  function render(html, q) {
    const frag = fragment(html);
    for (const a of frag.querySelectorAll('a')) {
      a.target = '_blank'; a.rel = 'noopener noreferrer'; a.title = a.getAttribute('href');
      const href = webHref(a.getAttribute('href'));
      if (!href) continue; // mailto: links get no "open" icon
      const wrap = document.createElement('span');
      wrap.className = 'link-wrap';
      a.replaceWith(wrap);
      wrap.append(a, openIcon(href));
    }
    if (q) {
      const ql = q.toLowerCase();
      const walker = document.createTreeWalker(frag, NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      for (const tn of nodes) {
        const text = tn.nodeValue, lower = text.toLowerCase();
        if (!lower.includes(ql)) continue;
        const out = document.createDocumentFragment();
        let i = 0, j;
        while ((j = lower.indexOf(ql, i)) !== -1) {
          out.append(text.slice(i, j));
          const m = document.createElement('mark'); m.textContent = text.slice(j, j + q.length); out.append(m);
          i = j + q.length;
        }
        out.append(text.slice(i));
        tn.replaceWith(out);
      }
    }
    return frag;
  }

  // ---------- Editor ----------
  const BUTTONS = [
    { cmd: 'bold', label: 'Bold (Ctrl+B)', text: 'B', cls: 'b' },
    { cmd: 'italic', label: 'Italic (Ctrl+I)', text: 'I', cls: 'i' },
    { cmd: 'underline', label: 'Underline (Ctrl+U)', text: 'U', cls: 'u' },
    { cmd: 'strike', label: 'Strikethrough', text: 'S', cls: 's' },
    { sep: true },
    { cmd: 'heading', label: 'Heading', text: 'H' },
    { cmd: 'bullet', label: 'Bulleted list', icon: 'ul' },
    { cmd: 'ordered', label: 'Numbered list', icon: 'ol' },
    { cmd: 'quote', label: 'Quote', icon: 'quote' },
    { cmd: 'code', label: 'Inline code', text: '</>', cls: 'code' },
    { cmd: 'codeBlock', label: 'Code block', icon: 'codeBlock' },
    { cmd: 'link', label: 'Link (Ctrl+K)', icon: 'link' },
    { sep: true },
    { cmd: 'clear', label: 'Clear formatting', icon: 'clear' },
  ];
  const ICONS = {
    ul: '<circle cx="4" cy="6" r="1.3"/><circle cx="4" cy="12" r="1.3"/><circle cx="4" cy="18" r="1.3"/><path d="M9 6h11M9 12h11M9 18h11"/>',
    ol: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 4.5 5.2 4v4M3.6 14.2c.2-.7.8-1 1.4-1 .8 0 1.3.5 1.3 1.1 0 .9-1.3 1.5-2.7 2.7h2.8"/>',
    quote: '<path d="M5 7h5v5H7c0 2 1 3 3 3v2c-3.5 0-5-2.2-5-5V7zM14 7h5v5h-3c0 2 1 3 3 3v2c-3.5 0-5-2.2-5-5V7z"/>',
    codeBlock: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m9.5 9.5-2.5 2.5 2.5 2.5M14.5 9.5l2.5 2.5-2.5 2.5"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
    clear: '<path d="M6 5h12M12 5 9 19M4 20 20 4" />',
    external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
  };
  function svgIcon(name) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    // Static, hard-coded markup only.
    const doc = new DOMParser().parseFromString(`<svg xmlns="${NS}">${ICONS[name]}</svg>`, 'image/svg+xml');
    for (const c of Array.from(doc.documentElement.childNodes)) svg.appendChild(document.importNode(c, true));
    return svg;
  }

  const OPEN_LABEL = 'Open link in new tab';
  /**
   * Small "Open link in new tab" button. The link it opens is read from data-href at click time,
   * so the editor can reuse one button for whichever link is hovered.
   * Inside concealed (blurred) content it does nothing; the click goes on to reveal the value.
   */
  function openIcon(href, extraClass) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'icon-btn open-link-btn' + (extraClass ? ' ' + extraClass : '');
    btn.title = OPEN_LABEL;
    btn.setAttribute('aria-label', OPEN_LABEL);
    btn.dataset.href = href || '';
    btn.appendChild(svgIcon('external'));
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      if (btn.closest('.concealed')) return;
      e.stopPropagation();
      const url = webHref(btn.dataset.href);
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    });
    btn.addEventListener('dblclick', (e) => e.stopPropagation()); // not "edit entry"
    return btn;
  }

  // The formats the editor may create. Everything else (images, colours, fonts, ...) is never
  // produced, and what is saved always goes through sanitize() anyway.
  const FORMATS = ['bold', 'italic', 'underline', 'strike', 'header', 'list', 'indent', 'blockquote', 'code', 'code-block', 'link'];

  /**
   * Turns the editor's HTML (Quill's getSemanticHTML) into the stored format.
   * Quill writes every space as &nbsp;: a single one becomes a normal space again, and in a run
   * only the first does (so double spaces still show). Its code blocks end with a "\n" that
   * would add an empty line on every save.
   */
  function fromEditor(html) {
    return sanitize(String(html || '')
      .replace(/(?:&nbsp;)+/g, (m) => ' ' + ' '.repeat(m.length / 6 - 1))
      .replace(/\n<\/pre>/g, '</pre>'));
  }

  /**
   * Creates a formatting editor (built on Quill, public/quill.js).
   * opts: { html, placeholder, onChange(html), askLink(currentHref) => Promise<string|null> }
   */
  function editor(opts) {
    const wrap = document.createElement('div');
    wrap.className = 'rt';
    const bar = document.createElement('div');
    bar.className = 'rt-bar';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Formatting');
    const holder = document.createElement('div');
    holder.className = 'rt-box';
    const placeholder = opts.placeholder || 'Write a note…';
    const Quill = window.Quill;
    const quill = new Quill(holder, {
      theme: undefined, // no Quill theme: the toolbar and look are this app's own
      formats: FORMATS,
      placeholder,
      modules: {
        toolbar: false,
        uploader: { handler() {} }, // dropped or pasted files are ignored (no images in notes)
        keyboard: {
          bindings: {
            link: { key: 'k', shortKey: true, handler() { run('link'); return false; } },
            // Tab / Shift+Tab indent and outdent a list item wherever the caret is in it
            // (Quill only does it at the start of the line).
            indent: {
              key: 'Tab', format: ['blockquote', 'indent', 'list'],
              handler(range, ctx) {
                if (ctx.collapsed && ctx.offset !== 0 && !ctx.format.list) return true;
                quill.format('indent', '+1', 'user'); return false;
              },
            },
            outdent: {
              key: 'Tab', shiftKey: true, format: ['blockquote', 'indent', 'list'],
              handler(range, ctx) {
                if (ctx.collapsed && ctx.offset !== 0 && !ctx.format.list) return true;
                quill.format('indent', '-1', 'user'); return false;
              },
            },
          },
        },
      },
    });
    const area = quill.root;
    area.classList.add('rt-area');
    area.spellcheck = true;
    area.setAttribute('role', 'textbox');
    area.setAttribute('aria-multiline', 'true');
    area.setAttribute('aria-label', 'Note');
    area.dataset.placeholder = placeholder;
    // Existing notes are converted into the editor silently: opening one never counts as a change.
    quill.setContents(quill.clipboard.convert({ html: sanitize(opts.html) }), 'silent');
    quill.history?.clear();

    const btns = {};
    for (const b of BUTTONS) {
      if (b.sep) { const s = document.createElement('span'); s.className = 'rt-sep'; bar.appendChild(s); continue; }
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'rt-btn' + (b.cls ? ' rt-' + b.cls : '');
      el.title = b.label;
      el.setAttribute('aria-label', b.label);
      if (b.icon) el.appendChild(svgIcon(b.icon)); else el.textContent = b.text;
      if (b.cmd !== 'link' && b.cmd !== 'clear') el.setAttribute('aria-pressed', 'false');
      el.addEventListener('mousedown', (e) => e.preventDefault()); // keep the text selection
      el.addEventListener('click', () => run(b.cmd));
      btns[b.cmd] = el;
      bar.appendChild(el);
    }
    // Floating "open link" button. It lives in the wrapper, never in the editable area,
    // so it can't end up in the saved note.
    const openBtn = openIcon('', 'rt-open-link');
    openBtn.addEventListener('mousedown', (e) => e.preventDefault()); // keep the caret and focus
    wrap.append(bar, holder, openBtn);

    const setEmpty = () => area.classList.toggle('is-empty', area.classList.contains('ql-blank'));

    // Keeps aria-pressed on the buttons (and "on" on the link button) in step with the caret.
    function refresh(range = quill.getSelection()) {
      if (!range) return;
      const f = quill.getFormat(range);
      const set = (k, on) => btns[k]?.setAttribute('aria-pressed', on ? 'true' : 'false');
      for (const k of ['bold', 'italic', 'underline', 'strike', 'code']) set(k, !!f[k]);
      set('heading', !!f.header);
      set('bullet', f.list === 'bullet');
      set('ordered', f.list === 'ordered');
      set('quote', !!f.blockquote);
      set('codeBlock', !!f['code-block']);
      btns.link.classList.toggle('on', !!f.link);
    }

    const TOGGLES = { bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strike', quote: 'blockquote', code: 'code', codeBlock: 'code-block' };

    async function run(cmd) {
      const range = quill.getSelection(true);
      const cur = quill.getFormat(range);
      if (TOGGLES[cmd]) quill.format(TOGGLES[cmd], !cur[TOGGLES[cmd]], 'user');
      else if (cmd === 'heading') quill.format('header', cur.header === 3 ? false : 3, 'user');
      else if (cmd === 'bullet' || cmd === 'ordered') quill.format('list', cur.list === cmd ? false : cmd, 'user');
      else if (cmd === 'clear') quill.removeFormat(range.index, range.length, 'user');
      else if (cmd === 'link') await editLink(range, typeof cur.link === 'string' ? cur.link : '');
      refresh();
    }

    async function editLink(range, current) {
      // With just a caret inside a link, the whole link is edited.
      let target = range;
      if (current && !range.length) {
        const [blot, offset] = quill.scroll.descendant(Quill.import('formats/link'), range.index);
        if (blot) target = { index: range.index - offset, length: blot.length() };
      }
      const url = await opts.askLink?.(current);
      quill.focus();
      quill.setSelection(range, 'silent');
      if (url == null) return;
      if (!url.trim()) { if (current) quill.formatText(target.index, target.length, 'link', false, 'user'); return; }
      let href = url.trim();
      if (!/^[a-z]+:/i.test(href)) href = (href.includes('@') && !href.includes('/') ? 'mailto:' : 'https://') + href;
      if (!safeHref(href)) return;
      if (target.length) {
        quill.formatText(target.index, target.length, 'link', href, 'user');
      } else {
        quill.insertText(range.index, url.trim(), 'link', href, 'user');
        quill.setSelection(range.index + url.trim().length, 0, 'silent');
      }
    }

    // Every edit ('user' typing/paste/toolbar, 'api' calls; never the silent load) is saved as clean HTML.
    quill.on('text-change', () => { opts.onChange?.(fromEditor(quill.getSemanticHTML())); });
    // Like Quill's own toolbar: read the range without quill.getSelection(), which would update() mid-event.
    quill.on('editor-change', (name, value) => {
      setEmpty();
      refresh(name === 'selection-change' ? value : quill.selection.getRange()[0]);
    });
    area.addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); });

    let hideTimer = null;
    const hideOpen = () => { clearTimeout(hideTimer); hideTimer = null; openBtn.classList.remove('on'); };
    const hideSoon = () => { clearTimeout(hideTimer); hideTimer = setTimeout(hideOpen, 300); };
    const linkAt = (node) => {
      const a = node && node.closest ? node.closest('a[href]') : null;
      return a && area.contains(a) && webHref(a.getAttribute('href')) ? a : null;
    };
    area.addEventListener('mouseover', (e) => {
      const a = linkAt(e.target);
      if (!a) { if (openBtn.classList.contains('on')) hideSoon(); return; }
      clearTimeout(hideTimer);
      openBtn.dataset.href = webHref(a.getAttribute('href'));
      // Just after the end of the link (its last line when it wraps), kept inside the editor.
      const box = wrap.getBoundingClientRect();
      const rects = a.getClientRects ? a.getClientRects() : [];
      const r = rects.length ? rects[rects.length - 1] : a.getBoundingClientRect();
      const size = 22;
      const left = Math.max(0, Math.min(r.right - box.left + 2, box.width - size - 2));
      const top = Math.max(0, r.top - box.top + (r.height - size) / 2);
      openBtn.style.left = left + 'px';
      openBtn.style.top = top + 'px';
      openBtn.classList.add('on');
    });
    area.addEventListener('mouseleave', (e) => { if (!(e.relatedTarget && openBtn.contains(e.relatedTarget))) hideSoon(); });
    openBtn.addEventListener('mouseenter', () => clearTimeout(hideTimer));
    openBtn.addEventListener('mouseleave', (e) => { if (!linkAt(e.relatedTarget)) hideSoon(); });
    openBtn.addEventListener('click', hideOpen);
    for (const t of ['input', 'scroll', 'blur', 'keydown']) area.addEventListener(t, hideOpen);

    setEmpty();
    return { el: wrap, focus: () => quill.focus() };
  }

  window.RichText = { sanitize, toText, render, fragment, editor, safeHref, findUrls, openIcon };
})();
