// Haalt partijen op via de openbare chess.com-API. De Android-schil beantwoordt /chesscom/... .
import { alles, haal, zetNeer, inst } from './db.js';
import { Chess } from '../lib/chess.js';
import { theorie } from './logica.js';
const GELIJK = ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'];
export const REDEN = { checkmated: 'schaakmat', resigned: 'opgave', timeout: 'tijd', abandoned: 'verlaten partij', lose: 'nederlaag', onbekend: 'gelijkspel', agreed: 'overeenkomst', repetition: 'herhaling', stalemate: 'pat', insufficient: 'te weinig materiaal', '50move': 'de 50-zettenregel', timevsinsufficient: 'tijd, te weinig materiaal' };

export function openingsnaam(url, pgn) {
  const u = url || (/\[ECOUrl "([^"]+)"/.exec(pgn) || [])[1] || '';
  const s = decodeURIComponent(u.split('/openings/')[1] || '').replace(/-?\.{0,3}\d+\..*$/, '').replace(/-/g, ' ').trim();
  return s || 'Onbekende opening';
}
export const familie = n => (/^.*?\b(Defense|Opening|Game|Gambit|Attack|System)\b/.exec(n) || [n])[0];

export function vertaal(g, naam) {
  if (g.rules !== 'chess' || !g.pgn || !/\n\s*1\./.test(g.pgn)) return null;
  const wit = g.white.username.toLowerCase() === naam.toLowerCase(), ik = wit ? g.white : g.black, teg = wit ? g.black : g.white;
  const uitslag = ik.result === 'win' ? 'w' : GELIJK.includes(ik.result) ? 'r' : 'v';
  return { id: (g.uuid || g.url.split('/').pop()), url: g.url, pgn: g.pgn, eind: g.end_time, klasse: g.time_class, tc: g.time_control, kleur: wit ? 'w' : 'b',
    ik: { naam: ik.username, rating: ik.rating }, teg: { naam: teg.username, rating: teg.rating }, uitslag, reden: uitslag === 'w' ? teg.result : ik.result,
    cc: g.accuracies ? { w: g.accuracies.white, b: g.accuracies.black } : null, opening: openingsnaam(g.eco, g.pgn) };
}

async function json(pad) {
  let r;
  try { r = await fetch('/chesscom/pub/player/' + pad); } catch { throw new Error('Geen verbinding met chess.com.'); }
  if (r.status === 404) throw new Error('Deze gebruikersnaam bestaat niet op chess.com.');
  if (r.status === 429) throw new Error('Chess.com vraagt om even te wachten. Probeer het zo opnieuw.');
  if (!r.ok) throw new Error(r.status >= 502 ? 'Geen verbinding met chess.com.' : `Chess.com gaf een fout (${r.status}).`);
  return r.json();
}

/** Haalt de laatste 3 maanden op, daarna alleen maanden waar nog iets nieuws in kan staan. */
export async function synchroniseer(naam) {
  const u = encodeURIComponent(naam.toLowerCase()), sleutel = 'sync:' + naam.toLowerCase();
  const { archives = [] } = await json(u + '/games/archives');
  const grens = new Date(); grens.setMonth(grens.getMonth() - 3);
  const eerder = inst.lees(sleutel, null), nu = Math.floor(Date.now() / 1000);
  const vanaf = eerder ? new Date(eerder * 1000 - 2 * 864e5) : grens;
  const maand = d => d.getUTCFullYear() * 12 + d.getUTCMonth();
  const nodig = archives.filter(a => { const [j, m] = a.split('/').slice(-2).map(Number); return j * 12 + m - 1 >= maand(vanaf); });
  const ps = await alles('partijen'), bekend = new Map(ps.flatMap(p => [[p.id, p], ...(p.bron ? [[p.bron, p]] : [])])), geplakt = ps.filter(p => p.geplakt); let nieuw = 0;
  for (const a of nodig) {                                                    // één voor één, zoals chess.com vraagt
    const { games = [] } = await json(u + '/games/' + a.split('/').slice(-2).join('/'));
    const lijst = games.map(g => vertaal(g, naam)).filter(p => p && (eerder || p.eind * 1000 >= +grens));
    const zet = [];
    for (const p of lijst) {
      const oud = bekend.get(p.id) || geplakt.find(g => zelfde(g, p));
      if (!oud) { nieuw++; zet.push(p); }
      else if (oud.geplakt || (p.cc && !oud.cc)) { zet.push({ ...p, id: oud.id, bron: p.id }); if (oud.geplakt) await vulKlok(oud.id, p.pgn); }
    }
    if (zet.length) await zetNeer('partijen', zet);
  }
  inst.zet(sleutel, nu);
  // De statistieken lopen wel direct mee: daaraan zien we of er nog partijen onderweg zijn.
  try { const st = await json(u + '/stats'); inst.zet('laatstGespeeld', Object.fromEntries(['bullet', 'blitz', 'rapid', 'daily'].map(k => [k, st['chess_' + k]?.last?.date]).filter(x => x[1]))); } catch {}
  return nieuw;
}

