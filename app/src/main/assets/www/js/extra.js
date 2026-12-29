// Openingstrainer, uitspelen tegen Stockfish, weekoverzicht en grafieken.
import { Chess } from '../lib/chess.js';
import { alles, haal, zetNeer, inst } from './db.js';
import { browserPool } from './engine.js';
import { opening, beoordeel, eindstand, LABELS } from './analyse.js';
import { fig, uitleg } from './uitleg.js';
import { theorie, theorieZetten, openingLijst, boom, weekStart, week, vergelijk } from './logica.js';
import { zoekPatronen, alsTekst } from './patronen.js';
import { $, app, esc, nl, KLASSE, icoonKnop, ic as icoon, meld, S, ga, nav, beurtVan, pijl, vorm, lab, evalTekst, diepte, doelen, maakBord } from './ui.js';

const terug = naar => () => history.length > 1 ? history.back() : ga(naar);
const kop = (t, rechts = '') => `<div class="kop">${icoonKnop('terug', 'terug', 'Terug')}<h1 class="een">${t}</h1>${rechts}</div>`;
const pct = x => Math.round(x * 100) + '%';
const zetIn = (c, van, naar, promo) => c.move({ from: van, to: naar, promotion: promo || 'q' });
const uciVan = m => m.from + m.to + (m.promotion || '');
const wacht = ms => new Promise(r => setTimeout(r, ms));

/** Zoekt één keer per partij op tot waar de theorie gevolgd is, en bewaart dat. */
export async function metTheorie(ps, stap = () => {}) {
  const nieuw = ps.filter(p => !p.th || p.thv !== 1);
  for (let i = 0; i < nieuw.length; i++) { nieuw[i].th = theorie(nieuw[i].pgn, nieuw[i].kleur); nieuw[i].thv = 1; if (i % 15 === 14) { stap(i / nieuw.length); await wacht(0); } }
  if (nieuw.length) await zetNeer('partijen', nieuw);
  return ps;
}

// ---------- Grafiek ----------
const schaal = (r, dec) => {
  const ys = r.map(q => q.y), lo = Math.min(...ys), hi = Math.max(...ys), stap = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].find(s => Math.ceil(hi / s) * s - Math.floor(lo / s) * s <= s * 3) || 1000;
  let min = Math.floor(lo / stap) * stap, max = Math.ceil(hi / stap) * stap; if (min === max) max = min + stap;
  const x0 = r[0].x, x1 = r.at(-1).x || 1;
  return { min, max, stap, X: q => 40 + (x1 === x0 ? 0.5 : (q.x - x0) / (x1 - x0)) * 350, Y: v => 118 - (v - min) / (max - min) * 106 };
};
const dag = x => new Date(x * 1000).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
export function grafiek(id, r, dec) {
  const s = schaal(r, dec), lijnen = []; for (let v = s.min; v <= s.max + 1e-9; v += s.stap) lijnen.push(v);
  return `<svg id="${id}" viewBox="0 0 400 142" width="100%" style="touch-action:pan-y" role="img" aria-label="Verloop van ${nl(r[0].y, dec)} naar ${nl(r.at(-1).y, dec)}">${lijnen.map(v => `<line x1="40" x2="396" y1="${s.Y(v)}" y2="${s.Y(v)}" stroke="#343a40"/><text x="34" y="${s.Y(v) + 4}" text-anchor="end" font-size="12" fill="#a4a9ab">${v}</text>`).join('')}<text x="40" y="138" font-size="12" fill="#a4a9ab">${dag(r[0].x)}</text><text x="390" y="138" text-anchor="end" font-size="12" fill="#a4a9ab">${dag(r.at(-1).x)}</text><polyline points="${r.map(q => `${s.X(q).toFixed(1)},${s.Y(q.y).toFixed(1)}`).join(' ')}" fill="none" stroke="#e6b450" stroke-width="2" stroke-linejoin="round"/><circle r="6" cx="${s.X(r.at(-1))}" cy="${s.Y(r.at(-1).y)}" fill="#e6b450" stroke="#15181b" stroke-width="2"/></svg><div class="klein zacht" id="${id}t">Nu <b class="num" style="color:var(--tekst)">${nl(r.at(-1).y, dec)}</b>. Tik op de lijn voor een partij.</div>`;
}
export function grafiekKlik(id, r, dec) {
  const g = $('#' + id); if (!g) return; const s = schaal(r, dec);
  const kies = e => { const b = g.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 400, q = r.reduce((a, c) => Math.abs(s.X(c) - x) < Math.abs(s.X(a) - x) ? c : a); g.querySelector('circle').setAttribute('cx', s.X(q)); g.querySelector('circle').setAttribute('cy', s.Y(q.y)); $(`#${id}t`).innerHTML = `<b class="num" style="color:var(--tekst)">${nl(q.y, dec)}</b> ${esc(q.tekst)}`; };
  g.addEventListener('pointerdown', kies); g.addEventListener('pointermove', e => { if (e.buttons) kies(e); });
}

