// Area amministratore: con il codice, carica il PDF dei turni e lo manda a tutti i colleghi.
// Il PDF si legge qui sul telefono (come "Leggi i turni dal PDF"); nell'archivio va solo la tabella
// (nome + turni di ogni riga), dopo che l'amministratore l'ha controllata.
import { disegnaPdf, disegnaFoto, leggiTabella, ritaglio } from './lettore.js';
import { firma, somiglianza } from './importa.js';

const T = window.Turni;
const A = window.Archivio;
const FIRME = 'turni_admin_firme';
const COLORI = { M: 'var(--m-dot)', N: 'var(--n-dot)', F: 'var(--f-dot)', R: 'var(--r-dot)', FE: 'var(--fe-dot)', '?': '#9ca3af', '': 'var(--border)' };
const CICLO = ['M', 'N', 'F', 'R', 'FE', ''];
const SALTA = '__salta', ALTRO = '__altro';
// il postino (Cloudflare) guarda subito l'archivio e manda le notifiche: se non risponde, ci pensa lui entro 5 minuti
const svegliaPostino = () => { fetch('https://turni-postino.radar-guardiano.workers.dev/controlla', { method: 'POST' }).catch(() => {}); };

const css = `
.adm-velo{position:fixed;inset:0;background:var(--bg);z-index:60;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
.adm{color:var(--text);width:100%;max-width:560px;min-height:100%;margin:0 auto;padding:0 16px calc(32px + env(safe-area-inset-bottom,0px));box-sizing:border-box}
.adm-testa{position:sticky;top:0;z-index:3;display:flex;align-items:center;gap:8px;margin:0 -16px 14px;padding:calc(10px + env(safe-area-inset-top,0px)) 12px 10px;background:linear-gradient(135deg,var(--primary),var(--primary-2));color:#fff}
.adm-testa button{border:0;background:rgba(255,255,255,.2);color:#fff;font:inherit;font-weight:800;font-size:.88rem;border-radius:999px;padding:8px 14px;cursor:pointer}
.adm-testa span{font-weight:800;font-size:.92rem;margin-left:auto;opacity:.92}
.adm h2{margin:0 0 4px;font-size:1.2rem}
.adm .sezione{background:var(--surface);border:1px solid var(--border);border-radius:20px;padding:14px;margin-top:14px;box-shadow:var(--shadow)}
.adm .sezione h3{margin:0 0 4px;font-size:1.02rem}
.adm .sezione .sotto{margin-bottom:10px}
.adm textarea{width:100%;min-height:100px;padding:12px 14px;font:inherit;font-size:1rem;color:var(--text);background:var(--soft);border:1px solid var(--border);border-radius:14px;outline:none;resize:vertical;box-sizing:border-box}
.adm textarea:focus{border-color:var(--primary);box-shadow:0 0 0 3px rgba(79,70,229,.2)}
.adm .conta{font-size:.72rem;color:var(--muted);text-align:right;margin:4px 2px 8px}
.adm .avv-inv{display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border-radius:14px;background:var(--soft);font-size:.86rem;margin-top:6px}
.adm .avv-inv span{flex:1;min-width:0;line-height:1.4;white-space:pre-wrap;word-break:break-word}
.adm .avv-inv small{color:var(--muted);display:block;margin-bottom:2px}
.adm .avv-inv button{border:0;background:var(--f-bg);color:var(--f-fg);font:inherit;font-weight:700;font-size:.78rem;border-radius:10px;padding:7px 10px;cursor:pointer;flex:none}
.adm .sotto{color:var(--muted);font-size:.85rem;margin:0 0 14px;line-height:1.4}
.adm .passo{font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin:16px 0 8px}
.adm input[type=password],.adm input[type=text],.adm input[type=number]{width:100%;padding:13px 14px;font-size:1.05rem;font-weight:600;color:var(--text);background:var(--soft);border:1px solid var(--border);border-radius:14px;outline:none;box-sizing:border-box}
.adm input:focus{border-color:var(--primary);box-shadow:0 0 0 3px rgba(79,70,229,.2)}
.adm .campo{margin-bottom:10px}
.adm .errore{background:var(--f-bg);color:var(--f-fg);border-radius:12px;padding:10px 12px;font-size:.85rem;margin:6px 0 10px}
.adm .info{background:var(--soft);border-radius:12px;padding:10px 12px;font-size:.85rem;margin-top:10px;color:var(--muted);line-height:1.4}
.adm .avviso{background:var(--f-bg);color:var(--f-fg);border-radius:12px;padding:10px 12px;font-size:.85rem;margin-top:10px;line-height:1.4}
.adm .link{background:none;border:none;color:var(--primary);font:inherit;font-weight:700;font-size:.88rem;padding:10px 2px;cursor:pointer}
.adm .bottoni{display:grid;grid-template-columns:1fr 1.4fr;gap:10px;margin-top:16px}
.adm .pieno{width:100%;margin-top:6px}
.adm .voce-adm{display:flex;align-items:center;gap:12px;width:100%;text-align:left;padding:14px;border:1px solid var(--border);border-radius:16px;background:var(--soft);color:var(--text);font:inherit;cursor:pointer;margin-bottom:8px}
.adm .voce-adm b{display:block;font-size:.95rem}.adm .voce-adm small{color:var(--muted);font-size:.78rem}
.adm .voce-adm .ico{font-size:1.4rem}
.adm .mesi{display:flex;flex-direction:column;gap:6px}
.adm .mese-inv{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:14px;background:var(--soft);font-size:.86rem}
.adm .mese-inv span{flex:1;line-height:1.35}.adm .mese-inv small{color:var(--muted)}
.adm .mese-inv button{border:0;background:var(--f-bg);color:var(--f-fg);font:inherit;font-weight:700;font-size:.78rem;border-radius:10px;padding:7px 10px;cursor:pointer}
.adm .scegli-mese{display:grid;grid-template-columns:1fr 110px;gap:8px}
.adm .scegli-mese select,.adm .scegli-mese input{width:100%;padding:12px;font-size:1rem;font-weight:600;color:var(--text);background:var(--soft);border:1px solid var(--border);border-radius:12px}
.adm .righe{display:flex;flex-direction:column;gap:6px}
.adm .riga{border:2px solid var(--border);border-radius:14px;background:var(--soft);padding:6px 8px}
.adm .riga.manca{border-color:#f97316}
.adm .riga.saltata{opacity:.5}
.adm .riga .su{display:flex;align-items:center;gap:8px}
.adm .riga canvas{height:26px;width:auto;max-width:34%;border-radius:6px;background:#fff;flex:none}
.adm .riga select{flex:1;min-width:0;padding:8px 30px 8px 10px;font-size:.88rem;border-radius:10px}
.adm .riga .giu{display:flex;align-items:center;gap:8px;margin-top:6px;cursor:pointer}
.adm .striscia{display:grid;grid-template-columns:repeat(31,1fr);gap:1px;flex:1;min-width:0}
.adm .striscia i{height:14px;border-radius:2px}
.adm .dubbi{font-size:.7rem;font-weight:800;color:var(--text);background:var(--surface);border:1.5px dashed #6b7280;border-radius:8px;padding:2px 6px;flex:none}
.adm .apri{font-size:.75rem;color:var(--primary);font-weight:800;flex:none}
.adm .mese-riga{margin-top:8px}
.adm .grid .day{aspect-ratio:auto;padding:6px 0}
.adm .day.dubbio{border:2px dashed #6b7280;background:var(--surface);color:var(--text)}
.adm .attesa{text-align:center;padding:36px 8px;color:var(--muted)}
.adm .ruota{width:34px;height:34px;border:4px solid var(--border);border-top-color:var(--primary);border-radius:50%;margin:0 auto 12px;animation:adm-g 1s linear infinite}
@keyframes adm-g{to{transform:rotate(360deg)}}
`;

