import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';
import { createServer } from 'vite';

const dom = new JSDOM('<div id="root"></div>', { url: 'https://inventory.example', pretendToBeVisual: true });
const originals = new Map();
for (const [key, value] of Object.entries({
  window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  Event: dom.window.Event, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element,
  Node: dom.window.Node, MutationObserver: dom.window.MutationObserver,
  localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
  getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
})) {
  originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const { createRoot } = await import('react-dom/client');
const server = await createServer({ appType: 'custom', configFile: false, logLevel: 'error', server: { middlewareMode: true, ws: false } });
const { default: UserManagementPage } = await server.ssrLoadModule('/src/pages/settings/UserManagementPage.tsx');
const { default: GroupManagementPage } = await server.ssrLoadModule('/src/pages/settings/GroupManagementPage.tsx');
const { default: GeneralSettings } = await server.ssrLoadModule('/src/pages/settings/GeneralSettings.tsx');
const { default: ItemBarcodesEditor } = await server.ssrLoadModule('/src/components/ItemBarcodesEditor.tsx');
const { EditAssignmentDialog } = await server.ssrLoadModule('/src/components/AssignmentDialogs.tsx');
const { HistoryModal } = await server.ssrLoadModule('/src/components/HistoryModal.tsx');
const { default: BarcodeScanner } = await server.ssrLoadModule('/src/components/BarcodeScanner.tsx');
const { default: BackupManagementPage } = await server.ssrLoadModule('/src/pages/settings/BackupManagementPage.tsx');
const { default: BarcodeManagementPage } = await server.ssrLoadModule('/src/pages/settings/BarcodeManagementPage.tsx');
const { default: MetadataDefinitionsPage } = await server.ssrLoadModule('/src/pages/settings/MetadataDefinitionsPage.tsx');
const { AuthContext } = await server.ssrLoadModule('/src/auth-context.tsx');
const { api } = await server.ssrLoadModule('/src/api.ts');
const root = createRoot(document.getElementById('root'));
const originalAdapter = api.defaults.adapter;
after(async () => {
  await act(async () => root.unmount());
  await new Promise(resolve => setTimeout(resolve, 100));
  api.defaults.adapter = originalAdapter;
  await server.close();
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  }
});

const click = async (container, text) => {
  const button = [...container.querySelectorAll('button')].find(item => item.textContent.trim() === text);
  assert.ok(button, text);
  await act(async () => button.click());
};

