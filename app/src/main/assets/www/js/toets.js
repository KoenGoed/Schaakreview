// Tijdtoets: 10 opgaven tegen de klok. Makkelijke opgaven krijgen weinig tijd, moeilijke meer.
import { Chess } from '../lib/chess.js';
import { inst } from './db.js';
import { kans } from './analyse.js';
import { THEMAS, fig, lijn } from './uitleg.js';
import { TEMPOS, ZWAARTE, zwaarte, tijdVoor, toetsSet, beterDan } from './logica.js';
import { $, app, nl, icoonKnop, S, ga, nav, beurtVan, pijl, doelen, maakBord, wakker } from './ui.js';

const kop = (t, r = '') => `<div class="kop">${icoonKnop('terug', 'terug', 'Terug')}<h1 class="een">${t}</h1>${r}</div>`;
export async function toonToets({ eigenOef, oefenSet, gedaan, markeer }) {
  const mij = ++S.beurt; nav(null); S.acties.terug = () => history.length > 1 ? history.back() : ga('#/oefenen');
  const [alleEigen, set] = await Promise.all([eigenOef(), oefenSet()]); if (mij !== S.beurt) return;
  // Alleen eigen stellingen met één duidelijk beste zet: anders zou een goede zet fout gerekend worden.
  const eigen = alleEigen.filter(o => { const [a, b] = o.r.evals[o.i].lijnen; return a && b && kans(a) - kans(b) >= 0.12 && !['opening', 'positie'].includes(o.t); });
  let tempo = inst.lees('toetsTempo', 'bullet');
  S.opruimen.push(() => wakker(false)); const vast = S.opruimen.length;

  function begin() {
    while (S.opruimen.length > vast) S.opruimen.pop()();
    const rec = inst.lees('toetsRecord', {})[tempo], t = z => Math.round(ZWAARTE[z][1] * TEMPOS[tempo][1]);
    app.innerHTML = `<div class="blad">${kop('Tijdtoets')}<p>10 opgaven, van makkelijk naar moeilijk. Je hebt per opgave één poging en de klok loopt door.</p><h2>Tempo</h2><div class="niveau">${Object.entries(TEMPOS).map(([k, [n]]) => `<button class="chip ${k === tempo ? 'aan' : ''}" aria-pressed="${k === tempo}" data-doe="tempo" data-w="${k}">${n}</button>`).join('')}</div>
      <table style="margin-top:16px">${ZWAARTE.map(([n], z) => `<tr><td>${n}</td><td class="num" style="width:auto">${t(z)} seconden</td></tr>`).join('')}</table>
      <p class="zacht" style="margin-top:16px">${rec ? `Je record op dit tempo: ${rec.goed} van 10 goed, gemiddeld ${nl(rec.tijd)} s per goede zet.` : 'Nog geen record op dit tempo.'}</p><button class="knop" data-doe="start">Start</button></div>`;
    Object.assign(S.acties, { tempo: w => { tempo = w; inst.zet('toetsTempo', w); begin(); }, start: toets });
  }

  function toets() {
    const rij = toetsSet(eigen, set, gedaan()), uitslag = []; let nr = 0; wakker(true);
    const loop = {}; S.toets = loop; const leeft = () => mij === S.beurt && S.toets === loop;
    S.opruimen.push(() => { S.toets = null; });
    const vanaf = S.opruimen.length;
    function opgave() {
      while (S.opruimen.length > vanaf) S.opruimen.pop()();
      const o = rij[nr], totaal = tijdVoor(o, tempo) * 1000, kleur = beurtVan(o.f); let c = new Chess(o.f), k = 0, af = false, over = totaal, sinds = performance.now(), raf = 0;
      app.innerHTML = `<div class="blad smal">${kop(`${ZWAARTE[zwaarte(o)][0]}`, `<span class="zacht num">${nr + 1}/${rij.length}</span>`)}</div><div class="klokrij"><div class="balk"><i id="kb"></i></div><b class="num" id="kt"></b></div><div class="bordrij"><div class="bord"><div id="b"></div></div></div>
        <div class="uit"><p id="uit" style="font-size:18px" aria-live="polite"><b>${kleur === 'white' ? 'Wit' : 'Zwart'} aan zet.</b></p><div class="stippen">${rij.map((_, i) => `<i class="${uitslag[i] ? uitslag[i].goed ? 'g' : 'm' : i === nr ? 'nu' : ''}"></i>`).join('')}</div></div>`;
      const bord = maakBord($('#b'), { orientation: kleur, fen: o.f, turnColor: kleur, animation: { duration: 120 }, lastMove: o.v ? [o.v.slice(0, 2), o.v.slice(2, 4)] : undefined, check: c.isCheck(), movable: { free: false, color: kleur, dests: doelen(c), showDests: true, events: { after: speel } }, premovable: { enabled: false } });
      const stand = (lm, mag) => bord.set({ fen: c.fen(), turnColor: beurtVan(c.fen()), lastMove: lm, check: c.isCheck(), movable: { color: mag ? kleur : undefined, dests: mag ? doelen(c) : new Map() } });
      const rest = () => over - (document.hidden ? 0 : performance.now() - sinds);
      const tik = () => { if (af || !leeft()) return; const r = Math.max(0, rest()); $('#kb').style.width = r / totaal * 100 + '%'; $('#kt').textContent = nl(r / 1000); $('.klokrij').classList.toggle('krap', r < totaal * 0.3); if (r <= 0) return klaar(false, 'Tijd is om.'); raf = requestAnimationFrame(tik); };
      const zicht = () => { if (af) return; if (document.hidden) over -= performance.now() - sinds; else { sinds = performance.now(); raf = requestAnimationFrame(tik); } };
      document.addEventListener('visibilitychange', zicht); S.opruimen.push(() => { af = true; cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', zicht); });
      function klaar(goed, tekst) {
        if (af) return; const tijd = (totaal - Math.max(0, rest())) / 1000; af = true; cancelAnimationFrame(raf);
        uitslag.push({ o, goed, tijd }); markeer(o.id, goed); $('#uit').innerHTML = `<b class="${goed ? 'goed' : 'mis'}">${tekst}</b>`;
        document.querySelectorAll('.stippen i')[nr].className = goed ? 'g' : 'm';
        if (!goed) { const s = new Chess(o.f); for (const u of o.z.slice(0, k)) s.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); c = s; stand(undefined, false); bord.setAutoShapes([pijl(o.z[k])]); } else stand(undefined, false);
        setTimeout(() => { if (!leeft()) return; if (++nr < rij.length) opgave(); else einde(); }, goed ? 550 : 1700);
      }
      function speel(van, naar) {
        if (af) return; const wil = o.z[k], m = c.move({ from: van, to: naar, promotion: wil.slice(0, 4) === van + naar ? wil[4] || 'q' : 'q' }), u = m.from + m.to + (m.promotion || '');
        if (u !== wil && !c.isCheckmate()) return klaar(false, 'Mis.');
        k++; if (c.isCheckmate() || k >= o.z.length) return klaar(true, 'Goed!');
        stand([van, naar], false); setTimeout(() => { if (af || !leeft()) return; const r = o.z[k++]; c.move({ from: r.slice(0, 2), to: r.slice(2, 4), promotion: r[4] }); stand([r.slice(0, 2), r.slice(2, 4)], true); }, 250);
      }
      raf = requestAnimationFrame(tik);
    }
    function einde() {
      while (S.opruimen.length > vanaf) S.opruimen.pop()(); wakker(false);
      const goed = uitslag.filter(x => x.goed), nu = { goed: goed.length, tijd: goed.length ? goed.reduce((s, x) => s + x.tijd, 0) / goed.length : 999 }, alle = inst.lees('toetsRecord', {}), record = nu.goed > 0 && beterDan(nu, alle[tempo]);
      if (record) inst.zet('toetsRecord', { ...alle, [tempo]: nu }); const mis = uitslag.filter(x => !x.goed); inst.zet('toetsMis', mis.map(x => x.o.id));
      app.innerHTML = `<div class="blad">${kop('Uitslag')}<div class="duo"><div class="vlak"><div class="zacht klein">Goed</div><div class="groot num">${nu.goed} van ${rij.length}</div></div><div class="vlak"><div class="zacht klein">Tijd per goede zet</div><div class="groot num">${goed.length ? nl(nu.tijd) + ' s' : '–'}</div></div></div>${record ? `<p class="goed" style="margin-top:12px"><b>Nieuw record op ${TEMPOS[tempo][0].toLowerCase()}tempo!</b></p>`.replace('rustigtempo', 'rustig tempo') : ''}
        ${mis.length ? `<div class="knoppen"><button class="knop" data-doe="mis">Oefen wat misging, zonder klok</button></div>` : ''}<div class="knoppen"><button class="knop stil" data-doe="start">Nog een toets</button><button class="knop stil" data-doe="tempos">Ander tempo</button></div>
        <h2>Per opgave</h2><table>${uitslag.map(x => `<tr><td><span class="${x.goed ? 'goed' : 'mis'}">${x.goed ? 'Goed' : 'Mis'}</span></td><td>${THEMAS[x.o.t].naam}<br><span class="zacht klein">${lijn(x.o.f, x.o.z, 9).map(m => fig(m.san)).join(' ')}</span></td><td class="num">${nl(x.tijd)} s</td></tr>`).join('')}</table></div>`; scrollTo(0, 0);
      Object.assign(S.acties, { start: toets, tempos: begin, mis: () => ga('#/oefen/toets') });
    }
    opgave();
  }
  begin();
}
