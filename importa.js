// Finestra "Leggi i turni dal PDF": legge il foglio, fa scegliere la riga giusta,
// mostra il mese da controllare e solo dopo il "Salva" scrive nel calendario.
import { disegnaPdf, disegnaFoto, leggiTabella, ritaglio } from './lettore.js';

const T = window.Turni;
const FIRME = 'turni_firme_nomi';
const COLORI = { M: 'var(--m-dot)', N: 'var(--n-dot)', F: 'var(--f-dot)', R: 'var(--r-dot)', FE: 'var(--fe-dot)', '?': '#9ca3af', '': 'var(--border)' };
const CICLO = ['M', 'N', 'F', 'R', 'FE', ''];

const css = `
.imp-velo{position:fixed;inset:0;background:rgba(10,12,24,.55);z-index:50;display:flex;align-items:flex-end;justify-content:center}
.imp{background:var(--surface);color:var(--text);width:100%;max-width:560px;max-height:94vh;overflow:auto;border-radius:24px 24px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:var(--shadow)}
@media(min-width:600px){.imp-velo{align-items:center}.imp{border-radius:24px}}
.imp h2{margin:0 0 4px;font-size:1.15rem}
.imp .sotto{color:var(--muted);font-size:.85rem;margin:0 0 14px}
.imp .passo{font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin:16px 0 8px}
.imp .righe{display:flex;flex-direction:column;gap:6px;max-height:42vh;overflow:auto;padding:2px}
.imp .riga{display:flex;align-items:center;gap:10px;padding:6px 8px;border:2px solid var(--border);border-radius:14px;background:var(--soft);cursor:pointer;text-align:left;color:inherit;font:inherit}
.imp .riga.scelta{border-color:var(--primary);box-shadow:0 0 0 3px rgba(79,70,229,.2)}
.imp .riga canvas{height:30px;width:auto;max-width:42%;border-radius:6px;flex:none;background:#fff}
.imp .riga .nome{flex:none;width:36%;font-weight:800;font-size:.92rem;letter-spacing:.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.imp .riga .nome.nuovo{color:var(--muted)}
.imp .link{background:none;border:none;color:var(--primary);font:inherit;font-weight:700;font-size:.88rem;padding:10px 2px;cursor:pointer}
.imp .striscia{display:grid;grid-template-columns:repeat(31,1fr);gap:1px;flex:1;min-width:0}
.imp .striscia i{height:14px;border-radius:2px}
.imp .mese{display:grid;grid-template-columns:1fr 110px;gap:8px}
.imp .mese select,.imp .mese input{width:100%;padding:12px;font-size:1rem;font-weight:600;color:var(--text);background:var(--soft);border:1px solid var(--border);border-radius:12px}
.imp .avviso{background:var(--f-bg);color:var(--f-fg);border-radius:12px;padding:10px 12px;font-size:.85rem;margin-top:10px}
.imp .info{background:var(--soft);border-radius:12px;padding:10px 12px;font-size:.85rem;margin-top:10px;color:var(--muted)}
.imp .grid .day{aspect-ratio:auto;padding:6px 0}
.imp .day.dubbio{border:2px dashed #6b7280;background:var(--soft);color:var(--text)}
.imp .day.cambiato .d::after{content:' •';color:var(--primary)}
.imp .bottoni{display:grid;grid-template-columns:1fr 1.4fr;gap:10px;margin-top:16px}
.imp .attesa{text-align:center;padding:36px 8px;color:var(--muted)}
.imp .ruota{width:34px;height:34px;border:4px solid var(--border);border-top-color:var(--primary);border-radius:50%;margin:0 auto 12px;animation:imp-g 1s linear infinite}
@keyframes imp-g{to{transform:rotate(360deg)}}
`;

