import { SLECHT } from './analyse.js';
import { uitleg } from './uitleg.js';
import { familie } from './api.js';
const gem = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;

/** Eigen fouten uit een review, met thema: basis voor oefeningen en statistiek. */
export function eigenFouten(r, kleur) {
  return r.zetten.flatMap((z, i) => {
    if (z.kleur !== kleur || !SLECHT.includes(z.label)) return [];
    const u = uitleg(r, i, kleur);
    return [{ i, label: z.label, thema: u.thema, verlies: z.verlies, fase: z.fase }];
  });
}
export function bereken(partijen, reviews) {
  const rev = new Map(reviews.map(r => [r.id, r]));
  const tel = u => partijen.filter(p => p.uitslag === u).length;
  const acc = p => rev.get(p.id)?.nauwkeurig[p.kleur];
  const metAcc = partijen.filter(p => acc(p) != null).sort((a, b) => a.eind - b.eind);
  const fasen = {}, themas = {};
  for (const f of ['opening', 'middenspel', 'eindspel']) {
    const w = metAcc.map(p => rev.get(p.id).fasen[p.kleur][f]).filter(x => x != null);
    const fouten = metAcc.flatMap(p => rev.get(p.id).fouten.filter(x => x.fase === f && x.label !== 'onnauwkeurig'));
    fasen[f] = { acc: gem(w), n: w.length, fouten: fouten.length };
  }
  metAcc.forEach(p => rev.get(p.id).fouten.forEach(f => { themas[f.thema] = (themas[f.thema] || 0) + 1; }));
  const op = {};
  partijen.forEach(p => { const nm = p.th?.fam || familie(p.opening), k = p.kleur + nm; (op[k] ||= { naam: nm, kleur: p.kleur, n: 0, punten: 0, acc: [] }).n++; op[k].punten += p.uitslag === 'w' ? 1 : p.uitslag === 'r' ? 0.5 : 0; if (acc(p) != null) op[k].acc.push(acc(p)); });
  const openingen = Object.values(op).map(o => ({ ...o, score: o.punten / o.n, acc: gem(o.acc) })).sort((a, b) => b.n - a.n);
  return { n: partijen.length, w: tel('w'), r: tel('r'), v: tel('v'), acc: gem(metAcc.map(acc)), reeks: metAcc.map(p => ({ p, acc: acc(p) })), fasen, themas, openingen, beoordeeld: metAcc.length };
}
