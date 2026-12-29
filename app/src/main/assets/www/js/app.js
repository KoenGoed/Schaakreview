import { Chess } from '../lib/chess.js';
import { alles, haal, zetNeer, wis, inst } from './db.js';
import { synchroniseer, onderweg, plak, REDEN } from './api.js';
import { browserPool } from './engine.js';
import { vraagReview, stopReviews, luister, rijStand, hervat } from './rij.js';
import { LABELS, SLECHT, kans } from './analyse.js';
import { uitleg, THEMAS, fig, lijn } from './uitleg.js';
import { bereken } from './stats.js';
import { verwerk, isKlaar, isBeurt, dagset, dagsleutel, reeksNu, reeksKlaar, tijden, TEMPO, tijdStat, ECHT_FOUT } from './logica.js';
import { toonToets } from './toets.js';
import { toonOpeningen, toonTrainer, toonSpel, toonWeek, toonVasteFouten, metTheorie, grafiek, grafiekKlik } from './extra.js';

import { $, esc, nl, KLASSE, I, ic, icoonKnop, lab, naamInst, diepte, wakker, meld, S, ga, nav, evalTekst, beurtVan, vorm, pijl, doelen, maakBord, app } from './ui.js';

// ---------- Partijen ----------
let bezigSync = false, laatsteSync = 0;
async function sync(luid) {
  if (bezigSync || (!luid && Date.now() - laatsteSync < 60000)) return;
  bezigSync = true; laatsteSync = Date.now(); const s = $('#syncstatus'); if (s) s.textContent = 'Partijen ophalen…';
  let tekst = '';
  try { const n = await synchroniseer(naamInst()); if (luid || n) meld(n ? `${n} nieuwe ${n === 1 ? 'partij' : 'partijen'}` : 'Geen nieuwe partijen'); }
  catch (e) { tekst = e.message; if (luid) meld(e.message); }
  bezigSync = false;
  if (/^(#\/partijen)?$/.test(location.hash)) await toonPartijen(tekst);
}
let filterK = 'alle', filterU = 'alle', aantal = 60;
async function toonPartijen(status = '') {
  const mij = ++S.beurt; const [ps, rs] = await Promise.all([alles('partijen'), alles('reviews')]); if (mij !== S.beurt) return;
  nav('partijen'); const rev = new Map(rs.map(r => [r.id, r]));
  const klassen = [...new Set(ps.map(p => p.klasse))];
  const lijst = ps.filter(p => (filterK === 'alle' || p.klasse === filterK) && (filterU === 'alle' || p.uitslag === filterU)).sort((a, b) => b.eind - a.eind);
  const ow = onderweg(ps, inst.lees('laatstGespeeld', null)), owd = ow && new Date(ow.t * 1000);
  let dag = '', html = '';
  for (const p of lijst.slice(0, aantal)) {
    const d = new Date(p.eind * 1000), dn = d.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });
    if (dn !== dag) { html += `<div class="dag">${dn}</div>`; dag = dn; }
    const a = rev.get(p.id)?.nauwkeurig[p.kleur];
    html += `<button class="rij" data-doe="open" data-w="${esc(p.id)}"><span class="uitslag ${p.uitslag}">${{ w: 'W', v: 'V', r: '½' }[p.uitslag]}</span>
      <span class="mid"><span><b>${esc(p.teg.naam)}</b> <span class="zacht num">${p.teg.rating}</span></span><span class="zacht klein">${KLASSE[p.klasse] || p.klasse}, ${esc(p.opening)}</span></span>
      <span class="rechts">${a != null ? `<span class="score num">${nl(a)}</span>` : `<span class="pil num" data-pil="${esc(p.id)}">Review</span>`}</span></button>`;
  }
  const chip = (g, w, n, aan) => `<button class="chip ${aan ? 'aan' : ''}" aria-pressed="${aan}" data-doe="${g}" data-w="${w}">${n}</button>`;
  app.innerHTML = `<div class="blad"><div class="kop"><h1>Partijen</h1>${icoonKnop('plak', 'plus', 'Partij plakken')}${icoonKnop('sync', 'ververs', 'Nieuwe partijen ophalen')}${icoonKnop('inst', 'tandwiel', 'Instellingen')}</div>
    <div class="chips">${chip('fk', 'alle', 'Alles', filterK === 'alle')}${klassen.map(k => chip('fk', k, KLASSE[k] || k, filterK === k)).join('')}${chip('fu', 'v', 'Verloren', filterU === 'v')}${chip('fu', 'w', 'Gewonnen', filterU === 'w')}${chip('fu', 'r', 'Remise', filterU === 'r')}</div>
    <div id="syncstatus" class="klein zacht" role="status">${esc(bezigSync ? 'Partijen ophalen…' : status)}</div>${ow ? `<div class="vlak" style="margin-bottom:4px"><p>Je speelde ${dagsleutel(owd) === dagsleutel() ? '' : 'gisteren '}om ${owd.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })} nog ${KLASSE[ow.klasse].toLowerCase()}.</p><p class="zacht klein">Chess.com heeft die partij nog niet vrijgegeven. Dat kan tot 12 uur duren, daarna komt hij vanzelf binnen.</p><button class="knop stil" data-doe="plak">Nu al reviewen met PGN</button></div>` : ''}${html || `<div class="leeg">${ps.length ? 'Geen partijen met dit filter.' : bezigSync ? '' : `Nog geen partijen van ${esc(naamInst())}.<button class="knop" data-doe="sync">Partijen ophalen</button>`}</div>`}
    ${lijst.length > aantal ? '<div class="knoppen"><button class="knop stil" data-doe="meer">Meer tonen</button></div>' : ''}</div>`;
  Object.assign(S.acties, { open: id => ga('#/partij/' + encodeURIComponent(id)), plak: () => ga('#/plak'), sync: () => sync(true), inst: () => ga('#/instellingen'), fk: w => { filterK = w; toonPartijen(); }, fu: w => { filterU = filterU === w ? 'alle' : w; toonPartijen(); }, meer: () => { aantal += 60; toonPartijen(); } });
  toonRij();
}

