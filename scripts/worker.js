// Build injects a content hash and a list of static entry dependencies.
// Never cache uploaded images, arbitrary requests, or development endpoints.
const release = __VERSION__;
const prefix = "glintfold-";
const version = prefix + release;

// Only activate a fully installed worker. The editor decides when to reload.
self.addEventListener("message", (event) => {
  if (event.data === "GET_RELEASE") event.source?.postMessage({ type: "RELEASE", release });
  if (event.data === "ACTIVATE") event.waitUntil(self.skipWaiting());
});
const shell = __SHELL__;
const routes = new Set(shell.filter((path) => path.endsWith("/")));
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(version)
      .then((cache) =>
        cache.addAll(
          shell
            .filter((path) => path !== "/")
            .map(
              (url) => new Request(url, { cache: url.startsWith("/assets/") ? "default" : "reload" }),
            ),
        ),
      ),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            (key) => (key.startsWith(prefix) || key.startsWith("plastic-textures-")) && key !== version,
          )
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || req.method !== "GET" || req.headers.has("range")) return;
  const path = url.pathname;
  if (req.mode === "navigate") {
    const page = path.replace(/index\.html$/, "").replace(/\/?$/, "/");
    if (!routes.has(page)) return;
    // Let the edge negotiate language and serve the current build. Never
    // put a personalized root response in the shared offline shell.
    event.respondWith(
      (async () => {
        let result;
        try {
          result = await fetch(req);
          if (result.status < 500) return result;
        } catch {
          /* offline */
        }
        const cache = await caches.open(version);
        const language =
          (navigator.languages || [navigator.language])
            .map((tag) => "/" + tag.toLowerCase().split("-")[0] + "/")
            .find((path) => routes.has(path)) || "/en/";
        return (await cache.match(page === "/" ? language : page)) ?? result ?? Response.error();
      })(),
    );
  } else if (
    !url.search &&
    (shell.includes(path) ||
      path === "/samples/poster.svg" ||
      /^\/samples\/(strawberries|seafood|magazine)\.webp$/.test(path))
  ) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(version);
        const found = await cache.match(path);
        if (found) return found;
        const result = await fetch(req);
        if (result.ok && !result.redirected && result.type === "basic") {
          try {
            await cache.put(path, result.clone());
          } catch {
            /* device is out of storage */
          }
        }
        return result;
      })(),
    );
  }
});
