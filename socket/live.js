import { Server } from 'socket.io';
export function live(http, origin, auth, getRoom, lastSeen) {
  const io = new Server(http, {
    allowRequest: (req, cb) => cb(null, !req.headers.origin || req.headers.origin === origin),
    maxHttpBufferSize: 60000,
  });
  const online = new Set();
  function notify(ids, kind = 'sync', data) {
    for (const id of ids) io.to(id).emit(kind, data);
  }
  io.use(async (s, next) => {
    try {
      const session = await auth(s.request);
      s.user = session.user;
      s.until = session.until;
      s.sid = session._id;
      next();
    } catch {
      next(Error('Sign in again'));
    }
  });
  io.on('connection', (s) => {
    const id = s.user;
    s.join(id);
    const timer = setTimeout(() => s.disconnect(true), Math.max(1, s.until - Date.now()));
    online.add(id);
    io.emit('presence', [...online]);
    s.on('relay', async ({ room, kind, payload } = {}) => {
      try {
        const r = await getRoom(room, id, true);
        if (
          !['typing', 'offer', 'answer', 'ice', 'end'].includes(kind) ||
          (r.group && kind !== 'typing')
        )
          return;
        notify(
          r.members.filter((i) => i !== id),
          'relay',
          { room, kind, payload, from: id },
        );
      } catch {}
    });
    s.on('disconnect', async () => {
      clearTimeout(timer);
      if (!io.sockets.adapter.rooms.has(id)) {
        online.delete(id);
        await lastSeen(id).catch(console.error);
        io.emit('presence', [...online]);
      }
    });
  });
  return {
    notify,
    io,
    logout: (sid) => {
      for (const s of io.sockets.sockets.values()) if (s.sid === sid) s.disconnect(true);
    },
  };
}
