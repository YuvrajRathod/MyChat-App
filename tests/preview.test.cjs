const { JSDOM } = require('../client/node_modules/jsdom');
const fs = require('node:fs'),
  assert = require('node:assert/strict'),
  test = require('node:test');
const wait = () => new Promise((r) => setTimeout(r, 45));
test('demo login, theme, compose, reply, edit, delete, preferences and groups', async () => {
  const dom = new JSDOM(fs.readFileSync('preview.html', 'utf8'), {
    url: 'http://localhost:3001/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(w) {
      Object.defineProperty(w, 'crypto', { value: require('node:crypto').webcrypto });
    },
  });
  const w = dom.window,
    d = w.document;
  const all = (q) => [...d.querySelectorAll(q)];
  const click = async (text) => {
    const el = all(d.querySelector('.modal') ? '.modal button' : 'button').find(
      (b) =>
        b.title === text ||
        b.querySelector('b')?.textContent === text ||
        b.textContent.trim().startsWith(text),
    );
    assert.ok(el, 'missing ' + text);
    el.click();
    await wait();
  };
  const fill = async (q, t) => {
    const el = d.querySelector(q);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, t);
    el.dispatchEvent(new w.Event('input', { bubbles: true }));
    await wait();
  };
  await wait();
  await click('Dark mode');
  assert.ok(d.querySelector('.dark'));
  await click('Try the interactive demo');
  await click('Aanya Kapoor');
  await wait();
  assert.equal(all('article').length, 5);
  await fill('textarea', 'Unsent text');
  await click('Design Studio');
  assert.equal(d.querySelector('textarea').value, '');
  assert.match(d.querySelector('nav').textContent, /Draft · Unsent text/);
  await click('Aanya Kapoor');
  assert.equal(d.querySelector('textarea').value, 'Unsent text');
  await fill('textarea', '  ');
  assert.ok(d.querySelector('[title="Send message"]').disabled);
  await fill('textarea', 'Test!');
  await click('Send message');
  await wait();
  assert.equal(all('article').length, 6);
  const options = async () => {
    all('article .icon').pop().click();
    await wait();
  };
  await options();
  await click('Edit');
  await fill('textarea', 'Changed');
  await click('Send message');
  await wait();
  assert.match(all('article').pop().textContent, /Changed/);
  await options();
  await click('Reply');
  await fill('textarea', 'My reply');
  await click('Send message');
  await wait();
  assert.match(d.querySelector('blockquote').textContent, /Changed/);
  await options();
  await click('Delete');
  await click('Delete for everyone');
  await wait();
  assert.match(all('article').pop().textContent, /Message deleted/);
  await click('Chat options');
  await click('Pin chat');
  await click('Back to chats');
  await click('New chat');
  await click('New group');
  await fill('.field', 'Sample team');
  const contacts = all('.modal .option');
  contacts[0].click();
  await wait();
  contacts[1].click();
  await wait();
  await click('Create group');
  assert.match(d.querySelector('.chat header').textContent, /Sample team/);
  await click('Emoji');
  await click('🔥');
  await click('Send message');
  await wait();
  assert.match(d.querySelector('article').textContent, /🔥/);
  await options();
  await click('Star');
  await click('Chat options');
  await click('Starred messages');
  await wait();
  assert.equal(all('article').length, 1);
  await click('Close search');
  await wait();
  await options();
  await click('Forward');
  await click('Aanya Kapoor');
  await wait();
  assert.match(all('article').pop().textContent, /Forwarded/);
  await click('Search messages');
  await fill('.strip input', 'coffee-no-match');
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(all('article').length, 0);
  await click('Close search');
  await click('Chat options');
  await click('Block contact');
  assert.equal(d.querySelector('.compose'), null);
  await click('Chat options');
  await click('Unblock contact');
  assert.ok(d.querySelector('.compose'));
  await click('Hide chats');
  assert.ok(d.querySelector('.shell.collapsed'));
  await click('Show chats');
  await click('Chat options');
  await click('Archive');
  await click('Archived');
  assert.equal(all('nav .contact').length, 1);
  await click('Settings');
  await click('Exit demo');
  assert.ok(d.querySelector('.login'));
  dom.window.close();
});
