const { test } = require('node:test');
const assert = require('node:assert');
const s = require('../lib/store');

test('project CRUD', () => {
  const data = { projects: [] };
  const p = s.addProject(data, '  Alpha ');
  assert.strictEqual(p.name, 'Alpha');
  s.renameProject(data, p.id, 'Beta');
  assert.strictEqual(data.projects[0].name, 'Beta');
  assert.throws(() => s.renameProject(data, 'nope', 'x'), /NOT_FOUND/);
  assert.throws(() => s.deleteProject(data, p.id), /NOT_ARCHIVED/);
  s.archiveProject(data, p.id);
  assert.ok(data.projects[0].archivedAt);
  s.unarchiveProject(data, p.id);
  assert.strictEqual(data.projects[0].archivedAt, null);
  s.archiveProject(data, p.id);
  s.deleteProject(data, p.id);
  assert.strictEqual(data.projects.length, 0);
});

test('duplicateProject copies active entries with fresh ids, no history/archived/favourite', () => {
  const data = { projects: [] };
  const p = s.addProject(data, 'Src');
  s.setFavorite(data, p.id, true);
  const a = s.addEntry(data, p.id, { header: 'A', values: [{ type: 'kv', key: 'k', value: 'v' }] });
  s.updateEntry(data, p.id, a.id, { header: 'A2' });
  const b = s.addEntry(data, p.id, { header: 'B' });
  s.archiveEntry(data, p.id, b.id);

  const c = s.duplicateProject(data, p.id);
  assert.strictEqual(c.name, 'Src (copy)');
  assert.strictEqual(c.favorite, false);
  assert.deepStrictEqual(c.entries.map((e) => e.header), ['A2']);
  assert.notStrictEqual(c.entries[0].id, a.id);
  assert.notStrictEqual(c.entries[0].values[0].id, a.values[0].id);
  assert.strictEqual(c.entries[0].values[0].value, 'v');
  assert.deepStrictEqual(c.entries[0].history, []);

  // independent copy: editing the copy leaves the source alone
  s.updateEntry(data, c.id, c.entries[0].id, { header: 'changed' });
  assert.strictEqual(data.projects[0].entries.find((e) => e.id === a.id).header, 'A2');
  assert.strictEqual(s.duplicateProject(data, p.id, '  Custom  ').name, 'Custom');
  assert.throws(() => s.duplicateProject(data, 'nope'), /NOT_FOUND/);
});

test('favorite flag', () => {
  const data = { projects: [] };
  const p = s.addProject(data, 'A');
  assert.strictEqual(p.favorite, false);
  s.setFavorite(data, p.id, true);
  assert.strictEqual(data.projects[0].favorite, true);
  s.setFavorite(data, p.id, 0);
  assert.strictEqual(data.projects[0].favorite, false);
});

test('reorderEntries requires an exact permutation', () => {
  const data = { projects: [] };
  const p = s.addProject(data, 'A');
  const a = s.addEntry(data, p.id, { header: 'a' });
  const b = s.addEntry(data, p.id, { header: 'b' });
  const c = s.addEntry(data, p.id, { header: 'c' });
  s.reorderEntries(data, p.id, [a.id, c.id, b.id]);
  assert.deepStrictEqual(data.projects[0].entries.map((e) => e.header), ['a', 'c', 'b']);
  assert.throws(() => s.reorderEntries(data, p.id, [a.id, b.id]), /BAD_ORDER/);
  assert.throws(() => s.reorderEntries(data, p.id, [a.id, a.id, b.id]), /BAD_ORDER/);
  assert.throws(() => s.reorderEntries(data, p.id, [a.id, b.id, 'x']), /BAD_ORDER/);
  assert.deepStrictEqual(data.projects[0].entries.map((e) => e.header), ['a', 'c', 'b']);
});

test('entry CRUD and sanitising', () => {
  const data = { projects: [] };
  const p = s.addProject(data, 'A');
  const e = s.addEntry(data, p.id, {
    header: '   ',
    values: [
      { type: 'text', text: 'hello' },
      { type: 'kv', key: 'IP', value: '10.0.0.4' },
      { type: 'evil', x: 1 },
    ],
  });
  assert.strictEqual(e.header, 'Untitled');
  assert.strictEqual(e.values.length, 2);
  assert.ok(e.values.every((v) => v.id));
  assert.deepStrictEqual(Object.keys(e.values[1]).sort(), ['id', 'key', 'type', 'value']);

  s.updateEntry(data, p.id, e.id, { header: 'Server', values: [] });
  assert.strictEqual(data.projects[0].entries[0].header, 'Server');
  assert.strictEqual(data.projects[0].entries[0].values.length, 0);
  assert.throws(() => s.deleteEntry(data, p.id, 'nope'), /NOT_FOUND/);
  assert.throws(() => s.deleteEntry(data, p.id, e.id), /NOT_ARCHIVED/);
  s.archiveEntry(data, p.id, e.id);
  s.deleteEntry(data, p.id, e.id);
  assert.strictEqual(data.projects[0].entries.length, 0);
});

