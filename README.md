# Notes526

A local, password-protected notes app for keeping records per project. Everything stays in this folder, and the data is encrypted at rest.

## Install

You need **Windows 10 or 11** and **[Node.js](https://nodejs.org) 18 or later**. The installer can install Node.js for you. Nothing else is required: the app has no dependencies to download (the note editor library is bundled in the app folder).

### 1. Get the files

Pick one of these:

- **Release zip (recommended):** on the [Releases page](https://github.com/nalaka526/Notes526/releases), download `Notes526-<version>.zip` from the latest release.
- **Source zip:** on the [repository page](https://github.com/nalaka526/Notes526), click **Code → Download ZIP**.
- **Git:** `git clone https://github.com/nalaka526/Notes526.git "Notes526"`

If you downloaded a zip, extract it into the folder you want to run the app from, for example `C:\Apps\Notes526`. Choose the final location now: the launcher is tied to the folder, so if you move it later, run the installer again. Pick a folder your user account can write to: Notes526 keeps your notes and update backups inside it. Folders under `C:\Program Files` won't work, and the installer and updater stop with an explanation if the folder is read-only.

### 2. Run the installer

Double-click **`Install Notes526.cmd`** in that folder. It:

1. checks for Node.js 18+, and offers to install the LTS version with `winget` if it's missing
2. removes Windows' "downloaded from the internet" block from the app's files
3. registers the `notes526://` link that the Start and Stop buttons on the launch page use
4. offers to add a **Notes526** shortcut to your desktop
5. offers to open the app

It needs no admin rights, changes settings for your Windows user only, and never touches `data\`. It's safe to run again.

**"Not digitally signed" errors:** Windows marks downloaded files, and PowerShell may then refuse to run the app's scripts. Always start them through the `.cmd` files (Install, Setup Launcher, Update, Uninstall): those clear the mark first and run the scripts with a per-run exception, without changing any settings. Don't right-click a `.ps1` file and choose "Run with PowerShell". If your organisation requires signed scripts, the `.cmd` files say so; ask IT to allow them, or skip the launcher and run `npm start` in a terminal.

From a terminal, for an unattended install that answers yes to every question:

```powershell
powershell -ExecutionPolicy Bypass -File launcher\install.ps1 -Yes
```

Other options: `-NoShortcut`, `-NoLauncher`, `-NoStart`.

### 3. First start

Open **`Notes526.html`** (or the desktop shortcut) and press **Start Notes526**. The first time, the browser asks whether to open the Notes526 link; tick "always allow".

Choose a password. You then get a **recovery code**, shown only once: store it somewhere safe outside the computer.

### Moving existing notes to a new install

Before the first start, copy `data\vault.dat` from the old folder into a `data` folder in the new one. Open it with the same password; your recovery code works there too.

### Uninstall

Double-click **`Uninstall Notes526.cmd`**. It removes the launcher link and the desktop shortcut. Then delete the folder. Copy `data\` first if you might need your notes again.

## Run

**Easiest:** open **`Notes526.html`** and press **Start Notes526**. The server starts in the background and the page goes into the app.

The installer sets up the launcher. You can also do this step on its own by double-clicking **`Setup Launcher.cmd`**. It registers a `notes526://` link for your Windows user, which is what the Start button uses. It needs no admin rights and writes only to `HKCU\Software\Classes\notes526`. Run it again if you move the folder. To undo it, run `launcher\remove-launcher.ps1`. The first time you press Start, the browser asks whether to open the link; tick "always allow" to skip that prompt.

To stop the background server, press **Stop Notes526** on the launch page, or go to **Settings → App → Stop Notes526** in the app. If Stop on the launch page does nothing, double-click `Setup Launcher.cmd` once more to refresh the launcher link.

**Or from a terminal:**

```powershell
npm start
```

This opens `http://127.0.0.1:4321` in your browser. The first time, you choose a password; after that you unlock with it.

Requires Node.js 18 or later. There are no dependencies to install: the note editor library is bundled in `public/`.

## How it works

- **Dashboard:** after you unlock, you land on a dashboard with stats, a **Favourites** section, and cards for all your projects. Star a project on its card or next to its title to make it a favourite.
- **Duplicate a project:** use the copy icon next to a project's title or on its dashboard card. The copy gets the project's current entries. Archived entries, version history and the favourite star are not copied.
- **Notepad:** keep as many formatted scratch pages (notepads) as you like, opened with **Notepad** in the sidebar under **Dashboard**. Your notepads are listed on the left; the selected one fills the rest of the page. **+** (or **New notepad**) adds one with a default title **Note 1**, **Note 2**, … (the next number not already used); the title is shown above the editor; to rename the notepad, click the pencil (**Edit title**) next to it, type the new title and click **Save title** (Enter or clicking away also saves, Esc cancels). The bin icon deletes the selected notepad permanently, after you confirm. Paste or type anything; each notepad is saved automatically about a second after you stop typing (and before you switch notepads, leave the page or lock), and it is encrypted in the vault with everything else, so it is still there after you lock, unlock or restart. It has the same formatting toolbar, shortcuts and paste rules as notes. Each notepad holds up to 200,000 characters of formatted text; anything longer is not saved (the status line says **Not saved**) until you shorten it, so the end of a long paste is never cut off silently. When you update from a version with a single notepad, its content becomes **Note 1**.
- **Projects → entries → values.** An entry has a header and any number of values: plain *text*, a *key / value* pair, a formatted *note*, or a *break* (a horizontal line to separate values).
- **Hidden values:** in the editor, press the eye button on a value to mark it hidden. It then shows blurred; click its eye button (or the blurred text) to reveal it. It hides again when you leave the project or lock. Copy works without revealing.
- **Copy a key or a value:** hover a key/value pair to show copy buttons for both the key and the value. On narrow screens they are always visible.
- **Open links in a new tab:** hover a web link in a note (while reading it or in the note editor) to show an "Open link in new tab" icon next to it. Web addresses (`https://…`, `http://…` or `www.…`) typed into key/value values and text values are shown as links with the same icon. Hidden values show no icon until revealed. Stored values stay plain text and copy buttons still copy the original text.
- **Notes** have a formatting toolbar: bold, italic, underline, strikethrough, heading, bulleted and numbered lists, quote, inline code, code block and links. `Ctrl+B` / `Ctrl+I` / `Ctrl+U` and `Ctrl+K` (link) work too, and `Tab` / `Shift+Tab` indent list items. **Quote** and **Code block** work on whole lines: put the caret on a line (or select several) and press the button to turn it on, press it again to turn it off; Enter on an empty quote line leaves the quote, and a code block keeps its line breaks. **Inline code** works like bold: select text and press it to mark it as code, press it again to remove it. The editor is [Quill](https://quilljs.com); existing notes open in it unchanged. Pasted content keeps its basic formatting, but colours, fonts, images and anything unsafe are removed. Notes are searchable and encrypted like everything else.
- **Colour themes:** in **Settings › Appearance**, pick an accent colour (Green, Blue, Purple, Rose, Orange or Teal). It works with light and dark mode and is remembered in this browser.
- **Version history:** each time you save an entry, the previous version is kept (up to 50 per entry). Click the `vN` chip next to an entry's time to browse its versions and restore one. Restoring is itself saved as a new version, so nothing is lost.
- **Archive, then delete:** the archive button on an entry or project hides it without deleting it. Archived entries appear under **Archived entries** at the bottom of the project, and archived projects under **Archived projects** at the bottom of the dashboard. From there you can **Restore** them, or **Delete** them permanently, which can't be undone. Only archived items can be permanently deleted.
- **Reordering entries:** click **Sort** in a project, drag entries by their handle (or use the arrows), then click **Save order**. **Cancel** or `Esc` discards the new order.
- **Storage:** `data/vault.dat`, a single file encrypted with AES-256-GCM using a random data key. That key is stored only in locked form: once with a key derived from your password (scrypt), and once with a key derived from your recovery code, if you have one. `data/vault.bak` holds the previous save.
- **Sessions:** the key lives only in memory while unlocked. The vault auto-locks after 15 minutes idle, or press **Lock** (`Ctrl+L`). Auto-lock can be turned off in **Settings › Security**; the vault then stays open until you press **Lock** or stop the app.
- **The server only listens on 127.0.0.1**, so other machines can't reach it.
- **Recovery code:** when you create a vault you get a 25-character recovery code, shown only once. Store it outside the computer, such as in a password manager or on paper. If you forget your password, choose **Recovery code** on the unlock screen, enter the code and set a new password. You can create, replace or remove the code in **Settings › Security**; replacing it makes the old code stop working. Vaults created before recovery codes existed have no code until you set one up there.
- **Without a recovery code, there's no way back in.** If you forget the password, the data can't be decrypted. Backups don't help either: a backup opens only with the password, or recovery code, that was in use when it was made. Back up `data/` to protect against a lost or damaged file.

## Updating to a new version

**Coming from Note526 or Vault Notes** (the app's earlier names): update as below, then run **`Install Notes526.cmd`** once. It registers the new `notes526://` link for the Start and Stop buttons, removes the old launch page and shortcut, and offers a new **Notes526** shortcut. Your notes and password are unchanged.

1. Double-click **`Update Notes526.cmd`** and paste the path to the new release: a `.zip`, an unpacked folder, or an `https://` link to a zip. For a download you can check the file hasn't been altered with `launcher\update.ps1 -Source <url> -Sha256 <hash>`.
   The updater checks it really is Notes526 and that the version is newer. It backs up the current code to `.previous\`, then replaces the code. **`data\` is never touched.**
2. If the app is open, a banner appears: click **Restart now**. The server restarts, the page reloads, and you unlock again.
   Any other open tabs pick up the new page files by themselves, unless you're in the middle of an edit; then they show a **Reload** button.
3. If the new version changes how notes are stored, your vault is upgraded the first time you unlock it. An encrypted copy of the old file is kept as `data\vault-schemaN-<date>.bak`.

**Rolling back:** run `powershell -ExecutionPolicy Bypass -File launcher\rollback.ps1` to restore the previous code from `.previous\`. If the newer version had already upgraded your vault, the older app will refuse to open it, so it can't damage it. In that case either update again, or restore the matching `data\vault-schemaN-*.bak` as `data\vault.dat`.

The release that added recovery codes also changed the file's locking format. Versions without recovery codes report a new-format file as "corrupted", but the file is fine. To go back to one of those versions, restore `data\vault-format1-*.bak` as `data\vault.dat`. Edits made since the upgrade are not in that backup.

You can see the installed version and data format at the bottom of **Settings**.

### Versions and releases

The version in `package.json` on GitHub's `main` branch is the one source of truth. Each release commits it, tags it as `vX.Y.Z` and builds the zip from it, so GitHub, the release zip and every installed copy show the same version. The installed version is in `package.json` in the app folder, and at the bottom of **Settings**.

**Making a release (normal way):** on GitHub, open **Actions › Release › Run workflow**, leave **patch** (or type `minor`, `major` or an exact newer version like `1.4.0`) and run it. The workflow:

1. bumps `version` in `package.json` on `main` and runs the tests
2. builds `Notes526-<version>.zip` with `scripts/release.js`
3. commits `package.json`, pushes it to a temporary `release/v<version>` branch and marks it with a passing `checks` status from the tests it just ran, because `main` only accepts commits that passed `checks`
4. pushes the commit to `main` together with the `v<version>` tag, and deletes the temporary branch
5. publishes a GitHub release with the zip attached and its SHA-256 and update command in the release notes

Then update each copy as described above: paste the zip's link from the release (or a downloaded copy) into **`Update Notes526.cmd`**, or run `launcher\update.ps1 -Source <link or zip> -Sha256 <hash>`. You never type the version by hand, and the next release always continues from the last one on GitHub.

If any step fails, nothing is pushed to `main` or tagged and no release is published, so you can simply run it again. If `main`'s branch protection ever requires a pull request (not just the `checks` status), the push in step 4 is refused.

**Building a zip locally** (for testing, or without GitHub): double-click **`Make Release.cmd`**, or run it from a terminal:

```powershell
npm run release               # build the version in package.json as it is
npm run release -- patch      # 1.0.0 -> 1.0.1, then build (also: minor, major, or e.g. 1.1.0)
npm run release -- --dry-run  # list what would go in the zip
```

It writes `releases\Notes526-<version>.zip` and prints `Created <path>` (or `Replaced <path>`) and `SHA-256 <hash>`, along with the exact update command to run on the other copy. Only app files go in the zip. `data\`, `.previous\`, `releases\`, `.git\` and `.claude\` are never included.

A bump made locally only changes `package.json` in that folder. In a git checkout, commit and push it. In a downloaded source zip it can't reach GitHub, so the script warns you. A copy built that way runs ahead of GitHub, and the next GitHub release may not be newer than it. Prefer the Release workflow.

If you change how data is stored, also bump `CURRENT_SCHEMA` in `lib/migrate.js` and add an upgrade step for the previous format.

`data\`, `releases\`, `.previous\` and `.claude\` are in `.gitignore`, so your notes are never committed.

## Shortcuts

| Key | Action |
|---|---|
| `N` | New entry |
| `/` | Search entries |
| `Ctrl+Enter` | Save entry |
| `Esc` | Cancel edit / close dialog |
| `Ctrl+L` | Lock |

## Options

| Env var | Default | Purpose |
|---|---|---|
| `PORT` | `4321` | Port to listen on |
| `DATA_DIR` | `./data` | Where the vault file lives |
| `NO_OPEN` | unset | Set it to skip opening the browser |

## Tests

```powershell
npm test
```

## License

[GNU Affero General Public License v3.0](LICENSE).

The note editor uses [Quill](https://quilljs.com) 2.0.3 (`public/quill.js`, `public/quill.core.css`), unchanged, under its BSD 3-Clause license ([public/QUILL-LICENSE.txt](public/QUILL-LICENSE.txt)).