// ---------- Openingen ----------
export async function toonOpeningen() {
  const mij = ++S.beurt; nav(null); S.acties.terug = terug('#/oefenen');
  app.innerHTML = `<div class="blad">${kop('Openingstrainer')}<div class="leeg" id="ob" role="status">Je openingen opzoeken…</div></div>`;
  const ps = await metTheorie(await alles('partijen'), v => { if ($('#ob')) $('#ob').textContent = `Je openingen opzoeken… ${pct(v)}`; }); if (mij !== S.beurt) return;
  const l = openingLijst(ps), deel = k => l.filter(o => o.kleur === k).slice(0, 12);
  app.innerHTML = `<div class="blad">${kop('Openingstrainer')}${l.length ? `<p class="zacht">Kies een opening. Je tegenstander volgt de theorie en speelt vaker de zetten die jij in je partijen tegenkomt.</p>${[['w', 'Met wit'], ['b', 'Met zwart']].map(([k, n]) => deel(k).length ? `<h2>${n}</h2>${deel(k).map(o => `<button class="rij" data-doe="kies" data-w="${k}/${encodeURIComponent(o.fam)}"><span class="mid"><b>${esc(o.fam)}</b><span class="zacht klein">${o.n} ${o.n === 1 ? 'partij' : 'partijen'}${o.gemZet ? `, je wijkt af rond zet ${Math.round(o.gemZet)}` : ''}</span></span><span class="rechts num">${pct(o.score)}</span></button>`).join('')}` : '').join('')}` : '<div class="leeg">Nog geen partijen gevonden. Haal eerst je partijen op.</div>'}</div>`;
  S.acties.kies = w => ga('#/opening/' + w);
}
let lijnen; const theorieData = async () => lijnen ||= (await import('../data/theorie.js')).default;

