import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { googleKeys } from '../server/google-keys.js';

test('login retries, reuses fresh keys across restarts, rejects expired cache when offline', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'mychat-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const key = { ...publicKey.export({ format: 'jwk' }), kid: 'test', alg: 'RS256', use: 'sig' };
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    if (++attempts !== 2) throw Error('offline');
    return Response.json(
      { keys: [key] },
      { headers: { 'cache-control': 'public, max-age=300', age: '80' } },
    );
  });
  const prepare = googleKeys(dir);
  await Promise.all([prepare(), prepare()]);
  const cached = await googleKeys(dir)();
  assert.equal(cached.keys[0].kid, 'test');
  assert.ok(cached.until - Date.now() <= 220000);
  assert.equal(attempts, 2);
  const file = join(dir, 'google-public-keys.json');
  const old = JSON.parse(await readFile(file));
  await writeFile(file, JSON.stringify({ ...old, until: Date.now() - 1 }));
  await assert.rejects(googleKeys(dir)(), { status: 503 });
});
