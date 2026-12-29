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
