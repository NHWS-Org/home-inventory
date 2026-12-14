import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const server = await createServer({
  appType: 'custom', configFile: false, logLevel: 'error',
  server: { middlewareMode: true, ws: false },
});
after(() => server.close());
const { getApiErrorMessage, getErrorMessage } = await server.ssrLoadModule('/src/utils/errorMessages.ts');
const { formatDateTime } = await server.ssrLoadModule('/src/utils/dateTime.ts');

test('API details take precedence while operation-specific and local error fallbacks stay distinct', () => {
  const error = Object.assign(new Error('Request failed with status code 409'), {
    response: { data: { detail: 'Il codice e gia associato a un altro item.' } },
  });
  assert.equal(getApiErrorMessage(error, 'Aggiunta non riuscita'), 'Il codice e gia associato a un altro item.');
  assert.equal(getErrorMessage(error), 'Il codice e gia associato a un altro item.');
  assert.equal(getApiErrorMessage(new Error('Network Error'), 'Backup non disponibile'), 'Backup non disponibile');
  assert.equal(getErrorMessage(new Error('La riga creata non e stata rimossa.')), 'La riga creata non e stata rimossa.');
});

test('empty or structured error details never hide a failure or expose validation input', () => {
  for (const error of [
    null, undefined, 'failure', 42, {}, { response: null }, { response: { data: null } },
    { response: { data: 'failure' } },
    { response: { data: { detail: '' } } },
    { response: { data: { detail: ' \n ' } } },
    { response: { data: { detail: [{ msg: 'Invalid input', input: 'private value' }] } } },
    { response: { data: { detail: { code: 'insufficient_stock', available: 2 } } } },
  ]) {
    assert.equal(getApiErrorMessage(error, 'Salvataggio non riuscito'), 'Salvataggio non riuscito');
    assert.equal(getErrorMessage(error, 'Salvataggio non riuscito'), 'Salvataggio non riuscito');
  }
  assert.equal(getErrorMessage(new Error('')), 'Operazione non riuscita');
});

test('missing dates and malformed dates are distinguishable without treating the Unix epoch as missing', () => {
  assert.equal(formatDateTime(null), 'n/d');
  assert.equal(formatDateTime(undefined, 'dopo il salvataggio'), 'dopo il salvataggio');
  assert.equal(formatDateTime('', ''), '');
  assert.equal(formatDateTime('not-a-date'), 'Data non valida');
  assert.equal(formatDateTime(new Date(NaN)), 'Data non valida');
  assert.notEqual(formatDateTime(0), 'n/d');
  assert.notEqual(formatDateTime(0), 'Data non valida');
});

test('formatting preserves explicit offsets and does not reinterpret timezone-less local dates as UTC', () => {
  assert.equal(formatDateTime('2026-03-29T03:30:00+02:00'), formatDateTime('2026-03-29T01:30:00Z'));
  assert.equal(formatDateTime('2026-10-25T02:30:00+01:00'), formatDateTime('2026-10-25T01:30:00Z'));
  assert.equal(formatDateTime('2026-07-14T12:34:56'), formatDateTime(new Date(2026, 6, 14, 12, 34, 56)));
});
