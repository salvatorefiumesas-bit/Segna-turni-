// Lettura delle scritte del foglio (nomi e mese) direttamente sul telefono, con Tesseract.
// I file del lettore stanno nell'app (cartella lib/ocr): niente viene mandato fuori.
// La prima volta il telefono scarica circa 5,5 MB, poi restano salvati.

const MESI = ['GENNAIO', 'FEBBRAIO', 'MARZO', 'APRILE', 'MAGGIO', 'GIUGNO', 'LUGLIO', 'AGOSTO', 'SETTEMBRE', 'OTTOBRE', 'NOVEMBRE', 'DICEMBRE'];

let lettore = null;
export async function preparaLettore(avanzamento) {
  if (lettore) return lettore;
  lettore = (async () => {
    const mod = await import('./lib/ocr/tesseract.esm.min.js');
    const Tesseract = mod.default || mod;
    const base = new URL('./lib/ocr/', import.meta.url).href;
    return Tesseract.createWorker('ita', 1, {
      workerPath: base + 'worker.min.js',
      corePath: base,
      langPath: base,
      workerBlobURL: false,
      gzip: true,
      logger: m => { if (avanzamento && m && typeof m.progress === 'number') avanzamento(m.status, m.progress); }
    });
  })();
  try { return await lettore; } catch (e) { lettore = null; throw e; }
}

// se qualcosa si blocca: chiudo il lettore, la volta dopo riparte da capo
export async function azzera() {
  const l = lettore; lettore = null;
  try { const w = await l; if (w) await w.terminate(); } catch (e) { /* niente */ }
}

// ---------- confronto tra parole (anche se il lettore sbaglia una lettera) ----------
export function pulisci(s) {
  return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
function distanza(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prec = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prec[j] + 1, cur[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prec = cur;
  }
  return prec[n];
}
function somigliaSecco(a, b) {
  const sa = a.replace(/ /g, ''), sb = b.replace(/ /g, '');
  if (!sa || !sb) return 0;
  return 1 - distanza(sa, sb) / Math.max(sa.length, sb.length);
}
// confronto anche con pezzi del testo letto (il lettore a volte aggiunge sporco prima o dopo il nome)
export function somiglia(a, b) {
  a = pulisci(a); b = pulisci(b);
  if (!a || !b) return 0;
  let best = somigliaSecco(a, b);
  const p = a.split(' ');
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j <= p.length; j++) {
    const pezzo = p.slice(i, j).join(' ');
    if (pezzo.replace(/ /g, '').length >= 3) best = Math.max(best, somigliaSecco(pezzo, b) - 0.02);
  }
  return best;
}
// il nome dell'elenco dell'app più simile a quello letto
// (vale solo se è chiaramente più simile degli altri nomi)
export function nomeDallElenco(letto, elenco) {
  let best = null, bv = 0, secondo = 0;
  for (const n of elenco) {
    const s = somiglia(letto, n);
    if (s > bv) { secondo = bv; bv = s; best = n; } else if (s > secondo) secondo = s;
  }
  if (bv < 0.95 && bv - secondo < 0.08) bv = Math.min(bv, 0.69);   // es. "ESPOSITO" da solo: G o D?
  return { nome: best, quanto: bv };
}

