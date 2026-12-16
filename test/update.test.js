const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { migrate, CURRENT_SCHEMA } = require('../lib/migrate');
const { Vault } = require('../lib/vault');
const { createApp } = require('../server');

const FAST = { N: 1024, r: 8, p: 1 };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'notes-upd-'));

async function start(opts) {
  const srv = createApp({ kdf: FAST, ...opts });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const post = (p, body) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  return { srv, base, post };
}

test('migrate upgrades schema 1 data and fills missing fields', () => {
  const data = { projects: [{ id: 'p', name: 'Old', entries: [{ id: 'e', header: 'h', values: [] }] }] };
  const r = migrate(data);
  assert.deepStrictEqual(r, { from: 1, to: CURRENT_SCHEMA, changed: true });
  assert.strictEqual(data.schemaVersion, CURRENT_SCHEMA);
  assert.strictEqual(data.projects[0].favorite, false);
  assert.strictEqual(data.projects[0].archivedAt, null);
  assert.deepStrictEqual(data.projects[0].entries[0].history, []);
  assert.strictEqual(migrate(data).changed, false, 'already current → no change');
});

test('migrate refuses data from a newer version', () => {
  assert.throws(() => migrate({ schemaVersion: CURRENT_SCHEMA + 1, projects: [] }), /SCHEMA_TOO_NEW/);
});

test('unlocking an old-format vault upgrades it and keeps an encrypted backup', async () => {
  const dir = tmp();
  const v = new Vault(dir, FAST);
  v.create('password123', { projects: [{ id: 'p1', name: 'Legacy', entries: [{ id: 'e1', header: 'Old', values: [] }] }] });
  v.lock();
  const { srv, post } = await start({ dataDir: dir });
  assert.strictEqual((await post('/api/unlock', { password: 'password123' })).status, 200);
  const backups = fs.readdirSync(dir).filter((f) => /^vault-schema1-.*\.bak$/.test(f));
  assert.strictEqual(backups.length, 1, 'pre-upgrade backup written');
  assert.ok(!fs.readFileSync(path.join(dir, backups[0]), 'utf8').includes('Legacy'), 'backup is still encrypted');
  const saved = new Vault(dir, FAST).unlock('password123');
  assert.strictEqual(saved.schemaVersion, CURRENT_SCHEMA);
  assert.deepStrictEqual(saved.projects[0].entries[0].history, []);
  srv.close();
});

test('unlocking a vault from a newer app version is refused and left untouched', async () => {
  const dir = tmp();
  const v = new Vault(dir, FAST);
  v.create('password123', { schemaVersion: CURRENT_SCHEMA + 5, projects: [] });
  v.lock();
  const before = fs.readFileSync(path.join(dir, 'vault.dat'));
  const { srv, post, base } = await start({ dataDir: dir });
  const res = await post('/api/unlock', { password: 'password123' });
  assert.strictEqual(res.status, 409);
  assert.match((await res.json()).error, /newer version/);
  assert.ok(before.equals(fs.readFileSync(path.join(dir, 'vault.dat'))));
  assert.strictEqual((await (await fetch(base + '/api/status')).json()).unlocked, false);
  srv.close();
});

test('new vaults are created in the current format', async () => {
  const dir = tmp();
  const { srv, post } = await start({ dataDir: dir });
  await post('/api/setup', { password: 'password123' });
  assert.strictEqual(new Vault(dir, FAST).unlock('password123').schemaVersion, CURRENT_SCHEMA);
  srv.close();
});

test('status reports version, bootId and assets fingerprint', async () => {
  let assets = 'a1';
  const { srv, base } = await start({ dataDir: tmp(), assetsHash: () => assets });
  const s1 = await (await fetch(base + '/api/status')).json();
  assert.match(s1.version, /^\d+\.\d+\.\d+$/);
  assert.match(s1.bootId, /^[a-f0-9]{16}$/);
  assert.strictEqual(s1.assets, 'a1');
  assert.strictEqual(s1.canRestart, false);
  assets = 'a2';
  assert.strictEqual((await (await fetch(base + '/api/status')).json()).assets, 'a2');
  srv.close();
});

test('restart endpoint locks and calls onRestart; 501 when unavailable; blocks other origins', async () => {
  let restarted = false;
  const dir = tmp();
  const { srv, post, base } = await start({ dataDir: dir, onRestart: () => { restarted = true; } });
  const setup = await post('/api/setup', { password: 'password123' });
  const cookie = setup.headers.get('set-cookie').split(';')[0];
  const foreign = await fetch(base + '/api/restart', { method: 'POST', headers: { Origin: 'http://evil.example' } });
  assert.strictEqual(foreign.status, 403);
  assert.strictEqual((await post('/api/restart')).status, 200);
  await new Promise((r) => setTimeout(r, 250));
  assert.ok(restarted);
  assert.strictEqual((await fetch(base + '/api/data', { headers: { Cookie: cookie } })).status, 401, 'vault locked by restart');
  srv.close();

  const { srv: srv2, post: post2 } = await start({ dataDir: tmp() });
  assert.strictEqual((await post2('/api/restart')).status, 501);
  srv2.close();
});

test('schema 2 vaults upgrade to the current schema without changing data', () => {
  const data = { schemaVersion: 2, projects: [{ id: 'p', name: 'P', favorite: true, archivedAt: null, entries: [{ id: 'e', header: 'H', values: [{ id: 'v', type: 'text', text: 'hi' }], archivedAt: null, history: [] }] }] };
  const before = JSON.stringify({ ...data, schemaVersion: CURRENT_SCHEMA });
  const r = migrate(data);
  assert.deepStrictEqual(r, { from: 2, to: CURRENT_SCHEMA, changed: true });
  assert.strictEqual(CURRENT_SCHEMA, 4);
  assert.strictEqual(JSON.stringify(data), before);
});

test('schema 3 vaults upgrade to 4 (break value type) without changing data', () => {
  const data = { schemaVersion: 3, projects: [{ id: 'p', name: 'P', favorite: false, archivedAt: null, entries: [{ id: 'e', header: 'H', values: [{ id: 'v', type: 'note', html: '<b>hi</b>' }, { id: 'k', type: 'kv', key: 'a', value: 'b' }], archivedAt: null, history: [] }] }], notepad: { html: 'x', updatedAt: null } };
  const before = JSON.stringify({ ...data, schemaVersion: 4 });
  const r = migrate(data);
  assert.deepStrictEqual(r, { from: 3, to: 4, changed: true });
  assert.strictEqual(JSON.stringify(data), before);
});

test('a schema 4 vault needs no migration; schema 5 is refused as too new', () => {
  assert.deepStrictEqual(migrate({ schemaVersion: 4, projects: [] }), { from: 4, to: 4, changed: false });
  assert.throws(() => migrate({ schemaVersion: 5, projects: [] }), /SCHEMA_TOO_NEW/);
});
