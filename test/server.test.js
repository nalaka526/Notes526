const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../server');

let server, base, cookie = '';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-srv-'));

async function api(method, url, body, useCookie = true) {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(useCookie && cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const sc = res.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  return { status: res.status, body: await res.json() };
}

before(async () => {
  server = createApp({ dataDir: dir, kdf: { N: 1024, r: 8, p: 1 } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('full flow', async () => {
  assert.deepStrictEqual((await api('GET', '/api/status')).body.initialized, false);
  assert.strictEqual((await api('POST', '/api/setup', { password: 'short' })).status, 400);
  assert.strictEqual((await api('POST', '/api/setup', { password: 'password123' })).status, 200);
  assert.strictEqual((await api('POST', '/api/setup', { password: 'password123' })).status, 409);

  const p = (await api('POST', '/api/projects', { name: 'Infra' })).body;
  const e = (await api('POST', `/api/projects/${p.id}/entries`, {
    header: 'DB', values: [{ type: 'kv', key: 'host', value: 'db1' }, { type: 'text', text: 'notes' }],
  })).body;
  assert.strictEqual(e.values.length, 2);

  assert.strictEqual((await api('GET', '/api/data', null, false)).status, 401);
  await api('POST', '/api/lock');
  assert.strictEqual((await api('GET', '/api/data')).status, 401);

  assert.strictEqual((await api('POST', '/api/unlock', { password: 'wrongpass1' })).status, 401);
  assert.strictEqual((await api('POST', '/api/unlock', { password: 'password123' })).status, 200);
  const data = (await api('GET', '/api/data')).body;
  assert.strictEqual(data.projects[0].entries[0].values[0].value, 'db1');

  assert.strictEqual((await api('POST', '/api/change-password', { currentPassword: 'bad', newPassword: 'newpassword1' })).status, 401);
  assert.strictEqual((await api('POST', '/api/change-password', { currentPassword: 'password123', newPassword: 'newpassword1' })).status, 200);
  await api('POST', '/api/lock');
  assert.strictEqual((await api('POST', '/api/unlock', { password: 'newpassword1' })).status, 200);

  assert.ok(!fs.readFileSync(path.join(dir, 'vault.dat'), 'utf8').includes('db1'));

  // favourite + reorder
  assert.strictEqual((await api('PATCH', `/api/projects/${p.id}`, { favorite: true })).body.favorite, true);
  const e2 = (await api('POST', `/api/projects/${p.id}/entries`, { header: 'Second' })).body;
  assert.strictEqual((await api('PUT', `/api/projects/${p.id}/order`, { entryIds: [e.id] })).status, 400);
  assert.strictEqual((await api('PUT', `/api/projects/${p.id}/order`, { entryIds: [e.id, e2.id] })).status, 200);
  const after = (await api('GET', '/api/data')).body.projects[0];
  assert.deepStrictEqual(after.entries.map((x) => x.header), ['DB', 'Second']);
  assert.strictEqual(after.favorite, true);
  assert.strictEqual((await api('DELETE', `/api/projects/nope`)).status, 404);

  // edit history + restore over HTTP
  await api('PATCH', `/api/projects/${p.id}/entries/${e.id}`, { header: 'DB v2' });
  const hist = (await api('GET', '/api/data')).body.projects[0].entries.find((x) => x.id === e.id).history;
  assert.strictEqual(hist[0].header, 'DB');
  assert.strictEqual((await api('POST', `/api/projects/${p.id}/entries/${e.id}/restore-version`, { versionId: hist[0].id })).body.header, 'DB');

  // archive-then-delete for entries and projects
  assert.strictEqual((await api('DELETE', `/api/projects/${p.id}/entries/${e.id}`)).status, 409);
  assert.ok((await api('POST', `/api/projects/${p.id}/entries/${e.id}/archive`)).body.archivedAt);
  assert.strictEqual((await api('DELETE', `/api/projects/${p.id}/entries/${e.id}`)).status, 200);
  assert.strictEqual((await api('DELETE', `/api/projects/${p.id}`)).status, 409);
  await api('POST', `/api/projects/${p.id}/archive`);
  assert.strictEqual((await api('POST', `/api/projects/${p.id}/unarchive`)).body.archivedAt, null);
  await api('POST', `/api/projects/${p.id}/archive`);
  assert.strictEqual((await api('DELETE', `/api/projects/${p.id}`)).status, 200);
  assert.strictEqual((await api('GET', '/api/data')).body.projects.length, 0);
});

test('shutdown requires auth, then locks and calls onShutdown', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-shut-'));
  let stopped = false;
  const srv = createApp({ dataDir: d, kdf: { N: 1024, r: 8, p: 1 }, onShutdown: () => { stopped = true; } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}`;
  assert.strictEqual((await fetch(url + '/api/shutdown', { method: 'POST' })).status, 401);
  const setup = await fetch(url + '/api/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'password123' }) });
  const c = setup.headers.get('set-cookie').split(';')[0];
  assert.strictEqual((await fetch(url + '/api/shutdown', { method: 'POST', headers: { Cookie: c } })).status, 200);
  await new Promise((r) => setTimeout(r, 250));
  assert.ok(stopped);
  assert.strictEqual((await fetch(url + '/api/data', { headers: { Cookie: c } })).status, 401);
  srv.close();
});

test('status reports restartRequired when server code changes on disk', async () => {
  let hash = 'v1';
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-ver-'));
  const srv = createApp({ dataDir: d, kdf: { N: 1024, r: 8, p: 1 }, codeHash: () => hash });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/api/status`;
  assert.strictEqual((await (await fetch(url)).json()).restartRequired, false);
  hash = 'v2';
  assert.strictEqual((await (await fetch(url)).json()).restartRequired, true);
  srv.close();
});

test('rejects foreign origin', async () => {
  const res = await fetch(base + '/api/status', { headers: { Origin: 'http://evil.example' } });
  assert.strictEqual(res.status, 403);
});

test('control stop needs the exact local token, then locks and shuts down', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-ctl-'));
  let stopped = 0;
  const srv = createApp({ dataDir: d, kdf: { N: 1024, r: 8, p: 1 }, controlToken: 'a'.repeat(48), onShutdown: () => { stopped++; } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/api/control/stop`;
  const post = (headers) => fetch(url, { method: 'POST', headers }).then((r) => r.status);
  assert.strictEqual(await post({}), 403);
  assert.strictEqual(await post({ 'X-Vault-Control': 'b'.repeat(48) }), 403);
  assert.strictEqual(await post({ 'X-Vault-Control': 'a'.repeat(47) }), 403);
  assert.strictEqual(await post({ 'X-Vault-Control': 'a'.repeat(48), Origin: 'https://evil.example' }), 403);
  assert.strictEqual(await post({ 'X-Vault-Control': 'a'.repeat(48) }), 200);
  await new Promise((r) => setTimeout(r, 250));
  assert.strictEqual(stopped, 1);
  srv.close();

  // Without a token configured (tests, embedding) the route is disabled.
  const srv2 = createApp({ dataDir: d, kdf: { N: 1024, r: 8, p: 1 } });
  await new Promise((r) => srv2.listen(0, '127.0.0.1', r));
  const st = await fetch(`http://127.0.0.1:${srv2.address().port}/api/control/stop`, { method: 'POST', headers: { 'X-Vault-Control': '' } }).then((r) => r.status);
  assert.strictEqual(st, 403);
  srv2.close();
});

// ---------- Auto-lock setting (issue #11) ----------
const IDLE = 50;
const wait = (ms = IDLE * 4) => new Promise((r) => setTimeout(r, ms));

async function idleApp() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-idle-'));
  const srv = createApp({ dataDir: d, kdf: { N: 1024, r: 8, p: 1 }, idleMs: IDLE });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const b = `http://127.0.0.1:${srv.address().port}`;
  let c = '';
  const call = async (method, url, body, useCookie = true) => {
    const res = await fetch(b + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(useCookie && c ? { Cookie: c } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const sc = res.headers.get('set-cookie');
    if (sc) c = sc.split(';')[0];
    return { status: res.status, body: await res.json() };
  };
  const setup = await call('POST', '/api/setup', { password: 'password123' });
  return { srv, dir: d, call, recoveryCode: setup.body.recoveryCode };
}

test('auto-lock: a vault without settings still locks after idleMs', async () => {
  const { srv, call } = await idleApp();
  assert.strictEqual((await call('GET', '/api/data')).body.settings, undefined);
  assert.strictEqual((await call('GET', '/api/status')).body.unlocked, true);
  await wait();
  assert.strictEqual((await call('GET', '/api/status')).body.unlocked, false);
  assert.strictEqual((await call('GET', '/api/data')).status, 401);
  srv.close();
});

test('auto-lock off: stays unlocked, is saved encrypted and survives lock + unlock', async () => {
  const { srv, dir, call } = await idleApp();
  const r = await call('PUT', '/api/settings', { autoLock: false });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.body, { autoLock: false });
  assert.ok(!fs.readFileSync(path.join(dir, 'vault.dat'), 'utf8').includes('autoLock'), 'stored encrypted');

  await wait();
  assert.strictEqual((await call('GET', '/api/status')).body.unlocked, true);
  assert.strictEqual((await call('GET', '/api/data')).status, 200);

  // Manual lock still locks at once.
  await call('POST', '/api/lock');
  assert.strictEqual((await call('GET', '/api/status')).body.unlocked, false);

  // Unlocking again doesn't start an idle timer.
  assert.strictEqual((await call('POST', '/api/unlock', { password: 'password123' })).status, 200);
  assert.strictEqual((await call('GET', '/api/data')).body.settings.autoLock, false);
  await wait();
  assert.strictEqual((await call('GET', '/api/status')).body.unlocked, true);
  assert.strictEqual((await call('GET', '/api/data')).status, 200);
  srv.close();
});

test('auto-lock off: unlocking with the recovery code does not start an idle timer', async () => {
  const { srv, call, recoveryCode } = await idleApp();
  await call('PUT', '/api/settings', { autoLock: false });
  await call('POST', '/api/lock');
  assert.strictEqual((await call('POST', '/api/recover', { code: recoveryCode, newPassword: 'newpassword1' })).status, 200);
  await wait();
  assert.strictEqual((await call('GET', '/api/status')).body.unlocked, true);
  assert.strictEqual((await call('GET', '/api/data')).status, 200);
  srv.close();
});

test('auto-lock off: shutdown still locks at once', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-idle-'));
  let stopped = false;
  const srv = createApp({ dataDir: d, kdf: { N: 1024, r: 8, p: 1 }, idleMs: IDLE, onShutdown: () => { stopped = true; } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const b = `http://127.0.0.1:${srv.address().port}`;
  const json = { 'Content-Type': 'application/json' };
  const c = (await fetch(b + '/api/setup', { method: 'POST', headers: json, body: JSON.stringify({ password: 'password123' }) })).headers.get('set-cookie').split(';')[0];
  assert.strictEqual((await fetch(b + '/api/settings', { method: 'PUT', headers: { ...json, Cookie: c }, body: JSON.stringify({ autoLock: false }) })).status, 200);
  assert.strictEqual((await fetch(b + '/api/shutdown', { method: 'POST', headers: { Cookie: c } })).status, 200);
  assert.strictEqual((await fetch(b + '/api/data', { headers: { Cookie: c } })).status, 401);
  await wait(250);
  assert.ok(stopped);
  srv.close();
});

test('auto-lock off: restart still locks at once', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-idle-'));
  const srv = createApp({ dataDir: d, kdf: { N: 1024, r: 8, p: 1 }, idleMs: IDLE, onRestart: () => {} });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const b = `http://127.0.0.1:${srv.address().port}`;
  const json = { 'Content-Type': 'application/json' };
  const c = (await fetch(b + '/api/setup', { method: 'POST', headers: json, body: JSON.stringify({ password: 'password123' }) })).headers.get('set-cookie').split(';')[0];
  await fetch(b + '/api/settings', { method: 'PUT', headers: { ...json, Cookie: c }, body: JSON.stringify({ autoLock: false }) });
  assert.strictEqual((await fetch(b + '/api/restart', { method: 'POST' })).status, 200);
  assert.strictEqual((await fetch(b + '/api/data', { headers: { Cookie: c } })).status, 401);
  await wait(250);
  srv.close();
});

test('auto-lock back on: starts the idle timer straight away', async () => {
  const { srv, call } = await idleApp();
  await call('PUT', '/api/settings', { autoLock: false });
  await wait();
  assert.strictEqual((await call('GET', '/api/status')).body.unlocked, true);
  const r = await call('PUT', '/api/settings', { autoLock: true });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.body, { autoLock: true });
  await wait();
  assert.strictEqual((await call('GET', '/api/status')).body.unlocked, false);
  assert.strictEqual((await call('GET', '/api/data')).status, 401);
  srv.close();
});

test('PUT /api/settings needs a session and changes nothing without one', async () => {
  const { srv, call } = await idleApp();
  assert.strictEqual((await call('PUT', '/api/settings', { autoLock: false }, false)).status, 401);
  assert.strictEqual((await call('GET', '/api/data')).body.settings, undefined);
  await call('POST', '/api/lock');
  assert.strictEqual((await call('PUT', '/api/settings', { autoLock: false })).status, 401);
  srv.close();
});

test('PUT /api/settings rejects a missing or non-boolean autoLock', async () => {
  const { srv, call } = await idleApp();
  await call('PUT', '/api/settings', { autoLock: false });
  for (const body of [{}, { autoLock: 'no' }, { autoLock: 0 }, { autoLock: null }, { autoLock: 'false' }, null]) {
    const r = await call('PUT', '/api/settings', body);
    assert.strictEqual(r.status, 400, JSON.stringify(body));
    assert.strictEqual(r.body.error, 'autoLock must be true or false');
  }
  assert.deepStrictEqual((await call('GET', '/api/data')).body.settings, { autoLock: false });
  srv.close();
});

test('info shows where the app runs, only when unlocked', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-info-'));
  const srv = createApp({ dataDir: d, kdf: { N: 1024, r: 8, p: 1 } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const b = `http://127.0.0.1:${srv.address().port}`;
  assert.strictEqual((await fetch(b + '/api/info')).status, 401);
  const res = await fetch(b + '/api/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'password123' }) });
  const c = res.headers.get('set-cookie').split(';')[0];
  const info = await fetch(b + '/api/info', { headers: { Cookie: c } }).then((r) => r.json());
  assert.strictEqual(info.appDir, path.resolve(__dirname, '..'));
  assert.strictEqual(info.vaultFile, path.join(path.resolve(d), 'vault.dat'));
  assert.strictEqual(info.pid, process.pid);
  srv.close();
});

// ---------- Notepad (issue #12) ----------
async function startApp(d) {
  const srv = createApp({ dataDir: d, kdf: { N: 1024, r: 8, p: 1 } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const b = `http://127.0.0.1:${srv.address().port}`;
  let c = '';
  const call = async (method, url, body, headers = {}) => {
    const res = await fetch(b + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(c ? { Cookie: c } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const sc = res.headers.get('set-cookie');
    if (sc) c = sc.split(';')[0];
    return { status: res.status, body: await res.json() };
  };
  return { srv, call, base: b };
}

// ---------- Notepads (issue #19) ----------
const pads = async (call) => (await call('GET', '/api/data')).body.notepads;

test('notepads: 401 when locked; a new vault has none; create, rename, save and delete round-trip via /api/data', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-pad-'));
  const { srv, call } = await startApp(d);
  try {
    assert.strictEqual((await call('POST', '/api/notepads', {})).status, 401);
    assert.strictEqual((await call('PATCH', '/api/notepads/abc', { html: 'x' })).status, 401);
    assert.strictEqual((await call('DELETE', '/api/notepads/abc')).status, 401);
    assert.strictEqual((await call('POST', '/api/setup', { password: 'password123' })).status, 200);

    // A brand-new vault starts without notepads.
    const data = (await call('GET', '/api/data')).body;
    assert.strictEqual(data.schemaVersion, 5);
    assert.ok(!data.notepads || data.notepads.length === 0);

    const t0 = Date.now();
    const a = await call('POST', '/api/notepads', {});
    assert.strictEqual(a.status, 200);
    assert.strictEqual(a.body.title, 'Note 1');
    assert.strictEqual(a.body.html, '');
    assert.ok(Date.parse(a.body.createdAt) >= t0 - 1000);
    const b = (await call('POST', '/api/notepads')).body;
    assert.strictEqual(b.title, 'Note 2');
    const named = (await call('POST', '/api/notepads', { title: '  Ideas ' })).body;
    assert.strictEqual(named.title, 'Ideas');
    assert.deepStrictEqual((await pads(call)).map((n) => n.title), ['Note 1', 'Note 2', 'Ideas'], 'appended in creation order');

    // Save content.
    const html = '<h3>Title</h3><p><b>bold</b> <a href="https://example.com">link</a></p><ul><li>one</li></ul>';
    const put = await call('PATCH', `/api/notepads/${a.body.id}`, { html });
    assert.strictEqual(put.status, 200);
    assert.strictEqual(put.body.html, html);
    assert.strictEqual(put.body.title, 'Note 1');
    assert.strictEqual(new Date(put.body.updatedAt).toISOString(), put.body.updatedAt);
    assert.deepStrictEqual((await pads(call))[0], put.body, '/api/data carries it (the page reads it from there)');

    // Rename: trimmed, capped at 200; empty keeps the previous title; content untouched.
    assert.strictEqual((await call('PATCH', `/api/notepads/${a.body.id}`, { title: '  Shopping  ' })).body.title, 'Shopping');
    assert.strictEqual((await call('PATCH', `/api/notepads/${a.body.id}`, { title: '   ' })).body.title, 'Shopping');
    assert.strictEqual((await call('PATCH', `/api/notepads/${a.body.id}`, { title: 'x'.repeat(300) })).body.title.length, 200);
    assert.strictEqual((await call('PATCH', `/api/notepads/${a.body.id}`, { title: 'Shopping' })).body.html, html);
    // Nothing to update.
    const none = await call('PATCH', `/api/notepads/${a.body.id}`, {});
    assert.strictEqual(none.status, 400);
    assert.match(none.body.error, /Nothing to update/);

    // Over 200000 characters is rejected, never cut short; the saved notepad is unchanged.
    const before = (await pads(call))[0];
    const big = await call('PATCH', `/api/notepads/${a.body.id}`, { html: 'y'.repeat(200001) });
    assert.strictEqual(big.status, 413);
    assert.match(big.body.error, /Too long to save: the notepad is limited to 200,000 characters/);
    assert.deepStrictEqual((await pads(call))[0], before);
    const max = await call('PATCH', `/api/notepads/${a.body.id}`, { html: 'y'.repeat(200000) });
    assert.strictEqual(max.status, 200);
    assert.strictEqual(max.body.html.length, 200000);

    // Unknown ids.
    assert.strictEqual((await call('PATCH', '/api/notepads/nope', { html: 'x' })).status, 404);
    assert.strictEqual((await call('PATCH', '/api/notepads/nope', { title: 'x' })).status, 404);
    assert.strictEqual((await call('DELETE', '/api/notepads/nope')).status, 404);

    // Delete.
    assert.deepStrictEqual((await call('DELETE', `/api/notepads/${b.id}`)).body, { ok: true });
    assert.deepStrictEqual((await pads(call)).map((n) => n.id), [a.body.id, named.id]);
    assert.strictEqual((await call('PATCH', `/api/notepads/${b.id}`, { html: 'late' })).status, 404, 'a deleted notepad is not brought back');
    assert.strictEqual((await pads(call)).length, 2);
    assert.strictEqual((await call('POST', '/api/notepads')).body.title, 'Note 3');

    // The old single-notepad routes are gone.
    assert.strictEqual((await call('GET', '/api/notepad')).status, 404);
    assert.strictEqual((await call('PUT', '/api/notepad', { html: 'x' })).status, 404);

    // Locked again: every route refuses.
    await call('POST', '/api/lock');
    assert.strictEqual((await call('POST', '/api/notepads', {})).status, 401);
    assert.strictEqual((await call('PATCH', `/api/notepads/${a.body.id}`, { html: 'z' })).status, 401);
    assert.strictEqual((await call('DELETE', `/api/notepads/${a.body.id}`)).status, 401);
  } finally { srv.close(); }
});

test('notepads: titles and content survive lock/unlock and a server restart, encrypted on disk', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-pad-keep-'));
  const html = '<p>pasted-secret-notepad-text <i>with formatting</i></p>';
  const a = await startApp(d);
  let id;
  try {
    await a.call('POST', '/api/setup', { password: 'password123' });
    id = (await a.call('POST', '/api/notepads', {})).body.id;
    await a.call('PATCH', `/api/notepads/${id}`, { title: 'secret-notepad-title' });
    await a.call('PATCH', `/api/notepads/${id}`, { html });
    await a.call('POST', '/api/lock');
    assert.strictEqual((await a.call('POST', '/api/unlock', { password: 'password123' })).status, 200);
    const [n] = await pads(a.call);
    assert.strictEqual(n.html, html);
    assert.strictEqual(n.title, 'secret-notepad-title');
  } finally { a.srv.close(); }

  // Nothing in the data folder holds the title or text in plaintext.
  for (const f of fs.readdirSync(d)) {
    const text = fs.readFileSync(path.join(d, f)).toString('utf8');
    assert.ok(!text.includes('pasted-secret-notepad-text'), `${f} leaks the notepad`);
    assert.ok(!text.includes('secret-notepad-title'), `${f} leaks the notepad title`);
  }

  // A fresh server process on the same data folder (restart / update).
  const b = await startApp(d);
  try {
    assert.strictEqual((await b.call('GET', '/api/data')).status, 401);
    await b.call('POST', '/api/unlock', { password: 'password123' });
    const [n] = await pads(b.call);
    assert.deepStrictEqual([n.id, n.title, n.html], [id, 'secret-notepad-title', html]);
  } finally { b.srv.close(); }
});

test('notepads: unlocking a schema-4 vault moves its notepad into "Note 1" and keeps a backup', async () => {
  const { Vault } = require('../lib/vault');
  const T = '2026-11-02T10:20:30.000Z';
  const H = '<p>old-notepad-content</p>';
  for (const notepad of [{ html: H, updatedAt: T }, undefined]) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-pad-old-'));
    const v = new Vault(d, { N: 1024, r: 8, p: 1 });
    const old = { schemaVersion: 4, projects: [{ id: 'p1', name: 'Old', favorite: false, archivedAt: null, createdAt: T, updatedAt: T, entries: [{ id: 'e1', header: 'E', values: [{ id: 'v1', type: 'text', text: 'keep me' }], createdAt: T, updatedAt: T, archivedAt: null, history: [] }] }] };
    if (notepad) old.notepad = notepad;
    v.create('password123', old);
    v.lock();

    const b = await startApp(d);
    try {
      const t0 = Date.now();
      assert.strictEqual((await b.call('POST', '/api/unlock', { password: 'password123' })).status, 200);
      const data = (await b.call('GET', '/api/data')).body;
      assert.strictEqual(data.schemaVersion, 5);
      assert.ok(!('notepad' in data), 'the old field is gone');
      assert.strictEqual(data.notepads.length, 1);
      const [n] = data.notepads;
      if (notepad) {
        assert.deepStrictEqual({ ...n, id: 'x' }, { id: 'x', title: 'Note 1', html: H, createdAt: T, updatedAt: T });
      } else {
        assert.strictEqual(n.title, 'Note 1');
        assert.strictEqual(n.html, '');
        assert.ok(Date.parse(n.createdAt) >= t0 - 1000);
      }
      assert.strictEqual(data.projects[0].entries[0].values[0].text, 'keep me');
      // The new notepad can be saved like any other.
      assert.strictEqual((await b.call('PATCH', `/api/notepads/${n.id}`, { html: '<p>new</p>' })).status, 200);
      const backups = fs.readdirSync(d).filter((f) => /^vault-schema4-.*\.bak$/.test(f));
      assert.strictEqual(backups.length, 1, 'pre-upgrade backup written');
      assert.ok(!fs.readFileSync(path.join(d, backups[0]), 'utf8').includes('old-notepad-content'), 'backup is encrypted');
      // The upgraded vault on disk is schema 5.
      assert.strictEqual(new Vault(d, { N: 1024, r: 8, p: 1 }).unlock('password123').schemaVersion, 5);
    } finally { b.srv.close(); }
  }
});

test('notepads: requests from a foreign Origin are rejected', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-pad-csrf-'));
  const { srv, call } = await startApp(d);
  try {
    await call('POST', '/api/setup', { password: 'password123' });
    const n = (await call('POST', '/api/notepads', {})).body;
    await call('PATCH', `/api/notepads/${n.id}`, { html: 'mine' });
    const evil = { Origin: 'http://evil.example' };
    assert.strictEqual((await call('POST', '/api/notepads', {}, evil)).status, 403);
    assert.strictEqual((await call('PATCH', `/api/notepads/${n.id}`, { html: 'evil', title: 'evil' }, evil)).status, 403);
    assert.strictEqual((await call('DELETE', `/api/notepads/${n.id}`, null, evil)).status, 403);
    const list = await pads(call);
    assert.strictEqual(list.length, 1);
    assert.deepStrictEqual([list[0].title, list[0].html], ['Note 1', 'mine']);
  } finally { srv.close(); }
});

test('a data folder that cannot be written is reported clearly', async () => {
  // A path below a plain file can never be created: it stands in for a read-only folder
  // such as C:\Program Files (which can't be simulated portably).
  const blocker = path.join(dir, 'not-a-folder');
  fs.writeFileSync(blocker, '');
  const roDir = path.join(blocker, 'data');
  const ro = createApp({ dataDir: roDir, kdf: { N: 1024, r: 8, p: 1 } });
  await new Promise((r) => ro.listen(0, '127.0.0.1', r));
  const roBase = `http://127.0.0.1:${ro.address().port}`;
  try {
    const status = await fetch(roBase + '/api/status').then((r) => r.json());
    assert.strictEqual(status.writable, false);
    assert.strictEqual(status.dataDir, roDir);
    const res = await fetch(roBase + '/api/setup', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'password123' }),
    });
    const body = await res.json();
    assert.strictEqual(res.status, 500);
    assert.match(body.error, /can't save/);
    assert.ok(body.error.includes(roDir));
    assert.ok(body.error.includes(String.raw`C:\Program Files`) && body.error.includes(String.raw`C:\Apps\Notes526`));
    assert.strictEqual((await api('GET', '/api/status')).body.writable, true);
  } finally {
    ro.close();
  }
});
