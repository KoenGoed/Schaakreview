// Zoekt over alle beoordeelde partijen heen naar fouten die steeds terugkomen.
import { ECHT_FOUT, tijden } from './logica.js';
import { uitleg } from './uitleg.js';

const STUK = { p: 'pion', n: 'paard', b: 'loper', r: 'toren', q: 'dame' }, MEER = { p: 'pionnen', n: 'paarden', b: 'lopers', r: 'torens', q: 'dames' };
/** thema: welke oefeningen erbij horen */
export const PATRONEN = {
  neergezet:     { titel: 'Je zet stukken op velden waar ze geslagen worden', regel: 'Kijk vóór je loslaat: wat valt dit veld aan?', thema: 'hangend' },
  latenstaan:    { titel: 'Je laat aangevallen stukken staan', regel: 'Vraag je na elke zet van de ander af: wat valt hij nu aan?', thema: 'hangend' },
  dekkingweg:    { titel: 'Je haalt de dekking van je eigen stuk weg', regel: 'Kijk wat het stuk dat je verzet nu nog verdedigt.', thema: 'hangend' },
  gratisgemist:  { titel: 'Je laat gratis stukken liggen', regel: 'Bekijk elke beurt eerst alle slagzetten.', thema: 'hangend' },
  matgemist:     { titel: 'Je mist mat', regel: 'Bekijk elke beurt eerst alle schaakzetten.', thema: 'mat' },
  mattoe:        { titel: 'Je laat mat toe', regel: 'Kijk welke schaaks de ander heeft voordat je iets anders doet.', thema: 'mat' },
  tactiektoe:    { titel: 'Je loopt in vorken en pennen', regel: 'Let op je koning, dame en torens: staan er twee die met één zet geraakt worden?', thema: 'vork' },
  weggegeven:    { titel: 'Je geeft gewonnen stellingen uit handen', regel: 'Sta je gewonnen? Ruil stukken en speel simpel en veilig.', thema: 'mat' },
  tijdverlies:   { titel: 'Je verliest op tijd terwijl je goed staat', regel: 'Zet in de laatste 10 seconden snel veilige zetten of schaaks. Zoek niet meer naar de beste.' },
  nietgestraft:  { titel: 'Je straft fouten van de ander niet af', regel: 'Doet de ander iets vreemds? Kijk dan één tel extra wat er nu los staat.', thema: 'hangend' },
  dubbelefout:   { titel: 'Na een fout maak je er snel nog een', regel: 'Neem na een misser één keer rustig de tijd voordat je weer zet.' },
  tesnel:        { titel: 'Je maakt veel fouten in zetten die je te snel speelt', regel: 'Premove alleen als er niets geslagen kan worden.' },
  nietrokeren:   { titel: 'Je rokeert niet of te laat', regel: 'Zet rokade vóór zet 10 op je lijstje.', thema: 'opening' },
  damevroeg:     { titel: 'Je brengt je dame te vroeg in het spel', regel: 'Eerst paarden en lopers, dan pas de dame.', thema: 'opening' },
};
const gem = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;

