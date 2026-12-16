'use strict';
/**
 * Vault data schema versions.
 *
 *  1 — original format (no schemaVersion field)
 *  2 — favourites, archiving, version history (adds favorite/archivedAt/history fields)
 *  3 — adds the "note" value type (formatted text). No data changes; the bump stops older
 *      app versions, which would drop note values, from opening the vault.
 *  4 — adds the "break" value type (a divider). No data changes; the bump stops older app
 *      versions, which would drop break values, from opening the vault.
 *  5 — multiple notepads: the single `notepad` ({ html, updatedAt }) moves into a
 *      `notepads` array as "Note 1" (an empty "Note 1" when there was none).
 *
 * To change the data format in a future release:
 *   1. bump CURRENT_SCHEMA
 *   2. add a function to MIGRATIONS keyed by the version it upgrades FROM
 * Migrations must be pure, idempotent-ish transforms of the decrypted data object.
 *
 * Optional top-level fields that need no schema bump (absent means empty; older versions
 * keep them because they save the whole data object):
 *   notepads — [{ id, title, html, createdAt, updatedAt }], the Notepad page. A new vault has none.
 */
const crypto = require('crypto');

const CURRENT_SCHEMA = 5;

const MIGRATIONS = {
  1: (data) => {
    for (const p of data.projects) {
      p.favorite = !!p.favorite;
      if (p.archivedAt === undefined) p.archivedAt = null;
      if (!Array.isArray(p.entries)) p.entries = [];
      for (const e of p.entries) {
        if (e.archivedAt === undefined) e.archivedAt = null;
        if (!Array.isArray(e.history)) e.history = [];
      }
    }
    return data;
  },
  2: (data) => data,
  3: (data) => data,
  4: (data) => {
    if (!Array.isArray(data.notepads)) {
      const old = data.notepad;
      const at = old?.updatedAt || new Date().toISOString();
      data.notepads = [{ id: crypto.randomUUID(), title: 'Note 1', html: typeof old?.html === 'string' ? old.html : '', createdAt: at, updatedAt: at }];
    }
    delete data.notepad;
    return data;
  },
};

function schemaOf(data) {
  return Number.isInteger(data?.schemaVersion) ? data.schemaVersion : 1;
}

/**
 * Upgrades data in place to CURRENT_SCHEMA.
 * Returns { from, to, changed }. Throws Error('SCHEMA_TOO_NEW') if the vault was written
 * by a newer version of the app — older code must never rewrite newer data.
 */
function migrate(data) {
  if (!Array.isArray(data.projects)) data.projects = [];
  const from = schemaOf(data);
  if (from > CURRENT_SCHEMA) {
    const err = new Error('SCHEMA_TOO_NEW');
    err.schema = from;
    throw err;
  }
  for (let v = from; v < CURRENT_SCHEMA; v++) {
    const step = MIGRATIONS[v];
    if (!step) throw new Error(`No migration from schema ${v}`);
    step(data);
  }
  data.schemaVersion = CURRENT_SCHEMA;
  return { from, to: CURRENT_SCHEMA, changed: from !== CURRENT_SCHEMA };
}

module.exports = { migrate, schemaOf, CURRENT_SCHEMA };