export async function toonTrainer(kleur, fam) {
  const mij = ++S.beurt; nav(null); S.acties.terug = terug('#/openingen');
  const [data, ps] = await Promise.all([theorieData(), alles('partijen')]); await metTheorie(ps); if (mij !== S.beurt) return;
  const b = boom(data, fam), eigen = ps.filter(p => p.kleur === kleur && p.th?.fam === fam), o = openingLijst(eigen)[0], kant = kleur === 'w' ? 'white' : 'black';
  const vaak = {}; eigen.forEach(p => p.th.uci.forEach((_, i) => { const k = p.th.uci.slice(0, i + 1).join(' '); vaak[k] = (vaak[k] || 0) + 1; }));
  if (b.size < 2) { app.innerHTML = `<div class="blad">${kop(esc(fam))}<div class="leeg">Voor deze opening zijn geen lijnen gevonden.</div></div>`; return; }
  const v = o?.vaak, basis = S.opruimen.length;
  function start() {
    while (S.opruimen.length > basis) S.opruimen.pop()();
    let c = new Chess(), pad = '', naam = fam, fouten = 0, goed = 0, mis = 0, bezig = true; const loop = {}; const mijnLoop = S.loop = loop, leeft = () => mij === S.beurt && S.loop === mijnLoop;
    app.innerHTML = `<div class="blad smal">${kop(esc(fam))}</div><div class="bordrij"><div class="bord"><div id="b"></div></div></div><div class="uit"><p id="on" class="zacht klein"></p><div id="uit" aria-live="polite"></div>${v ? `<div class="beter"><p><b>Hier ging je zelf van de theorie af</b></p><p class="zacht">${v.n === 1 ? 'Eén keer' : v.n + ' keer'} speelde je op zet ${v.zet} ${fig(v.san)}. Theorie is ${theorieZetten(v.fen).slice(0, 4).map(x => fig(x.san)).join(', ')}.</p><button class="knop stil" data-doe="toonaf">Laat zien op het bord</button></div>` : ''}</div>`;
    const bord = maakBord($('#b'), { orientation: kant, fen: c.fen(), movable: { free: false, color: undefined, dests: new Map(), showDests: true, events: { after: probeer } }, premovable: { enabled: false } });
    const zeg = (h, k = '') => { if ($('#uit')) $('#uit').innerHTML = h + k; };
    const kinderen = () => [...(b.get(pad)?.kinderen || [])];
    const stand = lm => { const mijn = c.turn() === kleur && !bezig; bord.set({ fen: c.fen(), turnColor: beurtVan(c.fen()), lastMove: lm, check: c.isCheck(), movable: { color: mijn ? kant : undefined, dests: mijn ? doelen(c) : new Map() } }); $('#on').textContent = naam; };
    const door = (m, uci) => { pad += (pad && ' ') + uci; naam = b.get(pad)?.naam || naam; stand([m.from, m.to]); };
    async function verder() {
      if (!leeft()) return; const k = kinderen();
      if (!k.length) { bezig = true; stand(); return zeg(`<p class="goed" style="font-size:18px"><b>Einde van deze lijn.</b></p><p>${goed} ${goed === 1 ? 'zet' : 'zetten'} gespeeld, ${fouten ? `${fouten} keer mis.` : 'zonder fout.'}</p>`, '<div class="knoppen"><button class="knop" data-doe="nog">Nog een lijn</button></div>'); }
      if (c.turn() === kleur) { bezig = false; mis = 0; stand(); bord.setAutoShapes([]); return zeg('<p style="font-size:18px"><b>Jij bent aan zet.</b> Welke zet hoort hier?</p>', '<div class="knoppen"><button class="knop stil" data-doe="toon">Toon theoriezet</button></div>'); }
      bezig = true; zeg('<p class="zacht">Je tegenstander speelt…</p>'); await wacht(550); if (!leeft()) return;
      const g = k.map(([u, n]) => 1 + Math.sqrt(n) + 6 * (vaak[pad + (pad && ' ') + u] || 0)); let r = Math.random() * g.reduce((x, y) => x + y, 0); const u = k.find((_, i) => (r -= g[i]) <= 0)?.[0] || k[0][0];
      const m = zetIn(c, u.slice(0, 2), u.slice(2, 4), u[4]); door(m, u); verder();
    }
    async function probeer(van, naar) {
      const voor = c.fen(), m = zetIn(c, van, naar), u = uciVan(m);
      if (b.get(pad)?.kinderen.has(u)) { goed++; bezig = true; bord.setAutoShapes([]); door(m, u); return verder(); }
      const ook = opening(m.after); fouten += ook == null && !mis ? 1 : 0; mis++; bezig = true; stand([van, naar]);
      zeg(`<p style="font-size:18px" class="${ook == null ? 'mis' : ''}"><b>${ook == null ? 'Dit is geen theoriezet.' : 'Ook theorie, maar niet deze opening.'}</b></p><p class="zacht">${ook ? esc(ook.split('|')[1]) + '. ' : ''}Probeer een andere zet.</p>`, '<div class="knoppen"><button class="knop stil" data-doe="toon">Toon theoriezet</button></div>');
      await wacht(900); if (!leeft()) return; c = new Chess(voor); bezig = false; stand(); if (mis >= 2) wijs();
    }
    const wijs = () => bord.setAutoShapes(kinderen().sort((x, y) => y[1] - x[1]).slice(0, 4).map(([u]) => pijl(u)));
    Object.assign(S.acties, { nog: start, toon: () => { if (bezig) return; if (!mis) { fouten++; mis = 1; } wijs(); },
      toonaf: () => { S.loop = null; bezig = true; bord.set({ fen: v.fen, lastMove: undefined, check: false, turnColor: beurtVan(v.fen), movable: { color: undefined, dests: new Map() } }); bord.setAutoShapes([...theorieZetten(v.fen).slice(0, 4).map(x => pijl(x.uci)), pijl(v.uci, 'red')]); $('#on').textContent = ''; zeg('<p>Rood is jouw zet, groen is de theorie.</p>', '<div class="knoppen"><button class="knop" data-doe="nog">Oefen deze opening</button></div>'); scrollTo(0, 0); } });
    stand(); verder();
  }
  start();
}

