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
