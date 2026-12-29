// Rekenkern: partij -> beoordeling per zet. Draait in de app en in de tests (Node).
import { Chess } from '../lib/chess.js';
import openings from '../data/openings.js';

export const WAARDE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const LABELS = {
  briljant:      { naam: 'Briljant',        teken: '!!', kleur: '#22b8a7' },
  sterk:         { naam: 'Sterk',           teken: '!',  kleur: '#5b93d6' },
  beste:         { naam: 'Beste',           teken: '★',  kleur: '#7fb04f' },
  uitstekend:    { naam: 'Uitstekend',      teken: '✓',  kleur: '#7fb04f' },
  goed:          { naam: 'Goed',            teken: '●',  kleur: '#91a889' },
  boek:          { naam: 'Boekzet',         teken: 'B',  kleur: '#b08b67' },
  gedwongen:     { naam: 'Gedwongen',       teken: '→',  kleur: '#8b929c' },
  onnauwkeurig:  { naam: 'Onnauwkeurig',    teken: '?!', kleur: '#e8bf45' },
  fout:          { naam: 'Fout',            teken: '?',  kleur: '#e8903c' },
  gemist:        { naam: 'Gemiste kans',    teken: '×',  kleur: '#f0776a' },
  blunder:       { naam: 'Blunder',         teken: '??', kleur: '#e04f4f' },
};
export const SLECHT = ['onnauwkeurig', 'fout', 'gemist', 'blunder'];

const epd = fen => fen.split(' ').slice(0, 4).join(' ');
export const opening = fen => openings[epd(fen)] ?? null;

/** Winstkans 0..1 voor de speler aan zet (formule van Lichess). */
export function kans(s) {
  if (!s) return 0.5;
  if (s.mate != null) return s.mate > 0 ? 1 : 0;
  const cp = Math.max(-1000, Math.min(1000, s.cp));
  return 1 / (1 + Math.exp(-0.00368208 * cp));
}

/** Beoordeling van een eindstand zonder engine, of null. */
export function eindstand(c) {
  if (c.isCheckmate()) return { lijnen: [{ mate: 0, pv: [] }] };
  if (c.isStalemate() || c.isInsufficientMaterial()) return { lijnen: [{ cp: 0, pv: [] }] };
  return null;
}

/** Netto winst van slaan op een veld door de speler aan zet. */
export function see(c, veld) {
  const doel = c.get(veld);
  if (!doel || doel.color === c.turn()) return 0;
  const slagen = c.moves({ verbose: true }).filter(m => m.to === veld && m.captured);
  if (!slagen.length) return 0;
  slagen.sort((a, b) => (WAARDE[a.piece] || 100) - (WAARDE[b.piece] || 100));
  const m = slagen[0];
  c.move(m);
  const w = WAARDE[m.captured] - see(c, veld);
  c.undo();
  return Math.max(0, w);
}

/** Grootste stuk (geen pion) dat de speler aan zet kan winnen: {veld, winst, stuk}. */
export function hangend(c) {
  let best = null;
  const velden = new Set(c.moves({ verbose: true }).filter(m => m.captured && m.captured !== 'p').map(m => m.to));
  for (const v of velden) {
    const w = see(c, v), stuk = c.get(v);
    if (stuk && w >= 2 && (!best || w > best.winst)) best = { veld: v, winst: w, stuk: stuk.type };
  }
  return best;
}

/** Kon de tegenstander dit stuk vóór de zet ook al winnen? */
function hingAl(fen, veld) {
  const d = fen.split(' '); d[1] = d[1] === 'w' ? 'b' : 'w'; d[3] = '-';
  try { return see(new Chess(d.join(' ')), veld) >= 2; } catch { return true; }
}

export function leesPartij(pgn) {
  const c = new Chess();
  c.loadPgn(pgn);
  const zetten = c.history({ verbose: true });
  const klok = (pgn.match(/\[%clk [\d:.]+\]/g) || []).map(x => x.slice(6, -1));
  const start = zetten.length ? zetten[0].before : c.fen();
  return { kop: c.getHeaders(), start, zetten: zetten.map((m, i) => ({
    san: m.san, uci: m.from + m.to + (m.promotion || ''), van: m.from, naar: m.to, stuk: m.piece,
    geslagen: m.captured || null, kleur: m.color, fen: m.after, klok: klok.length === zetten.length ? klok[i] : null })) };
}

const niveau = v => v < 0.02 ? 'uitstekend' : v < 0.05 ? 'goed' : v < 0.10 ? 'onnauwkeurig' : v < 0.20 ? 'fout' : 'blunder';

/** Aantal halve zetten vanaf het begin van de partij, volgens de stelling zelf. */
export const plyVan = fen => { const d = fen.split(' '); return (+d[5] - 1) * 2 + (d[1] === 'b' ? 1 : 0); };
function fase(fen) {
  const ply = plyVan(fen);
  const stukken = (fen.split(' ')[0].match(/[nbrq]/gi) || []).length;
  return stukken <= 6 ? 'eindspel' : ply < 20 ? 'opening' : 'middenspel';
}

const gem = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const klem = (x, a, b) => Math.max(a, Math.min(b, x));
const zetNauw = verlies => klem(103.1668 * Math.exp(-0.04354 * verlies * 100) - 2.1669, 0, 100);

