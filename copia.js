// "Copia su internet" (Impostazioni › Dati): i turni del collega salvati anche su Firebase, protetti dal suo codice.
// Se il telefono si svuota (o lo cambia), con nome + codice li riprende.
// Ognuno vede solo la sua copia (regole del database: copie/{uid}). Nessun segreto qui: l'apiKey di Firebase è pubblica.

const PRJ = 'turni-manutenzione-app';
const CHIAVE = 'AIzaSyAvBF7G7wViAXAxVyHOpyvK7SDlLyZ48EA';
const DB = `https://firestore.googleapis.com/v1/projects/${PRJ}/databases/(default)/documents`;
const AUTH = 'https://identitytoolkit.googleapis.com/v1/accounts';
const K = 'turni_copia_v1';
const TURNI_OK = ['', 'M', 'N', 'F', 'R', '104', 'FE'];

const T = () => window.Turni;
export function leggi() { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; } }
function salva(s) { try { localStorage.setItem(K, JSON.stringify(s)); } catch (e) {} aggiornaVoce(); }

export const slug = nome => String(nome).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'collega';
export const emailDi = nome => `${slug(nome)}@colleghi.turni-manutenzione.example`;

/* ---------- Firebase (richieste dirette) ---------- */
async function chiama(url, opzioni) {
  let r;
  try { r = await fetch(url, opzioni); } catch (e) { throw Object.assign(new Error('rete'), { stato: 0 }); }
  let d = null; try { d = await r.json(); } catch (e) {}
  if (!r.ok) throw Object.assign(new Error((d && d.error && (d.error.message || d.error.status)) || String(r.status)), { stato: r.status });
  return d || {};
}
const json = c => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) });

export function frase(e) {
  const c = String((e && e.message) || e || '');
  if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD/.test(c)) return 'Nome o codice sbagliato (oppure per questo nome non c\'è una copia).';
  if (/EMAIL_NOT_FOUND/.test(c)) return 'Per questo nome non c\'è una copia su internet.';
  if (/TOO_MANY_ATTEMPTS/.test(c)) return 'Troppi tentativi: riprova tra qualche minuto.';
  if (/WEAK_PASSWORD/.test(c)) return 'Il codice deve avere almeno 6 cifre.';
  if (/rete/.test(c)) return 'Serve internet: controlla la connessione.';
  return 'Qualcosa non ha funzionato (' + c.split(':')[0].trim() + '). Riprova.';
}

let biglietto = null; // { token, scade } solo in memoria
function nuovaSessione(r, nome) {
  biglietto = { token: r.idToken || r.id_token, scade: Date.now() + (+(r.expiresIn || r.expires_in || 3600) - 120) * 1000 };
  const s = leggi();
  return Object.assign(s, { attiva: true, nome, uid: r.localId || r.user_id, rinnovo: r.refreshToken || r.refresh_token });
}
async function token() {
  if (biglietto && Date.now() < biglietto.scade) return biglietto.token;
  const s = leggi();
  if (!s.rinnovo) throw new Error('PERMISSION_DENIED');
  const r = await chiama(`https://securetoken.googleapis.com/v1/token?key=${CHIAVE}`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(s.rinnovo)
  });
  biglietto = { token: r.id_token, scade: Date.now() + (+(r.expires_in || 3600) - 120) * 1000 };
  if (r.refresh_token && r.refresh_token !== s.rinnovo) { s.rinnovo = r.refresh_token; salva(s); }
  return biglietto.token;
}
const entra = (nome, codice) => chiama(`${AUTH}:signInWithPassword?key=${CHIAVE}`, json({ email: emailDi(nome), password: codice, returnSecureToken: true }));
const crea = (nome, codice) => chiama(`${AUTH}:signUp?key=${CHIAVE}`, json({ email: emailDi(nome), password: codice, returnSecureToken: true }));

