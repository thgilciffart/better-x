const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')

const extension = process.env.BETTER_X_EXTENSION || require('node:path').join(__dirname, '..', 'extension')

const row = ({ label, value, trailing = false, colors = true, affiliate = '', image = false }) => `
<div role="tab" aria-selected="false" data-testid="pivot" style="padding-right:16px;padding-left:16px">
  <div class="row">
    <div class="icon">${image
      ? '<div class="badge"><img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" width="22" height="22"></div>'
      : '<svg viewBox="0 0 24 24"><path d="M0 0h24v24H0z"></path></svg>'}</div>
    <div class="column">
      <div dir="ltr"${colors ? ' style="color: rgb(231, 233, 234);"' : ''}>${label}${affiliate
        ? `<div class="entity"><div><a href="/${affiliate}" role="link"><span>@${affiliate}</span></a></div></div>`
        : ''}</div>
      <div dir="ltr"${colors ? ' style="color: rgb(113, 118, 123);"' : ''}>${value ? `<span>${value}</span>` : ''}</div>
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
<header role="banner"><nav><a href="/home"><div><div dir="ltr"><span>Home</span></div></div></a></nav></header>
<div id="about">
  ${row({ label: 'Date joined', value: 'October 2020' })}
  ${row({ label: 'Account based in', value: 'Australia', trailing: true })}
  ${row({ label: 'ID Verified', value: '' })}
  ${row({ label: 'An affiliate of ', value: '', affiliate: 'pangram', image: true })}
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
          hasValue: dirs[1].textContent.trim().length > 0,
          svgShown: [...pivot.querySelectorAll('svg')].some(svg => getComputedStyle(svg).display !== 'none'),
          iconShown: getComputedStyle(pivot.firstElementChild.firstElementChild).display !== 'none',
          background: getComputedStyle(pivot).backgroundColor,
          lowercased: getComputedStyle(dirs[0]).textTransform,
        }
      })
    })
    assert.equal(shape.length, 4)
    for (const pivot of shape) {
      assert.equal(pivot.columnDirection, 'row', 'the label and value sit in a row')
      assert.equal(pivot.svgShown, false, 'icons stay hidden')
      assert.equal(pivot.iconShown, false, 'the icon gutter is dropped, not left as an empty box')
      assert.equal(pivot.lowercased, 'lowercase', 'labels stay lowercase')
      assert.ok(pivot.rowHeight < 40, `rows stay compact, got ${pivot.rowHeight}px`)
      if (!pivot.hasValue) continue
      assert.equal(pivot.sameLine, true, `${pivot.label} and ${pivot.value} share a line`)
      assert.ok(pivot.rightAligned <= 1, `values sit flush right, off by ${pivot.rightAligned}px`)
    }
    const gap = await page.evaluate(() => {
      const pivots = [...document.querySelectorAll('[data-testid="pivot"]')].map(node => node.getBoundingClientRect())
      return Math.round(pivots[1].top - pivots[0].bottom)
    })
    assert.ok(gap < 16, `rows are grouped tightly, gap is ${gap}px`)
    assert.equal(shape[0].label.toLowerCase(), 'date joined', 'the label reads first, got ' + shape[0].label)
    assert.equal(shape[1].label.toLowerCase(), 'account based in', 'the second row keeps its label, got ' + shape[1].label)

    const empty = await page.evaluate(() => {
      const pivot = [...document.querySelectorAll('[data-testid="pivot"]')][2]
      const column = pivot.querySelector('div:has(> [dir])')
      const value = [...column.children].at(-1)
      const generated = getComputedStyle(value, '::after')
      return {
        text: value.textContent.trim(),
        content: generated.content,
        color: generated.color,
        right: Math.round(column.getBoundingClientRect().right - value.getBoundingClientRect().right),
      }
    })
    assert.equal(empty.text, '', 'the badge row ships an empty value')
    assert.equal(empty.content, '"true"', 'an empty value reads as true, got ' + empty.content)
    assert.ok(empty.right <= 1, 'the generated word sits flush right, off by ' + empty.right + 'px')

    const affiliate = await page.evaluate(() => {
      const column = [...document.querySelectorAll('[data-testid="pivot"]')][3].querySelector('div:has(> [dir])')
      const [label, value] = [...column.children]
      const link = value.querySelector('a')
      const style = getComputedStyle(value)
      return {
        label: label.innerText.trim(),
        inline: label.querySelector('div') ? getComputedStyle(label.querySelector('div')).display : 'absent',
        value: value.innerText.trim(),
        generated: getComputedStyle(value, '::after').content,
        href: link?.getAttribute('href'),
        linkColor: link ? getComputedStyle(link).color : undefined,
        color: style.color,
        right: Math.round(column.getBoundingClientRect().right - value.getBoundingClientRect().right),
      }
    })
    assert.equal(affiliate.label, 'an affiliate of', 'the handle leaves the label, got ' + affiliate.label)
    assert.equal(affiliate.inline, 'none', 'the label keeps only its words, got ' + affiliate.inline)
    assert.equal(affiliate.value, '@pangram', 'the handle reads as the value, got ' + affiliate.value)
    assert.equal(affiliate.generated, 'none', 'a linked row never invents true, got ' + affiliate.generated)
    assert.equal(affiliate.href, '/pangram', 'the value keeps the link, got ' + affiliate.href)
    assert.equal(affiliate.linkColor, affiliate.color, 'the handle reads like any other value, got ' + affiliate.linkColor)
    assert.ok(affiliate.right <= 1, 'the handle sits flush right, off by ' + affiliate.right + 'px')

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

    const navStyle = async () => {
      const link = page.locator('header[role="banner"] nav a').first()
      await link.hover()
      await page.waitForTimeout(300)
      return link.evaluate(node => {
        const style = getComputedStyle(node.querySelector('[dir]'))
        return {
          color: style.color,
          decoration: style.textDecorationColor,
          offset: style.textUnderlineOffset,
          thickness: style.textDecorationThickness,
        }
      })
    }
    const sidePanel = await navStyle()

    await rows.first().hover()
    await page.waitForTimeout(300)
    const aboutValue = await rows.first().evaluate(pivot => {
      const column = pivot.querySelector('div:has(> [dir])')
      const value = [...column.children][1]
      const style = getComputedStyle(value)
      return {
        color: style.color,
        decoration: style.textDecorationColor,
        offset: style.textUnderlineOffset,
        thickness: style.textDecorationThickness,
        padding: style.paddingBlock,
        margin: style.marginBlock,
        height: Math.round(value.getBoundingClientRect().height),
      }
    })
    assert.equal(aboutValue.padding, '6px', 'the value reserves room for the underline like the side panel, got ' + aboutValue.padding)
    assert.equal(aboutValue.margin, '-6px', 'and cancels it out of the row height, got ' + aboutValue.margin)
    const underline = ({ color, decoration, offset, thickness }) => ({ color, decoration, offset, thickness })
    assert.deepEqual(underline(aboutValue), sidePanel, 'the value hover matches the side panel: ' + JSON.stringify(aboutValue) + ' vs ' + JSON.stringify(sidePanel))

    const idleOffset = await rows.nth(1).evaluate(pivot => {
      const column = pivot.querySelector('div:has(> [dir])')
      const style = getComputedStyle([...column.children][1])
      return { offset: style.textUnderlineOffset, decoration: style.textDecorationColor }
    })
    assert.equal(idleOffset.offset, '7px', 'an idle value keeps the deeper offset so the underline slides in, got ' + idleOffset.offset)
    assert.equal(idleOffset.decoration, 'rgba(0, 0, 0, 0)', 'an idle value shows no underline')

    const tab = await page.evaluate(() => {
      const label = document.querySelector('[role="tablist"] [role="tab"] [dir]')
      return { display: getComputedStyle(label).display }
    })
    assert.equal(tab.display, 'block', 'the pivot row rules stay out of the tab bar, got ' + tab.display)

    const late = await page.evaluate(async () => {
      const about = document.getElementById('about')
      about.insertAdjacentHTML('beforeend', `
        <div role="tab" aria-selected="false" data-testid="pivot" style="padding-right:16px;padding-left:16px">
          <div class="row"><div class="icon"><svg viewBox="0 0 24 24"><path d="M0 0h24v24H0z"></path></svg></div>
          <div class="column">
            <div dir="ltr">An affiliate of <div class="entity"><div><a href="/xai" role="link"><span>@xai</span></a></div></div></div>
            <div dir="ltr"></div>
          </div></div>
        </div>`)
      await new Promise(resolve => setTimeout(resolve, 400))
      const column = [...document.querySelectorAll('[data-testid="pivot"]')].at(-1).querySelector('div:has(> [dir])')
      const [label, value] = [...column.children]
      return { label: label.innerText.trim(), value: value.innerText.trim(), href: value.querySelector('a')?.getAttribute('href') }
    })
    assert.equal(late.label, 'an affiliate of', 'a row mounted later keeps only its words, got ' + late.label)
    assert.equal(late.value, '@xai', 'a row mounted later still moves its handle, got ' + late.value)
    assert.equal(late.href, '/xai', 'and keeps the link, got ' + late.href)

    console.log('PASS: About rows read as one line, only the value underlines on hover, no wash appears, and an affiliate reads as its handle')
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
