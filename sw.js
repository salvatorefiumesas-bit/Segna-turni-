// Service worker: permette all'app di funzionare anche offline.
// Quando modifichi i file, cambia il numero di versione qui sotto.
const CACHE = 'turni-v8';
const LIBRERIE = 'turni-lib-1';        // lib/ (PDF.js, lettore scritte): non cambiano, restano tra un aggiornamento e l'altro
const CONDIVISI = 'turni-condivisi';   // PDF arrivato da "Condividi"
const JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
const LOCAL = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  './lettore.js',
  './importa.js',
  './temi.js',
  './ocr.js'
];
const LIB_SUBITO = ['./lib/pdf.min.mjs', './lib/pdf.worker.min.mjs'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(LOCAL);
    const lib = await caches.open(LIBRERIE);
    for (const u of LIB_SUBITO) { if (!(await lib.match(u))) { try { await lib.add(u); } catch (e) { /* al primo uso */ } } }
    try {
      const res = await fetch(JSPDF, { mode: 'no-cors' });
      await cache.put(JSPDF, res);
    } catch (e) { /* verrà salvata al primo uso online */ }
    self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE && k !== LIBRERIE && k !== CONDIVISI).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  const scope = self.registration.scope;

  // "Condividi › Turni" da WhatsApp: il telefono manda qui il PDF
  if (req.method === 'POST' && url.href.startsWith(scope) && url.pathname.endsWith('/condividi')) {
    event.respondWith((async () => {
      try {
        const form = await req.formData();
        const f = form.get('file') || [...form.values()].find(v => typeof v === 'object' && v && 'size' in v);
        if (f) {
          const c = await caches.open(CONDIVISI);
          await c.put(new URL('./_condiviso', scope).href, new Response(f, {
            headers: { 'Content-Type': f.type || 'application/pdf', 'X-Nome': encodeURIComponent(f.name || 'turni.pdf') }
          }));
        }
      } catch (e) { /* l'app dirà che il file non è arrivato */ }
      return Response.redirect(new URL('./?condiviso=1', scope).href, 303);
    })());
    return;
  }

  if (req.method !== 'GET') return;
  const sameOrigin = url.origin === self.location.origin;
  if (!sameOrigin && url.href !== JSPDF) return;

  // librerie: prima la copia salvata (non cambiano mai)
  if (sameOrigin && url.href.startsWith(new URL('./lib/', scope).href)) {
    event.respondWith((async () => {
      const lib = await caches.open(LIBRERIE);
      const c = await lib.match(req, { ignoreSearch: true });
      if (c) return c;
      const res = await fetch(req);
      if (res && res.ok) lib.put(req, res.clone());
      return res;
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req, { ignoreSearch: true });

    // Aggiorna in background e usa subito la copia salvata (se c'è)
    const network = fetch(req).then(res => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
      return res;
    }).catch(() => null);

    if (cached) { event.waitUntil(network); return cached; }
    const res = await network;
    if (res) return res;
    if (req.mode === 'navigate') return cache.match('./index.html');
    return new Response('Offline', { status: 503 });
  })());
});
