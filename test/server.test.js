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

test('notepad: 401 when locked, empty by default, PUT then GET round-trips', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-pad-'));
  const { srv, call } = await startApp(d);
  try {
    assert.strictEqual((await call('GET', '/api/notepad')).status, 401);
    assert.strictEqual((await call('PUT', '/api/notepad', { html: '<p>x</p>' })).status, 401);
    assert.strictEqual((await call('POST', '/api/setup', { password: 'password123' })).status, 200);

    // A vault that has never had a notepad.
    const empty = await call('GET', '/api/notepad');
    assert.strictEqual(empty.status, 200);
    assert.deepStrictEqual(empty.body, { html: '', updatedAt: null });

    const html = '<h3>Title</h3><p><b>bold</b> <a href="https://example.com">link</a></p><ul><li>one</li></ul>';
    const t0 = Date.now();
    const put = await call('PUT', '/api/notepad', { html });
    assert.strictEqual(put.status, 200);
    assert.strictEqual(put.body.html, html);
    assert.ok(Date.parse(put.body.updatedAt) >= t0 - 1000);
    assert.strictEqual(new Date(put.body.updatedAt).toISOString(), put.body.updatedAt);
    assert.deepStrictEqual((await call('GET', '/api/notepad')).body, put.body);
    // /api/data carries it too (the page reads it from there at unlock).
    assert.deepStrictEqual((await call('GET', '/api/data')).body.notepad, put.body);

    // Over 200000 characters is rejected, never cut short; the saved notepad is unchanged.
    const big = await call('PUT', '/api/notepad', { html: 'y'.repeat(200001) });
    assert.strictEqual(big.status, 413);
    assert.match(big.body.error, /Too long to save/);
    assert.deepStrictEqual((await call('GET', '/api/notepad')).body, put.body);
    // Exactly at the limit is fine.
    const max = await call('PUT', '/api/notepad', { html: 'y'.repeat(200000) });
    assert.strictEqual(max.status, 200);
    assert.strictEqual(max.body.html.length, 200000);
    // Non-string input is stored as a string.
    assert.strictEqual((await call('PUT', '/api/notepad', {})).body.html, '');

    // Locked again: both routes refuse.
    await call('POST', '/api/lock');
    assert.strictEqual((await call('GET', '/api/notepad')).status, 401);
    assert.strictEqual((await call('PUT', '/api/notepad', { html: 'z' })).status, 401);
  } finally { srv.close(); }
});

test('notepad: survives lock/unlock and a server restart, encrypted on disk', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-pad-keep-'));
  const html = '<p>pasted-secret-notepad-text <i>with formatting</i></p>';
  const a = await startApp(d);
  try {
    await a.call('POST', '/api/setup', { password: 'password123' });
    await a.call('PUT', '/api/notepad', { html });
    await a.call('POST', '/api/lock');
    assert.strictEqual((await a.call('POST', '/api/unlock', { password: 'password123' })).status, 200);
    assert.strictEqual((await a.call('GET', '/api/notepad')).body.html, html);
  } finally { a.srv.close(); }

  // Nothing in the data folder holds the text in plaintext.
  for (const f of fs.readdirSync(d)) {
    const buf = fs.readFileSync(path.join(d, f));
    assert.ok(!buf.toString('utf8').includes('pasted-secret-notepad-text'), `${f} leaks the notepad`);
  }

  // A fresh server process on the same data folder (restart / update).
  const b = await startApp(d);
  try {
    assert.strictEqual((await b.call('GET', '/api/notepad')).status, 401);
    await b.call('POST', '/api/unlock', { password: 'password123' });
    assert.strictEqual((await b.call('GET', '/api/notepad')).body.html, html);
  } finally { b.srv.close(); }
});

test('notepad: a schema-3 vault without a notepad opens without a migration backup', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-pad-old-'));
  const a = await startApp(d);
  let project;
  try {
    await a.call('POST', '/api/setup', { password: 'password123' });
    project = (await a.call('POST', '/api/projects', { name: 'Old' })).body;
    await a.call('POST', `/api/projects/${project.id}/entries`, { header: 'E', values: [{ type: 'text', text: 'keep me' }] });
    const data = (await a.call('GET', '/api/data')).body;
    assert.strictEqual(data.schemaVersion, 3);
    assert.ok(!('notepad' in data), 'the previous version had no notepad field');
  } finally { a.srv.close(); }

  const b = await startApp(d);
  try {
    assert.strictEqual((await b.call('POST', '/api/unlock', { password: 'password123' })).status, 200);
    assert.deepStrictEqual((await b.call('GET', '/api/notepad')).body, { html: '', updatedAt: null });
    const data = (await b.call('GET', '/api/data')).body;
    assert.ok(!('notepad' in data), 'reading does not add the field');
    assert.strictEqual(data.schemaVersion, 3);
    assert.strictEqual(data.projects[0].id, project.id);
    assert.strictEqual(data.projects[0].entries[0].values[0].text, 'keep me');
    assert.deepStrictEqual(fs.readdirSync(d).filter((f) => f.startsWith('vault-schema')), []);
  } finally { b.srv.close(); }
});

test('notepad: PUT from a foreign Origin is rejected', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-pad-csrf-'));
  const { srv, call } = await startApp(d);
  try {
    await call('POST', '/api/setup', { password: 'password123' });
    await call('PUT', '/api/notepad', { html: 'mine' });
    const res = await call('PUT', '/api/notepad', { html: 'evil' }, { Origin: 'http://evil.example' });
    assert.strictEqual(res.status, 403);
    assert.strictEqual((await call('GET', '/api/notepad', null, { Origin: 'https://evil.example' })).status, 403);
    assert.strictEqual((await call('GET', '/api/notepad')).body.html, 'mine');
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