function el(tag, attr = {}, ...figli) {
  const e = document.createElement(tag);
  for (const k in attr) {
    if (attr[k] == null || attr[k] === false) continue;
    if (k === 'class') e.className = attr[k];
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), attr[k]);
    else e.setAttribute(k, attr[k]);
  }
  for (const f of figli.flat()) if (f != null) e.append(f);
  return e;
}

let sessione = null; // resta solo finché l'app è aperta: alla prossima apertura si rimette il codice
let velo = null, box = null;
function chiudi() { if (velo) { velo.remove(); velo = null; box = null; document.body.style.overflow = ''; } }
// pagina pulita con la barra in alto (indietro = null: nessun bottone, es. mentre lavora)
function pulisci(indietro = chiudi) {
  box.innerHTML = ''; velo.scrollTop = 0;
  const barra = el('div', { class: 'adm-testa' });
  if (indietro) barra.append(el('button', { onclick: indietro }, indietro === chiudi ? '‹ Torna all\'app' : '‹ Indietro'));
  barra.append(el('span', {}, '🔐 Amministratore'));
  box.append(barra);
}
function attesa(testo) { pulisci(null); box.append(el('div', { class: 'attesa' }, el('div', { class: 'ruota' }), el('div', {}, testo))); }
const scriviAttesa = t => { const a = box && box.querySelector('.attesa div:last-child'); if (a) a.textContent = t; };

