import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable, Writable } from 'node:stream';
import { createApp } from '../server/app.js';

test('Express routes with isolated session and message store', async (t) => {
  const posts = [],
    events = [];
  const room = { _id: 'a-b', members: ['a', 'b'], read: {}, received: {} };
  let user = 'a';
  const tables = {
    sessions: { findOne: async () => ({ user }) },
    people: { find: () => ({ toArray: async () => [{ _id: 'a' }, { _id: 'b' }] }) },
    rooms: {
      findOne: async (q) => (q._id === room._id ? room : null),
      updateOne: async (q, u) => events.push(u),
    },
    posts: {
      updateOne: async (q, u) => {
        if (!posts.find((p) => p.nonce === q.nonce && p.sender === q.sender)) posts.push(u.$setOnInsert);
        return { matchedCount: 1 };
      },
    },
  };
  const db = { collection: (name) => ({ createIndex: async () => {}, ...tables[name] }) };
  const { app, origin, io } = await createApp(db);
  t.after(() => io.close());
  function request(body, session = true) {
    return new Promise((resolve, reject) => {
      const data = Buffer.from(JSON.stringify(body));
      const req = Object.assign(Readable.from([data]), {
        method: 'POST',
        url: '/action',
        headers: {
          origin,
          'content-length': String(data.length),
          'content-type': 'application/json',
          cookie: session ? 'mychat=' + 'a'.repeat(64) : '',
        },
        connection: {},
      });
      const headers = {};
      const res = Object.assign(
        new Writable({
          write(c, e, cb) {
            cb();
          },
        }),
        {
          statusCode: 200,
          setHeader(k, v) {
            headers[k] = v;
          },
          getHeader(k) {
            return headers[k];
          },
          removeHeader(k) {
            delete headers[k];
          },
          end(b) {
            resolve([this.statusCode, JSON.parse(b.toString())]);
          },
        },
      );
      app.handle(req, res, reject);
    });
  }
  const send = { op: 'send', room: 'a-b', nonce: 'unique', text: 'Hello' };
  assert.equal((await request(send, false))[0], 401);
  assert.equal((await request({ ...send, text: ' ' }))[0], 400);
  assert.deepEqual(await request(send), [200, true]);
  await request(send);
  assert.equal(posts.length, 1);
  user = 'b';
  assert.equal((await request({ op: 'receipt', room: 'a-b', read: true, at: posts[0].at }))[0], 200);
  assert.equal(events[0].$max['read.b'], posts[0].at);
  user = 'c';
  assert.equal((await request(send))[0], 403);
});
