import test from 'node:test';
import assert from 'node:assert/strict';
import { ai } from '../server/ai.js';
test('AI request formats with a simulated local model', async (t) => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    requests.push([url, JSON.parse(opts.body)]);
    return {
      ok: true,
      json: async () => ({
        message: { content: 'sample result' },
        embeddings: [
          [1, 0],
          [0, 1],
          [1, 0],
        ],
      }),
    };
  });
  for (const mode of ['Assistant', 'Summary', 'Reply', 'Grammar', 'Translate']) {
    assert.equal(await ai({ mode, query: 'Hello', lines: ['test'] }), 'sample result');
    assert.match(requests.at(-1)[0], /\/api\/chat$/);
  }
  assert.equal(
    await ai({ mode: 'Semantic search', query: 'Hello', lines: ['See you', 'Hi'] }),
    'Hi\n\nSee you',
  );
  assert.match(requests.at(-1)[0], /\/api\/embed$/);
});
