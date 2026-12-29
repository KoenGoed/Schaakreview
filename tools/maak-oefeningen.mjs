// Maakt oefeningen: laat Stockfish slordige partijen spelen en zoekt stellingen met één duidelijk beste, tactische zet.
import { writeFileSync } from 'node:fs';
import { nodePool } from './nodepool.mjs';
import { Chess } from '../app/src/main/assets/www/lib/chess.js';
import { kans, see } from '../app/src/main/assets/www/js/analyse.js';
import { tactiek, motief } from '../app/src/main/assets/www/js/uitleg.js';
const [,, uit, zaad, minuten] = process.argv; let s = +zaad;
const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
const MAX = { hangend: 0, vork: 40, lijn: 40, aftrek: 40, mat: 45, promotie: 25, materiaal: 30 };
const st = { stellingen: 0, kand: 0, geen: 0, vol: 0, nietUniek: 0, geenWinst: 0, stat: 0 };
const pool = nodePool(1), gevonden = [], tel = {}, gezien = new Set(), eind = Date.now() + minuten * 6e4;
const cp = x => x.mate != null ? (x.mate > 0 ? 3000 : -3000) : x.cp;
const uniek = l => l[0] && l[1] && (l[0].mate > 0 ? !(l[1].mate > 0) : cp(l[0]) >= 150 && cp(l[0]) - cp(l[1]) >= 180);
async function onderzoek(fen, vorige, snel) {
  const v0 = snel.mate > 0 ? { thema: 'mat' } : motief(fen, snel.pv[0]); st.kand++; if (!v0) { st.geen++; return; } if ((tel[v0.thema] || 0) >= MAX[v0.thema]) { st.vol++; return; }
  let e = (await pool.eval(fen, { nodes: 250000, multipv: 2 })).lijnen;
  if (!uniek(e)) { st.nietUniek++; return; }
  const t = tactiek(fen, e[0]); if (!t || t.later) { st.geenWinst++; return; }
  if (t.soort === 'matin' ? t.mat > 4 : t.winst < 2) return;
  const c = new Chess(fen), eerste = e[0].pv[0];
  if (vorige.captured && eerste.slice(2, 4) === vorige.to) return;            // gewoon terugslaan
  if (t.thema === 'hangend' && t.soort === 'gratis' && rnd() < 0.5) return;
  if ((tel[t.thema] || 0) >= MAX[t.thema]) return;
  const zetten = [];
  for (let k = 0; k < 4; k++) {
    zetten.push(e[0].pv[0]); c.move({ from: e[0].pv[0].slice(0, 2), to: e[0].pv[0].slice(2, 4), promotion: e[0].pv[0][4] });
    if (c.isGameOver()) break;
    const a = (await pool.eval(c.fen(), { nodes: 150000, multipv: 1 })).lijnen[0].pv[0];
    const d = new Chess(c.fen()); d.move({ from: a.slice(0, 2), to: a.slice(2, 4), promotion: a[4] });
    if (d.isGameOver()) break;
    e = (await pool.eval(d.fen(), { nodes: 200000, multipv: 2 })).lijnen;
    if (e[1] && !uniek(e)) break;
    if (t.soort !== 'matin' && k >= 2) break;
    zetten.push(a); c.move({ from: a.slice(0, 2), to: a.slice(2, 4), promotion: a[4] });
  }
  if (zetten.length % 2 === 0) zetten.pop();
  if (t.soort === 'matin' && !c.isCheckmate()) return;
  tel[t.thema] = (tel[t.thema] || 0) + 1;
  gevonden.push({ f: fen, z: zetten, t: t.thema, v: vorige.from + vorige.to });
  writeFileSync(uit, JSON.stringify(gevonden));
}
while (Date.now() < eind) {
  const c = new Chess(); let vorigeKans = 0.5;
  for (let p = 0; p < 110 && !c.isGameOver(); p++) {
    st.stellingen++; const fen = c.fen(), l = (await pool.eval(fen, { nodes: 4000, multipv: 5 })).lijnen;
    if (!l.length) break;
    const h = c.history({ verbose: true }).at(-1), k = kans(l[0]);
    if (h && uniek(l)) { const id = fen.split(' ')[0]; if (!gezien.has(id)) { gezien.add(id); await onderzoek(fen, h, l[0]); } }
    // Veel kandidaten per stelling: laat de ander een willekeurige zet doen en kijk of er dan een motief in zit.
    if (p > 9 && p % 3 === 0) for (const z of c.moves({ verbose: true }).sort(() => rnd() - 0.5).slice(0, 6)) {
      const d = new Chess(z.after); if (see(d, z.to) > 0) continue;
      const m = d.moves({ verbose: true }).map(x => [x, motief(z.after, x.from + x.to + (x.promotion || ''))]).filter(([x, y]) => y && ['vork', 'lijn', 'aftrek', 'promotie'].includes(y.thema) && (tel[y.thema] || 0) < MAX[y.thema]);
      if (!m.length) continue; st.stat++;
      const e = (await pool.eval(z.after, { nodes: 25000, multipv: 2 })).lijnen;
      if (uniek(e) && m.some(([x]) => x.from + x.to === e[0].pv[0].slice(0, 4))) { const id = z.after.split(' ')[0]; if (!gezien.has(id)) { gezien.add(id); await onderzoek(z.after, z, e[0]); } }
    }
    if (l[0].mate && Math.abs(l[0].mate) < 2 && rnd() < .5) break;
    let u;
    if (rnd() < 0.13) { const m = c.moves({ verbose: true }); const x = m[Math.floor(rnd() * m.length)]; u = x.from + x.to + (x.promotion || ''); }
    else { const g = l.map(x => Math.exp((kans(x) - k) / (p < 12 ? 0.12 : 0.05))); let r = rnd() * g.reduce((a, b) => a + b); u = l.find((x, i) => (r -= g[i]) <= 0)?.pv[0] || l[0].pv[0]; }
    c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    vorigeKans = k;
  }
}
console.log(uit, tel, st); pool.stop(); process.exit();
