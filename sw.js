// 항상 최신 내용을 먼저 받고, 인터넷이 안 될 때만 저장해 둔 것을 보여 준다
const PREFIX = "class23-";
const CACHE = PREFIX + "v1";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", event => {
  // 같은 주소(github.io)를 쓰는 다른 사이트의 캐시는 건드리지 않는다
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  const cacheable = url.origin === self.location.origin || url.hostname === "cdn.jsdelivr.net";
  if (request.method !== "GET" || !cacheable) return;

  // 브라우저 HTTP 캐시(깃허브 10분)에 묶여 옛 js를 받지 않도록 매번 서버에 확인한다
  const fresh = request.mode === "navigate" ? request : new Request(request, { cache: "no-cache" });
  event.respondWith(
    fetch(fresh)
      .then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => (await caches.match(request, { ignoreSearch: url.origin === self.location.origin })) || Response.error())
  );
});
