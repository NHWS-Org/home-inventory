import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, createElement, useState } from 'react';
import { createServer } from 'vite';

const dom = new JSDOM('<div id="root"></div>', { url: 'https://inventory.example', pretendToBeVisual: true });
const originals = new Map();
for (const [key, value] of Object.entries({
  window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  Event: dom.window.Event, localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
  HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node,
  MutationObserver: dom.window.MutationObserver,
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
  getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
})) {
  originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
const { createRoot } = await import('react-dom/client');
const { MemoryRouter, Routes, Route, useLocation, useNavigate } = await import('react-router-dom');
const layoutListeners = new Set();
window.matchMedia = query => ({
  get matches() {
    const minWidth = query.match(/min-width:\s*(\d+)px/);
    return minWidth ? window.innerWidth >= Number(minWidth[1]) : false;
  },
  addEventListener(event, listener) { layoutListeners.add(listener); },
  removeEventListener(event, listener) { layoutListeners.delete(listener); },
});
const server = await createServer({
  appType: 'custom', configFile: false, logLevel: 'error',
  server: { middlewareMode: true, ws: false },
});
const { default: GenericListPage } = await server.ssrLoadModule('/src/pages/GenericListPage.tsx');
const { default: GenericDetailPage, SwipeableItemRow } = await server.ssrLoadModule('/src/pages/GenericDetailPage.tsx');
const { default: MobileItemFilters } = await server.ssrLoadModule('/src/components/MobileItemFilters.tsx');
const { default: GlobalBarcodeScan } = await server.ssrLoadModule('/src/components/GlobalBarcodeScan.tsx');
const { default: ContainerNavigation } = await server.ssrLoadModule('/src/components/ContainerNavigation.tsx');
const { InventoryPickerDialog } = await server.ssrLoadModule('/src/components/AssignmentDialogs.tsx');
const { AuthContext } = await server.ssrLoadModule('/src/auth-context.tsx');
const { api } = await server.ssrLoadModule('/src/api.ts');
const { useItemSortPreferences } = await server.ssrLoadModule('/src/useItemSortPreferences.ts');
const root = createRoot(document.getElementById('root'));
after(async () => {
  await act(async () => root.unmount());
  await server.close();
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  }
});

function Location() {
  return createElement('output', { 'aria-label': 'Destinazione' }, useLocation().pathname);
}

function NavigationProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return createElement('div', null,
    createElement('output', { 'aria-label': 'Percorso completo' }, location.pathname + location.search),
    createElement('button', { onClick: () => navigate(-1) }, 'Indietro browser'),
    createElement('button', { onClick: () => navigate(1) }, 'Avanti browser'));
}

test('container navigation preserves the displayed order and filter across neighbors and browser history', async () => {
  const adapter = api.defaults.adapter;
  const width = window.innerWidth;
  const savedStorage = { ...localStorage };
  try {
    for (const [path, prefix] of [['inventories', 'inventory'], ['checklists', 'checklist']]) {
      for (const [sortBy, order, expected] of [
        ['name', 'asc', [2, 1, 3]], ['date', 'desc', [3, 1, 2]],
        ['created', 'asc', [2, 3, 1]], ['item_count', 'desc', [3, 2, 1]],
      ]) {
        window.innerWidth = 1440;
        localStorage.setItem(`${prefix}_sortBy`, sortBy);
        localStorage.setItem(`${prefix}_sortOrder`, order);
        const containers = [
          { id: 1, name: 'Bravo', item_count: 1, data_ins: '2026-03-01', data_mod: '2026-02-01' },
          { id: 2, name: 'Alfa', item_count: 2, data_ins: '2026-01-01', data_mod: '2026-01-01' },
          { id: 3, name: 'Charlie', item_count: 3, data_ins: '2026-02-01', data_mod: '2026-03-01' },
        ].map(value => ({ ...value, owner: { username: 'admin' }, version_num: 1 }));
        const requests = [];
        api.defaults.adapter = async config => {
          requests.push(config);
          const current = containers.find(container => config.url === `/${prefix}/${container.id}`);
          const data = config.url === `/${prefix}/` ? containers
            : current ?? (config.url.startsWith(`/${prefix}/item/`)
              ? [{ id: 90, inventory_id: Number(config.url.split('/')[3]), name: `Latte ${config.url}`, quantity: 1, version_num: 1, data_mod: '2026-01-01' }]
              : []);
          return { config, data, status: 200, statusText: 'OK', headers: {} };
        };
        await act(async () => root.render(createElement(MemoryRouter, {
          key: `${path}-${sortBy}`, initialEntries: [`/${path}?filtro=Latte`],
        }, createElement(AuthContext.Provider, { value: { user: { username: 'admin', role: { name: 'admin' } } } },
          createElement('div', { 'data-page-scroll': true },
            createElement(Routes, null,
              createElement(Route, { path: `/${path}`, element: createElement(GenericListPage) }),
              createElement(Route, { path: `/${path}/:id`, element: createElement(GenericDetailPage) })),
            createElement(NavigationProbe))))));
        const cards = [...document.querySelectorAll('li h2')];
        assert.deepEqual(cards.map(card => containers.find(container => container.name === card.textContent).id), expected);
        await act(async () => cards[1].closest('li').click());
        const currentPath = () => document.querySelector('output[aria-label="Percorso completo"]').textContent;
        assert.equal(currentPath(), `/${path}/${expected[1]}?filtro=Latte`);
        const nav = () => document.querySelector(`nav[aria-label="Scorri ${path === 'inventories' ? 'inventari' : 'liste'}"]`);
        assert.equal(nav().querySelector('span.tabular-nums').textContent, '2/3');
        const previous = containers.find(container => container.id === expected[0]);
        const next = containers.find(container => container.id === expected[2]);
        assert.equal(nav().querySelector('a').getAttribute('aria-label'), `Precedente: ${previous.name}`);
        const nextLink = nav().querySelectorAll('a')[1];
        assert.equal(nextLink.getAttribute('aria-label'), `Successivo: ${next.name}`);
        await act(async () => nextLink.click());
        assert.equal(currentPath(), `/${path}/${expected[2]}?filtro=Latte`);
        assert.equal(document.querySelector('input[aria-label="Ricerca libera"]').value, 'Latte');
        assert.equal(nav().querySelector('button[aria-label="Successivo"]').disabled, true);
        const back = [...document.querySelectorAll('button')].find(button => button.textContent === 'Indietro browser');
        await act(async () => back.click());
        assert.equal(currentPath(), `/${path}/${expected[1]}?filtro=Latte`);
        await act(async () => [...document.querySelectorAll('button')].find(button => button.textContent === 'Avanti browser').click());
        assert.equal(currentPath(), `/${path}/${expected[2]}?filtro=Latte`);
        await act(async () => back.click());
        await act(async () => nav().querySelector('a').click());
        assert.equal(currentPath(), `/${path}/${expected[0]}?filtro=Latte`);
        assert.equal(nav().querySelector('button[aria-label="Precedente"]').disabled, true);
        assert.equal(requests.filter(config => config.url === `/${prefix}/`).length, 1);
        assert.equal(requests[0].params.filtro, 'Latte');
        assert.ok(document.querySelector('a').getAttribute('href').includes('filtro=Latte'));
        const otherPrefix = prefix === 'inventory' ? 'checklist' : 'inventory';
        assert.equal(requests.some(config => config.url.startsWith(`/${otherPrefix}/`)), false);
      }
    }
  } finally {
    await act(async () => root.render(null));
    api.defaults.adapter = adapter;
    window.innerWidth = width;
    localStorage.clear();
    for (const [key, value] of Object.entries(savedStorage)) localStorage.setItem(key, value);
  }
});