/** paren: [partij, review][]. alle: ook partijen zonder review, voor verlies op tijd. */
export async function zoekPatronen(paren, stap = () => {}, adem = () => Promise.resolve()) {
  const t = {}, meld = (k, p, i, verlies = 0, stuk = null) => { const x = t[k] ||= { k, n: 0, verlies: 0, partijen: new Map(), stukken: {} }; x.n++; x.verlies += verlies; if (stuk) x.stukken[stuk] = (x.stukken[stuk] || 0) + 1; const o = x.partijen.get(p.id); if (!o || verlies > o.verlies) x.partijen.set(p.id, { p, i, verlies }); };
  const n = paren.length, mag = {}; let naFout = [0, 0], elders = [0, 0], snel = [0, 0], rest = [0, 0], kansen = 0, rokade = { wel: [], niet: [] };
  const punt = p => p.uitslag === 'w' ? 1 : p.uitslag === 'r' ? 0.5 : 0;
  for (let q = 0; q < n; q++) {
    const [p, r] = paren[q], ik = p.kleur, mijn = r.zetten.map((z, i) => ({ z, i })).filter(x => x.z.kleur === ik), mijnKans = i => ik === 'w' ? r.witKans[i] : 1 - r.witKans[i];
    const fout = x => ECHT_FOUT.includes(x.z.label); let laatste = -9;
    mijn.forEach((x, m) => {
      const { z, i } = x; if (z.label === 'boek' || z.label === 'gedwongen') return;
      const f = fout(x), vak = m - laatste <= 2 ? naFout : elders; vak[0]++; if (f) vak[1]++;
      if (f) { if (m - laatste <= 2) meld('dubbelefout', p, i, z.verlies); laatste = m; const u = uitleg(r, i, ik); if (PATRONEN[u.oorzaak]) meld(u.oorzaak, p, i, z.verlies, u.stuk); }
      if (i && ECHT_FOUT.includes(r.zetten[i - 1].label) && mijnKans(i) > 0.6) { kansen++; if (z.verlies >= 0.1) meld('nietgestraft', p, i, z.verlies); }
    });
    for (const x of tijden(r, p.tc, ik)?.denk || []) { if (x.tempo === 'nood') continue; const v = x.tempo === 'snel' ? snel : rest; v[0]++; if (ECHT_FOUT.includes(x.label)) { v[1]++; if (x.tempo === 'snel') meld('tesnel', p, x.i, r.zetten[x.i].verlies); } }
    // hoogste punt in de partij, buiten de slotstelling
    if (p.uitslag !== 'w') { let top = -1; for (let i = 1; i < r.zetten.length; i++) if (mijnKans(i) >= 0.88 && r.zetten[i - 1].kleur !== ik) top = i; if (top >= 0) { const v = mijn.filter(x => x.i >= top).sort((a, b) => b.z.verlies - a.z.verlies)[0]; meld('weggegeven', p, v ? v.i : top, v ? v.z.verlies : 0); } }
    if (p.uitslag === 'v' && p.reden === 'timeout' && mijnKans(r.zetten.length) >= 0.6) meld('tijdverlies', p, mijn.at(-1)?.i ?? 0);
    if (mijn.length >= 12) {
      const roch = mijn.findIndex(x => /^O-O/.test(x.z.san)), laat = roch < 0 || roch >= 12; mag.rokeren = (mag.rokeren || 0) + 1; rokade[laat ? 'niet' : 'wel'].push(punt(p)); if (laat) meld('nietrokeren', p, mijn[11].i);
      const d = mijn.slice(0, 6).find(x => x.z.stuk === 'q' && !x.z.geslagen && x.z.label !== 'boek'); mag.dame = (mag.dame || 0) + 1; if (d) meld('damevroeg', p, d.i, d.z.verlies);
    }
    if (q % 3 === 2) { stap((q + 1) / n); await adem(); }
  }
  const deel = v => v[0] ? v[1] / v[0] : 0, pct = x => Math.round(x * 100) + '%', uit = [];
  for (const x of Object.values(t)) {
    const aantal = x.partijen.size, van = x.k === 'nietrokeren' ? mag.rokeren : x.k === 'damevroeg' ? mag.dame : n;
    let extra = '', telt = aantal >= Math.max(3, Math.ceil(van * 0.2));
    if (x.k === 'dubbelefout') { telt = telt && naFout[0] >= 20 && deel(naFout) > deel(elders) * 1.4; extra = `Vlak na een fout gaat ${pct(deel(naFout))} van je zetten mis, anders ${pct(deel(elders))}.`; }
    if (x.k === 'tesnel') { telt = telt && snel[0] >= 20 && deel(snel) > deel(rest) * 1.25; extra = `Van je snelle zetten gaat ${pct(deel(snel))} mis, van de andere ${pct(deel(rest))}.`; }
    if (x.k === 'nietgestraft') { telt = telt && kansen >= 5; extra = `Van de ${kansen} keer dat de ander je een kans gaf, liet je er ${x.n} liggen.`; }
    if (x.k === 'nietrokeren' && rokade.wel.length >= 5 && rokade.niet.length >= 5) { extra = `Zonder rokade vóór zet 13 haal je ${pct(gem(rokade.niet))} van de punten, met rokade ${pct(gem(rokade.wel))}.`; telt = telt && gem(rokade.wel) - gem(rokade.niet) >= 0.12; }
    if (['weggegeven', 'tijdverlies'].includes(x.k)) telt = aantal >= Math.max(2, Math.ceil(n * 0.1));
    if (!telt) continue;
    const st = Object.entries(x.stukken).sort((a, b) => b[1] - a[1])[0];
    if (['neergezet', 'latenstaan', 'dekkingweg', 'gratisgemist'].includes(x.k) && st && st[1] >= 3 && st[1] / x.n >= 0.4) extra = x.k === 'gratisgemist' ? `Vooral ${MEER[st[0]]}.` : `Het gaat vooral om je ${STUK[st[0]]}.`;
    // hoe vaak per partij, gewogen met wat het kost; gewoontes zonder duidelijke prijs wegen lichter
    const gewicht = ['nietrokeren', 'damevroeg'].includes(x.k) ? aantal / van * 0.15 : ['weggegeven', 'tijdverlies'].includes(x.k) ? aantal / van : ['dubbelefout', 'tesnel', 'nietgestraft'].includes(x.k) ? x.verlies / n * 0.5 : x.verlies / n;
    uit.push({ ...PATRONEN[x.k], k: x.k, n: x.n, aantal, van, extra, gewicht, voorbeelden: [...x.partijen.values()].sort((a, b) => b.verlies - a.verlies).slice(0, 3) });
  }
  return uit.sort((a, b) => b.gewicht - a.gewicht);
}
export const alsTekst = (l, n, soort) => `Mijn vaste fouten uit ${n} ${soort}partijen (Schaakreview)\n\n` + l.map((x, i) => `${i + 1}. ${x.titel}: in ${x.aantal} van ${x.van} partijen, ${x.n} keer in totaal.${x.extra ? ' ' + x.extra : ''}`).join('\n');