test('version history: records changes, skips no-ops, restores, caps length', () => {
  const data = { projects: [] };
  const p = s.addProject(data, 'A');
  const e = s.addEntry(data, p.id, { header: 'v1', values: [{ type: 'text', text: 'one' }] });
  s.updateEntry(data, p.id, e.id, { header: 'v1', values: e.values });
  assert.strictEqual(e.history.length, 0, 'unchanged save should not create a version');
  s.updateEntry(data, p.id, e.id, { header: 'v2' });
  s.updateEntry(data, p.id, e.id, { values: [{ type: 'text', text: 'two' }] });
  assert.deepStrictEqual(e.history.map((h) => h.header), ['v2', 'v1']);
  assert.strictEqual(e.history[1].values[0].text, 'one');

  s.restoreVersion(data, p.id, e.id, e.history[1].id);
  assert.strictEqual(e.header, 'v1');
  assert.strictEqual(e.values[0].text, 'one');
  assert.strictEqual(e.history.length, 3, 'restoring saves the replaced content as a version');
  assert.throws(() => s.restoreVersion(data, p.id, e.id, 'nope'), /NOT_FOUND/);

  for (let i = 0; i < 60; i++) s.updateEntry(data, p.id, e.id, { header: 'h' + i });
  assert.strictEqual(e.history.length, s.MAX_HISTORY);
});

test('archived entries are excluded from reorder and kept at the end', () => {
  const data = { projects: [] };
  const p = s.addProject(data, 'A');
  const a = s.addEntry(data, p.id, { header: 'a' });
  const b = s.addEntry(data, p.id, { header: 'b' });
  const c = s.addEntry(data, p.id, { header: 'c' });
  s.archiveEntry(data, p.id, b.id);
  assert.throws(() => s.reorderEntries(data, p.id, [a.id, b.id, c.id]), /BAD_ORDER/);
  s.reorderEntries(data, p.id, [a.id, c.id]);
  assert.deepStrictEqual(data.projects[0].entries.map((e) => e.header), ['a', 'c', 'b']);
  s.unarchiveEntry(data, p.id, b.id);
  assert.deepStrictEqual(data.projects[0].entries.map((e) => e.header), ['b', 'a', 'c']);
});

test('note values are kept, capped, and survive history and duplication', () => {
  const data = { projects: [] };
  const p = s.addProject(data, 'P');
  const e = s.addEntry(data, p.id, { header: 'H', values: [{ type: 'note', html: '<p><strong>Hi</strong></p>' }, { type: 'note' }] });
  assert.strictEqual(e.values.length, 2);
  assert.deepStrictEqual({ type: e.values[0].type, html: e.values[0].html }, { type: 'note', html: '<p><strong>Hi</strong></p>' });
  assert.strictEqual(e.values[1].html, '');
  const big = s.addEntry(data, p.id, { header: 'Big', values: [{ type: 'note', html: 'x'.repeat(300000) }] });
  assert.strictEqual(big.values[0].html.length, 200000);
  s.updateEntry(data, p.id, e.id, { values: [{ type: 'note', html: '<p>v2</p>' }] });
  assert.strictEqual(e.history[0].values[0].html, '<p><strong>Hi</strong></p>');
  const copy = s.duplicateProject(data, p.id);
  assert.ok(copy.entries.some((x) => x.values[0]?.html === '<p>v2</p>'));
});

test('values keep a hidden flag only when set', () => {
  const data = { projects: [] };
  const p = s.addProject(data, 'P');
  const e = s.addEntry(data, p.id, { header: 'Secrets', values: [
    { type: 'kv', key: 'pw', value: 'x', hidden: true },
    { type: 'text', text: 't', hidden: 'yes' },
    { type: 'note', html: '<p>n</p>', hidden: true },
    { type: 'text', text: 'plain', hidden: false },
  ] });
  assert.deepStrictEqual(e.values.map((v) => v.hidden), [true, undefined, true, undefined]);
  assert.ok(!('hidden' in e.values[3]));
  const c = s.duplicateProject(data, p.id);
  assert.strictEqual(c.entries[0].values[0].hidden, true);
});

