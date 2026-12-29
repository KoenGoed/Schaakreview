// Rekenwerk zonder scherm: herhalen, dagset, tijdgebruik, theorie en weekvergelijking.
import { Chess } from '../lib/chess.js';
import { opening } from './analyse.js';
import { THEMAS } from './uitleg.js';
export const DAG = 864e5;
const twee = x => String(x).padStart(2, '0');
export const dagsleutel = (d = new Date()) => `${d.getFullYear()}-${twee(d.getMonth() + 1)}-${twee(d.getDate())}`;
const over = (nu, dagen) => { const d = new Date(nu); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + dagen); return +d; };
const gem = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const mediaan = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

// ---------- Fouten herhalen ----------
// Fout: over 2 dagen terug. Daarna goed: nog één keer na 5 dagen. Dan weer goed: klaar.
const lees = g => g === 1 ? { k: 1 } : g === 0 ? { k: 0, n: 0, tot: 0 } : g || null;
export function verwerk(oud, goed, nu = Date.now()) {
  const g = lees(oud);
  if (!goed) return { k: 0, n: 0, tot: over(nu, 2) };
  if (!g || g.k) return { k: 1 };
  if (nu < g.tot) return g;                                     // te vroeg geoefend telt nog niet mee
  return g.n >= 1 ? { k: 1 } : { k: 0, n: g.n + 1, tot: over(nu, 5) };
}
export const isKlaar = g => lees(g)?.k === 1;
export const isBeurt = (g, nu = Date.now()) => { const x = lees(g); return !!x && !x.k && x.tot <= nu; };

// ---------- Dagelijkse training ----------
export function zwakste(eigen, nu = Date.now()) {
  const recent = eigen.filter(o => nu - o.p.eind * 1000 < 30 * DAG), t = {};
  (recent.length >= 5 ? recent : eigen).forEach(o => { t[o.t] = (t[o.t] || 0) + 0.05 + o.verlies; });
  return Object.keys(t).sort((a, b) => t[b] - t[a]);
}
export function dagset(eigen, set, g, nu = Date.now(), n = 5) {
  const top = zwakste(eigen, nu).slice(0, 3), rang = o => (top.indexOf(o.t) + 99) % 99, uit = [];
  const nieuw = o => !g[o.id], neem = (l, m) => { for (const o of l) { if (uit.length >= n || m-- <= 0) break; if (!uit.includes(o)) uit.push(o); } };
  neem([...eigen, ...set].filter(o => isBeurt(g[o.id], nu)), 3);
  neem(eigen.filter(o => nieuw(o) && top.includes(o.t)).sort((a, b) => rang(a) - rang(b) || b.verlies - a.verlies), 2);
  const vers = set.filter(nieuw).sort(() => Math.random() - 0.5);
  for (const t of top) neem(vers.filter(o => o.t === t), 1);
  neem(vers.filter(o => top.includes(o.t)), n); neem(eigen.filter(nieuw), n); neem(vers, n); neem([...eigen, ...set].filter(o => !isKlaar(g[o.id])), n); neem(set, n);
  return uit;
}
/** Reeks van dagen: telt door als je gisteren of vandaag klaar was. */
export function reeksNu(r, nu = new Date()) { if (!r) return 0; const g = new Date(nu); g.setDate(g.getDate() - 1); return [dagsleutel(nu), dagsleutel(g)].includes(r.d) ? r.n : 0; }
export function reeksKlaar(r, nu = new Date()) { return r?.d === dagsleutel(nu) ? r : { d: dagsleutel(nu), n: reeksNu(r, nu) + 1 }; }

