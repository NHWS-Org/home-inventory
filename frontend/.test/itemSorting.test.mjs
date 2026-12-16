import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const server = await createServer({ appType: 'custom', configFile: false, logLevel: 'error', server: { middlewareMode: true, ws: false } });
after(() => server.close());
const { sortItems, readItemSortCriteria } = await server.ssrLoadModule('/src/utils/itemSorting.ts');
const definitions = [
  { id: 1, field_type: 'NUMBER', is_active: true, list_options: [] },
  { id: 2, field_type: 'BOOLEAN', is_active: true, list_options: [] },
  { id: 3, field_type: 'DATE', is_active: true, list_options: [] },
  { id: 4, field_type: 'TEXT', is_active: true, list_options: [] },
  { id: 5, field_type: 'LIST', is_active: true, list_options: [{ value: 'x', label: 'Zucchero' }, { value: 'z', label: 'Acqua' }] },
];
const item = (id, name, extra = {}) => ({ id, name, quantity: 1, priority: 0, data_mod: '2026-01-01', metadata_values: [], ...extra });
const value = (definition_id, fields) => ({ definition_id, ...fields });
const order = (items, criteria, checklist = false, priority = 'desc') =>
  sortItems(items, criteria, definitions, checklist, priority).map(row => row.id);

test('ordered criteria break ties in sequence and preserve existing inventory and checklist groups', () => {
  const rows = [
    item(1, 'Pane', { data_mod: '2026-01-01', priority: 1 }),
    item(2, 'Pane', { data_mod: '2026-02-01', priority: 1 }),
    item(3, 'Acqua', { data_mod: '2026-03-01', priority: 0 }),
    item(4, 'Acqua', { quantity: 0, priority: 2 }),
  ];
  const criteria = [{ field: 'name', direction: 'asc' }, { field: 'date', direction: 'desc' }];
  assert.deepEqual(order(rows, criteria), [3, 2, 1, 4]);
  assert.deepEqual(order(rows, criteria, true), [4, 2, 1, 3]);
  assert.deepEqual(order(rows, criteria, true, 'asc'), [4, 3, 2, 1]);
  assert.deepEqual(order(rows, [{ field: 'date', direction: 'desc' }, { field: 'name', direction: 'asc' }]), [3, 2, 1, 4]);
});

test('metadata use typed numeric, boolean, date, text and displayed list labels in both directions', () => {
  for (const [definition, first, second] of [
    [1, { value_number: '2' }, { value_number: '10' }],
    [2, { value_boolean: false }, { value_boolean: true }],
    [3, { value_date: '2026-02-01' }, { value_date: '2026-11-01' }],
    [4, { value_text: 'Acqua' }, { value_text: 'Zucchero' }],
    [5, { value_text: 'z' }, { value_text: 'x' }],
  ]) {
    const rows = [item(1, 'B', { metadata_values: [value(definition, second)] }),
      item(2, 'A', { metadata_values: [value(definition, first)] }), item(3, 'C')];
    assert.deepEqual(order(rows, [{ field: `metadata:${definition}`, direction: 'asc' }]), [2, 1, 3]);
    assert.deepEqual(order(rows, [{ field: `metadata:${definition}`, direction: 'desc' }]), [1, 2, 3]);
  }
});

test('missing, zero, false, invalid values and unavailable fields retain correct secondary sorting', () => {
  const rows = [
    item(1, 'C'), item(2, 'B', { metadata_values: [value(1, { value_number: 0 })] }),
    item(3, 'A', { metadata_values: [value(1, { value_number: 'invalid' })] }),
    item(4, 'D', { metadata_values: [value(1, { value_number: '0' })] }),
  ];
  const criteria = [{ field: 'metadata:1', direction: 'desc' }, { field: 'name', direction: 'asc' }];
  assert.deepEqual(order(rows, criteria), [2, 4, 3, 1]);
  assert.deepEqual(order(rows, [{ field: 'metadata:999', direction: 'asc' }, criteria[1]]), [3, 2, 1, 4]);
});

test('legacy preference migrates and malformed or duplicate criteria are rejected', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const entries = new Map([['item_sortBy', 'date'], ['item_sortOrder', 'desc']]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: key => entries.get(key) ?? null } });
  const originalWarning = console.warn;
  try {
    assert.deepEqual(readItemSortCriteria('new'), [{ field: 'date', direction: 'desc' }]);
    entries.set('new', JSON.stringify([{ field: 'metadata:3', direction: 'asc' }, { field: 'name', direction: 'desc' }]));
    assert.deepEqual(readItemSortCriteria('new'), [{ field: 'metadata:3', direction: 'asc' }, { field: 'name', direction: 'desc' }]);
    let warned = false;
    console.warn = () => { warned = true; };
    entries.set('new', JSON.stringify([{ field: 'name', direction: 'asc' }, { field: 'name', direction: 'desc' }]));
    assert.deepEqual(readItemSortCriteria('new'), [{ field: 'date', direction: 'desc' }]);
    assert.equal(warned, true);
  } finally {
    console.warn = originalWarning;
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  }
});
