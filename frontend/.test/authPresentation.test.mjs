import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

const dom = new JSDOM('<div id="root"></div>', { url: 'https://inventory.example/' });
const originals = new Map();
for (const [key, value] of Object.entries({
  window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement, Event: dom.window.Event,
  localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
})) {
  originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
const { act, createElement } = await import('react');
const { createRoot } = await import('react-dom/client');
const { MemoryRouter, useLocation } = await import('react-router-dom');
const server = await createServer({ appType: 'custom', configFile: false, logLevel: 'error', server: { middlewareMode: true, ws: false } });
const { default: LoginPage } = await server.ssrLoadModule('/src/pages/LoginPage.tsx');
const { default: RegisterPage } = await server.ssrLoadModule('/src/pages/RegisterPage.tsx');
const { AuthContext } = await server.ssrLoadModule('/src/auth-context-instance.ts');
const { api } = await server.ssrLoadModule('/src/api.ts');
const root = createRoot(document.getElementById('root'));
const originalAdapter = api.defaults.adapter;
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

function Location() {
  const { pathname, search } = useLocation();
  return createElement('output', null, pathname + search);
}
async function setValue(selector, value) {
  const input = document.querySelector(selector);
  assert.ok(input);
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function click(selector) {
  const button = document.querySelector(selector);
  assert.ok(button);
  await act(async () => button.click());
}

test('login retains password visibility, credentials and return destination', async () => {
  const requests = [];
  let signedIn;
  api.defaults.adapter = async config => {
    requests.push(config);
    return { config, status: 200, statusText: 'OK', headers: {}, data: config.url === '/auth/login' ? { access_token: 'token' } : { username: 'test' } };
  };
  await act(async () => root.render(createElement(MemoryRouter, { initialEntries: ['/login?returnTo=%2Fprofile'] },
    createElement(AuthContext.Provider, { value: { user: null, setUser: user => { signedIn = user; } } },
      createElement(LoginPage), createElement(Location)))));
  await setValue('#username', 'test');
  await setValue('#password', 'secret');
  await click('[aria-label="Mostra password"]');
  assert.equal(document.querySelector('#password').type, 'text');
  await click('[aria-label="Nascondi password"]');
  assert.equal(document.querySelector('#password').type, 'password');
  await click('button[type="submit"]');
  assert.equal(new URLSearchParams(requests.find(request => request.url === '/auth/login').data).get('username'), 'test');
  assert.equal(signedIn.username, 'test');
  assert.equal(document.querySelector('output').textContent, '/profile');
  localStorage.removeItem('access_token');
});

test('login shows API details and keeps malformed or empty failures visible without navigating', async () => {
  const originalError = console.error;
  const failures = [
    [{ response: { data: { detail: 'Credenziali non valide' } } }, 'Credenziali non valide'],
    [{ response: { data: { detail: '  ' } } }, 'Errore durante il login'],
    [{ response: { data: { detail: [{ msg: 'Invalid', input: 'private value' }] } } }, 'Errore durante il login'],
    [new Error('Impossibile chiudere la sessione precedente.'), 'Errore: Impossibile chiudere la sessione precedente.'],
  ];
  try {
    console.error = () => {};
    for (const [index, [failure, expected]] of failures.entries()) {
      api.defaults.adapter = async () => { throw failure; };
      await act(async () => root.render(createElement(MemoryRouter, {
        key: `login-failure-${index}`,
        initialEntries: ['/login?returnTo=%2Fprofile'],
      }, createElement(AuthContext.Provider, { value: { user: null, setUser: () => {} } },
        createElement(LoginPage), createElement(Location)))));
      await setValue('#username', 'test');
      await setValue('#password', 'secret');
      await click('button[type="submit"]');
      assert.equal(document.querySelector('#login-error').textContent, expected);
      assert.equal(document.querySelector('output').textContent, '/login?returnTo=%2Fprofile');
      assert.equal(localStorage.getItem('access_token'), null);
      assert.equal(document.querySelector('button[type="submit"]').disabled, false);
    }
  } finally {
    console.error = originalError;
  }
});

test('registration keeps independent password controls, validation and destination', async () => {
  const requests = [];
  let enabled = false;
  api.defaults.adapter = async config => {
    requests.push(config);
    return { config, status: 200, statusText: 'OK', headers: {}, data: config.url.includes('ENABLE_REGISTRATION') ? { value: String(enabled) } : {} };
  };
  const render = key => root.render(createElement(MemoryRouter, { key, initialEntries: ['/register?returnTo=%2Fprofile'] }, createElement(RegisterPage), createElement(Location)));
  await act(async () => render('disabled'));
  assert.equal(document.querySelector('#reg-password').disabled, true);
  assert.match(document.body.textContent, /registrazione è attualmente disabilitata/);
  enabled = true;
  await act(async () => render('enabled'));
  await setValue('#reg-username', 'test');
  await setValue('#reg-password', 'secret');
  await setValue('#reg-confirm-password', 'different');
  assert.equal(document.querySelector('button[type="submit"]').disabled, true);
  await click('[aria-label="Mostra password"]');
  assert.equal(document.querySelector('#reg-password').type, 'text');
  assert.equal(document.querySelector('#reg-confirm-password').type, 'password');
  await setValue('#reg-confirm-password', 'secret');
  assert.equal(document.querySelector('button[type="submit"]').disabled, false);
  await click('button[type="submit"]');
  assert.equal(JSON.parse(requests.find(request => request.url === '/auth/register').data).password, 'secret');
  assert.equal(document.querySelector('output').textContent, '/login?returnTo=%2Fprofile');
});