/** Nauwkeurigheid per kleur en per fase volgens de openbare Lichess-methode. */
export function nauwkeurigheid(zetten, witKansen) {
  const p = witKansen.map(x => x * 100), n = zetten.length;
  const g = klem(Math.floor(n / 10), 2, 8), gewicht = [];
  for (let i = 0; i < n; i++) {
    const s = Math.max(0, i + 2 - g), v = p.slice(s, s + g), m = gem(v);
    gewicht.push(klem(Math.sqrt(gem(v.map(x => (x - m) ** 2))), 0.5, 12));
  }
  const score = kies => {
    const r = zetten.map((z, i) => ({ a: zetNauw(z.verlies), g: gewicht[i], z })).filter(x => kies(x.z));
    if (!r.length) return null;
    const gew = r.reduce((s, x) => s + x.a * x.g, 0) / r.reduce((s, x) => s + x.g, 0);
    const harm = r.length / r.reduce((s, x) => s + 1 / Math.max(x.a, 1), 0);
    return Math.round((gew + harm) * 5) / 10;
  };
  const per = k => Object.fromEntries(['opening', 'middenspel', 'eindspel'].map(f => [f, score(z => z.kleur === k && z.fase === f)]).filter(x => x[1] != null));
  return { totaal: { w: score(z => z.kleur === 'w'), b: score(z => z.kleur === 'b') }, fasen: { w: per('w'), b: per('b') } };
}

/** Labels en scores uit de engine-uitkomsten (evals: één per stelling, vanuit speler aan zet). */
export function beoordeel(partij, evals) {
  const { zetten } = partij, c = new Chess(partij.start);
  const uit = [], witKans = [];
  const aanzet = i => i ? zetten[i - 1].fen.split(' ')[1] : partij.start.split(' ')[1];
  evals.forEach((e, i) => { const k = e.lijnen[0].mate === 0 ? 0 : kans(e.lijnen[0]); witKans.push(aanzet(i) === 'w' ? k : 1 - k); });
  let inBoek = true, openingNaam = null;
  for (let i = 0; i < zetten.length; i++) {
    const z = zetten[i], e = evals[i], l1 = e.lijnen[0], l2 = e.lijnen[1];
    const wit = z.kleur === 'w', voor = wit ? witKans[i] : 1 - witKans[i], na = wit ? witKans[i + 1] : 1 - witKans[i + 1];
    const best = l1.pv[0], isBest = best === z.uci;
    let verlies = isBest ? 0 : Math.max(0, voor - na);
    const wettig = c.moves().length;
    const vorig = uit[i - 1];
    const gratis = z.geslagen ? see(c, z.naar) : 0, fenVoor = c.fen();
    c.move({ from: z.van, to: z.naar, promotion: z.uci[4] });
    const naam = opening(z.fen);
    if (naam) openingNaam = naam;
    if (inBoek && naam == null) inBoek = false;
    let label;
    if (inBoek && verlies < 0.10) { label = 'boek'; }
    else if (wettig === 1) { label = 'gedwongen'; verlies = 0; }
    else {
      label = isBest ? 'beste' : niveau(verlies);
      if (c.isCheckmate()) label = 'beste';
      const gat = l2 ? voor - kans(l2) : 0;
      const terugslaan = z.geslagen && i && zetten[i - 1].geslagen && zetten[i - 1].naar === z.naar;
      if (verlies < 0.02 && l2 && !c.isCheckmate()) {
        const h = hangend(c);
        // Een stuk dat al aangevallen stond en blijft hangen is geen offer.
        const offer = h && z.stuk !== 'p' && (h.veld === z.naar || !hingAl(fenVoor, h.veld)) && h.winst - (z.geslagen ? WAARDE[z.geslagen] : 0) >= 2;
        if (offer && na >= 0.5 && kans(l2) < 0.97 && !uit.some((u, j) => j === i - 2 && u.label === 'briljant')) label = 'briljant';
        else if (isBest && gat >= 0.10 && !terugslaan && gratis < 3) label = 'sterk';
      }
      if (verlies >= 0.10 && vorig && vorig.verlies >= 0.10 && na >= 0.35) label = 'gemist';
    }
    uit.push({ ...z, label, verlies: Math.round(verlies * 1e4) / 1e4, best, fase: fase(i ? zetten[i - 1].fen : partij.start) });
  }
  const telling = { w: {}, b: {} };
  uit.forEach(z => { telling[z.kleur][z.label] = (telling[z.kleur][z.label] || 0) + 1; });
  const nauw = nauwkeurigheid(uit, witKans);
  return { start: partij.start, zetten: uit, evals, witKans, telling, fasen: nauw.fasen, opening: openingNaam, nauwkeurig: nauw.totaal };
}

/** Volledige analyse. pool.eval(fen, {nodes, multipv}) -> {lijnen:[{cp|mate, pv}]} */
export async function analyseer(pgn, pool, { nodes = 150000, voortgang = () => {}, stop = () => false, groep = null } = {}) {
  const partij = leesPartij(pgn);
  if (!partij.zetten.length) throw new Error('Deze partij heeft geen zetten.');
  const fens = [partij.start, ...partij.zetten.map(z => z.fen)];
  let klaar = 0;
  const evals = await Promise.all(fens.map(async fen => {
    const e = eindstand(new Chess(fen)) || await pool.eval(fen, { nodes, multipv: 2, groep, laag: !!groep });
    if (stop()) throw new Error('gestopt');
    voortgang(++klaar / fens.length);
    return e;
  }));
  return beoordeel(partij, evals);
}
