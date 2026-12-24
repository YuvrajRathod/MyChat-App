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

test('model formatting keeps drafts readable and leaves search results untouched', async () => {
  const { modelText } = await import('../client/src/api.js');
  assert.equal(
    modelText('Grammar', '{"request":"She has a meeting.","transcript":""}'),
    'She has a meeting.',
  );
  assert.equal(modelText('Assistant', '{"response":4}'), '4');
  assert.equal(modelText('Translate', '{"request":"Hindi","transcript":"नमस्ते"}'), 'नमस्ते');
  assert.equal(modelText('Semantic search', '{"response":4}'), '{"response":4}');
});
