(() => {
  const { settings } = BetterX
  const query = 'https://x.com/i/api/graphql/TzOG2twZEfhr9KmClvVVqA/AboutAccountQuery'
  const bearer = 'AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA'
  const storeKey = 'regions:countries'
  const attribute = 'data-better-x-region'
  const authorSelector = '[data-testid="User-Name"] a[href^="/"]'
  const limit = 1000
  const countries = new Map()
  const seen = new WeakSet()
  const observed = new WeakSet()
  const queue = new Set()
  let storing
  let running
  let frame = 0
  let timer

  const wanted = () => new Set(settings.regions.toLowerCase().split(',').map(name => name.trim()).filter(Boolean))

  function handle(tweet) {
    const anchor = tweet.querySelector(authorSelector)
    const name = anchor?.getAttribute('href')?.split('/').filter(Boolean)[0]
    return name && !/^(?:i|home|search|explore)$/.test(name) ? name : undefined
  }

  function mark(tweet) {
    const name = handle(tweet)
    const country = name && countries.get(name)
    if (!country || !wanted().has(country.toLowerCase())) {
      tweet.removeAttribute(attribute)
      return
    }
    tweet.setAttribute(attribute, '')
  }

  function markAll() {
    const enabled = wanted().size > 0
    for (const tweet of document.querySelectorAll('article')) {
      if (enabled) mark(tweet)
      else tweet.removeAttribute(attribute)
    }
    if (enabled) void request()
  }

  function remember(name, country) {
    countries.delete(name)
    countries.set(name, country)
    while (countries.size > limit) countries.delete(countries.keys().next().value)
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (storing) return
      storing = chrome.storage.local.set({ [storeKey]: Object.fromEntries(countries) }).finally(() => { storing = undefined })
    }, 800)
  }

  async function look(name) {
    queue.delete(name)
    const token = document.cookie.match(/(?:^|; )ct0=([^;]+)/)?.[1]
    const headers = {
      authorization: `Bearer ${bearer}`,
      'x-csrf-token': token ?? '',
      'x-twitter-auth-type': 'OAuth2Session',
      'x-twitter-active-user': 'yes',
    }
    try {
      const variables = encodeURIComponent(JSON.stringify({ screenName: name }))
      const response = await fetch(`${query}?variables=${variables}`, { headers, credentials: 'include' })
      if (!response.ok) return
      const data = await response.json()
      const country = data?.data?.user_result_by_screen_name?.result?.about_profile?.account_based_in
      remember(name, typeof country === 'string' ? country : '')
      for (const tweet of document.querySelectorAll('article')) {
        if (handle(tweet) === name) mark(tweet)
      }
    } catch {
      return
    }
  }

  async function request() {
    if (running || !wanted().size) return
    running = true
    try {
      for (const name of [...queue]) {
        if (!wanted().size) return
        queue.delete(name)
        await look(name)
        await new Promise(resolve => setTimeout(resolve, 300))
      }
    } finally {
      running = undefined
    }
  }

  function watch(tweet) {
    if (tweet.matches('[tabindex="-1"]')) return
    const name = handle(tweet)
    if (!name) return
    if (!countries.has(name) && wanted().size) queue.add(name)
    mark(tweet)
    if (observed.has(tweet)) return
    observed.add(tweet)
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        observer.disconnect()
        if (!countries.has(name) && wanted().size) queue.add(name)
        void request()
      }
    }, { rootMargin: '400px' })
    observer.observe(tweet)
  }

  function scan() {
    frame = 0
    if (!wanted().size) return
    for (const tweet of document.querySelectorAll('article')) {
      if (seen.has(tweet)) continue
      seen.add(tweet)
      watch(tweet)
    }
    void request()
  }

  function queueScan() {
    frame ||= requestAnimationFrame(scan)
  }

  chrome.storage.local.get(storeKey).then(saved => {
    for (const [name, country] of Object.entries(saved?.[storeKey] ?? {})) countries.set(name, country)
    markAll()
  }).catch(console.error)

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !Object.hasOwn(changes, 'regions')) return
    markAll()
  })

  new MutationObserver(queueScan).observe(document.documentElement, { childList: true, subtree: true })
  queueScan()
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', markAll)
})()