export function apri() {
  if (!document.getElementById('adm-css')) document.head.append(el('style', { id: 'adm-css' }, css));
  chiudi();
  box = el('div', { class: 'adm', role: 'dialog', 'aria-modal': 'true' });
  velo = el('div', { class: 'adm-velo' }, box);
  document.body.append(velo); document.body.style.overflow = 'hidden';
  if (sessione) menu(); else codice();
}

// ---------- entrare con il codice ----------
function codice(msg) {
  pulisci();
  const inp = el('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Codice', 'aria-label': 'Codice' });
  const err = el('div', { class: 'errore', hidden: msg ? null : '' }, msg || '');
  const vai = el('button', { class: 'btn btn-primary' }, 'Entra');
  const prova = async () => {
    if (!inp.value) { inp.focus(); return; }
    vai.disabled = true; vai.textContent = 'Controllo…';
    try { sessione = await A.entra(inp.value); menu(); }
    catch (e) { err.hidden = false; err.textContent = A.errore(e.message); vai.disabled = false; vai.textContent = 'Entra'; inp.select(); }
  };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') prova(); });
  vai.addEventListener('click', prova);
  box.append(
    el('h2', {}, '🔐 Area amministratore'),
    el('p', { class: 'sotto' }, 'Scrivi il codice per mandare turni e avvisi a tutti i colleghi.'),
    el('div', { class: 'campo' }, inp), err,
    el('div', { class: 'bottoni' }, el('button', { class: 'btn btn-ghost', onclick: chiudi }, 'Chiudi'), vai),
    el('button', { class: 'link', onclick: () => crea() }, 'È la prima volta? Crea il codice'));
  setTimeout(() => inp.focus(), 50);
}

function crea() {
  pulisci(() => codice());
  const a = el('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Nuovo codice (almeno 6 caratteri)' });
  const b = el('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Scrivilo di nuovo' });
  const err = el('div', { class: 'errore', hidden: '' });
  const vai = el('button', { class: 'btn btn-primary' }, 'Crea il codice');
  vai.addEventListener('click', async () => {
    const no = t => { err.hidden = false; err.textContent = t; };
    if (a.value.length < 6) return no('Il codice deve avere almeno 6 caratteri.');
    if (a.value !== b.value) return no('I due codici non sono uguali.');
    vai.disabled = true; vai.textContent = 'Creo…';
    try { sessione = await A.creaCodice(a.value); T.toast('✓ Codice creato'); menu(); }
    catch (e) { no(A.errore(e.message)); vai.disabled = false; vai.textContent = 'Crea il codice'; }
  });
  box.append(
    el('h2', {}, '🔑 Crea il codice'),
    el('p', { class: 'sotto' }, 'Si fa una volta sola. Scegli un codice che ricordi: serve per entrare qui. Non dirlo ai colleghi: chi lo conosce può mandare i turni a tutti.'),
    el('div', { class: 'campo' }, a), el('div', { class: 'campo' }, b), err,
    el('div', { class: 'bottoni' }, el('button', { class: 'btn btn-ghost', onclick: () => codice() }, 'Indietro'), vai));
  setTimeout(() => a.focus(), 50);
}

