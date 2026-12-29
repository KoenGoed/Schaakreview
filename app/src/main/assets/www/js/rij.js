// Wachtrij voor reviews. Loopt door terwijl je andere schermen gebruikt, en hervat na het sluiten van de app.
import { haal, zetNeer, inst } from './db.js';
import { browserPool } from './engine.js';
import { analyseer } from './analyse.js';
import { eigenFouten } from './stats.js';

const hoorders = new Set(); let wacht = [], nu = null, klaar = 0, totaal = 0, draait = false, ronde = 0, laatst = -1;
export const rijStand = () => ({ actief: draait, id: nu?.id ?? null, naam: nu?.naam || '', v: nu?.v || 0, wacht: [...wacht], klaar, totaal, deel: totaal ? Math.min(1, (klaar + (nu?.v || 0)) / totaal) : 0 });
/** f(soort, gegeven): 'voortgang', 'klaar' (één partij, met review), 'fout' of 'einde'. */
export function luister(f) { hoorders.add(f); return () => hoorders.delete(f); }
function meld(soort, x) {
  const s = rijStand(); hoorders.forEach(f => { try { f(soort, x, s); } catch (e) { console.error(e); } });
  const p = Math.floor(s.deel * 50) * 2, sleutel = klaar + ':' + p; if (soort === 'voortgang' && sleutel !== laatst) { laatst = sleutel; try { window.Telefoon?.reviews(totaal > 1 ? `Partij ${Math.min(klaar + 1, totaal)} van ${totaal}` : `Tegen ${s.naam}`, p); } catch {} }
}
const bewaar = () => inst.zet('wachtrij', [...(nu ? [nu.id] : []), ...wacht]);
const afbreken = async () => { ronde++; try { (await browserPool()).leeg('review'); } catch {} };

/** Zet partijen in de wachtrij. voorop: deze meteen doen, de rest gaat daarna verder. */
export function vraagReview(ids, voorop = false) {
  const nieuw = ids.filter(id => id !== nu?.id && !wacht.includes(id)); totaal += nieuw.length;
  if (voorop) { const id = ids[0]; if (nu?.id === id) return; wacht = [id, ...(nu ? [nu.id] : []), ...wacht.filter(x => x !== id)]; if (nu) afbreken(); }
  else wacht.push(...nieuw);
  bewaar(); loop();
}
export function stopReviews() { wacht = []; totaal = klaar; inst.zet('wachtrij', []); if (nu) afbreken(); }
export function hervat() { const ids = inst.lees('wachtrij', []); if (ids.length) vraagReview(ids); }

async function loop() {
  if (draait) return; draait = true; let gelukt = 0, fout = null;
  while (wacht.length) {
    const id = wacht.shift(), mijn = ++ronde; nu = { id, v: 0, naam: '' }; bewaar();
    try {
      const p = await haal('partijen', id); if (!p) { klaar++; continue; }
      nu.naam = p.teg.naam; meld('voortgang');
      let r = await haal('reviews', id);
      if (!r) {
        const nodes = inst.lees('nodes', 150000);
        r = await analyseer(p.pgn, await browserPool(), { nodes, groep: 'review', stop: () => mijn !== ronde, voortgang: v => { if (mijn === ronde && nu) { nu.v = v; meld('voortgang'); } } });
        if (mijn !== ronde) throw new Error('gestopt');
        r.id = id; r.nodes = nodes; r.fouten = eigenFouten(r, p.kleur); await zetNeer('reviews', r);
      }
      klaar++; gelukt++; nu = null; bewaar(); meld('klaar', r);
    } catch (e) {
      try { (await browserPool()).leeg('review'); } catch {}
      if (e.message !== 'gestopt') { fout = e.message; klaar++; meld('fout', { id, tekst: e.message }); if (/engine/.test(e.message)) wacht = []; }
    } finally { nu = null; }
  }
  bewaar(); draait = false; klaar = totaal = 0; laatst = -1; try { window.Telefoon?.reviewsKlaar(gelukt); } catch {}
  meld('einde', { gelukt, fout });
}
window.stopReviews = stopReviews;
window.reviewsBezig = () => draait;