test('scanner dialog keeps manual entry and close available without a camera', async () => {
  const detected = [];
  let closed = 0;
  await act(async () => root.render(createElement(BarcodeScanner, {
    open: true, onClose: () => { closed++; }, onDetected: (code, format) => detected.push({ code, format }),
  })));
  const dialog = document.querySelector('[role="dialog"]');
  assert.match(dialog.textContent, /Fotocamera non disponibile/);
  const input = dialog.querySelector('input[placeholder*="digita"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, ' 123456 ');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await click(dialog, 'Leggi');
  assert.deepEqual(detected, [{ code: '123456', format: null }]);
  await click(dialog, 'Chiudi');
  assert.equal(closed, 1);
});

test('backup scheduling shows correct weekday and hourly minute, and retains errors for retry', async () => {
  const requests = [];
  let fail = true;
  api.defaults.adapter = async config => {
    requests.push(config);
    if (config.method === 'post' && config.url === '/backup/schedule' && fail) throw new Error('network error');
    let data = {};
    if (config.url === '/backup/') data = [];
    if (config.url === '/backup/compatibility-map') data = { revisions: [], matrix: [], explicit_rules: [] };
    if (config.url === '/backup/schedule' && config.method === 'get') data = {
      BACKUP_FREQUENCY: { value: 'weekly' }, BACKUP_INTERVAL_DAYS: { value: '0' },
      BACKUP_INTERVAL_HOURS: { value: '8' }, BACKUP_INTERVAL_MINUTES: { value: '15' },
      BACKUP_RETENTION: { value: '5' },
    };
    return { config, data, status: 200, statusText: 'OK', headers: {} };
  };
  const originalError = console.error;
  try {
    console.error = () => {};
    await act(async () => root.render(createElement(BackupManagementPage, { key: 'schedule' })));
    assert.match(document.body.textContent, /giorno: Lunedì/);
    await click(document, 'Modifica Schedulazione');
    let dialog = document.querySelector('[role="dialog"]');
    const weekday = [...dialog.querySelectorAll('label')].find(label => label.textContent.startsWith('Giorno')).querySelector('select');
    assert.equal(weekday.selectedOptions[0].textContent, 'Lunedì');
    await click(dialog, 'Salva configurazione');
    assert.match(dialog.querySelector('[role="alert"]').textContent, /Errore.*Riprova/);
    assert.ok(document.querySelector('[role="dialog"]'));
    fail = false;
    await act(async () => { weekday.value = '6'; weekday.dispatchEvent(new Event('change', { bubbles: true })); });
    await click(dialog, 'Salva configurazione');
    assert.match(document.body.textContent, /giorno: Domenica/);
    assert.equal(JSON.parse(requests.filter(req => req.method === 'post' && req.url === '/backup/schedule').at(-1).data).backup_int_days, 6);
    await click(document, 'Modifica Schedulazione');
    dialog = document.querySelector('[role="dialog"]');
    assert.equal([...dialog.querySelectorAll('label')].find(label => label.textContent.startsWith('Giorno')).querySelector('select').value, '6');
    const frequency = [...dialog.querySelectorAll('label')].find(label => label.textContent.startsWith('Frequenza')).querySelector('select');
    await act(async () => { frequency.value = 'hourly'; frequency.dispatchEvent(new Event('change', { bubbles: true })); });
    await click(dialog, 'Salva configurazione');
    assert.equal(document.querySelector('[role="dialog"]'), null);
    assert.match(document.body.textContent, /al minuto 15 di ogni ora/);
    assert.deepEqual(JSON.parse(requests.filter(req => req.method === 'post' && req.url === '/backup/schedule').at(-1).data), {
      backup_frequency: 'hourly', backup_int_days: 6, backup_int_hours: 8, backup_int_minutes: 15, backup_retention: 5,
    });
    await click(document, 'Modifica Schedulazione');
    dialog = document.querySelector('[role="dialog"]');
    assert.equal(dialog.querySelector('select').value, 'hourly');
    assert.match(dialog.textContent, /ogni ora al minuto indicato/);
    await click(dialog, 'Esegui backup ora');
    assert.match(dialog.querySelector('[role="status"]').textContent, /eseguito manualmente/);
    assert.ok(requests.some(req => req.method === 'post' && req.url === '/backup/schedule/trigger'));
  } finally {
    console.error = originalError;
  }
});

test('barcode cache and metadata deletion confirm before changing data', async () => {
  const requests = [];
  const definition = { id: 4, key: 'category', label: 'Categoria', field_type: 'TEXT', is_active: true, is_required: false, assignments: [] };
  api.defaults.adapter = async config => {
    requests.push(config);
    let data = [];
    if (config.url === '/barcode/admin/cache' && config.method === 'get') data = [{ code: '123', found: false, fetched_at: '2026-01-01' }];
    if (config.url === '/barcode/admin/cache' && config.method === 'delete') data = { deleted: 1 };
    if (config.url === '/metadata/definitions') data = [definition];
    return { config, data, status: 200, statusText: 'OK', headers: {} };
  };
  await act(async () => root.render(createElement(BarcodeManagementPage)));
  await click(document, 'Svuota cache');
  let dialog = document.querySelector('[role="dialog"]');
  assert.match(dialog.textContent, /codici associati agli item non verranno modificati/);
  await click(dialog, 'Annulla');
  assert.equal(requests.some(req => req.method === 'delete'), false);
  await click(document, 'Svuota cache');
  await click(document.querySelector('[role="dialog"]'), 'Elimina');
  assert.ok(requests.some(req => req.method === 'delete' && req.url === '/barcode/admin/cache'));
  await act(async () => root.render(createElement(MetadataDefinitionsPage)));
  await click(document, 'Elimina');
  dialog = document.querySelector('[role="dialog"]');
  assert.match(dialog.textContent, /Categoria/);
  await click(dialog, 'Annulla');
  assert.equal(requests.some(req => req.url === '/metadata/definitions/4'), false);
  await click(document, 'Elimina');
  await click(document.querySelector('[role="dialog"]'), 'Elimina');
  assert.ok(requests.some(req => req.method === 'delete' && req.url === '/metadata/definitions/4'));
});

test('backup restore preserves explicit overwrite choices and admin safeguard', async () => {
  const requests = [];
  api.defaults.adapter = async config => {
    requests.push(config);
    let data = {};
    if (config.url === '/backup/') data = [{ filename: 'casa.zip', size: 10, modified: '2026-01-01', restorable_on_current_db: true }];
    if (config.url === '/backup/compatibility-map') data = { revisions: [], matrix: [], explicit_rules: [] };
    if (config.url === '/backup/schedule') data = Object.fromEntries(
      ['BACKUP_FREQUENCY', 'BACKUP_INTERVAL_DAYS', 'BACKUP_INTERVAL_HOURS', 'BACKUP_INTERVAL_MINUTES', 'BACKUP_RETENTION'].map(key => [key, { value: key === 'BACKUP_FREQUENCY' ? 'none' : '0' }]));
    return { config, data, status: 200, statusText: 'OK', headers: {} };
  };
  const latestDialog = () => [...document.querySelectorAll('[role="dialog"]')].at(-1);
  const restoreRequests = () => requests.filter(req => req.method === 'post' && req.url === '/backup/restore/casa.zip');
  await act(async () => root.render(createElement(BackupManagementPage)));
  await click(document, 'Ripristina');
  await click(latestDialog(), 'Base (dati core)');
  await click(latestDialog(), 'Annulla');
  assert.equal(restoreRequests().length, 0);
  await click(latestDialog(), 'Avanzato (con opzioni)');
  await click(latestDialog(), 'Ripristina');
  await click(latestDialog(), 'No');
  await click(latestDialog(), 'No');
  assert.deepEqual(JSON.parse(restoreRequests().at(-1).data), {
    confirm: true, mode: 'advanced', overwrite_users_roles: false, overwrite_settings: false, overwrite_admin: false,
  });
  await click(document, 'Ripristina');
  await click(latestDialog(), 'Avanzato (con opzioni)');
  await click(latestDialog(), 'Ripristina');
  await click(latestDialog(), 'Sì');
  await click(latestDialog(), 'Sì');
  await click(latestDialog(), 'No');
  assert.equal(restoreRequests().length, 1);
  assert.match(document.body.textContent, /Ripristino avanzato annullato/);
  await click(latestDialog(), 'Avanzato (con opzioni)');
  await click(latestDialog(), 'Ripristina');
  await click(latestDialog(), 'Sì');
  await click(latestDialog(), 'Sì');
  await click(latestDialog(), 'Sì');
  assert.deepEqual(JSON.parse(restoreRequests().at(-1).data), {
    confirm: true, mode: 'advanced', overwrite_users_roles: true, overwrite_settings: true, overwrite_admin: true,
  });
});

test('legacy backup conversion deletes its sources only after confirmation', async () => {
  const requests = [];
  api.defaults.adapter = async config => {
    requests.push(config);
    let data = {};
    if (config.url === '/backup/') data = [{ filename: 'old.sql', legacy: true, has_metadata: true, size: 10, modified: '2026-01-01' }];
    if (config.url === '/backup/compatibility-map') data = { revisions: [], matrix: [], explicit_rules: [] };
    if (config.url === '/backup/schedule') data = Object.fromEntries(
      ['BACKUP_FREQUENCY', 'BACKUP_INTERVAL_DAYS', 'BACKUP_INTERVAL_HOURS', 'BACKUP_INTERVAL_MINUTES', 'BACKUP_RETENTION'].map(key => [key, { value: key === 'BACKUP_FREQUENCY' ? 'none' : '0' }]));
    if (config.url === '/backup/convert-legacy/old.sql') data = { filename: 'converted.zip' };
    return { config, data, status: 200, statusText: 'OK', headers: {} };
  };
  await act(async () => root.render(createElement(BackupManagementPage, { key: 'legacy' })));
  await click(document, 'Converti');
  let dialog = document.querySelector('[role="dialog"]');
  assert.match(dialog.textContent, /old\.sql\.meta\.json/);
  await click(dialog, 'Annulla');
  assert.equal(requests.some(req => req.method === 'delete'), false);
  await click(document, 'Converti');
  dialog = document.querySelector('[role="dialog"]');
  await click(dialog, 'Elimina');
  assert.ok(requests.some(req => req.method === 'delete' && req.url === '/backup/legacy/old.sql'));
});

test('bulk backup selection includes legacy and incompatible files while download and comparison still require archives', async () => {
  const requests = [];
  let backups = [
    { filename: 'current.hibackup', restorable_on_current_db: true },
    { filename: 'incompatible.hibackup', restorable_on_current_db: false },
    { filename: 'old.sql', legacy: true, has_metadata: true },
    { filename: 'incomplete.sql', legacy: true, has_metadata: false },
  ].map(backup => ({ ...backup, size: 10, modified: '2026-01-01' }));
  api.defaults.adapter = async config => {
    requests.push(config);
    let data = {};
    if (config.url === '/backup/') data = backups;
    if (config.url === '/backup/compatibility-map') data = { revisions: [], matrix: [], explicit_rules: [] };
    if (config.url === '/backup/schedule') data = Object.fromEntries(
      ['BACKUP_FREQUENCY', 'BACKUP_INTERVAL_DAYS', 'BACKUP_INTERVAL_HOURS', 'BACKUP_INTERVAL_MINUTES', 'BACKUP_RETENTION'].map(key => [key, { value: key === 'BACKUP_FREQUENCY' ? 'none' : '0' }]));
    if (config.url === '/backup/delete-bulk') {
      const { filenames } = JSON.parse(config.data);
      backups = backups.filter(backup => !filenames.includes(backup.filename));
      data = { deleted: filenames, missing: [], invalid: [] };
    }
    return { config, data, status: 200, statusText: 'OK', headers: {} };
  };
  await act(async () => root.render(createElement(BackupManagementPage, { key: 'mixed-bulk-backups' })));
  assert.equal(document.querySelectorAll('li input[type="checkbox"]').length, 4);
  await click(document, 'Seleziona tutti (visibili)');
  assert.equal(document.querySelectorAll('li input:checked').length, 4);
  assert.equal([...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Scarica selezionati (4)').disabled, true);
  assert.equal([...document.querySelectorAll('button')].find(button => button.textContent.includes('Confronta 2 backup')).disabled, true);
  await click(document, 'Deseleziona');
  for (const filename of ['old.sql', 'incomplete.sql']) {
    await act(async () => document.querySelector(`input[title="Seleziona ${filename}"]`).click());
  }
  assert.equal([...document.querySelectorAll('button')].find(button => button.textContent.includes('Confronta 2 backup')).disabled, true);
  await click(document, 'Deseleziona');
  for (const filename of ['current.hibackup', 'incompatible.hibackup']) {
    await act(async () => document.querySelector(`input[title="Seleziona ${filename}"]`).click());
  }
  assert.equal([...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Scarica selezionati (2)').disabled, false);
  assert.equal([...document.querySelectorAll('button')].find(button => button.textContent.includes('Confronta 2 backup')).disabled, false);
  await click(document, 'Seleziona tutti (visibili)');
  await click(document, 'Elimina selezionati (4)');
  let dialog = document.querySelector('[role="dialog"]');
  assert.match(dialog.textContent, /sql\.meta\.json/);
  await click(dialog, 'Annulla');
  assert.equal(requests.some(req => req.url === '/backup/delete-bulk'), false);
  await click(document, 'Elimina selezionati (4)');
  dialog = document.querySelector('[role="dialog"]');
  await click(dialog, 'Elimina');
  const request = requests.find(req => req.url === '/backup/delete-bulk');
  assert.deepEqual(JSON.parse(request.data), {
    confirm: true, filenames: ['current.hibackup', 'incompatible.hibackup', 'old.sql', 'incomplete.sql'],
  });
  assert.equal(document.querySelectorAll('li').length, 0);
  assert.match(document.body.textContent, /Eliminati 4 backup con successo/);
});

test('partially failed bulk backup deletion keeps remaining legacy files selected for retry', async () => {
  let backups = [
    { filename: 'old.sql', legacy: true, has_metadata: true },
    { filename: 'incompatible.hibackup', restorable_on_current_db: false },
  ].map(backup => ({ ...backup, size: 10, modified: '2026-01-01' }));
  let fail = true;
  api.defaults.adapter = async config => {
    let data = {};
    if (config.url === '/backup/') data = backups;
    if (config.url === '/backup/compatibility-map') data = { revisions: [], matrix: [], explicit_rules: [] };
    if (config.url === '/backup/schedule') data = Object.fromEntries(
      ['BACKUP_FREQUENCY', 'BACKUP_INTERVAL_DAYS', 'BACKUP_INTERVAL_HOURS', 'BACKUP_INTERVAL_MINUTES', 'BACKUP_RETENTION'].map(key => [key, { value: key === 'BACKUP_FREQUENCY' ? 'none' : '0' }]));
    if (config.url === '/backup/delete-bulk') {
      data = { deleted: fail ? ['incompatible.hibackup'] : ['old.sql'], missing: fail ? ['old.sql'] : [], invalid: [] };
      backups = backups.filter(backup => !data.deleted.includes(backup.filename));
    }
    return { config, data, status: 200, statusText: 'OK', headers: {} };
  };
  await act(async () => root.render(createElement(BackupManagementPage, { key: 'partial-bulk-backups' })));
  await click(document, 'Seleziona tutti (visibili)');
  await click(document, 'Elimina selezionati (2)');
  await click(document.querySelector('[role="dialog"]'), 'Elimina');
  assert.equal(document.querySelector('input[title="Seleziona old.sql"]').checked, true);
  assert.match(document.body.textContent, /Non eliminati: 1/);
  fail = false;
  await click(document, 'Elimina selezionati (1)');
  await click(document.querySelector('[role="dialog"]'), 'Elimina');
  assert.equal(document.querySelectorAll('li').length, 0);
});

test('history actions require confirmation and retain their distinct targets', async () => {
  const requests = [];
  let closed = 0;
  const versions = [1, 2].map(version_num => ({
    version_num, operation: 'UPDATE', changed_at: '2026-01-01', changed_by_username: 'admin', diff: null,
  }));
  api.defaults.adapter = async config => {
    requests.push(config);
    return { config, status: 200, statusText: 'OK', headers: {}, data: config.method === 'get' ? versions : {} };
  };
  await act(async () => root.render(createElement(AuthContext.Provider, { value: { user: { role: { name: 'admin' } } } },
    createElement(HistoryModal, { isOpen: true, onClose: () => { closed++; }, entityType: 'item', entityId: 7, entityName: 'Latte' }))));
  const history = document.querySelector('[role="dialog"]');
  await click(history, 'Ripristina');
  let dialogs = document.querySelectorAll('[role="dialog"]');
  assert.equal(dialogs.length, 2);
  assert.match(dialogs[1].textContent, /versione 1/);
  await click(dialogs[1], 'Annulla');
  assert.equal(requests.some(req => req.method === 'post'), false);
  const versionOne = [...history.querySelectorAll('input[type="checkbox"]')].find(input => input.title.includes('v1'));
  await act(async () => versionOne.click());
  await click(history, 'Elimina selezionate (1)');
  dialogs = document.querySelectorAll('[role="dialog"]');
  await click(dialogs[1], 'Elimina');
  const bulk = requests.find(req => req.url === '/item/7/history/delete');
  assert.deepEqual(JSON.parse(bulk.data), { version_nums: [1] });
  const card = [...history.querySelectorAll('div.border')].find(element => element.textContent.includes('v1'));
  await click(card, 'Elimina');
  dialogs = document.querySelectorAll('[role="dialog"]');
  await click(dialogs[1], 'Elimina');
  assert.ok(requests.some(req => req.method === 'delete' && req.url === '/item/7/history/1'));
  await click(history, 'Ripristina');
  dialogs = document.querySelectorAll('[role="dialog"]');
  await click(dialogs[1], 'Ripristina');
  assert.ok(requests.some(req => req.method === 'post' && req.url === '/item/7/rollback/1'));
  assert.equal(closed, 1);
});

test('user deletion requires confirmation and edit controls remain labelled', async () => {
  const requests = [];
  const user = { id: 8, username: 'alice', email: 'alice@example.test', role: { id: 1, name: 'admin' }, is_blocked: false, data_ins: '2026-01-01', data_mod: '2026-01-01' };
  api.defaults.adapter = async config => {
    requests.push(config);
    return { config, status: 200, statusText: 'OK', headers: {}, data: config.url === '/user/roles/' ? [user.role] : [user] };
  };
  await act(async () => root.render(createElement(UserManagementPage)));
  await click(document, 'Modifica');
  const edit = document.querySelector('[role="dialog"]');
  assert.equal(edit.querySelector('input[type="email"]').closest('label').textContent.trim(), 'Email');
  assert.equal(edit.querySelector('select').closest('label').textContent.includes('Ruolo'), true);
  await click(edit, 'Chiudi');
  await click(document, 'Elimina');
  let dialog = document.querySelector('[role="dialog"]');
  assert.match(dialog.textContent, /Eliminare alice/);
  await click(dialog, 'Annulla');
  assert.equal(requests.some(req => req.method === 'delete'), false);
  await click(document, 'Elimina');
  dialog = document.querySelector('[role="dialog"]');
  await click(dialog, 'Elimina');
  assert.ok(requests.some(req => req.method === 'delete' && req.url === '/user/users/8'));
  assert.match(document.querySelector('[role="status"]').textContent, /eliminato con successo/);
});

test('group and setting deletions use the shared confirmation dialog', async () => {
  const requests = [];
  api.defaults.adapter = async config => {
    requests.push(config);
    let data = [];
    if (config.url === '/user/groups/' && config.method === 'get') data = [{ id: 3, name: 'Casa', role: { id: 1, name: 'admin' }, role_id: 1, users: [] }];
    if (config.url === '/user/roles/') data = [{ id: 1, name: 'admin' }];
    if (config.url === '/settings/settings') data = [{ key: 'TEST', value: '1', protected: false }];
    return { config, data, status: 200, statusText: 'OK', headers: {} };
  };
  await act(async () => root.render(createElement(GroupManagementPage)));
  await click(document, 'Modifica');
  assert.ok(document.querySelector('[role="dialog"] input[aria-label="Nome gruppo"]'));
  await click(document.querySelector('[role="dialog"]'), 'Annulla');
  await click(document, 'Elimina');
  await click(document.querySelector('[role="dialog"]'), 'Elimina');
  assert.ok(requests.some(req => req.method === 'delete' && req.url === '/user/groups/3'));
  await act(async () => root.render(createElement(GeneralSettings)));
  await click(document, '► Parametri modificabili (1)');
  await click(document, 'Elimina');
  assert.match(document.querySelector('[role="dialog"]').textContent, /TEST/);
  await click(document.querySelector('[role="dialog"]'), 'Annulla');
  assert.equal(requests.some(req => req.url === '/settings/settings/TEST'), false);
  await click(document, 'Elimina');
  await click(document.querySelector('[role="dialog"]'), 'Elimina');
  assert.ok(requests.some(req => req.method === 'delete' && req.url === '/settings/settings/TEST'));
});

test('failed deletion keeps the user visible and reports an error', async () => {
  const user = { id: 8, username: 'alice', email: 'alice@example.test', role: { id: 1, name: 'admin' }, is_blocked: false, data_ins: '2026-01-01', data_mod: '2026-01-01' };
  api.defaults.adapter = async config => {
    if (config.method === 'delete') throw new Error('network error');
    return { config, status: 200, statusText: 'OK', headers: {}, data: config.url === '/user/roles/' ? [user.role] : [user] };
  };
  await act(async () => root.render(createElement(UserManagementPage)));
  await click(document, 'Elimina');
  await click(document.querySelector('[role="dialog"]'), 'Elimina');
  assert.match(document.querySelector('[role="alert"]').textContent, /Errore durante l'eliminazione/);
  assert.match(document.querySelector('ul').textContent, /alice/);
});

test('barcode removal requires confirmation and only removes the chosen code', async () => {
  const requests = [];
  const changes = [];
  const barcodes = [{ id: 1, code: '123' }, { id: 2, code: '456' }];
  api.defaults.adapter = async config => {
    requests.push(config);
    return { config, status: 200, statusText: 'OK', headers: {}, data: null };
  };
  await act(async () => root.render(createElement(ItemBarcodesEditor, { itemId: 7, barcodes, onChange: value => changes.push(value) })));
  await act(async () => document.querySelector('[aria-label="Rimuovi codice 123"]').click());
  await click(document.querySelector('[role="dialog"]'), 'Annulla');
  assert.equal(requests.length, 0);
  await act(async () => document.querySelector('[aria-label="Rimuovi codice 123"]').click());
  await click(document.querySelector('[role="dialog"]'), 'Rimuovi');
  assert.ok(requests.some(req => req.method === 'delete' && req.url === '/item/7/barcodes/1'));
  assert.deepEqual(changes, [[barcodes[1]]]);
});

test('assignment confirmation is nested and unlinking does not delete the list item', async () => {
  const requests = [];
  let closed = false;
  api.defaults.adapter = async config => {
    requests.push(config);
    return { config, status: 200, statusText: 'OK', headers: {}, data: null };
  };
  const assignment = { id: 3, source_name: 'Pasta', source_inventory_name: 'Dispensa', source_stock: 2, source_net_qty: 1, qty: 1, list_checked: false };
  await act(async () => root.render(createElement(EditAssignmentDialog, { assignment, listItemId: 9, onClose: () => { closed = true; } })));
  await click(document.querySelector('[role="dialog"]'), "Scollega dall'inventario");
  let dialogs = document.querySelectorAll('[role="dialog"]');
  assert.equal(dialogs.length, 2);
  await click(dialogs[1], 'Annulla');
  assert.equal(requests.length, 0);
  await click(document.querySelector('[role="dialog"]'), "Scollega dall'inventario");
  dialogs = document.querySelectorAll('[role="dialog"]');
  await click(dialogs[1], 'Scollega');
  assert.ok(requests.some(req => req.method === 'delete' && req.url === '/assignment/3'));
  assert.equal(requests.some(req => req.url === '/item/9'), false);
  assert.equal(closed, true);
});
