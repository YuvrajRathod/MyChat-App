const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('../client/node_modules/jsdom');
const fs = require('node:fs');
const js = fs.readFileSync('public/app.js', 'utf8');
async function open(t, url, account) {
  const hits = [];
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'http://localhost:3001/' + url,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const w = dom.window;
  t.after(() => w.close());
  if (account) w.sessionStorage.setItem('mychat.account', account);
  w.AbortSignal = AbortSignal;
  w.XMLHttpRequest = class {
    open() {}
    send() {}
    abort() {}
    setRequestHeader() {}
  };
  w.WebSocket = class {
    close() {}
  };
  w.fetch = async (path, opts) => {
    hits.push([path, opts.headers['X-MyChat-Account']]);
    if (path === '/config') return Response.json({ client: 'example-id', ice: [] });
    if (path === '/accounts')
      return Response.json([
        { id: '101', name: 'Sample One' },
        { id: '202', name: 'Sample Two' },
      ]);
    if (path === '/state')
      return Response.json({
        me: { _id: '202', name: 'Sample Two', blocked: [], prefs: {} },
        people: [],
        rooms: [],
      });
    throw Error('Unexpected request');
  };
  w.eval(js);
  await new Promise((resolve) => setTimeout(resolve, 110));
  return { doc: w.document, hits };
}
test('the account picker does not auto-open a conversation', async (t) => {
  const { doc, hits } = await open(t, '?accounts=1', '101');
  assert.equal(doc.querySelectorAll('.savedAccounts button').length, 2);
  assert.match(doc.body.textContent, /Switch account/);
  assert.ok(!hits.some(([path]) => path === '/state'));
});
test('a returning tab loads only its selected account', async (t) => {
  const { doc, hits } = await open(t, '', '202');
  assert.deepEqual(
    hits.filter(([path]) => path === '/state'),
    [['/state', '202']],
  );
  assert.match(doc.body.textContent, /Sample Two/);
  assert.doesNotMatch(doc.body.textContent, /Sample One/);
  doc.querySelector('[title="Settings"]').click();
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.match(doc.body.textContent, /Switch account/);
  assert.ok(doc.querySelector('a[target="_blank"][href="/?accounts=1"]'));
});