test('detail searches narrow navigation from eleven containers to three and persist across links, history and direct loads', async () => {
  const adapter = api.defaults.adapter;
  const savedStorage = { ...localStorage };
  try {
    for (const [path, prefix] of [['inventories', 'inventory'], ['checklists', 'checklist']]) {
      localStorage.setItem(`${prefix}_sortBy`, 'name');
      localStorage.setItem(`${prefix}_sortOrder`, 'desc');
      const containers = Array.from({ length: 11 }, (_, i) => ({
        id: i + 1, name: `Contenitore ${String(11 - i).padStart(2, '0')}`,
        item_count: 2, data_ins: '2026-01-01', data_mod: '2026-01-01',
        owner: { username: 'admin' }, version_num: 1,
      }));
      const matching = containers.filter(container => [1, 5, 9].includes(container.id));
      const requests = [];
      api.defaults.adapter = async config => {
        requests.push(config);
        const current = containers.find(container => config.url === `/${prefix}/${container.id}`);
        const data = config.url === `/${prefix}/` ? config.params.filtro ? matching : containers
          : current ?? (config.url.startsWith(`/${prefix}/item/`) ? [
            { id: 90, name: 'Pane', quantity: 0, priority: 0, version_num: 1, data_mod: '2026-01-01' },
            { id: 91, name: 'Zucchero', quantity: 0, priority: 0, version_num: 1, data_mod: '2026-01-01' },
          ] : []);
        return { config, data, status: 200, statusText: 'OK', headers: {} };
      };
      const mount = async (entry, key, role = 'admin') => act(async () => root.render(createElement(MemoryRouter, {
        key: `${path}-${key}`, initialEntries: [entry],
      }, createElement(AuthContext.Provider, { value: { user: { username: 'admin', role: { name: role } } } },
        createElement(Routes, null, createElement(Route, { path: `/${path}/:id`, element: createElement(GenericDetailPage) })),
        createElement(NavigationProbe)))));
      await mount({
        pathname: `/${path}/1`,
        state: { containerNavigation: { basePath: path, filter: '', containers } },
      }, 'from-list');
      const nav = () => document.querySelector('nav');
      const counter = () => nav().querySelector('.tabular-nums').textContent;
      const currentPath = () => document.querySelector('output').textContent;
      assert.equal(counter(), '1/11');
      await act(async () => {
        const search = document.querySelector('input[aria-label="Ricerca libera"]');
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(search, 'pane');
        search.dispatchEvent(new Event('input', { bubbles: true }));
      });
      assert.equal(counter(), '1/3');
      assert.equal(currentPath(), `/${path}/1?filtro=pane`);
      assert.ok(requests.some(config => config.url === `/${prefix}/` && config.params.filtro === 'pane'));
      assert.equal(nav().querySelector('a').getAttribute('href'), `/${path}/5?filtro=pane`);
      assert.equal(document.querySelector(`a[href="/${path}?filtro=pane"]`) !== null, true);
      for (const [id, position] of [[5, '2/3'], [9, '3/3']]) {
        await act(async () => nav().querySelector('a[aria-label^="Successivo"]').click());
        assert.equal(currentPath(), `/${path}/${id}?filtro=pane`);
        assert.equal(counter(), position);
        assert.equal(document.querySelector('input[aria-label="Ricerca libera"]').value, 'pane');
        assert.equal(document.querySelectorAll('li').length, 1);
        assert.match(document.querySelector('li').textContent, /Pane/);
      }
      await act(async () => [...document.querySelectorAll('button')].find(button => button.textContent === 'Indietro browser').click());
      assert.equal(currentPath(), `/${path}/5?filtro=pane`);
      assert.equal(counter(), '2/3');
      await act(async () => nav().querySelector('a[aria-label^="Precedente"]').click());
      assert.equal(currentPath(), `/${path}/1?filtro=pane`);
      assert.equal(counter(), '1/3');
      await act(async () => document.querySelector('button[aria-label="Cancella ricerca"]').click());
      assert.equal(currentPath(), `/${path}/1`);
      assert.equal(counter(), '1/11');
      assert.equal(nav().querySelector('a').getAttribute('href'), `/${path}/2`);
      await mount(`/${path}/5?filtro=pane`, 'direct');
      assert.equal(counter(), '2/3');
      assert.equal(document.querySelector('input[aria-label="Ricerca libera"]').value, 'pane');
      assert.equal(nav().querySelector('a[aria-label^="Successivo"]').getAttribute('href'), `/${path}/9?filtro=pane`);
      await act(async () => document.querySelector('button[aria-label="Filtri e ordinamento"]').click());
      await act(async () => [...document.querySelectorAll('button')].find(button => button.textContent === 'Azzera filtri').click());
      assert.equal(currentPath(), `/${path}/5`);
      assert.equal(counter(), '5/11');
      await mount(`/${path}/5?item=90`, 'viewer-item', 'viewer');
      assert.equal(document.querySelector('input[aria-label="Ricerca libera"]').value, 'Pane');
      await act(async () => {
        const search = document.querySelector('input[aria-label="Ricerca libera"]');
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(search, 'pane');
        search.dispatchEvent(new Event('input', { bubbles: true }));
      });
      assert.equal(currentPath(), `/${path}/5?filtro=pane`);
      assert.equal(document.querySelector('input[aria-label="Ricerca libera"]').value, 'pane');
      assert.equal(counter(), '2/3');
    }
  } finally {
    await act(async () => root.render(null));
    api.defaults.adapter = adapter;
    localStorage.clear();
    for (const [key, value] of Object.entries(savedStorage)) localStorage.setItem(key, value);
  }
});

test('navigation ignores obsolete search responses, reports failures and handles zero or one matching container', async () => {
  const adapter = api.defaults.adapter;
  const containers = [1, 2, 3].map(id => ({
    id, name: `Contenitore ${id}`, item_count: 1, data_ins: '2026-01-01', data_mod: '2026-01-01',
  }));
  let resolveOld;
  let fail = true;
  function SearchNavigation() {
    const [search, setSearch] = useState('');
    const location = useLocation();
    return createElement('div', null,
      createElement('input', { 'aria-label': 'Ricerca libera', value: search, onChange: event => setSearch(event.target.value) }),
      createElement(ContainerNavigation, { basePath: 'inventories', currentId: Number(location.pathname.split('/').pop()), search }));
  }
  const search = async value => act(async () => {
    const input = document.querySelector('input');
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  try {
    api.defaults.adapter = async config => {
      const query = config.params.filtro;
      if (query === 'pa') await new Promise(resolve => { resolveOld = resolve; });
      if (query === 'errore' && fail) throw new Error('network error');
      const data = query === 'pane' || query === 'errore' ? [containers[0], containers[2]]
        : query === 'solo' ? [containers[2]] : [];
      return { config, data, status: 200, statusText: 'OK', headers: {} };
    };
    await act(async () => root.render(createElement(MemoryRouter, {
      key: 'navigation-search-races', initialEntries: [{
        pathname: '/inventories/1', state: { containerNavigation: { basePath: 'inventories', filter: '', containers } },
      }],
    }, createElement(SearchNavigation))));
    await search('pa');
    assert.equal(document.querySelector('nav'), null);
    assert.match(document.querySelector('[role="status"]').textContent, /Caricamento/);
    await search('pane');
    assert.equal(document.querySelector('.tabular-nums').textContent, '1/2');
    await act(async () => resolveOld());
    assert.equal(document.querySelector('.tabular-nums').textContent, '1/2');
    await search('errore');
    assert.equal(document.querySelector('nav'), null);
    assert.match(document.querySelector('[role="alert"]').textContent, /Navigazione non disponibile/);
    fail = false;
    await act(async () => document.querySelector('button').click());
    assert.equal(document.querySelector('.tabular-nums').textContent, '1/2');
    await search('solo');
    assert.equal(document.querySelector('.tabular-nums').textContent, '0/1');
    assert.equal(document.querySelector('a').getAttribute('href'), '/inventories/3?filtro=solo');
    await act(async () => document.querySelector('a').click());
    assert.equal(document.querySelector('.tabular-nums').textContent, '1/1');
    assert.equal(document.querySelectorAll('nav button:disabled').length, 2);
    await search('assente');
    assert.equal(document.querySelector('nav'), null);
    assert.match(document.querySelector('[role="status"]').textContent, /Nessun contenitore corrisponde/);
  } finally {
    await act(async () => root.render(null));
    api.defaults.adapter = adapter;
  }
});

test('direct item links recover container order, report navigation failures and reset editors on container changes', async () => {
  const adapter = api.defaults.adapter;
  const oldSort = localStorage.getItem('inventory_sortBy');
  const oldOrder = localStorage.getItem('inventory_sortOrder');
  let fail = true;
  let detailFail = false;
  const containers = [
    { id: 1, name: 'Alfa', owner: { username: 'admin' }, data_mod: '2026-01-01', version_num: 1 },
    { id: 2, name: 'Bravo', owner: { username: 'admin' }, data_mod: '2026-01-01', version_num: 1 },
  ];
  try {
    localStorage.setItem('inventory_sortBy', 'name');
    localStorage.setItem('inventory_sortOrder', 'desc');
    api.defaults.adapter = async config => {
      if (config.url === '/inventory/' && fail || config.url === '/inventory/2' && detailFail) throw new Error('network error');
      const current = containers.find(container => config.url === `/inventory/${container.id}`);
      return { config, status: 200, statusText: 'OK', headers: {}, data: config.url === '/inventory/' ? containers : current ?? [] };
    };
    await act(async () => root.render(createElement(MemoryRouter, { key: 'direct-navigation', initialEntries: ['/inventories/1?item=999'] },
      createElement(AuthContext.Provider, { value: { user: { role: { name: 'admin' } } } },
        createElement(Routes, null, createElement(Route, { path: '/inventories/:id', element: createElement(GenericDetailPage) })),
        createElement(NavigationProbe)))));
    assert.match(document.querySelector('[role="alert"]').textContent, /Navigazione non disponibile/);
    fail = false;
    await act(async () => [...document.querySelectorAll('button')].find(button => button.textContent === 'Riprova').click());
    const nav = document.querySelector('nav[aria-label="Scorri inventari"]');
    assert.equal(nav.querySelector('a').getAttribute('aria-label'), 'Precedente: Bravo');
    await act(async () => document.querySelector('button[aria-label="Aggiungi item"]').click());
    assert.ok(document.querySelector('[role="dialog"]'));
    detailFail = true;
    await act(async () => nav.querySelector('a').click());
    assert.equal(document.querySelector('[role="dialog"]'), null);
    assert.equal(document.querySelector('output').textContent, '/inventories/2');
    assert.match(document.querySelector('[role="alert"]').textContent, /Impossibile caricare il contenitore/);
    detailFail = false;
    await act(async () => [...document.querySelectorAll('button')].find(button => button.textContent === 'Riprova').click());
    assert.match(document.querySelector('h2').textContent, /Bravo/);
  } finally {
    await act(async () => root.render(null));
    api.defaults.adapter = adapter;
    if (oldSort === null) localStorage.removeItem('inventory_sortBy'); else localStorage.setItem('inventory_sortBy', oldSort);
    if (oldOrder === null) localStorage.removeItem('inventory_sortOrder'); else localStorage.setItem('inventory_sortOrder', oldOrder);
  }
});

test('an unknown barcode can be linked to an existing item', async () => {
  const adapter = api.defaults.adapter;
  try {
    for (const [type, targetUrl, targetName] of [
      ['INVENTORY', '/checklist/item/2/', 'Latte lista'],
      ['CHECKLIST', '/inventory/item/1/', 'Latte inventario'],
    ]) {
      const requests = [];
      api.defaults.adapter = async config => {
        requests.push(config);
        const data = config.url === '/barcode/lookup'
          ? { code: '123456', product: null, matches: [] }
          : config.url === '/inventory/' ? [{ id: 1, name: 'Inventario' }]
          : config.url === '/checklist/' ? [{ id: 2, name: 'Lista' }]
          : config.url === targetUrl ? [
            { id: 20, name: targetName, inventory_id: type === 'INVENTORY' ? 2 : 1, quantity: 0 },
            { id: 21, name: 'Zucchero', inventory_id: type === 'INVENTORY' ? 2 : 1, quantity: 2 },
          ]
          : { id: 99, code: '123456' };
        return { config, data, status: 200, statusText: 'OK', headers: {} };
      };
      await act(async () => root.render(createElement(MemoryRouter, {
        key: type, initialEntries: [type === 'INVENTORY' ? '/checklists/2' : '/inventories/1'],
      },
        createElement(AuthContext.Provider, { value: { user: { username: 'admin', role: { name: 'admin' } } } },
          createElement(GlobalBarcodeScan)))));
      await act(async () => {
        for (const key of '123456') window.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true }));
        window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      });
      const open = [...document.querySelectorAll('button')].find(button => button.textContent === 'Collega esistente');
      assert.ok(open);
      await act(async () => open.click());
      assert.equal(document.querySelector('#barcode-target').value, type === 'INVENTORY' ? 'checklists:2' : 'inventories:1');
      const candidates = [...document.querySelector('input[aria-label="Cerca prodotto da collegare"]').nextElementSibling.querySelectorAll('button')];
      assert.deepEqual(candidates.map(button => button.firstElementChild.textContent), type === 'CHECKLIST'
        ? ['Zucchero', targetName] : [targetName, 'Zucchero']);
      const item = candidates.find(button => button.firstElementChild.textContent === targetName);
      assert.ok(item);
      assert.equal(item.classList.contains('text-gray-400'), type === 'CHECKLIST');
      await act(async () => item.click());
      assert.equal(item.getAttribute('aria-pressed'), 'true');
      await act(async () => [...document.querySelectorAll('button')].find(button => button.textContent === 'Associa').click());
      assert.ok(requests.some(request => request.url === '/item/20/barcodes' && JSON.parse(request.data).code === '123456'));
      const dialog = document.querySelector('[role="dialog"]');
      assert.ok(dialog.textContent.includes('Prodotto trovato'));
      assert.ok(dialog.textContent.includes(targetName));
      assert.equal(dialog.querySelector('li').textContent.includes(targetName), true);
      assert.ok(dialog.textContent.includes(type === 'INVENTORY' ? 'Segna completato' : '+1 pezzo'));
      assert.equal(dialog.textContent.includes('Codice 123456 associato'), false);
      const currentControls = dialog.querySelector('li');
      const actionLabel = type === 'INVENTORY' ? 'Segna completato' : '+1 pezzo';
      await act(async () => [...currentControls.querySelectorAll('button')].find(button => button.textContent === actionLabel).click());
      assert.ok(requests.some(request => request.url === '/item/20' && JSON.parse(request.data).quantity === 1));
    }
  } finally {
    api.defaults.adapter = adapter;
  }
});