async function leggiCopia(uid) {
  try {
    const d = await chiama(`${DB}/copie/${uid}`, { headers: { Authorization: 'Bearer ' + await token() }, cache: 'no-store' });
    let mesi = {};
    try { mesi = JSON.parse(d.fields.dati.stringValue) || {}; } catch (e) { mesi = {}; }
    return { mesi, quando: d.fields.ts && d.fields.ts.timestampValue };
  } catch (e) {
    if (e.stato === 404) return null;
    throw e;
  }
}

/* ---------- salvataggio automatico ---------- */
// solo i mesi del proprio nome, con almeno un turno
function mieiMesi(nome) { return T().tuttiDi(nome); }

let inCorso = null;
export async function sincronizza(forza) {
  const s = leggi();
  if (!s.attiva || !s.uid) return;
  if (navigator.onLine === false) return;
  if (inCorso) return inCorso;
  const lavoro = (async () => {
    try {
      const dati = JSON.stringify(mieiMesi(s.nome));
      if (!forza && dati === s.ultimo) return;              // niente di nuovo
      const corpo = { fields: { nome: { stringValue: s.nome }, dati: { stringValue: dati }, ts: { timestampValue: new Date().toISOString() } } };
      await chiama(`${DB}/copie/${s.uid}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await token() }, body: JSON.stringify(corpo) });
      const n = leggi(); n.ultimo = dati; n.salvata = Date.now(); n.problema = false; salva(n);
    } catch (e) {
      if (e.stato === 400 || e.stato === 401 || e.stato === 403 || /PERMISSION_DENIED|TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_NOT_FOUND/.test(e.message)) {
        const n = leggi(); n.problema = true; salva(n);    // va ricollegata con il codice
      }
    }
  })();
  // "libero" solo dopo che il lavoro è finito (anche quando finisce subito perché non c'è niente di nuovo)
  inCorso = lavoro;
  lavoro.finally(() => { if (inCorso === lavoro) inCorso = null; });
  return lavoro;
}

let attesa = 0, inAscolto = false;
function ascolta() {
  if (inAscolto) return;
  inAscolto = true;
  document.addEventListener('turni-salvati', () => { clearTimeout(attesa); attesa = setTimeout(() => sincronizza(), 5000); });
  window.addEventListener('online', () => sincronizza());
}
export function avvia() {
  ascolta();
  aggiornaVoce();
  return sincronizza();
}

/* ---------- unione copia → telefono ---------- */
const pulito = arr => Array.isArray(arr) ? arr.map(t => TURNI_OK.includes(t) ? t : '') : null;
export async function unisci(nome, mesi) {
  const nuovi = {}, diversi = [];
  for (const [ym, arr] of Object.entries(mesi || {})) {
    if (!/^\d{4}\|\d{1,2}$/.test(ym)) continue;
    const c = pulito(arr);
    if (!c || !c.some(Boolean)) continue;
    const [y, m] = ym.split('|').map(Number);
    const qui = T().turniDi(nome, y, m - 1);
    if (!qui || !qui.some(Boolean)) nuovi[ym] = c;           // sul telefono non c'è: lo riprendo
    else if (JSON.stringify(qui) !== JSON.stringify(c)) diversi.push(ym);
  }
  if (diversi.length) {
    const nomi = diversi.map(ym => { const [y, m] = ym.split('|'); return `${T().MONTHS[m - 1]} ${y}`; }).join(', ');
    const usa = await T().chiedi({
      titolo: '☁️ Turni diversi', testo: `Questi mesi sul telefono sono diversi dalla copia su internet: ${nomi}.\nQuali tengo?`,
      no: 'Quelli del telefono', si: 'Quelli della copia'
    });
    if (usa) diversi.forEach(ym => { nuovi[ym] = pulito(mesi[ym]); });
  }
  if (Object.keys(nuovi).length) T().mettiMesi(nome, nuovi);
  return Object.keys(nuovi).length;
}

/* ---------- azioni ---------- */
export async function attiva(nome, codice) {
  let r;
  try { r = await crea(nome, codice); }
  catch (e) { if (/EMAIL_EXISTS/.test(e.message)) return { ok: false, esiste: true }; throw e; }
  salva(nuovaSessione(r, nome));
  ascolta();                                     // da ora ogni modifica si salva anche su internet
  T().scegliNome && T().scegliNome(nome);
  await sincronizza(true);
  return { ok: true, salvata: !!leggi().salvata };
}

export async function recupera(nome, codice) {
  const r = await entra(nome, codice);
  salva(nuovaSessione(r, nome));
  ascolta();
  T().scegliNome && T().scegliNome(nome);
  const c = await leggiCopia(leggi().uid);
  const presi = c ? await unisci(nome, c.mesi) : 0;
  await sincronizza(true);
  return { ok: true, presi, copia: !!c };
}

export function spegni() { biglietto = null; salva({ attiva: false }); }

/* ---------- Impostazioni › Copia su internet ---------- */
const ora = t => new Date(t).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export function aggiornaVoce() {
  const el = document.getElementById('copiaSotto');
  if (!el) return;
  const s = leggi();
  el.textContent = !s.attiva ? 'Spenta: i turni sono solo su questo telefono'
    : s.problema ? `⚠️ ${s.nome}: tocca per rimettere il codice`
    : `Attiva per ${s.nome}` + (s.salvata ? ` · salvata il ${ora(s.salvata)}` : '');
}

const nodo = (tag, cls, testo) => { const e = document.createElement(tag); if (cls) e.className = cls; if (testo != null) e.textContent = testo; return e; };
function finestra(titolo, righe, bottoni, campi) {
  document.querySelectorAll('.velo-copia').forEach(v => v.remove());
  const velo = nodo('div', 'velo-nome velo-chiedi velo-copia'), foglio = nodo('div', 'foglio');
  velo.append(foglio);
  foglio.append(nodo('h2', '', titolo));
  for (const r of righe) foglio.append(nodo('p', '', r));
  (campi || []).forEach(c => foglio.append(c));
  const errore = nodo('p', ''); errore.style.cssText = 'color:var(--f-fg);font-weight:700;margin:6px 0 0'; errore.hidden = true;
  foglio.append(errore);
  const b = nodo('div', 'bottoni');
  const chiudi = () => velo.remove();
  for (const [testo, cls, fa] of bottoni) {
    const x = nodo('button', 'btn ' + cls, testo);
    x.addEventListener('click', () => fa({ x, velo, chiudi, errore: m => { errore.textContent = m; errore.hidden = !m; } }));
    b.append(x);
  }
  foglio.append(b);
  velo.addEventListener('click', e => { if (e.target === velo) chiudi(); });
  document.body.append(velo);
  return velo;
}
function sceltaNome() {
  const sel = nodo('select', 'campo');
  const attuale = T().stato().dipendente;
  sel.append(new Option('— il tuo nome —', ''));
  T().dipendenti.forEach(n => sel.append(new Option(n, n, false, n === attuale)));
  return sel;
}
function campoCodice(segnaposto) {
  const i = nodo('input', 'campo');
  i.type = 'password'; i.inputMode = 'numeric'; i.autocomplete = 'off'; i.placeholder = segnaposto;
  return i;
}
// mentre aspetto Firebase il bottone dice "Attendo…"
async function conAttesa(x, testo, lavoro) {
  x.disabled = true; const prima = x.textContent; x.textContent = testo;
  try { return await lavoro(); } finally { x.disabled = false; x.textContent = prima; }
}

export function apri() {
  const s = leggi();
  if (s.attiva && !s.problema) {
    return finestra('☁️ Copia su internet attiva', [
      `I turni di ${s.nome} si salvano anche su internet a ogni modifica.`,
      s.salvata ? `Ultimo salvataggio: ${ora(s.salvata)}.` : 'Non ancora salvata: serve internet.',
      'Se il telefono si svuota o lo cambi: Impostazioni › Copia su internet › "Recupera i miei turni", con il tuo nome e il tuo codice.'
    ], [
      ['Spegni', 'btn-ghost', ({ chiudi }) => { spegni(); chiudi(); T().toast('Copia su internet spenta (quella salvata resta)'); }],
      ['Salva ora', 'btn-primary', async ({ x, errore }) => {
        await conAttesa(x, 'Salvo…', () => sincronizza(true));
        const n = leggi();
        if (n.problema) errore('Non riesco a salvarla: rimetti il codice.');
        else if (n.salvata) { errore(''); x.textContent = '✓ Salvata'; aggiornaVoce(); }
        else errore('Serve internet: controlla la connessione.');
      }]
    ]);
  }
  if (s.attiva && s.problema) return apriRecupera(s.nome, 'La copia ha bisogno del tuo codice per continuare a salvarsi.');
  return finestra('☁️ Copia su internet', [
    'Salva i tuoi turni anche su internet, protetti da un tuo codice personale.',
    'Se il telefono cancella i dati o lo cambi, li riprendi con il tuo nome e il codice.',
    'Ognuno vede solo la sua copia.'
  ], [
    ['Recupera i miei turni', 'btn-ghost', () => apriRecupera()],
    ['Attiva', 'btn-primary', () => apriAttiva()]
  ]);
}

export function apriAttiva() {
  const nome = sceltaNome(), c1 = campoCodice('Scegli un codice (almeno 6 cifre)'), c2 = campoCodice('Riscrivi il codice');
  finestra('☁️ Attiva la copia', [
    'Scegli il tuo nome e un codice che ricordi (almeno 6 cifre). Senza il codice non si può recuperare la copia: scrivilo da qualche parte.'
  ], [
    ['Annulla', 'btn-ghost', ({ chiudi }) => chiudi()],
    ['Attiva', 'btn-primary', async ({ x, chiudi, errore }) => {
      if (!nome.value) return errore('Scegli il tuo nome.');
      if (c1.value.length < 6) return errore('Il codice deve avere almeno 6 cifre.');
      if (c1.value !== c2.value) return errore('I due codici non sono uguali.');
      try {
        const r = await conAttesa(x, 'Attendo…', () => attiva(nome.value, c1.value));
        if (r.esiste) return apriRecupera(nome.value, `C'è già una copia per ${nome.value}. Se è tua, scrivi il tuo codice per riprenderla.`);
        chiudi();
        T().toast(r.salvata ? '☁️ Copia attiva: turni salvati su internet' : '☁️ Copia attiva: si salverà appena c\'è internet');
      } catch (e) { errore(frase(e)); }
    }]
  ], [nome, c1, c2]);
}

export function apriRecupera(nomeIniziale, spiegazione) {
  const nome = sceltaNome(); if (nomeIniziale) nome.value = nomeIniziale;
  const c = campoCodice('Il tuo codice');
  finestra('☁️ Recupera i miei turni', [spiegazione || 'Scegli il tuo nome e scrivi il codice che avevi scelto quando hai attivato la copia.'], [
    ['Annulla', 'btn-ghost', ({ chiudi }) => chiudi()],
    ['Recupera', 'btn-primary', async ({ x, chiudi, errore }) => {
      if (!nome.value) return errore('Scegli il tuo nome.');
      if (!c.value) return errore('Scrivi il codice.');
      try {
        const r = await conAttesa(x, 'Recupero…', () => recupera(nome.value, c.value));
        chiudi();
        T().toast(!r.copia ? '☁️ Copia collegata (era vuota)' : r.presi ? (r.presi === 1 ? '☁️ Ripreso 1 mese di turni' : `☁️ Ripresi ${r.presi} mesi di turni`) : '☁️ Copia collegata: i turni erano già sul telefono');
      } catch (e) { errore(frase(e)); }
    }]
  ], [nome, c]);
}