// ---------- pagina dell'amministratore ----------
const quandoBreve = iso => {
  const q = new Date(iso);
  return q.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) + ' alle ' + q.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
};
async function menu() {
  pulisci();
  const file = el('input', { type: 'file', accept: 'application/pdf,.pdf,image/*', hidden: '' });
  file.addEventListener('change', () => { const f = file.files[0]; file.value = ''; if (f) carica(f); });
  const mesi = el('div', { class: 'mesi' }, el('div', { class: 'info' }, 'Controllo i mesi già mandati…'));

  // avvisi
  const testo = el('textarea', { maxlength: 1000, placeholder: 'Scrivi l\'avviso… (es. Domani riunione alle 8 in sede)', 'aria-label': 'Testo dell\'avviso' });
  const conta = el('div', { class: 'conta' }, '0 / 1000');
  testo.addEventListener('input', () => { conta.textContent = `${testo.value.length} / 1000`; });
  const manda = el('button', { class: 'btn btn-primary pieno' }, '📢 Manda a tutti');
  const inviati = el('div', {}, el('div', { class: 'info' }, 'Controllo gli avvisi già mandati…'));
  manda.addEventListener('click', async () => {
    const t = testo.value.trim();
    if (!t) { testo.focus(); return; }
    if (!await T.chiedi({ titolo: '📢 Mando l\'avviso a tutti?', testo: 'Arriva a tutti i colleghi, nella scheda Messaggi e come notifica:', citazione: t, si: 'Manda a tutti' })) return;
    manda.disabled = true; manda.textContent = 'Mando…';
    try {
      await A.mandaAvviso(sessione, t);
      svegliaPostino();
      testo.value = ''; conta.textContent = '0 / 1000';
      T.toast('✓ Avviso mandato a tutti');
      disegnaAvvisi(inviati);
      if (T.riceviAvvisi) T.riceviAvvisi(true);
    } catch (e) {
      T.toast('Non mandato: ' + A.errore(e.message));
      if (e.stato === 401 || e.stato === 403) { sessione = null; codice('Il tempo è scaduto: rientra con il codice.'); return; }
    }
    manda.disabled = false; manda.textContent = '📢 Manda a tutti';
  });

  box.append(
    el('h2', {}, 'Area amministratore'),
    el('p', { class: 'sotto' }, 'Quello che mandi da qui arriva da solo nell\'app di tutti i colleghi, appena la aprono con internet.'),
    el('div', { class: 'sezione' },
      el('h3', {}, '📢 Avviso a tutti'),
      el('p', { class: 'sotto' }, 'Arriva nella scheda Messaggi dell\'app di ogni collega.'),
      testo, conta, manda,
      el('div', { class: 'passo' }, 'Avvisi mandati'), inviati),
    el('div', { class: 'sezione' },
      el('h3', {}, '📅 Turni per tutti'),
      el('button', { class: 'voce-adm', onclick: () => file.click() },
        el('span', { class: 'ico' }, '📤'), el('span', {}, el('b', {}, 'Carica il PDF per tutti'), el('small', {}, 'Leggo il foglio, controlli i nomi e lo mandi'))),
      file,
      el('div', { class: 'passo' }, 'Mesi già mandati'), mesi),
    el('div', { class: 'sezione' },
      el('h3', {}, '🔑 Codice'),
      el('button', { class: 'voce-adm', onclick: () => cambia() },
        el('span', { class: 'ico' }, '🔑'), el('span', {}, el('b', {}, 'Cambia il codice'), el('small', {}, 'Scegline uno nuovo'))),
      el('button', { class: 'voce-adm', onclick: () => { sessione = null; chiudi(); T.toast('Sei uscito dall\'area amministratore'); } },
        el('span', { class: 'ico' }, '🚪'), el('span', {}, el('b', {}, 'Esci'), el('small', {}, 'La prossima volta servirà di nuovo il codice')))));
  disegnaAvvisi(inviati);
  // mesi intorno a oggi
  const oggi = new Date(), trovati = [];
  for (const d of [-1, 0, 1, 2]) {
    const x = new Date(oggi.getFullYear(), oggi.getMonth() + d, 1);
    try { const f = await A.leggiMese(x.getFullYear(), x.getMonth()); if (f) trovati.push(f); } catch (e) { /* senza internet */ }
  }
  if (!box || !mesi.isConnected) return;
  mesi.innerHTML = '';
  if (!trovati.length) mesi.append(el('div', { class: 'info' }, 'Nessun mese mandato (dal mese scorso in poi).'));
  for (const f of trovati) {
    const q = new Date(f.caricato);
    const quando = q.toLocaleDateString('it-IT', { day: 'numeric', month: 'numeric' }) + ' alle ' + q.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    mesi.append(el('div', { class: 'mese-inv' },
      el('span', {}, el('b', {}, `${T.MONTHS[f.mese]} ${f.anno}`), el('br'), el('small', {}, `mandato il ${quando} · ${f.righe.length} colleghi`)),
      el('button', {
        onclick: async ev => {
          const bottone = ev.currentTarget;
          if (!await T.chiedi({ titolo: `🗑 Tolgo ${T.MONTHS[f.mese]} ${f.anno}?`, testo: 'Chi l\'ha già ricevuto tiene i turni sul telefono.\nChi non ha ancora aperto l\'app non lo riceverà.', si: 'Togli' })) return;
          bottone.disabled = true;
          try { await A.cancellaMese(sessione, f.anno, f.mese); T.toast('Mese tolto'); menu(); }
          catch (e) { bottone.disabled = false; T.toast(A.errore(e.message)); if (e.stato === 401 || e.stato === 403) { sessione = null; codice('Rientra con il codice.'); } }
        }
      }, 'Togli')));
  }
}