// ---------- preparo le immagini: grigio e contrasto pieno, così il colore della casella non disturba ----------
function contrasta(ctx, w, h) {
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < lum.length; i++) lum[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10;
  const ord = Array.from(lum).sort((a, b) => a - b);
  const scuro = ord[Math.floor(ord.length * 0.03)], fondo = ord[Math.floor(ord.length * 0.6)];
  const k = 255 / Math.max(20, fondo - scuro);
  for (let i = 0; i < lum.length; i++) {
    const v = Math.max(0, Math.min(255, (lum[i] - scuro) * k));
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

// ritaglia l'interno di un quadrilatero (senza i bordi della casella)
function interno(tela, quad, alt, netto = true, margine = 0.1) {
  const xs = quad.map(p => p[0]), ys = quad.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const w = x1 - x0, h = y1 - y0;
  const sx = x0 + w * 0.03, sy = y0 + h * margine, sw = w * 0.94, sh = h * (1 - 2 * margine);
  const c = document.createElement('canvas');
  c.height = alt; c.width = Math.round(sw * alt / sh);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.filter = 'blur(0.8px)';           // toglie la grana della scansione sui colori scuri
  ctx.drawImage(tela, sx, sy, sw, sh, 0, 0, c.width, c.height);
  ctx.filter = 'none';
  contrasta(ctx, c.width, c.height);
  if (!netto) return c;
  // bianco e nero netto, e tolgo i pezzi di bordo della casella (righe scure quasi intere)
  const img = ctx.getImageData(0, 0, c.width, c.height), d = img.data, W = c.width;
  for (let i = 0; i < d.length; i += 4) { const v = d[i] < 128 ? 0 : 255; d[i] = d[i + 1] = d[i + 2] = v; }
  for (let y = 0; y < c.height; y++) {
    let neri = 0; for (let x = 0; x < W; x++) if (!d[(y * W + x) * 4]) neri++;
    if (neri > W * 0.5) for (let x = 0; x < W; x++) { const k = (y * W + x) * 4; d[k] = d[k + 1] = d[k + 2] = 255; }
  }
  for (let x = 0; x < W; x++) {
    let neri = 0; for (let y = 0; y < c.height; y++) if (!d[(y * W + x) * 4]) neri++;
    if (neri > c.height * 0.85) for (let y = 0; y < c.height; y++) { const k = (y * W + x) * 4; d[k] = d[k + 1] = d[k + 2] = 255; }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function righeTsv(tsv) {
  const righe = new Map();
  for (const r of (tsv || '').split('\n')) {
    const p = r.split('\t');
    if (p.length < 12 || p[0] !== '5') continue;           // 5 = parola
    const testo = p.slice(11).join('\t').trim(); if (!testo) continue;
    const chiave = p[2] + '.' + p[3] + '.' + p[4];
    const x = +p[6], y = +p[7], w = +p[8], h = +p[9], conf = +p[10];
    const r0 = righe.get(chiave) || { parole: [], y0: 1e9, y1: -1, conf: [] };
    r0.parole.push(testo); r0.y0 = Math.min(r0.y0, y); r0.y1 = Math.max(r0.y1, y + h); r0.conf.push(conf);
    righe.set(chiave, r0);
  }
  return [...righe.values()].map(r => ({ testo: r.parole.join(' '), cy: (r.y0 + r.y1) / 2, conf: r.conf.reduce((a, b) => a + b, 0) / r.conf.length }));
}

export let ultimaImmagine = null; // solo per le prove
export const ritaglioNome = (tela, quad, netto) => interno(tela, quad, 70, netto); // solo per le prove

// ---------- i nomi: li impilo in un'unica immagine e la leggo una volta sola ----------
// Risultato per ogni riga: { testo, conf, nome (dall'elenco dell'app, se somiglia), quanto }
// cerca = nome del dipendente scelto: se lo trovo subito con sicurezza, mi fermo (gli altri nomi li
// rileggo meglio solo se servono, con miglioraNomi)
export async function leggiNomi(tela, righe, elenco = [], avanzamento, cerca = null) {
  const w = await preparaLettore(avanzamento);
  const valuta = valutatore(elenco);
  const insieme = (await leggiNomiInsieme(tela, righe, w)).map(r => valuta(r.testo, r.conf));
  if (cerca) {
    const trovati = insieme.filter(r => r.nome === cerca && r.quanto >= 0.9);
    if (trovati.length === 1) return { nomi: insieme, completo: false };
  }
  await miglioraNomi(tela, righe, insieme, elenco, avanzamento);
  return { nomi: insieme, completo: true };
}

// ogni nome dell'elenco può stare su una sola riga: se due righe dicono lo stesso nome,
// lo tiene la più simile e l'altra si cerca un nome tra quelli rimasti liberi
function senzaDoppioni(insieme, elenco) {
  for (let giro = 0; giro < 3; giro++) {
    const per = {};
    insieme.forEach((r, i) => { if (r.nome) (per[r.nome] = per[r.nome] || []).push(i); });
    let cambiato = false;
    for (const nome in per) {
      if (per[nome].length < 2) continue;
      const ord = per[nome].sort((a, b) => insieme[b].quanto - insieme[a].quanto);
      const presi = new Set(insieme.map(r => r.nome).filter(Boolean));
      for (const i of ord.slice(1)) {
        const m = nomeDallElenco(insieme[i].testo, elenco.filter(n => !presi.has(n)));
        insieme[i] = { ...insieme[i], nome: m.quanto >= 0.7 ? m.nome : null, quanto: m.quanto };
        if (insieme[i].nome) presi.add(insieme[i].nome);
        cambiato = true;
      }
    }
    if (!cambiato) break;
  }
}

function valutatore(elenco) {
  return (testo, conf) => {
    const m = nomeDallElenco(testo, elenco);
    return { testo, conf, nome: m.quanto >= 0.7 ? m.nome : null, quanto: m.quanto };
  };
}

// rilegge uno alla volta, in più modi, i nomi non chiari (modifica "insieme")
export async function miglioraNomi(tela, righe, insieme, elenco = [], avanzamento) {
  const w = await preparaLettore(avanzamento);
  const valuta = valutatore(elenco);
  const meglio = (a, b) => {
    if (!a) return b; if (!b) return a;
    if (!!a.nome !== !!b.nome) return a.nome ? a : b;
    if (a.nome) return a.quanto >= b.quanto ? a : b;
    return a.conf >= b.conf ? a : b;
  };
  await w.setParameters({ tessedit_pageseg_mode: '7' });
  for (let i = 0; i < righe.length; i++) {
    let r = insieme[i];
    // già chiaro: nome dell'elenco quasi uguale, oppure nome nuovo letto con sicurezza (es. "GAS")
    if ((r.nome && r.quanto >= 0.9) || (!r.nome && r.conf >= 85 && pulisci(r.testo).length >= 3)) continue;
    for (const [netto, margine] of [[true, 0.14], [true, 0.05], [false, 0.1], [false, 0.03]]) {
      const { data } = await w.recognize(interno(tela, righe[i].nomeQ, 70, netto, margine), {}, { text: true });
      r = meglio(r, valuta((data.text || '').replace(/\s+/g, ' ').trim(), data.confidence || 0));
      if (r.nome && r.quanto >= 0.9) break;
    }
    insieme[i] = r;
    if (avanzamento) avanzamento('nomi', (i + 1) / righe.length);
  }
  senzaDoppioni(insieme, elenco);
  return insieme;
}

// i nomi visti dall'app (solo per le prove)
export async function leggiNomiTutti(tela, righe, elenco) { return (await leggiNomi(tela, righe, elenco)).nomi; }

async function leggiNomiInsieme(tela, righe, w) {
  const ALT = 64, SPAZIO = 26;
  const pezzi = righe.map(r => interno(tela, r.nomeQ, ALT));
  const larg = Math.max(...pezzi.map(p => p.width)) + 40;
  const c = document.createElement('canvas');
  c.width = larg; c.height = pezzi.length * (ALT + SPAZIO) + SPAZIO;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  pezzi.forEach((p, i) => ctx.drawImage(p, 20, SPAZIO + i * (ALT + SPAZIO)));
  ultimaImmagine = c;
  await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
  const { data } = await w.recognize(c, {}, { tsv: true, text: true });
  const letti = righeTsv(data.tsv);
  return righe.map((_, i) => {
    const centro = SPAZIO + i * (ALT + SPAZIO) + ALT / 2;
    const qui = letti.filter(l => Math.abs(l.cy - centro) < (ALT + SPAZIO) / 2);
    return { testo: qui.map(l => l.testo).join(' ').trim(), conf: qui.length ? Math.min(...qui.map(l => l.conf)) : 0 };
  });
}

// ---------- il mese: dal titolo ("DICEMBRE") e dalle date in testa alla tabella ("1/12", "2/12"…) ----------
export async function leggiMese(tela, ris, avanzamento) {
  const w = await preparaLettore(avanzamento);
  const primo = ris.righe[0];
  const yFine = Math.min(...primo.nomeQ.map(p => p[1]));
  const xIn = Math.max(0, Math.min(...primo.nomeQ.map(p => p[0])) - 10);
  const xFin = Math.min(tela.width, Math.max(...primo.celle[primo.celle.length - 1].q.map(p => p[0])) + 10);
  const h = Math.max(40, yFine), larg = xFin - xIn;
  const k = Math.min(1, 1700 / larg);
  const c = document.createElement('canvas'); c.width = Math.round(larg * k); c.height = Math.round(h * k);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(tela, xIn, 0, larg, h, 0, 0, c.width, c.height);
  contrasta(ctx, c.width, c.height);
  await w.setParameters({ tessedit_pageseg_mode: '11' });
  const { data } = await w.recognize(c, {}, { text: true });
  const testo = data.text || '';
  // date tipo 1/12: il secondo numero è il mese
  const conta = {};
  for (const m of testo.matchAll(/\b(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\b/g)) {
    const g = +m[1], ms = +m[2];
    if (g >= 1 && g <= 31 && ms >= 1 && ms <= 12) conta[ms] = (conta[ms] || 0) + 1;
  }
  let meseDate = -1, voti = 0;
  for (const k2 in conta) if (conta[k2] > voti) { voti = conta[k2]; meseDate = +k2 - 1; }
  // nome del mese
  let meseNome = -1, sv = 0;
  for (const parola of pulisci(testo).split(' ')) {
    if (parola.length < 4) continue;
    MESI.forEach((n, i) => { const s = somiglia(parola, n); if (s > sv && s >= 0.75) { sv = s; meseNome = i; } });
  }
  const anni = [...testo.matchAll(/\b(20[2-9]\d)\b/g)].map(m => +m[1]);
  const anno = anni.length ? anni[0] : null;
  let mese = -1, come = '';
  if (meseNome >= 0 && (meseDate < 0 || meseDate === meseNome || voti < 4)) { mese = meseNome; come = 'nome'; }
  else if (meseDate >= 0 && voti >= 4) { mese = meseDate; come = 'date'; }
  else if (meseNome >= 0) { mese = meseNome; come = 'nome'; }
  return { mese, anno, come, testo };
}
