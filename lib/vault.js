'use strict';
/**
 * Encrypted vault file.
 *
 * File format 2 (current):
 *   A random 256-bit data key encrypts the notes (AES-256-GCM, fresh IV on every save).
 *   The data key itself is stored "wrapped" (encrypted) once per way of unlocking:
 *     keys.password  – wrapped with a key derived from the password (scrypt)
 *     keys.recovery  – optional, wrapped with a key derived from the recovery code (scrypt)
 *   Either one can recover the data key. Changing the password only re-wraps the data key.
 *
 * File format 1 (legacy): the password-derived key encrypted the notes directly.
 *   Still readable; converted to format 2 on first unlock (an encrypted backup is kept).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const DEFAULT_KDF = { N: 2 ** 15, r: 8, p: 1 };
const KEY_LEN = 32;
const FORMAT_VERSION = 2;

function deriveKey(secret, salt, params = DEFAULT_KDF) {
  const { N, r, p } = params;
  return crypto.scryptSync(String(secret).normalize('NFKC'), salt, KEY_LEN, {
    N, r, p, maxmem: 256 * N * r + 1024 * 1024,
  });
}

function seal(plain, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  return { iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ct.toString('base64') };
}

function open(box, key) {
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(box.tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(box.ciphertext, 'base64')), decipher.final()]);
  } catch {
    throw new Error('BAD_KEY');
  }
}

// ---- Format 1 helpers (legacy; kept for reading old vaults and for tests) ----
function encrypt(data, key, salt, params = DEFAULT_KDF) {
  return {
    version: 1,
    kdf: { name: 'scrypt', N: params.N, r: params.r, p: params.p, salt: salt.toString('base64') },
    ...seal(Buffer.from(JSON.stringify(data), 'utf8'), key),
  };
}
function decrypt(env, key) {
  const plain = open(env, key);
  try { return JSON.parse(plain.toString('utf8')); } catch { throw new Error('BAD_KEY'); }
}

// ---- Recovery codes ----
// 25 characters of Crockford base32 (125 bits), shown as 5 groups: 7KQ2M-X9RTA-...
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LEN = 25;

function generateRecoveryCode() {
  const bytes = crypto.randomBytes(CODE_LEN);
  let s = '';
  for (let i = 0; i < CODE_LEN; i++) s += ALPHABET[bytes[i] & 31];
  return s.match(/.{5}/g).join('-');
}

/** Accepts any case, spaces or dashes, and common look-alikes (O→0, I/L→1). Throws BAD_CODE. */
function normalizeRecoveryCode(input) {
  const s = String(input ?? '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (s.length !== CODE_LEN || [...s].some((c) => !ALPHABET.includes(c))) throw new Error('BAD_CODE');
  return s;
}

function wrapKey(dataKey, secret, params) {
  const salt = crypto.randomBytes(16);
  const kek = deriveKey(secret, salt, params);
  const box = seal(dataKey, kek);
  kek.fill(0);
  return { kdf: { name: 'scrypt', N: params.N, r: params.r, p: params.p, salt: salt.toString('base64') }, ...box };
}

function unwrapKey(entry, secret) {
  const kek = deriveKey(secret, Buffer.from(entry.kdf.salt, 'base64'), { N: entry.kdf.N, r: entry.kdf.r, p: entry.kdf.p });
  try { return open(entry, kek); } finally { kek.fill(0); }
}

class Vault {
  constructor(dir, kdfParams = DEFAULT_KDF) {
    this.dir = dir;
    this.file = path.join(dir, 'vault.dat');
    this.backup = path.join(dir, 'vault.bak');
    this.kdfParams = kdfParams;
    this._dataKey = null;
    this._keys = null; // wrapped copies of the data key, as stored in the file
  }

  get isUnlocked() { return this._dataKey !== null; }

  exists() { return fs.existsSync(this.file); }

  /** Is a recovery code set up? Readable while locked (it reveals nothing secret). */
  hasRecovery() {
    if (this._keys) return !!this._keys.recovery;
    try { return !!this._read().keys?.recovery; } catch { return false; }
  }

  recoveryCreatedAt() { return this._keys?.recovery?.createdAt ?? null; }

  /** Creates a new vault. Returns { data, recoveryCode } – the code is not stored anywhere in clear. */
  create(password, initial = { projects: [] }, { withRecovery = true } = {}) {
    if (this.exists()) throw new Error('EXISTS');
    fs.mkdirSync(this.dir, { recursive: true });
    this._dataKey = crypto.randomBytes(KEY_LEN);
    this._keys = { password: wrapKey(this._dataKey, password, this.kdfParams) };
    let recoveryCode = null;
    if (withRecovery) {
      recoveryCode = generateRecoveryCode();
      this._keys.recovery = { ...wrapKey(this._dataKey, normalizeRecoveryCode(recoveryCode), this.kdfParams), createdAt: new Date().toISOString() };
    }
    this._write(initial);
    return { data: initial, recoveryCode };
  }

  unlock(password) {
    const env = this._read();
    if (env.version === 1 || !env.keys) return this._unlockLegacy(env, password);
    const dataKey = unwrapKey(env.keys.password, password);
    const data = this._decryptData(env, dataKey);
    this._dataKey = dataKey; this._keys = env.keys;
    return data;
  }

  /** Opens the vault with the recovery code and sets a new password. Throws NO_RECOVERY / BAD_CODE / BAD_KEY. */
  recover(code, newPassword) {
    const env = this._read();
    if (!env.keys?.recovery) throw new Error('NO_RECOVERY');
    const dataKey = unwrapKey(env.keys.recovery, normalizeRecoveryCode(code));
    const data = this._decryptData(env, dataKey);
    this._dataKey = dataKey;
    this._keys = { ...env.keys, password: wrapKey(dataKey, newPassword, this.kdfParams) };
    this._write(data);
    return data;
  }

  save(data) {
    if (!this.isUnlocked) throw new Error('LOCKED');
    this._write(data);
  }

  changePassword(newPassword, data) {
    if (!this.isUnlocked) throw new Error('LOCKED');
    this._keys = { ...this._keys, password: wrapKey(this._dataKey, newPassword, this.kdfParams) };
    this._write(data ?? this._decryptData(this._read(), this._dataKey));
  }

  /** Creates (or replaces) the recovery code. Returns the new code; any old code stops working. */
  setRecovery(data) {
    if (!this.isUnlocked) throw new Error('LOCKED');
    const code = generateRecoveryCode();
    this._keys = { ...this._keys, recovery: { ...wrapKey(this._dataKey, normalizeRecoveryCode(code), this.kdfParams), createdAt: new Date().toISOString() } };
    this._write(data);
    return code;
  }

  removeRecovery(data) {
    if (!this.isUnlocked) throw new Error('LOCKED');
    const { recovery, ...rest } = this._keys;
    this._keys = rest;
    this._write(data);
  }

  /** Checks a password without changing what is unlocked. */
  checkPassword(password) {
    try { unwrapKey(this._read().keys.password, password).fill(0); return true; } catch { return false; }
  }

  lock() {
    if (this._dataKey) this._dataKey.fill(0);
    this._dataKey = null; this._keys = null;
  }

  _read() {
    let env;
    try {
      env = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      const ok = env && env.iv && env.tag && env.ciphertext && (env.keys?.password?.kdf || env.kdf);
      if (!ok) throw new Error();
    } catch {
      throw new Error('CORRUPT');
    }
    return env;
  }

  _decryptData(env, dataKey) {
    const plain = open(env, dataKey);
    try { return JSON.parse(plain.toString('utf8')); } catch { throw new Error('CORRUPT'); }
  }

  _unlockLegacy(env, password) {
    const salt = Buffer.from(env.kdf.salt, 'base64');
    const key = deriveKey(password, salt, { N: env.kdf.N, r: env.kdf.r, p: env.kdf.p });
    const data = decrypt(env, key);
    key.fill(0);
    // Convert to format 2: keep an encrypted copy of the old file first.
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.copyFileSync(this.file, path.join(this.dir, `vault-format1-${stamp}.bak`));
    this._dataKey = crypto.randomBytes(KEY_LEN);
    this._keys = { password: wrapKey(this._dataKey, password, this.kdfParams) };
    this._write(data);
    this.convertedFromLegacy = true;
    return data;
  }

  _write(data) {
    const env = { version: FORMAT_VERSION, keys: this._keys, ...seal(Buffer.from(JSON.stringify(data), 'utf8'), this._dataKey) };
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(env), { mode: 0o600 });
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.backup);
    fs.renameSync(tmp, this.file);
  }
}

module.exports = { Vault, deriveKey, encrypt, decrypt, DEFAULT_KDF, generateRecoveryCode, normalizeRecoveryCode };
