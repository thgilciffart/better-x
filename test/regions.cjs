const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')

const extension = process.env.BETTER_X_EXTENSION || require('node:path').join(__dirname, '..', 'extension')

const tweet = (handle, text) => `
<div data-testid="cellInnerDiv">
  <article role="article" tabindex="0">
    <div data-testid="User-Name"><a href="/${handle}"><span>${handle}</span></a></div>
    <div data-testid="tweetText">${text}</div>
  </article>
</div>`

const fixture = `<!doctype html><meta charset="utf-8"><style>
  body{margin:0;background:#000;color:#e7e9ea;font:400 15px/20px system-ui,sans-serif}
  article{padding:12px}
</style>
<main role="main">
  ${tweet('alice', 'a post from india')}
  ${tweet('bob', 'a post from the states')}
  ${tweet('carol', 'a post from somewhere quiet')}
  ${tweet('alice', 'another post from india')}
</main>`

;(async () => {
  const browser = await chromium.launchPersistentContext('', { channel: 'chromium', viewport: { width: 900, height: 900 },
    args: ['--load-extension=' + extension, '--disable-extensions-except=' + extension] })
  try {
    const worker = browser.serviceWorkers()[0] || await browser.waitForEvent('serviceworker')
    await worker.evaluate(() => chrome.storage.local.set({ regions: 'India' }))
    await browser.route('https://x.com/**', route => route.fulfill({ contentType: 'text/html', body: fixture }))
    const asked = []
    await browser.route('**/AboutAccountQuery*', route => {
      const variables = JSON.parse(new URL(route.request().url()).searchParams.get('variables'))
      asked.push(variables.screenName)
      const countries = { alice: 'India', bob: 'United States', carol: undefined }
      const about = { account_based_in: countries[variables.screenName] }
      route.fulfill({ contentType: 'application/json', body: JSON.stringify({
        data: { user_result_by_screen_name: { result: { about_profile: about } } },
      }) })
    })
    const page = await browser.newPage()
    page.setDefaultTimeout(15000)
    await page.goto('https://x.com/home')
    const visible = () => page.evaluate(() => [...document.querySelectorAll('article')].map(article => ({
      handle: article.querySelector('[data-testid="User-Name"] a').getAttribute('href').slice(1),
      hidden: getComputedStyle(article.closest('[data-testid="cellInnerDiv"]')).display === 'none',
    })))

    const settle = async () => {
      const start = Date.now()
      while (Date.now() - start < 8000 && new Set(asked).size < 3) await new Promise(resolve => setTimeout(resolve, 100))
    }

    await page.waitForFunction(() => document.querySelectorAll('[data-better-x-region]').length === 2)
    await settle()
    const marked = await visible()
    assert.deepEqual(marked.filter(post => post.handle === 'alice').map(post => post.hidden), [true, true],
      'both posts from india are hidden, got ' + JSON.stringify(marked))
    assert.equal(marked.filter(post => post.handle === 'bob')[0].hidden, false, 'a post from the states stays')
    assert.equal(marked.filter(post => post.handle === 'carol')[0].hidden, false, 'a post with no region on record stays')
    assert.deepEqual([...new Set(asked)].sort(), ['alice', 'bob', 'carol'], 'each author is asked once, got ' + asked.join(','))
    assert.equal(asked.length, 3, 'a known author is never asked twice, got ' + asked.join(','))

    await page.evaluate(() => {
      const main = document.querySelector('main')
      main.insertAdjacentHTML('beforeend', '<div data-testid="cellInnerDiv"><article role="article" tabindex="0"><div data-testid="User-Name"><a href="/alice"><span>alice</span></a></div><div data-testid="tweetText">late</div></article></div>')
    })
    await page.waitForFunction(() => document.querySelectorAll('[data-better-x-region]').length === 3)
    assert.equal(asked.length, 3, 'the cached country covers a later post from the same author, got ' + asked.join(','))

    await worker.evaluate(() => chrome.storage.local.set({ regions: 'united states' }))
    await page.waitForFunction(() => [...document.querySelectorAll('article')].filter(a => getComputedStyle(a.closest('[data-testid="cellInnerDiv"]')).display !== 'none').length === 4)
    const swapped = await visible()
    assert.equal(swapped.filter(post => post.handle === 'alice').every(post => !post.hidden), true, 'clearing india brings those posts back')
    assert.equal(swapped.filter(post => post.handle === 'bob')[0].hidden, true, 'asking for the states hides that post')

    await worker.evaluate(() => chrome.storage.local.set({ regions: '' }))
    await page.waitForFunction(() => document.querySelectorAll('[data-better-x-region]').length === 0)
    assert.equal((await visible()).every(post => !post.hidden), true, 'an empty list hides nothing')

    const id = new URL(worker.url()).host
    const popup = await browser.newPage()
    await popup.goto(`chrome-extension://${id}/popup.html`)
    const field = popup.locator('input[name="regions"]')
    await field.fill('India,  canada!!')
    await field.dispatchEvent('change')
    await popup.waitForFunction(() => document.querySelector('input[name="regions"]').value === 'India, canada')
    assert.deepEqual(await worker.evaluate(() => chrome.storage.local.get('regions')), { regions: 'India, canada' },
      'the field saves a tidy comma separated list')

    console.log('PASS: posts are hidden by the author country, each author is asked once, the list is case-insensitive, and the popup saves it')
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
