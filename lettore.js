// Lettore del PDF dei turni dell'azienda.
// Tutto avviene sul telefono: il PDF non viene mandato a nessuno.
// Il foglio è una tabella: una riga per dipendente, una colonna per giorno.
// Il turno si capisce dal COLORE della casella:
//   verde = N (notte), blu = R (riposo), rosso = F (festa, spesso senza lettera),
//   bianco / giallo / arancio con la lettera = M (mattina), bianco vuoto = nessun turno.

const LARGHEZZA = 2400; // larghezza in pixel a cui si disegna la pagina

// ---------- 1. Dal PDF a un'immagine ----------
export async function disegnaPdf(dati) {
  const pdfjs = await import('./lib/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./lib/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: dati }).promise;
  const pagina = await doc.getPage(1);
  const v1 = pagina.getViewport({ scale: 1 });
  const vp = pagina.getViewport({ scale: LARGHEZZA / Math.max(v1.width, v1.height) });
  const tela = document.createElement('canvas');
  tela.width = Math.round(vp.width); tela.height = Math.round(vp.height);
  const ctx = tela.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, tela.width, tela.height);
  await pagina.render({ canvasContext: ctx, viewport: vp }).promise;
  doc.destroy();
  return tela;
}

// Da una foto (jpg/png) a un'immagine della stessa misura
export async function disegnaFoto(file) {
  const bmp = await createImageBitmap(file);
  const k = LARGHEZZA / Math.max(bmp.width, bmp.height);
  const tela = document.createElement('canvas');
  tela.width = Math.round(bmp.width * k); tela.height = Math.round(bmp.height * k);
  tela.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0, tela.width, tela.height);
  return tela;
}

// ---------- 2. Trovare le linee della tabella ----------
// Una linea è una striscia sottile più scura di quello che ha intorno (sopra e sotto, o a destra e sinistra).
function grigi(img) {
  const { data, width: W, height: H } = img;
  const L = new Uint8ClampedArray(W * H);
  for (let i = 0, j = 0; j < L.length; i += 4, j++) L[j] = (data[i] * 3 + data[i + 1] * 6 + data[i + 2]) / 10;
  return L;
}

function picchi(profilo, soglia, finestra) {
  const out = [];
  for (let i = finestra; i < profilo.length - finestra; i++) {
    const v = profilo[i];
    if (v < soglia) continue;
    let max = true;
    for (let k = -finestra; k <= finestra && max; k++) if (profilo[i + k] > v || (profilo[i + k] === v && k < 0)) max = false;
    if (max) out.push(i);
  }
  return out;
}

// direzione 'v' = linee verticali (colonne), 'o' = linee orizzontali (righe)
function lineeIn(L, W, H, direzione) {
  const K = 4;                                   // distanza dei vicini
  const SCARTO = 7;                              // quanto più scura deve essere la linea
  const lungo = direzione === 'v' ? W : H;      // asse su cui cerco le linee
  const corto = direzione === 'v' ? H : W;      // asse lungo cui divido in fasce
  const fascia = Math.max(40, Math.round(corto / 30));
  const fasce = [];
  for (let s = 0; s + fascia <= corto; s += fascia) {
    const prof = new Float32Array(lungo);
    for (let t = s; t < s + fascia; t++) {
      for (let p = K; p < lungo - K; p++) {
        let c, a, b;
        if (direzione === 'v') { const r = t * W; c = L[r + p]; a = L[r + p - K]; b = L[r + p + K]; }
        else { c = L[p * W + t]; a = L[(p - K) * W + t]; b = L[(p + K) * W + t]; }
        // pixel "di linea": più scuro di entrambi i vicini. Le lettere occupano solo un pezzo
        // della fascia, le linee la attraversano tutta.
        if (Math.min(a, b) - c > SCARTO) prof[p] += 1;
      }
    }
    for (let p = 0; p < lungo; p++) prof[p] /= fascia;
    fasce.push({ centro: s + fascia / 2, picchi: picchi(prof, 0.6, 5) });
  }
  // unisco i picchi delle fasce in linee (la scansione può essere un po' storta)
  const usati = fasce.map(f => new Uint8Array(f.picchi.length));
  const ordine = fasce.map((f, i) => i).sort((a, b) => fasce[b].picchi.length - fasce[a].picchi.length);
  const linee = [];
  const TOLL = 7;
  for (const i0 of ordine) {
    fasce[i0].picchi.forEach((p0, k0) => {
      if (usati[i0][k0]) return;
      const punti = [[fasce[i0].centro, p0]]; usati[i0][k0] = 1;
      for (const verso of [1, -1]) {
        let ult = p0, salto = 0;
        for (let i = i0 + verso; i >= 0 && i < fasce.length; i += verso) {
          let best = -1, bd = TOLL + 1;
          fasce[i].picchi.forEach((p, k) => { const d = Math.abs(p - ult); if (!usati[i][k] && d < bd) { bd = d; best = k; } });
          if (best < 0) { if (++salto > 6) break; continue; }
          salto = 0; usati[i][best] = 1; ult = fasce[i].picchi[best];
          punti.push([fasce[i].centro, ult]);
        }
      }
      if (punti.length < 3) return;
      // retta pos = a + b * t (minimi quadrati)
      const n = punti.length; let st = 0, sp = 0, stt = 0, stp = 0;
      for (const [t, p] of punti) { st += t; sp += p; stt += t * t; stp += t * p; }
      const den = n * stt - st * st;
      const b = den ? (n * stp - st * sp) / den : 0, a = (sp - b * st) / n;
      if (Math.abs(b) > 0.05) return; // troppo storta: non è una linea della tabella
      const tmin = Math.min(...punti.map(q => q[0])) - fascia / 2, tmax = Math.max(...punti.map(q => q[0])) + fascia / 2;
      linee.push({ a, b, n, tmin, tmax });
    });
  }
  return linee;
}

