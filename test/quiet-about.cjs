const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')

const extension = process.env.BETTER_X_EXTENSION || require('node:path').join(__dirname, '..', 'extension')

const row = ({ label, value, trailing = false, colors = true }) => `
<div role="tab" aria-selected="false" data-testid="pivot" style="padding-right:16px;padding-left:16px">
  <div class="row">
    <div class="icon"><svg viewBox="0 0 24 24"><path d="M0 0h24v24H0z"></path></svg></div>
    <div class="column">
      <div dir="ltr"${colors ? ' style="color: rgb(231, 233, 234);"' : ''}><span>${label}</span></div>
      <div dir="ltr"${colors ? ' style="color: rgb(113, 118, 123);"' : ''}><span>${value}</span></div>
    </div>
    ${trailing ? '<svg viewBox="0 0 24 24"><path d="M0 0h24v24H0z"></path></svg>' : ''}
  </div>
</div>`

const fixture = `<!doctype html><meta charset="utf-8"><style>
  body{margin:0;background:#000;color:#e7e9ea;font:400 15px/20px system-ui,sans-serif}
  .row{display:flex;align-items:center;gap:12px}
  .column{display:flex;flex-direction:column}
  .icon svg{width:20px;height:20px}
  [data-testid=pivot]{display:flex;flex-direction:column;padding:14px 16px;min-height:48px}
  #about{display:flex;flex-direction:column;gap:20px}
  [data-testid=pivot]:hover{background-color:rgba(255,255,255,.1)}
  [role=tablist]{display:flex}
</style>
<div id="about">
  ${row({ label: 'Date joined', value: 'October 2020' })}
  ${row({ label: 'Account based in', value: 'Australia', trailing: true })}
</div>
<div role="tablist"><div role="tab" aria-selected="true"><div><div dir="ltr"><span>For you</span></div></div></div></div>`

;(async () => {
  const browser = await chromium.launchPersistentContext('', { channel: 'chromium', viewport: { width: 900, height: 700 },
    args: ['--load-extension=' + extension, '--disable-extensions-except=' + extension] })
  try {
    const worker = browser.serviceWorkers()[0] || await browser.waitForEvent('serviceworker')
    await worker.evaluate(() => chrome.storage.local.set({ quiet: true }))
    await browser.route('https://x.com/**', route => route.fulfill({ contentType: 'text/html', body: fixture }))
    const page = await browser.newPage()
    page.setDefaultTimeout(15000)
    await page.goto('https://x.com/home')
    await page.waitForFunction(() => document.documentElement.dataset.betterXQuiet === 'true')

    const shape = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('[data-testid="pivot"]')]
      return rows.map(pivot => {
        const column = pivot.querySelector('div:has(> [dir])')
        const dirs = [...column.children]
        const boxes = dirs.map(node => node.getBoundingClientRect())
        const columnBox = column.getBoundingClientRect()
        return {
          columnDirection: getComputedStyle(column).flexDirection,
          sameLine: Math.abs(boxes[0].top - boxes[1].top) < 2,
          rightAligned: Math.round(columnBox.right - boxes[1].right),
          rowHeight: Math.round(pivot.getBoundingClientRect().height),
          label: dirs[0].textContent.trim(),
          value: dirs[1].textContent.trim(),
          svgShown: [...pivot.querySelectorAll('svg')].some(svg => getComputedStyle(svg).display !== 'none'),
          background: getComputedStyle(pivot).backgroundColor,
          lowercased: getComputedStyle(dirs[0]).textTransform,
        }
      })
    })
    assert.equal(shape.length, 2)
    for (const pivot of shape) {
      assert.equal(pivot.columnDirection, 'row', 'the label and value sit in a row')
      assert.equal(pivot.sameLine, true, `${pivot.label} and ${pivot.value} share a line`)
      assert.equal(pivot.svgShown, false, 'icons stay hidden')
      assert.equal(pivot.lowercased, 'lowercase', 'labels stay lowercase')
      assert.ok(pivot.rightAligned <= 1, `values sit flush right, off by ${pivot.rightAligned}px`)
      assert.ok(pivot.rowHeight < 40, `rows stay compact, got ${pivot.rowHeight}px`)
    }
    const gap = await page.evaluate(() => {
      const pivots = [...document.querySelectorAll('[data-testid="pivot"]')].map(node => node.getBoundingClientRect())
      return Math.round(pivots[1].top - pivots[0].bottom)
    })
    assert.ok(gap < 16, `rows are grouped tightly, gap is ${gap}px`)
    assert.equal(shape[0].label.toLowerCase(), 'date joined', 'the label reads first, got ' + shape[0].label)
    assert.equal(shape[1].label.toLowerCase(), 'account based in', 'the second row keeps its label, got ' + shape[1].label)

    const rows = page.locator('[data-testid="pivot"]')
    await rows.first().hover()
    await page.waitForTimeout(250)
    const hovered = await rows.first().evaluate(pivot => {
      const column = pivot.querySelector('div:has(> [dir])')
      const dirs = [...column.children]
      return {
        background: getComputedStyle(pivot).backgroundColor,
        label: getComputedStyle(dirs[0]).textDecorationColor,
        value: getComputedStyle(dirs[1]).textDecorationColor,
      }
    })
    assert.equal(hovered.background, 'rgba(0, 0, 0, 0)', 'no hover wash, got ' + hovered.background)
    assert.equal(hovered.value, 'rgb(29, 155, 240)', 'the value underlines in the accent, got ' + hovered.value)
    assert.equal(hovered.label, 'rgba(0, 0, 0, 0)', 'the label never underlines, got ' + hovered.label)

    const tab = await page.evaluate(() => {
      const label = document.querySelector('[role="tablist"] [role="tab"] [dir]')
      return { display: getComputedStyle(label).display }
    })
    assert.equal(tab.display, 'block', 'the pivot row rules stay out of the tab bar, got ' + tab.display)

    console.log('PASS: About rows read as one line, only the value underlines on hover, and no wash appears')
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
