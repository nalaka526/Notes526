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
