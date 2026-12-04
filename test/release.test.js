const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createZip, readZip } = require('../lib/zip');
const { buildRelease, nextVersion } = require('../scripts/release');

test('zip round-trips text, binary, empty and non-ASCII files', () => {
  const bin = crypto.randomBytes(5000);
  const entries = [
    { name: 'a.txt', data: Buffer.from('hello '.repeat(200)) },
    { name: 'dir/bin.dat', data: bin },
    { name: 'empty.txt', data: Buffer.alloc(0) },
    { name: 'naïve – notes.md', data: Buffer.from('ü') },
  ];
  const back = readZip(createZip(entries));
  assert.deepStrictEqual(back.map((e) => e.name), entries.map((e) => e.name));
  back.forEach((e, i) => assert.ok(e.data.equals(entries[i].data), e.name));
});

test('nextVersion bumps and refuses older or invalid versions', () => {
  assert.strictEqual(nextVersion('1.3.0', null), '1.3.0');
  assert.strictEqual(nextVersion('1.3.0', 'patch'), '1.3.1');
  assert.strictEqual(nextVersion('1.3.9', 'minor'), '1.4.0');
  assert.strictEqual(nextVersion('1.3.9', 'major'), '2.0.0');
  assert.strictEqual(nextVersion('1.3.0', '1.10.0'), '1.10.0');
  assert.throws(() => nextVersion('1.3.0', '1.3.0'), /isn't newer/);
  assert.throws(() => nextVersion('1.3.0', '1.2.9'), /isn't newer/);
  assert.throws(() => nextVersion('1.3.0', 'banana'), /Unknown option/);
});

function fakeApp() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-rel-'));
  const w = (rel, text) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };
  w('package.json', '{\n  "name": "encrypted-project-notes",\n  "version": "1.3.0",\n  "private": true\n}\n');
  w('server.js', '// server');
  w('lib/store.js', '// store');
  w('public/index.html', '<!doctype html>');
  w('Vault Notes.html', 'launch');
  w('data/vault.dat', 'SECRET');
  w('data/.control', 'TOKEN');
  w('.previous/1.2.0/server.js', 'old');
  w('releases/VaultNotes-1.2.0.zip', 'old zip');
  w('.claude/settings.local.json', '{}');
  w('random.txt', 'not part of the app');
  return root;
}

test('buildRelease bumps the version and zips only app files', () => {
  const root = fakeApp();
  const r = buildRelease({ root, bump: 'patch' });
  assert.strictEqual(r.version, '1.3.1');
  assert.strictEqual(r.file, path.join(root, 'releases', 'VaultNotes-1.3.1.zip'));
  const pkgText = fs.readFileSync(path.join(root, 'package.json'), 'utf8');
  assert.strictEqual(pkgText, '{\n  "name": "encrypted-project-notes",\n  "version": "1.3.1",\n  "private": true\n}\n');

  const buf = fs.readFileSync(r.file);
  assert.strictEqual(r.sha256, crypto.createHash('sha256').update(buf).digest('hex'));
  const names = readZip(buf).map((e) => e.name).sort();
  assert.deepStrictEqual(names, ['Vault Notes.html', 'lib/store.js', 'package.json', 'public/index.html', 'server.js']);
  const inside = JSON.parse(readZip(buf).find((e) => e.name === 'package.json').data);
  assert.strictEqual(inside.version, '1.3.1');
});

test('dry run changes nothing; rebuild keeps the version', () => {
  const root = fakeApp();
  const dry = buildRelease({ root, bump: 'minor', dryRun: true });
  assert.strictEqual(dry.version, '1.4.0');
  assert.match(fs.readFileSync(path.join(root, 'package.json'), 'utf8'), /"1\.3\.0"/);
  assert.ok(!fs.existsSync(dry.file));

  const r = buildRelease({ root });
  assert.strictEqual(r.version, '1.3.0');
  assert.strictEqual(r.existed, false);
  assert.strictEqual(buildRelease({ root }).existed, true);
});

test('refuses a folder that is not Vault Notes', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-rel-'));
  fs.writeFileSync(path.join(root, 'package.json'), '{"name":"other","version":"1.0.0"}');
  assert.throws(() => buildRelease({ root }), /isn't the Vault Notes package/);
});
