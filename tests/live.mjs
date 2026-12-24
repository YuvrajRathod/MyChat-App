import { createApp } from '../server/app.js';
import { MongoClient } from '../server/node_modules/mongodb/lib/index.js';
import { io as connect } from '../client/node_modules/socket.io-client/build/esm/index.js';
import { randomBytes, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
const mongo = await MongoClient.connect('mongodb://127.0.0.1:27017', { serverSelectionTimeoutMS: 3000 });
const db = mongo.db('mychat_checks_' + randomUUID().replaceAll('-', ''));
let sockets = [],
  server;
try {
  const ids = ['101', '202', '303'];
  const sessions = ids.map((user) => ({
    _id: randomBytes(32).toString('hex'),
    user,
    until: new Date(Date.now() + 30 * 86400000),
  }));
  await db
    .collection('people')
    .insertMany(ids.map((_id) => ({ _id, name: 'Sample ' + _id, blocked: [], prefs: {} })));
  await db.collection('sessions').insertMany(sessions);
  const { io, http, origin } = await createApp(db);
  server = io;
  http.listen(0, '127.0.0.1');
  await once(http, 'listening');
  const base = 'http://127.0.0.1:' + http.address().port;
  const headers = (i) => ({ origin, cookie: 'mychat=' + sessions[i]._id });
  async function req(i, path, body) {
    const raw = Buffer.isBuffer(body);
    const r = await fetch(base + '/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { ...headers(i), 'content-type': raw ? 'application/octet-stream' : 'application/json' },
      body: raw ? body : JSON.stringify(body),
    });
    if (!r.ok) throw Error(path + ' ' + r.status + ' ' + (await r.text()));
    return path.startsWith('media/') ? Buffer.from(await r.arrayBuffer()) : r.json();
  }
  const action = (i, body) => req(i, 'action', body);
  for (let i = 0; i < 2; i++) {
    const s = connect(base, {
      transports: ['websocket'],
      extraHeaders: headers(i),
      reconnection: false,
    });
    sockets.push(s);
    await once(s, 'connect', { signal: AbortSignal.timeout(4000) });
  }
  const room = await action(0, { op: 'create', members: ['202'] });
  const event = (i, key) => once(sockets[i], key, { signal: AbortSignal.timeout(4000) });
  const synced = event(1, 'sync');
  await action(0, { op: 'send', room, text: 'Test message', nonce: randomUUID() });
  await synced;
  const state = await req(1, 'state');
  assert.equal(state.rooms[0].unread, 1);
  const [msg] = await req(1, 'history?room=' + room);
  assert.equal(msg.text, 'Test message');
  await action(1, { op: 'receipt', room, at: msg.at, read: true });
  assert.equal((await req(0, 'state')).rooms[0].read['202'], msg.at);
  console.log('PASS live Socket.IO sync, Mongo history, unread and read receipts');
  for (const kind of ['typing', 'offer', 'answer', 'ice', 'end']) {
    const i = kind === 'answer' ? 1 : 0;
    const relay = event(1 - i, 'relay');
    sockets[i].emit('relay', { room, kind, payload: { token: 'test' } });
    assert.equal((await relay)[0].kind, kind);
  }
  console.log('PASS typing and call signaling only');
  const bytes = await readFile('public/logo.png');
  const file = await req(0, 'upload?room=' + room + '&name=logo.png', bytes);
  await action(0, { op: 'send', room, file: file._id, nonce: randomUUID() });
  assert.deepEqual(await req(1, 'media/' + file._id), bytes);
  const group = await action(1, { op: 'create', members: ['101', '303'], title: 'Test group' });
  await action(1, { op: 'forward', room: group, id: msg._id, nonce: randomUUID() });
  assert.equal((await req(2, 'history?room=' + group))[0].text, msg.text);
  console.log('PASS file transfer, group forwarding');
  if (process.env.TEST_VOICE === '1') {
    for (const ext of ['webm', 'mp4']) {
      const bytes = await readFile('.local/speech-test.' + ext);
      const note = await req(0, 'upload?room=' + room + '&name=note.' + ext, bytes);
      await action(0, { op: 'send', room, file: note._id, nonce: randomUUID() });
      await assert.rejects(req(2, 'transcribe/' + note._id, {}), /403/);
      const text = await req(1, 'transcribe/' + note._id, {});
      assert.match(text, /fellow Americans/i);
      console.log('PASS authorized voice transcription', ext);
    }
  }
  const history = 'history?room=' + room;
  await assert.rejects(req(2, history), /403/);
  await assert.rejects(req(2, 'media/' + file._id), /403/);
  await assert.rejects(action(1, { op: 'edit', room, id: msg._id, text: 'Wrong user' }), /403/);
  await action(0, { op: 'edit', room, id: msg._id, text: 'Changed [test]' });
  assert.equal((await req(1, history + '&search=%5Btest%5D'))[0].edited, true);
  await action(1, { op: 'react', room, id: msg._id, emoji: '👍' });
  await action(1, { op: 'star', room, id: msg._id, value: true });
  assert.equal((await req(1, history + '&star=1'))[0].reactions['202'], '👍');
  assert.equal((await req(0, history + '&star=1')).length, 0);
  const reply = { op: 'send', room, reply: msg._id, text: 'Received', nonce: randomUUID() };
  await action(1, reply);
  await action(1, reply);
  assert.equal((await req(0, history)).filter((m) => m.text === 'Received').length, 1);
  for (const key of ['pinned', 'muted', 'archived']) {
    await action(1, { op: 'pref', room, key, value: true });
    assert.equal((await req(1, 'state')).me.prefs[room][key], true);
  }
  await action(1, { op: 'pref', room, key: 'blocked', value: true });
  for (const i of [0, 1]) assert.ok((await req(i, 'state')).rooms.find((r) => r._id === room).disabled);
  await assert.rejects(action(0, { op: 'send', room, text: 'Blocked', nonce: randomUUID() }), /403/);
  await action(1, { op: 'pref', room, key: 'blocked', value: false });
  await action(0, { op: 'delete', room, id: msg._id });
  assert.equal((await req(1, history))[0].deleted, true);
  assert.equal((await req(1, history + '&star=1')).length, 0);
  console.log(
    'PASS membership, edits, search, reactions, private stars, retry, preferences, blocking and deletion',
  );

  const jar = sessions
    .slice(0, 2)
    .map((s) => 'mychat_' + s.user + '=' + s._id)
    .join('; ');
  const accountRequest = (id, path, method = 'GET') =>
    fetch(base + '/' + path, { method, headers: { origin, cookie: jar, 'x-mychat-account': id } });
  const accounts = await (await accountRequest('101', 'accounts')).json();
  assert.deepEqual(accounts.map((a) => a.id).sort(), ['101', '202']);
  for (const id of ['101', '202'])
    assert.equal((await (await accountRequest(id, 'state')).json()).me._id, id);
  assert.equal((await accountRequest('303', 'state')).status, 401);
  const media = await fetch(base + '/media/' + file._id + '?account=202', { headers: { cookie: jar } });
  assert.equal(media.status, 200);
  const extra = connect(base, {
    forceNew: true,
    transports: ['websocket'],
    extraHeaders: { origin, cookie: jar },
    auth: { account: '202' },
    reconnection: false,
  });
  sockets.push(extra);
  await once(extra, 'connect', { signal: AbortSignal.timeout(4000) });
  const disconnected = once(extra, 'disconnect', { signal: AbortSignal.timeout(4000) });
  const loggedOut = await accountRequest('202', 'logout', 'POST');
  assert.match(loggedOut.headers.get('set-cookie'), /^mychat_202=/);
  await disconnected;
  assert.equal((await accountRequest('202', 'state')).status, 401);
  assert.equal((await accountRequest('101', 'state')).status, 200);
  assert.equal(sockets[0].connected, true);
  console.log(
    'PASS two accounts in one browser, media selection, socket isolation and independent logout',
  );
} finally {
  sockets.forEach((s) => s.close());
  if (server) await server.close();
  await db.dropDatabase();
  await mongo.close();
}