// ---------- Partij plakken ----------
let gedeeld = '';
async function toonPlak() {
  ++S.beurt; nav(null); let kleur = null; const begin = gedeeld; gedeeld = '';
  app.innerHTML = `<div class="blad">${kopTerug('Partij plakken')}<p>Kopieer in chess.com de PGN van je partij en plak hem hier. De PGN vind je daar bij Delen.</p><label class="zacht klein" for="pgn">PGN</label><textarea id="pgn" rows="7" autocapitalize="off" autocomplete="off" spellcheck="false">${esc(begin)}</textarea><div id="pf" role="status" style="margin-top:10px"></div><div class="knoppen">${window.Telefoon?.klembord ? '<button class="knop stil" data-doe="klembord">Plakken</button>' : ''}<button class="knop" data-doe="voegtoe">Review partij</button></div></div>`;
  const voeg = async () => {
    try {
      const l = await plak($('#pgn').value, naamInst(), kleur);
      if (l.length === 1) { history.replaceState(null, '', '#/partij/' + encodeURIComponent(l[0].id)); toonRoute(); } else { meld(`${l.length} partijen toegevoegd`); ga('#/partijen'); }
    } catch (e) { $('#pf').innerHTML = `<p class="mis">${esc(e.message)}</p>${e.kleurNodig ? '<div class="knoppen"><button class="knop stil" data-doe="kleur" data-w="w">Wit</button><button class="knop stil" data-doe="kleur" data-w="b">Zwart</button></div>' : ''}`; }
  };
  Object.assign(S.acties, { terug: () => history.length > 1 ? history.back() : ga('#/partijen'), voegtoe: voeg, kleur: w => { kleur = w; voeg(); }, klembord: () => { const t = Telefoon.klembord(); if (!t) return meld('Het klembord is leeg'); $('#pgn').value = t; voeg(); } });
  if (begin) voeg();
}
const kopTerug = t => `<div class="kop">${icoonKnop('terug', 'terug', 'Terug')}<h1 class="een">${t}</h1></div>`;
window.haalGedeeld = () => { const t = window.Telefoon?.gedeeld?.(); if (!t) return false; gedeeld = t; if (location.hash === '#/plak') toonRoute(); else ga('#/plak'); return true; };

