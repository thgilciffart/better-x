const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { existsSync, readFileSync, readdirSync } = require('node:fs')
const { join } = require('node:path')
const { chromium } = require('playwright-core')

const root = join(__dirname, '..')
const dist = join(root, 'dist')

;(async () => {
  execFileSync(process.execPath, [join(root, 'scripts', 'build.mjs')], { stdio: 'pipe' })

  const source = JSON.parse(readFileSync(join(root, 'extension', 'manifest.json'), 'utf8'))
  const built = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8'))
  assert.equal(built.version, source.version, 'the build keeps the manifest version, ' + built.version + ' vs ' + source.version)
  for (const file of ['background.js', 'content.js', 'quiet.css', 'page.js', 'vendor/xeet/fonts/packs.json', 'icons/128.png']) {
    assert.ok(existsSync(join(dist, file)), 'the build carries ' + file)
  }
  assert.equal(existsSync(join(dist, '_metadata')), false, 'Chrome metadata is not copied into the build')
  const summary = JSON.parse(readFileSync(join(dist, 'build.json'), 'utf8'))
  assert.equal(summary.version, source.version, 'the build summary records the version')
  assert.ok(Array.isArray(summary.fonts), 'the summary lists the bundled font packs')
  assert.ok(readdirSync(dist).length > 10, 'the build is not empty')

  const browser = await chromium.launchPersistentContext('', { channel: 'chromium', viewport: { width: 900, height: 700 },
    args: ['--load-extension=' + dist, '--disable-extensions-except=' + dist] })
  try {
    const worker = browser.serviceWorkers()[0] || await browser.waitForEvent('serviceworker')
    assert.match(worker.url(), /background\.js$/, 'the built service worker registers, got ' + worker.url())
    await worker.evaluate(() => chrome.storage.local.set({ quiet: true, ads: true }))
    await browser.route('https://x.com/**', route => route.fulfill({ contentType: 'text/html', body: '<main role="main">ok</main>' }))
    const page = await browser.newPage()
    page.setDefaultTimeout(15000)
    await page.goto('https://x.com/home')
    await page.waitForFunction(() => document.documentElement.dataset.betterXQuiet === 'true')
    const state = await page.evaluate(() => ({
      ads: document.documentElement.dataset.betterXAds,
      sheets: document.adoptedStyleSheets.length,
    }))
    assert.equal(state.ads, 'true', 'the built content script applies settings')
    assert.ok(state.sheets > 0, 'the built quiet stylesheet loads')
    console.log('PASS: the build produces a loadable dist/ with the manifest version, no Chrome metadata, and working scripts')
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
