'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Vault, DEFAULT_KDF } = require('./lib/vault');
const store = require('./lib/store');
const { migrate, CURRENT_SCHEMA } = require('./lib/migrate');

const IDLE_MS = 15 * 60 * 1000;
const MIN_PASSWORD = 8;
const MAX_BODY = 5 * 1024 * 1024;
const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Fingerprint of the server-side code. If the files on disk change while the server
// is running (e.g. after an update), the browser is told to ask for a restart.
const CODE_FILES = [
  __filename,
  path.join(__dirname, 'package.json'),
  ...['vault.js', 'store.js', 'migrate.js'].map((f) => path.join(__dirname, 'lib', f)),
];
function serverCodeHash() {
  const h = crypto.createHash('sha256');
  for (const f of CODE_FILES) {
    try { h.update(fs.readFileSync(f)); } catch { h.update(`missing:${f}`); }
  }
  return h.digest('hex');
}

function readAppVersion() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version || '0.0.0'; } catch { return '0.0.0'; }
}

// Fingerprint of the browser-side files. A page that loaded older files than the ones
// on disk now knows it's stale and reloads itself.
function publicAssetsHash() {
  const h = crypto.createHash('sha256');
  try {
    for (const name of fs.readdirSync(PUBLIC_DIR).sort()) {
      const full = path.join(PUBLIC_DIR, name);
      if (fs.statSync(full).isFile()) { h.update(name); h.update(fs.readFileSync(full)); }
    }
  } catch { /* ignore */ }
  return h.digest('hex').slice(0, 16);
}