// ---------- Analyse ----------
const duur = s => s < 60 ? `${nl(s, s < 10 ? 1 : 0)} s` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const tijdZin = x => `<p class="klein ${ECHT_FOUT.includes(x.label) && x.tempo !== 'normaal' ? '' : 'zacht'}">${{ nood: 'Tijdnood: je had', snel: 'Snel gezet: je had', lang: 'Lang nagedacht: je had', normaal: 'Je had' }[x.tempo]} nog ${duur(x.voor)} en gebruikte ${duur(x.gebruikt)}.</p>`;
function tijdBlok(t) {
  const f = t.denk.filter(x => ECHT_FOUT.includes(x.label)), k = Object.keys(TEMPO).map(n => [n, f.filter(x => x.tempo === n).length]).filter(x => x[1]);
  return `<h2>Tijdgebruik</h2><p>Je dacht meestal ${duur(t.med)} na per zet.${f.length ? ` Je ${f.length === 1 ? 'fout' : f.length + ' fouten'}: ${k.map(([n, a]) => `${a} ${{ nood: 'in tijdnood', snel: 'snel gezet', lang: 'na lang nadenken', normaal: 'op normaal tempo' }[n]}`).join(', ')}.` : ''}</p>`;
}
async function toonPartij(id, plyStart) {
  const mij = ++S.beurt; nav(null);
  const p = await haal('partijen', id); let r = await haal('reviews', id); if (mij !== S.beurt) return;
  if (!p) { app.innerHTML = '<div class="blad leeg">Deze partij is niet gevonden.</div>'; return; }
  const kop = `<div class="blad smal"><div class="kop">${icoonKnop('terug', 'terug', 'Terug')}<h1 class="een">${{ w: 'Gewonnen', v: 'Verloren', r: 'Remise' }[p.uitslag]} <span class="zacht" style="font-weight:400">door ${REDEN[p.reden] || p.reden}</span></h1>${r ? icoonKnop('draai', 'draai', 'Bord omdraaien') : ''}</div></div>`;
  S.acties.terug = () => history.length > 1 ? history.back() : ga('#/partijen');
  if (!r) {
    app.innerHTML = kop + `<div class="blad"><p><b>${esc(p.teg.naam)}</b> <span class="zacht">${esc(p.opening)}</span></p><div class="bordrij"><div class="bord"><div id="b"></div></div></div><div style="padding:20px 0"><p id="vt" role="status">Partij analyseren… 0%</p><div class="balk"><i id="vb" style="width:0"></i></div><p class="zacht klein" id="vh" style="margin-top:12px">Je kunt intussen iets anders doen, de review loopt door.</p></div></div>`;
    maakBord($('#b'), { viewOnly: true, orientation: p.kleur === 'w' ? 'white' : 'black' });
    S.opruimen.push(luister((soort, x, st) => {
      if (mij !== S.beurt) return;
      if (soort === 'voortgang' && st.id === id) { const v = Math.round(st.v * 100); $('#vt').textContent = `Partij analyseren… ${v}%`; $('#vb').style.width = v + '%'; }
      if (soort === 'klaar' && x.id === id) toonPartij(id, plyStart);
      if (soort === 'fout' && x.id === id) { $('#vt').textContent = x.tekst; $('#vb').parentNode.remove(); $('#vh').remove(); }
      if (soort === 'einde' && $('#vb')) { $('#vt').textContent = 'De review is gestopt.'; $('#vh').innerHTML = '<button class="knop stil" data-doe="weer">Review opnieuw starten</button>'; }
    }));
    S.acties.weer = () => toonPartij(id, plyStart);
    vraagReview([id], true); return;
  }
  const tijd = tijden(r, p.tc, p.kleur), tijdBij = new Map((tijd?.zetten || []).map(x => [x.i, x]));
  let ply = plyStart ?? 0, tab = plyStart != null ? 'zetten' : 'overzicht', kant = p.kleur === 'w' ? 'white' : 'black', bord = null, demo = null;
  const n = r.zetten.length, fenBij = i => i ? r.zetten[i - 1].fen : r.start;
  const graf = () => { const W = 400, H = 56, x = i => i / n * W, y = k => H - k * H, pt = r.witKans.map((k, i) => `${x(i).toFixed(1)},${y(k).toFixed(1)}`).join(' ');
    return `<svg class="graf" id="graf" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Verloop van de winstkans"><rect width="${W}" height="${H}" fill="#33383d"/><polygon points="0,${H} ${pt} ${W},${H}" fill="#d9d6cc"/><line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#8d9499" stroke-width="1" vector-effect="non-scaling-stroke"/>${r.zetten.map((z, i) => ['blunder', 'gemist', 'fout', 'briljant'].includes(z.label) ? `<line x1="${x(i + 1)}" x2="${x(i + 1)}" y1="${H - 9}" y2="${H}" stroke="${LABELS[z.label].kleur}" stroke-width="3" vector-effect="non-scaling-stroke"/>` : '').join('')}<line id="gl" y1="0" y2="${H}" stroke="#c98a10" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>`; };
  const speler = k => { const s = k === p.kleur ? p.ik : p.teg; return `<div class="speler"><span class="stip ${k}"></span><b>${esc(s.naam)}</b><span class="zacht num">${s.rating}</span><span class="klok num" data-klok="${k}"></span></div>`; };
  const seg = () => `<div class="seg"><button data-doe="tab" data-w="overzicht" class="${tab === 'overzicht' ? 'aan' : ''}" aria-pressed="${tab === 'overzicht'}">Overzicht</button><button data-doe="tab" data-w="zetten" class="${tab === 'zetten' ? 'aan' : ''}" aria-pressed="${tab === 'zetten'}">Zet voor zet</button></div>`;

  function overzicht() {
    const ik = p.kleur, ander = ik === 'w' ? 'b' : 'w';
    const mom = r.zetten.map((z, i) => ({ z, i })).filter(x => x.z.kleur === ik && SLECHT.includes(x.z.label)).sort((a, b) => b.z.verlies - a.z.verlies).slice(0, 4).sort((a, b) => a.i - b.i);
    app.innerHTML = kop + seg() + `<div class="blad" style="padding-top:4px"><div class="duo">${[[ik, 'Jij'], [ander, esc(p.teg.naam)]].map(([k, nm]) => `<div class="vlak"><div class="zacht klein" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${nm}</div><div class="groot num">${nl(r.nauwkeurig[k])}</div>${p.cc ? `<div class="zacht klein num">chess.com: ${nl(p.cc[k])}</div>` : ''}</div>`).join('')}</div>
      <p class="zacht klein" style="margin-top:8px">Nauwkeurigheid in %. ${esc(p.opening)}.</p><div style="border-radius:8px;overflow:hidden;margin-top:12px">${graf()}</div>
      ${mom.length ? `<h2>Belangrijkste momenten</h2>${mom.map(({ z, i }) => `<button class="rij" data-doe="naar" data-w="${i + 1}">${lab(z.label)}<span class="mid"><span><b>${Math.floor(i / 2) + 1}${z.kleur === 'w' ? '.' : '…'} ${fig(z.san)}</b></span><span class="zacht klein" style="white-space:normal">${esc(uitleg(r, i, ik).tekst[0])}</span></span></button>`).join('')}<div class="knoppen"><button class="knop" data-doe="oefen" data-w="${mom.reduce((a, b) => b.z.verlies > a.z.verlies ? b : a).i}">Oefen je grootste fout</button></div>` : '<h2>Geen fouten gevonden</h2><p class="zacht">Je speelde deze partij zonder noemenswaardige missers.</p>'}
      ${tijd ? tijdBlok(tijd) : ''}<h2>Alle zetten</h2><table><tr><th></th><th class="num">Jij</th><th class="num">Ander</th></tr>${Object.keys(LABELS).filter(l => r.telling.w[l] || r.telling.b[l]).map(l => `<tr><td>${lab(l)}${LABELS[l].naam}</td><td class="num">${r.telling[ik][l] || 0}</td><td class="num">${r.telling[ander][l] || 0}</td></tr>`).join('')}</table>
      <h2>Per fase</h2><table><tr><th></th><th class="num">Jij</th><th class="num">Ander</th></tr>${['opening', 'middenspel', 'eindspel'].filter(f => r.fasen.w[f] != null || r.fasen.b[f] != null).map(f => `<tr><td>${f[0].toUpperCase() + f.slice(1)}</td><td class="num">${nl(r.fasen[ik][f])}</td><td class="num">${nl(r.fasen[ander][f])}</td></tr>`).join('')}</table></div>`;
    $('#gl').remove(); grafKlik(i => { ply = i; tab = 'zetten'; zetten(); });
  }
  function grafKlik(f) { const g = $('#graf'), h = e => { const b = g.getBoundingClientRect(); f(Math.max(0, Math.min(n, Math.round((e.clientX - b.left) / b.width * n)))); }; g.addEventListener('pointerdown', h); g.addEventListener('pointermove', e => { if (e.buttons && tab === 'zetten') h(e); }); }
  function zetten() {
    const onder = kant === 'white' ? 'w' : 'b', boven = onder === 'w' ? 'b' : 'w';
    app.innerHTML = kop + seg() + graf() + speler(boven) + `<div class="bordrij"><div class="meter ${kant === 'black' ? 'om' : ''}"><i id="mt"></i></div><div class="bord"><div id="b"></div></div></div>` + speler(onder) + `<div class="uit" id="uit" aria-live="polite"></div>
      <div class="stuur">${icoonKnop('begin', 'begin', 'Naar begin')}${icoonKnop('min', 'terug', 'Vorige zet')}<button class="naar" data-doe="volgfout">Volgende fout</button>${icoonKnop('plus', 'volgend', 'Volgende zet')}${icoonKnop('eind', 'eind', 'Naar einde')}</div>`;
    bord = maakBord($('#b'), { viewOnly: true, orientation: kant, fen: fenBij(ply) });
    grafKlik(i => { ply = i; stand(); }); stand();
  }
  function stand() {
    clearInterval(demo); demo = null;
    const z = ply ? r.zetten[ply - 1] : null, fen = fenBij(ply), c = new Chess(fen), u = z && uitleg(r, ply - 1, p.kleur);
    bord.set({ fen, turnColor: beurtVan(fen), lastMove: z ? [z.van, z.naar] : undefined, check: c.isCheck() });
    bord.setAutoShapes(z ? [vorm(z.naar, z.label), ...(u.slecht ? [pijl(z.best)] : [])] : []);
    $('#mt').style.height = r.witKans[ply] * 100 + '%'; const gx = ply / n * 400; $('#gl').setAttribute('x1', gx); $('#gl').setAttribute('x2', gx);
    for (const k of ['w', 'b']) { const l = r.zetten.slice(0, ply).filter(q => q.kleur === k).at(-1); $(`[data-klok=${k}]`).textContent = l?.klok ? l.klok.replace(/^0:/, '').replace(/\.\d+$/, '') : ''; }
    $('[data-doe=min]').disabled = $('[data-doe=begin]').disabled = ply === 0; $('[data-doe=plus]').disabled = $('[data-doe=eind]').disabled = ply === n;
    $('#uit').innerHTML = z ? `<div class="uitkop">${lab(z.label)}<span>${fig(z.san)} <span class="zacht" style="font-weight:400">${LABELS[z.label].naam}</span></span><span class="num">${evalTekst(r.evals[ply], fen.split(' ')[1] === 'w')}</span></div>${u.tekst.map(x => `<p>${esc(x)}</p>`).join('')}${tijdBij.has(ply - 1) ? tijdZin(tijdBij.get(ply - 1)) : ''}${u.beter ? `<div class="beter"><p><b>Beter was</b> ${esc(u.beter.tekst)}</p><p class="zacht klein">${esc(u.beter.lijn)}</p><div class="knoppen"><button class="knop stil" data-doe="demo">Laat zien</button><button class="knop stil" data-doe="spel" data-w="${ply - 1}">Uitspelen</button><button class="knop" data-doe="oefen" data-w="${ply - 1}">Oefenen</button></div></div>` : c.isGameOver() ? '' : `<div class="knoppen"><button class="knop stil" data-doe="spel" data-w="${ply}">Uitspelen vanaf hier</button></div>`}`
      : `<div class="uitkop">Beginstelling</div><p class="zacht">Tik op ▸ om door de partij te lopen, of spring direct naar je fouten.</p>`;
  }
  const naar = i => { ply = Math.max(0, Math.min(n, i)); if (tab !== 'zetten') { tab = 'zetten'; zetten(); scrollTo(0, 0); } else stand(); };
  Object.assign(S.acties, { tab: w => { tab = w; clearInterval(demo); w === 'zetten' ? zetten() : overzicht(); scrollTo(0, 0); }, naar: w => naar(+w), begin: () => naar(0), eind: () => naar(n), min: () => naar(ply - 1), plus: () => naar(ply + 1),
    draai: () => { kant = kant === 'white' ? 'black' : 'white'; tab = 'zetten'; zetten(); },
    volgfout: () => { const f = r.zetten.findIndex((z, i) => i >= ply && z.kleur === p.kleur && SLECHT.includes(z.label)); f < 0 ? meld('Geen fouten van jou meer na deze zet') : naar(f + 1); },
    oefen: w => { history.replaceState(null, '', `#/partij/${encodeURIComponent(id)}/${+w + 1}`); ga(`#/oefen/fout/${encodeURIComponent(id)}/${w}`); },
    spel: w => { history.replaceState(null, '', `#/partij/${encodeURIComponent(id)}/${ply}`); ga(`#/spel/${encodeURIComponent(id)}/${w}`); },
    demo: () => { const i = ply - 1, ms = lijn(fenBij(i), r.evals[i].lijnen[0].pv, 6); let k = 0; clearInterval(demo); bord.set({ fen: fenBij(i), lastMove: undefined, check: false }); bord.setAutoShapes([]);
      demo = setInterval(() => { if (k >= ms.length) { clearInterval(demo); demo = null; setTimeout(() => { if (!demo && ply === i + 1 && $('#mt') && mij === S.beurt) stand(); }, 1600); return; } const m = ms[k++]; bord.set({ fen: m.after, lastMove: [m.from, m.to], check: new Chess(m.after).isCheck() }); }, 900); } });
  const toets = e => { if (tab === 'zetten') { if (e.key === 'ArrowLeft') naar(ply - 1); if (e.key === 'ArrowRight') naar(ply + 1); } };
  addEventListener('keydown', toets); S.opruimen.push(() => { clearInterval(demo); removeEventListener('keydown', toets); });
  tab === 'zetten' ? zetten() : overzicht();
}