// elenco degli avvisi già mandati, con "Togli"
async function disegnaAvvisi(dove) {
  let lista;
  try { lista = await A.listaAvvisi(); }
  catch (e) { dove.innerHTML = ''; dove.append(el('div', { class: 'info' }, 'Non riesco a vedere gli avvisi: serve internet.')); return; }
  if (!dove.isConnected) return;
  dove.innerHTML = '';
  if (!lista.length) { dove.append(el('div', { class: 'info' }, 'Nessun avviso mandato.')); return; }
  for (const a of lista) {
    dove.append(el('div', { class: 'avv-inv' },
      el('span', {}, el('small', {}, quandoBreve(a.quando)), a.testo),
      el('button', {
        onclick: async ev => {
          const bottone = ev.currentTarget;
          if (!await T.chiedi({ titolo: '🗑 Tolgo questo avviso?', testo: 'Sparisce dalla scheda Messaggi di tutti.', citazione: a.testo, si: 'Togli' })) return;
          bottone.disabled = true;
          try { await A.togliAvviso(sessione, a.id); T.toast('Avviso tolto'); disegnaAvvisi(dove); if (T.riceviAvvisi) T.riceviAvvisi(true); }
          catch (e) { bottone.disabled = false; T.toast(A.errore(e.message)); if (e.stato === 401 || e.stato === 403) { sessione = null; codice('Rientra con il codice.'); } }
        }
      }, 'Togli')));
  }
}

function cambia() {
  pulisci(() => menu());
  const a = el('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Nuovo codice (almeno 6 caratteri)' });
  const b = el('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Scrivilo di nuovo' });
  const err = el('div', { class: 'errore', hidden: '' });
  const vai = el('button', { class: 'btn btn-primary' }, 'Cambia');
  vai.addEventListener('click', async () => {
    const no = t => { err.hidden = false; err.textContent = t; };
    if (a.value.length < 6) return no('Il codice deve avere almeno 6 caratteri.');
    if (a.value !== b.value) return no('I due codici non sono uguali.');
    vai.disabled = true;
    try { sessione = await A.cambiaCodice(sessione, a.value); T.toast('✓ Codice cambiato'); menu(); }
    catch (e) {
      vai.disabled = false;
      if (/CREDENTIAL_TOO_OLD|TOKEN_EXPIRED|INVALID_ID_TOKEN/.test(e.message)) { sessione = null; codice('Per sicurezza rientra con il codice vecchio, poi cambialo.'); return; }
      no(A.errore(e.message));
    }
  });
  box.append(el('h2', {}, '🔑 Cambia il codice'),
    el('p', { class: 'sotto' }, 'Da adesso per entrare servirà il codice nuovo.'),
    el('div', { class: 'campo' }, a), el('div', { class: 'campo' }, b), err,
    el('div', { class: 'bottoni' }, el('button', { class: 'btn btn-ghost', onclick: () => menu() }, 'Indietro'), vai));
}

