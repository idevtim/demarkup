// Run with node --test tests/extension.test.cjs using Playwright and its Chromium build.
// Only the temporary copy can target the test site. No network or system clipboard is used.
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'demarkup-test-'));
const ext = path.join(root, 'extension');
let browser, worker, page, popup, tabId;

before(async () => {
  fs.mkdirSync(ext);
  for (const dir of ['background', 'content', 'lib', 'icons', 'popup', 'options', 'fonts']) {
    fs.cpSync(path.resolve(__dirname, '..', dir), path.join(ext, dir), { recursive: true });
  }
  fs.writeFileSync(
    path.join(ext, 'clipboard.js'),
    `
    Object.defineProperty(navigator, 'clipboard', {value: {writeText: async text => {
      document.body.dataset.copied = text;
    }}});
  `
  );
  const manifest = require('../manifest.json');
  fs.writeFileSync(
    path.join(ext, 'manifest.json'),
    JSON.stringify({
      ...manifest,
      host_permissions: ['https://fixture.test/*']
    })
  );
  // Capture the registered handlers so we can simulate browser UI events in headless mode.
  const workerPath = path.join(ext, manifest.background.service_worker);
  fs.writeFileSync(
    workerPath,
    `
    for (const [name, event] of Object.entries({menu: chrome.contextMenus.onClicked, command: chrome.commands.onCommand})) {
      const add = event.addListener.bind(event);
      event.addListener = listener => { self[name] = listener; add(listener); };
    }
  ` + fs.readFileSync(workerPath, 'utf8')
  );
  browser = await chromium.launchPersistentContext(path.join(root, 'profile'), {
    channel: 'chromium',
    headless: true,
    offline: true,
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext]
  });
  worker = browser.serviceWorkers()[0] || (await browser.waitForEvent('serviceworker'));
  popup = await browser.newPage();
  await popup.goto('chrome-extension://' + new URL(worker.url()).host + '/popup/popup.html');
  page = await browser.newPage();
  await page.route('**/*', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Example</title><main></main>' })
  );
  await page.goto('https://fixture.test/docs/example?private=1');
  tabId = await worker.evaluate(
    async () => (await chrome.tabs.query({ url: 'https://fixture.test/*' }))[0].id
  );
  await worker.evaluate(
    (id) =>
      chrome.scripting.executeScript({
        target: { tabId: id },
        files: ['clipboard.js']
      }),
    tabId
  );
  await popup.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.copied = text;
        }
      }
    });
  });
});

beforeEach(async () => {
  await page.bringToFront();
  await worker.evaluate(() =>
    chrome.storage.sync.set({ includeLlmContext: false, linkStyle: 'inlined', includeMetadata: false })
  );
});

after(async () => {
  await browser?.close();
  fs.rmSync(root, { recursive: true, force: true });
});

async function fixture(html) {
  await page.evaluate((markup) => {
    document.body.innerHTML = markup;
    delete document.body.dataset.copied;
  }, html);
}

async function convert(html, settings = {}) {
  await fixture(html);
  return worker.evaluate(
    async ({ id, settings }) => {
      await chrome.storage.sync.set({
        includeLlmContext: false,
        linkStyle: 'inlined',
        includeMetadata: false,
        ...settings
      });
      return executeConversion(await chrome.tabs.get(id), { mode: 'main' });
    },
    { id: tabId, settings }
  );
}

