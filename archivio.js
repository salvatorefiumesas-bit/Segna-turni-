// Archivio dei turni in comune (Firebase, piano gratuito).
// L'amministratore manda il foglio del mese (tutte le righe: nome + turni); ogni telefono lo scarica
// e riempie da solo il calendario del proprio nome.
// Niente librerie: solo richieste dirette a Firestore e all'accesso di Firebase.
// Qui NON ci sono segreti: la "apiKey" di Firebase è un identificativo pubblico; la sicurezza la fanno
// le regole del database (scrive solo l'account dell'amministratore, protetto dal codice scelto da lui).
(function () {
  const PROGETTO = 'turni-manutenzione-app';
  const CHIAVE = 'AIzaSyAvBF7G7wViAXAxVyHOpyvK7SDlLyZ48EA';
  const EMAIL_ADMIN = 'amministratore@turni-manutenzione.example';
  const DB = `https://firestore.googleapis.com/v1/projects/${PROGETTO}/databases/(default)/documents`;
  const AUTH = 'https://identitytoolkit.googleapis.com/v1/accounts';

  const due = n => String(n).padStart(2, '0');
  const idMese = (anno, mese0) => `${anno}-${due(mese0 + 1)}`;

  // risposta d'errore di Firebase → frase semplice
  function errore(codice) {
    const c = String(codice || '');
    if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND/.test(c)) return 'Codice sbagliato.';
    if (/TOO_MANY_ATTEMPTS/.test(c)) return 'Troppi tentativi: riprova tra qualche minuto.';
    if (/WEAK_PASSWORD/.test(c)) return 'Il codice deve avere almeno 6 caratteri.';
    if (/EMAIL_EXISTS/.test(c)) return 'Il codice è già stato creato: scrivi quello.';
    if (/USER_DISABLED/.test(c)) return 'Accesso disattivato.';
    if (/PERMISSION_DENIED|403/.test(c)) return 'Permesso negato: rientra con il codice.';
    if (/rete|Failed to fetch|NetworkError/i.test(c)) return 'Serve internet: controlla la connessione.';
    return 'Qualcosa non ha funzionato (' + c.split(':')[0].trim() + ').';
  }

  async function chiama(url, opzioni) {
    let r;
    try { r = await fetch(url, opzioni); } catch (e) { throw new Error('rete'); }
    let dati = null;
    try { dati = await r.json(); } catch (e) { /* risposta vuota */ }
    if (!r.ok) {
      const e = new Error((dati && dati.error && (dati.error.message || dati.error.status)) || String(r.status));
      e.stato = r.status;
      throw e;
    }
    return dati || {};
  }
  const json = corpo => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });

  // ---------- accesso dell'amministratore ----------
  const sessione = s => ({ token: s.idToken || s.id_token, rinnovo: s.refreshToken || s.refresh_token, scade: Date.now() + (+(s.expiresIn || s.expires_in || 3600) - 120) * 1000 });

  async function entra(codice) {
    return sessione(await chiama(`${AUTH}:signInWithPassword?key=${CHIAVE}`, json({ email: EMAIL_ADMIN, password: codice, returnSecureToken: true })));
  }
  async function creaCodice(codice) {
    return sessione(await chiama(`${AUTH}:signUp?key=${CHIAVE}`, json({ email: EMAIL_ADMIN, password: codice, returnSecureToken: true })));
  }
  async function cambiaCodice(s, nuovo) {
    s = await valida(s);
    return sessione(await chiama(`${AUTH}:update?key=${CHIAVE}`, json({ idToken: s.token, password: nuovo, returnSecureToken: true })));
  }
  // il "biglietto" dura un'ora: se sta per scadere lo rinnovo
  async function valida(s) {
    if (!s) throw new Error('PERMISSION_DENIED');
    if (Date.now() < s.scade) return s;
    const r = await chiama(`https://securetoken.googleapis.com/v1/token?key=${CHIAVE}`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(s.rinnovo)
    });
    return Object.assign(s, sessione(r));
  }

  // ---------- fogli del mese ----------
  function daDocumento(d) {
    const f = d.fields || {};
    let righe = [];
    try { righe = JSON.parse(f.dati.stringValue); } catch (e) { righe = []; }
    return {
      anno: +f.anno.integerValue, mese: +f.mese.integerValue - 1, giorni: +f.giorni.integerValue,
      caricato: f.caricato.timestampValue, righe: Array.isArray(righe) ? righe : []
    };
  }
  // un mese (mese0 = 0..11); null se l'amministratore non l'ha ancora mandato
  async function leggiMese(anno, mese0) {
    try {
      return daDocumento(await chiama(`${DB}/fogli/${idMese(anno, mese0)}`, { cache: 'no-store' }));
    } catch (e) {
      if (e.stato === 404) return null;
      throw e;
    }
  }
  async function scriviMese(s, anno, mese0, giorni, righe) {
    s = await valida(s);
    const corpo = {
      fields: {
        anno: { integerValue: String(anno) },
        mese: { integerValue: String(mese0 + 1) },
        giorni: { integerValue: String(giorni) },
        dati: { stringValue: JSON.stringify(righe) },
        caricato: { timestampValue: new Date().toISOString() }
      }
    };
    return daDocumento(await chiama(`${DB}/fogli/${idMese(anno, mese0)}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.token }, body: JSON.stringify(corpo)
    }));
  }
  async function cancellaMese(s, anno, mese0) {
    s = await valida(s);
    await chiama(`${DB}/fogli/${idMese(anno, mese0)}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + s.token } });
  }

  // ---------- avvisi (scheda Messaggi) ----------
  const daAvviso = d => ({ id: d.name.split('/').pop(), testo: (d.fields.testo || {}).stringValue || '', quando: (d.fields.quando || {}).timestampValue || '' });
  // gli ultimi 30, dal più nuovo
  async function listaAvvisi() {
    const r = await chiama(`${DB}/avvisi?orderBy=quando%20desc&pageSize=30`, { cache: 'no-store' });
    return (r.documents || []).map(daAvviso);
  }
  async function mandaAvviso(s, testo) {
    s = await valida(s);
    const corpo = { fields: { testo: { stringValue: testo }, quando: { timestampValue: new Date().toISOString() } } };
    return daAvviso(await chiama(`${DB}/avvisi`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.token }, body: JSON.stringify(corpo)
    }));
  }
  async function togliAvviso(s, id) {
    s = await valida(s);
    await chiama(`${DB}/avvisi/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + s.token } });
  }

  window.Archivio = { leggiMese, scriviMese, cancellaMese, entra, creaCodice, cambiaCodice, errore, idMese, listaAvvisi, mandaAvviso, togliAvviso };
})();