// ---------- 3. Colore di una casella ----------
// colore di un pixel in base alla tinta (gradi sul cerchio dei colori)
function classePixel(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), sat = max - min;
  if (sat < 28 || sat < max * 0.16) return 'bianco';
  let h;
  if (max === r) h = 60 * (((g - b) / sat) % 6);
  else if (max === g) h = 60 * ((b - r) / sat + 2);
  else h = 60 * ((r - g) / sat + 4);
  if (h < 0) h += 360;
  if (h < 16 || h >= 320) return 'rosso';
  if (h < 75) return 'giallo';      // giallo e arancio
  if (h < 170) return 'verde';
  if (h < 270) return 'blu';
  return 'altro';
}

function analizzaCasella(img, L, quad) {
  // quad = 4 angoli [x,y] (alto-sx, alto-dx, basso-dx, basso-sx); guardo solo la parte interna
  const { data, width: W } = img;
  const conta = { bianco: 0, blu: 0, rosso: 0, verde: 0, giallo: 0, altro: 0 };
  const lum = [];
  const N = 14;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const u = 0.18 + 0.64 * i / N, v = 0.18 + 0.64 * j / N;
    const x = Math.round((1 - v) * ((1 - u) * quad[0][0] + u * quad[1][0]) + v * ((1 - u) * quad[3][0] + u * quad[2][0]));
    const y = Math.round((1 - v) * ((1 - u) * quad[0][1] + u * quad[1][1]) + v * ((1 - u) * quad[3][1] + u * quad[2][1]));
    const k = (y * W + x) * 4;
    conta[classePixel(data[k], data[k + 1], data[k + 2])]++;
    lum.push(L[y * W + x]);
  }
  lum.sort((a, b) => a - b);
  // inchiostro = pixel molto più scuri del fondo della casella (soglia adattata al contrasto del foglio)
  const fondo = lum[Math.floor(lum.length * 0.7)], buio = lum[Math.floor(lum.length * 0.01)];
  const scuri = fondo - buio < 40 ? 0 : lum.filter(v => v < fondo - Math.max(35, (fondo - buio) * 0.45)).length / lum.length;
  let colore = 'bianco', max = -1;
  for (const c of ['blu', 'rosso', 'verde', 'giallo']) if (conta[c] > max) { max = conta[c]; colore = c; }
  const tot = lum.length;
  if (max < tot * 0.35) colore = 'bianco';
  return { colore, quota: (colore === 'bianco' ? conta.bianco : max) / tot, inchiostro: scuri };
}

const TURNO = { verde: 'N', blu: 'R', rosso: 'F', giallo: 'M' };