// ---------- Tijdgebruik ----------
const sec = k => k.split(':').reduce((a, x) => a * 60 + +x, 0);
export const TEMPO = { nood: 'In tijdnood', snel: 'Snel gezet', normaal: 'Normaal tempo', lang: 'Lang nagedacht' };
export const ECHT_FOUT = ['fout', 'gemist', 'blunder'];
/** Per eigen zet: {i, gebruikt, voor, tempo}. null als er geen klok is (dagschaak). */
export function tijden(r, tc, kleur) {
  const m = /^(\d+)(?:\+(\d+(?:\.\d+)?))?$/.exec(tc || ''); if (!m) return null;
  const basis = +m[1], inc = +(m[2] || 0); let vorig = basis; const uit = [];
  for (let i = 0; i < r.zetten.length; i++) {
    const z = r.zetten[i]; if (z.kleur !== kleur) continue; if (!z.klok) return null;
    const rest = sec(z.klok); uit.push({ i, gebruikt: Math.max(0, vorig + inc - rest), voor: vorig, label: z.label }); vorig = rest;
  }
  const denk = uit.filter(x => !['boek', 'gedwongen'].includes(x.label)), med = mediaan(denk.map(x => x.gebruikt));
  for (const x of uit) x.tempo = x.voor < Math.max(10, basis * 0.1) ? 'nood' : x.gebruikt < Math.max(1.5, med * 0.35) ? 'snel' : x.gebruikt > Math.max(5, med * 2.5) ? 'lang' : 'normaal';
  return { zetten: uit, denk, med };
}
export function tijdStat(paren) {
  const t = Object.fromEntries(Object.keys(TEMPO).map(k => [k, { n: 0, fout: 0 }]));
  for (const [p, r] of paren) tijden(r, p.tc, p.kleur)?.denk.forEach(x => { t[x.tempo].n++; if (ECHT_FOUT.includes(x.label)) t[x.tempo].fout++; });
  const n = Object.values(t).reduce((s, x) => s + x.n, 0), fout = Object.values(t).reduce((s, x) => s + x.fout, 0);
  for (const x of Object.values(t)) x.kans = x.n ? x.fout / x.n : 0;
  const erg = Object.entries(t).filter(([k, x]) => x.n >= 15 && x.fout >= 3 && k !== 'normaal').sort((a, b) => b[1].kans - a[1].kans)[0];
  let zin = '';
  if (n && t.normaal.n >= 15) zin = erg && erg[1].kans > t.normaal.kans * 1.3
    ? { nood: 'In tijdnood gaat het vaker mis dan bij normaal tempo. Bewaar meer tijd voor het einde.', snel: 'Als je snel zet gaat het vaker mis. Controleer eerst of er iets hangt.', lang: 'Na lang nadenken gaat het vaker mis. Dat zijn vaak ook de lastigste stellingen.' }[erg[0]]
    : 'Je tempo maakt weinig verschil: je fouten komen niet door de klok.';
  return { t, n, fout, zin };
}

// ---------- Openingstheorie ----------
export const stam = naam => naam.split(':')[0].split(',')[0].trim();
export function theorieZetten(fen) { return new Chess(fen).moves({ verbose: true }).map(m => ({ uci: m.from + m.to + (m.promotion || ''), san: m.san, naam: opening(m.after) })).filter(x => x.naam != null); }
/** Volgt een partij tot hij de theorie verlaat. */
export function theorie(pgn, kleur) {
  if (/\[SetUp "1"\]/.test(pgn)) return { fam: null, uci: [], ply: 0 };
  const tekst = pgn.replace(/^\s*\[[^\n]*\]\s*$/gm, '').replace(/\{[^}]*\}/g, ' ').replace(/\d+\.+/g, ' ');
  const c = new Chess(), uit = { fam: null, naam: null, uci: [], ply: 0, af: null };
  for (const san of tekst.split(/\s+/).filter(x => /^[KQRBNOa-h]/.test(x)).slice(0, 44)) {
    let m; const voor = c.fen(); try { m = c.move(san); } catch { break; }
    const n = opening(m.after), uci = m.from + m.to + (m.promotion || '');
    if (n == null) { if (m.color === kleur && theorieZetten(voor).length) uit.af = { fen: voor, uci, san: m.san, zet: Math.floor(uit.ply / 2) + 1 }; break; }
    uit.uci.push(uci); uit.ply++; if (n) { uit.naam = n.split('|')[1]; uit.fam = stam(uit.naam); }
  }
  return uit;
}
export function openingLijst(partijen) {
  const m = {};
  for (const p of partijen) { if (!p.th?.fam) continue; const k = p.kleur + p.th.fam, o = m[k] ||= { fam: p.th.fam, kleur: p.kleur, n: 0, punten: 0, af: [] }; o.n++; o.punten += p.uitslag === 'w' ? 1 : p.uitslag === 'r' ? 0.5 : 0; if (p.th.af) o.af.push(p.th.af); }
  return Object.values(m).map(o => {
    const t = {}; o.af.forEach(a => { const k = a.fen.split(' ').slice(0, 3).join(' ') + a.uci; (t[k] ||= { ...a, n: 0 }).n++; });
    return { ...o, score: o.punten / o.n, gemZet: gem(o.af.map(a => a.zet)), vaak: Object.values(t).sort((a, b) => b.n - a.n)[0] || null };
  }).sort((a, b) => b.n - a.n);
}
/** Zettenboom van één opening: pad -> {kinderen: Map(uci -> aantal lijnen), naam} */
export function boom(lijnen, fam) {
  const b = new Map([['', { kinderen: new Map(), naam: null }]]);
  for (const [naam, reeks] of lijnen) {
    if (stam(naam) !== fam) continue; let pad = '';
    for (const u of reeks.split(' ')) { const k = b.get(pad).kinderen; k.set(u, (k.get(u) || 0) + 1); pad += (pad && ' ') + u; if (!b.has(pad)) b.set(pad, { kinderen: new Map(), naam: null }); }
    b.get(pad).naam = naam;
  }
  return b;
}

