// Meteo: scheda "Meteo" e iconcine del tempo nel calendario.
// Previsioni: Open-Meteo (gratis, senza chiave; dati CC BY 4.0, va citato).
// Nome del posto dalla posizione: BigDataCloud (gratis, senza chiave). Città scritta a mano: geocoding di Open-Meteo.
// La posizione viene arrotondata (circa 1 km) prima di mandarla ai servizi meteo.
(() => {
  const K_DATI = 'turni_meteo_v1';      // ultime previsioni scaricate
  const K_POS = 'turni_meteo_pos';      // { lat, lon, nome, fisso } (fisso = città scelta a mano)
  const K_ORARI = 'turni_meteo_orari';  // orari dei turni, per guardare il meteo delle ore giuste
  const ORARI_BASE = { M: [6.5, 14.5], N: [19, 7] }; // Mattina 6:30–14:30 (detto dal titolare il 15/12)
  const LIBERO = [8, 20];               // giorno libero: le ore di giorno
  const GIORNI = 7;                     // giorni nella lista e con l'iconcina nel calendario
  const VECCHIO = 30 * 60 * 1000;       // con la scheda aperta, dopo 30 minuti riscarico
  const VECCHIO_AVVIO = 60 * 60 * 1000; // all'apertura dell'app, dopo un'ora
  const NOMI = { M: 'Mattina', N: 'Notte', F: 'Festa', R: 'Riposo', '104': 'Permesso 104', FE: 'Ferie' };
  const CL = t => t === '104' ? 'P' : t;

  const leggi = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const scrivi = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const p2 = n => String(n).padStart(2, '0');
  const tondo = n => Math.round(n) === 0 ? 0 : Math.round(n); // niente "-0°"

  let dati = leggi(K_DATI);   // { quando, current, hourly, daily }
  let pos = leggi(K_POS);
  let orari = Object.assign({}, ORARI_BASE, leggi(K_ORARI) || {});
  if (orari.M[0] === 7 && orari.M[1] === 19) orari.M = ORARI_BASE.M; // vecchio orario provvisorio della prima versione
  let opz = { turnoDi: () => '', haDipendente: () => false, cambiato: () => {}, toast: () => {}, aperta: () => false };
  let caricando = false, errore = '', cercando = false, risultati = null;
  let aperto = null; // giorno aperto nella lista ("2026-12-17"): si vedono le sue ore
  let indice = {};

  function faiIndice() {
    indice = {};
    if (dati && dati.hourly) dati.hourly.time.forEach((t, i) => { indice[t] = i; });
  }
  faiIndice();

  // ---------- codici del tempo (WMO) ----------
  function descr(c) {
    if (c === 0) return 'Sereno';
    if (c === 1) return 'Quasi sereno';
    if (c === 2) return 'Poco nuvoloso';
    if (c === 3) return 'Coperto';
    if (c === 45 || c === 48) return 'Nebbia';
    if (c >= 51 && c <= 55) return 'Pioviggine';
    if (c === 56 || c === 57) return 'Pioviggine gelata';
    if (c === 61) return 'Pioggia debole';
    if (c === 63) return 'Pioggia';
    if (c === 65) return 'Pioggia forte';
    if (c === 66 || c === 67) return 'Pioggia gelata';
    if (c === 71) return 'Neve debole';
    if (c === 73) return 'Neve';
    if (c === 75) return 'Neve forte';
    if (c === 77) return 'Nevischio';
    if (c === 80) return 'Rovesci deboli';
    if (c === 81) return 'Rovesci';
    if (c === 82) return 'Rovesci forti';
    if (c === 85 || c === 86) return 'Rovesci di neve';
    if (c === 95) return 'Temporale';
    if (c === 96 || c === 99) return 'Temporale con grandine';
    return '';
  }
  const eNeve = c => (c >= 71 && c <= 77) || c === 85 || c === 86;
  function icona(c, giorno) {
    if (c <= 1) return giorno ? (c === 0 ? '☀️' : '🌤️') : '🌙';
    if (c === 2) return giorno ? '⛅' : '☁️';
    if (c === 3) return '☁️';
    if (c === 45 || c === 48) return '🌫️';
    if (c >= 95) return '⛈️';
    if (eNeve(c)) return '🌨️';
    if ((c >= 51 && c <= 55) || c === 61 || c === 80) return giorno ? '🌦️' : '🌧️';
    if (c >= 56) return '🌧️';
    return '·';
  }
  function tipo(c, giorno) {
    if (c >= 95) return 'temporale';
    if (eNeve(c)) return 'neve';
    if (c >= 51) return 'pioggia';
    if (c === 45 || c === 48) return 'nebbia';
    if (!giorno) return 'notte';
    if (c === 3) return 'coperto';
    return 'sole';
  }

  // ---------- ore di un turno e riassunto del tempo in quelle ore ----------
  const chiaveOra = (d, h) => {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h);
    return `${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(x.getDate())}T${p2(x.getHours())}:00`;
  };
  const lavoro = t => t === 'M' || t === 'N';
  const oreDi = t => lavoro(t) ? orari[t] : LIBERO;
  // orari anche con le mezz'ore (6.5 = 6:30): prendo ogni ora che il turno tocca, anche in parte
  const durataTurno = (a, b) => ((b - a + 24) % 24) || 24;
  function chiaviTurno(d, t) {
    const [a, b] = oreDi(t);
    const inizio = Math.floor(a), quante = Math.ceil(a + durataTurno(a, b)) - inizio;
    const r = [];
    for (let h = 0; h < quante; h++) r.push(chiaveOra(d, inizio + h));
    return r;
  }
  const fineTurno = (d, t) => { const [a, b] = oreDi(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, Math.round((a + durataTurno(a, b)) * 60)); };
  function riassunto(d, t) {
    if (!dati || !dati.hourly) return null;
    const idx = chiaviTurno(d, t).map(k => indice[k]).filter(i => i !== undefined);
    if (idx.length < 3) return null; // fuori dalle previsioni
    const H = dati.hourly;
    const r = { code: 0, tmin: 99, tmax: -99, prob: 0, mm: 0, mmOra: 0, raffica: 0, giorno: true };
    let notte = 0;
    idx.forEach(i => {
      r.code = Math.max(r.code, H.weather_code[i] || 0);
      r.tmin = Math.min(r.tmin, H.temperature_2m[i]);
      r.tmax = Math.max(r.tmax, H.temperature_2m[i]);
      r.prob = Math.max(r.prob, H.precipitation_probability[i] || 0);
      r.mm += H.precipitation[i] || 0;
      r.mmOra = Math.max(r.mmOra, H.precipitation[i] || 0);
      r.raffica = Math.max(r.raffica, H.wind_gusts_10m[i] || 0);
      if (!H.is_day[i]) notte++;
    });
    r.giorno = notte < idx.length / 2;
    return r;
  }
  function avvisi(r) {
    const a = [];
    if (r.code >= 95) a.push('temporale');
    else if (eNeve(r.code)) a.push('neve');
    if (r.tmin <= 0) a.push(`gelo (fino a ${tondo(r.tmin)}°)`);
    if (r.mmOra >= 4 || r.mm >= 15) a.push('pioggia forte');
    if (r.raffica >= 60) a.push(`vento forte (raffiche ${Math.round(r.raffica)} km/h)`);
    if (r.tmax >= 35) a.push(`caldo forte (fino a ${tondo(r.tmax)}°)`);
    return a;
  }

  const mezzanotte = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  const datiFreschi = () => dati && dati.hourly && Date.now() - dati.quando < 48 * 3600 * 1000;

  // iconcina per una casella del calendario (solo oggi e i prossimi giorni)
  function iconaGiorno(d, t) {
    if (!datiFreschi()) return '';
    const oggi = mezzanotte(new Date());
    const diff = Math.round((mezzanotte(d) - oggi) / 86400000);
    if (diff < 0 || diff >= GIORNI) return '';
    const r = riassunto(d, t);
    return r ? icona(r.code, r.giorno) : '';
  }

  // ---------- scarico ----------
  async function scarica(lat, lon) {
    const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
      '&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_gusts_10m' +
      '&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,wind_gusts_10m,is_day' +
      '&daily=sunrise,sunset&timezone=auto&forecast_days=9';
    const r = await fetch(u);
    if (!r.ok) throw new Error('meteo ' + r.status);
    return r.json();
  }
  async function nomePosto(lat, lon) {
    try {
      const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=it`);
      const j = await r.json();
      return j.city || j.locality || j.principalSubdivision || '';
    } catch (e) { return ''; }
  }
  function chiediPosizione() {
    return new Promise((ok, no) => {
      if (!navigator.geolocation) { no({ code: 0 }); return; }
      navigator.geolocation.getCurrentPosition(p => ok(p.coords), no, { enableHighAccuracy: false, timeout: 15000, maximumAge: 2 * 60 * 1000 });
    });
  }
  // il telefono ha già dato il permesso? (così chiedo la posizione senza far comparire nessuna domanda)
  async function permessoDato() {
    try { return (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted'; } catch (e) { return false; }
  }
  const lontano = (a, lat, lon) => Math.abs(a.lat - lat) + Math.abs(a.lon - lon) > 0.03; // circa 3 km

  // riguarda dove sei: se ti sei spostato (o il meteo è vecchio) lo riscarico subito
  let ultimoControllo = 0;
  async function controllaPosizione(ogni) {
    if (!pos || pos.fisso || caricando || !navigator.onLine) return;
    if (Date.now() - ultimoControllo < ogni) return;
    ultimoControllo = Date.now();
    let c;
    try { c = await chiediPosizione(); } catch (e) {
      // posizione non disponibile adesso: almeno non tengo un meteo troppo vecchio
      if (!dati || Date.now() - dati.quando > VECCHIO) aggiorna(false);
      return;
    }
    const lat = +c.latitude.toFixed(2), lon = +c.longitude.toFixed(2);
    if (lontano(pos, lat, lon) || !dati || Date.now() - dati.quando > VECCHIO) aggiorna(false, false, { lat, lon });
    else { pos.quando = Date.now(); scrivi(K_POS, pos); disegna(); }
  }

  // conGps: chiede di nuovo la posizione al telefono (solo se non è stata scelta una città a mano)
  // forzaGps: l'utente ha toccato "Usa la mia posizione" (anche se prima aveva scelto una città)
  // gia: posizione appena letta da controllaPosizione (non la richiedo di nuovo)
  async function aggiorna(conGps, forzaGps, gia) {
    if (caricando) return;
    caricando = true; errore = '';
    disegna();
    try {
      if (gia || !pos || forzaGps || (conGps && !pos.fisso)) {
        try {
          const c = gia ? { latitude: gia.lat, longitude: gia.lon } : await chiediPosizione();
          const lat = +c.latitude.toFixed(2), lon = +c.longitude.toFixed(2);
          const spostato = !pos || pos.fisso || lontano(pos, lat, lon);
          const nome = spostato || !pos.nome ? await nomePosto(lat, lon) : pos.nome;
          pos = { lat, lon, nome, fisso: false, quando: Date.now() };
          ultimoControllo = Date.now();
          scrivi(K_POS, pos);
        } catch (e) {
          if (!pos) { errore = e && e.code === 1 ? 'negata' : 'posizione'; return; }
          // posizione non disponibile adesso: uso l'ultima
          if (forzaGps) opz.toast(e && e.code === 1 ? 'Il telefono non dà la posizione all\'app' : 'Posizione non trovata: uso l\'ultima');
        }
      }
      if (!navigator.onLine) { errore = 'offline'; return; }
      const j = await scarica(pos.lat, pos.lon);
      dati = { quando: Date.now(), current: j.current, hourly: j.hourly, daily: j.daily };
      scrivi(K_DATI, dati);
      faiIndice();
      opz.cambiato();
    } catch (e) {
      console.error(e);
      errore = 'rete';
    } finally {
      caricando = false;
      disegna();
    }
  }

  async function cercaCitta(testo) {
    testo = (testo || '').trim();
    if (testo.length < 2) { opz.toast('Scrivi il nome della città'); return; }
    if (!navigator.onLine) { opz.toast('Serve internet'); return; }
    cercando = true; risultati = null; disegna();
    try {
      const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=6&language=it&format=json&name=' + encodeURIComponent(testo));
      const j = await r.json();
      // prima le città italiane
      risultati = (j.results || []).sort((a, b) => (b.country_code === 'IT') - (a.country_code === 'IT')).map(x => ({ lat: +x.latitude.toFixed(2), lon: +x.longitude.toFixed(2), nome: x.name, zona: [x.admin2 || x.admin1, x.country_code !== 'IT' ? x.country : ''].filter(Boolean).join(', ') }));
    } catch (e) { risultati = []; opz.toast('Ricerca non riuscita: riprova'); }
    cercando = false;
    disegna();
  }
  function scegliCitta(i) {
    const c = risultati && risultati[i];
    if (!c) return;
    pos = { lat: c.lat, lon: c.lon, nome: c.nome, fisso: true };
    scrivi(K_POS, pos);
    risultati = null; dati = null; faiIndice();
    aggiorna(false);
  }
  function usaGps() { aggiorna(true, true); }

  // ---------- disegno della scheda ----------
  const ora = ms => new Date(ms).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  const oraIso = s => s ? s.slice(11, 16).replace(/^0/, '') : '';
  const orario = h => Math.floor(h) + (h % 1 ? ':30' : '');
  const oreTurno = t => `${orario(orari[t][0])}–${orario(orari[t][1])}`;
  function nomeGiorno(d) {
    const oggi = mezzanotte(new Date());
    const diff = Math.round((mezzanotte(d) - oggi) / 86400000);
    if (diff === 0) return 'Oggi';
    if (diff === 1) return 'Domani';
    if (diff === -1) return 'Ieri';
    const s = d.toLocaleDateString('it-IT', { weekday: 'long' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function htmlInizio() {
    const neg = errore === 'negata';
    return `
      <div class="card me-intro">
        <div class="me-big">🌤️</div>
        <b>Il meteo dei tuoi turni</b>
        <p>${neg
          ? 'Il telefono non dà la posizione all\'app. Per darla: apri <b>Chrome › ⋮ › Impostazioni › Impostazioni sito › Posizione</b> e consenti il sito dei Turni. Poi tocca di nuovo il bottone.'
          : errore === 'posizione'
            ? 'Non riesco a trovare la posizione: controlla che la localizzazione del telefono sia accesa e riprova.'
            : 'Vedi che tempo fa dove sei e che tempo troverai in ogni tuo turno. La prima volta il telefono ti chiede il permesso per la posizione.'}</p>
        <button class="btn btn-primary" data-me="gps">📍 Usa la mia posizione</button>
      </div>
      ${htmlCerca(true)}`;
  }
  function htmlCerca(aperta) {
    const lista = cercando ? '<div class="me-nota">Cerco…</div>'
      : risultati ? (risultati.length
        ? risultati.map((c, i) => `<button class="me-citta" data-me="citta" data-i="${i}"><b>${esc(c.nome)}</b><small>${esc(c.zona)}</small></button>`).join('')
        : '<div class="me-nota">Nessuna città trovata.</div>') : '';
    return `
      <details class="card me-cerca"${aperta || risultati ? ' open' : ''}>
        <summary>${aperta ? 'Oppure scegli una città' : '🔎 Scegli un\'altra città'}</summary>
        <form class="me-form" data-me="cerca">
          <input type="search" name="q" placeholder="Es. Napoli" autocomplete="off" enterkeyhint="search">
          <button class="btn btn-ghost" type="submit">Cerca</button>
        </form>
        ${lista}
      </details>`;
  }

  function htmlOra() {
    const c = dati.current, giorno = !!c.is_day;
    const oggiK = chiaveOra(new Date(), 0).slice(0, 10);
    const di = dati.daily && dati.daily.time ? dati.daily.time.indexOf(oggiK) : -1;
    const alba = di >= 0 ? oraIso(dati.daily.sunrise[di]) : '', tram = di >= 0 ? oraIso(dati.daily.sunset[di]) : '';
    const vecchi = Date.now() - dati.quando > 3 * 3600 * 1000;
    return `
      <div class="card me-ora me-${tipo(c.weather_code, giorno)}">
        <div class="me-posto">
          <span>📍 ${esc(pos && pos.nome ? pos.nome : 'La tua posizione')}${pos && pos.fisso ? ' <small>(scelta a mano)</small>' : ''}</span>
          <button class="me-agg${caricando ? ' gira' : ''}" data-me="aggiorna" aria-label="Aggiorna il meteo">⟳</button>
        </div>
        <div class="me-grande">
          <span class="me-ico">${icona(c.weather_code, giorno)}</span>
          <span class="me-temp">${tondo(c.temperature_2m)}°</span>
        </div>
        <div class="me-descr">${descr(c.weather_code)} · percepita ${tondo(c.apparent_temperature)}°</div>
        <div class="me-dett">
          <span>💨 ${Math.round(c.wind_speed_10m)} km/h${c.wind_gusts_10m >= 40 ? ` (raffiche ${Math.round(c.wind_gusts_10m)})` : ''}</span>
          <span>💧 ${Math.round(c.relative_humidity_2m)}%</span>
          ${alba ? `<span>🌅 ${alba}</span><span>🌇 ${tram}</span>` : ''}
        </div>
        <div class="me-quando">${caricando ? 'Aggiorno…' : (vecchi ? '⚠️ ' : '') + 'Aggiornato ' + (mezzanotte(dati.quando).getTime() === mezzanotte(new Date()).getTime() ? 'alle ' : 'il ' + new Date(dati.quando).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) + ' alle ') + ora(dati.quando)}${errore === 'offline' ? ' · senza internet' : errore === 'rete' ? ' · aggiornamento non riuscito' : ''}${!caricando && pos && !pos.fisso && pos.quando ? '<br>📍 Posizione controllata alle ' + ora(pos.quando) : ''}</div>
      </div>`;
  }

  function htmlAvvisi() {
    if (!opz.haDipendente()) return '';
    const oggi = mezzanotte(new Date()), adesso = new Date();
    const righe = [];
    for (let k = -1; k <= 2; k++) {
      const d = new Date(oggi); d.setDate(oggi.getDate() + k);
      const t = opz.turnoDi(d);
      if (!lavoro(t) || fineTurno(d, t) <= adesso) continue;
      const r = riassunto(d, t);
      if (!r) continue;
      const a = avvisi(r);
      if (a.length) righe.push(`<li><b>${nomeGiorno(d)} · ${NOMI[t]}:</b> ${a.join(' · ')}</li>`);
    }
    if (!righe.length) return '<div class="me-ok">✓ Nessun avviso per i tuoi prossimi turni</div>';
    return `<div class="card me-avvisi"><b>⚠️ Attenzione nei tuoi turni</b><ul>${righe.join('')}</ul></div>`;
  }

  // ore che cadono in un mio turno, dal giorno prima di "da" fino ad "a" (per sottolinearle)
  function oreMie(da, a) {
    const mie = {};
    if (!opz.haDipendente()) return mie;
    for (let k = 0; k < 40; k++) {
      const x = mezzanotte(da); x.setDate(x.getDate() + k - 1);
      if (x > a) break;
      const t = opz.turnoDi(x);
      if (lavoro(t)) chiaviTurno(x, t).forEach(c => { mie[c] = t; });
    }
    return mie;
  }
  // una casella della striscia delle ore
  function cella(i, etichetta, mie, conVento) {
    const H = dati.hourly, t = mie[H.time[i]];
    const prob = H.precipitation_probability[i] || 0;
    return `<div class="me-h${t ? ' tu ' + t : ''}">
        <small>${etichetta}</small>
        <span class="i">${icona(H.weather_code[i], !!H.is_day[i])}</span>
        <b>${tondo(H.temperature_2m[i])}°</b>
        <small class="pr">${prob >= 20 ? '💧' + prob + '%' : '&nbsp;'}</small>
        ${conVento ? `<small class="ve">💨${Math.round(H.wind_gusts_10m[i] || 0)}</small>` : ''}
      </div>`;
  }
  const legenda = mie => Object.keys(mie).length ? '<div class="me-leg"><i class="M"></i> le ore dei tuoi turni</div>' : '';

  function htmlOre() {
    const H = dati.hourly, adesso = new Date();
    const da = indice[chiaveOra(adesso, adesso.getHours())];
    if (da === undefined) return '';
    const domani = new Date(adesso); domani.setDate(domani.getDate() + 1);
    const mie = oreMie(adesso, domani);
    let h = '';
    for (let i = da; i < Math.min(da + 24, H.time.length); i++) h += cella(i, i === da ? 'Ora' : H.time[i].slice(11, 13), mie, false);
    return `<div class="card me-blocco"><h3>Prossime ore</h3><div class="me-ore">${h}</div>${legenda(mie)}</div>`;
  }

  // il giorno aperto nella lista: tutte le sue ore (con la notte, fino alla fine del turno il mattino dopo)
  function htmlOreGiorno(d, t) {
    const H = dati.hourly;
    const da = indice[chiaveOra(d, 0)];
    if (da === undefined) return '';
    let n = 24;
    if (lavoro(t)) n = Math.max(24, Math.ceil((fineTurno(d, t) - d) / 3600000));
    const fine = Math.min(da + n, H.time.length);
    const mie = oreMie(d, new Date(d.getTime() + n * 3600000));
    // dove far partire la striscia: adesso (oggi), l'inizio del turno, oppure le 7
    const adesso = new Date();
    let vai = mezzanotte(d).getTime() === mezzanotte(adesso).getTime() ? adesso.getHours() : lavoro(t) ? Math.floor(oreDi(t)[0]) : 7;
    vai = Math.max(0, Math.min(vai, fine - da - 1));
    let h = '';
    for (let i = da; i < fine; i++) {
      const ora = H.time[i].slice(11, 13);
      const altroGiorno = H.time[i].slice(0, 10) !== H.time[da].slice(0, 10);
      const etich = altroGiorno && ora === '00'
        ? new Date(H.time[i]).toLocaleDateString('it-IT', { weekday: 'short' }) + ' 00'
        : ora;
      h += cella(i, etich, mie, true);
    }
    return `<div class="me-giorno-ore"><div class="me-ore" data-vai="${vai}">${h}</div>${legenda(mie)}<div class="me-leg">💧 probabilità di pioggia · 💨 raffiche di vento in km/h</div></div>`;
  }

  function htmlGiorni() {
    const oggi = mezzanotte(new Date()), haDip = opz.haDipendente();
    let h = '';
    for (let k = 0; k < GIORNI; k++) {
      const d = new Date(oggi); d.setDate(oggi.getDate() + k);
      const t = haDip ? opz.turnoDi(d) : '';
      const r = riassunto(d, t);
      if (!r) continue;
      const etich = t ? NOMI[t] : (haDip ? 'Nessun turno' : '');
      const sottoRiga = (lavoro(t) ? oreTurno(t) + ' · ' : '') + descr(r.code);
      const a = lavoro(t) ? avvisi(r) : [];
      const g = chiaveOra(d, 0).slice(0, 10), su = aperto === g;
      h += `<div class="me-riga${su ? ' aperta' : ''}" data-me="giorno" data-g="${g}" role="button" tabindex="0" aria-expanded="${su}">
        <div class="me-g"><b>${nomeGiorno(d)}</b><small>${d.getDate()} ${d.toLocaleDateString('it-IT', { month: 'short' })} <span class="me-fr">›</span></small></div>
        <div class="me-mezzo">${etich ? `<span class="me-t ${t ? CL(t) : 'vuoto'}">${etich}</span>` : ''}<small>${sottoRiga}</small></div>
        <span class="me-i">${icona(r.code, r.giorno)}</span>
        <div class="me-val"><b>${tondo(r.tmin)}° / ${tondo(r.tmax)}°</b>${r.prob >= 10 ? `<small>💧 ${r.prob}%</small>` : ''}<small>💨 ${Math.round(r.raffica)} km/h</small></div>
      </div>${a.length ? `<div class="me-avv-riga">⚠️ ${a.join(' · ')}</div>` : ''}${su ? htmlOreGiorno(d, t) : ''}`;
    }
    const titolo = haDip ? 'I tuoi turni' : 'Prossimi giorni';
    const sotto = (haDip ? 'Il tempo nelle ore di ogni turno; nei giorni liberi, dalle 8 alle 20. 💨 = raffiche di vento.' : 'Scegli il tuo nome nella scheda Turni per vedere il meteo dei tuoi turni.') + ' <b>Tocca un giorno per vederlo ora per ora.</b>';
    return `<div class="card me-blocco"><h3>${titolo}</h3><div class="me-sotto">${sotto}</div>${h}</div>`;
  }

  function disegna() {
    const box = document.getElementById('meteoCorpo');
    if (!box) return;
    let h;
    if (!dati || !dati.current) {
      if (caricando) h = '<div class="card me-intro"><div class="me-big gira">⟳</div><b>Cerco il meteo…</b></div>';
      else if (pos && errore) h = `<div class="card me-intro"><div class="me-big">📡</div><b>Meteo non disponibile</b><p>${errore === 'offline' ? 'Serve internet per scaricare le previsioni.' : 'Il servizio meteo non risponde: riprova tra poco.'}</p><button class="btn btn-primary" data-me="aggiorna">Riprova</button></div>${htmlCerca(false)}`;
      else h = htmlInizio();
    } else {
      h = htmlOra() + htmlAvvisi() + htmlOre() + htmlGiorni() + `
        ${pos && pos.fisso ? '<button class="btn btn-ghost me-gps" data-me="gps">📍 Usa la mia posizione</button>' : ''}
        ${htmlCerca(false)}
        <div class="me-piede">
          <div>Orari dei turni: Mattina ${oreTurno('M')} · Notte ${oreTurno('N')} <button data-me="orari">Cambia</button></div>
          <div>Previsioni: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a></div>
        </div>`;
    }
    // non ridisegno mentre si scrive nella ricerca (si perderebbe il testo)
    const campo = box.querySelector('.me-form input');
    const testo = campo ? campo.value : '';
    const fuoco = campo && document.activeElement === campo;
    const vecchiaCerca = box.querySelector('.me-cerca');
    const cercaAperta = vecchiaCerca && vecchiaCerca.open;
    box.innerHTML = h;
    const nuovaCerca = box.querySelector('.me-cerca');
    if (nuovaCerca && cercaAperta) nuovaCerca.open = true;
    const nuovo = box.querySelector('.me-form input');
    if (nuovo && testo) { nuovo.value = testo; if (fuoco) nuovo.focus(); }
    // la striscia del giorno aperto parte dall'ora giusta (adesso, inizio del turno o le 7)
    box.querySelectorAll('.me-ore[data-vai]').forEach(s => {
      const c = s.children[+s.dataset.vai];
      if (c) s.scrollLeft = c.offsetLeft - s.firstElementChild.offsetLeft;
    });
  }
  function apriGiorno(g) {
    aperto = aperto === g ? null : g;
    disegna();
    const dett = aperto && document.querySelector('#meteoCorpo .me-giorno-ore');
    if (dett) dett.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  // ---------- orari dei turni ----------
  function finestraOrari() {
    const velo = document.createElement('div');
    velo.className = 'velo-nome';
    const sel = (nome, v) => `<select name="${nome}">${Array.from({ length: 48 }, (_, k) => k / 2).map(h => `<option value="${h}"${h === v ? ' selected' : ''}>${p2(Math.floor(h))}:${h % 1 ? '30' : '00'}</option>`).join('')}</select>`;
    velo.innerHTML = `<div class="foglio">
      <h2>Orari dei turni</h2>
      <p>Servono per guardare il meteo nelle ore in cui lavori.</p>
      <div class="me-orari">
        <b>🌅 Mattina</b><span>dalle</span>${sel('m0', orari.M[0])}<span>alle</span>${sel('m1', orari.M[1])}
        <b>🌙 Notte</b><span>dalle</span>${sel('n0', orari.N[0])}<span>alle</span>${sel('n1', orari.N[1])}
      </div>
      <div class="bottoni"><button class="btn btn-ghost" data-x="no">Annulla</button><button class="btn btn-primary" data-x="ok">✓ Salva</button></div>
    </div>`;
    const chiudi = () => velo.remove();
    velo.addEventListener('click', e => {
      if (e.target === velo || (e.target.dataset && e.target.dataset.x === 'no')) { chiudi(); return; }
      if (e.target.dataset && e.target.dataset.x === 'ok') {
        const v = n => +velo.querySelector(`[name=${n}]`).value;
        if (v('m0') === v('m1') || v('n0') === v('n1')) { opz.toast('Inizio e fine non possono essere uguali'); return; }
        orari = { M: [v('m0'), v('m1')], N: [v('n0'), v('n1')] };
        scrivi(K_ORARI, orari);
        chiudi(); disegna(); opz.cambiato(); opz.toast('✓ Orari salvati');
      }
    });
    document.body.append(velo);
  }

  // ---------- tocchi nella scheda ----------
  function collega() {
    const box = document.getElementById('meteoCorpo');
    if (!box || box.dataset.collegato) return;
    box.dataset.collegato = '1';
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-me]');
      if (!b || b.tagName === 'FORM') return;
      const a = b.dataset.me;
      if (a === 'gps') usaGps();
      else if (a === 'aggiorna') { if (!navigator.onLine) opz.toast('Serve internet per aggiornare'); aggiorna(true); }
      else if (a === 'citta') scegliCitta(+b.dataset.i);
      else if (a === 'orari') finestraOrari();
      else if (a === 'giorno') apriGiorno(b.dataset.g);
    });
    box.addEventListener('keydown', e => {
      const r = e.target.closest && e.target.closest('[data-me="giorno"]');
      if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); apriGiorno(r.dataset.g); }
    });
    box.addEventListener('submit', e => {
      e.preventDefault();
      const q = e.target.querySelector('input');
      if (q) { q.blur(); cercaCitta(q.value); }
    });
  }

  // la scheda Meteo è stata aperta
  function apri() {
    collega();
    disegna();
    if (!pos || caricando || !navigator.onLine) return;
    if (pos.fisso) { if (!dati || Date.now() - dati.quando > VECCHIO) aggiorna(false); return; }
    controllaPosizione(60 * 1000); // ogni volta che apri la scheda (al massimo una volta al minuto)
  }

  function init(o) {
    Object.assign(opz, o || {});
    collega();
    disegna();
    // all'avvio e quando l'app torna davanti: se il permesso c'è già riguardo la posizione (senza domande),
    // altrimenti aggiorno solo un meteo vecchio con l'ultima posizione
    const controlla = async () => {
      if (opz.aperta()) { apri(); return; }
      if (!pos || caricando || !navigator.onLine) return;
      if (!pos.fisso && await permessoDato()) controllaPosizione(5 * 60 * 1000);
      else if (!dati || Date.now() - dati.quando > VECCHIO_AVVIO) aggiorna(false);
    };
    controlla();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') controlla(); });
    window.addEventListener('online', controlla);
  }

  // stile della scheda
  const css = document.createElement('style');
  css.textContent = `
    .p-meteo .dentro { height: auto; min-height: 100%; display: flex; flex-direction: column; gap: 10px; padding-bottom: 8px; }
    .me-intro { text-align: center; padding: 22px 18px; display: flex; flex-direction: column; align-items: center; gap: 6px; }
    .me-intro .me-big { font-size: 3rem; line-height: 1.1; }
    .me-intro b { font-size: 1.05rem; }
    .me-intro p { margin: 2px 0 8px; font-size: .86rem; color: var(--muted); line-height: 1.45; }
    .me-intro .btn { width: 100%; }
    .gira { display: inline-block; animation: me-gira 1s linear infinite; }
    @keyframes me-gira { to { transform: rotate(360deg); } }

    .me-ora { color: #fff; border: 0; padding: 14px 16px 12px; background: linear-gradient(160deg, #38bdf8, #2563eb); }
    .me-ora.me-notte { background: linear-gradient(160deg, #312e81, #0f172a); }
    .me-ora.me-coperto { background: linear-gradient(160deg, #94a3b8, #475569); }
    .me-ora.me-pioggia { background: linear-gradient(160deg, #64748b, #1e3a8a); }
    .me-ora.me-temporale { background: linear-gradient(160deg, #6d28d9, #1e1b4b); }
    .me-ora.me-neve { background: linear-gradient(160deg, #7dd3fc, #475569); }
    .me-ora.me-nebbia { background: linear-gradient(160deg, #a8a29e, #57534e); }
    .me-posto { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: .86rem; font-weight: 700; }
    .me-posto small { font-weight: 600; opacity: .8; }
    .me-agg { border: 0; background: rgba(255,255,255,.2); color: #fff; width: 34px; height: 34px; border-radius: 11px; font-size: 1.15rem; cursor: pointer; flex: none; }
    .me-agg.gira { animation: me-gira 1s linear infinite; }
    .me-grande { display: flex; align-items: center; gap: 10px; margin-top: 4px; }
    .me-ico { font-size: 3rem; line-height: 1; }
    .me-temp { font-size: 3.2rem; font-weight: 800; letter-spacing: -.04em; line-height: 1; }
    .me-descr { font-size: .95rem; font-weight: 700; margin-top: 4px; }
    .me-dett { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: .8rem; margin-top: 8px; opacity: .95; }
    .me-quando { font-size: .7rem; opacity: .8; margin-top: 8px; }

    .me-avvisi { border-color: var(--f-dot); background: var(--f-bg); color: var(--f-fg); font-size: .86rem; }
    .me-avvisi ul { margin: 6px 0 0; padding-left: 18px; line-height: 1.45; }
    .me-ok { font-size: .78rem; font-weight: 700; color: var(--n-fg); text-align: center; }

    .me-blocco h3 { margin: 0 0 8px; font-size: .8rem; font-weight: 800; }
    .me-sotto { font-size: .72rem; color: var(--muted); margin: -4px 0 6px; }
    .me-ore { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; margin: 0 -4px; padding: 0 4px 2px; overscroll-behavior-x: contain; }
    .me-ore::-webkit-scrollbar { display: none; }
    .me-h { flex: none; width: 50px; border-radius: 14px; background: var(--soft); padding: 7px 0 6px; display: flex; flex-direction: column; align-items: center; gap: 2px; border-bottom: 3px solid transparent; }
    .me-h small { font-size: .66rem; color: var(--muted); font-weight: 700; }
    .me-h .i { font-size: 1.25rem; line-height: 1.2; }
    .me-h b { font-size: .9rem; }
    .me-h .pr { font-size: .58rem; color: var(--r-fg); }
    .me-h.tu.M { border-bottom-color: var(--m-dot); } .me-h.tu.N { border-bottom-color: var(--n-dot); }
    .me-leg { font-size: .66rem; color: var(--muted); margin-top: 6px; display: flex; align-items: center; gap: 6px; }
    .me-leg i { width: 14px; height: 3px; border-radius: 2px; background: linear-gradient(90deg, var(--m-dot) 50%, var(--n-dot) 50%); }

    .me-riga { display: flex; align-items: center; gap: 10px; padding: 9px 0; border-top: 1px solid var(--border); }
    .me-sotto + .me-riga { border-top: 0; }
    .me-g { width: 68px; flex: none; display: flex; flex-direction: column; }
    .me-g b { font-size: .86rem; }
    .me-g small, .me-mezzo small, .me-val small { font-size: .68rem; color: var(--muted); }
    .me-mezzo { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 3px; }
    .me-t { font-size: .68rem; font-weight: 800; border-radius: 999px; padding: 2px 8px; background: var(--soft); color: var(--muted); white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
    .me-mezzo small { line-height: 1.3; }
    .me-t.M { background: var(--m-bg); color: var(--m-fg); } .me-t.N { background: var(--n-bg); color: var(--n-fg); }
    .me-t.F { background: var(--f-bg); color: var(--f-fg); } .me-t.R { background: var(--r-bg); color: var(--r-fg); }
    .me-t.P { background: var(--p-bg); color: var(--p-fg); } .me-t.FE { background: var(--fe-bg); color: var(--fe-fg); }
    .me-i { font-size: 1.5rem; flex: none; }
    .me-val { width: 84px; flex: none; text-align: right; display: flex; flex-direction: column; }
    .me-val small { white-space: nowrap; }
    .me-val b { font-size: .86rem; }
    .me-riga[data-me] { cursor: pointer; border-radius: 12px; transition: background .2s; }
    .me-riga[data-me]:active { background: var(--soft); }
    .me-riga.aperta { background: var(--soft); margin: 0 -8px; padding-left: 8px; padding-right: 8px; }
    .me-fr { display: inline-block; font-weight: 800; color: var(--primary); transition: transform .25s var(--curva); }
    .me-riga.aperta .me-fr { transform: rotate(90deg); }
    .me-giorno-ore { padding: 2px 0 10px; }
    .me-h .ve { font-size: .58rem; color: var(--muted); }
    .me-avv-riga { font-size: .72rem; font-weight: 700; color: var(--f-fg); background: var(--f-bg); border-radius: 10px; padding: 5px 9px; margin: -2px 0 6px; }

    .me-gps { width: 100%; }
    .me-cerca { padding: 0; }
    .me-cerca summary { padding: 12px 14px; font-size: .86rem; font-weight: 700; cursor: pointer; list-style: none; }
    .me-cerca summary::-webkit-details-marker { display: none; }
    .me-cerca[open] summary { padding-bottom: 6px; }
    .me-form { display: flex; gap: 8px; padding: 0 14px 12px; }
    .me-form input { flex: 1; min-width: 0; font: inherit; font-size: 1rem; padding: 10px 12px; border-radius: 13px; border: 1px solid var(--border); background: var(--soft); color: var(--text); outline: none; }
    .me-form input:focus { border-color: var(--primary); }
    .me-form .btn { padding: 10px 14px; }
    .me-citta { display: flex; flex-direction: column; align-items: flex-start; width: 100%; text-align: left; background: none; border: 0; border-top: 1px solid var(--border); padding: 10px 14px; color: var(--text); cursor: pointer; }
    .me-citta small { color: var(--muted); font-size: .72rem; }
    .me-nota { font-size: .8rem; color: var(--muted); padding: 0 14px 12px; }
    .me-piede { font-size: .7rem; color: var(--muted); text-align: center; line-height: 1.7; padding: 2px 0 4px; }
    .me-piede a { color: inherit; }
    .me-piede button { border: 0; background: none; color: var(--primary); font-weight: 800; font-size: .7rem; cursor: pointer; padding: 0 2px; }
    .me-orari { display: grid; grid-template-columns: auto auto 1fr auto 1fr; align-items: center; gap: 10px 8px; font-size: .86rem; }
    .me-orari span { color: var(--muted); font-size: .78rem; }
    .me-orari select { padding: 9px 30px 9px 10px; font-size: .92rem; background-position: right 8px center; }

    .day { position: relative; }
    .day .w { font-size: .78rem; line-height: 1; margin-top: 1px; pointer-events: none; }
    /* schermi bassi: le caselle sono basse, l'iconcina va nell'angolo */
    @media (max-height: 700px) { .day .w { position: absolute; top: 2px; right: 2px; font-size: .58rem; margin: 0; } }
  `;
  document.head.append(css);

  window.Meteo = { init, apri, disegna, iconaGiorno };
})();