test('keyboard shortcut and selection menu write the actual Markdown', async () => {
  await fixture('<main><h1>News</h1><p>Some <strong>text</strong></p></main>');
  await worker.evaluate(async (id) => self.command('convert-page', await chrome.tabs.get(id)), tabId);
  await page.waitForFunction(() => document.body.dataset.copied, null, { timeout: 1500 });
  assert.match(await page.getAttribute('body', 'data-copied'), /# News/);
  await page.evaluate(() => {
    delete document.body.dataset.copied;
    getSelection().selectAllChildren(document.querySelector('p'));
  });
  await worker.evaluate(
    async (id) => self.menu({ menuItemId: 'copy-selection-markdown' }, await chrome.tabs.get(id)),
    tabId
  );
  await page.waitForFunction(() => document.body.dataset.copied, null, { timeout: 1500 });
  assert.equal(await page.getAttribute('body', 'data-copied'), 'Some **text**');
});

test('picker preserves the clicked element and shows feedback outside the picker', async () => {
  await fixture('<h2>Selected heading</h2>');
  await worker.evaluate(async (id) => activatePicker(await chrome.tabs.get(id)), tabId);
  await page.locator('h2').click();
  assert.equal(await page.getAttribute('body', 'data-copied'), '## Selected heading');
  assert.equal(
    await page.locator('#__demarkup-toast').evaluate((el) => getComputedStyle(el).position),
    'fixed'
  );
});

test('main keeps short articles and their headings, even with a larger sidebar', async () => {
  const result = await convert(
    '<aside><div>' +
      'Navigation '.repeat(20) +
      '</div></aside><article><header><h1>Post</h1></header><p>Short text</p></article>'
  );
  assert.equal(result.markdown, '# Post\n\nShort text');
});

test('repeated section titles do not erase different examples', async () => {
  const result = await convert(
    '<main><h2>Examples</h2><p>First example</p><h2>Examples</h2><p>Second example</p></main>'
  );
  assert.match(result.markdown, /Second example/);
});

test('LLM mode preserves valid code, longer fences and list nesting', async () => {
  const code = '1\n2\n3\n\n\nhttps://example.test/\nLIVE\n```\n  indented';
  const result = await convert(
    '<main><pre><code class="language-md">' +
      code +
      '</code></pre><ul><li>Parent<ul><li>Child</li></ul></li></ul></main>',
    { includeLlmContext: true }
  );
  assert.ok(result.markdown.includes('````md\n' + code + '\n````'), result.markdown);
  assert.match(result.markdown, /\n +-[ ]+Child/);
});

test('reference links work with LLM mode and the document base URL', async () => {
  const result = await convert('<base href="/guide/"><main><p>Read <a href="start">this</a>.</p></main>', {
    includeLlmContext: true,
    linkStyle: 'referenced'
  });
  assert.match(result.markdown, /\[1\]: https:\/\/fixture.test\/guide\/start/);
});

test('debug logging is off on first install', async () => {
  const { demarkup_logs = [] } = await worker.evaluate(() => chrome.storage.local.get('demarkup_logs'));
  assert.equal(demarkup_logs.length, 0);
});

test('downloads reflect the current mode and page, not the previous copy', async () => {
  await worker.evaluate(() => chrome.storage.sync.set({ includeLlmContext: false }));
  await fixture('<main>Article</main><p>Extra content</p>');
  await popup.evaluate(() => {
    document.querySelector('#mode-main').click();
    document.querySelector('#copy-btn').click();
  });
  await popup.waitForFunction(() => window.copied, null, { timeout: 1500 });
  assert.equal(await popup.evaluate(() => window.copied), 'Article');
  await fixture('<main>Updated</main><p>Extra content</p>');
  const pending = popup.waitForEvent('download', { timeout: 2500 });
  await popup.evaluate(() => {
    document.querySelector('#mode-full').click();
    document.querySelector('#download-btn').click();
  });
  const file = await pending;
  assert.equal(fs.readFileSync(await file.path(), 'utf8'), 'Updated\n\nExtra content');
});

test('a rejected clipboard write leaves the popup ready to retry', async () => {
  await fixture('<main>Example</main>');
  await popup.evaluate(() => {
    navigator.clipboard.writeText = async () => {
      throw new Error('Denied');
    };
    document.querySelector('#copy-btn').click();
  });
  await popup.waitForFunction(() => !document.querySelector('#copy-btn').disabled, null, { timeout: 1500 });
  assert.match(await popup.locator('#error').innerText(), /copy|clipboard/i);
});

test('page menu can copy twice without including its previous toast', async () => {
  await fixture('<p>Only the page</p>');
  for (let i = 0; i < 2; i++) {
    await worker.evaluate(
      async (id) => self.menu({ menuItemId: 'copy-page-markdown' }, await chrome.tabs.get(id)),
      tabId
    );
    assert.equal(await page.getAttribute('body', 'data-copied'), 'Only the page');
  }
});

test('headings inside articles survive while site navigation and hidden items are excluded', async () => {
  const result = await convert(
    '<main><nav>Navigation</nav><article><header><h1>Article one</h1></header><p>Text</p><span hidden>Hidden</span></article><article><h1>Article two</h1></article></main>'
  );
  assert.equal(result.markdown, '# Article one\n\nText\n\n# Article two');
});

test('YAML titles round-trip quotes and backslashes with LLM mode on', async () => {
  const title = 'Notes on "C:\\tools"';
  await page.evaluate((text) => {
    document.title = text;
  }, title);
  const result = await convert('<main>Some text</main>', { includeMetadata: true, includeLlmContext: true });
  assert.equal(JSON.parse(result.markdown.split('\n')[1].slice(7)), title);
  assert.equal(result.markdown.split('Some text').length, 2);
});

test('hidden tab panels, numbered code rows and tables survive cleanup', async () => {
  const result = await convert(`<main><button id="label">Sample</button>
    <div role="tabpanel" hidden aria-labelledby="label"><pre><code><span data-line-number="1"><span class="gutter">1</span>print(42)</span></code></pre></div>
    <table><caption>Empty</caption></table>
    <table><tr><th>Color</th></tr><tr><td>Blue</td></tr></table></main>`);
  assert.match(result.markdown, /\*\*Sample\*\*/);
  assert.match(result.markdown, /\nprint\(42\)\n/);
  assert.match(result.markdown, /\| Color \|\n\| --- \|\n\| Blue \|/);
});

test('empty results are errors even with a metadata header', async () => {
  const result = await convert('<main><nav>Menu</nav></main>', { includeMetadata: true });
  assert.match(result.error, /No content/);
});

test('settings opt in to local debug logs without URLs or page text', async () => {
  const settings = await browser.newPage();
  await settings.goto(new URL('../options/options.html', popup.url()).href);
  assert.equal(await settings.isChecked('#debugEnabled'), false);
  await settings.locator('label:has(#debugEnabled)').click();
  await settings.waitForFunction(async () => (await chrome.storage.local.get('debugEnabled')).debugEnabled);
  await convert('<main>Private body</main>');
  await settings.waitForFunction(
    async () => (await chrome.storage.local.get('demarkup_logs')).demarkup_logs?.length,
    null,
    { timeout: 1500 }
  );
  const logs = await settings.evaluate(() => chrome.runtime.sendMessage({ action: 'exportLogs' }));
  assert.equal(logs.entryCount, 1);
  assert.equal(logs.entries[0].detail.words, 2);
  assert.doesNotMatch(JSON.stringify(logs), /fixture\.test|Private body|C:|private=1/);
  await settings.locator('label:has(#debugEnabled)').click();
  await settings.waitForFunction(async () => !(await chrome.storage.local.get('debugEnabled')).debugEnabled);
  await settings.evaluate(() => chrome.runtime.sendMessage({ action: 'clearLogs' }));
  await convert('<main>Another conversion</main>');
  assert.equal(
    (await settings.evaluate(() => chrome.runtime.sendMessage({ action: 'exportLogs' }))).entryCount,
    0
  );
  await settings.close();
});

test('ordinary links keep their query strings, including a url parameter', async () => {
  const result = await convert('<main><a href="/search?url=guide">Search</a></main>');
  assert.equal(result.markdown, '[Search](https://fixture.test/search?url=guide)');
});

test('picker keeps link destinations and Escape cancels a second pick', async () => {
  await fixture('<a href="/help">Help</a>');
  await worker.evaluate(async (id) => activatePicker(await chrome.tabs.get(id)), tabId);
  await page.locator('a').click();
  assert.equal(await page.getAttribute('body', 'data-copied'), '[Help](https://fixture.test/help)');
  await worker.evaluate(async (id) => activatePicker(await chrome.tabs.get(id)), tabId);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#__demarkup-overlay').count(), 0);
  assert.equal(await page.locator('#__demarkup-toast').innerText(), 'Picker cancelled');
});

test('no active tab produces a useful error', async () => {
  const result = await worker.evaluate(() => executeConversion(undefined, { mode: 'main' }));
  assert.equal(result.error, 'No active tab found.');
});