// ---------- caricare il PDF per tutti ----------
async function carica(file) {
  attesa('Leggo il foglio dei turni…');
  let tela, ris;
  try {
    const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    tela = pdf ? await disegnaPdf(new Uint8Array(await file.arrayBuffer())) : await disegnaFoto(file);
    ris = leggiTabella(tela);
    if (!ris.righe.length) throw new Error('vuoto');
  } catch (e) {
    console.error(e);
    pulisci(() => menu());
    box.append(el('h2', {}, 'Non riesco a leggere il foglio'),
      el('p', { class: 'sotto' }, 'Non ho trovato la tabella dei turni. Prova con il PDF originale dell\'azienda.'),
      el('button', { class: 'btn btn-primary pieno', onclick: () => menu() }, 'Indietro'));
    return;
  }
  const righe = ris.righe.map((r, i) => {
    const img = ritaglio(tela, r.nomeQ, 60);
    return { i, img, firma: firma(img), nome: '', letto: '', turni: r.celle.map(c => c.turno), dubbi: r.celle.map(c => !c.sicuro || c.turno === '?'), correzioni: {} };
  });
  // nomi e mese con il lettore delle scritte (se non va, l'amministratore sceglie i nomi a mano)
  let meseLetto = null;
  try {
    scriviAttesa('Preparo il lettore delle scritte… (la prima volta scarica circa 5 MB)');
    const ocr = await import('./ocr.js');
    const avanz = (st, p) => {
      if (/loading/.test(st)) scriviAttesa(`Preparo il lettore delle scritte… ${Math.round(p * 100)}%`);
      else if (st === 'nomi') scriviAttesa(`Leggo tutti i nomi… ${Math.round(p * 100)}%`);
    };
    const { nomi } = await ocr.leggiNomi(tela, ris.righe, T.dipendenti || [], avanz);
    nomi.forEach((n, i) => {
      righe[i].nome = n.nome || '';
      const t = ocr.pulisci(n.testo);
      righe[i].letto = !n.nome && n.conf >= 60 && t.replace(/ /g, '').length >= 2 ? t : '';
    });
    scriviAttesa('Leggo il mese…');
    meseLetto = await ocr.leggiMese(tela, ris, avanz);
  } catch (e) { console.warn('lettore scritte non disponibile', e); }
  // nomi non letti: li riconosco dalla forma del nome delle volte scorse
  const firme = leggiFirme(), presi = new Set(righe.map(r => r.nome).filter(Boolean));
  for (const r of righe) {
    if (r.nome) continue;
    const punti = Object.entries(firme).filter(([n]) => !presi.has(n)).map(([n, f]) => [n, somiglianza(r.firma, f)]).sort((a, b) => b[1] - a[1]);
    if (punti.length && punti[0][1] >= 0.7 && punti[0][1] - (punti[1] ? punti[1][1] : 0) >= 0.15) { r.nome = punti[0][0]; presi.add(r.nome); }
  }
  // mese: quello letto, altrimenti il prossimo (di solito il PDF arriva per il mese dopo)
  const oggi = new Date();
  let anno = oggi.getFullYear(), mese = oggi.getMonth() + 1;
  if (mese > 11) { mese = 0; anno++; }
  if (meseLetto && meseLetto.mese >= 0) {
    mese = meseLetto.mese;
    anno = meseLetto.anno || [oggi.getFullYear() - 1, oggi.getFullYear(), oggi.getFullYear() + 1]
      .sort((a, b) => Math.abs(a * 12 + mese - (oggi.getFullYear() * 12 + oggi.getMonth())) - Math.abs(b * 12 + mese - (oggi.getFullYear() * 12 + oggi.getMonth())))[0];
  }
  revisione({ righe, ris, anno, mese, meseDalFoglio: !!(meseLetto && meseLetto.mese >= 0), aperta: -1 });
}
const leggiFirme = () => { try { return JSON.parse(localStorage.getItem(FIRME)) || {}; } catch (e) { return {}; } };

