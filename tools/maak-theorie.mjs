// Maakt data/openings.js (stelling -> naam) en data/theorie.js (zettenreeksen) uit tools/bron/openingen.tsv (lichess-org/chess-openings, CC0).
import { readFileSync, writeFileSync } from 'node:fs'; import { Chess } from '../app/src/main/assets/www/lib/chess.js';
const map = {}, lijnen = [], epd = f => f.split(' ').slice(0, 4).join(' ');
const rijen = readFileSync(new URL('bron/openingen.tsv', import.meta.url), 'utf8').trim().split('\n').map(r => r.split('\t'));
for (const [eco, naam, pgn] of rijen) {
  const c = new Chess(); c.loadPgn(pgn); const h = c.history({ verbose: true });
  h.forEach((m, i) => { const k = epd(m.after); if (i === h.length - 1) map[k] = eco + '|' + naam; else map[k] ??= ''; });
  lijnen.push([naam, h.map(m => m.from + m.to + (m.promotion || '')).join(' ')]);
}
const uit = n => new URL('../app/src/main/assets/www/data/' + n, import.meta.url);
writeFileSync(uit('openings.js'), 'export default ' + JSON.stringify(map)); writeFileSync(uit('theorie.js'), 'export default ' + JSON.stringify(lijnen));
console.log(Object.keys(map).length, lijnen.length);