/** Nieuwste partij die chess.com wel kent maar nog niet heeft vrijgegeven: {klasse, t} of null. */
export function onderweg(partijen, laatst, nu = Date.now() / 1000) {
  return Object.entries(laatst || {}).map(([klasse, t]) => ({ klasse, t })).filter(({ klasse, t }) => nu - t < 2 * 86400 && !partijen.some(p => p.klasse === klasse && p.eind >= t - 120)).sort((a, b) => b.t - a.t)[0] || null;
}

// ---------- Geplakte partijen ----------
const nummer = u => (/(\d{5,})\D*$/.exec(u || '') || [])[1] || null;
const sans = pgn => pgn.replace(/^\s*\[[^\n]*\]\s*$/gm, '').replace(/\{[^}]*\}/g, ' ').replace(/\d+\.+/g, ' ').replace(/[?!]+/g, '').split(/\s+/).filter(x => /^[KQRBNOa-h]/.test(x)).join(' ');
export const zelfde = (a, b) => nummer(a.url) && nummer(b.url) ? nummer(a.url) === nummer(b.url) : a.kleur === b.kleur && sans(a.pgn) === sans(b.pgn);
async function vulKlok(id, pgn) {
  const r = await haal('reviews', id), k = (pgn.match(/\[%clk [\d:.]+\]/g) || []).map(x => x.slice(6, -1));
  if (r && k.length === r.zetten.length && !r.zetten[0].klok) { r.zetten.forEach((z, i) => { z.klok = k[i]; }); await zetNeer('reviews', r); }
}
const klasseVan = tc => { if (/^1\//.test(tc)) return 'daily'; const m = /^(\d+)(?:\+(\d+))?$/.exec(tc || ''); if (!m) return 'overig'; const s = +m[1] + 40 * +(m[2] || 0); return s < 180 ? 'bullet' : s < 600 ? 'blitz' : 'rapid'; };
export class PlakFout extends Error { constructor(t, kleurNodig) { super(t); this.kleurNodig = kleurNodig; } }
/** Splitst geplakte tekst in losse partijen. */
export const splits = tekst => tekst.replace(/\r/g, '').trim().split(/\n(?=\[Event )/).map(x => x.trim()).filter(Boolean);
/** Maakt van geplakte PGN een partij in hetzelfde formaat als die van chess.com. */
export function vanPgn(tekst, naam, kleur, nu = Date.now()) {
  tekst = tekst.replace(/\r/g, '').trim();
  if (!tekst) throw new PlakFout('Plak eerst een PGN.');
  if (/^\S*https?:\/\/\S+$/.test(tekst) || (/https?:\/\//.test(tekst) && !/\b1\s*\./.test(tekst.replace(/https?:\S+/g, '')))) throw new PlakFout('Dit is alleen een link. Kies in chess.com bij Delen voor PGN en kopieer die tekst.');
  const c = new Chess(); try { c.loadPgn(tekst); } catch { throw new PlakFout('Deze tekst is geen geldige PGN.'); }
  if (!c.history().length) throw new PlakFout('In deze tekst staan geen zetten.');
  const h = c.getHeaders(), wil = naam.toLowerCase(); if (h.Variant && !/^(standard|chess)$/i.test(h.Variant)) throw new PlakFout('Schaakvarianten kan de app niet beoordelen.');
  const k = h.White?.toLowerCase() === wil ? 'w' : h.Black?.toLowerCase() === wil ? 'b' : kleur;
  if (!k) throw new PlakFout(`${naam} staat niet als speler in deze PGN. Met welke kleur speelde je?`, true);
  const uit = /^(1-0|0-1|1\/2-1\/2)$/.test(h.Result) ? h.Result : (/(1-0|0-1|1\/2-1\/2)\s*$/.exec(tekst) || [])[1] || (c.isCheckmate() ? (c.turn() === 'w' ? '0-1' : '1-0') : c.isDraw() ? '1/2-1/2' : null);
  if (!uit) throw new PlakFout('Deze partij is nog niet afgelopen.');
  const uitslag = uit === '1/2-1/2' ? 'r' : (uit === '1-0') === (k === 'w') ? 'w' : 'v', t = h.Termination || '';
  const reden = c.isCheckmate() || /checkmate/i.test(t) ? 'checkmated' : c.isStalemate() || /stalemate/i.test(t) ? 'stalemate' : /resign/i.test(t) ? 'resigned' : /insufficient/i.test(t) ? (/time/i.test(t) ? 'timevsinsufficient' : 'insufficient') : /on time|timeout/i.test(t) ? 'timeout' : /abandon/i.test(t) ? 'abandoned' : /repetition/i.test(t) ? 'repetition' : /50.move/i.test(t) ? '50move' : /agree/i.test(t) ? 'agreed' : uitslag === 'r' ? 'onbekend' : 'lose';
  const d = (h.EndDate || h.UTCDate || h.Date || '').replace(/\./g, '-'), et = h.EndTime || h.UTCTime || '', tm = /(\d{1,2}):(\d\d):(\d\d)/.exec(et), gmt = !/[A-Z]{3}/.test(et) || /GMT|UTC/.test(et);
  let eind = tm && gmt && d ? Date.parse(`${d}T${tm[1].padStart(2, '0')}:${tm[2]}:${tm[3]}Z`) : NaN; if (!h.EndDate && h.UTCDate && h.EndTime && h.UTCTime && h.EndTime.padStart(8, '0') < h.UTCTime) eind += 864e5;
  if (isNaN(eind) || eind > nu) { const dag = Date.parse(d + 'T12:00:00Z'); eind = isNaN(dag) || nu - dag < 1.5 * 864e5 ? nu : dag; }
  const zijde = z => ({ naam: h[z] && h[z] !== '?' ? h[z] : 'Onbekend', rating: +h[z + 'Elo'] || '' }), wit = zijde('White'), zwart = zijde('Black'), url = h.Link || (/^https?:/.test(h.Site) ? h.Site : ''), schoon = sans(tekst);
  let hash = 7; for (const x of schoon) hash = (hash * 31 + x.charCodeAt(0)) | 0;
  const ik = k === 'w' ? wit : zwart, teg = k === 'w' ? zwart : wit; if (ik.naam === 'Onbekend') ik.naam = naam;
  const op = openingsnaam(h.ECOUrl, tekst);
  return { id: 'pgn-' + (nummer(url) || (hash >>> 0).toString(36)), geplakt: true, url, pgn: tekst, eind: Math.floor(eind / 1000), klasse: klasseVan(h.TimeControl), tc: h.TimeControl || '', kleur: k, ik, teg, uitslag, reden, cc: null, opening: op !== 'Onbekende opening' ? op : theorie(tekst, k).naam?.replace(/:/g, '') || op };
}
/** Bewaart geplakte partijen; kent de app er al een, dan wordt die gebruikt. */
export async function plak(tekst, naam, kleur) {
  const ps = await alles('partijen'), uit = [];
  for (const x of splits(tekst).length ? splits(tekst) : ['']) { const p = vanPgn(x, naam, kleur), oud = ps.find(q => zelfde(q, p)); if (!oud) { await zetNeer('partijen', p); ps.push(p); } uit.push(oud || p); }
  return uit;
}
