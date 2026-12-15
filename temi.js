// Temi del mese: colori, saluto, decorazione e animazione (neve, coriandoli, foglie...).
// Il tema segue il mese che si sta guardando. Si spegne da Impostazioni › Aspetto.
(() => {
  'use strict';
  const KEY_TEMA = 'turni_tema', KEY_ANIM = 'turni_animazioni';
  const leggi = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const scrivi = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* niente */ } };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.random() * a.length | 0];
  const TAU = Math.PI * 2;

  // Data di Pasqua (algoritmo di Meeus)
  function pasqua(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    return { mese: Math.floor((h + l - 7 * m + 114) / 31) - 1, giorno: ((h + l - 7 * m + 114) % 31) + 1 };
  }

  const TEMI = [
    { nome: 'Inverno', saluto: 'Buon anno', decoro: '⛄', c1: '#0284c7', c2: '#4f46e5', effetto: 'neve', densita: .6 },
    { nome: 'Carnevale', saluto: 'Buon Carnevale', decoro: '🎭', c1: '#c026d3', c2: '#f97316', effetto: 'coriandoli' },
    { nome: 'Mimosa', saluto: 'Arriva la primavera', decoro: '🌼', c1: '#4d7c0f', c2: '#ca8a04', effetto: 'mimosa' },
    { nome: 'Fiori di pesco', saluto: 'Aprile in fiore', decoro: '🌸', c1: '#db2777', c2: '#9333ea', effetto: 'petali' },
    { nome: 'Farfalle', saluto: 'Maggio in fiore', decoro: '🦋', c1: '#059669', c2: '#0891b2', effetto: 'farfalle' },
    { nome: 'Sole', saluto: "Arriva l'estate", decoro: '☀️', c1: '#ea580c', c2: '#f59e0b', effetto: 'scintille' },
    { nome: 'Mare', saluto: 'Estate al mare', decoro: '🏖️', c1: '#0369a1', c2: '#06b6d4', effetto: 'bolle' },
    { nome: 'Stelle cadenti', saluto: 'Buon Ferragosto', decoro: '🍉', c1: '#e11d48', c2: '#6d28d9', effetto: 'lucciole' },
    { nome: 'Vendemmia', saluto: 'Tempo di vendemmia', decoro: '🍇', c1: '#9333ea', c2: '#be185d', effetto: 'foglie', foglie: ['#84cc16', '#eab308', '#a3e635', '#f59e0b', '#65a30d'] },
    { nome: 'Foglie d\'autunno', saluto: 'Buon autunno', decoro: '🎃', c1: '#c2410c', c2: '#7c2d12', effetto: 'foglie', foglie: ['#facc15', '#fb923c', '#fde047', '#f87171', '#fdba74'] },
    { nome: 'Pioggia', saluto: 'Ombrello alla mano', decoro: '☔', c1: '#2563eb', c2: '#475569', effetto: 'pioggia' },
    { nome: 'Natale', saluto: 'Buon Natale', decoro: '🎄', c1: '#dc2626', c2: '#9f1239', effetto: 'neve', lucine: true }
  ];

  // ---------- stile ----------
  const css = document.createElement('style');
  css.textContent = `
    .top { position: relative; z-index: 0; transition: padding .35s ease; }
    .schede { z-index: 2; }
    #temaCanvas { position: fixed; inset: 0; width: 100%; height: 100%; z-index: 1; pointer-events: none; transition: opacity .35s ease; }
    .tema-decoro { margin-left: auto; font-size: 2.3rem; line-height: 1; flex: none; transform-origin: 50% 90%;
      filter: drop-shadow(0 4px 10px rgba(0,0,0,.25)); animation: tema-dondola 4s ease-in-out infinite; }
    @keyframes tema-dondola { 0%, 100% { transform: rotate(-6deg); } 50% { transform: rotate(6deg) translateY(-2px); } }
    .top.con-lucine { padding-bottom: 60px; }
    @media (max-height: 700px) { .top.con-lucine { padding-bottom: 52px; } }
    .lucine { position: absolute; left: 0; right: 0; bottom: 25px; height: 30px; pointer-events: none; }
    .lucine svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    .lucine i { position: absolute; width: 8px; height: 11px; margin-left: -4px; border-radius: 50% 50% 50% 50% / 40% 40% 60% 60%;
      background: currentColor; box-shadow: 0 0 6px 1px currentColor, 0 0 16px 3px currentColor;
      animation: tema-brilla 1.8s ease-in-out infinite alternate; }
    .lucine i::before { content: ''; position: absolute; left: 2px; top: -3px; width: 4px; height: 4px; border-radius: 1px; background: #14532d; }
    @keyframes tema-brilla { from { opacity: 1; } to { opacity: .3; box-shadow: 0 0 2px 0 currentColor; } }
    .tema-fermo .lucine i, .tema-fermo .tema-decoro { animation: none; }
    @media (prefers-reduced-motion: reduce) { .lucine i, .tema-decoro { animation: none; } }
    @supports (color: color-mix(in srgb, red 50%, blue)) {
      body { background: radial-gradient(130% 55% at 50% 0%, color-mix(in srgb, var(--primary) 9%, var(--bg)), var(--bg) 75%) var(--bg); }
      .pillola { box-shadow: 0 8px 18px -8px color-mix(in srgb, var(--primary) 70%, transparent); }
      .pdf-card { box-shadow: 0 14px 30px -14px color-mix(in srgb, var(--primary) 60%, transparent); }
      .btn-primary { background: linear-gradient(135deg, var(--primary), var(--primary-2)); box-shadow: 0 8px 20px -8px color-mix(in srgb, var(--primary) 60%, transparent); }
      .day.today { box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 24%, transparent); }
      .settimana button.sel { box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 20%, transparent); }
      select:focus { box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 20%, transparent); }
    }`;
  document.head.appendChild(css);

  // ---------- disegno ----------
  const cv = document.createElement('canvas');
  cv.id = 'temaCanvas';
  cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cv);
  const ctx = cv.getContext('2d');
  const mqRidotto = matchMedia('(prefers-reduced-motion: reduce)');
  const mqScuro = matchMedia('(prefers-color-scheme: dark)');
  let W = 0, H = 0, fondoTop = 0, parti = [], effetto = null, tema = null, raf = 0, ultimo = 0, tCambio = 0;

  const temaOn = () => leggi(KEY_TEMA) !== '0';
  const animScelta = () => leggi(KEY_ANIM) !== '0';
  const animOn = () => animScelta() && !mqRidotto.matches;
  const suTesta = p => p.y < fondoTop; // sopra la testata colorata o sullo sfondo chiaro/scuro

  function misura() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const t = document.querySelector('.top');
    fondoTop = t ? t.getBoundingClientRect().bottom - 24 : 0;
  }

  // immagini piccole preparate una volta (bagliori)
  function sprite(r, stops) {
    const c = document.createElement('canvas'); c.width = c.height = r * 2;
    const g = c.getContext('2d'), gr = g.createRadialGradient(r, r, 0, r, r, r);
    stops.forEach(([o, col]) => gr.addColorStop(o, col));
    g.fillStyle = gr; g.fillRect(0, 0, r * 2, r * 2);
    return c;
  }
  const LUCCIOLA = sprite(16, [[0, 'rgba(254,249,195,1)'], [.25, 'rgba(250,204,21,.85)'], [1, 'rgba(250,204,21,0)']]);
  const POMPON = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 24;
    const g = c.getContext('2d');
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * TAU, d = 6 + (i % 2) * 2;
      g.fillStyle = i % 3 ? '#facc15' : '#eab308';
      g.beginPath(); g.arc(12 + Math.cos(a) * d, 12 + Math.sin(a) * d, 2.6, 0, TAU); g.fill();
    }
    g.fillStyle = '#fde047'; g.beginPath(); g.arc(12, 12, 6.5, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(10, 10, 2.4, 0, TAU); g.fill();
    return c;
  })();

  function stella4(r) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU - Math.PI / 2, d = i % 2 ? r * .28 : r;
      ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    }
    ctx.closePath();
  }
  function cristallo(r) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU, cx = Math.cos(a), sy = Math.sin(a);
      ctx.moveTo(0, 0); ctx.lineTo(cx * r, sy * r);
      const bx = cx * r * .6, by = sy * r * .6;
      ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(a + .7) * r * .3, by + Math.sin(a + .7) * r * .3);
      ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(a - .7) * r * .3, by + Math.sin(a - .7) * r * .3);
    }
    ctx.stroke();
  }

  const EFFETTI = {
    neve: {
      quanti: a => a / 7000,
      nasci(p, ini) {
        p.x = rnd(0, W); p.y = ini ? rnd(-10, H) : rnd(-30, -6);
        p.cr = Math.random() < .14;
        p.r = p.cr ? rnd(4, 6.5) : rnd(1, 3.2);
        p.vy = p.cr ? rnd(22, 34) : 12 + p.r * 13;
        p.f = rnd(0, TAU); p.a = rnd(.55, 1); p.rot = rnd(0, TAU); p.vr = rnd(-.8, .8);
      },
      muovi(p, dt, t) { p.y += p.vy * dt; p.x += Math.sin(t * .8 + p.f) * 9 * dt * (1 + p.r / 3); p.rot += p.vr * dt; return p.y < H + 12; },
      disegna(p) {
        const testa = suTesta(p), scuro = mqScuro.matches;
        ctx.globalAlpha = p.a;
        if (p.cr) {
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
          ctx.lineWidth = 1.2; ctx.lineCap = 'round';
          ctx.strokeStyle = testa || scuro ? '#ffffff' : 'rgba(100,116,139,.55)';
          cristallo(p.r); ctx.restore();
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
        if (!testa && !scuro) { ctx.lineWidth = .8; ctx.strokeStyle = 'rgba(100,116,139,.4)'; ctx.stroke(); }
      }
    },
    coriandoli: {
      quanti: a => a / 8000,
      nasci(p, ini) {
        p.x = rnd(0, W); p.y = ini ? rnd(-10, H) : rnd(-30, -6);
        p.w = rnd(4, 7); p.h = rnd(7, 11); p.vy = rnd(45, 95); p.vx = rnd(-15, 15);
        p.rot = rnd(0, TAU); p.vr = rnd(-4, 4); p.flip = rnd(0, TAU); p.vf = rnd(4, 9);
        p.c = pick(['#f43f5e', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#14b8a6', '#facc15']);
        p.tondo = Math.random() < .3;
      },
      muovi(p, dt, t) { p.y += p.vy * dt; p.x += p.vx * dt + Math.sin(t * 2 + p.flip) * 18 * dt; p.rot += p.vr * dt; p.flip += p.vf * dt; return p.y < H + 20; },
      disegna(p) {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.flip) || .01);
        ctx.globalAlpha = .92; ctx.fillStyle = p.c;
        if (p.tondo) { ctx.beginPath(); ctx.arc(0, 0, p.w / 1.6, 0, TAU); ctx.fill(); } else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
    },
    petali: {
      quanti: a => a / 11000,
      nasci(p, ini) {
        p.x = rnd(-20, W); p.y = ini ? rnd(-10, H) : rnd(-30, -6);
        p.s = rnd(5, 9); p.vy = rnd(22, 45); p.rot = rnd(0, TAU); p.vr = rnd(-1.5, 1.5);
        p.f = rnd(0, TAU); p.g = rnd(0, TAU); p.vg = rnd(1.5, 3);
        p.c = pick(['#ffffff', '#fce7f3', '#fbcfe8', '#f9a8d4', '#f472b6', '#fff1f2']);
      },
      muovi(p, dt, t) { p.y += p.vy * dt; p.x += (Math.sin(t * 1.2 + p.f) * 28 + 10) * dt; p.rot += p.vr * dt; p.g += p.vg * dt; return p.y < H + 20 && p.x < W + 30; },
      disegna(p) {
        const s = p.s;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, .45 + .55 * Math.abs(Math.cos(p.g)));
        ctx.globalAlpha = .95; ctx.fillStyle = p.c;
        ctx.beginPath(); ctx.moveTo(0, -s); ctx.quadraticCurveTo(s * .95, -s * .15, 0, s); ctx.quadraticCurveTo(-s * .95, -s * .15, 0, -s); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = .8; ctx.beginPath(); ctx.moveTo(0, -s * .6); ctx.lineTo(0, s * .7); ctx.stroke();
        ctx.restore();
      }
    },
    mimosa: {
      quanti: a => a / 12000,
      nasci(p, ini) {
        p.x = rnd(0, W); p.y = ini ? rnd(-10, H) : rnd(-30, -6);
        p.foglia = Math.random() < .25; p.s = p.foglia ? rnd(6, 9) : rnd(7, 12);
        p.vy = rnd(20, 38); p.f = rnd(0, TAU); p.rot = rnd(0, TAU); p.vr = rnd(-1, 1);
      },
      muovi(p, dt, t) { p.y += p.vy * dt; p.x += Math.sin(t + p.f) * 18 * dt; p.rot += p.vr * dt; return p.y < H + 20; },
      disegna(p) {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        if (p.foglia) {
          ctx.strokeStyle = '#65a30d'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -p.s); ctx.lineTo(0, p.s); ctx.stroke();
          ctx.fillStyle = '#84cc16';
          for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.ellipse(-2.2, i * p.s / 4, 2, .9, -.4, 0, TAU); ctx.ellipse(2.2, i * p.s / 4, 2, .9, .4, 0, TAU); ctx.fill(); }
        } else ctx.drawImage(POMPON, -p.s / 2, -p.s / 2, p.s, p.s);
        ctx.restore();
      }
    },
    farfalle: {
      quanti: a => Math.max(5, a / 45000),
      nasci(p, ini) {
        const daSinistra = Math.random() < .5;
        p.x = ini ? rnd(0, W) : (daSinistra ? -20 : W + 20); p.y = rnd(10, H * .85);
        p.dir = ini ? rnd(0, TAU) : (daSinistra ? rnd(-.5, .5) : Math.PI + rnd(-.5, .5));
        p.v = rnd(28, 46); p.f = rnd(0, TAU); p.s = rnd(.85, 1.35); p.batt = rnd(9, 13);
        p.c = pick([['#f472b6', '#fbcfe8'], ['#60a5fa', '#dbeafe'], ['#facc15', '#fef9c3'], ['#fb923c', '#ffedd5'], ['#a78bfa', '#ede9fe']]);
      },
      muovi(p, dt, t) {
        p.dir += Math.sin(t * .7 + p.f) * 1.1 * dt;
        p.x += Math.cos(p.dir) * p.v * dt; p.y += Math.sin(p.dir) * p.v * dt + Math.sin(t * 3 + p.f) * 12 * dt;
        return p.x > -40 && p.x < W + 40 && p.y > -40 && p.y < H + 40;
      },
      disegna(p, t) {
        const ali = .18 + .82 * Math.abs(Math.cos(t * p.batt + p.f));
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.dir + Math.PI / 2); ctx.scale(p.s, p.s);
        for (const lato of [-1, 1]) {
          ctx.save(); ctx.scale(lato * ali, 1);
          ctx.fillStyle = p.c[0];
          ctx.beginPath(); ctx.ellipse(5, -3, 5.5, 4.2, -.5, 0, TAU); ctx.fill();
          ctx.beginPath(); ctx.ellipse(4, 3.8, 3.6, 3, .5, 0, TAU); ctx.fill();
          ctx.fillStyle = p.c[1]; ctx.beginPath(); ctx.arc(6, -3.5, 1.5, 0, TAU); ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#3f3f46'; ctx.beginPath(); ctx.ellipse(0, 0, 1.2, 5.5, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
    },
    scintille: {
      quanti: a => a / 14000,
      nasci(p, ini) {
        p.x = rnd(0, W); p.y = ini ? rnd(0, H) : H + 10; p.r = rnd(3, 7); p.vy = rnd(6, 14);
        p.f = rnd(0, TAU); p.vt = rnd(1.5, 3.5);
      },
      muovi(p, dt) { p.y -= p.vy * dt; return p.y > -10; },
      sfondo() {
        const g = ctx.createRadialGradient(W - 46, 30, 0, W - 46, 30, 150);
        g.addColorStop(0, 'rgba(255,247,200,.55)'); g.addColorStop(.4, 'rgba(255,237,160,.18)'); g.addColorStop(1, 'rgba(255,237,160,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, Math.max(fondoTop, 200));
      },
      disegna(p, t) {
        const a = .5 + .5 * Math.sin(t * p.vt + p.f);
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(t * .3 + p.f);
        ctx.globalAlpha = .25 + .75 * a;
        ctx.fillStyle = suTesta(p) || mqScuro.matches ? '#fff7ae' : '#f59e0b';
        stella4(p.r * (.6 + .4 * a)); ctx.fill(); ctx.restore();
      }
    },
    bolle: {
      quanti: a => a / 11000,
      nasci(p, ini) {
        p.x = rnd(0, W); p.y = ini ? rnd(0, H) : H + rnd(5, 40); p.r = rnd(2.5, 8);
        p.vy = 16 + p.r * 4; p.f = rnd(0, TAU);
      },
      muovi(p, dt, t) { p.y -= p.vy * dt; p.x += Math.sin(t * 1.6 + p.f) * 10 * dt; return p.y > -12; },
      disegna(p) {
        const testa = suTesta(p);
        ctx.globalAlpha = 1; ctx.lineWidth = 1.2;
        ctx.strokeStyle = testa ? 'rgba(255,255,255,.75)' : mqScuro.matches ? 'rgba(125,211,252,.6)' : 'rgba(14,165,233,.55)';
        ctx.fillStyle = testa ? 'rgba(255,255,255,.08)' : 'rgba(14,165,233,.06)';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.85)';
        ctx.beginPath(); ctx.arc(p.x - p.r * .35, p.y - p.r * .35, Math.max(.8, p.r * .22), 0, TAU); ctx.fill();
      }
    },
    lucciole: {
      quanti: a => Math.max(10, a / 18000),
      nasci(p, ini) {
        p.x = rnd(0, W); p.y = Math.random() < .6 ? rnd(6, Math.max(12, fondoTop - 6)) : rnd(0, H); p.dir = rnd(0, TAU); p.v = rnd(8, 20);
        p.f = rnd(0, TAU); p.vt = rnd(1, 2.4); p.s = rnd(14, 26); p.vita = rnd(8, 20);
      },
      muovi(p, dt, t) {
        p.dir += Math.sin(t * .9 + p.f) * 1.4 * dt; p.vita -= dt;
        p.x += Math.cos(p.dir) * p.v * dt; p.y += Math.sin(p.dir) * p.v * dt;
        return p.vita > 0 && p.x > -20 && p.x < W + 20 && p.y > -20 && p.y < H + 20;
      },
      sfondo(t, dt) {
        // stella cadente (San Lorenzo) ogni tanto, nella testata
        // cielo con stelline che brillano
        const cielo = this.cielo || (this.cielo = Array.from({ length: Math.round(W / 16) }, () => ({ x: rnd(0, W), y: rnd(4, Math.max(10, fondoTop - 8)), r: rnd(.6, 1.5), f: rnd(0, TAU), v: rnd(1, 3) })));
        ctx.fillStyle = '#ffffff';
        for (const c of cielo) { ctx.globalAlpha = .25 + .75 * Math.abs(Math.sin(t * c.v + c.f)); ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, TAU); ctx.fill(); }
        ctx.globalAlpha = 1;
        const s = this.stella || (this.stella = { attesa: rnd(.8, 2) });
        if (s.attesa > 0) {
          s.attesa -= dt;
          if (s.attesa <= 0) Object.assign(s, { x: rnd(W * .2, W), y: rnd(6, Math.max(30, fondoTop * .6)), vx: -rnd(260, 380), vy: rnd(70, 120), vita: 0 });
          return;
        }
        s.vita += dt; s.x += s.vx * dt; s.y += s.vy * dt;
        const durata = .9, a = Math.sin(Math.min(1, s.vita / durata) * Math.PI);
        const g = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * .22, s.y - s.vy * .22);
        g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = 1; ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * .22, s.y - s.vy * .22); ctx.stroke();
        ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.beginPath(); ctx.arc(s.x, s.y, 1.6, 0, TAU); ctx.fill();
        if (s.vita > durata) s.attesa = rnd(1.2, 3.5);
      },
      disegna(p, t) {
        const a = Math.max(0, Math.sin(t * p.vt + p.f)) * Math.min(1, p.vita / 1.5);
        ctx.globalAlpha = .15 + .85 * a;
        ctx.drawImage(LUCCIOLA, p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
      }
    },
    foglie: {
      quanti: a => a / 14000,
      nasci(p, ini) {
        p.x = rnd(-20, W); p.y = ini ? rnd(-10, H) : rnd(-30, -8);
        p.s = rnd(7, 12); p.vy = rnd(30, 55); p.f = rnd(0, TAU); p.g = rnd(0, TAU); p.vg = rnd(1.5, 3.5);
        p.c = pick(tema && tema.foglie || ['#ea580c']);
      },
      muovi(p, dt, t) { p.y += p.vy * dt; p.x += (Math.sin(t * 1.1 + p.f) * 40 + 8) * dt; p.g += p.vg * dt; return p.y < H + 20 && p.x < W + 30; },
      disegna(p, t) {
        const s = p.s;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.sin(t * 1.1 + p.f) * .9 + p.f); ctx.scale(Math.cos(p.g) || .01, 1);
        ctx.globalAlpha = .95; ctx.fillStyle = p.c;
        ctx.beginPath(); ctx.moveTo(0, -s);
        ctx.bezierCurveTo(s * .85, -s * .6, s * .75, s * .5, 0, s);
        ctx.bezierCurveTo(-s * .75, s * .5, -s * .85, -s * .6, 0, -s); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = .8;
        ctx.beginPath(); ctx.moveTo(0, -s * .8); ctx.lineTo(0, s * 1.3); ctx.stroke();
        ctx.restore();
      }
    },
    pioggia: {
      quanti: a => a / 4500,
      nasci(p, ini) {
        p.x = rnd(-20, W + 60); p.y = ini ? rnd(-20, H) : rnd(-60, -10); p.l = rnd(9, 18); p.vy = rnd(380, 560);
      },
      muovi(p, dt) { p.y += p.vy * dt; p.x -= p.vy * .14 * dt; return p.y < H + 20; },
      disegna(p) {
        ctx.globalAlpha = 1; ctx.lineWidth = 1.1; ctx.lineCap = 'round';
        ctx.strokeStyle = suTesta(p) ? 'rgba(255,255,255,.55)' : mqScuro.matches ? 'rgba(148,163,184,.4)' : 'rgba(71,85,105,.32)';
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.l * .14, p.y - p.l); ctx.stroke();
      }
    }
  };

  // verso: 1 = cadono, -1 = salgono (questi hanno anche la nuvola nella testata); farfalle e lucciole girano libere
  ['neve', 'coriandoli', 'petali', 'mimosa', 'foglie', 'pioggia'].forEach(k => { EFFETTI[k].verso = 1; });
  EFFETTI.bolle.verso = EFFETTI.scintille.verso = -1;

  function frame(ts) {
    raf = requestAnimationFrame(frame);
    // finché c'è la schermata d'apertura non disegno: così la sua animazione resta fluida
    if (document.getElementById('splash')) { ultimo = 0; return; }
    if (ultimo && ts - ultimo < 15) return; // al massimo ~60 immagini al secondo
    let dt = ultimo ? (ts - ultimo) / 1000 : .016;
    ultimo = ts;
    if (dt > .05) dt = .05;
    const t = ts / 1000;
    ctx.clearRect(0, 0, W, H);
    if (effetto.sfondo) { ctx.globalAlpha = 1; effetto.sfondo(t, dt); }
    for (const p of parti) {
      const vivo = effetto.muovi(p, dt, t);
      if (p.testa) {
        // quelli della testata spariscono dietro le schede e ripartono da capo
        if (!vivo || (effetto.verso > 0 ? p.y > fondoTop + 14 : p.y < -14)) nasciTesta(p, false);
      } else if (!vivo) effetto.nasci(p, false);
      ctx.globalAlpha = 1;
      effetto.disegna(p, t);
    }
    ctx.globalAlpha = 1;
  }
  function nasciTesta(p, ini) {
    effetto.nasci(p, false);
    if (ini) p.y = rnd(-10, fondoTop + 10);
    else if (effetto.verso < 0) p.y = fondoTop + rnd(4, 14);
  }
  function ferma() { cancelAnimationFrame(raf); raf = 0; ultimo = 0; }
  function avvia() {
    ferma();
    ctx.clearRect(0, 0, W, H);
    document.documentElement.classList.toggle('tema-fermo', !animOn());
    if (!tema || !temaOn() || !animOn() || document.hidden) return;
    effetto = EFFETTI[tema.effetto];
    effetto.stella = null; effetto.cielo = null;
    const dens = tema.densita || 1;
    const n = Math.min(90, Math.round(effetto.quanti(W * H) * dens));
    parti = Array.from({ length: n }, () => { const p = {}; effetto.nasci(p, true); return p; });
    // in più, una nuvola fitta nella testata colorata (l'unica parte sempre libera dalle schede)
    if (effetto.verso) {
      const nt = Math.min(60, Math.round(effetto.quanti(W * fondoTop) * 3.2 * dens));
      for (let i = 0; i < nt; i++) { const p = { testa: true }; nasciTesta(p, true); parti.push(p); }
    }
    raf = requestAnimationFrame(frame);
  }

  // ---------- testata: saluto, decorazione, lucine ----------
  const top = document.querySelector('.top');
  const riga = top && top.querySelector('.top-riga');
  const eyebrow = top && top.querySelector('.eyebrow');
  const salutoBase = eyebrow ? eyebrow.textContent : '';
  const decoro = document.createElement('span');
  decoro.className = 'tema-decoro'; decoro.setAttribute('aria-hidden', 'true'); decoro.hidden = true;
  if (riga) riga.insertBefore(decoro, riga.querySelector('#lockBadge'));
  const metaColore = document.querySelector('meta[name="theme-color"]');
  const coloreBase = metaColore ? metaColore.content : '#4f46e5';

  function lucine() {
    let el = top.querySelector('.lucine');
    const voglio = tema && tema.lucine && temaOn();
    top.classList.toggle('con-lucine', !!voglio);
    if (!voglio) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.className = 'lucine'; el.setAttribute('aria-hidden', 'true'); top.appendChild(el); }
    const w = top.clientWidth, n = Math.max(4, Math.round(w / 62)), s = w / n;
    const colori = ['#ef4444', '#facc15', '#22c55e', '#38bdf8', '#f97316'];
    let d = 'M0 4', bulbi = '', k = 0;
    for (let i = 0; i < n; i++) {
      const x0 = i * s, xm = x0 + s / 2, x1 = x0 + s;
      d += ` Q${xm.toFixed(1)} 20 ${x1.toFixed(1)} 4`;
      for (const q of [.28, .72]) {
        const x = (1 - q) ** 2 * x0 + 2 * q * (1 - q) * xm + q * q * x1;
        const y = (1 - q) ** 2 * 4 + 2 * q * (1 - q) * 20 + q * q * 4;
        bulbi += `<i style="left:${x.toFixed(1)}px;top:${(y + 1).toFixed(1)}px;color:${colori[k % colori.length]};animation-delay:${(-((k * .53) % 1.8)).toFixed(2)}s"></i>`;
        k++;
      }
    }
    el.innerHTML = `<svg viewBox="0 0 ${w} 30" preserveAspectRatio="none"><path d="${d}" fill="none" stroke="#14532d" stroke-width="1.6" stroke-linecap="round"/></svg>${bulbi}`;
  }

  // ---------- applica il tema di un mese ----------
  let chiave = '', anno0 = new Date().getFullYear(), mese0 = new Date().getMonth();
  function applica(anno, mese, forza) {
    anno0 = anno; mese0 = mese;
    const k = `${anno}-${mese}-${temaOn()}-${animOn()}`;
    if (k === chiave && !forza) return;
    const primo = !chiave;
    chiave = k;
    const root = document.documentElement;
    if (!temaOn()) {
      tema = null;
      root.style.removeProperty('--primary'); root.style.removeProperty('--primary-2');
      if (eyebrow) eyebrow.textContent = salutoBase;
      decoro.hidden = true;
      if (metaColore) metaColore.content = coloreBase;
      lucine(); ferma(); ctx.clearRect(0, 0, W, H);
      return;
    }
    const pq = pasqua(anno);
    tema = Object.assign({}, TEMI[mese], pq.mese === mese ? { saluto: 'Buona Pasqua', decoro: '🐣' } : {});
    root.style.setProperty('--primary', tema.c1);
    root.style.setProperty('--primary-2', tema.c2);
    if (metaColore) metaColore.content = tema.c1;
    if (eyebrow) eyebrow.textContent = tema.saluto;
    decoro.textContent = tema.decoro; decoro.hidden = false;
    lucine();
    clearTimeout(tCambio);
    if (primo) { misura(); avvia(); return; }
    cv.style.opacity = '0';
    tCambio = setTimeout(() => { misura(); avvia(); cv.style.opacity = '1'; }, 320);
  }

  let tMisura = 0;
  window.addEventListener('resize', () => {
    clearTimeout(tMisura);
    tMisura = setTimeout(() => { misura(); lucine(); if (raf) avvia(); }, 200);
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) ferma(); else if (tema) avvia(); });
  const suCambio = (mq, fn) => mq.addEventListener ? mq.addEventListener('change', fn) : mq.addListener(fn);
  suCambio(mqRidotto, () => applica(anno0, mese0, true));

  window.Temi = {
    applica,
    temaOn, animScelta,
    nome: () => tema ? tema.nome : '',
    setTema(v) { scrivi(KEY_TEMA, v ? '1' : '0'); applica(anno0, mese0, true); },
    setAnim(v) { scrivi(KEY_ANIM, v ? '1' : '0'); applica(anno0, mese0, true); }
  };
  applica(anno0, mese0);
})();