function el(tag, attr = {}, ...figli) {
  const e = document.createElement(tag);
  for (const k in attr) {
    if (k === 'class') e.className = attr[k];
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), attr[k]);
    else if (k === 'html') e.innerHTML = attr[k];
    else e.setAttribute(k, attr[k]);
  }
  for (const f of figli.flat()) if (f != null) e.append(f);
  return e;
}

// "firma" del nome: piccola immagine in bianco e nero per riconoscere la stessa riga il mese dopo
// Guardo solo la scritta: tolgo i bordi della casella e ritaglio attorno alle lettere,
// così conta solo la forma del nome (non il colore della casella né la posizione).
const FW = 40, FH = 10; // misura della firma (piccola = tollera foto un po' storte)
function firma(canvas) {
  const W = canvas.width, H = canvas.height;
  const src = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const lum = new Float32Array(W * H);
  for (let i = 0; i < lum.length; i++) lum[i] = (src[i * 4] * 3 + src[i * 4 + 1] * 6 + src[i * 4 + 2]) / 10;
  const x0 = Math.round(W * 0.03), x1 = Math.round(W * 0.97), y0 = Math.round(H * 0.18), y1 = Math.round(H * 0.82);
  const interno = []; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) interno.push(lum[y * W + x]);
  interno.sort((a, b) => a - b);
  const fondo = interno[Math.floor(interno.length * 0.6)], scuro = interno[Math.floor(interno.length * 0.03)];
  const soglia = fondo - Math.max(20, (fondo - scuro) * 0.5);   // anche scritte poco contrastate
  let bx0 = x1, bx1 = x0, by0 = y1, by1 = y0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (lum[y * W + x] < soglia) {
    if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
  }
  if (bx1 <= bx0 || by1 <= by0) { bx0 = x0; bx1 = x1 - 1; by0 = y0; by1 = y1 - 1; }
  const c = document.createElement('canvas'); c.width = FW; c.height = FH;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, FW, FH);
  x.drawImage(canvas, bx0, by0, bx1 - bx0 + 1, by1 - by0 + 1, 0, 0, FW, FH);
  const d = x.getImageData(0, 0, FW, FH).data;
  const g = []; for (let i = 0; i < d.length; i += 4) g.push((d[i] * 3 + d[i + 1] * 6 + d[i + 2]) / 10);
  const v = g.map(l => Math.max(0, fondo - l) / Math.max(20, fondo - scuro));
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  const s = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) || 1;
  return v.map(a => Math.round((a - m) / s * 100) / 100);
}
export const somiglianza = (a, b) => a.reduce((t, v, i) => t + v * (b[i] || 0), 0) / a.length;
export { firma };
const leggiFirme = () => { try { return JSON.parse(localStorage.getItem(FIRME)) || {}; } catch (e) { return {}; } };

let velo = null;
function chiudi() { if (velo) { velo.remove(); velo = null; document.body.style.overflow = ''; } }