// ---------- Oefenen ----------
const FAMILIE = { materiaal: ['materiaal', 'hangend', 'vork'] }, past = (o, t) => (FAMILIE[t] || [t]).includes(o.t);
let set; const oefenSet = async () => set ||= (await (await fetch('data/oefeningen.json')).json()).map(o => ({ ...o, id: 'o:' + o.f }));
const gedaan = () => inst.lees('gedaan', {});
const markeer = (id, goed) => { const g = gedaan(); g[id] = verwerk(g[id], goed); inst.zet('gedaan', g); };
const meng = a => a.map(x => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
async function eigenOef() {
  const [ps, rs] = await Promise.all([alles('partijen'), alles('reviews')]), pm = new Map(ps.map(p => [p.id, p]));
  return rs.flatMap(r => { const p = pm.get(r.id); return !p ? [] : r.fouten.map(f => ({ id: `f:${r.id}:${f.i}`, eigen: true, t: f.thema, r, i: f.i, p, verlies: f.verlies, f: f.i ? r.zetten[f.i - 1].fen : r.start, z: [r.zetten[f.i].best], v: f.i ? r.zetten[f.i - 1].uci : null })); });
}
const datum = p => new Date(p.eind * 1000).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' });

function dagTraining(eigen, s, g) {
  let d = inst.lees('dag', null); const bekend = new Set([...eigen, ...s].map(o => o.id));
  if (d?.d !== dagsleutel() || d.ids.some(i => !bekend.has(i)) || (!d.af.length && !d.eigen && eigen.length)) { d = { d: dagsleutel(), eigen: eigen.length > 0, af: [], ids: dagset(eigen, s, g).map(o => o.id) }; inst.zet('dag', d); }
  return d;
}
function dagAf(id) {
  const d = inst.lees('dag', null); if (!d || d.af.includes(id)) return; d.af.push(id); inst.zet('dag', d);
  if (d.af.length >= d.ids.length) { inst.zet('reeks', reeksKlaar(inst.lees('reeks', null))); try { window.Telefoon?.trainingKlaar(dagsleutel()); } catch {} }
}

async function toonOefenen() {
  const mij = ++S.beurt; const [eigen, s] = await Promise.all([eigenOef(), oefenSet()]); if (mij !== S.beurt) return; nav('oefenen');
  const g = gedaan(), open = eigen.filter(o => !isKlaar(g[o.id])).length, beurt = [...eigen, ...s].filter(o => isBeurt(g[o.id])).length;
  const dag = dagTraining(eigen, s, g), reeks = reeksNu(inst.lees('reeks', null)), over = dag.ids.length - dag.af.length;
  const rijen = Object.keys(THEMAS).map(t => ({ t, e: eigen.filter(o => o.t === t).length, s: s.filter(o => past(o, t)) })).filter(x => x.e || x.s.length).sort((a, b) => b.e - a.e);
  app.innerHTML = `<div class="blad"><div class="kop"><h1>Oefenen</h1></div><div class="vlak"><p style="display:flex"><b style="flex:1">Training van vandaag</b><span class="num zacht">${reeks ? `${reeks} ${reeks === 1 ? 'dag' : 'dagen'} op rij` : ''}</span></p><p class="zacht">${over ? `${dag.af.length ? `Nog ${over} van de ${dag.ids.length}` : dag.ids.length} oefeningen${eigen.length ? ', vooral uit je zwakste thema’s' : ''}.` : 'Klaar voor vandaag. Morgen staat er een nieuwe set.'}</p>${over ? `<button class="knop" data-doe="dag">${dag.af.length ? 'Verdergaan' : 'Start training'}</button>` : ''}</div>
    <h2>Meer oefenen</h2><button class="rij" data-doe="toets"><span class="mid"><b>Tijdtoets</b><span class="zacht klein">10 opgaven tegen de klok, ook op bullettempo</span></span></button>${beurt ? `<button class="rij" data-doe="herhaal"><span class="mid"><b>Fouten herhalen</b><span class="zacht klein">Oefeningen die je eerder fout had</span></span><span class="rechts score num">${beurt}</span></button>` : ''}<button class="rij" data-doe="openingen"><span class="mid"><b>Openingstrainer</b><span class="zacht klein">Oefen de openingen die je zelf speelt</span></span></button>
    <h2>Je eigen fouten</h2><div><p class="zacht">${eigen.length ? `${open} van de ${eigen.length} ${eigen.length === 1 ? 'stelling' : 'stellingen'} nog te doen. Zoek de zet die je in de partij miste.` : 'Review eerst een partij. Je fouten komen daarna hier als oefening te staan.'}</p><button class="knop stil" data-doe="${eigen.length ? 'mijn' : 'nav'}" data-w="partijen">${eigen.length ? 'Start met mijn fouten' : 'Naar mijn partijen'}</button></div>
    <h2>Per thema</h2>${rijen.map(x => `<button class="rij" data-doe="thema" data-w="${x.t}"><span class="mid"><b>${THEMAS[x.t].naam}</b><span class="zacht klein">${x.e ? `${x.e} keer misgegaan in je partijen` : 'Nog niet misgegaan in je partijen'}</span></span><span class="rechts zacht num klein">${x.s.length ? `${x.s.filter(o => isKlaar(g[o.id])).length}/${x.s.length}` : ''}</span></button>`).join('')}</div>`;
  Object.assign(S.acties, { dag: () => ga('#/oefen/dag'), toets: () => ga('#/toets'), herhaal: () => ga('#/oefen/herhaal'), openingen: () => ga('#/openingen'), mijn: () => ga('#/oefen/mijn'), thema: t => ga('#/oefen/thema/' + t) });
}

async function toonOefening(soort, a, b) {
  const mij = ++S.beurt; nav(null); const [eigen, s] = await Promise.all([eigenOef(), oefenSet()]); if (mij !== S.beurt) return;
  const g = gedaan(), vers = l => [...meng(l.filter(o => !g[o.id])), ...meng(l.filter(o => g[o.id]))]; let rij;
  if (soort === 'mijn') rij = [...eigen.filter(o => !g[o.id]).sort((x, y) => y.verlies - x.verlies), ...meng(eigen.filter(o => g[o.id]))].slice(0, 20);
  else if (soort === 'dag') { const d = dagTraining(eigen, s, g), alle = new Map([...eigen, ...s].map(o => [o.id, o])); rij = d.ids.filter(i => !d.af.includes(i)).map(i => alle.get(i)); }
  else if (soort === 'toets') { const alle = new Map([...eigen, ...s].map(o => [o.id, o])); rij = inst.lees('toetsMis', []).map(i => alle.get(i)).filter(Boolean); }
  else if (soort === 'herhaal') rij = [...eigen, ...s].filter(o => isBeurt(g[o.id])).slice(0, 20);
  else if (soort === 'thema') { const e = vers(eigen.filter(o => o.t === a)), q = vers(s.filter(o => past(o, a))); rij = []; while (rij.length < 15 && (e.length || q.length)) { if (e.length) rij.push(e.shift()); rij.push(...q.splice(0, 2)); } }
  else { const o = eigen.find(x => x.id === `f:${a}:${b}`); if (!o) { app.innerHTML = '<div class="blad leeg">Deze oefening bestaat niet meer.</div>'; return; }
    const q = vers(s.filter(x => past(x, o.t))).slice(0, 4), e = vers(eigen.filter(x => x.t === o.t && x.id !== o.id)).slice(0, q.length ? 1 : 4); rij = [o, ...q, ...e]; if (rij.length < 4) rij.push(...vers(s.filter(x => !past(x, o.t))).slice(0, 4 - rij.length)); }
  const thuis = soort === 'fout' && rij.length ? rij[0].t : null;
  let nr = 0, goedTel = 0; S.acties.terug = () => history.length > 1 ? history.back() : ga('#/oefenen');
  if (!rij.length) { app.innerHTML = '<div class="blad leeg">Hier staan nu geen oefeningen klaar.</div>'; return; }

  function start() {
    while (S.opruimen.length > basis) S.opruimen.pop()();
    const o = rij[nr], th = THEMAS[o.t]; let c = new Chess(o.f), k = 0, foutje = false, klaar = false, denkt = false; const kleur = beurtVan(o.f);
    app.innerHTML = `<div class="blad"><div class="kop">${icoonKnop('terug', 'terug', 'Terug')}<h1 style="font-size:19px">${th.naam}</h1><span class="zacht num">${nr + 1}/${rij.length}</span></div><p class="zacht klein" style="margin:0 0 10px">${o.eigen ? `Uit je partij tegen ${esc(o.p.teg.naam)}, ${datum(o.p)}` : thuis && !past(o, thuis) ? 'Extra oefening, ander thema' : 'Vergelijkbare oefening'}</p></div>
      <div class="bordrij"><div class="bord"><div id="b"></div></div></div><div class="uit" id="uit" aria-live="polite"></div>`;
    const bord = maakBord($('#b'), { orientation: kleur, fen: o.f, turnColor: kleur, lastMove: o.v ? [o.v.slice(0, 2), o.v.slice(2, 4)] : undefined, check: c.isCheck(), movable: { free: false, color: kleur, dests: doelen(c), showDests: true, events: { after: probeer } }, premovable: { enabled: false } });
    const zeg = (h, knoppen = '') => { if ($('#uit')) $('#uit').innerHTML = h + knoppen; };
    const hulp = `<div class="knoppen"><button class="knop stil" data-doe="hint">Hint</button><button class="knop stil" data-doe="oplossing">Oplossing</button></div>`;
    const vraag = `<p style="font-size:18px"><b>${kleur === 'white' ? 'Wit' : 'Zwart'} aan zet.</b> Vind de beste zet.</p>`;
    const stand = (lm) => bord.set({ fen: c.fen(), turnColor: beurtVan(c.fen()), lastMove: lm, check: c.isCheck(), movable: { color: klaar ? undefined : kleur, dests: klaar ? new Map() : doelen(c) } });
    const speel = u => { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); stand([m.from, m.to]); return m; };
    zeg(vraag, hulp);
    function af(kop) {
      klaar = true; stand(undefined); if (!foutje) goedTel++; markeer(o.id, !foutje); if (soort === 'dag') dagAf(o.id);
      const l = o.eigen ? uitleg(o.r, o.i, o.p.kleur) : null;
      const zin = l ? `<p>${esc(l.beter.tekst)}</p><p class="zacht">In de partij speelde je ${fig(o.r.zetten[o.i].san)}. ${esc(l.tekst[0])}</p>` : `<p>${lijn(o.f, o.z, 9).map(m => fig(m.san)).join(' ')}</p><p class="zacht">${th.tip}</p>`;
      zeg(`${kop}${zin}`, `<div class="knoppen"><button class="knop" data-doe="volgende">${nr + 1 < rij.length ? 'Volgende oefening' : 'Afronden'}</button></div>`);
    }
    async function probeer(van, naar) {
      if (klaar || denkt) return; const wil = o.z[k], vorige = c.fen();
      const m = c.move({ from: van, to: naar, promotion: wil.slice(0, 4) === van + naar ? wil[4] || 'q' : 'q' }), u = m.from + m.to + (m.promotion || '');
      stand([van, naar]);
      let ook = false;
      if (u !== wil && !c.isCheckmate() && o.eigen && u !== o.r.zetten[o.i].uci) {
        denkt = true; bord.set({ movable: { color: undefined } }); zeg('<p class="zacht">Even kijken…</p>');
        try { const e = (await (await browserPool()).eval(c.fen(), { nodes: diepte(), multipv: 1 })).lijnen[0]; ook = kans(o.r.evals[o.i].lijnen[0]) - (1 - kans(e)) < 0.03; } catch {}
        denkt = false; if (mij !== S.beurt) return;
      }
      if (u === wil || c.isCheckmate() || ook) {
        k++;
        if (ook || c.isCheckmate() || k >= o.z.length) return af(`<p class="goed" style="font-size:18px"><b>${ook ? 'Ook goed!' : 'Goed gezien!'}</b></p>`);
        zeg('<p class="goed" style="font-size:18px"><b>Goed, ga door.</b></p>', hulp); bord.set({ movable: { color: undefined } });
        setTimeout(() => { if (mij === S.beurt && rij[nr] === o && !klaar) speel(o.z[k++]); }, 450);
      } else {
        foutje = true; denkt = true; const zelfde = o.eigen && u === o.r.zetten[o.i].uci;
        zeg(`<p class="mis" style="font-size:18px"><b>${zelfde ? 'Dit speelde je in de partij.' : 'Er is iets beters.'}</b></p><p class="zacht">Probeer het nog een keer.</p>`, hulp); bord.set({ movable: { color: undefined } });
        setTimeout(() => { denkt = false; if (mij === S.beurt && rij[nr] === o && !klaar) { c = new Chess(vorige); stand(undefined); } }, 700);
      }
    }
    Object.assign(S.acties, {
      hint: () => { if (denkt || klaar) return; foutje = true; bord.set({ highlight: { lastMove: true, check: true, custom: new Map([[o.z[k].slice(0, 2), 'hint']]) } }); $('#uit').querySelector('p').outerHTML = `<p>${th.tip}</p>`; },
      oplossing: () => { if (denkt || klaar) return; foutje = true; klaar = true; const rest = o.z.slice(k); const stap = () => { if (mij !== S.beurt || rij[nr] !== o) return; if (!rest.length) return af('<p style="font-size:18px"><b>Dit was de oplossing.</b></p>'); speel(rest.shift()); setTimeout(stap, 800); }; stap(); },
      volgende: () => { if (++nr < rij.length) { start(); scrollTo(0, 0); } else app.innerHTML = `<div class="blad"><div class="kop">${icoonKnop('terug', 'terug', 'Terug')}<h1 style="font-size:19px">Klaar</h1></div><div class="leeg"><div class="groot num" style="color:var(--tekst)">${goedTel} van ${rij.length}</div><p>in één keer goed, zonder hulp</p>${goedTel < rij.length ? '<p>De rest komt over 2 dagen terug.</p>' : ''}${soort === 'dag' ? `<p style="color:var(--tekst)"><b>${reeksNu(inst.lees('reeks', null))} ${reeksNu(inst.lees('reeks', null)) === 1 ? 'dag' : 'dagen'} op rij</b></p>` : ''}<button class="knop" data-doe="terug">Terug</button></div></div>`; },
    });
  }
  const basis = S.opruimen.length; start();
}

