import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../../telemetry-worker/src/index.js';

function database({ empty = false } = {}) {
  const results = {
    country: [{ country: 'IT', n: 9 }],
    version: [{ version: '1.5.0', n: 9 }, { version: '1.4.0', n: 7 }],
    channel: [{ channel: 'release', n: 11 }, { channel: 'dev', n: 5 }],
    'version, channel': [
      { version: '1.4.0', channel: 'release', n: 7 },
      { version: '1.5.0', channel: 'dev', n: 5 },
      { version: '1.5.0', channel: 'release', n: 4 },
    ],
  };
  return {
    prepare(sql) {
      return {
        bind(since) {
          assert.ok(!Number.isNaN(Date.parse(since)));
          return this;
        },
        async first() {
          return { n: empty ? 0 : 16 };
        },
        async all() {
          const grouping = sql.match(/GROUP BY (.+?) ORDER BY/)?.[1];
          assert.ok(Object.hasOwn(results, grouping), `Unexpected query: ${sql}`);
          return { results: empty ? [] : results[grouping] };
        },
      };
    },
  };
}

async function get(path, db) {
  return worker.fetch(new Request(`https://worker.test${path}`), { DB: db });
}

test('public statistics retain legacy totals and group versions by channel', async () => {
  const response = await get('/public-stats', database());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    active_installations: 16,
    active_window_days: 30,
    countries: [{ country: 'IT', n: 9 }],
    versions: [{ version: '1.5.0', n: 9 }, { version: '1.4.0', n: 7 }],
    channels: [{ channel: 'release', n: 11 }, { channel: 'dev', n: 5 }],
    version_channels: [
      { version: '1.4.0', channel: 'release', n: 7 },
      { version: '1.5.0', channel: 'dev', n: 5 },
      { version: '1.5.0', channel: 'release', n: 4 },
    ],
  });
});

test('all badges work and the version badge uses totals across channels', async () => {
  for (const [name, message] of [
    ['installations', '16'],
    ['countries', '1'],
    ['version', '1.5.0'],
  ]) {
    const response = await get(`/badge/${name}`, database());
    assert.equal(response.status, 200);
    assert.equal((await response.json()).message, message);
  }
  const empty = await get('/badge/version', database({ empty: true }));
  assert.equal((await empty.json()).message, 'n/a');
});
