// Notifiche sul telefono (Impostazioni › Notifiche).
// Il telefono si iscrive al "postino dei turni" (Cloudflare) con il suo indirizzo Firebase, il nome e i turni
// dei prossimi giorni. Il postino manda: turni nuovi, avvisi dell'amministratore, e alle 18 il turno di domani.
// Nessuna chiave qui: la configurazione Firebase del sito è pubblica per natura.

export const POSTINO = 'https://turni-postino.radar-guardiano.workers.dev';
const K = 'turni_notifiche_v1';
const FB = 'https://www.gstatic.com/firebasejs/12.7.0/';
const CONFIG = {
  apiKey: 'AIzaSyAvBF7G7wViAXAxVyHOpyvK7SDlLyZ48EA',
  authDomain: 'turni-manutenzione-app.firebaseapp.com',
  projectId: 'turni-manutenzione-app',
  messagingSenderId: '128155965476',
  appId: '1:128155965476:web:b1319e262ec8cfc1b9a0b1'
};
const SETTE_GIORNI = 7 * 86400000;

const T = () => window.Turni;
export function leggi() { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; } }
function salva(s) { try { localStorage.setItem(K, JSON.stringify(s)); } catch (e) {} aggiornaVoce(); }

const iPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installata = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
export const supportate = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function post(percorso, corpo) {
  const r = await fetch(POSTINO + percorso, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo || {}) });
  let j = {}; try { j = await r.json(); } catch (e) {}
  return Object.assign({ ok: r.ok }, j);
}

// indirizzo del telefono per le notifiche (Firebase Cloud Messaging), con il service worker dell'app
async function prendiToken() {
  const reg = await navigator.serviceWorker.ready;
  const [fa, fm] = await Promise.all([import(FB + 'firebase-app.js'), import(FB + 'firebase-messaging.js')]);
  if (!(await fm.isSupported())) throw new Error('non supportate');
  const app = fa.getApps()[0] || fa.initializeApp(CONFIG);
  return fm.getToken(fm.getMessaging(app), { serviceWorkerRegistration: reg });
}

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// turni segnati dei prossimi 45 giorni (solo i giorni con un turno: quelli vuoti li completa il foglio dell'amministratore)
function turniProssimi(nome) {
  const out = {}, oggi = new Date();
  oggi.setHours(12, 0, 0, 0);
  for (let i = 0; i < 45; i++) {
    const d = new Date(oggi); d.setDate(oggi.getDate() + i);
    const arr = T().turniDi(nome, d.getFullYear(), d.getMonth());
    const t = arr && arr[d.getDate() - 1];
    if (t) out[iso(d)] = t;
  }
  return out;
}
function orari() {
  try {
    const o = JSON.parse(localStorage.getItem('turni_meteo_orari'));
    const ok = x => Array.isArray(x) && x.length === 2 && x.every(h => typeof h === 'number' && h >= 0 && h <= 24 && (h * 2) % 1 === 0);
    return o && ok(o.M) && ok(o.N) ? { M: o.M, N: o.N } : null;
  } catch (e) { return null; }
}

// manda al postino nome e turni (dopo ogni modifica, all'apertura dell'app)
let inCorso = null;
export async function sincronizza() {
  const s = leggi();
  if (!s.attive || !s.nome) return;
  if (!supportate() || Notification.permission !== 'granted') {   // spente dalle impostazioni del telefono
    if (s.token) post('/togli', { token: s.token }).catch(() => {});
    salva({ attive: false });
    return;
  }
  if (navigator.onLine === false) return;
  if (inCorso) return inCorso;
  const lavoro = (async () => {
    try {
      if (!s.token || Date.now() - (s.quandoToken || 0) > SETTE_GIORNI) {
        const nuovo = await prendiToken();
        if (s.token && nuovo !== s.token) post('/togli', { token: s.token }).catch(() => {});
        s.token = nuovo; s.quandoToken = Date.now();
      }
      const r = await post('/iscrivi', { token: s.token, nome: s.nome, turni: turniProssimi(s.nome), orari: orari() });
      if (r.ok) s.inviato = Date.now();
      salva(s);
    } catch (e) { /* senza internet: riprovo alla prossima apertura */ }
  })();
  // "libero" solo a lavoro finito (anche se finisce subito)
  inCorso = lavoro;
  lavoro.finally(() => { if (inCorso === lavoro) inCorso = null; });
  return lavoro;
}

