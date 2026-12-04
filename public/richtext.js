/* Vault Notes – rich "Note" values.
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
    for (const a of frag.querySelectorAll('a')) { a.target = '_blank'; a.rel = 'noopener noreferrer'; a.title = a.getAttribute('href'); }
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
    { cmd: 'strikeThrough', label: 'Strikethrough', text: 'S', cls: 's' },
    { sep: true },
    { cmd: 'heading', label: 'Heading', text: 'H' },
    { cmd: 'insertUnorderedList', label: 'Bulleted list', icon: 'ul' },
    { cmd: 'insertOrderedList', label: 'Numbered list', icon: 'ol' },
    { cmd: 'quote', label: 'Quote', icon: 'quote' },
    { cmd: 'code', label: 'Code', text: '</>' , cls: 'code' },
    { cmd: 'link', label: 'Link (Ctrl+K)', icon: 'link' },
    { sep: true },
    { cmd: 'clear', label: 'Clear formatting', icon: 'clear' },
  ];
  const ICONS = {
    ul: '<circle cx="4" cy="6" r="1.3"/><circle cx="4" cy="12" r="1.3"/><circle cx="4" cy="18" r="1.3"/><path d="M9 6h11M9 12h11M9 18h11"/>',
    ol: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 4.5 5.2 4v4M3.6 14.2c.2-.7.8-1 1.4-1 .8 0 1.3.5 1.3 1.1 0 .9-1.3 1.5-2.7 2.7h2.8"/>',
    quote: '<path d="M5 7h5v5H7c0 2 1 3 3 3v2c-3.5 0-5-2.2-5-5V7zM14 7h5v5h-3c0 2 1 3 3 3v2c-3.5 0-5-2.2-5-5V7z"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
    clear: '<path d="M6 5h12M12 5 9 19M4 20 20 4" />',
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

  /**
   * Creates a formatting editor.
   * opts: { html, placeholder, onChange(html), askLink(currentHref) => Promise<string|null> }
   */
  function editor(opts) {
    const wrap = document.createElement('div');
    wrap.className = 'rt';
    const bar = document.createElement('div');
    bar.className = 'rt-bar';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Formatting');
    const area = document.createElement('div');
    area.className = 'rt-area';
    area.contentEditable = 'true';
    area.spellcheck = true;
    area.setAttribute('role', 'textbox');
    area.setAttribute('aria-multiline', 'true');
    area.setAttribute('aria-label', 'Note');
    area.dataset.placeholder = opts.placeholder || 'Write a note…';
    area.appendChild(fragment(opts.html));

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
    wrap.append(bar, area);

    const exec = (cmd, val) => document.execCommand(cmd, false, val);
    const selInArea = () => {
      const sel = window.getSelection();
      return sel.rangeCount && area.contains(sel.getRangeAt(0).commonAncestorContainer) ? sel : null;
    };
    const closest = (tag) => {
      const sel = selInArea();
      if (!sel) return null;
      let n = sel.anchorNode;
      while (n && n !== area) { if (n.nodeName === tag) return n; n = n.parentNode; }
      return null;
    };
    const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

    function changed() {
      area.classList.toggle('is-empty', !area.textContent.trim() && !area.querySelector('li'));
      opts.onChange?.(sanitize(area.innerHTML));
      refresh();
    }

    function refresh() {
      if (!selInArea()) return;
      const st = (c) => { try { return document.queryCommandState(c); } catch { return false; } };
      const set = (k, on) => btns[k]?.setAttribute('aria-pressed', on ? 'true' : 'false');
      for (const c of ['bold', 'italic', 'strikeThrough', 'insertUnorderedList', 'insertOrderedList']) set(c, st(c));
      set('underline', !!closest('U')); // links look underlined but are not
      set('heading', !!closest('H3'));
      set('quote', !!closest('BLOCKQUOTE'));
      set('code', !!closest('CODE'));
      btns.link.classList.toggle('on', !!closest('A'));
    }

    async function run(cmd) {
      area.focus();
      if (!selInArea()) {
        const r = document.createRange(); r.selectNodeContents(area); r.collapse(false);
        const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      }
      exec('styleWithCSS', false);
      switch (cmd) {
        case 'heading': exec('formatBlock', closest('H3') ? 'p' : 'h3'); break;
        case 'quote': exec('formatBlock', closest('BLOCKQUOTE') ? 'p' : 'blockquote'); break;
        case 'code': {
          const code = closest('CODE');
          const sel = window.getSelection();
          // Done by hand: Chrome's editing commands turn <code> into styled <span>/<font> tags.
          // A zero-width space (stripped when saving) gives the caret a plain spot to type in.
          const ZW = '\u200b';
          const place = (node, offset) => { const r = document.createRange(); r.setStart(node, offset); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); };
          if (code && sel.isCollapsed) {
            // Caret inside code: step out so the next characters are plain text.
            const t = document.createTextNode(ZW);
            code.after(t);
            place(t, 1);
          } else if (code) {
            // Selection inside code: remove the code formatting.
            const t = document.createTextNode(code.textContent.replace(/\u200b/g, ''));
            code.replaceWith(t);
            const r = document.createRange(); r.selectNodeContents(t); sel.removeAllRanges(); sel.addRange(r);
          } else {
            const r = sel.getRangeAt(0);
            const el = document.createElement('code');
            const empty = r.collapsed;
            el.textContent = empty ? ZW : r.toString();
            r.deleteContents();
            r.insertNode(el);
            if (empty) place(el.firstChild, 1); // type inside; press Code again to leave
            else { const t = document.createTextNode(ZW); el.after(t); place(t, 1); }
          }
          break;
        }
        case 'link': {
          const sel = window.getSelection();
          const saved = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
          const a = closest('A');
          const url = await opts.askLink?.(a ? a.getAttribute('href') : '');
          area.focus();
          if (saved) { sel.removeAllRanges(); sel.addRange(saved); }
          if (url == null) break;
          if (a) { const r = document.createRange(); r.selectNode(a); sel.removeAllRanges(); sel.addRange(r); }
          if (!url.trim()) { if (a) exec('unlink'); break; }
          let href = url.trim();
          if (!/^[a-z]+:/i.test(href)) href = (href.includes('@') && !href.includes('/') ? 'mailto:' : 'https://') + href;
          if (!safeHref(href)) break;
          if (sel.isCollapsed) exec('insertHTML', `<a href="${escapeHtml(href)}">${escapeHtml(url.trim())}</a>`);
          else exec('createLink', href);
          break;
        }
        case 'clear':
          exec('removeFormat');
          if (closest('A')) exec('unlink');
          if (closest('H3') || closest('BLOCKQUOTE')) exec('formatBlock', 'p');
          break;
        default: exec(cmd);
      }
      changed();
    }

    area.addEventListener('input', changed);
    area.addEventListener('keyup', refresh);
    area.addEventListener('mouseup', refresh);
    area.addEventListener('focus', () => { exec('defaultParagraphSeparator', 'p'); refresh(); });
    area.addEventListener('keydown', (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); run('link'); return; }
      if (mod && ['b', 'i', 'u'].includes(e.key.toLowerCase())) { e.preventDefault(); run({ b: 'bold', i: 'italic', u: 'underline' }[e.key.toLowerCase()]); return; }
      if (e.key === 'Tab' && closest('LI')) { e.preventDefault(); exec(e.shiftKey ? 'outdent' : 'indent'); changed(); }
    });
    area.addEventListener('paste', (e) => {
      e.preventDefault();
      const html = e.clipboardData.getData('text/html');
      if (html) {
        const clean = sanitize(html);
        if (clean) exec('insertHTML', clean); else exec('insertText', e.clipboardData.getData('text/plain'));
      } else {
        exec('insertText', e.clipboardData.getData('text/plain'));
      }
    });
    area.addEventListener('drop', (e) => {
      e.preventDefault();
      const t = e.dataTransfer.getData('text/plain');
      if (t) { area.focus(); exec('insertText', t); }
    });
    area.addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); });

    area.classList.toggle('is-empty', !area.textContent.trim() && !area.querySelector('li'));
    return { el: wrap, focus: () => area.focus() };
  }

  window.RichText = { sanitize, toText, render, fragment, editor, safeHref };
})();
