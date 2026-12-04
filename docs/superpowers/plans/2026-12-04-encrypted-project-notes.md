# Encrypted Project Notes Implementation Plan

> **For agentic workers:** Executed natively (superpowers:executing-plans). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Local, password-protected, encrypted notes app organised by project → entry → values.

**Architecture:** Node `http` server on 127.0.0.1 serving a vanilla-JS SPA. `lib/vault.js` handles crypto + file I/O, `lib/store.js` is pure data-model operations, `server.js` is routes + session.

**Tech Stack:** Node ≥18 built-ins only (`http`, `crypto`, `fs`, `node:test`). Vanilla HTML/CSS/JS.

**Spec:** `docs/superpowers/specs/2026-12-04-encrypted-project-notes-design.md`

## Global Constraints
- No npm dependencies.
- Bind to `127.0.0.1:4321` (override with `PORT`).
- scrypt N=2^15, r=8, p=1, 16-byte salt, 32-byte key; AES-256-GCM, 12-byte IV fresh on every save.
- Vault file `data/vault.dat`, backup `data/vault.bak`, atomic write via temp + rename.
- Password minimum 8 characters. Auto-lock after 15 minutes idle.

## Review Focus
1. Wrong password → `unlock` returns 401 with "Incorrect password", and the vault is untouched.
2. Corrupted or tampered vault file → unlock fails cleanly with an error, no crash.
3. Calling `setup` when a vault already exists → rejected with 409 (an existing vault must never be overwritten).
4. An API call after the session has expired or been locked → 401, and the UI returns to the lock screen.
5. Empty header and empty values → the entry is still saved; whitespace-only headers become "Untitled".

---

### Task 1: Vault crypto + storage
**Files:** Create `lib/vault.js`, `test/vault.test.js`, `package.json`

**Interfaces (Produces):**
- `deriveKey(password: string, salt: Buffer, params?) -> Buffer`
- `encrypt(data: object, key: Buffer, salt: Buffer) -> Envelope`
- `decrypt(env: Envelope, key: Buffer) -> object` (throws `Error('BAD_KEY')` on GCM failure)
- `class Vault(dir)` with `exists()`, `create(password)`, `unlock(password) -> data`, `save(data)`, `changePassword(newPassword)`, `lock()`, `isUnlocked`

- [ ] Tests: round-trip; wrong password throws `BAD_KEY`; tampered ciphertext throws; `create` on an existing vault throws `EXISTS`; save writes `vault.bak`; changePassword makes the old password fail and the new one work.
- [ ] Implement, then run `node --test` and confirm PASS.

### Task 2: Data-model operations
**Files:** Create `lib/store.js`, `test/store.test.js`

**Interfaces (Produces):** pure functions operating on `data`:
`addProject(data, name)`, `renameProject(data, id, name)`, `deleteProject(data, id)`,
`addEntry(data, projectId, {header, values})`, `updateEntry(data, projectId, entryId, {header, values})`, `deleteEntry(data, projectId, entryId)`,
`sanitizeValues(values) -> Value[]` (keeps only `text` / `kv`, assigns missing ids).

- [ ] Tests: CRUD; a blank header becomes "Untitled"; unknown value types are dropped; an unknown id throws `NOT_FOUND`.
- [ ] Implement, then run `node --test` and confirm PASS.

### Task 3: HTTP server + session
**Files:** Create `server.js`, `test/server.test.js`

Routes (JSON): `GET /api/status`, `POST /api/setup`, `POST /api/unlock`, `POST /api/lock`, `POST /api/change-password`, `GET /api/data`, `POST /api/projects`, `PATCH|DELETE /api/projects/:id`, `POST /api/projects/:id/entries`, `PATCH|DELETE /api/projects/:pid/entries/:eid`. Static files are served from `public/`.

Session: random 32-byte hex token in an HttpOnly, SameSite=Strict cookie `sid`. Idle timer of 15 minutes, after which the vault is locked.

- [ ] Tests (start the server on a random port with a temp dir): setup → 200; second setup → 409; unlock with the wrong password → 401; data without a cookie → 401; create a project and an entry, then lock, unlock and confirm the data persisted.
- [ ] Implement, then run `node --test` and confirm PASS.

### Task 4: UI
**Files:** Create `public/index.html`, `public/styles.css`, `public/app.js`

Screens: setup/unlock card; main layout with a project sidebar (search, new, rename, delete), an entries pane (search, new entry, cards with copy buttons), an inline entry editor (header, add text / add key-value, reorder, remove), a settings modal (change password, theme), toasts, and a confirm dialog. A 401 from any call returns the user to the lock screen.

- [ ] Run the app and check the full flow in the browser: setup → create project → add entry with both value types → lock → unlock → data present; confirm `vault.dat` is not plain text.