let attesa = 0;
export function avvia() {
  document.addEventListener('turni-salvati', () => { clearTimeout(attesa); attesa = setTimeout(sincronizza, 4000); });
  window.addEventListener('online', () => sincronizza());
  aggiornaVoce();
  return sincronizza();
}

export async function attiva(nome) {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, motivo: perm === 'denied' ? 'negato' : 'annullato' };
  const token = await prendiToken();
  salva({ attive: true, nome, token, quandoToken: Date.now() });
  const r = await post('/iscrivi', { token, nome, turni: turniProssimi(nome), orari: orari() });
  if (!r.ok) { salva({ attive: false }); return { ok: false, motivo: 'postino' }; }
  const s = leggi(); s.inviato = Date.now(); salva(s);
  const p = await post('/prova', { token }).catch(() => ({ ok: false }));
  // con le notifiche attive Chrome protegge la memoria dell'app: lo richiedo subito
  try { if (T().controllaMemoria) T().controllaMemoria(true); } catch (e) {}
  return { ok: true, prova: p.ok };
}

export async function disattiva() {
  const s = leggi();
  if (s.token) await post('/togli', { token: s.token }).catch(() => {});
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
  } catch (e) {}
  salva({ attive: false });
}

/* ---------- Impostazioni › Notifiche ---------- */
export function aggiornaVoce() {
  const el = document.getElementById('notifSotto');
  if (!el) return;
  const s = leggi();
  el.textContent = s.attive ? `Attive per ${s.nome} · turno di domani alle 18` : 'Spente: tocca per attivarle';
}

const nodo = (tag, cls, testo) => { const e = document.createElement(tag); if (cls) e.className = cls; if (testo != null) e.textContent = testo; return e; };
function finestra(titolo, righe, bottoni) {
  document.querySelectorAll('.velo-nome.notif').forEach(v => v.remove());
  const velo = nodo('div', 'velo-nome notif'), foglio = nodo('div', 'foglio');
  velo.append(foglio);
  foglio.append(nodo('h2', '', titolo));
  for (const r of righe) { const p = nodo('p', '', r); p.style.cssText = 'margin:0 0 8px;line-height:1.45'; foglio.append(p); }
  const b = nodo('div', 'bottoni');
  for (const [testo, cls, fa] of bottoni) {
    const x = nodo('button', 'btn ' + cls, testo);
    x.addEventListener('click', () => fa(x, velo));
    b.append(x);
  }
  foglio.append(b);
  velo.addEventListener('click', e => { if (e.target === velo) velo.remove(); });
  document.body.append(velo);
  return velo;
}
const chiudi = (x, velo) => velo.remove();