function revisione(st) {
  pulisci(() => menu());
  const { righe, ris } = st;
  const giorniDi = (a, m) => new Date(a, m + 1, 0).getDate();
  const gm = giorniDi(st.anno, st.mese);
  const turniDi = r => Array.from({ length: gm }, (_, g) => g in r.correzioni ? r.correzioni[g] : (r.turni[g] ?? ''));
  const dubbiDi = r => turniDi(r).filter((t, g) => !(g in r.correzioni) && (t === '?' || r.dubbi[g])).length;
  const ridisegna = () => { const y = velo.scrollTop; revisione(st); velo.scrollTop = y; };

  box.append(el('h2', {}, '📤 Turni per tutti'),
    el('p', { class: 'sotto' }, `Ho trovato ${righe.length} righe e ${ris.giorni} giorni. Controlla mese e nomi, poi manda. Niente parte finché non premi "Manda a tutti".`));

  // mese
  box.append(el('div', { class: 'passo' }, st.meseDalFoglio ? '1 · Mese letto dal foglio (puoi cambiarlo)' : '1 · Di che mese è il foglio?'));
  const selMese = el('select', { onchange: e => { st.mese = +e.target.value; ridisegna(); } },
    T.MONTHS.map((n, i) => { const o = el('option', { value: i }, n); if (i === st.mese) o.selected = true; return o; }));
  const inAnno = el('input', { type: 'number', min: 2020, max: 2100, value: st.anno, inputmode: 'numeric', onchange: e => { st.anno = +e.target.value || st.anno; ridisegna(); } });
  box.append(el('div', { class: 'scegli-mese' }, selMese, inAnno));
  if (gm !== ris.giorni) box.append(el('div', { class: 'avviso' }, `Attenzione: il foglio ha ${ris.giorni} giorni, ma ${T.MONTHS[st.mese]} ne ha ${gm}. Controlla il mese.`));

  // righe
  const usati = {}; righe.forEach(r => { if (r.nome && r.nome !== SALTA) usati[r.nome] = (usati[r.nome] || 0) + 1; });
  const doppi = Object.keys(usati).filter(n => usati[n] > 1);
  const senzaNome = righe.filter(r => !r.nome).length;
  box.append(el('div', { class: 'passo' }, `2 · Nomi e turni (tocca i colori per vedere e correggere i giorni)`));
  const lista = el('div', { class: 'righe' });
  righe.forEach((r, k) => {
    const turni = turniDi(r), nd = dubbiDi(r);
    const sel = el('select', { 'aria-label': 'Nome della riga ' + (k + 1) });
    sel.append(el('option', { value: '' }, '— scegli il nome —'));
    const elenco = [...(T.dipendenti || [])];
    if (r.nome && r.nome !== SALTA && !elenco.includes(r.nome)) elenco.push(r.nome);
    elenco.forEach(n => { const o = el('option', { value: n }, n + (usati[n] > 1 ? ' ⚠' : '')); if (n === r.nome) o.selected = true; sel.append(o); });
    if (r.letto && !elenco.includes(r.letto)) sel.append(el('option', { value: 'letto:' + r.letto }, `Nuovo: ${r.letto}`));
    sel.append(el('option', { value: ALTRO }, 'Altro nome…'));
    const s = el('option', { value: SALTA }, 'Salta questa riga'); if (r.nome === SALTA) s.selected = true; sel.append(s);
    sel.addEventListener('change', async () => {
      let v = sel.value;
      if (v.startsWith('letto:')) v = v.slice(6);
      if (v === ALTRO) {
        const n = ((await T.chiedi({ titolo: '✏️ Altro nome', testo: 'Scrivi il nome come sul foglio (es. ROSSI M.)', campo: r.letto || '', si: 'Usa questo nome' })) || '').trim().toUpperCase();
        if (!n) { ridisegna(); return; }
        v = n;
      }
      r.nome = v; ridisegna();
    });
    const copia = el('canvas'); copia.width = r.img.width; copia.height = r.img.height; copia.getContext('2d').drawImage(r.img, 0, 0);
    const giu = el('div', { class: 'giu', onclick: () => { st.aperta = st.aperta === k ? -1 : k; ridisegna(); } },
      el('div', { class: 'striscia' }, turni.map(t => el('i', { style: `background:${COLORI[t] || COLORI['']}` }))),
      nd ? el('span', { class: 'dubbi' }, `${nd} da controllare`) : null,
      el('span', { class: 'apri' }, st.aperta === k ? 'chiudi ▴' : 'giorni ▾'));
    const riga = el('div', { class: 'riga' + (!r.nome ? ' manca' : '') + (r.nome === SALTA ? ' saltata' : '') }, el('div', { class: 'su' }, copia, sel), giu);
    if (st.aperta === k) riga.append(meseRiga(st, r, gm, turni));
    lista.append(riga);
  });
  box.append(lista);

  const manda = righe.filter(r => r.nome && r.nome !== SALTA);
  const dubbiTot = manda.reduce((t, r) => t + dubbiDi(r), 0);
  if (senzaNome) box.append(el('div', { class: 'avviso' }, senzaNome === 1 ? '1 riga non ha il nome (bordo arancione): sceglilo, oppure "Salta questa riga".' : `${senzaNome} righe non hanno il nome (bordo arancione): sceglili, oppure "Salta questa riga".`));
  if (doppi.length) box.append(el('div', { class: 'avviso' }, `Lo stesso nome è su più righe: ${doppi.join(', ')}. Ogni nome va su una riga sola.`));
  if (dubbiTot) box.append(el('div', { class: 'info' }, `${dubbiTot === 1 ? '1 giorno' : dubbiTot + ' giorni'} da controllare (bordo tratteggiato): sul foglio non sono chiari. Aprili e toccali per mettere il turno giusto; se li lasci, arrivano vuoti.`));

  const vai = el('button', { class: 'btn btn-primary', disabled: senzaNome || doppi.length || !manda.length ? '' : null }, `📤 Manda a tutti (${manda.length})`);
  vai.addEventListener('click', async () => {
    if (dubbiTot && !await T.chiedi({ titolo: '⚠️ Mando lo stesso?', testo: `${dubbiTot === 1 ? 'C\'è ancora 1 giorno' : `Ci sono ancora ${dubbiTot} giorni`} da controllare: ${dubbiTot === 1 ? 'arriverà vuoto' : 'arriveranno vuoti'}.`, no: 'Controllo', si: 'Manda lo stesso' })) return;
    const dati = manda.map(r => ({ nome: r.nome, turni: turniDi(r).map(t => t === '?' ? '' : (t || '')) }));
    attesa(`Mando ${T.MONTHS[st.mese]} ${st.anno} a tutti…`);
    try {
      let esiste = null; try { esiste = await A.leggiMese(st.anno, st.mese); } catch (e) { /* lo scopro scrivendo */ }
      if (esiste && !await T.chiedi({ titolo: `📅 ${T.MONTHS[st.mese]} ${st.anno} c'è già`, testo: 'Questo mese era già stato mandato. Lo sostituisco con questo foglio?', no: 'Torna indietro', si: 'Sostituisci' })) { revisione(st); return; }
      await A.scriviMese(sessione, st.anno, st.mese, gm, dati);
      svegliaPostino();
      // la forma dei nomi, per riconoscerli da soli la prossima volta
      const f = leggiFirme(); manda.forEach(r => { f[r.nome] = r.firma; });
      try { localStorage.setItem(FIRME, JSON.stringify(f)); } catch (e) { /* pieno */ }
      chiudi();
      T.toast(`✓ ${T.MONTHS[st.mese]} mandato a ${dati.length} colleghi`);
      if (T.riceviTurni) T.riceviTurni(true);
    } catch (e) {
      console.error(e);
      if (e.stato === 401 || e.stato === 403 || /PERMISSION|TOKEN/.test(e.message)) { sessione = null; codice('Il tempo è scaduto: rientra con il codice e rimanda (dovrai ricaricare il PDF).'); return; }
      revisione(st);
      box.querySelector('.adm-testa').after(el('div', { class: 'errore' }, 'Non mandato: ' + A.errore(e.message)));
    }
  });
  box.append(el('div', { class: 'bottoni' }, el('button', { class: 'btn btn-ghost', onclick: () => menu() }, 'Annulla'), vai));
}

// il mese di una riga, per correggere i giorni (tocco = turno dopo)
function meseRiga(st, r, gm, turni) {
  const griglia = el('div', { class: 'grid' });
  const offset = (new Date(st.anno, st.mese, 1).getDay() + 6) % 7;
  for (let i = 0; i < offset; i++) griglia.append(el('div', { class: 'day empty' }));
  turni.forEach((t, g) => {
    const dubbio = !(g in r.correzioni) && (t === '?' || r.dubbi[g]);
    griglia.append(el('div', {
      class: 'day' + (t && t !== '?' ? ' ' + t : '') + (dubbio ? ' dubbio' : ''),
      onclick: ev => {
        ev.stopPropagation();
        const att = t === '?' ? '' : t;
        r.correzioni[g] = CICLO[(CICLO.indexOf(att) + 1) % CICLO.length];
        const y = velo.scrollTop; revisione(st); velo.scrollTop = y;
      }
    }, el('div', { class: 'd' }, String(g + 1)), el('div', { class: 'c' }, t || '·')));
  });
  return el('div', { class: 'mese-riga' },
    el('div', { class: 'weekdays' }, ...['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'].map(g => el('div', {}, g))), griglia);
}