// ---------- 4. Lettura completa ----------
export function leggiTabella(tela) {
  const W = tela.width, H = tela.height;
  const img = tela.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H);
  const L = grigi(img);
  let vert = lineeIn(L, W, H, 'v');   // x = a + b*y
  let oriz = lineeIn(L, W, H, 'o');   // y = a + b*x

  // tengo le linee abbastanza lunghe e tolgo i doppioni
  const lunghe = (ls, quanto) => {
    const lmax = Math.max(...ls.map(l => l.tmax - l.tmin));
    return ls.filter(l => l.tmax - l.tmin > lmax * quanto);
  };
  vert = lunghe(vert, 0.3); oriz = lunghe(oriz, 0.3);
  const yMid = H / 2, xMid = W / 2;
  vert.sort((p, q) => (p.a + p.b * yMid) - (q.a + q.b * yMid));
  oriz.sort((p, q) => (p.a + p.b * xMid) - (q.a + q.b * xMid));
  const senzaDoppi = (ls, pos) => ls.filter((l, i) => i === 0 || pos(l) - pos(ls[i - 1]) > 10);
  vert = senzaDoppi(vert, l => l.a + l.b * yMid);
  oriz = senzaDoppi(oriz, l => l.a + l.b * xMid);

  // colonne dei giorni: la serie più lunga di colonne di larghezza simile
  const xs = vert.map(l => l.a + l.b * yMid);
  const larg = xs.slice(1).map((x, i) => x - xs[i]);
  const med = [...larg].sort((a, b) => a - b)[Math.floor(larg.length / 2)];
  let migliore = [0, -1], inizio = 0;
  for (let i = 0; i <= larg.length; i++) {
    const ok = i < larg.length && larg[i] > med * 0.6 && larg[i] < med * 1.5;
    if (!ok) { if (i - inizio > migliore[1] - migliore[0] + 1) migliore = [inizio, i - 1]; inizio = i + 1; }
  }
  const [c0, c1] = migliore;               // colonne c0..c1 (colonna i = tra vert[i] e vert[i+1])
  if (c1 < c0 || c0 < 1) throw new Error('tabella');
  const giorni = c1 - c0 + 1;
  // colonna dei nomi: quella subito a sinistra dei giorni
  const vNomeSx = vert[c0 - 1], vNomeDx = vert[c0];
  const vFine = vert[c1 + 1];

  // incrocio tra una verticale e un'orizzontale
  const incrocio = (v, o) => {
    // x = v.a + v.b*y ; y = o.a + o.b*x
    const y = (o.a + o.b * v.a) / (1 - o.b * v.b);
    return [v.a + v.b * y, y];
  };

  // righe: solo le orizzontali che attraversano la zona dei giorni
  const xIn = xs[c0], xFin = xs[c1 + 1];
  const orizT = oriz.filter(o => o.tmin < xIn + (xFin - xIn) * 0.3 && o.tmax > xFin - (xFin - xIn) * 0.3);
  const righe = [];
  for (let r = 0; r + 1 < orizT.length; r++) {
    const su = orizT[r], giu = orizT[r + 1];
    const h = (giu.a + giu.b * xMid) - (su.a + su.b * xMid);
    if (h < 12) continue;
    const nomeQ = [incrocio(vNomeSx, su), incrocio(vNomeDx, su), incrocio(vNomeDx, giu), incrocio(vNomeSx, giu)];
    const nome = analizzaCasella(img, L, nomeQ);
    const celle = [];
    for (let c = c0; c <= c1; c++) {
      const q = [incrocio(vert[c], su), incrocio(vert[c + 1], su), incrocio(vert[c + 1], giu), incrocio(vert[c], giu)];
      const a = analizzaCasella(img, L, q);
      const scritta = a.inchiostro > 0.03;
      let turno = TURNO[a.colore] || '', sicuro = a.quota > 0.55;
      if (a.colore === 'bianco') turno = scritta ? 'M' : '';
      // giallo/arancio senza lettera: non so cosa sia, lo deve dire il titolare
      if (a.colore === 'giallo' && !scritta) { turno = '?'; sicuro = false; }
      celle.push({ turno, colore: a.colore, sicuro, scritta, q });
    }
    const piene = celle.filter(c => c.turno).length;
    const haNome = nome.colore !== 'bianco' || nome.inchiostro > 0.03;
    const tuttiUguali = celle.every(c => c.turno === celle[0].turno);   // es. la fascia blu sopra la tabella
    // le righe d'intestazione (date, giorni della settimana) hanno solo caselle bianche con scritta
    const colorate = celle.filter(c => c.colore !== 'bianco' && c.sicuro).length;
    righe.push({ nomeQ, haNome, piene, tuttiUguali, colorate, celle, altezza: h });
  }
  // righe dei dipendenti: con il nome e con la maggior parte dei giorni compilati
  const dipendenti = righe.filter(r => r.colorate >= 3 && !r.tuttiUguali && r.piene >= giorni * 0.5);
  return { giorni, righe: dipendenti, tutte: righe, larghezza: W, altezza: H, angoli: [incrocio(vNomeSx, orizT[0] || oriz[0]), incrocio(vFine, orizT[orizT.length - 1] || oriz[oriz.length - 1])] };
}

// ritaglio dell'immagine di una casella (per mostrare il nome)
export function ritaglio(tela, quad, altezza = 44) {
  const xs = quad.map(p => p[0]), ys = quad.map(p => p[1]);
  const x0 = Math.max(0, Math.min(...xs)), y0 = Math.max(0, Math.min(...ys));
  const w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  const c = document.createElement('canvas');
  c.height = altezza; c.width = Math.round(w * altezza / h);
  c.getContext('2d').drawImage(tela, x0, y0, w, h, 0, 0, c.width, c.height);
  return c;
}