// ---------- Week ----------
export function weekStart(d = new Date(), verschuif = 0) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - (x.getDay() + 6) % 7 + verschuif * 7); return x; }
export function week(partijen, rev, start) {
  const eind = weekStart(start, 1), a = +start / 1000, b = +eind / 1000, ps = partijen.filter(p => p.eind >= a && p.eind < b).sort((x, y) => x.eind - y.eind);
  const rs = ps.filter(p => rev.has(p.id)).map(p => [p, rev.get(p.id)]), rating = {}, themas = {};
  for (const p of ps) { const v = rating[p.klasse] ||= { van: partijen.filter(q => q.klasse === p.klasse && q.eind < a).sort((x, y) => y.eind - x.eind)[0]?.ik.rating ?? p.ik.rating }; v.naar = p.ik.rating; }
  rs.forEach(([, r]) => r.fouten.forEach(f => { themas[f.thema] = (themas[f.thema] || 0) + 1; }));
  const tel = u => ps.filter(p => p.uitslag === u).length, w = tel('w'), r = tel('r');
  return { ps, n: ps.length, w, r, v: tel('v'), score: ps.length ? (w + r / 2) / ps.length : null, rating, themas, beoordeeld: rs.length, acc: gem(rs.map(([p, x]) => x.nauwkeurig[p.kleur])),
    fouten: rs.length ? rs.reduce((s, [, x]) => s + x.fouten.filter(f => ECHT_FOUT.includes(f.label)).length, 0) / rs.length : null, tijd: tijdStat(rs) };
}
const g1 = x => x.toLocaleString('nl-NL', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
export function vergelijk(nu, vorig, klasse = k => k) {
  const beter = [], slechter = [], op = []; const zet = (goed, t) => (goed ? beter : slechter).push(t);
  for (const [k, v] of Object.entries(nu.rating)) { const d = v.naar - v.van; if (Math.abs(d) >= 5) zet(d > 0, `Je rating voor ${klasse(k)} ging van ${v.van} naar ${v.naar}.`); }
  if (nu.n >= 3 && vorig.n >= 3 && Math.abs(nu.score - vorig.score) >= 0.08) zet(nu.score > vorig.score, `Je haalde ${Math.round(nu.score * 100)}% van de punten, de week ervoor ${Math.round(vorig.score * 100)}%.`);
  if (nu.beoordeeld >= 2 && vorig.beoordeeld >= 2) {
    if (Math.abs(nu.acc - vorig.acc) >= 1.5) zet(nu.acc > vorig.acc, `Je nauwkeurigheid was ${g1(nu.acc)}, de week ervoor ${g1(vorig.acc)}.`);
    if (Math.abs(nu.fouten - vorig.fouten) >= 0.4) zet(nu.fouten < vorig.fouten, `Je maakte ${g1(nu.fouten)} fouten per partij, de week ervoor ${g1(vorig.fouten)}.`);
  }
  const t = Object.entries(nu.themas).sort((a, b) => b[1] - a[1])[0];
  if (t) op.push({ tekst: `${THEMAS[t[0]].naam} ging het vaakst mis (${t[1]} keer). ${THEMAS[t[0]].tip}`, thema: t[0] });
  if (nu.tijd.zin && !/weinig verschil/.test(nu.tijd.zin)) op.push({ tekst: nu.tijd.zin });
  return { beter, slechter, op };
}

// ---------- Tijdtoets ----------
export const TEMPOS = { bullet: ['Bullet', 0.6], blitz: ['Blitz', 1], rustig: ['Rustig', 1.7] };
export const ZWAARTE = [['Makkelijk', 8], ['Gemiddeld', 14], ['Moeilijk', 25]];
/** 0 makkelijk, 1 gemiddeld, 2 moeilijk: hoe verder je moet rekenen en hoe minder opvallend het motief, hoe zwaarder. */
export function zwaarte(o) { return o.z.length >= 3 ? 2 : ['hangend', 'mat', 'promotie'].includes(o.t) ? 0 : 1; }
export const tijdVoor = (o, tempo) => Math.round((ZWAARTE[zwaarte(o)][1] + (o.z.length >= 5 ? 10 : 0)) * TEMPOS[tempo][1]);
/** Opbouw van makkelijk naar moeilijk: 4, 3 en 3. Eigen fouten eerst, hooguit de helft; al gemaakte opgaven alleen als aanvulling. */
export function toetsSet(eigen, set, g, n = 10) {
  const meng = a => a.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const uit = [], doel = [Math.round(n * 0.4), Math.round(n * 0.3), n - Math.round(n * 0.4) - Math.round(n * 0.3)]; let e = 0;
  const bron = [...meng(eigen), ...meng(set.filter(o => !isKlaar(g[o.id]))), ...meng(set.filter(o => isKlaar(g[o.id])))];
  const neem = (z, m) => { for (const o of bron) { if (m <= 0) break; if (zwaarte(o) !== z || uit.includes(o) || (o.eigen && e >= n / 2)) continue; uit.push(o); if (o.eigen) e++; m--; } };
  doel.forEach((m, z) => neem(z, m)); for (const z of [1, 2, 0]) neem(z, n - uit.length);
  return uit.sort((a, b) => zwaarte(a) - zwaarte(b));
}
export const beterDan = (a, b) => !b || a.goed > b.goed || (a.goed === b.goed && a.tijd < b.tijd);
