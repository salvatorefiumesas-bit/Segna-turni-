// Service worker: permette all'app di funzionare anche offline.
// Quando modifichi i file, cambia il numero di versione qui sotto.
const CACHE = 'turni-v23';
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
  './meteo.js',
  './ocr.js',
  './archivio.js',
  './admin.js',
  './notifiche.js',
  './copia.js'
];
const LIB_SUBITO = ['./lib/pdf.min.mjs', './lib/pdf.worker.min.mjs'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // 'reload': prende i file freschi dal sito, non quelli rimasti nella memoria del browser
    await cache.addAll(LOCAL.map(u => new Request(u, { cache: 'reload' })));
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

// l'app chiede quale versione è attiva (Impostazioni › Aggiorna l'app)
self.addEventListener('message', event => {
  if (event.data === 'versione' && event.source) event.source.postMessage({ versione: CACHE });
});

// --- Notifiche dal postino dei turni (Firebase): arriva solo il testo, la notifica la mostro io ---
self.addEventListener('push', event => {
  let p = {};
  try { p = event.data ? event.data.json() : {}; } catch (e) { p = { data: { testo: event.data ? event.data.text() : '' } }; }
  const d = Object.assign({}, p.data || {});
  const n = p.notification || {};
  const titolo = d.titolo || n.title || 'I miei turni';
  const testo = d.testo || n.body || '';
  const tag = d.tipo === 'promemoria' ? 'promemoria'
    : d.tipo === 'avviso' ? 'avviso-' + (d.id || '')
    : d.tipo === 'turni' ? 'turni-' + (d.mese || '') : 'turni-app';
  event.waitUntil(self.registration.showNotification(titolo, {
    body: testo, tag, data: d,
    icon: new URL('./icon-192.png', self.registration.scope).href,
    badge: new URL('./icon-192.png', self.registration.scope).href
  }));
});

// tocco sulla notifica: apro l'app (o la porto davanti) nella scheda giusta
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const d = event.notification.data || {};
  const dove = d.tipo === 'avviso' ? 'messaggi' : d.tipo === 'turni' && d.mese ? 'turni-' + d.mese : 'turni';
  event.waitUntil((async () => {
    const scope = self.registration.scope;
    const finestre = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = finestre.find(c => c.url.startsWith(scope));
    if (app) {
      app.postMessage({ apri: dove });
      try { return await app.focus(); } catch (e) { /* alcuni telefoni non lo permettono */ }
    }
    return self.clients.openWindow(new URL('./#' + dove, scope).href);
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

  // file dell'app: prima la versione del sito (così gli aggiornamenti arrivano subito),
  // la copia salvata solo senza internet o se il sito non risponde entro 4 secondi
  if (sameOrigin) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await Promise.race([
          fetch(req, { cache: 'no-cache' }),
          new Promise((_, rifiuta) => setTimeout(() => rifiuta(new Error('lento')), 4000))
        ]);
        if (res && res.ok) {
          const copia = res.clone();
          if (req.mode === 'navigate') {
            cache.put(new URL('./index.html', scope).href, copia.clone());
            cache.put(scope, copia);
          } else cache.put(req, copia);
          return res;
        }
        if (res && req.mode !== 'navigate') return res;
      } catch (e) { /* senza internet: uso la copia */ }
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;
      if (req.mode === 'navigate') return (await cache.match('./index.html')) || new Response('Offline', { status: 503 });
      return new Response('Offline', { status: 503 });
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req, { ignoreSearch: true });

    // jsPDF: usa subito la copia salvata (se c'è) e la aggiorna in background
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
