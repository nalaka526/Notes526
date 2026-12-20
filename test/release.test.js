const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createZip, readZip } = require('../lib/zip');
const { buildRelease, nextVersion, isGitCheckout, main } = require('../scripts/release');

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
  w('Notes526.html', 'launch');
  w('data/vault.dat', 'SECRET');
  w('data/.control', 'TOKEN');
  w('.previous/1.2.0/server.js', 'old');
  w('releases/Notes526-1.2.0.zip', 'old zip');
  w('.claude/settings.local.json', '{}');
  w('random.txt', 'not part of the app');
  return root;
}

test('buildRelease bumps the version and zips only app files', () => {
  const root = fakeApp();
  const r = buildRelease({ root, bump: 'patch' });
  assert.strictEqual(r.version, '1.3.1');
  assert.strictEqual(r.file, path.join(root, 'releases', 'Notes526-1.3.1.zip'));
  const pkgText = fs.readFileSync(path.join(root, 'package.json'), 'utf8');
  assert.strictEqual(pkgText, '{\n  "name": "encrypted-project-notes",\n  "version": "1.3.1",\n  "private": true\n}\n');

  const buf = fs.readFileSync(r.file);
  assert.strictEqual(r.sha256, crypto.createHash('sha256').update(buf).digest('hex'));
  const names = readZip(buf).map((e) => e.name).sort();
  assert.deepStrictEqual(names, ['Notes526.html', 'lib/store.js', 'package.json', 'public/index.html', 'server.js']);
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

test('refuses a folder that is not Notes526', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-rel-'));
  fs.writeFileSync(path.join(root, 'package.json'), '{"name":"other","version":"1.0.0"}');
  assert.throws(() => buildRelease({ root }), /isn't the Notes526 package/);
});

/** Runs release.js's command-line entry point on root and returns what it printed. */
function runMain(argv, root) {
  const lines = [];
  const log = console.log;
  const err = console.error;
  console.log = (...a) => lines.push(a.join(' '));
  console.error = console.log;
  try {
    const code = main(argv, { root });
    return { code, out: lines.join('\n') };
  } finally {
    console.log = log;
    console.error = err;
  }
}

test('command line keeps the Created and SHA-256 lines other tools read', () => {
  const root = fakeApp();
  const first = runMain(['1.4.0'], root);
  assert.strictEqual(first.code, 0);
  const zip = path.join(root, 'releases', 'Notes526-1.4.0.zip');
  assert.ok(first.out.split('\n').some((l) => l.trim() === `Created  ${zip}`), first.out);
  const sha = /SHA-256\s+([0-9a-f]{64})\b/.exec(first.out);
  assert.ok(sha, first.out);
  assert.strictEqual(sha[1], crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex'));

  const again = runMain([], root);
  assert.strictEqual(again.code, 0);
  assert.ok(again.out.split('\n').some((l) => l.trim() === `Replaced  ${zip}`), again.out);
  assert.match(again.out, /SHA-256\s+[0-9a-f]{64}\b/);
});

test('bumping outside a git checkout warns that GitHub will not have the version', () => {
  const root = fakeApp();
  assert.strictEqual(isGitCheckout(root), false);
  const bumped = runMain(['patch'], root);
  assert.strictEqual(bumped.code, 0);
  assert.match(bumped.out, /isn't a git checkout, so version 1\.3\.1 exists only here/);
  assert.match(bumped.out, /"Release" workflow/);
  // A plain rebuild changes no version, so there is nothing to warn about.
  assert.doesNotMatch(runMain([], root).out, /isn't a git checkout/);
});

test('bumping inside a git checkout does not warn', () => {
  const root = fakeApp();
  fs.mkdirSync(path.join(root, '.git'));
  assert.strictEqual(isGitCheckout(root), true);
  assert.strictEqual(isGitCheckout(path.join(root, 'lib')), true, 'found from a subfolder too');
  const r = buildRelease({ root, bump: 'patch' });
  assert.strictEqual(r.gitCheckout, true);
  assert.doesNotMatch(runMain(['patch'], root).out, /isn't a git checkout/);
  fs.writeFileSync(path.join(root, '.git', 'HEAD'), 'ref: refs/heads/main');
  const zipped = readZip(fs.readFileSync(buildRelease({ root }).file)).map((e) => e.name);
  assert.ok(zipped.every((n) => !n.startsWith('.git')), '.git is never zipped');
});

test('a failed release prints "Release failed" and exits 1', () => {
  const root = fakeApp();
  const r = runMain(['1.0.0'], root);
  assert.strictEqual(r.code, 1);
  assert.match(r.out, /Release failed: 1\.0\.0 isn't newer/);
});

test('the GitHub Release workflow bumps, builds, tags and publishes with release.js', () => {
  const wf = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'release.yml'), 'utf8');
  assert.match(wf, /workflow_dispatch:/);
  assert.match(wf, /contents: write/);
  assert.match(wf, /require\("\.\/scripts\/release"\)/, 'builds with the same script as local releases');
  assert.match(wf, /git add package\.json/, 'commits the bumped version to main');
  assert.match(wf, /git push --atomic origin HEAD:main "refs\/tags\/v/, 'pushes the commit and tag together');
  assert.match(wf, /gh release create "v\$VERSION" "\$FILE"/, 'attaches the zip it built');
  assert.match(wf, /npm test/);
  // main requires the "checks" status. Checks from workflow_dispatch runs don't count toward it,
  // so the workflow reports its own npm test run as a "checks" commit status before pushing.
  assert.match(wf, /statuses: write/);
  assert.match(wf, /statuses\/\$SHA/);
  assert.match(wf, /-f state=success -f context=checks/);
  assert.ok(wf.indexOf('npm test') < wf.indexOf('context=checks'), 'tests run before the status is reported');
  assert.ok(wf.indexOf('HEAD:refs/heads/$BRANCH"') < wf.indexOf('context=checks'), 'GitHub has the commit before its status is set');
  assert.ok(wf.indexOf('context=checks') < wf.indexOf('HEAD:main'), 'the status is set before the push to main');
  assert.doesNotMatch(wf, /ci\.yml\/dispatches/, 'dispatched ci runs never satisfy a required check');
  const ci = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'ci.yml'), 'utf8');
  assert.match(ci, /^\s{2}checks:/m, 'the job is still named "checks", the required status');
});

test('package.json carries a plain x.y.z version for the updater to compare', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
});