function createApp({ dataDir = path.join(__dirname, 'data'), kdf = DEFAULT_KDF, idleMs = IDLE_MS, onShutdown = () => {}, onRestart = null, controlToken = null, codeHash = serverCodeHash, assetsHash = publicAssetsHash } = {}) {
  const vault = new Vault(dataDir, kdf);

  // The vault lives in dataDir, so the app is useless if it can't write there
  // (for example when it's installed under C:\Program Files). Check at start so the page can warn early.
  const checkWritable = () => {
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      const probe = path.join(dataDir, `.write-test-${crypto.randomBytes(6).toString('hex')}`);
      fs.writeFileSync(probe, '');
      fs.unlinkSync(probe);
      return true;
    } catch {
      return false;
    }
  };
  let writable = checkWritable();
  const cantSaveMessage = () => `Notes526 can't save to ${path.resolve(dataDir)}. Windows won't let it write there `
    + '(folders under C:\\Program Files are read-only). Move the app to a folder you can write to, '
    + 'such as C:\\Apps\\Notes526, and run "Install Notes526.cmd" there.';
  const loadedHash = codeHash();
  const version = readAppVersion();
  const bootId = crypto.randomBytes(8).toString('hex');
  const startedAt = new Date().toISOString();
  let data = null;
  let session = null; // { token, timer }

  function lock() {
    if (session) clearTimeout(session.timer);
    session = null;
    data = null;
    vault.lock();
  }

  // (Re)starts the idle timer, or leaves none running when auto-lock is turned off.
  function armIdleTimer() {
    clearTimeout(session.timer);
    if (store.autoLockEnabled(data)) {
      session.timer = setTimeout(lock, idleMs);
      session.timer.unref?.();
    } else {
      session.timer = null;
    }
  }

  function startSession() {
    if (session) clearTimeout(session.timer);
    const token = crypto.randomBytes(32).toString('hex');
    session = { token, timer: null };
    armIdleTimer();
    return token;
  }

  function touch() {
    armIdleTimer();
  }

  function cookieToken(req) {
    const m = /(?:^|;\s*)sid=([a-f0-9]+)/.exec(req.headers.cookie || '');
    return m ? m[1] : null;
  }

  function authed(req) {
    const t = cookieToken(req);
    if (!session || !t || !vault.isUnlocked) return false;
    const a = Buffer.from(t), b = Buffer.from(session.token);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  function requireAuth(req) {
    if (!authed(req)) throw new HttpError(401, 'Locked');
    touch();
  }

  function setCookie(res, token) {
    const v = token ? `sid=${token}; HttpOnly; SameSite=Strict; Path=/` : 'sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0';
    res.setHeader('Set-Cookie', v);
  }

  function checkPassword(pw) {
    if (typeof pw !== 'string' || pw.length < MIN_PASSWORD) {
      throw new HttpError(400, `Password must be at least ${MIN_PASSWORD} characters`);
    }
  }

  function persist() { vault.save(data); }

  // After opening the vault: bring the data up to the current format (with an encrypted backup).
  function upgradeOpenedData() {
    try {
      const { from, changed } = migrate(data);
      if (changed) {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        fs.copyFileSync(vault.file, path.join(dataDir, `vault-schema${from}-${stamp}.bak`));
        vault.save(data);
      }
    } catch (e) {
      lock();
      if (e.message === 'SCHEMA_TOO_NEW') {
        throw new HttpError(409, `This vault was saved by a newer version of Notes526 (data format ${e.schema}). Update the app to open it.`);
      }
      throw e;
    }
  }

  const routes = [
    ['GET', /^\/api\/status$/, (req) => ({
      initialized: vault.exists(),
      unlocked: authed(req),
      idleMinutes: Math.round(idleMs / 60000),
      restartRequired: codeHash() !== loadedHash,
      canRestart: typeof onRestart === 'function',
      version,
      bootId,
      assets: assetsHash(),
      schema: CURRENT_SCHEMA,
      recovery: vault.exists() && vault.hasRecovery(),
      writable: writable || (writable = checkWritable()),
      dataDir: path.resolve(dataDir),
    })],

    // Restarts the server process so updated code takes effect. Locks the vault.
    // No session needed (it may be locked); the Origin check below blocks other sites.
    ['POST', /^\/api\/restart$/, (req, res) => {
      if (typeof onRestart !== 'function') throw new HttpError(501, 'Restart is not available — restart the server manually');
      lock();
      setCookie(res, null);
      setTimeout(onRestart, 150);
      return { ok: true };
    }],

    // Stop request from the launch page's helper script (launcher/start-server.ps1 -Url notes526://stop).
    // It proves it runs on this computer by sending the token the server wrote to data/.control at start.
    ['POST', /^\/api\/control\/stop$/, (req) => {
      const given = Buffer.from(String(req.headers['x-vault-control'] || ''));
      const want = Buffer.from(controlToken || '');
      if (!controlToken || given.length !== want.length || !crypto.timingSafeEqual(given, want)) throw new HttpError(403, 'Forbidden');
      lock();
      setTimeout(onShutdown, 150);
      return { ok: true };
    }],

    ['POST', /^\/api\/setup$/, (req, res, body) => {
      if (vault.exists()) throw new HttpError(409, 'Vault already exists');
      checkPassword(body.password);
      const created = vault.create(body.password, { schemaVersion: CURRENT_SCHEMA, projects: [] });
      data = created.data;
      setCookie(res, startSession());
      // Shown once by the page; only a wrapped key derived from it is stored.
      return { ok: true, recoveryCode: created.recoveryCode };
    }],

    ['POST', /^\/api\/unlock$/, (req, res, body) => {
      if (!vault.exists()) throw new HttpError(409, 'Vault not set up');
      try {
        data = vault.unlock(String(body.password ?? ''));
      } catch (e) {
        if (e.message === 'BAD_KEY') throw new HttpError(401, 'Incorrect password');
        if (e.message === 'CORRUPT') throw new HttpError(500, 'Vault file is corrupted');
        throw e;
      }
      upgradeOpenedData();
      setCookie(res, startSession());
      return { ok: true };
    }],

    // Forgotten password: the recovery code opens the vault and a new password is set.
    ['POST', /^\/api\/recover$/, (req, res, body) => {
      if (!vault.exists()) throw new HttpError(409, 'Vault not set up');
      checkPassword(body.newPassword);
      lock();
      try {
        data = vault.recover(String(body.code ?? ''), body.newPassword);
      } catch (e) {
        lock();
        if (e.message === 'NO_RECOVERY') throw new HttpError(409, 'No recovery code was set up for this vault, so it can only be opened with the password.');
        if (e.message === 'BAD_CODE') throw new HttpError(400, "That doesn't look like a recovery code. It has 25 letters and numbers, like 7KQ2M-X9RTA-…");
        if (e.message === 'BAD_KEY') throw new HttpError(401, 'That recovery code is not correct');
        if (e.message === 'CORRUPT') throw new HttpError(500, 'Vault file is corrupted');
        throw e;
      }
      upgradeOpenedData();
      setCookie(res, startSession());
      return { ok: true };
    }],

    // Create or replace the recovery code (the old one stops working). Needs the current password.
    ['POST', /^\/api\/recovery$/, (req, res, body) => {
      requireAuth(req);
      if (!vault.checkPassword(String(body.currentPassword ?? ''))) throw new HttpError(401, 'Current password is incorrect');
      const recoveryCode = vault.setRecovery(data);
      return { recoveryCode, createdAt: vault.recoveryCreatedAt() };
    }],
    ['POST', /^\/api\/recovery\/remove$/, (req, res, body) => {
      requireAuth(req);
      if (!vault.checkPassword(String(body.currentPassword ?? ''))) throw new HttpError(401, 'Current password is incorrect');
      vault.removeRecovery(data);
      return { ok: true };
    }],

    ['POST', /^\/api\/lock$/, (req, res) => { lock(); setCookie(res, null); return { ok: true }; }],

    ['POST', /^\/api\/change-password$/, (req, res, body) => {
      requireAuth(req);
      checkPassword(body.newPassword);
      if (!vault.checkPassword(String(body.currentPassword ?? ''))) throw new HttpError(401, 'Current password is incorrect');
      vault.changePassword(body.newPassword, data);
      return { ok: true };
    }],

    ['POST', /^\/api\/shutdown$/, (req, res) => {
      requireAuth(req);
      lock();
      setCookie(res, null);
      setTimeout(onShutdown, 150);
      return { ok: true };
    }],

    ['GET', /^\/api\/data$/, (req) => { requireAuth(req); return data; }],

    // Notepads: titled formatted scratch pages, saved automatically by the page. They come with /api/data.
    ['POST', /^\/api\/notepads$/, (req, res, body) => {
      requireAuth(req); const n = store.addNotepad(data, body?.title); persist(); return n;
    }],
    ['PATCH', /^\/api\/notepads\/([\w-]+)$/, (req, res, body, [nid]) => {
      requireAuth(req);
      if (body?.title === undefined && body?.html === undefined) throw new HttpError(400, 'Nothing to update');
      let n;
      try { n = store.updateNotepad(data, nid, { title: body.title, html: body.html }); } catch (e) {
        if (e.message === 'TOO_LONG') throw new HttpError(413, `Too long to save: the notepad is limited to ${store.NOTEPAD_MAX.toLocaleString('en-US')} characters of formatted text. Remove some text.`);
        throw e;
      }
      persist(); return n;
    }],
    ['DELETE', /^\/api\/notepads\/([\w-]+)$/, (req, res, body, [nid]) => {
      requireAuth(req); store.deleteNotepad(data, nid); persist(); return { ok: true };
    }],

    // Vault settings, saved in the encrypted data. autoLock: false keeps the vault open until Lock or Stop.
    ['PUT', /^\/api\/settings$/, (req, res, body) => {
      requireAuth(req);
      if (typeof body?.autoLock !== 'boolean') throw new HttpError(400, 'autoLock must be true or false');
      const s = store.setAutoLock(data, body.autoLock);
      persist();
      armIdleTimer();
      return s;
    }],

    // Where this server runs from (Settings → App). Unlocked sessions only: paths reveal folder names.
    ['GET', /^\/api\/info$/, (req) => {
      requireAuth(req);
      return { appDir: __dirname, dataDir: path.resolve(dataDir), vaultFile: path.resolve(vault.file), recoveryCreatedAt: vault.recoveryCreatedAt(), pid: process.pid, node: process.version, startedAt };
    }],

    ['POST', /^\/api\/projects$/, (req, res, body) => {
      requireAuth(req); const p = store.addProject(data, body.name); persist(); return p;
    }],
    ['PATCH', /^\/api\/projects\/([\w-]+)$/, (req, res, body, [pid]) => {
      requireAuth(req);
      let p;
      if (body.name !== undefined) p = store.renameProject(data, pid, body.name);
      if (body.favorite !== undefined) p = store.setFavorite(data, pid, body.favorite);
      if (!p) throw new HttpError(400, 'Nothing to update');
      persist();
      return p;
    }],
    ['PUT', /^\/api\/projects\/([\w-]+)\/order$/, (req, res, body, [pid]) => {
      requireAuth(req);
      try { store.reorderEntries(data, pid, body.entryIds); } catch (e) {
        if (e.message === 'BAD_ORDER') throw new HttpError(400, 'Entry order is out of date — reload and try again');
        throw e;
      }
      persist();
      return { ok: true };
    }],
    ['DELETE', /^\/api\/projects\/([\w-]+)$/, (req, res, body, [pid]) => {
      requireAuth(req); store.deleteProject(data, pid); persist(); return { ok: true };
    }],
    ['POST', /^\/api\/projects\/([\w-]+)\/entries$/, (req, res, body, [pid]) => {
      requireAuth(req); const e = store.addEntry(data, pid, body); persist(); return e;
    }],
    ['PATCH', /^\/api\/projects\/([\w-]+)\/entries\/([\w-]+)$/, (req, res, body, [pid, eid]) => {
      requireAuth(req); const e = store.updateEntry(data, pid, eid, body); persist(); return e;
    }],
    ['DELETE', /^\/api\/projects\/([\w-]+)\/entries\/([\w-]+)$/, (req, res, body, [pid, eid]) => {
      requireAuth(req); store.deleteEntry(data, pid, eid); persist(); return { ok: true };
    }],
    ['POST', /^\/api\/projects\/([\w-]+)\/duplicate$/, (req, res, body, [pid]) => {
      requireAuth(req); const p = store.duplicateProject(data, pid, body.name); persist(); return p;
    }],
    ['POST', /^\/api\/projects\/([\w-]+)\/(archive|unarchive)$/, (req, res, body, [pid, action]) => {
      requireAuth(req);
      const p = action === 'archive' ? store.archiveProject(data, pid) : store.unarchiveProject(data, pid);
      persist();
      return p;
    }],
    ['POST', /^\/api\/projects\/([\w-]+)\/entries\/([\w-]+)\/(archive|unarchive)$/, (req, res, body, [pid, eid, action]) => {
      requireAuth(req);
      const e = action === 'archive' ? store.archiveEntry(data, pid, eid) : store.unarchiveEntry(data, pid, eid);
      persist();
      return e;
    }],
    ['POST', /^\/api\/projects\/([\w-]+)\/entries\/([\w-]+)\/restore-version$/, (req, res, body, [pid, eid]) => {
      requireAuth(req); const e = store.restoreVersion(data, pid, eid, body.versionId); persist(); return e;
    }],
  ];

  function readBody(req) {
    return new Promise((resolve, reject) => {
      let size = 0; const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > MAX_BODY) { reject(new HttpError(413, 'Request too large')); req.destroy(); return; }
        chunks.push(c);
      });
      req.on('end', () => {
        if (!chunks.length) return resolve({});
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(new HttpError(400, 'Invalid JSON')); }
      });
      req.on('error', reject);
    });
  }

  function send(res, status, obj) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(obj));
  }

  function serveStatic(req, res) {
    const url = decodeURIComponent(req.url.split('?')[0]);
    const rel = url === '/' ? 'index.html' : url.replace(/^\/+/, '');
    const file = path.resolve(PUBLIC_DIR, rel);
    if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'",
      });
      res.end(buf);
    });
  }

  return http.createServer(async (req, res) => {
    try {
      if (!req.url.startsWith('/api/')) {
        if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
        return serveStatic(req, res);
      }
      // CSRF guard: API calls must come from our own page.
      const origin = req.headers.origin;
      if (origin && origin !== `http://${req.headers.host}`) throw new HttpError(403, 'Forbidden origin');

      const pathname = req.url.split('?')[0];
      for (const [method, re, handler] of routes) {
        const m = re.exec(pathname);
        if (m && method === req.method) {
          const body = ['POST', 'PATCH', 'PUT'].includes(method) ? await readBody(req) : {};
          return send(res, 200, await handler(req, res, body, m.slice(1)));
        }
      }
      throw new HttpError(404, 'Not found');
    } catch (e) {
      if (e.message === 'NOT_FOUND') return send(res, 404, { error: 'Not found' });
      if (e.message === 'NOT_ARCHIVED') return send(res, 409, { error: 'Archive it first — only archived items can be deleted permanently' });
      if (e instanceof HttpError) return send(res, e.status, { error: e.message });
      if (['EACCES', 'EPERM', 'EROFS', 'ENOTDIR'].includes(e.code)) {
        writable = false;
        return send(res, 500, { error: cantSaveMessage() });
      }
      console.error(e);
      return send(res, 500, { error: 'Internal error' });
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 4321;
  const host = '127.0.0.1';
  const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : undefined;
  const isRestart = process.env.VAULT_RESTARTED === '1';

  // Restart = free the port, start a fresh detached copy of this process, then exit.
  function restart() {
    removeControl();
    console.log('  Restarting to apply an update…');
    server.close(() => {
      const { spawn } = require('child_process');
      const child = spawn(process.execPath, process.argv.slice(1), {
        cwd: process.cwd(),
        env: { ...process.env, VAULT_RESTARTED: '1', NO_OPEN: '1' },
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
      console.log(`  Restarted in the background (pid ${child.pid}). Stop it from Settings → Stop Notes526.`);
      process.exit(0);
    });
    server.closeAllConnections?.();
  }

  // Token for local helper scripts (Stop on the launch page). Only this Windows user can read it.
  const controlToken = crypto.randomBytes(24).toString('hex');
  const controlFile = path.join(dataDir || path.join(__dirname, 'data'), '.control');
  const writeControl = () => {
    try { fs.mkdirSync(path.dirname(controlFile), { recursive: true }); fs.writeFileSync(controlFile, `${process.pid} ${port} ${controlToken}`, { mode: 0o600 }); } catch { /* Stop from the launch page just won't be graceful */ }
  };
  const removeControl = () => { try { if (fs.readFileSync(controlFile, 'utf8').endsWith(controlToken)) fs.unlinkSync(controlFile); } catch { /* already gone */ } };

  const server = createApp({
    dataDir,
    controlToken,
    onShutdown: () => { console.log('  Stopped.'); removeControl(); server.close(); process.exit(0); },
    onRestart: restart,
  });

  process.on('SIGINT', () => { removeControl(); process.exit(0); });

  let attempts = 0;
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      // After a restart the old process may need a moment to release the port.
      if (isRestart && attempts++ < 40) { setTimeout(() => server.listen(port, host), 250); return; }
      console.log(`\n  Notes526 is already running on port ${port}.\n`);
      process.exit(0);
    }
    throw err;
  });
  server.listen(port, host, () => {
    writeControl();
    const url = `http://${host}:${port}`;
    console.log(`\n  🔒 Encrypted Project Notes v${readAppVersion()} running at ${url}\n  Press Ctrl+C to stop.\n`);
    if (!process.env.NO_OPEN && !isRestart) {
      const { exec } = require('child_process');
      const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
      exec(cmd, () => {});
    }
  });
}

module.exports = { createApp };
