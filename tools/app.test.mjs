import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { nodePool } from './nodepool.mjs';
import { analyseer, SLECHT } from '../app/src/main/assets/www/js/analyse.js';
import { uitleg, motief, THEMAS } from '../app/src/main/assets/www/js/uitleg.js';
import { vertaal, openingsnaam, familie } from '../app/src/main/assets/www/js/api.js';
import { Chess } from '../app/src/main/assets/www/lib/chess.js';

test('review van een bekende partij', async () => {
  const pool = nodePool(1);
  try {
    const r = await analyseer('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1', pool, { nodes: 60000 });
    assert.equal(r.zetten[8].label, 'blunder'); assert.equal(r.zetten[0].label, 'boek');
    assert.ok(r.nauwkeurig.b > r.nauwkeurig.w); assert.equal(r.witKans.at(-1), 0);
    r.zetten.forEach((z, i) => { const u = uitleg(r, i, 'w'); assert.ok(u.tekst.length); if (SLECHT.includes(z.label)) { assert.ok(THEMAS[u.thema]); assert.ok(u.beter.san); } });
    assert.match(uitleg(r, 12, 'w').tekst[0], /schaakmat/);
  } finally { pool.stop(); }
});
test('briljant alleen bij een echt offer', async () => {
  const pool = nodePool(1);
  try {
    const opera = await analyseer('1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0', pool);
    assert.equal(opera.zetten[30].label, 'briljant');
    const vork = await analyseer('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 h6 5. Nxf7 Qe7 6. Nxh8 d5 1-0', pool);
    assert.notEqual(vork.zetten[9].label, 'briljant');   // dame vlucht, toren hing al
  } finally { pool.stop(); }
});
test('motieven', () => {
  assert.equal(motief('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7').soort, 'vork');
  assert.equal(motief('4k3/4p3/8/8/8/8/3B4/4K3 w - - 0 1', 'd2c3'), null);
  assert.equal(motief('4k3/8/2n5/8/8/8/4B3/4K3 w - - 0 1', 'e2b5').soort, 'penning');
  assert.equal(motief('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8').soort, 'mat');
});
test('chess.com-gegevens', () => {
  const g = { uuid: 'x', url: 'u/1', rules: 'chess', pgn: '[Event "x"]\n\n1. e4 {[%clk 0:09:58.1]} 1... e5 1-0', end_time: 1, time_class: 'rapid', white: { username: 'A', result: 'win', rating: 1 }, black: { username: 'KoenGoed', result: 'resigned', rating: 2 }, eco: 'https://www.chess.com/openings/Sicilian-Defense-Open-Najdorf-Variation-6.Bg5-e6' };
  const p = vertaal(g, 'koengoed');
  assert.deepEqual([p.kleur, p.uitslag, p.reden, p.opening], ['b', 'v', 'resigned', 'Sicilian Defense Open Najdorf Variation']);
  assert.equal(familie(p.opening), 'Sicilian Defense');
  assert.equal(openingsnaam('https://www.chess.com/openings/Kings-Pawn-Opening...3.Nf3', ''), 'Kings Pawn Opening');
  assert.equal(vertaal({ ...g, rules: 'chess960' }, 'koengoed'), null);
});
test('oefeningen kloppen', () => {
  const s = JSON.parse(readFileSync(new URL('../app/src/main/assets/www/data/oefeningen.json', import.meta.url)));
  assert.ok(s.length > 50);
  for (const o of s) { const c = new Chess(o.f); assert.equal(o.z.length % 2, 1); o.z.forEach(u => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })); assert.ok(THEMAS[o.t]); }
});
const L = await import('../app/src/main/assets/www/js/logica.js');
test('fouten komen terug tot ze twee keer goed zijn', () => {
  const nu = +new Date(2026, 0, 10, 12), d = L.DAG; let g = L.verwerk(undefined, false, nu);
  assert.equal(L.isBeurt(g, nu), false); assert.equal(L.isBeurt(g, nu + 2 * d), true);
  assert.deepEqual(L.verwerk(g, true, nu + 1000), g);
  g = L.verwerk(g, true, nu + 2 * d); assert.equal(L.isKlaar(g), false); assert.equal(L.isBeurt(g, nu + 7 * d), true);
  g = L.verwerk(g, true, nu + 7 * d); assert.equal(L.isKlaar(g), true);
  assert.ok(L.isKlaar(L.verwerk(undefined, true))); assert.ok(L.isKlaar(1)); assert.ok(L.isBeurt(0));
});
test('reeks van dagen', () => {
  const a = new Date(2026, 2, 28, 20), b = new Date(2026, 2, 29, 9), c = new Date(2026, 3, 2);
  let r = L.reeksKlaar(null, a); r = L.reeksKlaar(r, b); assert.equal(r.n, 2); assert.equal(L.reeksKlaar(r, b).n, 2); assert.equal(L.reeksNu(r, c), 0);
});
test('tijdgebruik', () => {
  const z = (kleur, klok, label = 'goed') => ({ kleur, klok, label });
  const r = { zetten: [z('w', '0:10:00'), z('b', '0:09:55'), z('w', '0:09:50'), z('b', '0:09:45.5'), z('w', '0:00:40'), z('b', '0:09:40'), z('w', '0:00:35')] };
  const t = L.tijden(r, '600+5', 'w'); assert.deepEqual(t.zetten.map(x => x.gebruikt), [5, 15, 555, 10]); assert.equal(t.zetten[2].tempo, 'lang'); assert.equal(t.zetten[3].tempo, 'nood');
  assert.equal(L.tijden(r, '1/86400', 'w'), null);
});
test('theorie en afwijking', () => {
  const t = L.theorie('[Event "x"]\n\n1. e4 {[%clk 0:09:58]} 1... e5 2. Nf3 Nc6 3. Bc4 h5 4. d3 *', 'b');
  assert.equal(t.fam, 'Italian Game'); assert.equal(t.af.san, 'h5'); assert.equal(t.af.zet, 3); assert.ok(L.theorieZetten(t.af.fen).some(x => x.san === 'Bc5'));
  assert.equal(L.theorie('1. e4 e5 2. Nf3 Nc6 3. Bc4 h5', 'w').af, null);
});
test('week loopt van maandag tot en met zondag', () => {
  assert.equal(L.weekStart(new Date(2026, 11, 29)).getDate(), 28); assert.equal(L.weekStart(new Date(2026, 11, 27)).getDate(), 21);
  const p = (d, u, rating) => ({ id: '' + d + u, eind: +new Date(2026, 11, d, 12) / 1000, uitslag: u, klasse: 'rapid', kleur: 'w', ik: { rating } });
  const ps = [p(21, 'v', 800), p(22, 'v', 792), p(23, 'w', 800), p(28, 'w', 808), p(29, 'w', 816), p(30, 'w', 824)], n = L.week(ps, new Map(), new Date(2026, 11, 28)), v = L.week(ps, new Map(), new Date(2026, 11, 21));
  assert.deepEqual([n.n, n.rating.rapid.van, n.rating.rapid.naar], [3, 800, 824]); assert.equal(L.vergelijk(n, v).beter.length, 2);
});
test('tijdtoets: opbouw en tijden', () => {
  const s = JSON.parse(readFileSync(new URL('../app/src/main/assets/www/data/oefeningen.json', import.meta.url))).map(o => ({ ...o, id: 'o:' + o.f }));
  const t = L.toetsSet([], s, {}); assert.equal(t.length, 10); assert.equal(new Set(t).size, 10);
  const z = t.map(L.zwaarte); assert.deepEqual(z, [...z].sort()); assert.deepEqual([0, 1, 2].map(k => z.filter(x => x === k).length), [4, 3, 3]);
  for (const tempo in L.TEMPOS) assert.ok(L.tijdVoor(t[0], tempo) < L.tijdVoor(t[9], tempo));
  assert.ok(L.beterDan({ goed: 8, tijd: 3 }, { goed: 8, tijd: 4 })); assert.ok(!L.beterDan({ goed: 7, tijd: 1 }, { goed: 8, tijd: 4 }));
});

