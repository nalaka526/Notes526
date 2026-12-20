#!/usr/bin/env node
'use strict';
/**
 * Builds a release zip for deploying Notes526 to another folder or PC.
 *
 *   node scripts/release.js                 rebuild the current version
 *   node scripts/release.js patch           1.0.0 -> 1.0.1, then build
 *   node scripts/release.js minor | major   1.0.0 -> 1.1.0 / 2.0.0
 *   node scripts/release.js 1.2.0           set an exact (newer) version
 *   add --dry-run to only list what would go in the zip
 *
 * Output: releases\Notes526-<version>.zip, plus its SHA-256 for the updater's -Sha256 check.
 * Your notes (data\) and local folders are never included.
 *
 * The version on GitHub (package.json on main) is the one source of truth. Normal releases are
 * made on GitHub by the "Release" workflow (Actions > Release > Run workflow), which bumps and
 * commits package.json, tags vX.Y.Z and publishes this same zip. A bump made here, in a folder
 * that isn't a git checkout (e.g. a downloaded source zip), never reaches GitHub; the script warns.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createZip, readZip } = require('../lib/zip');

// Everything a release contains. Anything else (data, .previous, releases, .claude, ...) stays out.
const RELEASE_ITEMS = [
  'server.js', 'package.json', 'README.md',
  'lib', 'public', 'launcher', 'scripts', 'test', 'docs',
  'Notes526.html', 'Install Notes526.cmd', 'Setup Launcher.cmd', 'Update Notes526.cmd', 'Uninstall Notes526.cmd', 'Make Release.cmd',
];
const APP_NAME = 'encrypted-project-notes';

function parseVersion(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v).trim());
  if (!m) return null;
  return m.slice(1).map(Number);
}
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

function nextVersion(current, bump) {
  const cur = parseVersion(current);
  if (!cur) throw new Error(`package.json has an unexpected version: ${current}`);
  if (!bump) return current;
  if (bump === 'patch') return `${cur[0]}.${cur[1]}.${cur[2] + 1}`;
  if (bump === 'minor') return `${cur[0]}.${cur[1] + 1}.0`;
  if (bump === 'major') return `${cur[0] + 1}.0.0`;
  const exact = parseVersion(bump);
  if (!exact) throw new Error(`Unknown option "${bump}". Use patch, minor, major or a version like 1.1.0.`);
  if (cmp(exact, cur) <= 0) throw new Error(`${bump} isn't newer than the current version ${current}.`);
  return exact.join('.');
}

function collectFiles(root) {
  const files = [];
  const walk = (rel) => {
    const abs = path.join(root, rel);
    const st = fs.statSync(abs);
    if (st.isDirectory()) {
      for (const name of fs.readdirSync(abs).sort()) walk(path.join(rel, name));
    } else if (st.isFile()) {
      files.push({ name: rel.split(path.sep).join('/'), abs, size: st.size, mtime: st.mtime });
    }
  };
  for (const item of RELEASE_ITEMS) if (fs.existsSync(path.join(root, item))) walk(item);
  return files;
}

/** True if root is (inside) a git checkout, i.e. a version bump here can be committed. */
function isGitCheckout(root) {
  let dir = path.resolve(root);
  for (;;) {
    if (fs.existsSync(path.join(dir, '.git'))) return true;
    const up = path.dirname(dir);
    if (up === dir) return false;
    dir = up;
  }
}

/** Bumps the version (if asked) and writes the zip. Returns details for printing. */
function buildRelease({ root = path.join(__dirname, '..'), bump = null, outDir = null, dryRun = false } = {}) {
  const pkgFile = path.join(root, 'package.json');
  const pkgText = fs.readFileSync(pkgFile, 'utf8');
  const pkg = JSON.parse(pkgText);
  if (pkg.name !== APP_NAME) throw new Error(`${pkgFile} isn't the Notes526 package.`);
  const from = pkg.version;
  const version = nextVersion(from, bump);

  if (version !== from && !dryRun) {
    // Change only the version text so the rest of package.json keeps its formatting.
    const updated = pkgText.replace(/("version"\s*:\s*")[^"]*(")/, `$1${version}$2`);
    fs.writeFileSync(pkgFile, updated);
  }

  const files = collectFiles(root);
  const out = path.join(outDir || path.join(root, 'releases'), `Notes526-${version}.zip`);
  const result = { from, version, file: out, files, count: files.length, gitCheckout: isGitCheckout(root) };
  if (dryRun) return result;

  const zip = createZip(files.map((f) => ({ name: f.name, data: fs.readFileSync(f.abs), mtime: f.mtime })));
  // Check the archive reads back and carries the right version before calling it done.
  const inside = readZip(zip).find((e) => e.name === 'package.json');
  if (!inside || JSON.parse(inside.data).version !== version) throw new Error('The zip did not verify. Nothing was written.');

  fs.mkdirSync(path.dirname(out), { recursive: true });
  const existed = fs.existsSync(out);
  fs.writeFileSync(out, zip);
  return { ...result, existed, size: zip.length, sha256: crypto.createHash('sha256').update(zip).digest('hex') };
}

const kb = (n) => (n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(2)} MB`);

function main(argv, { root } = {}) {
  const dryRun = argv.includes('--dry-run');
  const args = argv.filter((a) => !a.startsWith('--'));
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^[\s\S]*?\/\*\*/, '').replace(/^ \* ?/gm, ''));
    return 0;
  }
  try {
    const r = buildRelease({ root, bump: args[0] || null, dryRun });
    console.log('');
    if (dryRun) {
      console.log(`  Dry run: Notes526-${r.version}.zip would contain ${r.count} files:`);
      for (const f of r.files) console.log(`    ${f.name}  (${kb(f.size)})`);
      console.log('');
      return 0;
    }
    console.log(r.version === r.from
      ? `  Version ${r.version} (unchanged)`
      : `  Version ${r.from} -> ${r.version} (package.json updated)`);
    console.log(`  ${r.existed ? 'Replaced' : 'Created'}  ${r.file}`);
    console.log(`  ${r.count} files, ${kb(r.size)}`);
    console.log(`  SHA-256  ${r.sha256}`);
    console.log('');
    console.log('  To deploy on another copy, double-click "Update Notes526.cmd" there and paste the zip path,');
    console.log('  or run:');
    console.log(`    powershell -ExecutionPolicy Bypass -File launcher\\update.ps1 -Source "${r.file}" -Sha256 ${r.sha256}`);
    if (r.version === r.from) console.log('\n  Note: copies already on this version will refuse it. Use "patch" to bump the version.');
    if (r.version !== r.from) console.log('\n  This copy now shows a restart banner because package.json changed. Click Restart now.');
    if (r.version !== r.from && !r.gitCheckout) {
      console.log(`\n  Warning: this folder isn't a git checkout, so version ${r.version} exists only here, not on GitHub.`);
      console.log('  To keep GitHub, the release zip and your installed copy on the same version, make releases with');
      console.log('  the GitHub "Release" workflow instead (Actions > Release > Run workflow).');
    }
    console.log('');
    return 0;
  } catch (e) {
    console.error(`\n  Release failed: ${e.message}\n`);
    return 1;
  }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { buildRelease, nextVersion, collectFiles, isGitCheckout, main, RELEASE_ITEMS };
