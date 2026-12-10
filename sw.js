const CACHE_NAME = 'nihongo-cache-v1'
const SCOPE_URL = self.registration.scope
const SCOPE_PATH = new URL(SCOPE_URL).pathname

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const shellResponse = await fetch(SCOPE_URL, { cache: 'reload' })
    if (!shellResponse.ok) {
      throw new Error(`Could not precache the app shell (HTTP ${shellResponse.status}).`)
    }

    const shellHtml = await shellResponse.clone().text()
    const urlsToCache = new Set([SCOPE_URL])
    const assetPattern = /(?:src|href)=["']([^"']+)["']/g

    for (const match of shellHtml.matchAll(assetPattern)) {
      const assetUrl = new URL(match[1], SCOPE_URL)
      if (assetUrl.origin === self.location.origin && assetUrl.pathname.startsWith(SCOPE_PATH)) {
        urlsToCache.add(assetUrl.href)
      }
    }

    const cache = await caches.open(CACHE_NAME)
    await cache.put(SCOPE_URL, shellResponse)
    for (const assetUrl of urlsToCache) {
      if (assetUrl === SCOPE_URL) continue
      const response = await fetch(assetUrl, { cache: 'reload' })
      if (!response.ok) {
        throw new Error(`Could not precache ${assetUrl} (HTTP ${response.status}).`)
      }
      await cache.put(assetUrl, response)
    }

    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys()
    await Promise.all(cacheNames
      .filter((name) => name.startsWith('nihongo-cache-') && name !== CACHE_NAME)
      .map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

async function fetchWithOfflineFallback(request) {
  const cache = await caches.open(CACHE_NAME)

  try {
    const response = await fetch(request)
    if (response.ok) {
      try {
        await cache.put(request, response.clone())
      } catch (error) {
        console.error('Could not cache an app resource for offline use.', error)
      }
      return response
    }

    return await cache.match(request) ?? response
  } catch (error) {
    const cachedResponse = await cache.match(request)
    if (cachedResponse) return cachedResponse
    if (request.mode === 'navigate') {
      const appShell = await cache.match(SCOPE_URL)
      if (appShell) return appShell
    }
    throw error
  }
}

self.addEventListener('fetch', (event) => {
  const requestUrl = new URL(event.request.url)
  if (
    event.request.method !== 'GET' ||
    requestUrl.origin !== self.location.origin ||
    !requestUrl.pathname.startsWith(SCOPE_PATH)
  ) {
    return
  }

  event.respondWith(fetchWithOfflineFallback(event.request))
})
