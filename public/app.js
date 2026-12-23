'use strict';
(() => {
  // ---------- Icons ----------
  const ICONS = {
    lock: '<svg viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
    download: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
    key: '<svg viewBox="0 0 24 24"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    up: '<svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    moon: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
    folder: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>',
    star: '<svg viewBox="0 0 24 24"><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/></svg>',
    starFill: '<svg viewBox="0 0 24 24" class="filled"><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/></svg>',
    grip: '<svg viewBox="0 0 24 24"><circle cx="9" cy="6" r="1.2"/><circle cx="15" cy="6" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="18" r="1.2"/><circle cx="15" cy="18" r="1.2"/></svg>',
    home: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></svg>',
    sort: '<svg viewBox="0 0 24 24"><path d="M7 4v16M3.5 7.5 7 4l3.5 3.5M17 20V4M13.5 16.5 17 20l3.5-3.5"/></svg>',
    archive: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="4.5" rx="1.2"/><path d="M5 8.5V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5M10 12.5h4"/></svg>',
    restore: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.6"/><path d="M4 4v4.6h4.6"/></svg>',
    history: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    chevron: '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
    alert: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>',
    notepad: '<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M8 10h8M8 14h8M8 18h5"/></svg>',
  };
  const icon = (name) => { const t = document.createElement('template'); t.innerHTML = ICONS[name]; return t.content.firstChild; };
  const setIcon = (el, name) => { el.replaceChildren(icon(name)); };

  // ---------- DOM helper ----------
  function h(tag, props = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
    return el;
  }
  const $ = (id) => document.getElementById(id);

  // ---------- State ----------
  const state = {
    data: null,
    projectId: localStorage.getItem('lastProject'),
    editing: null,       // entry id | 'new'
    draft: null,         // { header, values }
    dirty: false,
    entryQuery: '',
    projectQuery: '',
    authMode: 'unlock',
    view: 'home',        // 'home' | 'project' | 'notepad'
    sorting: false,
    sortDirty: false,
    showArchivedEntries: false,
    showArchivedProjects: false,
    notepadId: null,       // the selected notepad (notepads live in state.data.notepads)
    notepadPending: null,  // { id, html } typed but not saved yet
    notepadError: null,    // message of the last failed save
    notepadEditor: null,   // the mounted RichText editor (kept across renders)
    notepadEditorId: null, // the notepad the mounted editor shows
  };

  // ---------- API ----------
  async function api(method, url, body, { authCall = false } = {}) {
    const res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
    let json = {};
    try { json = await res.json(); } catch { /* empty */ }
    if (!res.ok) {
      if (res.status === 401 && !authCall) {
        showAuth('unlock');
        toast('Vault locked', true);
      }
      const err = new Error(json.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return json;
  }

  // ---------- Toast ----------
  function toast(msg, isErr = false, action = null) {
    const t = h('div', { class: 'toast' + (isErr ? ' err' : '') }, icon(isErr ? 'alert' : 'check'), msg);
    const dismiss = () => { t.classList.add('out'); setTimeout(() => t.remove(), 200); };
    if (action) {
      t.append(h('button', { type: 'button', class: 'toast-action', onclick: () => { dismiss(); action.onClick(); } }, action.label));
    }
    $('toasts').append(t);
    setTimeout(dismiss, action ? 5000 : 2200);
  }

  // ---------- Modal ----------
  let modalResolve = null;
  function openModal({ title, body, actions, wide = false, settings = false }) {
    document.querySelector('.modal-card').classList.toggle('wide', wide);
    document.querySelector('.modal-card').classList.toggle('settings-modal', settings);
    $('modal-title').textContent = title;
    $('modal-body').replaceChildren(...[].concat(body || []));
    $('modal-actions').replaceChildren(...actions);
    $('modal').hidden = false;
    const first = $('modal-body').querySelector('input, textarea') || actions[actions.length - 1];
    setTimeout(() => first && first.focus(), 30);
    return new Promise((r) => { modalResolve = r; });
  }
  function closeModal(value) {
    modalLocked = false;
    $('modal').hidden = true;
    if (modalResolve) { const r = modalResolve; modalResolve = null; r(value); }
  }
  // A locked dialog ignores Esc and clicks outside it (used for the one-time recovery code).
  let modalLocked = false;
  $('modal').addEventListener('click', (e) => { if (e.target.dataset.close !== undefined && !modalLocked) closeModal(null); });

  /** Shows a recovery code once. Resolves when the user confirms they have stored it. */
  function showRecoveryCode(code, { title, intro }) {
    const copyBtn = h('button', { type: 'button', class: 'btn btn-sm' }, icon('copy'), 'Copy');
    copyBtn.addEventListener('click', () => copyText(code, copyBtn));
    const saveBtn = h('button', {
      type: 'button', class: 'btn btn-sm',
      onclick: () => {
        const text = `Notes526 recovery code\n\n${code}\n\nCreated ${new Date().toLocaleString()}.\nOn the unlock screen, choose "Recovery code" and enter it to set a new password.\nKeep it somewhere safe and private. Anyone with this code and your notes file can open your notes.\n`;
        const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
        const a = h('a', { href: url, download: 'Notes526 recovery code.txt' });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
    }, icon('download'), 'Save as file');
    const done = h('button', { class: 'btn btn-primary', disabled: true, onclick: () => closeModal(true) }, 'Done');
    const check = h('input', { type: 'checkbox', onchange: (e) => { done.disabled = !e.target.checked; } });
    const p = openModal({
      title,
      body: [
        h('p', {}, intro),
        h('div', { class: 'recovery-code', 'aria-label': 'Recovery code' }, code.split('-').map((g) => h('span', {}, g))),
        h('div', { class: 'recovery-actions' }, copyBtn, saveBtn),
        h('ul', { class: 'recovery-tips' },
          h('li', {}, 'Store it outside this computer: a password manager, or printed and kept somewhere safe.'),
          h('li', {}, 'Anyone with this code and your notes file can open your notes. Keep it private.'),
          h('li', {}, 'You won\'t be able to see it again. You can replace it later in Settings › Security.')),
        h('label', { class: 'check-row' }, check, h('span', {}, 'I\'ve stored my recovery code somewhere safe')),
      ],
      actions: [done],
    });
    modalLocked = true;
    return p;
  }

  function confirmDialog(title, message, okLabel = 'Delete') {
    return openModal({
      title,
      body: h('p', {}, message),
      actions: [
        h('button', { class: 'btn', onclick: () => closeModal(false) }, 'Cancel'),
        h('button', { class: 'btn btn-danger', onclick: () => closeModal(true) }, okLabel),
      ],
    });
  }

  function promptDialog(title, label, value = '', okLabel = 'Save') {
    const input = h('input', { type: 'text', value, maxlength: '200' });
    const form = h('form', { onsubmit: (e) => { e.preventDefault(); closeModal(input.value); } },
      h('label', { class: 'field' }, h('span', {}, label), input));
    return openModal({
      title,
      body: form,
      actions: [
        h('button', { class: 'btn', onclick: () => closeModal(null) }, 'Cancel'),
        h('button', { class: 'btn btn-primary', onclick: () => closeModal(input.value) }, okLabel),
      ],
    }).then((v) => { if (v != null) { input.select?.(); } return v; });
  }

  // ---------- Theme ----------
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  function currentTheme() { return localStorage.getItem('theme') || 'system'; }
  function applyTheme() {
    const pref = currentTheme();
    const dark = pref === 'dark' || (pref === 'system' && mq.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    setIcon($('theme-toggle'), dark ? 'sun' : 'moon');
  }
  mq.addEventListener('change', applyTheme);
  $('theme-toggle').addEventListener('click', () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    localStorage.setItem('theme', dark ? 'light' : 'dark');
    applyTheme();
  });

  // Colour themes: an accent palette on top of light/dark mode (CSS rules in styles.css keyed on data-accent).
  // `color` is the light-mode --accent, used only to fill the swatch.
  const ACCENTS = [
    { id: 'green', label: 'Green', color: '#34a865' },
    { id: 'blue', label: 'Blue', color: '#2f6fd8' },
    { id: 'purple', label: 'Purple', color: '#7b4fd6' },
    { id: 'rose', label: 'Rose', color: '#d0386a' },
    { id: 'orange', label: 'Orange', color: '#b95410' },
    { id: 'teal', label: 'Teal', color: '#0f8079' },
  ];
  function currentAccent() { const a = localStorage.getItem('accent'); return ACCENTS.some((x) => x.id === a) ? a : 'green'; }
  function applyAccent() { document.documentElement.dataset.accent = currentAccent(); }
  function accentPicker() {
    const swatches = h('div', { class: 'accent-swatches', role: 'radiogroup', 'aria-label': 'Colour theme' });
    const drawSwatches = () => {
      swatches.replaceChildren(...ACCENTS.map((a) => {
        const on = currentAccent() === a.id;
        const btn = h('button', {
          type: 'button', role: 'radio', class: 'accent-swatch' + (on ? ' on' : ''), 'aria-checked': String(on),
          title: a.label, 'aria-label': a.label,
          onclick: () => { localStorage.setItem('accent', a.id); applyAccent(); drawSwatches(); },
        }, on ? icon('check') : null);
        // Set via CSSOM, not a style attribute: the CSP (style-src 'self') blocks inline style attributes.
        btn.style.setProperty('--swatch', a.color);
        return btn;
      }));
    };
    drawSwatches();
    return swatches;
  }

  // ---------- Auth ----------
  function strength(pw) {
    let s = 0;
    if (pw.length >= 8) s++;
    if (pw.length >= 12) s++;
    if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
    if (/\d/.test(pw)) s++;
    if (/[^A-Za-z0-9]/.test(pw)) s++;
    return Math.min(s, 4);
  }

  function showAuth(mode) {
    state.authMode = mode;
    state.data = null;
    state.editing = null; state.draft = null; state.dirty = false;
    state.sorting = false; state.sortDirty = false;
    resetNotepad();
    closeModal(null);
    $('app').hidden = true;
    $('auth').hidden = false;
    const setup = mode === 'setup';
    const recover = mode === 'recover';
    const newPw = setup || recover;
    $('auth-title').textContent = setup ? 'Create your vault' : recover ? 'Reset your password' : 'Welcome back';
    $('auth-sub').textContent = setup
      ? 'Choose a password. It encrypts all of your notes on this device.'
      : recover ? 'Enter the recovery code you saved when the vault was set up, then choose a new password.'
        : 'Enter your password to unlock your notes.';
    $('auth-code-field').hidden = !recover;
    $('auth-code').required = recover;
    $('auth-pw-label').textContent = recover ? 'New password' : 'Password';
    $('auth-confirm-field').hidden = !newPw;
    $('auth-strength').hidden = !newPw;
    $('auth-note').hidden = !setup;
    $('auth-pw2').required = newPw;
    $('auth-pw').autocomplete = newPw ? 'new-password' : 'current-password';
    $('auth-submit').textContent = setup ? 'Create vault' : recover ? 'Reset password' : 'Unlock';
    // Unlock and recovery share one screen: a switch picks password or recovery code.
    $('auth-method').hidden = setup;
    $('auth-use-pw').classList.toggle('on', !recover);
    $('auth-use-pw').setAttribute('aria-pressed', recover ? 'false' : 'true');
    $('auth-use-code').classList.toggle('on', recover);
    $('auth-use-code').setAttribute('aria-pressed', recover ? 'true' : 'false');
    $('auth-hint').hidden = mode !== 'unlock';
    renderAuthWarning();
    $('auth-error').textContent = '';
    $('auth-pw').value = ''; $('auth-pw2').value = ''; $('auth-code').value = '';
    updateStrength();
    setTimeout(() => (recover ? $('auth-code') : $('auth-pw')).focus(), 50);
  }
  // The server can't write its notes folder (e.g. the app is under C:\Program Files): say so before anyone types.
  function renderAuthWarning() {
    const st = state.serverStatus;
    const blocked = st?.writable === false;
    const warn = $('auth-warn');
    warn.hidden = !blocked;
    $('auth-submit').disabled = blocked && state.authMode !== 'unlock';
    if (!blocked) return;
    warn.replaceChildren(icon('alert'), h('div', {},
      h('strong', {}, "Notes526 can't save your notes here."),
      h('span', {}, "Windows won't let it write to ", h('code', {}, st.dataDir || 'its data folder'),
        '. Folders under C:\\Program Files are read-only. Move the app to a folder you can write to, such as ',
        h('code', {}, 'C:\\Apps\\Notes526'), ', and run ', h('em', {}, 'Install Notes526.cmd'), ' there.')));
  }

  $('auth-use-code').addEventListener('click', () => { if (state.authMode !== 'recover') showAuth('recover'); });
  $('auth-use-pw').addEventListener('click', () => { if (state.authMode !== 'unlock') showAuth('unlock'); });

  function updateStrength() {
    const s = strength($('auth-pw').value);
    const bar = $('auth-strength').firstElementChild;
    const colors = ['#d6455d', '#d6455d', '#e0a030', '#5b9bd6', '#1f9d6c'];
    bar.style.width = `${(s / 4) * 100}%`;
    bar.style.background = colors[s];
  }
  $('auth-pw').addEventListener('input', updateStrength);

  document.querySelectorAll('.pw-toggle').forEach((btn) => {
    setIcon(btn, 'eye');
    btn.addEventListener('click', () => {
      const input = $(btn.dataset.target);
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      setIcon(btn, show ? 'eyeOff' : 'eye');
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  });

  function authFail(msg) {
    $('auth-error').textContent = msg;
    const card = $('auth-form');
    card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
  }

  $('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pw = $('auth-pw').value;
    const mode = state.authMode;
    const setup = mode === 'setup';
    const recover = mode === 'recover';
    if (recover && !$('auth-code').value.trim()) return authFail('Enter your recovery code.');
    if (pw.length < 8) return authFail(`${recover ? 'New password' : 'Password'} must be at least 8 characters.`);
    if ((setup || recover) && pw !== $('auth-pw2').value) return authFail('Passwords do not match.');
    const btn = $('auth-submit');
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = setup ? 'Creating…' : recover ? 'Resetting…' : 'Unlocking…';
    try {
      let res;
      if (recover) res = await api('POST', '/api/recover', { code: $('auth-code').value, newPassword: pw }, { authCall: true });
      else res = await api('POST', setup ? '/api/setup' : '/api/unlock', { password: pw }, { authCall: true });
      $('auth-pw').value = ''; $('auth-pw2').value = ''; $('auth-code').value = '';
      await enterApp();
      pollStatus();
      if (setup && res.recoveryCode) {
        await showRecoveryCode(res.recoveryCode, {
          title: 'Save your recovery code',
          intro: 'Your vault is ready. If you ever forget your password, this code is the only way back in. It is shown only now.',
        });
        toast('Vault created');
      } else if (setup) {
        toast('Vault created');
      } else if (recover) {
        await openModal({
          title: 'Password reset',
          body: [
            h('p', {}, 'You\'re in, and your new password is set. Your recovery code still works.'),
            h('p', { class: 'muted' }, 'If someone else might have seen the code, replace it in Settings › Security › Recovery code.'),
          ],
          actions: [h('button', { class: 'btn btn-primary', onclick: () => closeModal(null) }, 'OK')],
        });
      }
    } catch (err) {
      authFail(err.message);
      (recover && /recovery code/i.test(err.message) ? $('auth-code') : $('auth-pw')).select();
    } finally {
      btn.disabled = false; btn.textContent = label;
    }
  });

  async function enterApp() {
    state.data = await api('GET', '/api/data');
    if (!Array.isArray(state.data.notepads)) state.data.notepads = [];
    resetNotepad();
    $('auth').hidden = true;
    $('app').hidden = false;
    if (!state.data.projects.find((p) => p.id === state.projectId)) state.projectId = null;
    state.view = 'home';
    state.sorting = false; state.sortDirty = false;
    render();
  }

  async function lockNow() {
    if (state.dirty && !(await confirmDialog('Discard changes?', 'You have an unsaved entry. Lock anyway?', 'Lock'))) return;
    await flushNotepad();
    try { await api('POST', '/api/lock', null, { authCall: true }); } catch { /* ignore */ }
    showAuth('unlock');
  }
  $('lock-btn').addEventListener('click', lockNow);

  // ---------- Helpers ----------
  const PALETTE = ['#d6455d', '#1f9d6c', '#e0a030', '#3e8fd6', '#a05bd6', '#d6785b', '#2fa6a6'];
  function colorFor(id) {
    let n = 0;
    for (const ch of id) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
    return PALETTE[n % PALETTE.length];
  }
  const project = () => state.data?.projects.find((p) => p.id === state.projectId && !p.archivedAt) || null;
  const activeProjects = () => state.data.projects.filter((p) => !p.archivedAt);
  const archivedProjects = () => state.data.projects.filter((p) => p.archivedAt);
  const activeEntries = (p) => p.entries.filter((e) => !e.archivedAt);
  const archivedEntries = (p) => p.entries.filter((e) => e.archivedAt);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  function relTime(iso) {
    const d = new Date(iso), diff = (Date.now() - d) / 1000;
    if (diff < 45) return 'just now';
    if (diff < 3600) return `${Math.round(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.round(diff / 3600)}h ago`;
    if (diff < 86400 * 7) return `${Math.round(diff / 86400)}d ago`;
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function highlight(text, q) {
    const frag = document.createDocumentFragment();
    if (!q) { frag.append(text); return frag; }
    const lower = text.toLowerCase(), ql = q.toLowerCase();
    let i = 0, j;
    while ((j = lower.indexOf(ql, i)) !== -1) {
      frag.append(text.slice(i, j), h('mark', {}, text.slice(j, j + q.length)));
      i = j + q.length;
    }
    frag.append(text.slice(i));
    return frag;
  }

  /** Like highlight(), but web addresses become links with an "Open link in new tab" icon. */
  function linkify(text, q) {
    const frag = document.createDocumentFragment();
    let i = 0;
    for (const u of RichText.findUrls(text)) {
      frag.append(highlight(text.slice(i, u.start), q));
      frag.append(h('span', { class: 'link-wrap' },
        h('a', { href: u.href, target: '_blank', rel: 'noopener noreferrer', title: u.href }, highlight(text.slice(u.start, u.end), q)),
        RichText.openIcon(u.href)));
      i = u.end;
    }
    frag.append(highlight(text.slice(i), q));
    return frag;
  }

  function entryMatches(entry, q) {
    if (!q) return true;
    const ql = q.toLowerCase();
    if (entry.header.toLowerCase().includes(ql)) return true;
    return entry.values.some((v) => valueText(v).toLowerCase().includes(ql));
  }

  /** Plain text of any value (search, copy, emptiness checks). */
  function valueText(v) {
    if (v.type === 'kv') return `${v.key}\n${v.value}`;
    if (v.type === 'note') return RichText.toText(v.html);
    if (v.type === 'break') return '';
    return v.text || '';
  }

  async function copyText(text, btn) {
    try {
      await navigator.clipboard.writeText(text);
      btn.classList.add('copied'); setIcon(btn, 'check');
      setTimeout(() => { btn.classList.remove('copied'); setIcon(btn, 'copy'); }, 1200);
    } catch {
      toast('Copy failed', true);
    }
  }

  async function guardDirty() {
    if (state.sorting) {
      if (state.sortDirty && !(await confirmDialog('Discard new order?', 'You have reordered entries without saving.', 'Discard'))) return false;
      state.sorting = false; state.sortDirty = false;
    }
    if (!state.dirty) return true;
    const ok = await confirmDialog('Discard changes?', 'Your unsaved changes to this entry will be lost.', 'Discard');
    if (ok) { state.editing = null; state.draft = null; state.dirty = false; }
    return ok;
  }

  // ---------- Navigation ----------
  async function openProject(id) {
    if (state.view === 'project' && id === state.projectId) return;
    if (state.view === 'notepad') await flushNotepad();
    if (!(await guardDirty())) return;
    state.editing = null; state.draft = null;
    state.view = 'project';
    state.projectId = id;
    state.showArchivedEntries = false;
    state.entryQuery = '';
    $('entry-search').value = '';
    localStorage.setItem('lastProject', id);
    render();
    $('app').querySelector('.main').scrollTop = 0;
  }

  async function goHome() {
    if (state.view === 'home') return;
    if (state.view === 'notepad') await flushNotepad();
    if (!(await guardDirty())) return;
    state.editing = null; state.draft = null;
    state.view = 'home';
    render();
  }

  async function openNotepad() {
    if (state.view === 'notepad') return;
    if (!(await guardDirty())) return;
    state.editing = null; state.draft = null;
    state.view = 'notepad';
    render();
    $('app').querySelector('.main').scrollTop = 0;
    setTimeout(() => (state.notepadEditor || $('notepad-empty-new')).focus(), 20);
  }

  async function toggleFavorite(p) {
    const favorite = !p.favorite;
    try {
      await api('PATCH', `/api/projects/${p.id}`, { favorite });
      p.favorite = favorite;
      render();
      toast(favorite ? 'Added to favourites' : 'Removed from favourites');
    } catch (err) { if (err.status !== 401) toast(err.message, true); }
  }

  function starButton(p, extraClass = '') {
    const btn = h('button', {
      type: 'button',
      class: `icon-btn fav-btn ${extraClass}${p.favorite ? ' on' : ''}`,
      title: p.favorite ? 'Remove from favourites' : 'Add to favourites',
      'aria-label': p.favorite ? 'Remove from favourites' : 'Add to favourites',
      'aria-pressed': p.favorite ? 'true' : 'false',
    }, icon(p.favorite ? 'starFill' : 'star'));
    btn.addEventListener('click', (ev) => { ev.stopPropagation(); toggleFavorite(p); });
    return btn;
  }

  // ---------- Render ----------
  function render() {
    renderSidebar();
    renderMain();
  }

  function renderSidebar() {
    const list = $('project-list');
    const q = state.projectQuery.toLowerCase();
    const projects = activeProjects()
      .filter((p) => p.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    if (!projects.length) {
      list.replaceChildren(h('div', { class: 'list-empty' }, activeProjects().length ? 'No matching projects' : 'No projects yet'));
      return;
    }
    list.replaceChildren(...projects.map((p) => {
      const dot = h('span', { class: 'dot' });
      dot.style.background = colorFor(p.id);
      return h('button', {
        class: 'project-item' + (state.view === 'project' && p.id === state.projectId ? ' active' : ''),
        title: p.name,
        onclick: () => openProject(p.id),
      }, dot, h('span', { class: 'name' }, p.name),
        p.favorite ? h('span', { class: 'mini-star', title: 'Favourite' }, icon('starFill')) : null,
        h('span', { class: 'count' }, activeEntries(p).length));
    }));
  }

  function renderSidebarNav() {
    $('nav-home').classList.toggle('active', state.view === 'home');
    $('nav-notepad').classList.toggle('active', state.view === 'notepad');
  }

  function renderMain() {
    renderSidebarNav();
    $('notepad-view').hidden = state.view !== 'notepad';
    if (state.view === 'notepad') {
      $('home-view').hidden = true;
      $('project-view').hidden = true;
      return renderNotepad();
    }
    const p = project();
    if (state.view === 'project' && !p) state.view = 'home';
    $('home-view').hidden = state.view !== 'home';
    $('project-view').hidden = state.view !== 'project';
    if (state.view === 'home') return renderHome();

    $('project-title').textContent = p.name;
    const fav = $('fav-project');
    setIcon(fav, p.favorite ? 'starFill' : 'star');
    fav.classList.toggle('on', !!p.favorite);
    fav.title = p.favorite ? 'Remove from favourites' : 'Add to favourites';
    fav.setAttribute('aria-label', fav.title);
    fav.setAttribute('aria-pressed', p.favorite ? 'true' : 'false');
    const n = activeEntries(p).length, a = archivedEntries(p).length;
    $('project-meta').textContent = `${plural(n, 'entry', 'entries')}${a ? ` · ${a} archived` : ''} · updated ${relTime(p.updatedAt)}`;
    renderToolbar(p);
    renderEntries(p);
  }

  // ---------- Home / dashboard ----------
  function renderHome() {
    const projects = activeProjects();
    const hour = new Date().getHours();
    $('home-greeting').textContent = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    $('home-date').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

    const entries = projects.reduce((s, p) => s + activeEntries(p).length, 0);
    const favs = projects.filter((p) => p.favorite);
    const last = projects.map((p) => p.updatedAt).sort().pop();
    const stat = (value, label) => h('div', { class: 'stat' }, h('strong', {}, value), h('span', {}, label));
    $('home-stats').replaceChildren(
      stat(projects.length, projects.length === 1 ? 'Project' : 'Projects'),
      stat(entries, entries === 1 ? 'Entry' : 'Entries'),
      stat(favs.length, favs.length === 1 ? 'Favourite' : 'Favourites'),
      stat(last ? relTime(last) : '—', 'Last change'));

    const byRecent = (a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '');
    $('fav-section').hidden = !favs.length;
    $('fav-grid').replaceChildren(...favs.sort(byRecent).map(projectCard));

    const grid = $('all-grid');
    if (!projects.length) {
      grid.replaceChildren(h('div', { class: 'entries-empty grid-span' },
        h('strong', {}, 'No projects yet'), 'Create a project to start keeping encrypted records.'));
    } else {
      grid.replaceChildren(...[...projects].sort(byRecent).map(projectCard),
        h('button', { type: 'button', class: 'project-card add-card', onclick: newProject }, icon('plus'), h('span', {}, 'New project')));
    }

    const archived = archivedProjects().sort((a, b) => (b.archivedAt || '').localeCompare(a.archivedAt || ''));
    $('archived-section').hidden = !archived.length;
    $('archived-count').textContent = archived.length;
    $('archived-toggle').setAttribute('aria-expanded', state.showArchivedProjects ? 'true' : 'false');
    $('archived-toggle').classList.toggle('open', state.showArchivedProjects);
    $('archived-grid').hidden = !state.showArchivedProjects;
    $('archived-grid').replaceChildren(...archived.map(archivedProjectCard));
  }

  function archivedProjectCard(p) {
    const n = p.entries.length;
    const swatch = h('span', { class: 'card-swatch' }, p.name.trim().charAt(0).toUpperCase() || '#');
    swatch.style.background = colorFor(p.id);
    return h('div', { class: 'project-card archived' },
      h('div', { class: 'card-top' }, swatch, h('span', { class: 'archived-pill' }, 'Archived')),
      h('h4', {}, p.name),
      h('p', { class: 'card-meta' }, `${plural(n, 'entry', 'entries')} · archived ${relTime(p.archivedAt)}`),
      h('div', { class: 'card-actions' },
        h('button', { type: 'button', class: 'btn btn-sm', onclick: () => unarchiveProject(p) }, icon('restore'), 'Restore'),
        h('button', { type: 'button', class: 'btn btn-sm btn-danger-ghost', onclick: () => deleteProjectForever(p) }, icon('trash'), 'Delete')));
  }

  function projectCard(p) {
    const n = activeEntries(p).length;
    const swatch = h('span', { class: 'card-swatch' }, p.name.trim().charAt(0).toUpperCase() || '#');
    swatch.style.background = colorFor(p.id);
    const preview = activeEntries(p).slice(0, 3).map((e) => h('li', {}, e.header));
    const card = h('div', {
      class: 'project-card', role: 'button', tabindex: '0', title: `Open ${p.name}`,
      onclick: () => openProject(p.id),
      onkeydown: (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openProject(p.id); } },
    },
      h('div', { class: 'card-top' }, swatch,
        h('div', { class: 'card-tools' },
          h('button', { type: 'button', class: 'icon-btn card-dup', title: 'Duplicate project', 'aria-label': `Duplicate ${p.name}`, onclick: (ev) => { ev.stopPropagation(); duplicateProject(p); } }, icon('copy')),
          starButton(p, 'card-star'))),
      h('h4', {}, p.name),
      h('p', { class: 'card-meta' }, `${n} ${n === 1 ? 'entry' : 'entries'} · ${relTime(p.updatedAt)}`),
      preview.length ? h('ul', { class: 'card-preview' }, preview) : h('p', { class: 'card-empty' }, 'No entries yet'));
    return card;
  }

  // ---------- Notepad ----------
  // Titled formatted scratch pages: a list on the left, the selected one on the right.
  // Content is saved automatically about a second after the last change.
  const NOTEPAD_DELAY = 1000;
  let notepadTimer = null;
  let notepadSaving = null;   // the save in flight (only one at a time)
  let notepadSession = 0;     // bumped on lock/unlock so a late save can't touch the next session

  const notepads = () => state.data?.notepads || [];
  const currentNotepad = () => notepads().find((n) => n.id === state.notepadId) || null;

  function dropNotepadEditor() {
    state.notepadEditor = null;
    state.notepadEditorId = null;
    $('notepad-editor').replaceChildren();
  }

  /** Forgets the notepads of the previous session and selects the first one of state.data (if any). */
  function resetNotepad() {
    clearTimeout(notepadTimer); notepadTimer = null;
    notepadSession++;
    state.notepadId = notepads()[0]?.id || null;
    state.notepadPending = null;
    state.notepadError = null;
    dropNotepadEditor();
    $('notepad-items').replaceChildren();
    $('notepad-title').value = '';
    $('notepad-name').textContent = '';
    $('notepad-name').title = '';
    setNotepadTitleEditing(false);
    $('notepad-status').textContent = '';
  }

  const notepadBusy = () => state.notepadPending != null || !!notepadSaving;

  function renderNotepad() {
    const list = notepads();
    let cur = currentNotepad();
    if (!cur && list.length) { cur = list[0]; state.notepadId = cur.id; }
    $('notepad-items').replaceChildren(...list.map((n) => h('li', {},
      h('button', {
        type: 'button',
        class: 'notepad-item' + (cur && n.id === cur.id ? ' active' : ''),
        title: n.title,
        'aria-current': cur && n.id === cur.id ? 'true' : null,
        onclick: () => selectNotepad(n.id),
      }, n.title))));
    $('notepad-empty').hidden = !!cur;
    $('notepad-head').hidden = !cur;
    $('notepad-editor').hidden = !cur;
    if (!cur) {
      if (state.notepadEditor) dropNotepadEditor();
      $('notepad-status').textContent = '';
      return;
    }
    // One editor at a time, built when the selection changes and kept mounted otherwise,
    // so re-renders never move the caret.
    if (!state.notepadEditor || state.notepadEditorId !== cur.id) {
      const id = cur.id;
      const pending = state.notepadPending?.id === id ? state.notepadPending.html : null;
      state.notepadEditor = RichText.editor({
        html: pending ?? cur.html,
        placeholder: 'Paste or write anything…',
        onChange: (html) => queueNotepadSave(id, html),
        askLink: (cur) => promptDialog(cur ? 'Edit link' : 'Add link', 'Web address (leave empty to remove the link)', cur || '', 'Apply'),
      });
      state.notepadEditorId = id;
      $('notepad-editor').replaceChildren(state.notepadEditor.el);
    }
    const title = $('notepad-title');
    if (document.activeElement !== title) title.value = cur.title;
    // The heading shown while not editing; its tooltip holds the full title when it is cut off.
    $('notepad-name').textContent = cur.title;
    $('notepad-name').title = cur.title;
    renderNotepadStatus();
  }

  function renderNotepadStatus() {
    const el = $('notepad-status');
    const cur = currentNotepad();
    const failed = !!state.notepadError && !notepadSaving;
    el.classList.toggle('failed', failed);
    el.title = '';
    if (!cur) el.textContent = '';
    else if (failed) el.textContent = `Not saved: ${state.notepadError}`;
    else if (notepadBusy()) el.textContent = 'Saving…';
    else if (cur.updatedAt) { el.textContent = `Saved · ${relTime(cur.updatedAt)}`; el.title = new Date(cur.updatedAt).toLocaleString(); }
    else el.textContent = 'Saved automatically as you type';
  }

  function queueNotepadSave(id, html) {
    state.notepadPending = { id, html };
    state.notepadError = null;
    clearTimeout(notepadTimer);
    notepadTimer = setTimeout(() => { notepadTimer = null; saveNotepad(); }, NOTEPAD_DELAY);
    renderNotepadStatus();
  }

  // Same limit as the server. RichText.sanitize() cuts its input at this length, so the editor's
  // own content is measured here: too-long content is never sent cut short and reported as saved.
  const NOTEPAD_MAX = 200000;
  const notepadTooLong = () => {
    const area = state.notepadEditor?.el.querySelector('.rt-area');
    return String(area?.innerHTML || '').length > NOTEPAD_MAX;
  };

  async function saveNotepad() {
    while (notepadSaving) await notepadSaving; // a newer change waits for the save in flight
    const pending = state.notepadPending;
    if (pending == null) return;
    if (pending.id === state.notepadEditorId && notepadTooLong()) {
      // Keep the change pending (and the tab-close guard on) so the user can shorten it.
      state.notepadError = `Too long to save: the notepad is limited to ${NOTEPAD_MAX.toLocaleString('en-US')} characters of formatted text. Remove some text.`;
      toast(state.notepadError, true);
      renderNotepadStatus();
      return;
    }
    const session = notepadSession;
    notepadSaving = (async () => {
      try {
        const saved = await api('PATCH', `/api/notepads/${pending.id}`, { html: RichText.sanitize(pending.html) });
        if (session !== notepadSession) return;
        // Always the notepad it was typed in; one deleted meanwhile is not brought back.
        const item = notepads().find((n) => n.id === pending.id);
        if (item) { item.html = saved.html; item.updatedAt = saved.updatedAt; }
        if (state.notepadPending === pending) { state.notepadPending = null; state.notepadError = null; }
      } catch (err) {
        if (session !== notepadSession) return;
        state.notepadError = err.message;
        if (err.status !== 401) toast(err.message, true);
      }
    })();
    renderNotepadStatus();
    try { await notepadSaving; } finally {
      notepadSaving = null;
      if (session === notepadSession && state.data) renderNotepadStatus();
    }
  }

  /** Saves a change still waiting for its timer (before switching notepads, leaving the page or locking). */
  async function flushNotepad() {
    if (notepadTimer) { clearTimeout(notepadTimer); notepadTimer = null; }
    if (notepadBusy()) await saveNotepad();
  }

  /** Shows the editor of the selected notepad (or the empty state's button) and puts the caret there. */
  const focusNotepad = () => setTimeout(() => (state.notepadEditor || $('notepad-empty-new')).focus(), 20);

  async function selectNotepad(id) {
    if (id === state.notepadId && state.notepadEditorId === id) return;
    await flushNotepad();
    // A change that could not be saved stays on screen rather than being left behind.
    if (state.notepadPending) return;
    if (!notepads().some((n) => n.id === id)) return;
    state.notepadId = id;
    dropNotepadEditor();
    renderNotepad();
    focusNotepad();
  }

  async function newNotepad() {
    await flushNotepad();
    if (state.notepadPending) return;
    const session = notepadSession;
    try {
      const n = await api('POST', '/api/notepads', {});
      if (session !== notepadSession) return;
      state.data.notepads.push(n);
      state.notepadId = n.id;
      dropNotepadEditor();
      renderNotepad();
      focusNotepad();
    } catch (err) { if (err.status !== 401) toast(err.message, true); }
  }

  /** Saves an edited title (on change: Enter or leaving the field). An empty title brings the previous one back. */
  async function saveNotepadTitle() {
    const input = $('notepad-title');
    const n = currentNotepad();
    if (!n) return;
    const title = input.value.trim().slice(0, 200);
    if (!title || title === n.title) { input.value = n.title; return; }
    // Show the new title at once; renderNotepad() below puts back the saved (or, on failure, the old) one.
    $('notepad-name').textContent = title;
    const session = notepadSession;
    try {
      const saved = await api('PATCH', `/api/notepads/${n.id}`, { title });
      if (session !== notepadSession) return;
      n.title = saved.title; n.updatedAt = saved.updatedAt;
    } catch (err) {
      if (session !== notepadSession) return;
      if (err.status !== 401) toast(err.message, true);
    }
    if (state.view === 'notepad') renderNotepad();
  }

  function onNotepadTitleKey(e) {
    if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
    else if (e.key === 'Escape') {
      e.preventDefault();
      const n = currentNotepad();
      if (n) e.target.value = n.title;
      e.target.blur();
    }
  }

  /** The title is a plain heading until Edit is clicked; then the field replaces it and Edit turns into Save. */
  function setNotepadTitleEditing(on) {
    $('notepad-title').readOnly = !on;
    $('notepad-title').hidden = !on;
    $('notepad-name').hidden = on;
    $('edit-notepad-title').hidden = on;
    $('save-notepad-title').hidden = !on;
  }

  function startNotepadTitleEdit() {
    if (!currentNotepad()) return;
    setNotepadTitleEditing(true);
    const input = $('notepad-title');
    input.focus();
    input.select();
  }

  // Leaving the field ends editing. Its 'change' event (which saves) fires before 'blur'.
  const endNotepadTitleEdit = () => setNotepadTitleEditing(false);

  async function deleteNotepad() {
    const n = currentNotepad();
    if (!n) return;
    if (!(await confirmDialog('Delete notepad?', `"${n.title}" will be deleted permanently. This can't be undone.`, 'Delete'))) return;
    const session = notepadSession;
    // Its unsaved change goes with it: no save is started now, and one in flight finishes first,
    // so it can't arrive after the delete.
    const mine = () => state.notepadPending?.id === n.id;
    if (mine()) { clearTimeout(notepadTimer); notepadTimer = null; }
    while (notepadSaving) await notepadSaving;
    try {
      await api('DELETE', `/api/notepads/${n.id}`);
      if (session !== notepadSession) return;
      if (mine()) { clearTimeout(notepadTimer); notepadTimer = null; state.notepadPending = null; state.notepadError = null; }
      const list = notepads();
      const i = list.findIndex((x) => x.id === n.id);
      if (i !== -1) list.splice(i, 1);
      if (state.notepadId === n.id) {
        state.notepadId = (list[i] || list[i - 1])?.id || null;
        dropNotepadEditor();
      }
      renderNotepad();
      focusNotepad();
      toast('Notepad deleted');
    } catch (err) {
      if (session !== notepadSession) return;
      if (err.status !== 401) toast(err.message, true);
      // Not deleted: its unsaved change is saved after all.
      if (mine() && !notepadTimer) queueNotepadSave(n.id, state.notepadPending.html);
    }
  }

  // ---------- Sorting ----------
  function renderToolbar(p) {
    const sortBtn = $('sort-entries');
    sortBtn.classList.toggle('btn-primary', state.sorting);
    sortBtn.querySelector('.label').textContent = state.sorting ? 'Save order' : 'Sort';
    sortBtn.querySelector('.ico-sort').replaceChildren(icon(state.sorting ? 'check' : 'sort'));
    const count = activeEntries(p).length;
    sortBtn.disabled = !state.sorting && count < 2;
    sortBtn.title = state.sorting ? 'Save the new order' : (count < 2 ? 'Need at least two entries to sort' : 'Reorder entries');
    $('sort-cancel').hidden = !state.sorting;
    $('new-entry').hidden = state.sorting;
    $('entry-search').disabled = state.sorting;
    $('sort-hint').hidden = !state.sorting;
  }

  async function onSortClick() {
    const p = project(); if (!p) return;
    if (!state.sorting) {
      if (state.editing) {
        if (state.dirty && !(await guardDirty())) return;
        state.editing = null; state.draft = null; state.dirty = false;
      }
      state.entryQuery = ''; $('entry-search').value = '';
      state.sorting = true; state.sortDirty = false;
      renderMain();
      return;
    }
    const ids = [...$('entries').querySelectorAll('.sort-item')].map((el) => el.dataset.id);
    const btn = $('sort-entries');
    btn.disabled = true;
    try {
      if (state.sortDirty) {
        await api('PUT', `/api/projects/${p.id}/order`, { entryIds: ids });
        const byId = new Map(p.entries.map((e) => [e.id, e]));
        p.entries = [...ids.map((id) => byId.get(id)), ...archivedEntries(p)];
        p.updatedAt = new Date().toISOString();
        toast('Order saved');
      }
      state.sorting = false; state.sortDirty = false;
      render();
    } catch (err) {
      if (err.status !== 401) toast(err.message, true);
      btn.disabled = false;
    }
  }

  function cancelSort() {
    state.sorting = false; state.sortDirty = false;
    renderMain();
  }

  function refreshSortArrows() {
    const items = [...$('entries').querySelectorAll('.sort-item')];
    items.forEach((el, i) => {
      el.querySelector('.sort-up').disabled = i === 0;
      el.querySelector('.sort-down').disabled = i === items.length - 1;
      el.querySelector('.sort-pos').textContent = i + 1;
    });
  }

  function renderSortList(p) {
    const wrap = $('entries');
    wrap.replaceChildren(...activeEntries(p).map((e) => {
      const move = (dir) => {
        const sib = dir < 0 ? item.previousElementSibling : item.nextElementSibling;
        if (!sib) return;
        if (dir < 0) wrap.insertBefore(item, sib); else wrap.insertBefore(sib, item);
        state.sortDirty = true;
        refreshSortArrows();
        item.querySelector(dir < 0 ? '.sort-up' : '.sort-down').focus();
      };
      const count = (t) => e.values.filter((v) => v.type === t).length;
      const kvCount = count('kv'), textCount = count('text'), noteCount = count('note');
      const summary = [kvCount && `${kvCount} key/value`, textCount && `${textCount} text`, noteCount && plural(noteCount, 'note', 'notes')].filter(Boolean).join(' · ') || 'No values';
      const item = h('div', { class: 'sort-item', draggable: 'true', dataset: { id: e.id } },
        h('span', { class: 'sort-grip', title: 'Drag to move' }, icon('grip')),
        h('span', { class: 'sort-pos' }),
        h('div', { class: 'sort-text' }, h('strong', {}, e.header), h('span', {}, summary)),
        h('button', { type: 'button', class: 'icon-btn sort-up', title: 'Move up', 'aria-label': `Move ${e.header} up`, onclick: () => move(-1) }, icon('up')),
        h('button', { type: 'button', class: 'icon-btn sort-down', title: 'Move down', 'aria-label': `Move ${e.header} down`, onclick: () => move(1) }, icon('down')));
      item.addEventListener('dragstart', (ev) => {
        item.classList.add('dragging');
        ev.dataTransfer.effectAllowed = 'move';
        ev.dataTransfer.setData('text/plain', e.id);
      });
      item.addEventListener('dragend', () => { item.classList.remove('dragging'); refreshSortArrows(); });
      return item;
    }));
    refreshSortArrows();
  }

  $('entries').addEventListener('dragover', (ev) => {
    if (!state.sorting) return;
    const dragging = $('entries').querySelector('.sort-item.dragging');
    if (!dragging) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = 'move';
    const others = [...$('entries').querySelectorAll('.sort-item:not(.dragging)')];
    const after = others.find((el) => {
      const r = el.getBoundingClientRect();
      return ev.clientY < r.top + r.height / 2;
    });
    if (after) { if (dragging.nextElementSibling !== after) { $('entries').insertBefore(dragging, after); state.sortDirty = true; } }
    else if ($('entries').lastElementChild !== dragging) { $('entries').append(dragging); state.sortDirty = true; }
  });
  $('entries').addEventListener('drop', (ev) => { if (state.sorting) ev.preventDefault(); });

  function renderEntries(p) {
    if (state.sorting) return renderSortList(p);
    const wrap = $('entries');
    const q = state.entryQuery.trim();
    const nodes = [];
    if (state.editing === 'new') nodes.push(renderEditor(p, null));
    const shown = activeEntries(p).filter((e) => e.id === state.editing || entryMatches(e, q));
    for (const e of shown) nodes.push(e.id === state.editing ? renderEditor(p, e) : renderEntry(p, e, q));
    if (!nodes.length) {
      nodes.push(h('div', { class: 'entries-empty' },
        q ? [h('strong', {}, 'No matches'), `Nothing in this project matches "${q}".`]
          : [h('strong', {}, 'No entries yet'), 'Create your first entry to start recording.']));
    }

    const archived = archivedEntries(p).filter((e) => entryMatches(e, q));
    if (archived.length) {
      nodes.push(h('button', {
        type: 'button', class: 'archive-toggle' + (state.showArchivedEntries ? ' open' : ''),
        'aria-expanded': state.showArchivedEntries ? 'true' : 'false',
        onclick: () => { state.showArchivedEntries = !state.showArchivedEntries; renderEntries(p); },
      }, icon('chevron'), icon('archive'), `Archived entries (${archived.length})`));
      if (state.showArchivedEntries) for (const e of archived) nodes.push(renderEntry(p, e, q, true));
    }
    wrap.replaceChildren(...nodes);
  }

  /** Read-only rendering of an entry's values (used by cards and the history viewer). */
  function renderValues(values, q = '', withCopy = true) {
    const kvs = [], body = [];
    const copyBtn = (text, label) => {
      if (!withCopy) return null;
      const btn = h('button', { class: 'icon-btn copy-btn', title: label, 'aria-label': label }, icon('copy'));
      btn.addEventListener('click', () => copyText(text, btn));
      return btn;
    };
    // A hidden value is blurred until its eye button (or the blurred area) is clicked.
    // It hides again whenever the list is redrawn.
    // fill(show), when given, rebuilds the content on each toggle, so a concealed value can be
    // plain text (no href or title leaking the URL) and become links only once revealed.
    const conceal = (content, v, fill) => {
      if (!v.hidden) return [content, null];
      content.classList.add('secret', 'concealed');
      const btn = h('button', { type: 'button', class: 'icon-btn reveal-btn' });
      const set = (show) => {
        if (fill) content.replaceChildren(fill(show));
        content.classList.toggle('concealed', !show);
        content.setAttribute('aria-hidden', show ? 'false' : 'true');
        setIcon(btn, show ? 'eyeOff' : 'eye');
        btn.title = show ? 'Hide value' : 'Show hidden value';
        btn.setAttribute('aria-label', btn.title);
        btn.setAttribute('aria-pressed', show ? 'true' : 'false');
      };
      set(false);
      btn.addEventListener('click', (ev) => { ev.stopPropagation(); set(content.classList.contains('concealed')); });
      content.addEventListener('click', (ev) => {
        if (!content.classList.contains('concealed')) return;
        if (ev.target && ev.target.closest && ev.target.closest('a, .open-link-btn')) ev.preventDefault(); // a blurred link must not open
        set(true);
      });
      content.addEventListener('dblclick', (ev) => { if (content.classList.contains('secret')) ev.stopPropagation(); });
      return [content, btn];
    };
    const tools = (...btns) => (btns.some(Boolean) ? h('div', { class: 'val-tools' }, btns) : null);
    // Web addresses become links only in the live view, not in the history viewer.
    // A hidden value stays plain text while concealed and is linked only when revealed.
    const shown = (text) => (withCopy ? linkify(text, q) : highlight(text, q));
    const fillFor = (text) => (show) => (show ? shown(text) : highlight(text, q));
    const flushKv = () => { if (kvs.length) body.push(h('div', { class: 'kv-table' }, kvs.splice(0))); };
    for (const v of values) {
      if (v.type === 'kv') {
        const [val, reveal] = conceal(h('span', {}, v.hidden ? null : shown(v.value)), v, fillFor(v.value));
        kvs.push(h('div', { class: 'kv-row' },
          h('div', { class: 'kv-key' }, h('span', {}, highlight(v.key || '—', q)), v.key ? copyBtn(v.key, 'Copy key') : null),
          h('div', { class: 'kv-val' + (v.hidden ? ' is-hidden' : '') }, val, reveal, copyBtn(v.value, 'Copy value'))));
      } else if (v.type === 'note') {
        flushKv();
        const [val, reveal] = conceal(h('div', { class: 'rt-content' }, RichText.render(v.html, q)), v);
        body.push(h('div', { class: 'note-val' + (v.hidden ? ' is-hidden' : '') }, val, tools(reveal, copyBtn(RichText.toText(v.html), 'Copy note'))));
      } else if (v.type === 'break') {
        flushKv(); // a break ends the key/value table, so pairs before and after it are separate tables
        body.push(h('hr', { class: 'break-val' }));
      } else {
        flushKv();
        const [val, reveal] = conceal(h('div', {}, v.hidden ? null : shown(v.text)), v, fillFor(v.text));
        body.push(h('div', { class: 'text-val' + (v.hidden ? ' is-hidden' : '') }, val, tools(reveal, copyBtn(v.text, 'Copy text'))));
      }
    }
    flushKv();
    return body;
  }

  function renderEntry(p, e, q, archived = false) {
    const versions = (e.history || []).length;
    // History opens from the vN chip; keeping the action set the same size on every entry
    // keeps the time label in the same place.
    const actions = archived
      ? [h('button', { class: 'icon-btn', title: 'Restore', 'aria-label': 'Restore entry', onclick: () => unarchiveEntry(p, e) }, icon('restore')),
         h('button', { class: 'icon-btn danger', title: 'Delete permanently', 'aria-label': 'Delete entry permanently', onclick: () => deleteEntryForever(p, e) }, icon('trash'))]
      : [h('button', { class: 'icon-btn', title: 'Edit', 'aria-label': 'Edit entry', onclick: () => startEdit(e) }, icon('edit')),
         h('button', { class: 'icon-btn', title: 'Archive', 'aria-label': 'Archive entry', onclick: () => archiveEntry(p, e) }, icon('archive'))];
    const time = archived ? `archived ${relTime(e.archivedAt)}` : relTime(e.updatedAt);
    return h('article', { class: 'entry' + (archived ? ' archived' : '') },
      h('div', { class: 'entry-head' },
        h('h3', {}, highlight(e.header, q)),
        versions ? h('button', { class: 'version-chip', title: `Version history (${versions + 1} versions)`, 'aria-label': `Version history, ${versions + 1} versions`, onclick: () => openHistory(p, e) }, `v${versions + 1}`) : null,
        h('span', { class: 'entry-time', title: new Date(archived ? e.archivedAt : e.updatedAt).toLocaleString() }, time),
        h('div', { class: 'entry-actions' }, actions)),
      h('div', { class: 'entry-body', ondblclick: archived ? null : () => startEdit(e) }, renderValues(e.values, q)));
  }

  // ---------- Version history ----------
  function openHistory(p, e) {
    const versions = [
      { id: null, header: e.header, values: e.values, savedAt: e.updatedAt, current: true },
      ...(e.history || []),
    ];
    const total = versions.length;
    const list = h('div', { class: 'history-list' }, versions.map((v, i) => {
      const num = total - i;
      const preview = h('div', { class: 'history-preview' },
        h('h4', {}, v.header),
        v.values.length ? renderValues(v.values, '', false) : h('p', { class: 'muted tiny' }, 'No values'),
        v.current ? null : h('div', { class: 'history-actions' },
          h('button', { type: 'button', class: 'btn btn-sm btn-primary', onclick: () => restoreVersion(p, e, v) }, icon('restore'), 'Restore this version')));
      preview.hidden = i !== 0;
      const row = h('div', { class: 'history-item' + (i === 0 ? ' open' : '') },
        h('button', {
          type: 'button', class: 'history-row',
          onclick: () => { preview.hidden = !preview.hidden; row.classList.toggle('open', !preview.hidden); },
        },
          icon('chevron'),
          h('span', { class: 'history-num' }, `v${num}`),
          h('span', { class: 'history-title' }, v.header),
          v.current ? h('span', { class: 'current-pill' }, 'Current') : null,
          h('span', { class: 'history-time', title: new Date(v.savedAt).toLocaleString() },
            new Date(v.savedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }))),
        preview);
      return row;
    }));
    openModal({
      title: `History · ${e.header}`,
      wide: true,
      body: [h('p', {}, `${plural(total, 'version', 'versions')}. Each save keeps the previous version (up to 50). Restoring a version saves the current one to history first.`), list],
      actions: [h('button', { class: 'btn', onclick: () => closeModal(null) }, 'Close')],
    });
  }

  async function restoreVersion(p, e, v) {
    try {
      const updated = await api('POST', `/api/projects/${p.id}/entries/${e.id}/restore-version`, { versionId: v.id });
      Object.assign(e, updated);
      p.updatedAt = new Date().toISOString();
      closeModal(null);
      render();
      toast('Version restored');
    } catch (err) { if (err.status !== 401) toast(err.message, true); }
  }

  // ---------- Editor ----------
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));

  async function startEdit(entry) {
    if (state.editing && !(await guardDirty())) return;
    state.editing = entry ? entry.id : 'new';
    state.draft = entry
      ? { header: entry.header, values: entry.values.map((v) => ({ ...v })) }
      : { header: '', values: [{ id: uid(), type: 'text', text: '' }] };
    state.dirty = false;
    renderMain();
    setTimeout(() => {
      const el = document.querySelector('.entry.editing .header-input');
      if (el) { el.focus(); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    }, 20);
  }

  function cancelEdit() {
    state.editing = null; state.draft = null; state.dirty = false;
    renderMain();
  }

  function renderEditor(p, entry) {
    const d = state.draft;
    const markDirty = () => { state.dirty = true; };
    const card = h('article', { class: 'entry editing' });
    const header = h('input', {
      type: 'text', class: 'header-input', placeholder: 'Entry header', value: d.header, maxlength: '200',
      oninput: (ev) => { d.header = ev.target.value; markDirty(); },
    });
    const valuesWrap = h('div', { class: 'ed-values' });

    function autoGrow(t) { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 2, 400) + 'px'; }

    function drawValues(focusIdx) {
      valuesWrap.replaceChildren(...d.values.map((v, i) => {
        let fields;
        if (v.type === 'kv') {
          fields = h('div', { class: 'ed-fields kv' },
            h('input', { type: 'text', placeholder: 'Key', value: v.key, oninput: (ev) => { v.key = ev.target.value; markDirty(); } }),
            h('input', { type: 'text', class: 'val-input', placeholder: 'Value', value: v.value, oninput: (ev) => { v.value = ev.target.value; markDirty(); } }));
        } else if (v.type === 'note') {
          const ed = RichText.editor({
            html: v.html,
            onChange: (html) => { v.html = html; markDirty(); },
            askLink: (cur) => promptDialog(cur ? 'Edit link' : 'Add link', 'Web address (leave empty to remove the link)', cur || '', 'Apply'),
          });
          fields = h('div', { class: 'ed-fields' }, ed.el);
        } else if (v.type === 'break') {
          fields = h('div', { class: 'ed-fields break' }, h('hr', { class: 'break-val' }));
        } else {
          const ta = h('textarea', { placeholder: 'Write something…', oninput: (ev) => { v.text = ev.target.value; autoGrow(ev.target); markDirty(); } });
          ta.value = v.text;
          requestAnimationFrame(() => autoGrow(ta));
          fields = h('div', { class: 'ed-fields' }, ta);
        }
        const move = (dir) => {
          const j = i + dir;
          if (j < 0 || j >= d.values.length) return;
          [d.values[i], d.values[j]] = [d.values[j], d.values[i]];
          markDirty(); drawValues();
        };
        const hideLabel = v.hidden ? 'Hidden: shown blurred until revealed. Click to show normally' : 'Hide this value (show it blurred until revealed)';
        const isBreak = v.type === 'break';
        const badge = { kv: ['', 'Key'], text: [' text', 'Text'], note: [' note', 'Note'], break: [' break', 'Break'] }[v.type] || ['', 'Text'];
        return h('div', { class: 'ed-row' + (v.hidden ? ' is-hidden' : '') },
          h('span', { class: 'ed-type' },
            h('span', { class: 'badge' + badge[0] }, badge[1]),
            v.hidden ? h('span', { class: 'badge hidden-badge' }, 'Hidden') : null),
          fields,
          h('div', { class: 'ed-tools' },
            // A break has no content, so there is nothing to hide.
            isBreak ? null : h('button', {
              type: 'button', class: 'icon-btn hide-toggle' + (v.hidden ? ' on' : ''), title: hideLabel, 'aria-label': hideLabel,
              'aria-pressed': v.hidden ? 'true' : 'false',
              onclick: () => { if (v.hidden) delete v.hidden; else v.hidden = true; markDirty(); drawValues(); },
            }, icon(v.hidden ? 'eyeOff' : 'eye')),
            h('button', { type: 'button', class: 'icon-btn', title: 'Move up', 'aria-label': 'Move up', disabled: i === 0, onclick: () => move(-1) }, icon('up')),
            h('button', { type: 'button', class: 'icon-btn', title: 'Move down', 'aria-label': 'Move down', disabled: i === d.values.length - 1, onclick: () => move(1) }, icon('down')),
            h('button', { type: 'button', class: 'icon-btn danger', title: 'Remove', 'aria-label': 'Remove value', onclick: () => { d.values.splice(i, 1); markDirty(); drawValues(); } }, icon('x'))));
      }));
      if (focusIdx != null) valuesWrap.children[focusIdx]?.querySelector('input, textarea, [contenteditable]')?.focus();
    }
    drawValues();

    const add = (type) => {
      d.values.push(type === 'kv' ? { id: uid(), type, key: '', value: '' } : type === 'note' ? { id: uid(), type, html: '' } : type === 'break' ? { id: uid(), type } : { id: uid(), type, text: '' });
      markDirty(); drawValues(d.values.length - 1);
    };

    const saveBtn = h('button', { type: 'button', class: 'btn btn-primary', onclick: () => saveEntry(p, entry, saveBtn) }, 'Save');
    card.addEventListener('keydown', (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') { ev.preventDefault(); saveBtn.click(); }
      if (ev.key === 'Escape' && $('modal').hidden) { ev.preventDefault(); ev.stopPropagation(); guardDirty().then((ok) => ok && cancelEdit()); }
    });

    card.append(h('div', { class: 'editor' },
      header,
      valuesWrap,
      h('div', { class: 'ed-add' },
        h('button', { type: 'button', class: 'btn btn-sm', onclick: () => add('kv') }, icon('plus'), 'Key / value'),
        h('button', { type: 'button', class: 'btn btn-sm', onclick: () => add('text') }, icon('plus'), 'Text'),
        h('button', { type: 'button', class: 'btn btn-sm', onclick: () => add('note') }, icon('plus'), 'Note'),
        h('button', { type: 'button', class: 'btn btn-sm', onclick: () => add('break') }, icon('plus'), 'Break')),
      h('div', { class: 'ed-foot' },
        h('span', { class: 'hint' }, h('kbd', {}, 'Ctrl'), ' + ', h('kbd', {}, 'Enter'), ' to save · ', h('kbd', {}, 'Esc'), ' to cancel'),
        h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => guardDirty().then((ok) => ok && cancelEdit()) }, 'Cancel'),
        saveBtn)));
    return card;
  }

  async function saveEntry(p, entry, btn) {
    const d = state.draft;
    // Drop completely empty rows. A break has no text but is never empty.
    const values = d.values
      .map((v) => (v.type === 'note' ? { ...v, html: RichText.sanitize(v.html) } : v))
      .filter((v) => v.type === 'break' || (v.type === 'kv' ? v.key.trim() || v.value.trim() : valueText(v).trim()));
    btn.disabled = true;
    try {
      if (entry) {
        const updated = await api('PATCH', `/api/projects/${p.id}/entries/${entry.id}`, { header: d.header, values });
        Object.assign(entry, updated);
      } else {
        const created = await api('POST', `/api/projects/${p.id}/entries`, { header: d.header, values });
        p.entries.unshift(created);
      }
      p.updatedAt = new Date().toISOString();
      state.editing = null; state.draft = null; state.dirty = false;
      render();
      toast(entry ? 'Entry saved' : 'Entry created');
    } catch (err) {
      if (err.status !== 401) toast(err.message, true);
      btn.disabled = false;
    }
  }

  async function archiveEntry(p, e) {
    try {
      const updated = await api('POST', `/api/projects/${p.id}/entries/${e.id}/archive`);
      Object.assign(e, updated);
      p.updatedAt = new Date().toISOString();
      render();
      toast('Entry archived', false, { label: 'Undo', onClick: () => unarchiveEntry(p, e) });
    } catch (err) { if (err.status !== 401) toast(err.message, true); }
  }

  async function unarchiveEntry(p, e) {
    try {
      const updated = await api('POST', `/api/projects/${p.id}/entries/${e.id}/unarchive`);
      Object.assign(e, updated);
      p.entries = [e, ...p.entries.filter((x) => x.id !== e.id)];
      p.updatedAt = new Date().toISOString();
      if (!archivedEntries(p).length) state.showArchivedEntries = false;
      render();
      toast('Entry restored');
    } catch (err) { if (err.status !== 401) toast(err.message, true); }
  }

  async function deleteEntryForever(p, e) {
    if (!(await confirmDialog('Delete permanently?', `"${e.header}" and its version history will be deleted for good. This can't be undone.`, 'Delete forever'))) return;
    try {
      await api('DELETE', `/api/projects/${p.id}/entries/${e.id}`);
      p.entries = p.entries.filter((x) => x.id !== e.id);
      p.updatedAt = new Date().toISOString();
      if (!archivedEntries(p).length) state.showArchivedEntries = false;
      render();
      toast('Entry deleted permanently');
    } catch (err) { if (err.status !== 401) toast(err.message, true); }
  }

  // ---------- Projects ----------
  async function newProject() {
    if (!(await guardDirty())) return;
    const name = await promptDialog('New project', 'Project name', '', 'Create');
    if (name == null || !name.trim()) return;
    try {
      const p = await api('POST', '/api/projects', { name });
      state.data.projects.push(p);
      state.projectId = p.id;
      state.view = 'project';
      localStorage.setItem('lastProject', p.id);
      state.editing = null;
      render();
      toast('Project created');
    } catch (err) { if (err.status !== 401) toast(err.message, true); }
  }

  async function renameProject() {
    const p = project(); if (!p) return;
    const name = await promptDialog('Rename project', 'Project name', p.name);
    if (name == null || !name.trim() || name.trim() === p.name) return;
    try {
      const updated = await api('PATCH', `/api/projects/${p.id}`, { name });
      p.name = updated.name; p.updatedAt = updated.updatedAt;
      render();
      toast('Project renamed');
    } catch (err) { if (err.status !== 401) toast(err.message, true); }
  }

  async function duplicateProject(p) {
    if (!(await guardDirty())) return;
    const name = await promptDialog('Duplicate project', 'Name for the copy', `${p.name} (copy)`, 'Duplicate');
    if (name == null) return;
    try {
      const copy = await api('POST', `/api/projects/${p.id}/duplicate`, { name });
      state.data.projects.push(copy);
      state.projectId = copy.id;
      state.view = 'project';
      state.editing = null; state.draft = null;
      state.entryQuery = ''; $('entry-search').value = '';
      localStorage.setItem('lastProject', copy.id);
      render();
      toast(`Duplicated as "${copy.name}"`);
    } catch (err) { if (err.status !== 401) toast(err.message, true); }
  }

  async function archiveProject() {
    const p = project(); if (!p) return;
    if (!(await guardDirty())) return;
    try {
      const updated = await api('POST', `/api/projects/${p.id}/archive`);
      Object.assign(p, updated);
      state.projectId = null;
      state.view = 'home';
      state.editing = null; state.draft = null; state.dirty = false;
      render();
      toast(`"${p.name}" archived`, false, { label: 'Undo', onClick: () => unarchiveProject(p, true) });
    } catch (err) { if (err.status !== 401) toast(err.message, true); }
  }

  async function unarchiveProject(p, reopen = false) {
    try {
      const updated = await api('POST', `/api/projects/${p.id}/unarchive`);
      Object.assign(p, updated);
      if (!archivedProjects().length) state.showArchivedProjects = false;
      if (reopen) { state.projectId = p.id; state.view = 'project'; }
      render();
      toast(`"${p.name}" restored`);
    } catch (err) { if (err.status !== 401) toast(err.message, true); }
  }

  async function deleteProjectForever(p) {
    const n = p.entries.length;
    const ok = await confirmDialog('Delete project permanently?',
      `"${p.name}" and all ${plural(n, 'entry', 'entries')} (including archived entries and history) will be deleted for good. This can't be undone.`, 'Delete forever');
    if (!ok) return;
    try {
      await api('DELETE', `/api/projects/${p.id}`);
      state.data.projects = state.data.projects.filter((x) => x.id !== p.id);
      if (!archivedProjects().length) state.showArchivedProjects = false;
      render();
      toast('Project deleted permanently');
    } catch (err) { if (err.status !== 401) toast(err.message, true); }
  }

  async function stopApp() {
    if (state.dirty && !(await confirmDialog('Discard changes?', 'You have an unsaved entry. Stop anyway?', 'Stop'))) return;
    await flushNotepad();
    try { await api('POST', '/api/shutdown'); } catch { /* server may already be gone */ }
    closeModal(null);
    state.data = null; state.dirty = false;
    document.body.replaceChildren(h('section', { class: 'auth' },
      h('div', { class: 'auth-card' },
        h('div', { class: 'auth-logo' }, icon('lock')),
        h('h1', {}, 'Notes526 stopped'),
        h('p', { class: 'muted' }, 'The vault is locked and the server has shut down. You can close this tab.'))));
  }

  // ---------- Settings ----------
  function aboutPanel() {
    const st = state.serverStatus || {};
    const idle = st.idleMinutes ?? 15;
    const fact = (title, text) => h('li', {}, h('strong', {}, title), h('span', {}, text));
    const key = (k) => h('kbd', {}, k);
    const shortcut = (keys, label) => h('div', { class: 'about-key' }, h('span', { class: 'about-keys' }, keys.flatMap((k, i) => (i ? [' + ', key(k)] : [key(k)]))), h('span', {}, label));
    return [
      h('div', { class: 'about-hero' },
        h('div', { class: 'about-logo' }, icon('lock')),
        h('div', {},
          h('div', { class: 'about-name' }, 'Notes526'),
          h('div', { class: 'about-version' }, `Version ${st.version ?? '?'} · data format ${st.schema ?? '?'}`),
          h('p', { class: 'about-tag' }, 'Encrypted project notes, stored only on this computer.'))),
      h('h4', {}, 'How your notes are protected'),
      h('ul', { class: 'about-facts' },
        fact('Encrypted file', 'All notes live in one file encrypted with AES-256-GCM using a random key. Every save uses a fresh random IV.'),
        fact('Locked by your password', 'That key is stored only in locked form, using a key made from your password with scrypt. The password itself is never stored.'),
        fact('Recovery code', st.recovery
          ? 'A second locked copy of the key opens with your recovery code, so a forgotten password can be reset. Keep the code private.'
          : 'Not set up. Without it, a forgotten password means the notes can\'t be opened. Set one up in Settings › Security.'),
        fact('Key in memory only', state.data?.settings?.autoLock !== false
          ? `While unlocked the key exists only in the running app. It locks after ${idle} minutes idle, or when you press Lock.`
          : 'While unlocked the key exists only in the running app. Auto-lock is off, so it only locks when you press Lock or stop the app.'),
        fact('Local only', 'The app listens on 127.0.0.1, so other computers can\'t reach it. Nothing is sent anywhere.'),
        fact('Backups', 'Copying the data folder protects against a lost, damaged or deleted file. A backup opens with the password, or recovery code, that was in use when it was made.')),
      h('h4', { class: 'settings-gap' }, 'Keyboard shortcuts'),
      h('div', { class: 'about-keys-grid' },
        shortcut(['N'], 'New entry'),
        shortcut(['/'], 'Search entries'),
        shortcut(['Ctrl', 'Enter'], 'Save entry'),
        shortcut(['Esc'], 'Cancel / close'),
        shortcut(['Ctrl', 'L'], 'Lock'),
        shortcut(['Ctrl', 'K'], 'Add link in a note')),
      h('p', { class: 'version-line about-foot' }, 'Made with Node.js, no third-party dependencies.'),
    ];
  }

  // Auto-lock On/Off (Settings › Security). Saved in the vault, so the server enforces it.
  function autoLockControl() {
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Auto-lock' });
    const draw = (on) => {
      seg.replaceChildren(...[[true, 'On'], [false, 'Off']].map(([value, label]) =>
        h('button', { type: 'button', class: on === value ? 'on' : '', onclick: () => choose(value) }, label)));
    };
    const choose = async (autoLock) => {
      const before = state.data?.settings?.autoLock !== false;
      if (autoLock === before) return;
      draw(autoLock);
      try {
        const settings = await api('PUT', '/api/settings', { autoLock });
        if (state.data) state.data.settings = settings;
        draw(settings.autoLock !== false);
        toast(autoLock ? 'Auto-lock on' : 'Auto-lock off');
      } catch (ex) {
        draw(before);
        if (ex.status !== 401) toast(ex.message, true);
      }
    };
    draw(state.data?.settings?.autoLock !== false);
    return seg;
  }

  function openSettings() {
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Theme' });
    const drawSeg = () => {
      seg.replaceChildren(...['system', 'light', 'dark'].map((t) =>
        h('button', { type: 'button', class: currentTheme() === t ? 'on' : '', onclick: () => { localStorage.setItem('theme', t); applyTheme(); drawSeg(); } },
          t[0].toUpperCase() + t.slice(1))));
    };
    drawSeg();

    const cur = h('input', { type: 'password', autocomplete: 'current-password' });
    const nw = h('input', { type: 'password', autocomplete: 'new-password', minlength: '8' });
    const nw2 = h('input', { type: 'password', autocomplete: 'new-password' });
    const err = h('p', { class: 'error' });
    const changeBtn = h('button', { type: 'submit', class: 'btn btn-primary' }, 'Change password');
    const form = h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        err.textContent = '';
        if (nw.value.length < 8) { err.textContent = 'New password must be at least 8 characters.'; return; }
        if (nw.value !== nw2.value) { err.textContent = 'New passwords do not match.'; return; }
        changeBtn.disabled = true; changeBtn.textContent = 'Re-encrypting…';
        try {
          await api('POST', '/api/change-password', { currentPassword: cur.value, newPassword: nw.value }, { authCall: true });
          closeModal(true);
          toast('Password changed');
        } catch (ex) {
          err.textContent = ex.message;
        } finally {
          changeBtn.disabled = false; changeBtn.textContent = 'Change password';
        }
      },
    },
      h('label', { class: 'field' }, h('span', {}, 'Current password'), cur),
      h('label', { class: 'field' }, h('span', {}, 'New password'), nw),
      h('label', { class: 'field' }, h('span', {}, 'Confirm new password'), nw2),
      err,
      h('div', { class: 'modal-actions' }, changeBtn));

    // Recovery code: status plus set up / replace / remove (each asks for the current password).
    const recoveryBox = h('div', { class: 'recovery-box' });
    function drawRecovery(hasCode, createdAt) {
      const status = hasCode
        ? h('div', { class: 'recovery-status on' }, icon('key'), h('div', {},
            h('strong', {}, 'Recovery code is set up'),
            h('span', {}, createdAt ? `Created ${new Date(createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}. ` : '', 'If you forget your password, use it on the unlock screen to set a new one.')))
        : h('div', { class: 'recovery-status off' }, icon('alert'), h('div', {},
            h('strong', {}, 'No recovery code'),
            h('span', {}, 'If you forget your password, your notes can\'t be opened. Set up a code and store it somewhere safe.')));
      const ask = (label, danger, run) => {
        const pw = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Current password' });
        const err = h('p', { class: 'error' });
        const go = h('button', { type: 'submit', class: `btn btn-sm ${danger ? 'btn-danger' : 'btn-primary'}` }, label);
        const form = h('form', {
          class: 'recovery-confirm',
          onsubmit: async (e) => {
            e.preventDefault();
            err.textContent = '';
            go.disabled = true;
            try { await run(pw.value); } catch (ex) { err.textContent = ex.message; go.disabled = false; pw.select(); }
          },
        }, h('label', { class: 'field' }, h('span', {}, 'Confirm with your current password'), pw),
          err,
          h('div', { class: 'recovery-buttons' },
            h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => drawRecovery(hasCode, createdAt) }, 'Cancel'), go));
        recoveryBox.replaceChildren(status, form);
        setTimeout(() => pw.focus(), 20);
      };
      const create = (pw) => api('POST', '/api/recovery', { currentPassword: pw }, { authCall: true }).then(async (r) => {
        if (state.serverStatus) state.serverStatus.recovery = true;
        await showRecoveryCode(r.recoveryCode, {
          title: hasCode ? 'Your new recovery code' : 'Save your recovery code',
          intro: hasCode
            ? 'Your old recovery code no longer works. Store this one safely. It is shown only now.'
            : 'If you ever forget your password, this code lets you set a new one. It is shown only now.',
        });
        toast(hasCode ? 'Recovery code replaced' : 'Recovery code set up');
      });
      const buttons = hasCode
        ? [h('button', { type: 'button', class: 'btn btn-sm', onclick: () => ask('Replace code', false, create) }, 'Replace code'),
           h('button', { type: 'button', class: 'btn btn-sm btn-ghost danger-text', onclick: () => ask('Remove code', true, (pw) => api('POST', '/api/recovery/remove', { currentPassword: pw }, { authCall: true }).then(() => {
             if (state.serverStatus) state.serverStatus.recovery = false;
             drawRecovery(false, null);
             toast('Recovery code removed');
           })) }, 'Remove')]
        : [h('button', { type: 'button', class: 'btn btn-sm btn-primary', onclick: () => ask('Create code', false, create) }, icon('key'), 'Set up recovery code')];
      recoveryBox.replaceChildren(status, h('div', { class: 'recovery-buttons start' }, buttons));
    }
    drawRecovery(!!state.serverStatus?.recovery, null);

    const locationBox = h('div', { class: 'location-list' }, h('p', { class: 'muted tiny' }, 'Loading…'));
    api('GET', '/api/info').then((info) => {
      const row = (label, value, title) => {
        const btn = h('button', { type: 'button', class: 'icon-btn copy-btn', title: `Copy ${label.toLowerCase()}`, 'aria-label': `Copy ${label.toLowerCase()}` }, icon('copy'));
        btn.addEventListener('click', () => copyText(value, btn));
        return h('div', { class: 'location-row' },
          h('span', { class: 'location-label' }, label),
          h('code', { class: 'location-path', title: title || value }, value),
          btn);
      };
      if (info.recoveryCreatedAt !== undefined && !recoveryBox.querySelector('form')) drawRecovery(!!info.recoveryCreatedAt, info.recoveryCreatedAt);
      const started = new Date(info.startedAt);
      locationBox.replaceChildren(
        row('App folder', info.appDir),
        row('Notes file', info.vaultFile),
        h('p', { class: 'muted tiny location-meta' },
          `Process ${info.pid} · Node ${info.node} · running since ${started.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`));
    }).catch((err) => {
      if (err.status === 401) return;
      locationBox.replaceChildren(h('p', { class: 'muted tiny' },
        err.status === 404 ? 'Restart Notes526 to see this (the running server is an older version).' : `Couldn't load: ${err.message}`));
    });

    const sections = [
      { id: 'appearance', label: 'Appearance', body: [
        h('h4', {}, 'Theme'),
        h('p', { class: 'tiny' }, 'System follows your Windows light or dark setting.'),
        seg,
        h('h4', { class: 'settings-gap' }, 'Colour'),
        h('p', { class: 'tiny' }, 'Accent colour for buttons, highlights and the logo.'),
        accentPicker()] },
      { id: 'security', label: 'Security', body: [
        h('h4', {}, 'Auto-lock'),
        h('p', { class: 'tiny' }, `Lock the vault after ${state.serverStatus?.idleMinutes ?? 15} minutes without activity.`),
        autoLockControl(),
        h('h4', { class: 'settings-gap' }, 'Recovery code'),
        h('p', { class: 'tiny' }, 'A code, shown only once, that lets you set a new password if you forget the current one.'),
        recoveryBox,
        h('h4', { class: 'settings-gap' }, 'Change password'),
        h('p', { class: 'tiny' }, 'Your recovery code keeps working after a password change.'),
        form] },
      { id: 'app', label: 'App', body: [
        h('h4', {}, 'Stop Notes526'),
        h('p', { class: 'tiny' }, 'Locks the vault and shuts down the background server. Start it again from the launch page.'),
        h('button', { type: 'button', class: 'btn btn-danger', onclick: stopApp }, 'Stop Notes526'),
        h('h4', { class: 'settings-gap' }, 'Location'),
        h('p', { class: 'tiny' }, 'Where the running copy of Notes526 is installed and where it keeps your notes.'),
        locationBox] },
      { id: 'about', label: 'About', body: aboutPanel() },
    ];
    const tabs = sections.map((s) => h('button', {
      type: 'button', role: 'tab', class: 'settings-tab', id: `stab-${s.id}`, 'aria-controls': `spanel-${s.id}`,
      onclick: () => select(s.id),
    }, s.label));
    const panels = sections.map((s) => h('div', { class: 'settings-panel', role: 'tabpanel', id: `spanel-${s.id}`, 'aria-labelledby': `stab-${s.id}` }, s.body));
    function select(id, focus = false) {
      state.settingsTab = id;
      sections.forEach((s, i) => {
        const on = s.id === id;
        tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
        tabs[i].tabIndex = on ? 0 : -1;
        panels[i].hidden = !on;
        if (on && focus) tabs[i].focus();
      });
    }
    const tablist = h('div', { class: 'settings-tabs', role: 'tablist', 'aria-label': 'Settings sections' }, tabs);
    tablist.addEventListener('keydown', (e) => {
      const i = sections.findIndex((s) => s.id === state.settingsTab);
      const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: sections.length - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      select(sections[(next + sections.length) % sections.length].id, true);
    });
    select(sections.some((s) => s.id === state.settingsTab) ? state.settingsTab : 'appearance');

    openModal({
      title: 'Settings',
      settings: true,
      body: [tablist, ...panels],
      actions: [h('button', { class: 'btn', onclick: () => closeModal(null) }, 'Close')],
    });
    setTimeout(() => tabs.find((t) => t.tabIndex === 0)?.focus(), 40);
  }

  // ---------- Wire up ----------
  setIcon($('new-project'), 'plus');
  setIcon($('rename-project'), 'edit');
  setIcon($('archive-project'), 'archive');
  setIcon($('duplicate-project'), 'copy');
  setIcon($('open-settings'), 'gear');
  document.querySelector('.ico-lock').replaceChildren(icon('lock'));
  document.querySelector('.update-ico').replaceChildren(icon('alert'));
  document.querySelectorAll('.ico-plus').forEach((el) => el.replaceChildren(icon('plus')));
  document.querySelector('#nav-home .nav-ico').replaceChildren(icon('home'));
  document.querySelector('#nav-notepad .nav-ico').replaceChildren(icon('notepad'));
  document.querySelector('.section-ico.star').replaceChildren(icon('starFill'));
  document.querySelector('.section-ico:not(.star)').replaceChildren(icon('folder'));
  document.querySelector('.ico-sort').replaceChildren(icon('sort'));
  document.querySelector('.brand-mark').replaceChildren(icon('lock'));

  $('new-project').addEventListener('click', newProject);
  $('home-new-project').addEventListener('click', newProject);
  $('nav-home').addEventListener('click', goHome);
  $('nav-notepad').addEventListener('click', openNotepad);
  setIcon($('new-notepad'), 'plus');
  setIcon($('delete-notepad'), 'trash');
  $('new-notepad').addEventListener('click', newNotepad);
  $('notepad-empty-new').addEventListener('click', newNotepad);
  $('delete-notepad').addEventListener('click', deleteNotepad);
  $('notepad-title').addEventListener('change', saveNotepadTitle);
  $('notepad-title').addEventListener('keydown', onNotepadTitleKey);
  $('notepad-title').addEventListener('blur', endNotepadTitleEdit);
  setIcon($('edit-notepad-title'), 'edit');
  setIcon($('save-notepad-title'), 'check');
  $('edit-notepad-title').addEventListener('click', startNotepadTitleEdit);
  // Keep the focus in the field on mousedown, so the click lands on Save before blur swaps the buttons.
  $('save-notepad-title').addEventListener('mousedown', (e) => e.preventDefault());
  $('save-notepad-title').addEventListener('click', () => $('notepad-title').blur());
  document.querySelector('.brand').addEventListener('click', goHome);
  $('fav-project').addEventListener('click', () => { const p = project(); if (p) toggleFavorite(p); });
  $('sort-entries').addEventListener('click', onSortClick);
  $('sort-cancel').addEventListener('click', cancelSort);
  $('rename-project').addEventListener('click', renameProject);
  $('archive-project').addEventListener('click', archiveProject);
  $('duplicate-project').addEventListener('click', () => { const p = project(); if (p) duplicateProject(p); });
  $('archived-toggle').addEventListener('click', () => { state.showArchivedProjects = !state.showArchivedProjects; renderHome(); });
  document.querySelector('#archived-toggle .toggle-ico').replaceChildren(icon('chevron'), icon('archive'));
  $('new-entry').addEventListener('click', () => startEdit(null));
  $('open-settings').addEventListener('click', openSettings);
  $('project-search').addEventListener('input', (e) => { state.projectQuery = e.target.value; renderSidebar(); });
  $('entry-search').addEventListener('input', (e) => { state.entryQuery = e.target.value; const p = project(); if (p) renderEntries(p); });

  document.addEventListener('keydown', (e) => {
    if (!$('modal').hidden) {
      if (e.key === 'Escape' && !modalLocked) closeModal(null);
      return;
    }
    if ($('app').hidden) return;
    // Formatted editors (notes, the notepad) are contenteditable, not INPUT/TEXTAREA.
    // Check the event target too: activeElement can be stale or an ancestor of the edited node.
    const isField = (el) => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || !!el.isContentEditable
      || !!el.closest?.('[contenteditable="true"], [contenteditable=""]'));
    const typing = isField(e.target) || isField(document.activeElement);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') { e.preventDefault(); lockNow(); return; }
    if (typing) {
      if (e.key === 'Escape' && document.activeElement.type === 'search') { document.activeElement.value = ''; document.activeElement.dispatchEvent(new Event('input')); document.activeElement.blur(); }
      return;
    }
    if (e.key === '/') { e.preventDefault(); $('entry-search').focus(); }
    else if (e.key === 'Escape' && state.sorting) { cancelSort(); }
    // Not while an entry editor is open: a stray N would ask to discard the edits.
    else if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey && !state.editing && state.view === 'project' && !state.sorting && project()) { e.preventDefault(); startEdit(null); }
  });

  window.addEventListener('beforeunload', (e) => { if (state.dirty || notepadBusy()) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- Updates ----------
  // boot: what this page loaded with. If the server's page files change later, this tab is stale.
  const boot = { assets: null, bootId: null };
  let restarting = false;

  function showBanner(text, actionLabel, onAction) {
    $('update-text').replaceChildren(...[].concat(text));
    const btn = $('update-action');
    btn.hidden = !actionLabel;
    btn.disabled = false;
    if (actionLabel) { btn.textContent = actionLabel; btn.onclick = onAction; }
    $('update-banner').hidden = false;
  }

  const safeToReload = () => !state.dirty && !state.sorting && !notepadBusy() && $('modal').hidden;

  function handleStatus(s) {
    state.serverStatus = s;
    if (!$('auth').hidden) renderAuthWarning();
    if (restarting) return;
    if (boot.assets === null) { boot.assets = s.assets ?? ''; boot.bootId = s.bootId ?? ''; }

    // 1) Server is running older code than what's on disk → it needs a restart.
    //    (Servers that predate this check don't send the flag at all: treat as outdated.)
    if (s.restartRequired !== false) {
      if (s.canRestart) {
        showBanner([h('strong', {}, 'A new version of Notes526 is installed.'), ' Restart to finish updating — your vault will lock and you\'ll unlock it again.'],
          'Restart now', restartNow);
      } else {
        showBanner([h('strong', {}, 'Notes526 was updated.'), ' Restart the server to finish: press ', h('kbd', {}, 'Ctrl'), '+', h('kbd', {}, 'C'),
          ' in the terminal and run ', h('code', {}, 'npm start'), ', or stop it and start again from ', h('em', {}, 'Notes526.html'), '.']);
      }
      return;
    }

    // 2) This tab loaded older page files than the server now has → reload it.
    if (s.assets && boot.assets && s.assets !== boot.assets) {
      if (safeToReload()) { location.reload(); return; }
      showBanner([h('strong', {}, 'A new version of this page is available.'), ' Save or cancel what you\'re doing, then reload.'],
        'Reload', () => { if (!state.dirty || confirm('Discard your unsaved changes and reload?')) { state.dirty = false; location.reload(); } });
      return;
    }
    $('update-banner').hidden = true;
  }

  async function restartNow() {
    if (!(await guardDirty())) return;
    await flushNotepad();
    restarting = true;
    const btn = $('update-action');
    btn.disabled = true;
    showBanner([h('span', { class: 'spinner-sm' }), h('strong', {}, 'Restarting Notes526…'), ' This takes a few seconds.']);
    const oldBoot = state.serverStatus?.bootId;
    try {
      await api('POST', '/api/restart', null, { authCall: true });
    } catch (err) {
      restarting = false;
      showBanner([h('strong', {}, 'Couldn\'t restart automatically.'), ' ' + err.message]);
      return;
    }
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 600));
      try {
        const s = await fetch('/api/status', { cache: 'no-store' }).then((r) => r.json());
        if (s.bootId && s.bootId !== oldBoot) { state.dirty = false; location.reload(); return; }
      } catch { /* still starting */ }
    }
    restarting = false;
    showBanner([h('strong', {}, 'The server didn\'t come back.'), ' Start it again from ', h('em', {}, 'Notes526.html'), ' or with ', h('code', {}, 'npm start'), '.']);
  }

  async function pollStatus() {
    if (document.hidden || restarting) return;
    try {
      const s = await api('GET', '/api/status', null, { authCall: true });
      handleStatus(s);
      if (!$('app').hidden && !s.unlocked) { showAuth('unlock'); toast('Vault locked'); }
    } catch { /* server offline */ }
  }
  // Check every 30s, and as soon as the tab is focused again.
  setInterval(pollStatus, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pollStatus(); });

  // ---------- Boot ----------
  applyTheme();
  applyAccent();
  (async () => {
    try {
      const s = await api('GET', '/api/status', null, { authCall: true });
      handleStatus(s);
      if (!s.initialized) showAuth('setup');
      else if (!s.unlocked) showAuth('unlock');
      else await enterApp();
    } catch {
      document.body.replaceChildren(h('p', { class: 'muted' }, 'Cannot reach the Notes526 server. Start it with "npm start".'));
    }
  })();
})();