test('inventory picker sorts zero stock last and preserves filtering and assignment availability', async () => {
  const adapter = api.defaults.adapter;
  const picks = [];
  try {
    api.defaults.adapter = async config => ({
      config, status: 200, statusText: 'OK', headers: {},
      data: config.url === '/inventory/'
        ? [{ id: 1, name: 'Dispensa' }, { id: 2, name: 'Cantina' }]
        : config.url === '/inventory/item/1/'
          ? [{ id: 11, name: 'Acqua', quantity: 0, net_qty: 0, barcodes: [{ code: '12345' }] },
            { id: 12, name: 'Pasta', quantity: 3, net_qty: 0 }]
          : [{ id: 13, name: 'Zucchero', quantity: 2, net_qty: 2 }],
    });
    await act(async () => root.render(createElement(InventoryPickerDialog, {
      onClose() {}, onPick: async (item, qty) => { picks.push([item.id, qty]); },
    })));
    const list = document.querySelector('[role="dialog"] ul');
    let rows = [...list.querySelectorAll('button')];
    assert.deepEqual(rows.map(row => row.firstElementChild.firstElementChild.textContent), ['Pasta', 'Zucchero', 'Acqua🏷️ 1']);
    assert.ok(rows[2].classList.contains('text-gray-400'));
    assert.ok(!rows[0].classList.contains('text-gray-400'));
    await act(async () => rows[2].click());
    assert.ok(document.querySelector('[role="dialog"]').textContent.includes('Disponibile dopo le altre assegnazioni: 0'));
    assert.equal([...document.querySelectorAll('button')].find(button => button.textContent === 'Conferma').disabled, true);
    await act(async () => [...document.querySelectorAll('button')].find(button => button.textContent === 'Indietro').click());
    const search = document.querySelector('input[placeholder^="Cerca item"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(search, '12345');
      search.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    rows = [...document.querySelectorAll('[role="dialog"] ul button')];
    assert.equal(rows.length, 1);
    assert.match(rows[0].textContent, /Acqua/);
    assert.deepEqual(picks, []);
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(search, 'Zucchero');
      search.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await act(async () => document.querySelector('[role="dialog"] ul button').click());
    await act(async () => [...document.querySelectorAll('button')].find(button => button.textContent === 'Conferma').click());
    assert.deepEqual(picks, [[13, 1]]);
  } finally {
    api.defaults.adapter = adapter;
  }
});

test('found product dialog has a close button instead of the association action', async () => {
  const adapter = api.defaults.adapter;
  try {
    for (const role of ['admin', 'viewer']) {
      api.defaults.adapter = async config => ({
        config, status: 200, statusText: 'OK', headers: {},
        data: config.url === '/barcode/lookup'
          ? { code: '123456', product: null, matches: [{ item_id: 10, name: 'Latte', inventory_id: 1, inventory_name: 'Dispensa', inventory_type: 'INVENTORY', quantity: 1 }] }
          : config.url === '/inventory/' ? [{ id: 1, name: 'Dispensa' }]
          : config.url === '/checklist/' ? [{ id: 2, name: 'Spesa' }] : [],
      });
      await act(async () => root.render(createElement(MemoryRouter, { key: role },
        createElement(AuthContext.Provider, { value: { user: { username: 'utente', role: { name: role } } } },
          createElement(GlobalBarcodeScan)))));
      await act(async () => {
        for (const key of '123456') window.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true }));
        window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      });
      const dialog = document.querySelector('[role="dialog"]');
      assert.ok(dialog.textContent.includes('Prodotto trovato'));
      assert.equal(dialog.textContent.includes('Associa a un altro tipo di contenitore'), false);
      assert.ok([...dialog.querySelectorAll('button')].some(button => button.textContent === 'Scansiona un altro codice'));
      const close = [...dialog.querySelectorAll('button')].find(button => button.textContent === 'Chiudi');
      assert.ok(close);
      await act(async () => close.click());
      assert.equal(document.querySelector('[role="dialog"]'), null);
    }
  } finally {
    api.defaults.adapter = adapter;
  }
});

test('creating a scanned item opens its product controls without an initial quantity field', async () => {
  const adapter = api.defaults.adapter;
  try {
    for (const [kind, quantity] of [['inventories', 1], ['checklists', 0]]) {
      const requests = [];
      let failCreate = kind === 'inventories';
      api.defaults.adapter = async config => {
        requests.push(config);
        if (config.url === '/item/' && failCreate) {
          failCreate = false;
          throw { response: { data: { detail: 'Creazione non riuscita' } } };
        }
        const data = config.url === '/barcode/lookup'
          ? { code: '654321', product: { name: 'Riso', brand: null, quantity_label: null }, matches: [] }
          : config.url === '/inventory/' ? [{ id: 1, name: 'Dispensa' }]
          : config.url === '/checklist/' ? [{ id: 2, name: 'Spesa' }]
          : config.url === '/item/' ? { id: 50, name: 'Riso', quantity, inventory_id: kind === 'inventories' ? 1 : 2 }
          : [];
        return { config, data, status: 200, statusText: 'OK', headers: {} };
      };
      await act(async () => root.render(createElement(MemoryRouter, {
        key: kind, initialEntries: [`/${kind}/${kind === 'inventories' ? 1 : 2}`],
      }, createElement(AuthContext.Provider, { value: { user: { username: 'admin', role: { name: 'admin' } } } },
      createElement(GlobalBarcodeScan)))));
      await act(async () => {
        for (const key of '654321') window.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true }));
        window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      });
      assert.equal(document.querySelector('#barcode-new-quantity'), null);
      assert.equal(document.querySelector('[role="dialog"]').textContent.includes('Quantità iniziale'), false);
      if (kind === 'inventories') {
        await act(async () => document.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
        assert.ok(document.querySelector('[role="alert"]').textContent.includes('Creazione non riuscita'));
        assert.ok(document.querySelector('form'));
      }
      await act(async () => document.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
      const request = requests.find(entry => entry.url === '/item/');
      assert.equal(JSON.parse(request.data).quantity, quantity);
      const dialog = document.querySelector('[role="dialog"]');
      assert.ok(dialog.textContent.includes('Prodotto trovato'));
      assert.ok(dialog.textContent.includes('Riso'));
      assert.ok(dialog.textContent.includes(kind === 'inventories' ? '+1 pezzo' : 'Segna completato'));
      assert.ok(dialog.textContent.includes('Apri prodotto'));
    }
  } finally {
    api.defaults.adapter = adapter;
  }
});

test('mobile filter sheet preserves search independence, sort state and removable filters', async () => {
  function Harness({ checklist }) {
    const [search, onSearch] = useState('Riso');
    const [barcode, onBarcode] = useState('all');
    const [sortBy, onSortBy] = useState('name');
    const [sortOrder, onSortOrder] = useState('asc');
    const [priorityOrder, onPriorityOrder] = useState('desc');
    const [templateId, onTemplate] = useState('');
    return createElement(MobileItemFilters, {
      search, onSearch, barcode, onBarcode, sortBy, onSortBy, sortOrder, onSortOrder,
      sortOptions: [{ value: 'name', label: 'Nome' }, { value: 'date', label: 'Data modifica' }],
      checklist, priorityOrder, onPriorityOrder, templateId, onTemplate,
      templates: [{ id: 1, name: 'Alimenti' }], metadataSummary: null,
      onClearMetadata() { onTemplate(''); },
      onReset() { onSearch(''); onBarcode('all'); onTemplate(''); },
      metadataEditor: createElement('button', { type: 'button' }, 'Filtri metadati'),
    });
  }
  const click = async text => {
    const node = [...document.querySelectorAll('button')].find(button => button.textContent === text);
    assert.ok(node, text);
    await act(async () => node.click());
  };
  await act(async () => root.render(createElement(Harness, { checklist: false })));
  assert.equal(document.querySelectorAll('select').length, 0);
  await act(async () => document.querySelector('button[aria-haspopup="dialog"]').click());
  assert.ok(document.querySelector('[role="dialog"]'));
  assert.equal(document.querySelectorAll('select').length, 2);
  assert.equal(document.querySelector('[role="dialog"]').textContent.includes('Priorità'), false);
  await click('Senza barcode');
  await click('Z → A');
  await click('Chiudi');
  assert.equal(document.querySelector('input').value, 'Riso');
  assert.ok(document.querySelector('button[aria-label="Filtri e ordinamento (1 filtri attivi)"]'));
  await act(async () => document.querySelector('button[aria-label="Cancella ricerca"]').click());
  assert.equal(document.querySelector('input').value, '');
  assert.ok([...document.querySelectorAll('button')].some(button => button.textContent.includes('Senza barcode')));
  await act(async () => document.querySelector('button[aria-haspopup="dialog"]').click());
  const descending = [...document.querySelectorAll('button')].find(button => button.textContent === 'Z → A');
  assert.equal(descending.getAttribute('aria-pressed'), 'true');
  const template = document.querySelectorAll('select')[1];
  await act(async () => { template.value = '1'; template.dispatchEvent(new Event('change', { bubbles: true })); });
  await click('Chiudi');
  assert.ok(document.querySelector('button[aria-label="Filtri e ordinamento (2 filtri attivi)"]'));
  await click('Alimenti ×');
  assert.ok(document.querySelector('button[aria-label="Filtri e ordinamento (1 filtri attivi)"]'));
  await act(async () => document.querySelector('button[aria-haspopup="dialog"]').click());
  await click('Azzera filtri');
  assert.equal(descending.getAttribute('aria-pressed'), 'true');
  await click('Chiudi');
  assert.ok(document.querySelector('button[aria-label="Filtri e ordinamento"]'));
  await act(async () => root.render(createElement(Harness, { key: 'checklist', checklist: true })));
  await act(async () => document.querySelector('button[aria-haspopup="dialog"]').click());
  await click('Prima bassa');
  assert.equal([...document.querySelectorAll('button')].find(button => button.textContent === 'Prima bassa').getAttribute('aria-pressed'), 'true');
  await click('Chiudi');
});

