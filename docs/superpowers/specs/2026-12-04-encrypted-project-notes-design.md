# Encrypted Project Notes — Design

## Intent
A private, single-user notes app for keeping records per project. Runs entirely from one local folder, with all data encrypted at rest and unlocked by a password chosen on first start.

## Goals
- Create, rename and delete **projects**.
- Inside a project, create, edit and delete **entries**.
- An entry has a **header** and any number of **values**. Each value is either:
  - **Text**: free-form, multi-line
  - **Key/value**: a label and a value, e.g. `Server IP → 10.0.0.4`
- Data is stored in a single encrypted file inside the app folder.
- A password is set on first launch and required to unlock after that.
- The UI is modern, clean and fast.

## Non-goals
- Multiple users, sync, cloud or sharing.
- Password recovery. A lost password means the data is lost, by design.
- Attachments and images.

## Approaches considered
1. **Local web app (chosen):** a small Node server bound to `127.0.0.1` serves a single-page UI in the browser. It's light, has no dependencies and is portable.
2. Electron desktop app: has its own window, but needs about 200 MB of dependencies and a build step.
3. Single HTML file with the browser's file access API: only works in Chrome or Edge, and the folder has to be re-picked each session.

## Design
**Runtime:** Node.js (v18+) using only built-in modules (`http`, `crypto`, `fs`), so nothing needs installing. You start it with `npm start`, which serves on `http://127.0.0.1:4321` and opens the browser.

**Storage:** `data/vault.dat`, a JSON envelope:
```
{ version, kdf: { name: "scrypt", N, r, p, salt }, iv, tag, ciphertext }
```
- The key is derived with scrypt (N=2^15, r=8, p=1, 16-byte random salt) into a 256-bit key.
- The whole vault is encrypted with AES-256-GCM, using a fresh 12-byte IV on every save. The GCM tag detects tampering and wrong passwords.
- Writes are atomic: the app writes a temp file and then renames it. The previous version is kept as `vault.bak`.
- If `vault.dat` doesn't exist, the app shows the "Create password" screen. The minimum password length is 8, and it must be typed twice.

**Decrypted data model**
```
{ projects: [ { id, name, createdAt, updatedAt,
    entries: [ { id, header, createdAt, updatedAt,
      values: [ { id, type: "text", text } | { id, type: "kv", key, value } ] } ] } ] }
```

**Session**
- After unlock, the derived key and decrypted data live only in server memory.
- The browser gets a random session token as an HttpOnly, SameSite=Strict cookie.
- The vault locks automatically after 15 minutes of inactivity, or when you press the Lock button. Locking wipes the key and data from memory.
- You can change your password from Settings. This re-encrypts the vault with a new salt.

**API (JSON):** `status`, `setup`, `unlock`, `lock`, `change-password`, then project and entry CRUD. Every save re-encrypts the file.

**UI:** a single page in vanilla JS and CSS.
- Lock and setup screens: a centred card with a password field and a show/hide toggle.
- Main layout: a projects sidebar on the left (with search and a "+ New project" button) and the entries list for the selected project on the right.
- Entries are shown as cards: the header, then the values. Key/value pairs show as aligned two-column rows and text as paragraphs. Each value has a copy button.
- Entries are edited inline: you add text or key/value rows, remove them, and reorder them with up/down buttons.
- Global search covers entry headers and values in the current project.
- The theme follows the system dark/light setting, with a manual toggle.
- Toasts confirm actions, and a confirmation dialog appears before any delete.

## Left to the builder
Exact visual styling, keyboard shortcuts, and empty-state copy.
