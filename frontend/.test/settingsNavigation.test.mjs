import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

const dom = new JSDOM('<div id="root"></div>', { url: 'https://inventory.example/settings' });
const originals = new Map();
for (const [key, value] of Object.entries({
  window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement, localStorage: dom.window.localStorage,
  IS_REACT_ACT_ENVIRONMENT: true,
})) {
  originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
const { act, createElement } = await import('react');
const { createRoot } = await import('react-dom/client');
const { MemoryRouter, useLocation, useNavigate } = await import('react-router-dom');
const server = await createServer({ appType: 'custom', configFile: false, logLevel: 'error', server: { middlewareMode: true, ws: false } });
const { default: SettingsPage } = await server.ssrLoadModule('/src/pages/SettingsPage.tsx');
await Promise.all([
  server.ssrLoadModule('/src/pages/settings/GeneralSettings.tsx'),
  server.ssrLoadModule('/src/pages/settings/GroupManagementPage.tsx'),
  server.ssrLoadModule('/src/pages/settings/BackupManagementPage.tsx'),
]);
const { AuthContext } = await server.ssrLoadModule('/src/auth-context-instance.ts');
const { api } = await server.ssrLoadModule('/src/api.ts');
const originalAdapter = api.defaults.adapter;
api.defaults.adapter = async config => {
  let data = [];
  if (config.url === '/backup/compatibility-map') data = { revisions: [], matrix: [], explicit_rules: [] };
  if (config.url === '/backup/schedule') data = Object.fromEntries(
    ['BACKUP_FREQUENCY', 'BACKUP_INTERVAL_DAYS', 'BACKUP_INTERVAL_HOURS', 'BACKUP_INTERVAL_MINUTES', 'BACKUP_RETENTION']
      .map(key => [key, { value: key === 'BACKUP_FREQUENCY' ? 'none' : '0' }]));
  return { config, status: 200, statusText: 'OK', headers: {}, data };
};
const root = createRoot(document.getElementById('root'));
after(async () => {
  await act(async () => root.unmount());
  api.defaults.adapter = originalAdapter;
  await server.close();
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  }
});

function Probe() {
  const location = useLocation();
  const navigate = useNavigate();
  return createElement('div', null,
    createElement('output', null, location.pathname + location.search + location.hash),
    createElement('button', { type: 'button', onClick: () => navigate(-1) }, 'Indietro'),
    createElement('button', { type: 'button', onClick: () => navigate(1) }, 'Avanti'));
}
const button = name => [...document.querySelectorAll('button')].find(element => element.textContent === name);
async function click(name) {
  assert.ok(button(name));
  await act(async () => { button(name).click(); await new Promise(resolve => setTimeout(resolve, 20)); });
}

test('settings deep links and browser history keep the selected section and other URL parts', async () => {
  const render = (key, path, role = 'admin') => root.render(createElement(MemoryRouter, { key, initialEntries: [path] },
    createElement(AuthContext.Provider, { value: { user: { username: 'admin', role: { name: role } } } },
      createElement(SettingsPage), createElement(Probe))));
  await act(async () => { render('direct', '/settings?foo=1&tab=gruppi#anchor'); await new Promise(resolve => setTimeout(resolve, 20)); });
  assert.equal(button('Gruppi').getAttribute('aria-current'), 'page');
  assert.match(document.body.textContent, /Gestione Gruppi/);
  await click('Backup');
  assert.equal(document.querySelector('output').textContent, '/settings?foo=1&tab=backup#anchor');
  assert.equal(button('Backup').getAttribute('aria-current'), 'page');
  assert.match(document.body.textContent, /Gestione Backup/);
  await click('Indietro');
  assert.equal(button('Gruppi').getAttribute('aria-current'), 'page');
  await click('Avanti');
  assert.equal(button('Backup').getAttribute('aria-current'), 'page');
  await act(async () => { render('reload', '/settings?foo=1&tab=backup#anchor'); await new Promise(resolve => setTimeout(resolve, 20)); });
  assert.equal(button('Backup').getAttribute('aria-current'), 'page');
  await act(async () => { render('invalid', '/settings?tab=unknown'); await new Promise(resolve => setTimeout(resolve, 20)); });
  assert.equal(button('Generale').getAttribute('aria-current'), 'page');
  await act(async () => { render('restricted', '/settings?tab=sicurezza', 'moderator'); await new Promise(resolve => setTimeout(resolve, 20)); });
  assert.equal(button('Sicurezza'), undefined);
  assert.equal(button('Generale').getAttribute('aria-current'), 'page');
});