// ---------- Uitspelen ----------
const NIVEAUS = [['Beginner', 0, 2000], ['Makkelijk', 3, 8000], ['Gemiddeld', 8, 25000], ['Sterk', 14, 80000], ['Vol', 20, 200000]];
export async function toonSpel(id, ply) {
  const mij = ++S.beurt; nav(null); S.acties.terug = terug('#/partijen');
  const [p, r] = await Promise.all([haal('partijen', id), haal('reviews', id)]); if (mij !== S.beurt) return;
  if (!p || !r) { app.innerHTML = '<div class="blad leeg">Deze partij is niet gevonden.</div>'; return; }
  const begin = ply ? r.zetten[ply - 1].fen : r.start, ik = p.kleur, kant = ik === 'w' ? 'white' : 'black';
  let c, zetten, evals, niveau = inst.lees('niveau', 2), denkt = false, ronde = 0, klaar = false, kijkt = false, laatst = null;
  S.opruimen.push(() => { ronde++; browserPool().then(x => x.leeg('spel')).catch(() => {}); });
  app.innerHTML = `<div class="blad smal">${kop('Uitspelen')}</div><div class="bordrij"><div class="meter ${kant === 'black' ? 'om' : ''}"><i id="mt"></i></div><div class="bord"><div id="b"></div></div></div><div class="uit"><div id="st" aria-live="polite" style="min-height:34px"></div><div id="uit" aria-live="polite"></div><div class="knoppen"><button class="knop stil" data-doe="terugzet">Zet terug</button><button class="knop stil" data-doe="opnieuw">Opnieuw</button></div><h2>Niveau van Stockfish</h2><div class="niveau" id="nv"></div></div>`;
  const bord = maakBord($('#b'), { orientation: kant, fen: begin, movable: { free: false, color: undefined, showDests: true, events: { after: speel } }, premovable: { enabled: false } });
  const status = h => { if ($('#st')) $('#st').innerHTML = h; };
  const stand = () => { if (kijkt) return; const z = zetten.at(-1), mijn = c.turn() === ik && !denkt && !klaar && !kijkt; bord.set({ fen: c.fen(), turnColor: beurtVan(c.fen()), lastMove: z ? [z.van, z.naar] : undefined, check: c.isCheck(), movable: { color: mijn ? kant : undefined, dests: mijn ? doelen(c) : new Map() } }); };
  const knoppen = () => { $('#nv').innerHTML = NIVEAUS.map(([n], i) => `<button class="chip ${i === niveau ? 'aan' : ''}" aria-pressed="${i === niveau}" data-doe="nivo" data-w="${i}" aria-label="${n}">${i + 1}</button>`).join(''); };
  const oordeel = k => k > 0.85 ? 'Je staat gewonnen.' : k > 0.62 ? 'Je staat beter.' : k > 0.38 ? 'De stelling is ongeveer gelijk.' : k > 0.15 ? 'Je staat minder.' : 'Je staat verloren.';
  function voegToe(m) {
    zetten.push({ san: m.san, uci: uciVan(m), van: m.from, naar: m.to, stuk: m.piece, geslagen: m.captured || null, kleur: m.color, fen: m.after, klok: null });
    const e = (async () => eindstand(new Chess(m.after)) || (await browserPool()).eval(m.after, { nodes: Math.min(diepte(), 150000), multipv: 2, groep: 'spel' }))(); e.catch(() => {}); evals.push(e);
  }
  /** Beoordeelt alles tot nu toe, zodat ook gemiste kansen en offers kloppen, en toont jouw laatste zet en die van Stockfish. */
  async function beoordeelNu(nr) {
    const n = zetten.length, e = await Promise.all(evals.slice(0, n + 1)); if (nr !== ronde || n !== zetten.length) return;
    laatst = beoordeel({ start: begin, zetten }, e); toonKaarten();
  }
  function kaart(i) {
    const z = laatst.zetten[i], u = uitleg(laatst, i, ik), mijn = z.kleur === ik;
    return `<div class="beter"><p class="zacht klein" style="margin-bottom:4px">${mijn ? 'Jouw zet' : 'Zet van Stockfish'}</p><div class="uitkop">${lab(z.label)}<span>${fig(z.san)} <span class="zacht" style="font-weight:400">${LABELS[z.label].naam}</span></span><span class="num">${evalTekst(laatst.evals[i + 1], z.fen.split(' ')[1] === 'w')}</span></div>${u.tekst.map(x => `<p>${esc(x)}</p>`).join('')}${u.beter ? `<p><b>Beter was</b> ${esc(u.beter.tekst)}</p><p class="zacht klein">${esc(u.beter.lijn)}</p>${mijn ? `<button class="knop stil" data-doe="kijk" data-w="${i}">Laat zien op het bord</button>` : ''}` : ''}</div>`;
  }
  function toonKaarten() {
    if (!laatst || !$('#uit') || kijkt) return; const n = laatst.zetten.length, z = laatst.zetten;
    const mijn = z.findLastIndex(x => x.kleur === ik), sf = z.findLastIndex(x => x.kleur !== ik);
    const k = laatst.witKans[n], m = ik === 'w' ? k : 1 - k; $('#mt').style.height = k * 100 + '%';
    const slot = klaar && laatst.nauwkeurig[ik] != null && z.filter(x => x.kleur === ik).length >= 5 ? `<p>Je nauwkeurigheid vanaf deze stelling was <b class="num">${nl(laatst.nauwkeurig[ik])}</b>.</p>` : '';
    $('#uit').innerHTML = (klaar ? slot : `<p class="zacht">${oordeel(m)}</p>`) + (mijn >= 0 ? kaart(mijn) : '') + (sf > mijn && sf >= 0 ? kaart(sf) : '');
    const bij = [mijn, sf > mijn ? sf : -1].filter(i => i >= 0); bord.setAutoShapes(bij.filter((i, j) => !bij.slice(j + 1).some(x => z[x].naar === z[i].naar)).map(i => vorm(z[i].naar, z[i].label)));
  }
  function afgelopen() {
    if (!c.isGameOver()) return false; klaar = true; stand();
    const mat = c.isCheckmate(), win = mat && c.turn() !== ik;
    status(`<p style="font-size:18px" class="${win ? 'goed' : mat ? 'mis' : ''}"><b>${win ? 'Schaakmat, je wint!' : mat ? 'Schaakmat, Stockfish wint.' : c.isStalemate() ? 'Remise door pat.' : 'Remise.'}</b></p>`);
    return true;
  }
  async function beurt() {
    const nr = ++ronde;
    try {
      if (afgelopen()) return await beoordeelNu(nr);
      if (c.turn() !== ik) {
        denkt = true; stand(); status('<p class="zacht">Stockfish denkt na…</p>');
        const eerst = zetten.length ? beoordeelNu(nr) : null, [, vaardig, nodes] = NIVEAUS[niveau];
        const [e] = await Promise.all([(await browserPool()).eval(c.fen(), { nodes, multipv: 1, niveau: vaardig, groep: 'spel' }), wacht(500)]); await eerst; if (nr !== ronde) return;
        denkt = false; const u = e.zet, m = zetIn(c, u.slice(0, 2), u.slice(2, 4), u[4]); voegToe(m); stand();
        if (afgelopen()) return await beoordeelNu(nr);
        status(`<p style="font-size:18px"><b>Stockfish speelt ${fig(m.san)}.</b> Jij bent aan zet.</p>`);
      } else { stand(); status('<p style="font-size:18px"><b>Jij bent aan zet.</b></p>'); }
      await beoordeelNu(nr);
    } catch (e) { if (nr === ronde && e.message !== 'gestopt') { denkt = false; status(`<p>${esc(e.message)}</p>`); } }
  }
  function speel(van, naar) { laatst = null; bord.setAutoShapes([]); voegToe(zetIn(c, van, naar)); $('#uit').innerHTML = '<p class="zacht">Je zet beoordelen…</p>'; stand(); beurt(); }
  const kijkUit = () => { kijkt = false; toonKaarten(); };
  function opnieuw() { denkt = klaar = kijkt = false; laatst = null; c = new Chess(begin); zetten = []; evals = [r.evals[ply]]; bord.setAutoShapes([]); $('#uit').innerHTML = ''; beurt(); }
  Object.assign(S.acties, { opnieuw,
    terugzet: () => { if (!zetten.length) return meld('Je staat al aan het begin'); denkt = klaar = kijkt = false; laatst = null; bord.setAutoShapes([]); $('#uit').innerHTML = ''; do { c.undo(); zetten.pop(); evals.pop(); } while (zetten.length && c.turn() !== ik); beurt(); },
    kijk: w => {
      if (kijkt) { kijkUit(); return stand(); }
      const i = +w, z = laatst.zetten[i], fen = i ? laatst.zetten[i - 1].fen : begin; kijkt = true; scrollTo(0, 0);
      bord.set({ fen, turnColor: beurtVan(fen), lastMove: undefined, check: false, movable: { color: undefined, dests: new Map() } }); bord.setAutoShapes([pijl(z.uci, 'red'), pijl(z.best)]);
      $('#uit').innerHTML = `<p>Rood is jouw zet, groen is de betere zet.</p><button class="knop" data-doe="kijk">Terug naar de partij</button>`;
    },
    nivo: w => { niveau = +w; inst.zet('niveau', niveau); knoppen(); meld('Niveau ' + (niveau + 1) + ': ' + NIVEAUS[niveau][0]); } });
  knoppen(); opnieuw();
}

