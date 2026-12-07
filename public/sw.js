// 极简离线缓存：本站 GET 请求走「网络优先」，断网时用缓存兜底。
// 云端 API 等跨域请求不做缓存，避免读到过期进度。
const CACHE = 'bama-helper-v1'

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  e.respondWith(
    (async () => {
      try {
        const res = await fetch(req)
        if (res && res.ok) {
          const cache = await caches.open(CACHE)
          cache.put(req, res.clone())
        }
        return res
      } catch {
        const cache = await caches.open(CACHE)
        const hit = await cache.match(req)
        if (hit) return hit
        const shell =
          (await cache.match(self.registration.scope)) || (await cache.match('./index.html'))
        if (shell) return shell
        return new Response('当前离线，请连网后重试', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        })
      }
    })()
  )
})
