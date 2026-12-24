let activeAccount;
export function selectAccount(id) {
  activeAccount = id;
  try {
    if (id) sessionStorage.setItem('mychat.account', id);
    else sessionStorage.removeItem('mychat.account');
  } catch {}
}
export function tabAccount() {
  try {
    return sessionStorage.getItem('mychat.account');
  } catch {
    return null;
  }
}
export async function api(url, data, retry = false) {
  if (window.preview) throw Error('Open the local server for this feature.');
  let r;
  try {
    r = await fetch('/' + url, {
      credentials: 'same-origin',
      method: data ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(activeAccount ? { 'X-MyChat-Account': activeAccount } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(
        url === 'ai' || url.startsWith('transcribe/') ? 95000 : url === 'login' ? 25000 : 15000,
      ),
    });
  } catch {
    if (retry) return api(url, data);
    throw Error(
      !navigator.onLine
        ? 'You are offline. Reconnect and retry.'
        : url === 'login'
          ? 'MyChat did not respond. Check that the server is running on localhost:3001 and retry.'
          : 'Connection lost. Please retry.',
    );
  }
  if (r.status === 401) window.dispatchEvent(new Event('expired'));
  if (!r.ok) {
    const detail = await r.json().catch(() => ({}));
    throw Object.assign(Error(detail.error || 'Request failed (' + r.status + '). Reload and retry.'), {
      status: r.status,
    });
  }
  return r.json();
}
export function upload(room, file, progress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/upload?' + new URLSearchParams({ room, name: file.name }));
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    if (activeAccount) x.setRequestHeader('X-MyChat-Account', activeAccount);
    x.upload.onprogress = (e) => progress(Math.round((e.loaded / e.total) * 100));
    x.responseType = 'json';
    x.timeout = 60000;
    x.ontimeout = x.onerror = () => reject(Error('Upload failed. Try again.'));
    x.onload = () =>
      x.status === 200 ? resolve(x.response) : reject(Error(x.response?.error || 'Upload failed'));
    x.send(file);
  });
}
export const media = (f) =>
  f.url || '/media/' + f._id + (activeAccount ? '?account=' + encodeURIComponent(activeAccount) : '');
export const uid = () => crypto.randomUUID();
export const label = (m) =>
  m?.deleted ? 'Message deleted' : m?.text || m?.file?.name || 'Start a conversation';
export function sandbox() {
  const me = { _id: 'me', name: 'Yuvraj Rathod', prefs: {}, blocked: [] };
  const people = [
    me,
    ...['Aanya Kapoor', 'Kabir Shah', 'Meera Joshi', 'Arjun Rao', 'Riya Sen', 'Neil Kumar'].map(
      (name, i) => ({ _id: String(i), name, seen: Date.now() - 3600000 }),
    ),
  ];
  const rooms = [],
    posts = [];
  const add = (m) => {
    posts.push(m);
    rooms.find((r) => r._id === m.room).last = m;
  };
  const now = Date.now();
  const seed = [
    ['0', 'Hey! How did the first build go?', 38],
    ['me', 'It’s ready. I just finished the mobile layout.', 34],
    ['0', 'Nice! Can I see the new chat screen?', 31],
    ['me', 'Of course. Try the theme switch in the sidebar too.', 28],
    ['0', 'Love the blue 💙 Are we still meeting at 4?', 5],
  ];
  for (let i = 0; i < 6; i++) {
    const room = 'r' + i,
      group = i === 1;
    rooms.push({
      _id: room,
      members: group ? ['me', '1', '2', '4'] : ['me', String(i)],
      group,
      title: group ? 'Design Studio' : '',
      read: { 0: now },
      received: {},
      unread: i === 1 ? 2 : i === 3 ? 1 : 0,
    });
    for (const [sender, text, minutes] of i
      ? [
          [
            String(i),
            [
              '',
              'The icons are ready for review.',
              'Coffee tomorrow? ☕',
              'I’ll send the notes tonight.',
              'Thanks for the feedback!',
              'See you on Monday.',
            ][i],
            i * 85,
          ],
        ]
      : seed)
      add({ _id: uid(), sender, text, room, at: now - minutes * 60000, reactions: {}, stars: [] });
  }
  function action(b) {
    const r = rooms.find((x) => x._id === b.room),
      m = posts.find((x) => x._id === b.id);
    if (b.op === 'create') {
      const old = rooms.find((x) => !b.title && !x.group && x.members.includes(b.members[0]));
      if (old) return old._id;
      const id = uid();
      rooms.push({
        _id: id,
        members: ['me', ...b.members],
        title: b.title,
        group: !!b.title,
        read: {},
        received: {},
        created: Date.now(),
      });
      return id;
    }
    if (b.op === 'profile') me.name = b.name;
    if (b.op === 'pref') {
      if (b.key === 'blocked') {
        r.disabled = b.value;
        const id = r.members.find((i) => i !== 'me');
        me.blocked = b.value ? [...me.blocked, id] : me.blocked.filter((x) => x !== id);
      } else (me.prefs[b.room] ??= {})[b.key] = b.value;
    }
    if (b.op === 'receipt' && b.read) r.unread = 0;
    if (b.op === 'edit') Object.assign(m, { text: b.text, edited: true });
    if (b.op === 'delete')
      Object.assign(m, { deleted: true, file: null, stars: [], text: '', reactions: {}, reply: null });
    if (b.op === 'star') m.stars = b.value ? ['me'] : [];
    if (b.op === 'react') m.reactions.me = b.emoji;
    if (['send', 'forward'].includes(b.op))
      add({
        _id: uid(),
        sender: 'me',
        text: m?.text ?? b.text,
        file: m?.file || b.attachment,
        room: b.room,
        reply: b.reply,
        at: Date.now(),
        reactions: {},
        stars: [],
        forwarded: !!m,
      });
  }
  return { state: { me, rooms, people }, posts, action };
}

// Some small models echo the prompt envelope instead of returning plain text.
export function modelText(mode, result) {
  if (mode === 'Semantic search') return result;
  const text = result.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '');
  if (!text.startsWith('{')) return result;
  try {
    const data = JSON.parse(text);
    const value =
      data.response ??
      data.answer ??
      data.translation ??
      data.reply ??
      data.summary ??
      (mode === 'Grammar' ? data.request : data.transcript);
    if (typeof value === 'number' || (typeof value === 'string' && value.trim())) return String(value);
  } catch {}
  return result;
}
