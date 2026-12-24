import express from 'express';
import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { fileURLToPath } from 'node:url';
import { live } from '../socket/live.js';
import { clean, member, permitted, check, google, fileType } from './rules.js';
import { ai } from './ai.js';

export async function createApp(db) {
  const port = Number(process.env.PORT || 3001),
    origin = 'http://localhost:' + port;
  const client =
    process.env.GOOGLE_CLIENT_ID ||
    '751774424948-5d95v56ihat7b6d0c6npb9lmp3p4meku.apps.googleusercontent.com';
  const [users, rooms, messages, files, sessions] = [
    'people',
    'rooms',
    'posts',
    'uploads',
    'sessions',
  ].map((name) => db.collection(name));
  await Promise.all([
    rooms.createIndex({ members: 1 }),
    messages.createIndex({ 'file._id': 1 }, { sparse: true }),
    messages.createIndex({ room: 1, at: -1, _id: -1 }),
    messages.createIndex({ room: 1, _id: -1 }),
    messages.createIndex({ sender: 1, nonce: 1 }, { unique: true }),
    sessions.createIndex({ until: 1 }, { expireAfterSeconds: 0 }),
    files.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
  ]);
  const app = express(),
    http = createServer(app);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (req.path === '/login' || req.path === '/state') {
      const path = req.path;
      res.on('finish', () => console.info(new Date().toISOString(), path, res.statusCode));
    }
    next();
  });
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      'X-Frame-Options': req.path.startsWith('/media/') ? 'SAMEORIGIN' : 'DENY',
    });
    if (req.method !== 'GET' && req.headers.origin !== origin) return res.sendStatus(403);
    next();
  });
  app.use(express.static(fileURLToPath(new URL('../public/', import.meta.url))));
  app.use(express.json({ limit: '512kb' }));
  async function auth(req) {
    const sid = req.headers.cookie?.match(/(?:^|; *)mychat=([a-f0-9]{64})(?:;|$)/)?.[1];
    const found = sid && (await sessions.findOne({ _id: sid, until: { $gt: new Date() } }));
    check(found, 'Sign in again', 401);
    return found;
  }
  async function getRoom(room, id, write = false) {
    const r = member(await rooms.findOne({ _id: clean(room, 120) }), id);
    if (write && !r.group) permitted(r, await users.find({ _id: { $in: r.members } }).toArray());
    return r;
  }
  const { notify, io, logout } = live(http, origin, auth, getRoom, (id) =>
    users.updateOne({ _id: id }, { $set: { seen: Date.now() } }),
  );
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
  app.get('/config', (_, res) => res.json({ client, ice: JSON.parse(process.env.ICE_SERVERS || '[]') }));
  app.post(
    '/login',
    wrap(async (req, res) => {
      const { id, name, picture } = await google(req.body.token, client);
      await users.updateOne(
        { _id: id },
        { $set: { picture }, $setOnInsert: { name, blocked: [], prefs: {} } },
        { upsert: true },
      );
      const sid = randomBytes(32).toString('hex'),
        maxAge = 604800000;
      await sessions.insertOne({ _id: sid, user: id, until: new Date(Date.now() + maxAge) });
      res.cookie('mychat', sid, { httpOnly: true, sameSite: 'strict', maxAge }).json(true);
      io.emit('sync');
    }),
  );
  app.use((req, res, next) =>
    auth(req).then((s) => {
      req.session = s;
      req.user = s.user;
      next();
    }, next),
  );
  app.post(
    '/logout',
    wrap(async (req, res) => {
      await sessions.deleteOne({ _id: req.session._id });
      logout(req.session._id);
      res.clearCookie('mychat').json(true);
    }),
  );
  app.get(
    '/state',
    wrap(async ({ user: id }, res) => {
      const [people, me, list, blocking] = await Promise.all([
        users.find({}, { projection: { name: 1, picture: 1, seen: 1 } }).toArray(),
        users.findOne({ _id: id }),
        rooms.find({ members: id }).toArray(),
        users.find({ blocked: id }, { projection: { _id: 1 } }).toArray(),
      ]);
      const unavailable = new Set([...me.blocked, ...blocking.map((p) => p._id)]);
      await Promise.all(
        list.map(async (r) => {
          [r.last, r.unread] = await Promise.all([
            messages.findOne({ room: r._id }, { sort: { at: -1, _id: -1 } }),
            messages.countDocuments({
              room: r._id,
              sender: { $ne: id },
              at: { $gt: r.read?.[id] || 0 },
            }),
          ]);
          if (r.last) r.last.stars = r.last.stars?.includes(id) ? [id] : [];
          r.disabled = !r.group && r.members.some((member) => unavailable.has(member));
        }),
      );
      res.json({ me, people, rooms: list });
    }),
  );
  app.get(
    '/history',
    wrap(async ({ user, query: q }, res) => {
      const r = await getRoom(q.room, user);
      const filter = { room: r._id };
      if (q.before) filter._id = { $lt: new ObjectId(clean(q.before, 24)) };
      if (q.star === '1') filter.stars = user;
      if (q.search)
        filter.text = {
          $regex: clean(q.search, 120).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
          $options: 'i',
        };
      const rows = await messages.find(filter).sort({ _id: -1 }).limit(50).toArray();
      res.json(rows.reverse().map((m) => ({ ...m, stars: m.stars?.includes(user) ? [user] : [] })));
    }),
  );
  app.post(
    '/upload',
    express.raw({ type: 'application/octet-stream', limit: '10mb' }),
    wrap(async (req, res) => {
      const r = await getRoom(req.query.room, req.user, true);
      const b = req.body;
      check(Buffer.isBuffer(b) && b.length, 'Choose a file', 400);
      const f = {
        _id: randomUUID(),
        name: clean(req.query.name, 150),
        type: fileType(b),
        size: b.length,
      };
      await files.insertOne({
        ...f,
        room: r._id,
        owner: req.user,
        data: b,
        expires: new Date(Date.now() + 86400000),
      });
      res.json(f);
    }),
  );
  async function sharedAttachment(req) {
    const file = await files.findOne({ _id: req.params.id });
    check(file);
    await getRoom(file.room, req.user);
    check(await messages.findOne({ room: file.room, 'file._id': file._id, deleted: { $ne: true } }));
    return file;
  }
  app.get(
    '/media/:id',
    wrap(async (req, res) => {
      const file = await sharedAttachment(req);
      res.set({
        'Content-Type': file.type,
        'Content-Disposition': "inline; filename*=UTF-8''" + encodeURIComponent(file.name),
      });
      res.send(Buffer.from(file.data.buffer));
    }),
  );
  app.post(
    '/transcribe/:id',
    wrap(async (req, res) => {
      const f = await sharedAttachment(req);
      check(f.type.startsWith('audio/'));
      const form = new FormData();
      form.append('file', new Blob([Buffer.from(f.data.buffer)], { type: f.type }), f.name);
      form.append('response_format', 'json');
      try {
        const response = await fetch(process.env.WHISPER_URL || 'http://127.0.0.1:8080/inference', {
          method: 'POST',
          body: form,
          signal: AbortSignal.timeout(90000),
        });
        const result = await response.json();
        if (!response.ok || !result.text) throw Error();
        res.json(result.text);
      } catch {
        check(false, 'Start a local Whisper server with WebM/M4A conversion enabled.', 503);
      }
    }),
  );
  app.post(
    '/ai',
    wrap(async (req, res) => {
      try {
        res.json(await ai(req.body));
      } catch (e) {
        check(
          false,
          e.status ? e.message : 'Local AI offline. Start Ollama and install the configured model.',
          503,
        );
      }
    }),
  );
  app.post(
    '/action',
    wrap(async ({ user: id, body: b }, res) => {
      const { op } = b,
        now = Date.now();
      let result = true,
        targets = [id];
      if (op === 'profile') {
        await users.updateOne({ _id: id }, { $set: { name: clean(b.name, 50) } });
        io.emit('sync');
      } else if (op === 'create') {
        check(Array.isArray(b.members) && b.members.length <= 50);
        const members = [...new Set([id, ...b.members.map((i) => clean(i, 60))])].sort();
        check(
          members.length >= 2 &&
            (await users.countDocuments({ _id: { $in: members } })) === members.length,
          'Select contacts',
          400,
        );
        const group = members.length > 2 || !!b.title;
        const room = group ? randomUUID() : members.join('-');
        await rooms.updateOne(
          { _id: room },
          {
            $setOnInsert: {
              members,
              group,
              title: group ? clean(b.title, 60) : '',
              read: {},
              received: {},
              created: now,
            },
          },
          { upsert: true },
        );
        result = room;
        targets = members;
      } else {
        const r = await getRoom(
          b.room,
          id,
          ['send', 'edit', 'react', 'forward', 'receipt'].includes(op),
        );
        const room = r._id;
        targets = r.members;
        if (op === 'pref') {
          check(['pinned', 'muted', 'archived', 'blocked'].includes(b.key));
          if (b.key === 'blocked') {
            check(!r.group);
            await users.updateOne(
              { _id: id },
              { [b.value ? '$addToSet' : '$pull']: { blocked: r.members.find((i) => i !== id) } },
            );
          } else {
            targets = [id];
            await users.updateOne({ _id: id }, { $set: { ['prefs.' + room + '.' + b.key]: !!b.value } });
          }
        } else if (op === 'receipt') {
          const stamp = Math.min(now, Number(b.at));
          check(Number.isFinite(stamp));
          const marks = { ['received.' + id]: stamp };
          if (b.read) marks['read.' + id] = stamp;
          await rooms.updateOne({ _id: room }, { $max: marks });
        } else if (op === 'send' || op === 'forward') {
          let text = '',
            file = null,
            reply = null;
          if (op === 'forward') {
            const source = await messages.findOne({ _id: new ObjectId(b.id), deleted: { $ne: true } });
            check(source);
            await getRoom(source.room, id);
            text = source.text;
            if (source.file) {
              const original = await files.findOne({ _id: source.file._id });
              check(original);
              file = { ...source.file, _id: randomUUID() };
              await files.insertOne({ ...original, _id: file._id, owner: id, room });
            }
          } else {
            if (b.file) {
              const f = await files.findOne({ _id: clean(b.file, 50), owner: id, room });
              check(f, 'Upload first', 400);
              file = { _id: f._id, name: f.name, type: f.type, size: f.size };
              await files.updateOne({ _id: f._id }, { $unset: { expires: 1 } });
            }
            if (!file || b.text?.trim()) text = clean(b.text);
            if (b.reply) {
              const m = await messages.findOne({ _id: new ObjectId(b.reply), room });
              check(m);
              reply = m._id;
            }
          }
          const nonce = clean(b.nonce, 80);
          await messages.updateOne(
            { sender: id, nonce },
            {
              $setOnInsert: {
                room,
                sender: id,
                nonce,
                text,
                file,
                reply,
                at: now,
                forwarded: op === 'forward',
                stars: [],
                reactions: {},
              },
            },
            { upsert: true },
          );
        } else {
          const filter = { _id: new ObjectId(clean(b.id, 24)), room, deleted: { $ne: true } };
          let update;
          if (op === 'star') {
            update = { [b.value ? '$addToSet' : '$pull']: { stars: id } };
            targets = [id];
          }
          if (op === 'react')
            update = { $set: { ['reactions.' + id]: b.emoji ? clean(b.emoji, 12) : '' } };
          if (op === 'edit' || op === 'delete') {
            filter.sender = id;
            update = {
              $set:
                op === 'edit'
                  ? { text: clean(b.text), edited: true }
                  : { text: '', deleted: true, file: null, reactions: {}, stars: [], reply: null },
            };
          }
          check(update && (await messages.updateOne(filter, update)).matchedCount);
        }
      }
      notify(targets);
      res.json(result);
    }),
  );
  app.use((e, req, res, next) =>
    res.status(e.status || 400).json({
      error:
        e.status === 413
          ? 'File exceeds 10 MB'
          : e.status
            ? e.message
            : 'Request failed. Please try again.',
    }),
  );
  return { app, http, io, port, origin };
}
