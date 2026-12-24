import 'dotenv/config';
const url = new URL(process.env.OLLAMA_URL || 'http://127.0.0.1:11434');
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
  throw Error('Run model setup directly on the configured host.');
}
const models = [process.env.CHAT_MODEL || 'llama3.2', process.env.EMBED_MODEL || 'nomic-embed-text'];
const response = await fetch(new URL('/api/tags', url));
if (!response.ok) throw Error('Start Ollama first');
const { models: installed } = await response.json();
for (const model of models) {
  if (installed.some((m) => m.name === model || m.name === model + ':latest')) {
    console.log('Installed', model);
    continue;
  }
  console.log('Downloading', model);
  const r = await fetch(new URL('/api/pull', url), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model }),
  });
  let buffer = '',
    last = '',
    done = false;
  for await (const part of r.body.pipeThrough(new TextDecoderStream())) {
    buffer += part;
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      const event = JSON.parse(line);
      if (event.error) throw Error(event.error);
      const status = event.total
        ? event.status + ' ' + Math.floor((100 * (event.completed || 0)) / event.total) + '%'
        : event.status;
      if (status !== last) console.log(status);
      last = status;
      done = event.status === 'success';
    }
  }
  if (!r.ok || !done) throw Error('Model download incomplete. Run npm run ai:setup again.');
}
