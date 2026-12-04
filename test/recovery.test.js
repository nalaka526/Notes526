const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { Vault, deriveKey, encrypt, generateRecoveryCode, normalizeRecoveryCode } = require('../lib/vault');
const { createApp } = require('../server');

const FAST = { N: 1024, r: 8, p: 1 };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'notes-rec-'));

test('recovery codes: format, randomness and forgiving input', () => {
  const code = generateRecoveryCode();
  assert.match(code, /^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){4}$/);
  assert.notStrictEqual(code, generateRecoveryCode());
  const plain = code.replace(/-/g, '');
  assert.strictEqual(normalizeRecoveryCode(code.toLowerCase().replace(/-/g, ' ')), plain);
  assert.strictEqual(normalizeRecoveryCode('OOOOO-IIIII-LLLLL-00000-11111'), '0000011111111110000011111');
  assert.throws(() => normalizeRecoveryCode('ABC'), /BAD_CODE/);
  assert.throws(() => normalizeRecoveryCode('UUUUU-UUUUU-UUUUU-UUUUU-UUUUU'), /BAD_CODE/);
});

test('vault: recovery code resets the password; password change keeps the code', () => {
  const dir = tmp();
  const v = new Vault(dir, FAST);
  const { recoveryCode } = v.create('password123', { projects: [{ id: 'p' }] });
  assert.ok(recoveryCode);
  assert.ok(!fs.readFileSync(v.file, 'utf8').includes(recoveryCode.replace(/-/g, '')), 'code is not stored');
  v.lock();

  const r = new Vault(dir, FAST);
  assert.strictEqual(r.hasRecovery(), true);
  assert.throws(() => r.recover('AAAAA-AAAAA-AAAAA-AAAAA-AAAAA', 'newpassword1'), /BAD_KEY/);
  assert.deepStrictEqual(r.recover(recoveryCode, 'newpassword1'), { projects: [{ id: 'p' }] });
  r.lock();

  const a = new Vault(dir, FAST);
  assert.throws(() => a.unlock('password123'), /BAD_KEY/);
  a.unlock('newpassword1');
  a.changePassword('third-pass-3', { projects: [] });
  a.lock();
  const b = new Vault(dir, FAST);
  assert.deepStrictEqual(b.recover(recoveryCode.toLowerCase(), 'fourth-pass-4'), { projects: [] });
});

test('vault: replacing the code invalidates the old one; removing disables recovery', () => {
  const dir = tmp();
  const v = new Vault(dir, FAST);
  const { recoveryCode: oldCode } = v.create('password123', { projects: [] });
  const newCode = v.setRecovery({ projects: [] });
  v.lock();
  assert.throws(() => new Vault(dir, FAST).recover(oldCode, 'xxxxxxxx1'), /BAD_KEY/);
  const w = new Vault(dir, FAST);
  w.recover(newCode, 'password456');
  w.removeRecovery({ projects: [] });
  w.lock();
  assert.strictEqual(new Vault(dir, FAST).hasRecovery(), false);
  assert.throws(() => new Vault(dir, FAST).recover(newCode, 'xxxxxxxx1'), /NO_RECOVERY/);
  assert.ok(new Vault(dir, FAST).checkPassword('password456'));
});

test('vault: a format-1 file opens, converts to format 2 and keeps an encrypted backup', () => {
  const dir = tmp();
  const salt = crypto.randomBytes(16);
  fs.writeFileSync(path.join(dir, 'vault.dat'), JSON.stringify(encrypt({ projects: [{ id: 'old' }] }, deriveKey('password123', salt, FAST), salt, FAST)));
  const v = new Vault(dir, FAST);
  assert.strictEqual(v.hasRecovery(), false);
  assert.throws(() => v.unlock('wrongpass1'), /BAD_KEY/);
  assert.deepStrictEqual(v.unlock('password123'), { projects: [{ id: 'old' }] });
  assert.strictEqual(JSON.parse(fs.readFileSync(v.file, 'utf8')).version, 2);
  assert.strictEqual(fs.readdirSync(dir).filter((f) => /^vault-format1-.*\.bak$/.test(f)).length, 1);
  const code = v.setRecovery({ projects: [{ id: 'old' }] });
  v.lock();
  assert.deepStrictEqual(new Vault(dir, FAST).recover(code, 'brandnew-1'), { projects: [{ id: 'old' }] });
});

async function start(dataDir) {
  const srv = createApp({ dataDir, kdf: FAST });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: res.status, body: await res.json() };
  };
  return { srv, call, clearCookie: () => { cookie = ''; } };
}

test('server: setup returns the code once; recover, replace and remove work end to end', async () => {
  const { srv, call, clearCookie } = await start(tmp());
  const setup = await call('POST', '/api/setup', { password: 'password123' });
  assert.match(setup.body.recoveryCode, /^\w{5}(-\w{5}){4}$/);
  assert.strictEqual((await call('GET', '/api/status')).body.recovery, true);
  await call('POST', '/api/projects', { name: 'Kept' });
  await call('POST', '/api/lock');
  clearCookie();

  assert.strictEqual((await call('POST', '/api/recover', { code: 'nope', newPassword: 'newpassword1' })).status, 400);
  assert.strictEqual((await call('POST', '/api/recover', { code: 'AAAAA-AAAAA-AAAAA-AAAAA-AAAAA', newPassword: 'newpassword1' })).status, 401);
  assert.strictEqual((await call('POST', '/api/recover', { code: setup.body.recoveryCode, newPassword: 'short' })).status, 400);
  const rec = await call('POST', '/api/recover', { code: setup.body.recoveryCode, newPassword: 'newpassword1' });
  assert.strictEqual(rec.status, 200);
  assert.strictEqual((await call('GET', '/api/data')).body.projects[0].name, 'Kept');

  assert.strictEqual((await call('POST', '/api/recovery', { currentPassword: 'password123' })).status, 401);
  const replaced = await call('POST', '/api/recovery', { currentPassword: 'newpassword1' });
  assert.strictEqual(replaced.status, 200);
  assert.notStrictEqual(replaced.body.recoveryCode, setup.body.recoveryCode);
  assert.ok(replaced.body.createdAt);
  assert.ok((await call('GET', '/api/info')).body.recoveryCreatedAt);

  await call('POST', '/api/lock'); clearCookie();
  assert.strictEqual((await call('POST', '/api/recover', { code: setup.body.recoveryCode, newPassword: 'newpassword2' })).status, 401);
  assert.strictEqual((await call('POST', '/api/recover', { code: replaced.body.recoveryCode, newPassword: 'newpassword2' })).status, 200);

  assert.strictEqual((await call('POST', '/api/recovery/remove', { currentPassword: 'newpassword2' })).status, 200);
  assert.strictEqual((await call('GET', '/api/status')).body.recovery, false);
  await call('POST', '/api/lock'); clearCookie();
  assert.strictEqual((await call('POST', '/api/recover', { code: replaced.body.recoveryCode, newPassword: 'newpassword3' })).status, 409);
  assert.strictEqual((await call('POST', '/api/unlock', { password: 'newpassword2' })).status, 200);
  srv.close();
});

test('server: recovery routes need auth and a same-site origin', async () => {
  const { srv, call } = await start(tmp());
  await call('POST', '/api/setup', { password: 'password123' });
  await call('POST', '/api/lock');
  assert.strictEqual((await call('POST', '/api/recovery', { currentPassword: 'password123' })).status, 401);
  const port = srv.address().port;
  const res = await fetch(`http://127.0.0.1:${port}/api/recover`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: '{}' });
  assert.strictEqual(res.status, 403);
  srv.close();
});