export async function apri(file) {
  if (!document.getElementById('imp-css')) document.head.append(el('style', { id: 'imp-css' }, css));
  chiudi();
  const box = el('div', { class: 'imp', role: 'dialog', 'aria-modal': 'true' });
  velo = el('div', { class: 'imp-velo', onclick: e => { if (e.target === velo) chiudi(); } }, box);
  document.body.append(velo); document.body.style.overflow = 'hidden';
  box.append(el('div', { class: 'attesa' }, el('div', { class: 'ruota' }), 'Leggo il foglio dei turni…'));

  const stato = T.stato();
  let tela, ris;
  try {
    const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    tela = pdf ? await disegnaPdf(new Uint8Array(await file.arrayBuffer())) : await disegnaFoto(file);
    ris = leggiTabella(tela);
    if (!ris.righe.length) throw new Error('vuoto');
  } catch (e) {
    console.error(e);
    box.innerHTML = '';
    box.append(
      el('h2', {}, 'Non riesco a leggere il foglio'),
      el('p', { class: 'sotto' }, 'Non ho trovato la tabella dei turni in questo file. Prova con il PDF originale mandato dall\'azienda, oppure con una foto dritta e ben illuminata di tutto il foglio.'),
      el('button', { class: 'btn btn-primary', style: 'width:100%', onclick: chiudi }, 'Chiudi'));
    return;
  }

  // righe con immagine del nome e firma
  const righe = ris.righe.map((r, i) => {
    const img = ritaglio(tela, r.nomeQ, 60);
    return { i, img, firma: firma(img), nome: null, testo: '', turni: r.celle.map(c => c.turno), dubbi: r.celle.map(c => !c.sicuro || c.turno === '?') };
  });

  // leggo le scritte: nomi e mese (se il lettore non è disponibile, restano le immagini)
  let meseLetto = null, ocr = null, nomiLetti = null, nomiCompleti = true;
  let attesa = box.querySelector('.attesa');
  const scrivi = t => { if (attesa) attesa.lastChild.textContent = t; };
  const avanz = (st, p) => {
    if (/loading/.test(st)) scrivi(`Preparo il lettore delle scritte… ${Math.round(p * 100)}%`);
    else if (st === 'nomi') scrivi(`Leggo i nomi… ${Math.round(p * 100)}%`);
  };
  const applicaNomi = () => nomiLetti.forEach((n, i) => {
    righe[i].nome = n.nome; righe[i].quanto = n.quanto;
    // testo letto ma non nell'elenco: lo scrivo solo se è proprio un nome nuovo (es. "GAS");
    // se somiglia a un nome dell'elenco ma non ne sono sicuro, mostro l'immagine originale
    const t = ocr.pulisci(n.testo);
    const vicino = Math.max(0, ...(T.dipendenti || []).map(d => ocr.somiglia(t, d)));
    righe[i].testo = !n.nome && n.conf >= 60 && t.replace(/ /g, '').length >= 2 && vicino < 0.6 ? t : '';
  });
  try {
    scrivi('Leggo i nomi e il mese… (la prima volta scarico il lettore, circa 5 MB)');
    ocr = await import('./ocr.js');
    // al massimo 90 secondi: se il telefono è lento o senza internet vado avanti senza
    let scaduto = false;
    const limite = new Promise((_, no) => setTimeout(() => { scaduto = true; no(new Error('tempo')); }, 90000));
    await Promise.race([limite, (async () => {
      const r = await ocr.leggiNomi(tela, ris.righe, T.dipendenti || [], avanz, stato.dipendente);
      if (scaduto) return;
      nomiLetti = r.nomi; nomiCompleti = r.completo;
      applicaNomi();
      scrivi('Leggo il mese…');
      const m = await ocr.leggiMese(tela, ris, avanz);
      if (!scaduto) meseLetto = m;
    })()]);
  } catch (e) {
    console.warn('lettore scritte non disponibile', e);
    if (ocr) ocr.azzera();
    nomiCompleti = true;
  }
  // gli altri nomi li rileggo con calma solo quando servono ("Mostra tutti i nomi")
  async function completaNomi() {
    if (nomiCompleti || !ocr || !nomiLetti) return;
    box.innerHTML = '';
    box.append(el('div', { class: 'attesa' }, el('div', { class: 'ruota' }), 'Leggo tutti i nomi…'));
    attesa = box.querySelector('.attesa');
    try { await ocr.miglioraNomi(tela, ris.righe, nomiLetti, T.dipendenti || [], avanz); applicaNomi(); } catch (e) { console.warn(e); }
    nomiCompleti = true;
  }

  // quale riga è del dipendente scelto?
  // 1) dal nome letto sul foglio  2) dalla forma del nome dell'ultima volta  3) dalla stessa posizione
  const firme = leggiFirme(), mia = firme[stato.dipendente];
  let scelta = -1, motivo = '', trovatoDalNome = false;
  const conNome = righe.filter(r => r.nome === stato.dipendente);
  if (conNome.length === 1) { scelta = conNome[0].i; trovatoDalNome = true; }
  else if (conNome.length > 1) {
    const best = conNome.sort((a, b) => b.quanto - a.quanto);
    if (best[0].quanto - best[1].quanto >= 0.1) { scelta = best[0].i; trovatoDalNome = true; }
  }
  let tutti = !trovatoDalNome; // mostro solo la riga del dipendente, finché non chiede di vederle tutte
  if (scelta < 0 && mia && mia.firma) {
    // la più simile, solo se è chiaramente più simile delle altre
    const s = righe.map(r => somiglianza(r.firma, mia.firma));
    const ord = [...s].sort((a, b) => b - a);
    const best = ord[0] >= 0.7 && ord[0] - (ord[1] ?? 0) >= 0.2 ? s.indexOf(ord[0]) : -1;
    if (best >= 0) { scelta = best; motivo = 'Ho ritrovato il nome scelto l\'ultima volta: controlla che sia giusto.'; }
  }
  if (scelta < 0 && mia && mia.indice < righe.length) { scelta = mia.indice; motivo = 'Ho scelto la stessa posizione dell\'ultima volta: controlla il nome.'; }

  // mese: quello letto sul foglio; se non si legge, quello aperto nell'app (o il dopo, se i giorni non tornano)
  let anno = stato.anno, mese = stato.mese, meseDalFoglio = false;
  const giorniDi = (a, m) => new Date(a, m + 1, 0).getDate();
  if (meseLetto && meseLetto.mese >= 0) {
    mese = meseLetto.mese; meseDalFoglio = true;
    if (meseLetto.anno) anno = meseLetto.anno;
    else {
      // anno: quello che rende il mese più vicino a quello aperto nell'app
      const oggi = stato.anno * 12 + stato.mese;
      anno = [stato.anno - 1, stato.anno, stato.anno + 1].sort((a, b) => Math.abs(a * 12 + mese - oggi) - Math.abs(b * 12 + mese - oggi))[0];
    }
  } else if (giorniDi(anno, mese) !== ris.giorni) {
    const a2 = mese === 11 ? anno + 1 : anno, m2 = (mese + 1) % 12;
    if (giorniDi(a2, m2) === ris.giorni) { anno = a2; mese = m2; }
  }
  let correzioni = {}; // giorno -> turno cambiato a mano

  function disegna() {
    box.innerHTML = '';
    box.append(
      el('h2', {}, '📥 Turni dal PDF'),
      el('p', { class: 'sotto' }, `Ho trovato ${righe.length} dipendenti e ${ris.giorni} giorni. Niente viene salvato finché non premi "Salva".`));
    const etichetta = r => {
      if (r.nome) return el('span', { class: 'nome' }, r.nome);
      if (r.testo) return el('span', { class: 'nome nuovo' }, r.testo);
      const copia = el('canvas'); copia.width = r.img.width; copia.height = r.img.height; copia.getContext('2d').drawImage(r.img, 0, 0);
      return copia;
    };
    const rigaBottone = r => {
      const b = el('button', { class: 'riga' + (r.i === scelta ? ' scelta' : ''), onclick: () => { scelta = r.i; motivo = ''; correzioni = {}; tutti = false; trovatoDalNome = false; disegna(); } });
      b.append(etichetta(r), el('div', { class: 'striscia' }, r.turni.map(t => el('i', { style: `background:${COLORI[t] || COLORI['']}` }))));
      return b;
    };
    if (!tutti && scelta >= 0) {
      // solo la riga del dipendente scelto
      box.append(el('div', { class: 'passo' }, trovatoDalNome ? `1 · Ho trovato ${stato.dipendente} nel foglio` : `1 · La riga di ${stato.dipendente}`));
      box.append(el('div', { class: 'righe' }, rigaBottone(righe[scelta])));
      box.append(el('button', { class: 'link', onclick: async () => { await completaNomi(); tutti = true; disegna(); } }, 'Non è questa? Mostra tutti i nomi'));
    } else {
      box.append(el('div', { class: 'passo' }, `1 · Tocca la riga di ${stato.dipendente}`));
      if (motivo && scelta >= 0) box.append(el('div', { class: 'info', style: 'margin:0 0 8px' }, motivo));
      else if (scelta < 0 && righe.some(r => r.nome)) box.append(el('div', { class: 'info', style: 'margin:0 0 8px' }, `Non ho trovato ${stato.dipendente} tra i nomi letti: tocca la tua riga.`));
      const lista = el('div', { class: 'righe' });
      for (const r of righe) lista.append(rigaBottone(r));
      box.append(lista);
      if (scelta >= 0) setTimeout(() => { const s = lista.querySelector('.scelta'); if (s) s.scrollIntoView({ block: 'nearest' }); }, 0);
    }

    // mese
    box.append(el('div', { class: 'passo' }, meseDalFoglio ? '2 · Mese letto dal foglio (puoi cambiarlo)' : '2 · Di che mese è il foglio?'));
    const selMese = el('select', { onchange: e => { mese = +e.target.value; disegna(); } },
      T.MONTHS.map((n, i) => { const o = el('option', { value: i }, n); if (i === mese) o.selected = true; return o; }));
    const inAnno = el('input', { type: 'number', min: 2020, max: 2100, value: anno, inputmode: 'numeric', onchange: e => { anno = +e.target.value || anno; disegna(); } });
    box.append(el('div', { class: 'mese' }, selMese, inAnno));
    const gm = giorniDi(anno, mese);
    if (gm !== ris.giorni) box.append(el('div', { class: 'avviso' }, `Attenzione: il foglio ha ${ris.giorni} giorni, ma ${T.MONTHS[mese]} ne ha ${gm}. Controlla il mese.`));

    if (scelta < 0) {
      box.append(el('div', { class: 'bottoni' },
        el('button', { class: 'btn btn-ghost', onclick: chiudi }, 'Annulla'),
        el('button', { class: 'btn btn-primary', disabled: '' }, 'Scegli la riga')));
      return;
    }

    // anteprima del mese
    const r = righe[scelta];
    const vecchi = T.turniDi(stato.dipendente, anno, mese) || [];
    // il 104 lo segna l'operaio a mano e nel PDF non c'e': i giorni gia' segnati 104 restano 104
    const nuovi = Array.from({ length: gm }, (_, g) => g in correzioni ? correzioni[g] : (vecchi[g] === '104' ? '104' : (r.turni[g] ?? '')));
    const tenuti104 = nuovi.filter((t, g) => t === '104' && !(g in correzioni)).length;
    const dubbi = nuovi.filter((t, g) => !(g in correzioni) && t !== '104' && (t === '?' || r.dubbi[g])).length;
    box.append(el('div', { class: 'passo' }, `3 · Controlla ${T.MONTHS[mese]} ${anno} (tocca un giorno per correggerlo)`));
    const griglia = el('div', { class: 'grid' });
    const offset = (new Date(anno, mese, 1).getDay() + 6) % 7;
    for (let i = 0; i < offset; i++) griglia.append(el('div', { class: 'day empty' }));
    nuovi.forEach((t, g) => {
      const dubbio = !(g in correzioni) && t !== '104' && (t === '?' || r.dubbi[g]);
      const cambiato = vecchi.some(Boolean) && (vecchi[g] || '') !== (t === '?' ? '' : t);
      griglia.append(el('div', {
        class: 'day' + (t && t !== '?' ? ' ' + (t === '104' ? 'P' : t) : '') + (dubbio ? ' dubbio' : '') + (cambiato ? ' cambiato' : ''),
        onclick: () => { const att = t === '?' ? '' : t; correzioni[g] = CICLO[(CICLO.indexOf(att) + 1) % CICLO.length]; disegna(); }
      }, el('div', { class: 'd' }, String(g + 1)), el('div', { class: 'c' }, t || '·')));
    });
    box.append(el('div', { class: 'weekdays', html: '<div>Lun</div><div>Mar</div><div>Mer</div><div>Gio</div><div>Ven</div><div>Sab</div><div>Dom</div>' }), griglia);
    const conta = { M: 0, N: 0, F: 0, R: 0, '104': 0, FE: 0 }; nuovi.forEach(t => { if (conta[t] != null) conta[t]++; });
    box.append(el('div', { class: 'info' }, `${conta.M} mattine · ${conta.N} notti · ${conta.F} feste · ${conta.R} riposi` + (conta.FE ? ` · ${conta.FE} giorni di ferie` : '') + (conta['104'] ? ` · ${conta['104']} giorni 104` : '')));
    if (tenuti104) box.append(el('div', { class: 'info' }, tenuti104 === 1
      ? '💜 1 giorno con 104 lasciato com\'era (nel PDF non c\'è).'
      : `💜 ${tenuti104} giorni con 104 lasciati come sono (nel PDF non ci sono).`));
    if (dubbi) box.append(el('div', { class: 'avviso' }, dubbi === 1
      ? '1 giorno ha il bordo tratteggiato: sul foglio non è chiaro (casella colorata senza lettera o colore incerto). Guardalo sul PDF e toccalo per mettere il turno giusto.'
      : `${dubbi} giorni hanno il bordo tratteggiato: sul foglio non sono chiari (casella colorata senza lettera o colore incerto). Guardali sul PDF e toccali per mettere il turno giusto.`));
    const quantiCambiati = vecchi.some(Boolean) ? nuovi.filter((t, g) => (vecchi[g] || '') !== (t === '?' ? '' : t)).length : 0;
    if (vecchi.some(Boolean)) box.append(el('div', { class: 'info' }, quantiCambiati
      ? `Per ${T.MONTHS[mese]} avevi già dei turni: ne cambieranno ${quantiCambiati} (segnati con il pallino).`
      : `Per ${T.MONTHS[mese]} avevi già gli stessi turni: non cambia niente.`));

    box.append(el('div', { class: 'bottoni' },
      el('button', { class: 'btn btn-ghost', onclick: chiudi }, 'Annulla'),
      el('button', {
        class: 'btn btn-primary', onclick: () => {
          const daSalvare = nuovi.map(t => t === '?' ? '' : t);
          const f = leggiFirme(); f[stato.dipendente] = { firma: r.firma, indice: scelta }; localStorage.setItem(FIRME, JSON.stringify(f));
          T.salva(stato.dipendente, anno, mese, daSalvare);
          // tutto il foglio (tutti i colleghi) per la scheda "Squadra"
          if (T.salvaSquadra) {
            const aMese = anno, mMese = mese, mia = scelta;
            const foglio = () => righe.map((x, i) => {
              const io = i === mia;
              const nome = io ? stato.dipendente : (x.nome && x.nome !== stato.dipendente ? x.nome : null);
              const o = { nome, testo: io || nome ? '' : (x.testo || ''), turni: io ? daSalvare.slice() : x.turni.map(t => t === '?' ? '' : (t || '')) };
              if (!nome && !o.testo) { try { o.img = x.img.toDataURL('image/jpeg', 0.6); } catch (e) {} }
              return o;
            });
            T.salvaSquadra(aMese, mMese, foglio());
            // i nomi non ancora letti li leggo con calma dopo, senza far aspettare
            if (!nomiCompleti && ocr && nomiLetti) {
              ocr.miglioraNomi(tela, ris.righe, nomiLetti, T.dipendenti || [], () => {})
                .then(() => { applicaNomi(); nomiCompleti = true; T.salvaSquadra(aMese, mMese, foglio()); })
                .catch(e => console.warn(e));
            }
          }
          chiudi();
          T.toast(`✓ Turni di ${T.MONTHS[mese]} salvati`);
        }
      }, '✓ Salva nel calendario')));
  }
  disegna();
}
