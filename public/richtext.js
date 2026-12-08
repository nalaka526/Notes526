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
    // Floating "open link" button. It lives in the wrapper, never in the editable area,
    // so it can't end up in the saved note.
    const openBtn = openIcon('', 'rt-open-link');
    openBtn.addEventListener('mousedown', (e) => e.preventDefault()); // keep the caret and focus
    wrap.append(bar, area, openBtn);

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

    area.classList.toggle('is-empty', !area.textContent.trim() && !area.querySelector('li'));
    return { el: wrap, focus: () => area.focus() };
  }

  window.RichText = { sanitize, toText, render, fragment, editor, safeHref, findUrls, openIcon };
})();
