import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import preview from './preview.cjs';
const demo = preview(),
  test = readFileSync('tests/screens.html');
createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(req.url.startsWith('/demo?') ? demo : test);
}).listen(3919, '127.0.0.1', () => console.log('Open http://localhost:3919'));