// ---------- Statistieken ----------
let statK = 'alle', reeksBezig = null;
async function toonStatistieken() {
  const mij = ++S.beurt; const [alle, rs] = await Promise.all([alles('partijen'), alles('reviews')]); if (mij !== S.beurt) return; nav('statistieken'); await metTheorie(alle); if (mij !== S.beurt) return;
  const ps = alle.filter(p => statK === 'alle' || p.klasse === statK), s = bereken(ps, rs), klassen = [...new Set(alle.map(p => p.klasse))];
  const heeft = new Set(rs.map(r => r.id)), nog = ps.filter(p => !heeft.has(p.id)).sort((a, b) => b.eind - a.eind);
  const staaf = (naam, w, max, tekst, attr = '') => `<${attr ? 'button' : 'div'} class="staaf" ${attr}><span>${naam}</span><span class="spoor"><i style="width:${max ? w / max * 100 : 0}%"></i></span><span class="num">${tekst}</span></${attr ? 'button' : 'div'}>`;
  const th = Object.entries(s.themas).sort((a, b) => b[1] - a[1]), op = k => s.openingen.filter(o => o.kleur === k).slice(0, 6);
  const vaak = s.openingen.filter(o => o.n >= 3).sort((a, b) => b.score - a.score), pct = x => Math.round(x * 100) + '%';
  const uit = vaak.length > 1 ? `<p>Je beste opening is <b>${esc(vaak[0].naam)}</b> met ${vaak[0].kleur === 'w' ? 'wit' : 'zwart'} (${pct(vaak[0].score)}). Het lastigst gaat <b>${esc(vaak.at(-1).naam)}</b> met ${vaak.at(-1).kleur === 'w' ? 'wit' : 'zwart'} (${pct(vaak.at(-1).score)}).</p>` : '';
  const f = Object.entries(s.fasen).filter(x => x[1].n), zwak = f.length > 1 ? f.reduce((a, b) => b[1].acc < a[1].acc ? b : a)[0] : null;
  const rk = statK !== 'alle' ? statK : klassen.map(k => [k, alle.filter(p => p.klasse === k).length]).sort((a, b) => b[1] - a[1])[0]?.[0];
  const punt = (p, y) => ({ x: p.eind, y, tekst: `tegen ${p.teg.naam}, ${datum(p)}` }), rat = alle.filter(p => p.klasse === rk).sort((a, b) => a.eind - b.eind).map(p => punt(p, p.ik.rating)), acc = s.reeks.map(q => punt(q.p, q.acc));
  const rv = new Map(rs.map(r => [r.id, r])), tj = tijdStat(ps.filter(p => rv.has(p.id)).map(p => [p, rv.get(p.id)])), maxK = Math.max(...Object.values(tj.t).map(x => x.kans));
  app.innerHTML = `<div class="blad"><div class="kop"><h1>Statistieken</h1></div><div class="chips"><button class="chip ${statK === 'alle' ? 'aan' : ''}" data-doe="sk" data-w="alle">Alles</button>${klassen.map(k => `<button class="chip ${statK === k ? 'aan' : ''}" data-doe="sk" data-w="${k}">${KLASSE[k] || k}</button>`).join('')}</div>
    ${!s.n ? '<div class="leeg">Nog geen partijen om te tonen.</div>' : `<div class="duo"><div class="vlak"><div class="zacht klein">Score</div><div class="groot num">${pct((s.w + s.r / 2) / s.n)}</div><div class="zacht klein">uit ${s.n} ${s.n === 1 ? 'partij' : 'partijen'}</div></div><div class="vlak"><div class="zacht klein">Nauwkeurigheid</div><div class="groot num">${nl(s.acc)}</div><div class="zacht klein">uit ${s.beoordeeld} ${s.beoordeeld === 1 ? 'review' : 'reviews'}</div></div></div>
    <div class="wrv">${[['w', 'winst'], ['r', 'remise'], ['v', 'verlies']].map(([k, v]) => s[k] ? `<i style="flex:${s[k]};background:var(--${v})"></i>` : '').join('')}</div><div class="zacht klein num">${s.w} gewonnen, ${s.r} remise, ${s.v} verloren</div>
    <button class="rij" style="margin-top:12px" data-doe="vast"><span class="mid"><b>Mijn vaste fouten</b><span class="zacht klein">Wat je steeds herhaalt, met voorbeelden</span></span></button><button class="rij" data-doe="week"><span class="mid"><b>Weekoverzicht</b><span class="zacht klein">Wat ging beter, wat slechter en waar je op moet letten</span></span></button>
    ${nog.length ? `<div class="vlak" style="margin-top:20px" id="reeks"><p>${s.beoordeeld ? `Nog ${nog.length} partijen zonder review.` : 'Nauwkeurigheid, fases en fouten verschijnen hier zodra je partijen reviewt.'}</p><button class="knop ${s.beoordeeld ? 'stil' : ''}" data-doe="reeks">Review de laatste ${Math.min(10, nog.length)}</button></div>` : ''}
    ${rat.length > 1 ? `<h2>Rating ${KLASSE[rk] || rk}</h2>${grafiek('gr', rat, 0)}` : ''}
    ${s.reeks.length > 1 ? `<h2>Nauwkeurigheid door de tijd</h2>${grafiek('ga', acc, 1)}` : ''}
    ${f.length ? `<h2>Per fase</h2>${zwak ? `<p>Je laat het meeste liggen in ${zwak === 'opening' ? 'de opening' : 'het ' + zwak}.</p>` : ''}${f.map(([n, x]) => staaf(n[0].toUpperCase() + n.slice(1), x.acc, 100, nl(x.acc))).join('')}<p class="zacht klein">Gemiddelde nauwkeurigheid in %.</p>` : ''}
    ${th.length ? `<h2>Waar het misgaat</h2>${th.map(([t, n]) => staaf(THEMAS[t].naam, n, th[0][1], n, `data-doe="thema" data-w="${t}"`)).join('')}<p class="zacht klein">Tik op een thema om het te oefenen.</p>` : ''}
    ${tj.fout ? `<h2>Tijd en fouten</h2>${tj.zin ? `<p>${tj.zin}</p>` : ''}${Object.entries(tj.t).filter(([, x]) => x.n).map(([k, x]) => staaf(TEMPO[k], x.kans, maxK, nl(x.kans * 100, 0) + '%')).join('')}<p class="zacht klein">Deel van je zetten dat een fout, gemiste kans of blunder was.</p>` : ''}
    <h2>Openingen</h2>${uit}${[['w', 'Met wit'], ['b', 'Met zwart']].map(([k, n]) => op(k).length ? `<table style="margin-bottom:16px"><tr><th>${n}</th><th class="num">Partijen</th><th class="num">Score</th></tr>${op(k).map(o => `<tr><td>${esc(o.naam)}</td><td class="num">${o.n}</td><td class="num">${pct(o.score)}</td></tr>`).join('')}</table>` : '').join('')}<p class="zacht klein">Score telt een remise als een halve winst.</p><button class="knop stil" data-doe="openingen">Openingen oefenen</button>`}</div>`;
  Object.assign(S.acties, { sk: w => { statK = w; toonStatistieken(); }, thema: t => ga('#/oefen/thema/' + t), reeks: () => reviewReeks(nog.slice(0, 10)), vast: () => ga('#/vastefouten'), week: () => ga('#/week'), openingen: () => ga('#/openingen') });
  grafiekKlik('gr', rat, 0); grafiekKlik('ga', acc, 1);
}
const reviewReeks = lijst => { vraagReview(lijst.map(p => p.id)); toonRij(); };
/** Toont de lopende wachtrij in het reviewblok van dit scherm, en als dunne lijn bovenaan elk scherm. */
function toonRij() {
  const st = rijStand(), lijn = $('#rijlijn'); lijn.style.width = st.actief ? Math.max(2, st.deel * 100) + '%' : '0';
  document.querySelectorAll('[data-pil]').forEach(e => { const id = e.dataset.pil; e.textContent = id === st.id ? Math.round(st.v * 100) + '%' : st.wacht.includes(id) ? 'Wacht' : 'Review'; });
  const el = $('#reeks'); if (!el || !st.actief) return;
  if (!$('#rt')) { el.innerHTML = '<p id="rt" role="status"></p><div class="balk"><i id="rb" style="width:0"></i></div><p class="zacht klein" style="margin:10px 0 0">Dit loopt door als je iets anders doet of je scherm uitzet. Veeg de app alleen niet weg.</p><div class="knoppen"><button class="knop stil" data-doe="stopreeks">Stoppen</button></div>'; S.acties.stopreeks = stopReviews; }
  $('#rt').textContent = `Review ${Math.min(st.klaar + 1, st.totaal)} van ${st.totaal}${st.naam ? `, tegen ${st.naam}` : ''}`; $('#rb').style.width = st.deel * 100 + '%';
}
luister((soort, x) => {
  toonRij();
  if (soort === 'klaar') { const e = document.querySelector(`[data-pil="${CSS.escape(x.id)}"]`); if (e) haal('partijen', x.id).then(p => { e.outerHTML = `<span class="score num">${nl(x.nauwkeurig[p.kleur])}</span>`; }); }
  if (soort === 'fout') meld(x.tekst);
  if (soort === 'einde') { if (x.gelukt > 1) meld(`${x.gelukt} reviews klaar`); if (/^#\/(statistieken|vastefouten|week)/.test(location.hash)) toonRoute(); }
});

// ---------- Instellingen ----------
async function toonInstellingen() {
  ++S.beurt; nav(null); const her = inst.lees('herinnering', { aan: false, tijd: '19:00' }); const keuzes = [[60000, 'Snel', 'Kortste wachttijd, iets minder precies'], [150000, 'Normaal', 'Goede balans'], [500000, 'Grondig', 'Duurt ongeveer drie keer zo lang']];
  app.innerHTML = `<div class="blad"><div class="kop">${icoonKnop('terug', 'terug', 'Terug')}<h1>Instellingen</h1></div><h2><label for="nm">Gebruikersnaam op chess.com</label></h2><input type="text" id="nm" value="${esc(naamInst())}" autocapitalize="off" autocomplete="off" spellcheck="false"><div class="knoppen"><button class="knop stil" data-doe="naam">Opslaan</button></div>
    <h2>Diepte van de analyse</h2>${keuzes.map(([w, n, t]) => `<button class="keus ${diepte() === w ? 'aan' : ''}" aria-pressed="${diepte() === w}" data-doe="diep" data-w="${w}"><span class="rond"></span><span>${n}<br><span class="zacht klein">${t}</span></span></button>`).join('')}<p class="zacht klein" style="margin-top:8px">Geldt voor nieuwe reviews.</p>
    ${window.Telefoon ? `<h2>Dagelijkse herinnering</h2><button class="keus ${her.aan ? 'aan' : ''}" aria-pressed="${her.aan}" data-doe="her"><span class="rond"></span><span>Melding als je training nog niet klaar is</span></button>${her.aan ? `<label class="keus"><span style="flex:1">Tijd</span><input type="time" id="ht" value="${her.tijd}"></label>` : ''}` : ''}
    <h2>Reviews</h2><div class="knoppen" style="margin-top:0"><button class="knop stil" data-doe="wis">Alle reviews opnieuw laten doen</button></div>
    <h2>Over de scores</h2><p class="zacht">Labels en nauwkeurigheid komen van Stockfish en een openbare rekenmethode. Chess.com gebruikt een eigen, geheime formule, dus kleine verschillen zijn normaal. Heb je een partij daar al gereviewd, dan staat hun score erbij.</p><p class="zacht klein">Stockfish en Chessground vallen onder de GPL-3-licentie. Deze app hoort niet bij chess.com.</p></div>`;
  $('#ht')?.addEventListener('change', e => { if (!e.target.value) return; const h = { aan: true, tijd: e.target.value }; inst.zet('herinnering', h); Telefoon.herinnering(true, h.tijd); meld('Herinnering om ' + h.tijd); });
  let zeker = false;
  Object.assign(S.acties, { terug: () => history.length > 1 ? history.back() : ga('#/partijen'), her: () => { const h = { ...her, aan: !her.aan }; inst.zet('herinnering', h); Telefoon.herinnering(h.aan, h.tijd); toonInstellingen(); }, diep: w => { inst.zet('nodes', +w); toonInstellingen(); },
    naam: async () => { const v = $('#nm').value.trim(); if (!v) return meld('Vul een gebruikersnaam in'); if (v.toLowerCase() !== naamInst().toLowerCase()) { stopReviews(); await wis('partijen'); await wis('reviews'); try { localStorage.removeItem('sync:' + v.toLowerCase()); } catch {} } inst.zet('naam', v); ga('#/partijen'); laatsteSync = 0; sync(true); },
    wis: async (w, k) => { if (!zeker) { zeker = true; k.textContent = 'Zeker weten? Tik nog een keer'; return; } stopReviews(); await wis('reviews'); meld('Reviews gewist'); toonInstellingen(); } });
}

// ---------- Navigatie ----------
function toonRoute() {
  while (S.opruimen.length) S.opruimen.pop()(); S.acties = { nav: r => ga('#/' + r) }; scrollTo(0, 0);
  const d = location.hash.slice(2).split('/').map(decodeURIComponent);
  const f = { partij: () => toonPartij(d[1], d[2] ? +d[2] : undefined), oefenen: toonOefenen, oefen: () => toonOefening(d[1], d[2], d[3]), statistieken: toonStatistieken, instellingen: toonInstellingen, plak: toonPlak, vastefouten: () => toonVasteFouten(reviewReeks), toets: () => toonToets({ eigenOef, oefenSet, gedaan, markeer, datum }), openingen: toonOpeningen, opening: () => toonTrainer(d[1], d[2]), spel: () => toonSpel(d[1], +d[2]), week: () => toonWeek(+(d[1] || 0), reviewReeks) }[d[0]] || (() => toonPartijen());
  return Promise.resolve(f()).then(toonRij).catch(e => { console.error(e); app.innerHTML = `<div class="blad leeg">Er ging iets mis: ${esc(e.message)}</div>`; });
}
addEventListener('hashchange', toonRoute);
window.terugknop = () => { if (/^(#\/(partijen)?)?$/.test(location.hash)) return false; history.length > 1 ? history.back() : ga('#/partijen'); return true; };
window.meldingGeweigerd = () => { inst.zet('herinnering', { ...inst.lees('herinnering', { tijd: '19:00' }), aan: false }); meld('Meldingen staan uit voor deze app'); if (location.hash === '#/instellingen') toonInstellingen(); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(false); });
await toonRoute(); hervat(); sync(false); window.haalGedeeld();