const A = await import('../app/src/main/assets/www/js/api.js');
const PGN = `[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "2026.12.29"]\n[White "Ander"]\n[Black "KoenGoed"]\n[Result "0-1"]\n[UTCDate "2026.12.29"]\n[UTCTime "19:00:40"]\n[WhiteElo "701"]\n[BlackElo "688"]\n[TimeControl "60"]\n[EndTime "19:02:11 GMT+0000"]\n[Termination "KoenGoed won by resignation"]\n[Link "https://www.chess.com/game/live/123456789"]\n\n1. e4 {[%clk 0:00:59.9]} 1... e5 {[%clk 0:00:59.1]} 2. Nf3 Nc6 3. Bc4 Bc5 0-1`;
test('geplakte PGN', () => {
  const nu = Date.UTC(2026, 11, 29, 20), p = A.vanPgn(PGN, 'koengoed', null, nu);
  assert.deepEqual([p.kleur, p.uitslag, p.reden, p.klasse, p.teg.naam, p.teg.rating, p.eind, p.id], ['b', 'w', 'resigned', 'bullet', 'Ander', 701, Date.UTC(2026, 11, 29, 19, 2, 11) / 1000, 'pgn-123456789']);
  assert.match(p.opening, /Italian Game/);
  assert.throws(() => A.vanPgn('1. e4 e5 2. Nf3 1-0', 'KoenGoed'), e => e.kleurNodig === true);
  assert.equal(A.vanPgn('1. e4 e5 2. Nf3 1-0', 'KoenGoed', 'b').uitslag, 'v');
  assert.throws(() => A.vanPgn('https://www.chess.com/game/live/123456789', 'KoenGoed'), /alleen een link/);
  assert.throws(() => A.vanPgn('hallo daar', 'KoenGoed'), /geen/); assert.throws(() => A.vanPgn('1. e4 e5', 'x', 'w'), /niet afgelopen/);
  assert.equal(A.splits(PGN + '\n\n' + PGN).length, 2);
  assert.ok(A.zelfde(p, { url: 'https://www.chess.com/game/live/123456789', pgn: '' })); assert.ok(A.zelfde({ ...p, url: '' }, { ...p, url: 'https://www.chess.com/game/live/123456789' }));
});
test('melding over partijen die nog onderweg zijn', () => {
  const nu = 1e9, p = { klasse: 'bullet', eind: nu - 7000 };
  assert.deepEqual(A.onderweg([p], { bullet: nu - 100, rapid: nu - 9e6 }, nu), { klasse: 'bullet', t: nu - 100 });
  assert.equal(A.onderweg([{ ...p, eind: nu - 110 }], { bullet: nu - 100 }, nu), null); assert.equal(A.onderweg([p], null, nu), null);
});

test('vaste fouten: telt per partij en geeft voorbeelden', async () => {
  const { zoekPatronen } = await import('../app/src/main/assets/www/js/patronen.js'), pool = nodePool(1);
  try {
    // steeds dezelfde fout: dame op een gedekt veld zetten
    const r = await analyseer('1. e4 e5 2. Qh5 Nc6 3. Qxf7+ Kxf7 4. Nf3 Nf6 0-1', pool, { nodes: 40000 });
    const paren = [1, 2, 3, 4, 5].map(i => [{ id: 'p' + i, kleur: 'w', uitslag: 'v', reden: 'resigned', tc: '60', eind: i }, r]), l = await zoekPatronen(paren), x = l.find(y => y.k === 'neergezet');
    assert.deepEqual([x.aantal, x.van, x.n], [5, 5, 5]); assert.match(x.extra, /dame/); assert.equal(r.zetten[x.voorbeelden[0].i].san, 'Qxf7+');
    assert.equal(l[0].k, 'neergezet'); assert.deepEqual(await zoekPatronen(paren.slice(0, 1)), []);
  } finally { pool.stop(); }
});
