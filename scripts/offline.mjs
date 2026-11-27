import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const files = (await readdir("dist", { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && entry.name !== "sw.js")
  .map(
    (entry) =>
      "./" + (entry.parentPath + "/" + entry.name).split("dist/").pop(),
  )
  .sort();
const hash = createHash("sha256");
for (const path of files)
  hash.update(path).update(await readFile("dist/" + path));
const version = hash.digest("hex").slice(0, 16);
await writeFile(
  "dist/sw.js",
  `
const prefix = 'worknote-' + self.registration.scope + '-';
const cacheName = prefix + '${version}';
const files = ${JSON.stringify(files)};
self.addEventListener('install', event => event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files))));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(names => Promise.all(
  names.filter(name => name.startsWith(prefix) && name !== cacheName).map(name => caches.delete(name))
)).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.registration.scope)) return;
  event.respondWith(caches.open(cacheName).then(async cache => {
    if (event.request.mode === 'navigate') return await cache.match('./index.html') || fetch(event.request);
    return await cache.match(event.request, {ignoreVary: true}) || fetch(event.request);
  }));
});
`,
);
