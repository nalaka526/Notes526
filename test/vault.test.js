const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Vault, deriveKey, encrypt, decrypt } = require('../lib/vault');

const FAST = { N: 1024, r: 8, p: 1 };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'vault-'));

test('encrypt/decrypt round-trip', () => {
  const salt = Buffer.alloc(16, 1);
  const key = deriveKey('password123', salt, FAST);
  const env = encrypt({ a: 1 }, key, salt, FAST);
  assert.deepStrictEqual(decrypt(env, key), { a: 1 });
  assert.ok(!JSON.stringify(env).includes('"a"'));
});

test('wrong key throws BAD_KEY', () => {
  const salt = Buffer.alloc(16, 1);
  const env = encrypt({ a: 1 }, deriveKey('password123', salt, FAST), salt, FAST);
  assert.throws(() => decrypt(env, deriveKey('wrongpass1', salt, FAST)), /BAD_KEY/);
});

test('tampered ciphertext throws BAD_KEY', () => {
  const salt = Buffer.alloc(16, 1);
  const key = deriveKey('password123', salt, FAST);
  const env = encrypt({ a: 1 }, key, salt, FAST);
  const buf = Buffer.from(env.ciphertext, 'base64');
  buf[0] ^= 0xff;
  env.ciphertext = buf.toString('base64');
  assert.throws(() => decrypt(env, key), /BAD_KEY/);
});

test('Vault create/unlock/save/backup/changePassword', () => {
  const dir = tmp();
  const v = new Vault(dir, FAST);
  assert.strictEqual(v.exists(), false);
  v.create('password123');
  assert.strictEqual(v.exists(), true);
  assert.throws(() => new Vault(dir, FAST).create('password123'), /EXISTS/);

  v.save({ projects: [{ id: 'p1', name: 'X', entries: [] }] });
  assert.ok(fs.existsSync(path.join(dir, 'vault.bak')));
  const raw = fs.readFileSync(path.join(dir, 'vault.dat'), 'utf8');
  assert.ok(!raw.includes('"X"'));

  const v2 = new Vault(dir, FAST);
  assert.throws(() => v2.unlock('wrongpass1'), /BAD_KEY/);
  assert.strictEqual(v2.unlock('password123').projects[0].name, 'X');

  v2.changePassword('newpassword1');
  v2.lock();
  assert.strictEqual(v2.isUnlocked, false);
  assert.throws(() => new Vault(dir, FAST).unlock('password123'), /BAD_KEY/);
  assert.strictEqual(new Vault(dir, FAST).unlock('newpassword1').projects[0].name, 'X');
});

test('corrupt file throws, does not crash', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'vault.dat'), 'garbage');
  assert.throws(() => new Vault(dir, FAST).unlock('password123'), /CORRUPT|BAD_KEY/);
});