test('break values are kept as { id, type } only, in order, with a generated id when missing', () => {
  const out = s.sanitizeValues([
    { type: 'kv', key: 'a', value: '1' },
    { type: 'break', text: 'nope', html: '<p>x</p>', key: 'k', hidden: true, extra: 1 },
    { id: 'given', type: 'break' },
    { type: 'text', text: 'after' },
  ]);
  assert.deepStrictEqual(out.map((v) => v.type), ['kv', 'break', 'break', 'text']);
  assert.deepStrictEqual(Object.keys(out[1]).sort(), ['id', 'type']);
  assert.ok(typeof out[1].id === 'string' && out[1].id.length > 0, 'missing id is generated');
  assert.deepStrictEqual(out[2], { id: 'given', type: 'break' });
});

test('break values survive history, restore and duplication', () => {
  const data = { projects: [] };
  const p = s.addProject(data, 'P');
  const v1 = [{ type: 'kv', key: 'a', value: '1' }, { type: 'break' }, { type: 'kv', key: 'b', value: '2' }];
  const e = s.addEntry(data, p.id, { header: 'H', values: v1 });
  const breakId = e.values[1].id;
  s.updateEntry(data, p.id, e.id, { values: [{ type: 'text', text: 'v2' }] });
  assert.deepStrictEqual(e.history[0].values.map((v) => v.type), ['kv', 'break', 'kv']);
  s.restoreVersion(data, p.id, e.id, e.history[0].id);
  assert.deepStrictEqual(e.values.map((v) => v.type), ['kv', 'break', 'kv']);
  assert.deepStrictEqual(e.values[1], { id: breakId, type: 'break' });
  const copy = s.duplicateProject(data, p.id);
  const cv = copy.entries[0].values;
  assert.deepStrictEqual(cv.map((v) => v.type), ['kv', 'break', 'kv']);
  assert.notStrictEqual(cv[1].id, breakId, 'duplicated break gets a new id');
  assert.deepStrictEqual(Object.keys(cv[1]).sort(), ['id', 'type']);
});

test('getNotepad: a vault that never had a notepad reads as empty', () => {
  assert.deepStrictEqual(s.getNotepad({ projects: [] }), { html: '', updatedAt: null });
  assert.deepStrictEqual(s.getNotepad({ projects: [], notepad: {} }), { html: '', updatedAt: null });
});

test('setNotepad stores the html with a fresh ISO updatedAt and round-trips through getNotepad', () => {
  const data = { projects: [] };
  const before = Date.now();
  const n = s.setNotepad(data, '<p><b>hello</b></p>');
  assert.strictEqual(n.html, '<p><b>hello</b></p>');
  assert.match(n.updatedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.ok(Date.parse(n.updatedAt) >= before - 1);
  assert.deepStrictEqual(s.getNotepad(data), { html: '<p><b>hello</b></p>', updatedAt: n.updatedAt });
  assert.deepStrictEqual(data.projects, [], 'projects untouched');
});

test('setNotepad rejects content over 200000 characters (never truncates) and coerces non-strings', () => {
  const data = { projects: [] };
  assert.strictEqual(s.NOTEPAD_MAX, 200000);
  const kept = s.setNotepad(data, '<p>kept</p>');
  assert.throws(() => s.setNotepad(data, 'x'.repeat(200001)), /TOO_LONG/);
  assert.deepStrictEqual(data.notepad, kept, 'the saved notepad is left unchanged');
  assert.strictEqual(s.setNotepad(data, 'x'.repeat(200000)).html.length, 200000, 'exactly at the limit is fine');
  assert.strictEqual(s.setNotepad(data, undefined).html, '');
  assert.strictEqual(s.setNotepad(data, null).html, '');
  assert.strictEqual(s.setNotepad(data, 42).html, '42');
});

test('auto-lock setting: on by default, saved in data.settings', () => {
  assert.strictEqual(s.autoLockEnabled({ projects: [] }), true);
  assert.strictEqual(s.autoLockEnabled(null), true);
  assert.strictEqual(s.autoLockEnabled({ settings: {} }), true);
  const data = { projects: [], settings: { other: 1 } };
  assert.deepStrictEqual(s.setAutoLock(data, false), { other: 1, autoLock: false });
  assert.strictEqual(s.autoLockEnabled(data), false);
  s.setAutoLock(data, true);
  assert.strictEqual(s.autoLockEnabled(data), true);
});
