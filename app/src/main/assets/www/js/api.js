// Haalt partijen op via de openbare chess.com-API. De Android-schil beantwoordt /chesscom/... .
import { alles, zetNeer, inst } from './db.js';
const GELIJK = ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'];
export const REDEN = { checkmated: 'schaakmat', resigned: 'opgave', timeout: 'tijd', abandoned: 'verlaten partij', lose: 'nederlaag', agreed: 'overeenkomst', repetition: 'herhaling', stalemate: 'pat', insufficient: 'te weinig materiaal', '50move': 'de 50-zettenregel', timevsinsufficient: 'tijd, te weinig materiaal' };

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
  const bekend = new Map((await alles('partijen')).map(p => [p.id, p])); let nieuw = 0;
  for (const a of nodig) {                                                    // één voor één, zoals chess.com vraagt
    const { games = [] } = await json(u + '/games/' + a.split('/').slice(-2).join('/'));
    const lijst = games.map(g => vertaal(g, naam)).filter(p => p && (eerder || p.eind * 1000 >= +grens));
    const zet = lijst.filter(p => !bekend.has(p.id) || (p.cc && !bekend.get(p.id).cc));
    nieuw += zet.filter(p => !bekend.has(p.id)).length;
    if (zet.length) await zetNeer('partijen', zet);
  }
  inst.zet(sleutel, nu);
  return nieuw;
}