// ---------- Weekoverzicht ----------
export async function toonWeek(terugW, reviewReeks) {
  const mij = ++S.beurt; nav(null); S.acties.terug = terug('#/statistieken');
  const [ps, rs] = await Promise.all([alles('partijen'), alles('reviews')]); if (mij !== S.beurt) return;
  const rev = new Map(rs.map(r => [r.id, r])), start = weekStart(new Date(), -terugW), nu = week(ps, rev, start), vorig = week(ps, rev, weekStart(start, -1));
  const f = d => d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' }), zondag = new Date(start); zondag.setDate(zondag.getDate() + 6);
  const { beter, slechter, op } = vergelijk(nu, vorig, k => KLASSE[k] || k), nog = nu.ps.filter(p => !rev.has(p.id)).reverse();
  const lijst = (t, l) => l.length ? `<h2>${t}</h2><ul>${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  const eerste = ps.length ? Math.min(...ps.map(p => p.eind)) * 1000 : Date.now();
  app.innerHTML = `<div class="blad">${kop('Weekoverzicht')}<div style="display:flex;align-items:center"><button class="icoon" data-doe="ouder" aria-label="Vorige week" ${+start <= eerste ? 'disabled style="opacity:.3"' : ''}>${icoon('terug')}</button><div style="flex:1;text-align:center"><b>${terugW === 0 ? 'Deze week' : terugW === 1 ? 'Vorige week' : `${terugW} weken geleden`}</b><div class="zacht klein">${f(start)} t/m ${f(zondag)}</div></div><button class="icoon" data-doe="nieuwer" aria-label="Volgende week" ${terugW ? '' : 'disabled style="opacity:.3"'}>${icoon('volgend')}</button></div>
    ${!nu.n ? '<div class="leeg">Geen partijen in deze week.</div>' : `<div class="duo" style="margin-top:12px"><div class="vlak"><div class="zacht klein">Partijen</div><div class="groot num">${nu.n}</div><div class="zacht klein num">${nu.w} winst, ${nu.r} remise, ${nu.v} verlies</div></div><div class="vlak"><div class="zacht klein">Nauwkeurigheid</div><div class="groot num">${nl(nu.acc)}</div><div class="zacht klein">uit ${nu.beoordeeld} ${nu.beoordeeld === 1 ? 'review' : 'reviews'}</div></div></div>
    ${nog.length ? `<div class="vlak" style="margin-top:12px" id="reeks"><p>${nog.length === 1 ? 'Eén partij is' : `${nog.length} partijen zijn`} nog niet gereviewd. Met reviews wordt dit overzicht vollediger.</p><button class="knop stil" data-doe="reeks">Review ${nog.length > 10 ? 'de laatste 10' : 'deze week'}</button></div>` : ''}
    ${lijst('Wat ging beter', beter)}${lijst('Wat ging slechter', slechter)}${!beter.length && !slechter.length ? `<p class="zacht" style="margin-top:20px">${vorig.n ? 'Geen duidelijke verschillen met de week ervoor.' : 'De week ervoor speelde je niet, dus er is niets om mee te vergelijken.'}</p>` : ''}
    ${op.length ? `<h2>Waar je op moet letten</h2><ul>${op.map(x => `<li>${esc(x.tekst)}</li>`).join('')}</ul>${op[0].thema ? `<div class="knoppen"><button class="knop" data-doe="thema" data-w="${op[0].thema}">Dit thema oefenen</button></div>` : ''}` : ''}`}</div>`;
  const naar = w => history.replaceState(null, '', '#/week/' + w) ?? toonWeek(w, reviewReeks);
  Object.assign(S.acties, { ouder: () => naar(terugW + 1), nieuwer: () => naar(terugW - 1), reeks: () => reviewReeks(nog.slice(0, 10)), thema: t => ga('#/oefen/thema/' + t) });
}

// ---------- Vaste fouten ----------
let vfKlasse = null;
export async function toonVasteFouten(reviewReeks) {
  const mij = ++S.beurt; nav(null); S.acties.terug = terug('#/statistieken');
  const [ps, rs] = await Promise.all([alles('partijen'), alles('reviews')]); if (mij !== S.beurt) return;
  const tel = {}; ps.forEach(p => { tel[p.klasse] = (tel[p.klasse] || 0) + 1; }); const klassen = Object.keys(tel).sort((a, b) => tel[b] - tel[a]);
  if (!vfKlasse || (vfKlasse !== 'alle' && !tel[vfKlasse])) vfKlasse = klassen[0] || 'alle';
  const rev = new Map(rs.map(r => [r.id, r])), mijn = ps.filter(p => vfKlasse === 'alle' || p.klasse === vfKlasse).sort((a, b) => b.eind - a.eind), paren = mijn.filter(p => rev.has(p.id)).map(p => [p, rev.get(p.id)]), nog = mijn.filter(p => !rev.has(p.id));
  const soort = vfKlasse === 'alle' ? '' : (KLASSE[vfKlasse] || vfKlasse).toLowerCase();
  const top = `<div class="blad">${kop('Mijn vaste fouten')}<div class="chips">${[...klassen, ...(klassen.length > 1 ? ['alle'] : [])].map(k => `<button class="chip ${k === vfKlasse ? 'aan' : ''}" aria-pressed="${k === vfKlasse}" data-doe="vk" data-w="${k}">${k === 'alle' ? 'Alles' : KLASSE[k] || k}</button>`).join('')}</div>`;
  const reeks = nog.length ? `<div class="vlak" style="margin:12px 0" id="reeks"><p>${nog.length === 1 ? 'Eén partij is' : `${nog.length} partijen zijn`} nog niet gereviewd.${paren.length < 5 ? ' Met minstens 5 reviews kan de app patronen zoeken, hoe meer hoe beter.' : ''}</p><button class="knop ${paren.length < 5 ? '' : 'stil'}" data-doe="reeks">Review ${nog.length === 1 ? 'deze partij' : 'ze allemaal'}</button><p class="zacht klein" style="margin:10px 0 0">Dit loopt door als je iets anders doet of je scherm uitzet. Veeg de app alleen niet weg.</p></div>` : '';
  Object.assign(S.acties, { vk: k => { vfKlasse = k; toonVasteFouten(reviewReeks); }, reeks: () => reviewReeks(nog) });
  if (paren.length < 5) { app.innerHTML = `${top}${reeks || '<div class="leeg">Speel eerst minstens 5 partijen van dit type.</div>'}</div>`; return; }
  app.innerHTML = `${top}<div class="leeg" id="vb" role="status">Patronen zoeken…</div></div>`;
  const l = (await zoekPatronen(paren, v => { if ($('#vb')) $('#vb').textContent = `Patronen zoeken… ${pct(v)}`; }, () => wacht(0))).slice(0, 5); if (mij !== S.beurt) return;
  const rij = v => { const z = rev.get(v.p.id).zetten[v.i]; return `<button class="rij" style="min-height:54px" data-doe="vbd" data-w="${encodeURIComponent(v.p.id)}/${v.i + 1}">${lab(z.label)}<span class="mid"><span><b>${Math.floor(v.i / 2) + 1}${z.kleur === 'w' ? '.' : '…'} ${fig(z.san)}</b> <span class="zacht">tegen ${esc(v.p.teg.naam)}</span></span></span></button>`; };
  app.innerHTML = `${top}<p>Uit ${paren.length} gereviewde ${soort ? soort + 'partijen' : 'partijen'}. Bovenaan staat wat je het meeste kost.</p>${reeks}${l.length ? l.map((x, i) => `<h2>${i + 1}. ${x.titel}</h2><p>In <b class="num">${x.aantal} van de ${x.van}</b> partijen${x.n > x.aantal ? `, ${x.n} keer in totaal` : ''}. ${esc(x.extra)}</p><p class="regel">${x.regel}</p>${x.voorbeelden.map(rij).join('')}${x.thema ? `<div class="knoppen"><button class="knop stil" data-doe="thema" data-w="${x.thema}">Hierop oefenen</button></div>` : ''}`).join('') + '<div class="knoppen" style="margin-top:28px"><button class="knop" data-doe="kopieer">Kopieer dit overzicht</button></div>' : '<div class="leeg">Geen fout komt vaak genoeg terug om een patroon te noemen.</div>'}</div>`;
  Object.assign(S.acties, { vbd: w => ga('#/partij/' + w), thema: t => ga('#/oefen/thema/' + t), kopieer: async () => { const t = alsTekst(l, paren.length, soort); try { window.Telefoon?.kopieer ? Telefoon.kopieer(t) : await navigator.clipboard.writeText(t); meld('Gekopieerd'); } catch { meld('Kopiëren lukte niet'); } } });
}
