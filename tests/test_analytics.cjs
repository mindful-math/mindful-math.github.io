const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../coffee/analytics.js'), 'utf8');

async function run({id = 'G-TEST123', hostname = 'mindful-math.github.io', protocol = 'https:', failure = false} = {}) {
  const scripts = [];
  let fetches = 0;
  const context = {location: {hostname, protocol, origin: `${protocol}//${hostname}`},
    window: {}, document: {createElement: () => ({}), head: {appendChild: script => scripts.push(script)}},
    fetch: async () => { fetches++; if (failure) throw Error('offline'); return {ok: true, json: async () => ({measurement_id: id})}; }};
  await vm.runInNewContext(source, context);
  return {context, scripts, fetches};
}

test('production queues one canonical coffee pageview and loads its GA tag', async () => {
  const {context, scripts} = await run();
  const commands = context.window.dataLayer.map(args => [...args]);
  assert.equal(commands.length, 2);
  assert.deepEqual(commands[1].slice(0, 2), ['config', 'G-TEST123']);
  assert.equal(commands[1][2].page_location, 'https://mindful-math.github.io/coffee/');
  assert.equal(commands[1][2].page_title, 'Coffee prices');
  assert.equal(commands[1][2].allow_google_signals, false);
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].src, 'https://www.googletagmanager.com/gtag/js?id=G-TEST123');
});

test('blank or invalid IDs and unavailable configuration leave analytics disabled', async () => {
  for (const options of [{id: ''}, {id: 'bad-id'}, {failure: true}]) {
    const {context, scripts} = await run(options);
    assert.equal(scripts.length, 0);
    assert.equal(context.window.dataLayer, undefined);
  }
});

test('local and alternate-host previews never fetch analytics configuration', async () => {
  for (const options of [{hostname: 'localhost', protocol: 'http:'}, {hostname: 'preview.example'}, {protocol: 'http:'}]) {
    const {fetches, scripts} = await run(options);
    assert.equal(fetches, 0);
    assert.equal(scripts.length, 0);
  }
});