export function apri() {
  const s = leggi();
  const nome = T().stato().dipendente;
  if (iPhone() && !installata()) {
    return finestra('🔔 Notifiche su iPhone', [
      'Su iPhone le notifiche arrivano solo se l\'app è sulla schermata Home.',
      '1. In Safari tocca Condividi (il quadrato con la freccia in su).',
      '2. Tocca "Aggiungi alla schermata Home".',
      '3. Apri l\'app dall\'icona nuova e torna qui in Impostazioni › Notifiche.'
    ], [['Ho capito', 'btn-primary', chiudi]]);
  }
  if (!supportate()) {
    return finestra('🔔 Notifiche', ['Questo telefono (o questo browser) non può ricevere le notifiche dell\'app. Prova ad aprirla con Chrome, o ad aggiornare il telefono.'], [['Ok', 'btn-primary', chiudi]]);
  }
  if (s.attive) {
    const righe = [`Arrivano a questo telefono per ${s.nome}:`, '📅 quando arrivano i turni nuovi', '📢 quando l\'amministratore manda un avviso', '⏰ ogni sera alle 18 il tuo turno di domani'];
    const bottoni = [['Spegni', 'btn-ghost', async (x, velo) => { x.disabled = true; await disattiva(); velo.remove(); T().toast('🔕 Notifiche spente'); }]];
    if (nome && nome !== s.nome) {
      righe.push(`Ora nel calendario c'è ${nome}: se sei tu, tocca "Usa ${nome}".`);
      bottoni.push([`Usa ${nome}`, 'btn-ghost', async (x, velo) => { x.disabled = true; const n = leggi(); n.nome = nome; salva(n); await sincronizza(); velo.remove(); T().toast(`🔔 Notifiche per ${nome}`); }]);
    }
    bottoni.push(['Prova', 'btn-primary', async (x) => {
      x.disabled = true; x.textContent = 'Mando…';
      const p = await post('/prova', { token: leggi().token }).catch(() => ({ ok: false }));
      x.textContent = p.ok ? '✓ Mandata' : 'Non riuscita';
      if (!p.ok) T().toast(p.errore === 'aspetta qualche secondo' ? 'Aspetta qualche secondo e riprova' : 'Prova non riuscita: controlla internet');
      setTimeout(() => { x.disabled = false; x.textContent = 'Prova'; }, 20000);
    }]);
    return finestra('🔔 Notifiche attive', righe, bottoni);
  }
  if (Notification.permission === 'denied') {
    return finestra('🔕 Notifiche bloccate', [
      'Il telefono ha bloccato le notifiche di questa app.',
      'Sbloccale dalle impostazioni del telefono (Notifiche › I miei turni, oppure dal lucchetto vicino all\'indirizzo in Chrome), poi torna qui.'
    ], [['Ok', 'btn-primary', chiudi]]);
  }
  if (!nome) {
    return finestra('🔔 Notifiche', ['Prima scegli il tuo nome nella scheda Turni: così ti avviso del tuo turno.'], [['Ok', 'btn-primary', chiudi]]);
  }
  return finestra('🔔 Attivare le notifiche?', [
    `Ti avviso su questo telefono, anche con l'app chiusa, per ${nome}:`,
    '📅 quando arrivano i turni nuovi',
    '📢 quando l\'amministratore manda un avviso',
    '⏰ ogni sera alle 18 il tuo turno di domani',
    'Dopo "Attiva" il telefono ti chiede il permesso: tocca "Consenti".'
  ], [
    ['Non ora', 'btn-ghost', chiudi],
    ['Attiva', 'btn-primary', async (x, velo) => {
      x.disabled = true; x.textContent = 'Attendo…';
      let r;
      try { r = await attiva(nome); }
      catch (e) { console.error(e); r = { ok: false, motivo: /push service|non supportate|AbortError|NotSupported/i.test(String(e && (e.message || e.name))) ? 'servizio' : 'errore' }; }
      velo.remove();
      if (r.ok) T().toast(r.prova ? '🔔 Notifiche attive: ti ho mandato una prova' : '🔔 Notifiche attive');
      else if (r.motivo === 'negato') apri();
      else if (r.motivo === 'annullato') T().toast('Notifiche non attivate');
      else if (r.motivo === 'servizio') finestra('🔔 Notifiche', ['Questo browser non riesce a ricevere notifiche. Prova ad aprire l\'app con Chrome (su Android) o dall\'icona sulla schermata Home (su iPhone).'], [['Ok', 'btn-primary', chiudi]]);
      else T().toast('Non riesco ad attivarle: controlla internet e riprova');
    }]
  ]);
}