test('item sort editor saves multiple criteria remotely per container and restores on reload', async () => {
  const adapter = api.defaults.adapter;
  const width = window.innerWidth;
  const savedStorage = { ...localStorage };
  const definition = { id: 7, label: 'Peso', field_type: 'NUMBER', list_options: [], is_active: true };
  const container = id => ({ id, name: `Casa ${id}`, version_num: 1, owner: { username: 'admin' }, item_count: 3, data_mod: '2026-01-01' });
  const items = [
    { id: 1, name: 'Pane', description: 'vecchio', data_mod: '2026-01-01', metadata_values: [{ id: 1, definition_id: 7, field_type: 'NUMBER', value_number: '10' }] },
    { id: 2, name: 'Pane', description: 'recente', data_mod: '2026-03-01', metadata_values: [{ id: 2, definition_id: 7, field_type: 'NUMBER', value_number: '2' }] },
    { id: 3, name: 'Zucchero', description: 'senza peso', data_mod: '2026-02-01', metadata_values: [] },
  ].map(item => ({ ...item, quantity: 1, priority: 0, version_num: 1 }));
  const mount = async (id, key) => act(async () => root.render(createElement(MemoryRouter, {
    key, initialEntries: [`/inventories/${id}`],
  }, createElement(AuthContext.Provider, { value: { user: { id: 1, role: { name: 'admin' } } } },
    createElement(Routes, null, createElement(Route, { path: '/inventories/:id', element: createElement(GenericDetailPage) }))))));
  const open = async () => act(async () => document.querySelector('button[aria-label="Filtri e ordinamento"]').click());
  const choose = async (label, value) => act(async () => {
    const select = document.querySelector(`select[aria-label="${label}"]`);
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const clickLabel = async label => act(async () => document.querySelector(`[aria-label="${label}"]`).click());
  const clickText = async text => act(async () => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === text).click());
  const descriptions = () => [...document.querySelectorAll('li')].map(li =>
    ['vecchio', 'recente', 'senza peso'].find(value => li.textContent.includes(value)));
  try {
    localStorage.clear();
    const saved = new Map();
    api.defaults.adapter = async config => {
      if (config.url.startsWith('/sort-preferences/containers/')) {
        if (config.method === 'put') saved.set(config.url, JSON.parse(config.data));
        return { config, status: 200, statusText: 'OK', headers: {}, data: saved.get(config.url) ?? { criteria: [{ field: 'name', direction: 'asc' }] } };
      }
      return {
      config, status: 200, statusText: 'OK', headers: {},
      data: config.url === '/inventory/' ? [container(1), container(2)]
        : /^\/inventory\/\d+$/.test(config.url) ? container(Number(config.url.split('/')[2]))
        : config.url === '/metadata/applicable' ? [definition]
        : config.url.startsWith('/inventory/item/') ? items : [],
      };
    };
    for (const viewport of [390, 1280]) {
      localStorage.clear();
      localStorage.setItem('item_sortCriteria:inventories:1', JSON.stringify([{ field: 'date', direction: 'desc' }]));
      saved.clear();
      window.innerWidth = viewport;
      await mount(1, `${viewport}-first`);
      assert.deepEqual(descriptions(), ['vecchio', 'recente', 'senza peso']);
      await open();
      assert.ok([...document.querySelector('select[aria-label="Campo ordinamento 1"]').options].some(option => option.value === 'metadata:7'));
      await clickText('Aggiungi criterio');
      await choose('Campo ordinamento 2', 'date');
      await choose('Direzione ordinamento 2', 'desc');
      assert.deepEqual(descriptions(), ['recente', 'vecchio', 'senza peso']);
      await clickLabel('Sposta criterio 2 in alto');
      assert.deepEqual(descriptions(), ['recente', 'senza peso', 'vecchio']);
      await choose('Campo ordinamento 1', 'metadata:7');
      await choose('Direzione ordinamento 1', 'asc');
      assert.deepEqual(descriptions(), ['recente', 'vecchio', 'senza peso']);
      await choose('Direzione ordinamento 1', 'desc');
      assert.deepEqual(descriptions(), ['vecchio', 'recente', 'senza peso']);
      await clickText('Chiudi');
      await mount(2, `${viewport}-other`);
      assert.deepEqual(descriptions(), ['vecchio', 'recente', 'senza peso']);
      await mount(1, `${viewport}-reload`);
      await open();
      assert.equal(document.querySelector('select[aria-label="Campo ordinamento 1"]').value, 'metadata:7');
      assert.equal(document.querySelector('select[aria-label="Direzione ordinamento 1"]').value, 'desc');
      assert.equal(document.querySelector('select[aria-label="Campo ordinamento 2"]').value, 'name');
      await clickLabel('Rimuovi criterio 2');
      assert.equal(document.querySelector('select[aria-label="Campo ordinamento 2"]'), null);
      assert.equal(document.querySelector('button[aria-label="Rimuovi criterio 1"]').disabled, true);
    }
  } finally {
    await act(async () => root.render(null));
    api.defaults.adapter = adapter;
    window.innerWidth = width;
    localStorage.clear();
    for (const [key, value] of Object.entries(savedStorage)) localStorage.setItem(key, value);
  }
});

test('checklist metadata ordering remains inside completion and priority groups', async () => {
  const adapter = api.defaults.adapter;
  const savedStorage = { ...localStorage };
  try {
    localStorage.clear();
    const container = { id: 8, name: 'Lista', owner: { username: 'admin' }, item_count: 4, version_num: 1, data_mod: '2026-01-01' };
    const rows = [
      { id: 1, name: 'Banana', quantity: 0, priority: 1, value_number: '2' },
      { id: 2, name: 'Acqua', quantity: 0, priority: 2, value_number: '8' },
      { id: 3, name: 'Caffè', quantity: 0, priority: 1, value_number: '10' },
      { id: 4, name: 'Dolce', quantity: 1, priority: 2, value_number: '99' },
    ].map(({ value_number, ...row }) => ({
      ...row, description: '', version_num: 1, data_mod: '2026-01-01',
      metadata_values: [{ id: row.id, definition_id: 7, field_type: 'NUMBER', value_number }],
    }));
    api.defaults.adapter = async config => ({
      config, status: 200, statusText: 'OK', headers: {},
      data: config.url === '/checklist/' ? [container]
        : config.url === '/checklist/8' ? container
        : config.url === '/checklist/item/8/' ? rows
        : config.url === '/sort-preferences/priority' ? { priority_order: 'desc' }
        : config.url === '/sort-preferences/containers/8' ? { criteria: [{ field: 'name', direction: 'asc' }] }
        : config.url === '/metadata/applicable' ? [{ id: 7, label: 'Peso', field_type: 'NUMBER', list_options: [], is_active: true }]
        : [],
    });
    await act(async () => root.render(createElement(MemoryRouter, { key: 'checklist-metadata-sort', initialEntries: ['/checklists/8'] },
      createElement(AuthContext.Provider, { value: { user: { id: 1, role: { name: 'admin' } } } },
        createElement(Routes, null, createElement(Route, { path: '/checklists/:id', element: createElement(GenericDetailPage) }))))));
    await act(async () => document.querySelector('button[aria-label="Filtri e ordinamento"]').click());
    await act(async () => {
      const field = document.querySelector('select[aria-label="Campo ordinamento 1"]');
      field.value = 'metadata:7';
      field.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {
      const direction = document.querySelector('select[aria-label="Direzione ordinamento 1"]');
      direction.value = 'desc';
      direction.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.deepEqual([...document.querySelectorAll('li')].map(li =>
      rows.find(row => li.textContent.includes(row.name)).name), ['Acqua', 'Caffè', 'Banana', 'Dolce']);
    assert.match(document.querySelector('[role="dialog"]').textContent, /item non completati/);
  } finally {
    await act(async () => root.render(null));
    api.defaults.adapter = adapter;
    localStorage.clear();
    for (const [key, value] of Object.entries(savedStorage)) localStorage.setItem(key, value);
  }
});

test('sort preference failures remain visible after navigation and can be retried', async () => {
  const adapter = api.defaults.adapter;
  const originalError = console.error;
  let failRead = true;
  let failWrite = true;
  let saved = [{ field: 'name', direction: 'asc' }];
  const criteriaUrl = '/sort-preferences/containers/41';
  api.defaults.adapter = async config => {
    if (config.url !== criteriaUrl) throw new Error(`Unexpected request: ${config.url}`);
    if (config.method === 'get' && failRead) throw new Error('offline');
    if (config.method === 'put') {
      if (failWrite) throw new Error('offline');
      saved = JSON.parse(config.data).criteria;
    }
    return { config, status: 200, statusText: 'OK', headers: {}, data: { criteria: saved } };
  };
  console.error = () => {};
  function Probe() {
    const prefs = useItemSortPreferences(41, '41', false);
    return createElement('div', null,
      createElement('output', null, prefs.loadError ? 'load error' : prefs.loaded ? `${prefs.criteria[0].field}:${prefs.criteriaError}` : 'loading'),
      createElement('button', { onClick: prefs.retryLoad }, 'Retry load'),
      createElement('button', { onClick: () => prefs.saveCriteria([{ field: 'date', direction: 'desc' }]) }, 'Change'),
      createElement('button', { onClick: prefs.retryCriteria }, 'Retry save'));
  }
  const click = async text => act(async () => [...document.querySelectorAll('button')].find(button => button.textContent === text).click());
  try {
    await act(async () => root.render(createElement(Probe, { key: 'first' })));
    assert.equal(document.querySelector('output').textContent, 'load error');
    failRead = false;
    await click('Retry load');
    assert.equal(document.querySelector('output').textContent, 'name:false');
    await click('Change');
    assert.equal(document.querySelector('output').textContent, 'date:true');
    await act(async () => root.render(createElement(Probe, { key: 'reopened' })));
    assert.equal(document.querySelector('output').textContent, 'date:true');
    failWrite = false;
    await click('Retry save');
    assert.equal(document.querySelector('output').textContent, 'date:false');
    await act(async () => root.render(createElement(Probe, { key: 'reloaded' })));
    assert.equal(document.querySelector('output').textContent, 'date:false');
  } finally {
    await act(async () => root.render(null));
    api.defaults.adapter = adapter;
    console.error = originalError;
  }
});

test('rapid sort changes are saved in order before reopening the container', async () => {
  const adapter = api.defaults.adapter;
  let release;
  const firstWrite = new Promise(resolve => { release = resolve; });
  let writes = 0;
  let saved = [{ field: 'name', direction: 'asc' }];
  api.defaults.adapter = async config => {
    if (config.method === 'put') {
      writes += 1;
      if (writes === 1) await firstWrite;
      saved = JSON.parse(config.data).criteria;
    }
    return { config, status: 200, statusText: 'OK', headers: {}, data: { criteria: saved } };
  };
  function Probe() {
    const prefs = useItemSortPreferences(42, '42', false);
    return createElement('div', null,
      createElement('output', null, prefs.loaded ? prefs.criteria[0].field : 'loading'),
      createElement('button', { onClick: () => prefs.saveCriteria([{ field: 'date', direction: 'asc' }]) }, 'Date'),
      createElement('button', { onClick: () => prefs.saveCriteria([{ field: 'quantity', direction: 'desc' }]) }, 'Quantity'));
  }
  const click = async text => act(async () => [...document.querySelectorAll('button')].find(button => button.textContent === text).click());
  try {
    await act(async () => root.render(createElement(Probe, { key: 'first' })));
    await click('Date');
    await click('Quantity');
    await act(async () => root.render(createElement(Probe, { key: 'reopened' })));
    assert.equal(document.querySelector('output').textContent, 'loading');
    assert.equal(writes, 1);
    await act(async () => { release(); await firstWrite; });
    assert.equal(writes, 2);
    assert.equal(document.querySelector('output').textContent, 'quantity');
    assert.deepEqual(saved, [{ field: 'quantity', direction: 'desc' }]);
  } finally {
    release();
    await act(async () => root.render(null));
    api.defaults.adapter = adapter;
  }
});

test('queued sort changes are not sent under a different login', async () => {
  const adapter = api.defaults.adapter;
  const originalError = console.error;
  const originalToken = localStorage.getItem('access_token');
  let release;
  const blocked = new Promise(resolve => { release = resolve; });
  const authorizations = [];
  localStorage.setItem('access_token', 'user-one');
  console.error = () => {};
  api.defaults.adapter = async config => {
    if (config.method === 'put') {
      authorizations.push(config.headers.Authorization);
      await blocked;
    }
    return { config, status: 200, statusText: 'OK', headers: {}, data: { criteria: [{ field: 'name', direction: 'asc' }] } };
  };
  function Probe() {
    const prefs = useItemSortPreferences(43, '43', false);
    return createElement('div', null,
      createElement('output', null, String(prefs.criteriaError)),
      createElement('button', { onClick: () => prefs.saveCriteria([{ field: 'date', direction: 'asc' }]) }, 'Date'),
      createElement('button', { onClick: () => prefs.saveCriteria([{ field: 'quantity', direction: 'asc' }]) }, 'Quantity'));
  }
  const click = async text => act(async () => [...document.querySelectorAll('button')].find(button => button.textContent === text).click());
  try {
    await act(async () => root.render(createElement(Probe)));
    await click('Date');
    await click('Quantity');
    localStorage.setItem('access_token', 'user-two');
    await act(async () => { release(); await blocked; });
    assert.deepEqual(authorizations, ['Bearer user-one']);
    assert.equal(document.querySelector('output').textContent, 'true');
  } finally {
    release();
    await act(async () => root.render(null));
    if (originalToken === null) localStorage.removeItem('access_token');
    else localStorage.setItem('access_token', originalToken);
    console.error = originalError;
    api.defaults.adapter = adapter;
  }
});

test('back to top scrolls the page container to zero, including filters, on mobile and desktop', async () => {
  const width = window.innerWidth;
  const windowScroll = window.scrollTo;
  window.scrollTo = () => assert.fail('The document is not the page scroll container');
  try {
    for (const viewport of [390, 800, 1000, 1024, 1280]) {
      window.innerWidth = viewport;
      for (const path of ['inventories', 'checklists']) {
        for (const detail of [false, true]) {
          for (const role of detail && viewport < 768 ? ['admin'] : ['admin', 'viewer']) {
            const container = {
              id: 1, name: 'Dispensa', version_num: 1, owner: { username: 'admin' },
              item_count: 0, data_mod: '2026-11-03T19:09:30',
            };
            api.defaults.adapter = async config => ({
              config, status: 200, statusText: 'OK', headers: {},
              data: config.url === '/inventory/' || config.url === '/checklist/'
                ? [container]
                : config.url === '/inventory/1' || config.url === '/checklist/1'
                  ? container
                  : config.url === '/sort-preferences/containers/1' ? { criteria: [{ field: 'name', direction: 'asc' }] }
                  : config.url === '/sort-preferences/priority' ? { priority_order: 'desc' } : [],
            });
            await act(async () => root.render(createElement(MemoryRouter, {
              key: `${viewport}-${path}-${detail}-${role}`,
              initialEntries: [`/${path}${detail ? '/1' : ''}`],
            }, createElement(AuthContext.Provider, { value: { user: { id: 1, role: { name: role } } } },
              createElement('div', { 'data-page-scroll': true },
                createElement(Routes, null, createElement(Route, {
                  path: `/${path}${detail ? '/:id' : ''}`,
                  element: createElement(detail ? GenericDetailPage : GenericListPage),
                })))))));
            const scroller = document.querySelector('[data-page-scroll]');
            scroller.scrollTop = 900;
            const calls = [];
            scroller.scrollTo = options => { calls.push(options); scroller.scrollTop = options.top; };
            const button = scroller.querySelector('button[aria-label="Torna in cima alla pagina"]');
            assert.ok(button, `${viewport} ${path} ${detail} ${role}`);
            const search = scroller.querySelector('input[placeholder*="Filtra"], input[aria-label="Ricerca libera"]');
            assert.ok(search);
            assert.ok(search.closest('.sticky'), `Search must remain sticky: ${viewport} ${path} ${detail} ${role}`);
            await act(async () => button.click());
            assert.deepEqual(calls, [{ top: 0, behavior: 'smooth' }]);
            assert.equal(scroller.scrollTop, 0);
            if (!detail) {
              assert.equal(scroller.querySelectorAll('select').length, 0);
              await act(async () => scroller.querySelector('button[aria-haspopup="dialog"]').click());
              const dialog = document.querySelector('[role="dialog"]');
              assert.ok(dialog);
              assert.deepEqual([...dialog.querySelectorAll('option')].map(option => option.textContent), ['Nome', 'Data modifica', 'Data creazione', 'Numero di oggetti']);
              assert.equal(dialog.textContent.includes('Barcode'), false);
              const select = dialog.querySelector('select');
              await act(async () => { select.value = 'item_count'; select.dispatchEvent(new Event('change', { bubbles: true })); });
              assert.equal(localStorage.getItem(path === 'inventories' ? 'inventory_sortBy' : 'checklist_sortBy'), 'item_count');
              await act(async () => [...dialog.querySelectorAll('button')].find(node => node.textContent === 'Chiudi').click());
            }
            if (detail) {
              assert.equal(scroller.querySelector('h2').textContent.includes('v1'), false);
              const version = [...scroller.querySelectorAll('p span')].find(node => node.textContent === '· v1' && node.parentElement.textContent.includes('Data modifica:'));
              assert.ok(version, 'The container version must follow the modification date');
              assert.equal(version.parentElement.lastElementChild, version);
              if (viewport === 1280) {
                assert.equal(scroller.querySelectorAll('select').length, 0);
                await act(async () => scroller.querySelector('button[aria-haspopup="dialog"]').click());
                const dialog = document.querySelector('[role="dialog"]');
                assert.match(dialog.textContent, /Barcode/);
                assert.match(dialog.textContent, /Filtro salvato/);
                assert.equal(dialog.textContent.includes('Prima alta'), path === 'checklists');
                const sort = dialog.querySelector('select[aria-label="Campo ordinamento 1"]');
                assert.deepEqual([...sort.options].map(option => option.value), path === 'checklists' ? ['name', 'date'] : ['name', 'date', 'quantity']);
                await act(async () => document.querySelector('button[aria-label="Chiudi filtri"]').click());
              }
              if (viewport >= 768) {
                assert.ok(button.closest('.fixed'), 'Desktop actions must stay fixed while the content scrolls');
              }
              if (viewport === 800 && role === 'admin') {
                const add = scroller.querySelector('button[aria-label="Aggiungi item"]');
                assert.ok(add);
                assert.equal(add.textContent, 'Nuovo');
                assert.ok(add.closest('.fixed'), 'Tablet actions must stay visible while the content scrolls');
                assert.equal(scroller.textContent.includes('Importa / esporta'), false);
                await act(async () => scroller.querySelector('button[aria-label="Modifica item"]').click());
                await act(async () => scroller.querySelector('button[aria-label="Altre azioni"]').click());
                assert.ok(scroller.textContent.includes('Seleziona tutti'));
                assert.ok(scroller.textContent.includes('Condividi su WhatsApp'));
                assert.ok(scroller.textContent.includes('Importa / esporta'));
                assert.equal(scroller.textContent.includes('Aggiungi da inventario'), path === 'checklists');
                await act(async () => scroller.querySelector('button[aria-label="Chiudi altre azioni"]').click());
                await act(async () => scroller.querySelector('button[aria-label="Esci dalla modifica"]').click());
                await act(async () => scroller.querySelector('button[aria-haspopup="dialog"]').click());
                assert.ok(document.querySelector('[role="dialog"]').textContent.includes('Barcode'));
                await act(async () => document.querySelector('button[aria-label="Chiudi filtri"]').click());
              }
              const requests = [];
              const adapter = api.defaults.adapter;
              api.defaults.adapter = config => { requests.push(config.url); return adapter(config); };
              const otherWidth = viewport < 1280 ? 1280 : 800;
              await act(async () => {
                window.innerWidth = otherWidth;
                for (const listener of layoutListeners) listener();
              });
              assert.ok(scroller.querySelector('input[aria-label="Ricerca libera"]'));
              assert.equal(requests.filter(url => /^\/(?:inventory|checklist)\//.test(url)).length, 0, `Resizing must not reload inventory data: ${requests}`);
              await act(async () => {
                window.innerWidth = viewport;
                for (const listener of layoutListeners) listener();
              });
              assert.ok(scroller.querySelector('input[aria-label="Ricerca libera"]'));
              api.defaults.adapter = adapter;
            }
          }
        }
      }
    }
  } finally {
    window.innerWidth = width;
    window.scrollTo = windowScroll;
  }
});

for (const path of ['inventories', 'checklists']) {
  test(`${path} cards keep QR at the top without a reserved bottom strip`, async () => {
    const name = 'Garage - Regali per bambini';
    const requests = [];
    api.defaults.adapter = async config => {
      requests.push(config.url);
      return { config, status: 200, statusText: 'OK', headers: {}, data: [{
        id: 1, name, version_num: 3, owner: { username: 'angela' }, item_count: 13,
        data_ins: '2026-11-03T19:09:30', data_mod: '2026-11-03T19:09:30',
        matching_items: [{ id: 2, name: 'Gioco', quantity: 1, highlighted: { name: '**Gioco**' } }],
      }] };
    };
    await act(async () => root.render(createElement(MemoryRouter, { key: path, initialEntries: [`/${path}`] },
      createElement(AuthContext.Provider, { value: { user: { role: { name: 'admin' } } } },
        createElement(GenericListPage), createElement(Location)))));
    assert.ok(requests.includes(path === 'inventories' ? '/inventory/' : '/checklist/'));
    const heading = document.querySelector('h2');
    const card = heading.closest('li');
    const qr = card.querySelector(`button[aria-label="Mostra QR code per ${name}"]`);
    assert.ok(qr);
    assert.equal(qr.parentElement.firstElementChild, qr);
    assert.match(qr.className, /float-right/);
    assert.match(qr.className, /h-11 w-11/);
    assert.doesNotMatch(card.className, /pb-16/);
    assert.doesNotMatch(qr.className, /absolute|bottom-/);
    assert.equal(heading.textContent, name);
    assert.match(card.querySelector('p').textContent, /Ultima modifica: .* · v3$/);
    assert.match(card.textContent, /Creatore: angela \| Oggetti: 13/);
    assert.match(card.textContent, /Corrispondenze trovate:Gioco|Corrispondenze trovate:1x Gioco/);
    assert.equal(card.querySelector('mark')?.textContent, 'Gioco');
    await act(async () => card.click());
    assert.equal(document.querySelector('output').textContent, `/${path}/1`);
    const edit = [...document.querySelectorAll('button')].find(button => button.textContent === '✏️Modifica');
    await act(async () => edit.click());
    const editHeading = document.querySelector('h2');
    assert.equal(editHeading.textContent, name);
    assert.match(editHeading.closest('li').querySelector('p').textContent, /Ultima modifica: .* · v3$/);
  });
}

test('bulk container deletion confirms and preserves items when deletion partly fails', async t => {
  const adapter = api.defaults.adapter;
  const requests = [];
  try {
    api.defaults.adapter = async config => {
      requests.push(config);
      if (config.method === 'delete' && config.url.endsWith('/2')) throw new Error('network error');
      return { config, status: 200, statusText: 'OK', headers: {}, data: [
        { id: 1, name: 'Uno', version_num: 1, owner: { username: 'admin' }, item_count: 0, data_ins: '2026-01-01', data_mod: '2026-01-01' },
        { id: 2, name: 'Due', version_num: 1, owner: { username: 'admin' }, item_count: 0, data_ins: '2026-01-01', data_mod: '2026-01-01' },
      ] };
    };
    await act(async () => root.render(createElement(MemoryRouter, { key: 'bulk-delete', initialEntries: ['/inventories'] },
      createElement(AuthContext.Provider, { value: { user: { role: { name: 'admin' } } } }, createElement(GenericListPage)))));
    await act(async () => [...document.querySelectorAll('button')].find(button => button.textContent === '✏️Modifica').click());
    await act(async () => {
      for (const heading of document.querySelectorAll('li h2')) heading.closest('li').click();
    });
    await act(async () => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === '🗑️ Elimina').click());
    let dialog = document.querySelector('[role="dialog"]');
    assert.match(dialog.textContent, /2 inventari vuoti/);
    await act(async () => [...dialog.querySelectorAll('button')].find(button => button.textContent === 'Annulla').click());
    assert.equal(requests.some(req => req.method === 'delete'), false);
    await act(async () => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === '🗑️ Elimina').click());
    dialog = document.querySelector('[role="dialog"]');
    t.mock.timers.enable({ apis: ['setTimeout'] });
    await act(async () => [...dialog.querySelectorAll('button')].find(button => button.textContent === 'Elimina').click());
    assert.equal(requests.filter(req => req.method === 'delete').length, 2);
    assert.equal(document.body.textContent.includes('Uno'), false);
    assert.ok(document.body.textContent.includes('Due'));
    assert.match(document.body.textContent, /Eliminazione interrotta/);
    await act(async () => t.mock.timers.tick(10000));
  } finally {
    await act(async () => root.render(null));
    api.defaults.adapter = adapter;
  }
});

test('selected items use the same confirmation on mobile and desktop', async () => {
  const adapter = api.defaults.adapter;
  const width = window.innerWidth;
  try {
    for (const viewport of [390, 1440]) {
      await act(async () => {
        window.innerWidth = viewport;
        for (const listener of layoutListeners) listener();
      });
      const requests = [];
      const item = { id: 9, inventory_id: 1, name: 'Riso', quantity: 1, version_num: 1, data_mod: '2026-01-01' };
      let deleted = false;
      api.defaults.adapter = async config => {
        requests.push(config);
        if (config.method === 'delete') deleted = true;
        const data = config.url === '/inventory/1'
          ? { id: 1, name: 'Dispensa', owner: { username: 'admin' } }
          : config.url === '/inventory/item/1/' ? deleted ? [] : [item] : [];
        return { config, status: 200, statusText: 'OK', headers: {}, data };
      };
      await act(async () => root.render(createElement(MemoryRouter, { key: `delete-item-${viewport}`, initialEntries: ['/inventories/1'] },
        createElement(AuthContext.Provider, { value: { user: { role: { name: 'admin' } } } },
          createElement(Routes, null, createElement(Route, { path: '/inventories/:id', element: createElement(GenericDetailPage) }))))));
      const click = async node => { assert.ok(node); await act(async () => node.click()); };
      await click(viewport < 1280 ? document.querySelector('button[aria-label="Modifica item"]')
        : [...document.querySelectorAll('button')].find(button => button.textContent === '✏️Modifica'));
      const name = [...document.querySelectorAll('li span')].find(element => element.textContent === 'Riso');
      await click(name.closest('li'));
      if (viewport < 1280) await click(document.querySelector('button[aria-label="Altre azioni"]'));
      const deleteButton = [...document.querySelectorAll('button')].find(button =>
        viewport < 1280 ? button.textContent.includes('Elimina selezionati (1)') : button.textContent.includes('Elimina 1'));
      await click(deleteButton);
      let dialog = document.querySelector('[role="dialog"]');
      assert.match(dialog.textContent, /1 oggetto selezionato/);
      await click([...dialog.querySelectorAll('button')].find(button => button.textContent === 'Annulla'));
      assert.equal(requests.some(req => req.method === 'delete'), false);
      await click(deleteButton);
      dialog = document.querySelector('[role="dialog"]');
      await click([...dialog.querySelectorAll('button')].find(button => button.textContent === 'Elimina'));
      assert.ok(requests.some(req => req.method === 'delete' && req.url === '/item/9'));
      assert.equal(document.body.textContent.includes('Riso'), false);
    }
  } finally {
    await act(async () => {
      window.innerWidth = width;
      for (const listener of layoutListeners) listener();
    });
    api.defaults.adapter = adapter;
    await act(async () => root.render(null));
  }
});

test('failed bulk item deletion keeps remaining items and reports partial progress', async () => {
  const adapter = api.defaults.adapter;
  const width = window.innerWidth;
  try {
    await act(async () => {
      window.innerWidth = 390;
      for (const listener of layoutListeners) listener();
    });
    const items = ['Riso', 'Pasta'].map((name, index) => ({
      id: index + 1, inventory_id: 1, name, quantity: 1, version_num: 1, data_mod: '2026-01-01',
    }));
    api.defaults.adapter = async config => {
      if (config.method === 'delete' && config.url === '/item/2') throw new Error('network error');
      const data = config.url === '/inventory/1'
        ? { id: 1, name: 'Dispensa', owner: { username: 'admin' } }
        : config.url === '/inventory/item/1/' ? items : [];
      return { config, status: 200, statusText: 'OK', headers: {}, data };
    };
    await act(async () => root.render(createElement(MemoryRouter, { key: 'delete-partial-items', initialEntries: ['/inventories/1'] },
      createElement(AuthContext.Provider, { value: { user: { role: { name: 'admin' } } } },
        createElement(Routes, null, createElement(Route, { path: '/inventories/:id', element: createElement(GenericDetailPage) }))))));
    const click = async node => { assert.ok(node); await act(async () => node.click()); };
    await click(document.querySelector('button[aria-label="Modifica item"]'));
    for (const name of ['Riso', 'Pasta']) {
      await click([...document.querySelectorAll('li span')].find(element => element.textContent === name).closest('li'));
    }
    await click(document.querySelector('button[aria-label="Altre azioni"]'));
    await click([...document.querySelectorAll('button')].find(button => button.textContent.includes('Elimina selezionati (2)')));
    const dialog = document.querySelector('[role="dialog"]');
    await click([...dialog.querySelectorAll('button')].find(button => button.textContent === 'Elimina'));
    assert.equal(document.body.textContent.includes('Riso'), false);
    assert.equal(document.body.textContent.includes('Pasta'), true);
    assert.match(document.querySelector('[role="alert"]').textContent, /1 oggetto eliminato/);
  } finally {
    await act(async () => {
      window.innerWidth = width;
      for (const listener of layoutListeners) listener();
      root.render(null);
    });
    api.defaults.adapter = adapter;
  }
});

test('CSV import/export uses the shared dialog and preserves the selected import mode', async () => {
  const adapter = api.defaults.adapter;
  const width = window.innerWidth;
  try {
    await act(async () => {
      window.innerWidth = 1440;
      for (const listener of layoutListeners) listener();
    });
    api.defaults.adapter = async config => ({
      config, status: 200, statusText: 'OK', headers: {},
      data: config.url === '/inventory/1' ? { id: 1, name: 'Dispensa', owner: { username: 'admin' } } : [],
    });
    await act(async () => root.render(createElement(MemoryRouter, { key: 'csv-dialog', initialEntries: ['/inventories/1'] },
      createElement(AuthContext.Provider, { value: { user: { role: { name: 'admin' } } } },
        createElement(Routes, null, createElement(Route, { path: '/inventories/:id', element: createElement(GenericDetailPage) }))))));
    const click = async node => { assert.ok(node); await act(async () => node.click()); };
    await click([...document.querySelectorAll('button')].find(button => button.textContent === '📤Import/Export'));
    let dialog = document.querySelector('[role="dialog"]');
    assert.match(dialog.textContent, /Importa \/ Esporta CSV/);
    const select = [...dialog.querySelectorAll('label')].find(label => label.textContent.includes('Modalità importazione')).querySelector('select');
    await act(async () => { select.value = 'replace'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    assert.equal(select.value, 'replace');
    assert.ok([...dialog.querySelectorAll('label')].some(label => label.textContent.includes('Importa da file CSV') && label.querySelector('input[type="file"]')));
    await click([...dialog.querySelectorAll('button')].find(button => button.textContent === 'Chiudi'));
    await click([...document.querySelectorAll('button')].find(button => button.textContent === '📤Import/Export'));
    dialog = document.querySelector('[role="dialog"]');
    assert.equal(dialog.querySelector('select').value, 'replace');
  } finally {
    await act(async () => root.render(null));
    await act(async () => {
      window.innerWidth = width;
      for (const listener of layoutListeners) listener();
    });
    api.defaults.adapter = adapter;
  }
});

test('checklist item creation keeps its nested inventory picker and form state', async () => {
  const adapter = api.defaults.adapter;
  const width = window.innerWidth;
  try {
    await act(async () => { window.innerWidth = 390; for (const listener of layoutListeners) listener(); });
    const requests = [];
    api.defaults.adapter = async config => {
      requests.push(config);
      let data = [];
      if (config.url === '/checklist/1') data = { id: 1, name: 'Spesa', owner: { username: 'admin' } };
      if (config.url === '/inventory/') data = [{ id: 2, name: 'Dispensa' }];
      if (config.url === '/inventory/item/2/') data = [{ id: 7, name: 'Riso', quantity: 3, inventory_id: 2 }];
      if (config.url === '/item/' && config.method === 'post') data = { id: 10, name: 'Riso', inventory_id: 1, quantity: 0 };
      return { config, status: 200, statusText: 'OK', headers: {}, data };
    };
    await act(async () => root.render(createElement(MemoryRouter, { key: 'checklist-item-editor', initialEntries: ['/checklists/1'] },
      createElement(AuthContext.Provider, { value: { user: { role: { name: 'admin' } } } },
        createElement(Routes, null, createElement(Route, { path: '/checklists/:id', element: createElement(GenericDetailPage) }))))));
    const click = async node => { assert.ok(node); await act(async () => node.click()); };
    await click(document.querySelector('button[aria-label="Aggiungi item"]'));
    let editor = document.querySelector('[role="dialog"]');
    assert.match(editor.textContent, /Nuovo oggetto/);
    await click([...editor.querySelectorAll('button')].find(button => button.textContent.includes('Collega a un item')));
    let dialogs = document.querySelectorAll('[role="dialog"]');
    assert.equal(dialogs.length, 2);
    assert.match(dialogs[1].textContent, /Scegli da inventario/);
    await click([...dialogs[1].querySelectorAll('button')].find(button => button.textContent.includes('Riso')));
    dialogs = document.querySelectorAll('[role="dialog"]');
    await click([...dialogs[1].querySelectorAll('button')].find(button => button.textContent === 'Conferma'));
    editor = document.querySelector('[role="dialog"]');
    assert.equal(editor.querySelector('input[type="text"]').value, 'Riso');
    assert.match(editor.textContent, /×1 · Riso/);
    await click(editor.querySelector('input[type="checkbox"]'));
    await act(async () => {
      const priority = editor.querySelector('#new-item-priority');
      priority.value = '2';
      priority.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await click([...editor.querySelectorAll('button')].find(button => button.textContent === 'Aggiungi'));
    const created = JSON.parse(requests.find(req => req.method === 'post' && req.url === '/item/').data);
    assert.deepEqual([created.name, created.quantity, created.priority], ['Riso', 1, 2]);
    assert.ok(requests.some(req => req.method === 'post' && req.url.includes('assignment')));
    assert.equal(document.querySelector('[role="dialog"]'), null);
  } finally {
    await act(async () => root.render(null));
    await act(async () => { window.innerWidth = width; for (const listener of layoutListeners) listener(); });
    api.defaults.adapter = adapter;
  }
});

test('inventory creation shares quantity controls and submits the chosen stock', async () => {
  const adapter = api.defaults.adapter;
  const requests = [];
  try {
    api.defaults.adapter = async config => {
      requests.push(config);
      const data = config.url === '/inventory/1'
        ? { id: 1, name: 'Dispensa', owner: { username: 'admin' } }
        : config.url === '/item/' && config.method === 'post'
          ? { id: 10, name: 'Riso', quantity: 2, inventory_id: 1 }
          : [];
      return { config, status: 200, statusText: 'OK', headers: {}, data };
    };
    await act(async () => root.render(createElement(MemoryRouter, { key: 'inventory-create', initialEntries: ['/inventories/1'] },
      createElement(AuthContext.Provider, { value: { user: { role: { name: 'admin' } } } },
        createElement(Routes, null, createElement(Route, { path: '/inventories/:id', element: createElement(GenericDetailPage) }))))));
    const click = async node => { assert.ok(node); await act(async () => node.click()); };
    await click(document.querySelector('button[aria-label="Aggiungi item"]'));
    const dialog = document.querySelector('[role="dialog"]');
    const name = dialog.querySelector('#new-item-name');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(name, 'Riso');
      name.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(dialog.querySelector('button[aria-label="Diminuisci quantità"]'));
    await click(dialog.querySelector('button[aria-label="Diminuisci quantità"]'));
    assert.equal(dialog.querySelector('#new-item-quantity').value, '0');
    await click(dialog.querySelector('button[aria-label="Aumenta quantità"]'));
    await click(dialog.querySelector('button[aria-label="Aumenta quantità"]'));
    await click([...dialog.querySelectorAll('button')].find(button => button.textContent === 'Aggiungi'));
    const body = JSON.parse(requests.find(request => request.url === '/item/' && request.method === 'post').data);
    assert.deepEqual([body.name, body.quantity], ['Riso', 2]);
  } finally {
    await act(async () => root.render(null));
    api.defaults.adapter = adapter;
  }
});

test('item editor retains nested barcode confirmation and save', async () => {
  const adapter = api.defaults.adapter;
  const width = window.innerWidth;
  try {
    await act(async () => { window.innerWidth = 390; for (const listener of layoutListeners) listener(); });
    const requests = [];
    const item = { id: 9, inventory_id: 1, name: 'Riso', quantity: 1, version_num: 1, data_mod: '2026-01-01', barcodes: [{ id: 4, code: '123' }] };
    api.defaults.adapter = async config => {
      requests.push(config);
      const data = config.url === '/inventory/1'
        ? { id: 1, name: 'Dispensa', owner: { username: 'admin' } }
        : config.url === '/inventory/item/1/' ? [item]
          : config.url === '/item/9' && config.method === 'patch' ? item : [];
      return { config, status: 200, statusText: 'OK', headers: {}, data };
    };
    await act(async () => root.render(createElement(MemoryRouter, { key: 'edit-item-dialog', initialEntries: ['/inventories/1'] },
      createElement(AuthContext.Provider, { value: { user: { role: { name: 'admin' } } } },
        createElement(Routes, null, createElement(Route, { path: '/inventories/:id', element: createElement(GenericDetailPage) }))))));
    const click = async node => { assert.ok(node); await act(async () => node.click()); };
    await click(document.querySelector('button[aria-label="Modifica item"]'));
    await click(document.querySelector('li button[aria-label="Modifica item"]'));
    let editor = document.querySelector('[role="dialog"]');
    assert.match(editor.textContent, /Modifica oggetto/);
    await click([...editor.querySelectorAll('summary')].find(summary => summary.textContent.includes('Codici a barre')));
    await click(editor.querySelector('button[aria-label="Rimuovi codice 123"]'));
    let dialogs = document.querySelectorAll('[role="dialog"]');
    assert.equal(dialogs.length, 2);
    await click([...dialogs[1].querySelectorAll('button')].find(button => button.textContent === 'Annulla'));
    assert.equal(requests.some(req => req.method === 'delete'), false);
    await click(editor.querySelector('button[aria-label="Rimuovi codice 123"]'));
    dialogs = document.querySelectorAll('[role="dialog"]');
    await click([...dialogs[1].querySelectorAll('button')].find(button => button.textContent === 'Rimuovi'));
    assert.ok(requests.some(req => req.method === 'delete' && req.url === '/item/9/barcodes/4'));
    editor = document.querySelector('[role="dialog"]');
    assert.equal(editor.querySelector('#edit-item-quantity').value, '1');
    await click(editor.querySelector('button[aria-label="Aumenta quantità"]'));
    assert.equal(editor.querySelector('#edit-item-quantity').value, '2');
    await click([...editor.querySelectorAll('button')].find(button => button.textContent === 'Salva modifiche'));
    assert.equal(JSON.parse(requests.find(req => req.method === 'patch' && req.url === '/item/9').data).quantity, 2);
    assert.equal(document.querySelector('[role="dialog"]'), null);
  } finally {
    await act(async () => root.render(null));
    await act(async () => { window.innerWidth = width; for (const listener of layoutListeners) listener(); });
    api.defaults.adapter = adapter;
  }
});

test('inventory and checklist item versions appear with modification details, not the name', async () => {
  for (const isChecklist of [false, true]) {
    for (const isEditMode of [false, true]) {
      await act(async () => root.render(createElement(SwipeableItemRow, {
        item: {
          id: 2, inventory_id: 1, name: 'Riso', quantity: 1, version_num: 123,
          data_mod: '2026-11-03T19:09:30', username_mod: 'angela',
        },
        isMobile: true, isChecklist, isInventory: !isChecklist,
        user: { role: { name: 'viewer' } }, isEditMode, selectedItems: [],
        setSelectedItems() {}, setItemBeingEdited() {}, updateItem() {}, deleteItem() {},
        setItems() {}, setIsCloning() {},
      })));
      const name = [...document.querySelectorAll('span')].find(node => node.textContent === 'Riso');
      assert.ok(name);
      assert.doesNotMatch(name.parentElement.textContent, /v123/);
      const details = [...document.querySelectorAll('li div')].find(node => node.textContent.startsWith('Ultima modifica:'));
      assert.match(details.textContent, /^Ultima modifica: angela - .* · v123$/);
      assert.equal(document.querySelector('li').textContent.match(/v123/g)?.length, 1);
    }
  }
});

test('item search highlights literal matches in names, descriptions and metadata without HTML injection', async () => {
  for (const search of ['rIso', '[.*]', '<img>']) {
    await act(async () => root.render(createElement(SwipeableItemRow, {
      item: {
        id: 2, inventory_id: 1, name: 'Riso [.*] <img>', description: 'RISO [.*] <img>',
        quantity: 1, version_num: 1, data_mod: '2026-11-03T19:09:30',
        metadata_values: [{ id: 1, definition_label: 'Categoria', field_type: 'TEXT', value_text: 'riso [.*] <img>' }],
      },
      search, isMobile: true, isChecklist: false, isInventory: true,
      user: { role: { name: 'viewer' } }, isEditMode: false, selectedItems: [],
      setSelectedItems() {}, setItemBeingEdited() {}, updateItem() {}, deleteItem() {},
      setItems() {}, setIsCloning() {},
    })));
    const highlights = [...document.querySelectorAll('li mark')];
    assert.equal(highlights.length, 3);
    assert.ok(highlights.every(node => node.textContent.toLowerCase() === search.toLowerCase()));
    assert.equal(document.querySelector('li img'), null);
  }
  await act(async () => root.render(createElement(SwipeableItemRow, {
    item: { id: 2, name: 'Riso', quantity: 1, version_num: 1, data_mod: '2026-11-03T19:09:30' },
    search: '', isMobile: false, isChecklist: false, isInventory: true,
    user: { role: { name: 'viewer' } }, isEditMode: false, selectedItems: [],
    setSelectedItems() {}, setItemBeingEdited() {}, updateItem() {}, deleteItem() {},
    setItems() {}, setIsCloning() {},
  })));
  assert.equal(document.querySelectorAll('li mark').length, 0);
});

test('compact inventory controls preserve quantity updates and editing without selecting the row', async () => {
  const updates = [];
  const edited = [];
  const cloning = [];
  let selections = 0;
  let item = {
    id: 2, inventory_id: 1, name: 'Hamburger pollo/tacchino x2', description: 'Fileni',
    quantity: 1, version_num: 4, username_mod: 'angela', data_mod: '2026-11-03T19:09:30',
  };
  const render = async (isEditMode = false) => act(async () => root.render(createElement(SwipeableItemRow, {
    key: 'compact-inventory', item, isMobile: true, isChecklist: false, isInventory: true,
    user: { role: { name: 'admin' } }, isEditMode, selectedItems: [],
    setSelectedItems() { selections++; },
    setItemBeingEdited(value) { edited.push(value); },
    async updateItem(id, value) { updates.push({ id, quantity: value.quantity }); return value; },
    setItems(updater) { [item] = updater([item]); },
    deleteItem() {}, setIsCloning(value) { cloning.push(value); },
  })));
  const click = async label => act(async () => document.querySelector(`button[aria-label="${label}"]`).click());
  await render();
  await click('Aumenta quantità');
  await render();
  assert.equal(item.quantity, 2);
  await click('Diminuisci quantità');
  await render(true);
  assert.equal(item.quantity, 1);
  await click('Diminuisci quantità');
  await render(true);
  assert.equal(item.quantity, 0);
  assert.equal(document.querySelector('button[aria-label="Diminuisci quantità"]').disabled, true);
  await click('Diminuisci quantità');
  assert.deepEqual(updates, [{ id: 2, quantity: 2 }, { id: 2, quantity: 1 }, { id: 2, quantity: 0 }]);
  await click('Modifica item');
  await click('Clona item');
  await click('Modifica item');
  assert.equal(edited[0].name, item.name);
  assert.equal(edited[1].name, `${item.name} (copia)`);
  assert.deepEqual(cloning, [false, true, false]);
  assert.equal(selections, 0);
});

test('compact checklist keeps completion usable and exposes assignment only to editors', async () => {
  let item = {
    id: 3, inventory_id: 1, name: 'Riso', quantity: 0,
    version_num: 1, data_mod: '2026-11-03T19:09:30',
  };
  const quantities = [];
  const render = async role => act(async () => root.render(createElement(SwipeableItemRow, {
    key: 'compact-checklist', item, isMobile: true, isChecklist: true, isInventory: false,
    user: { role: { name: role } }, isEditMode: false, selectedItems: [],
    setSelectedItems() {}, setItemBeingEdited() {}, deleteItem() {}, setIsCloning() {},
    async updateItem(id, value) { quantities.push(value.quantity); return value; },
    setItems(updater) { [item] = updater([item]); },
  })));
  await render('admin');
  assert.ok(document.querySelector('button[aria-label="Assegna da inventario"]'));
  assert.ok(document.querySelector('button[aria-label="Visualizza cronologia item"]'));
  await act(async () => document.querySelector('input[aria-label="Completato"]').click());
  await render('admin');
  assert.equal(document.querySelector('input').checked, true);
  await act(async () => document.querySelector('input').click());
  assert.deepEqual(quantities, [1, 0]);
  await render('viewer');
  assert.equal(document.querySelector('input').disabled, true);
  assert.equal(document.querySelector('button[aria-label="Assegna da inventario"]'), null);
});

test('checklist assignment shares the row actions and opens the inventory picker', async () => {
  const adapter = api.defaults.adapter;
  api.defaults.adapter = async config => ({ config, data: [], status: 200, statusText: 'OK', headers: {} });
  try {
    for (const isMobile of [true, false]) {
      await act(async () => root.render(createElement(SwipeableItemRow, {
        key: `assignment-${isMobile}`,
        item: { id: 3, inventory_id: 1, name: 'Riso', quantity: 0, version_num: 1, data_mod: '2026-11-03T19:09:30' },
        isMobile, isChecklist: true, isInventory: false,
        user: { role: { name: 'admin' } }, isEditMode: false, selectedItems: [],
        setSelectedItems() {}, setItemBeingEdited() {}, updateItem() {}, deleteItem() {}, setItems() {}, setIsCloning() {},
      })));
      const buttons = document.querySelectorAll('button[aria-label="Assegna da inventario"]');
      assert.equal(buttons.length, 1);
      assert.equal(buttons[0].parentElement, document.querySelector('button[aria-label="Visualizza cronologia item"]').parentElement);
      await act(async () => buttons[0].click());
      assert.match(document.querySelector('[role="dialog"]').textContent, /Scegli da inventario/);
      await act(async () => [...document.querySelector('[role="dialog"]').querySelectorAll('button')]
        .find(button => button.textContent === 'Chiudi').click());
      assert.equal(document.querySelector('[role="dialog"]'), null);
    }
  } finally {
    api.defaults.adapter = adapter;
  }
});

test('insufficient stock requires confirmation before zeroing inventory', async () => {
  const updates = [];
  let item = { id: 3, inventory_id: 1, name: 'Riso', quantity: 0, version_num: 1, data_mod: '2026-01-01' };
  await act(async () => root.render(createElement(SwipeableItemRow, {
    item, isMobile: true, isChecklist: true, isInventory: false,
    user: { role: { name: 'admin' } }, isEditMode: false, selectedItems: [],
    setSelectedItems() {}, setItemBeingEdited() {}, deleteItem() {}, setIsCloning() {},
    async updateItem(id, value, mode) {
      updates.push({ id, mode });
      if (!mode) throw { response: { status: 409, data: { detail: { code: 'insufficient_stock', source_name: 'Riso', available: 1, requested: 2 } } } };
      return value;
    },
    setItems(updater) { [item] = updater([item]); },
  })));
  const click = async node => { assert.ok(node); await act(async () => node.click()); };
  await click(document.querySelector('input[aria-label="Completato"]'));
  let dialog = document.querySelector('[role="dialog"]');
  assert.match(dialog.textContent, /disponibili 1, richiesti 2/);
  await click([...dialog.querySelectorAll('button')].find(button => button.textContent === 'Annulla'));
  assert.deepEqual(updates, [{ id: 3, mode: undefined }]);
  await click(document.querySelector('input[aria-label="Completato"]'));
  dialog = document.querySelector('[role="dialog"]');
  await click([...dialog.querySelectorAll('button')].find(button => button.textContent === 'Azzera e spunta'));
  assert.deepEqual(updates.at(-1), { id: 3, mode: 'zero' });
  assert.equal(item.quantity, 1);
});
