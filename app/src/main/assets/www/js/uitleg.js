// Zet engine-uitkomsten om in gewone taal: wat ging er mis, wat was beter, welk thema.
import { Chess } from '../lib/chess.js';
import { WAARDE, see, hangend, kans, plyVan, SLECHT } from './analyse.js';

export const THEMAS = {
  hangend:   { naam: 'Hangende stukken', tip: 'Kijk vóór elke zet of al je stukken gedekt zijn, en welke stukken van de ander dat niet zijn.' },
  vork:      { naam: 'Vorken', tip: 'Zoek een zet die twee stukken tegelijk aanvalt. Paarden en de dame zijn hier het sterkst in.' },
  lijn:      { naam: 'Pennen en spiesen', tip: 'Let op stukken die op één lijn staan met de koning of dame erachter.' },
  aftrek:    { naam: 'Aftrekaanvallen', tip: 'Kijk of een stuk kan wegspringen en daarmee de lijn opent voor een ander stuk.' },
  mat:       { naam: 'Matpatronen', tip: 'Bekijk eerst alle schaakzetten. Heeft de koning nog vluchtvelden?' },
  promotie:  { naam: 'Promotie', tip: 'Een vrijpion wordt gevaarlijker met elke stap. Reken uit of hij de overkant haalt.' },
  materiaal: { naam: 'Materiaal winnen', tip: 'Reken slagenwisselingen helemaal uit, tot er niets meer te slaan valt.' },
  opening:   { naam: 'Openingsprincipes', tip: 'Ontwikkel je stukken, vecht om het centrum en rokeer op tijd.' },
  positie:   { naam: 'Beste zet vinden', tip: 'Zoek je slechtst staande stuk en vraag je af waar het beter staat.' },
};
const NAAM = { p: 'pion', n: 'paard', b: 'loper', r: 'toren', q: 'dame', k: 'koning' };
const HEM = { p: 'hem', n: 'het', b: 'hem', r: 'hem', q: 'haar', k: 'hem' };
const LID = { p: 'de', n: 'het', b: 'de', r: 'de', q: 'de', k: 'de' };
const FIG = { N: '♞', B: '♝', R: '♜', Q: '♛', K: '♚' };
export const fig = san => san.replace(/[NBRQK]/g, x => FIG[x] + '\uFE0E');
const anders = k => k === 'w' ? 'b' : 'w';
const VELD = [...'abcdefgh'].flatMap(f => [...'12345678'].map(r => f + r));

const zet = (c, uci) => c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
const metBeurt = (fen, kleur) => { const d = fen.split(' '); d[1] = kleur; d[3] = '-'; return d.join(' '); };
const materiaal = (c, k) => { let s = 0; for (const r of c.board()) for (const x of r) if (x) s += (x.color === k ? 1 : -1) * WAARDE[x.type]; return s; };

/** SAN-lijn van een variant */
export function lijn(fen, pv, n = 6) {
  const c = new Chess(fen), uit = [];
  for (const u of pv.slice(0, n)) { try { uit.push(zet(c, u)); } catch { break; } }
  return uit;
}
export function lijnTekst(fen, pv, n = 6) {
  let nr = +fen.split(' ')[5], uit = '';
  lijn(fen, pv, n).forEach((m, i) => { uit += (m.color === 'w' ? `${nr}. ` : i === 0 ? `${nr}… ` : '') + fig(m.san) + ' '; if (m.color === 'b') nr++; });
  return uit.trim();
}

/** Materiaalwinst voor de speler aan zet, op het laatste rustpunt van de variant. */
export function winstInLijn(fen, pv) {
  const c = new Chess(fen), k = c.turn(), begin = materiaal(c, k);
  let rust = 0, zetten = 0; const ms = lijn(fen, pv, 7);              // niet verder dan wat de app ook laat zien
  ms.forEach((m, i) => { zet(c, m.from + m.to + (m.promotion || '')); const volgt = ms[i + 1]; if (i < 6 && (!volgt || !volgt.captured) && !(m.captured && !volgt)) { rust = materiaal(c, k) - begin; zetten = i + 1; } });
  return { winst: rust, zetten };
}

const RICHTING = { b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
RICHTING.q = [...RICHTING.b, ...RICHTING.r];
function straal(c, veld, type) {
  const x0 = veld.charCodeAt(0) - 97, y0 = +veld[1] - 1, uit = [];
  for (const [dx, dy] of RICHTING[type] || []) {
    const rij = [];
    for (let x = x0 + dx, y = y0 + dy; x >= 0 && x < 8 && y >= 0 && y < 8; x += dx, y += dy) {
      const v = String.fromCharCode(97 + x) + (y + 1), s = c.get(v); if (s) rij.push({ veld: v, ...s });
      if (rij.length === 2) break;
    }
    uit.push(rij);
  }
  return uit;
}

/** Welke tactiek zit er in deze zet? Geeft {soort, thema, doelen} of null. */
export function motief(fen, uci) {
  const c = new Chess(fen), ik = c.turn(), ander = anders(ik);
  const van = uci.slice(0, 2), naar = uci.slice(2, 4);
  const doelwit = c.get(naar), slagWinst = doelwit ? see(c, naar) : 0;
  const lijnenVoor = new Map(VELD.filter(v => { const s = c.get(v); return s && s.color === ik && RICHTING[s.type] && v !== van; }).map(v => [v, straal(c, v, c.get(v).type).map(r => r[0]?.veld)]));
  const gedektVoor = doelwit && c.isAttacked(naar, ander);
  const m = zet(c, uci);
  if (c.isCheckmate()) return { soort: 'mat', thema: 'mat', doelen: [] };
  if (m.promotion) return { soort: 'promotie', thema: 'promotie', doelen: [] };
  if (doelwit && slagWinst >= 2) return { soort: gedektVoor ? 'slaan' : 'gratis', thema: 'hangend', doelen: [{ veld: naar, type: doelwit.type }], winst: slagWinst };
  const kwetsbaar = see(c, naar) > 0;               // kan het aanvallende stuk gewoon geslagen worden?
  const stuk = m.promotion || m.piece;
  if (!kwetsbaar) {
    const waard = s => s.type === 'k' || WAARDE[s.type] > WAARDE[stuk] || (WAARDE[s.type] >= 3 && !c.isAttacked(s.veld, ander));
    const geraakt = VELD.map(v => ({ veld: v, ...c.get(v) })).filter(s => s.color === ander && c.attackers(s.veld, ik).includes(naar) && waard(s));
    if (geraakt.length >= 2) return { soort: 'vork', thema: 'vork', doelen: geraakt.sort((a, b) => (b.type === 'k' ? 99 : WAARDE[b.type]) - (a.type === 'k' ? 99 : WAARDE[a.type])).slice(0, 3) };
  }
  for (const [v, oud] of lijnenVoor) {
    if (!c.get(v)) continue;                        // toren verplaatst door rokade
    const nu = straal(c, v, c.get(v).type);
    for (let i = 0; i < nu.length; i++) {
      const s = nu[i][0];
      if (s && s.color === ander && s.veld !== oud[i] && oud[i] === van && (s.type === 'k' || WAARDE[s.type] > WAARDE[c.get(v).type] || !c.isAttacked(s.veld, ander) && WAARDE[s.type] >= 3))
        return { soort: 'aftrek', thema: 'aftrek', doelen: [s], bron: { veld: v, type: c.get(v).type } };
    }
  }
  if (!kwetsbaar) for (const [a, b] of straal(c, naar, stuk)) {
    if (!a || !b || a.color !== ander || b.color !== ander || a.type === 'p') continue;
    const wa = a.type === 'k' ? 99 : WAARDE[a.type], wb = b.type === 'k' ? 99 : WAARDE[b.type];
    if (wb > wa && wb > WAARDE[stuk] && wb >= 5) return { soort: 'penning', thema: 'lijn', doelen: [a, b] };
    if (wa > wb && wa > WAARDE[stuk] && wb >= 3) return { soort: 'spies', thema: 'lijn', doelen: [a, b] };
  }
  return null;
}

/** Tactiek van een hele variant: het eerste motief van de aanvaller dat ook echt materiaal of mat oplevert. */
export function tactiek(fen, l) {
  const pv = l.pv;
  if (l.mate > 0) return { soort: 'matin', thema: 'mat', mat: l.mate, winst: 99, doelen: [] };
  if (!pv.length) return null;
  const { winst, zetten } = winstInLijn(fen, pv);
  if (winst < 1) return null;
  const m = motief(fen, pv[0]);
  if (m) return { ...m, winst };
  const c = new Chess(fen);
  for (let i = 0; i < Math.min(pv.length, zetten, 5); i++) {
    if (i && i % 2 === 0) { const x = motief(c.fen(), pv[i]); if (x) return { ...x, winst, later: i }; }
    zet(c, pv[i]);
  }
  return { soort: 'materiaal', thema: 'materiaal', winst, doelen: [] };
}

const opsom = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' en ' + a[a.length - 1];
const waardeTekst = w => w >= 8 ? 'een dame' : w >= 5 ? 'een toren' : w >= 3 ? 'een stuk' : w >= 2 ? 'de kwaliteit of twee pionnen' : 'een pion';

/** wie = kleur van de gebruiker. Schrijft vanuit "je" of "je tegenstander". */
function taal(wie) {
  const mijn = k => k === wie;
  return {
    S: k => mijn(k) ? 'Je' : 'Je tegenstander', s: k => mijn(k) ? 'je' : 'je tegenstander',
    van: (k, t) => mijn(k) ? 'je ' + NAAM[t] : `${LID[t]} ${NAAM[t]} van je tegenstander`,
  };
}

function motiefZin(t, x, aanvaller) {
  const slof = anders(aanvaller), d = x.doelen.map(s => t.van(slof, s.type) + ' op ' + s.veld);
  switch (x.soort) {
    case 'mat': return 'dat is schaakmat';
    case 'matin': return x.mat === 1 ? 'dat is schaakmat' : `dat leidt geforceerd tot mat in ${x.mat}`;
    case 'promotie': return 'daarmee promoveert de pion';
    case 'gratis': return `dat pakt ${d[0]}, en die is niet gedekt`;
    case 'slaan': return `dat wint ${d[0]}, die onvoldoende gedekt is`;
    case 'vork': return `dat is een vork: ${opsom(d)} worden tegelijk aangevallen`;
    case 'aftrek': return `dat is een aftrekaanval: de lijn van ${t.van(aanvaller, x.bron.type)} op ${x.bron.veld} gaat open en raakt ${d[0]}`;
    case 'penning': return `dat pent ${d[0]}, want daarachter staat ${d[1]}`;
    case 'spies': return `dat is een spies: als ${d[0]} wijkt, valt ${d[1]}`;
    default: return `dat levert na de afwikkeling ${waardeTekst(x.winst)} op`;
  }
}

function rustigeReden(fen, uci) {
  const c = new Chess(fen), k = c.turn(), dreiging = hangend(new Chess(metBeurtVeilig(fen, anders(k))));
  const m = zet(c, uci), terug = k === 'w' ? '1' : '8';
  if (/^O-O/.test(m.san)) return 'dat brengt de koning in veiligheid en activeert de toren';
  if (dreiging && dreiging.veld === m.from) return `dat brengt ${LID[dreiging.stuk]} aangevallen ${NAAM[dreiging.stuk]} in veiligheid`;
  if (m.captured) return `dat slaat ${LID[m.captured]} ${NAAM[m.captured]} op ${m.to}`;
  if (c.isCheck()) return 'dat geeft schaak en houdt het initiatief';
  if (dreiging && !hangend(c)) return `dat lost de aanval op ${LID[dreiging.stuk]} ${NAAM[dreiging.stuk]} op ${dreiging.veld} op`;
  const doel = see(c, m.to) ? null : VELD.map(v => ({ veld: v, ...c.get(v) })).filter(s => s.color === c.turn() && s.type !== 'k' && WAARDE[s.type] > WAARDE[m.piece] && c.attackers(s.veld, k).includes(m.to)).sort((a, b) => WAARDE[b.type] - WAARDE[a.type])[0];
  if (doel) return `dat valt ${LID[doel.type]} ${NAAM[doel.type]} op ${doel.veld} aan`;
  if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === terug) return `dat ontwikkelt ${LID[m.piece]} ${NAAM[m.piece]}`;
  if (m.piece === 'p' && /[cdef][45]/.test(m.to)) return 'dat pakt ruimte in het centrum';
  if (m.piece === 'r' && !VELD.some(v => v[0] === m.to[0] && c.get(v)?.type === 'p')) return 'dat zet de toren op een open lijn';
  const voor = beweeg(fen, m.from), na = beweeg(metBeurtVeilig(c.fen(), k), m.to);
  if (m.piece !== 'p' && m.piece !== 'k' && na > voor + 2) return `dat geeft ${LID[m.piece]} ${NAAM[m.piece]} veel meer velden`;
  return null;
}
function metBeurtVeilig(fen, k) { const f = metBeurt(fen, k); try { const c = new Chess(f); return c.fen() && f; } catch { return fen; } }
const beweeg = (fen, veld) => { try { return new Chess(fen).moves({ square: veld }).length; } catch { return 0; } };

function openingsReden(t, z, i, zetten, fen) {
  const k = z.kleur, S = t.S(k);
  if (z.stuk === 'k' && !/^O-O/.test(z.san) && /[KQ]/.test(k === 'w' ? fen.split(' ')[2] : fen.split(' ')[2].toUpperCase().replace(/[^KQ]/g, '')) && (k === 'w' ? /[KQ]/ : /[kq]/).test(fen.split(' ')[2])) return `${S} kan na deze koningszet niet meer rokeren.`;
  if (z.fase !== 'opening') return null;
  const vorige = zetten[i - 2];
  if (z.stuk === 'q' && plyVan(fen) < 12 && !z.geslagen) return 'De dame komt hier vroeg in het spel en kan met tempo worden aangevallen.';
  if (vorige && vorige.naar === z.van && !z.geslagen && z.stuk !== 'p') return `Hetzelfde stuk gaat voor de tweede keer op rij, terwijl andere stukken nog op hun beginveld staan.`;
  if (z.stuk === 'p' && /[abgh]/.test(z.van[0]) && !z.geslagen) return 'Een flankpion opspelen kost tijd en doet weinig voor het centrum of de ontwikkeling.';
  return null;
}

/** Uitleg bij zet i. Geeft {kort, tekst[], beter, thema, slecht} */
export function uitleg(r, i, wie) {
  const z = r.zetten[i], fen = i ? r.zetten[i - 1].fen : r.start, t = taal(wie), k = z.kleur, tegen = anders(k);
  const voor = r.evals[i].lijnen[0], na = r.evals[i + 1].lijnen[0], S = t.S(k), sz = fig(z.san);
  const slecht = SLECHT.includes(z.label), tekst = []; let thema = null, beter = null;
  if (!slecht) {
    const m = motief(fen, z.uci);
    const plus = m && !['gratis', 'slaan'].includes(m.soort) ? motiefZin(t, m, k) : null;
    if (new Chess(z.fen).isCheckmate()) tekst.push(`${sz} is schaakmat.`);
    else if (z.label === 'boek') tekst.push(`${sz} is een bekende openingszet${r.opening ? '' : ''}.`);
    else if (z.label === 'gedwongen') tekst.push(`${sz} was de enige toegestane zet.`);
    else if (z.label === 'briljant') { tekst.push(`${S} offert materiaal en komt daar goed mee weg.`); const v = na.mate < 0 ? `Er volgt mat in ${-na.mate}.` : na.pv.length ? `Sterkste vervolg: ${lijnTekst(z.fen, na.pv, 5)}.` : ''; if (v) tekst.push(v); }
    else if (z.label === 'sterk') { tekst.push(`${sz} was de enige goede zet. Alle andere zetten waren duidelijk minder.`); if (plus) tekst.push(hoofd(plus) + '.'); }
    else if (z.label === 'beste') { const q = plus || rustigeReden(fen, z.uci); tekst.push(q ? `De sterkste zet: ${q}.` : 'De sterkste zet in deze stelling.'); }
    else tekst.push(z.label === 'uitstekend' ? `Bijna even goed als de sterkste zet, ${fig(lijn(fen, [z.best], 1)[0]?.san || '')}.` : `Een prima zet. Iets sterker was ${fig(lijn(fen, [z.best], 1)[0]?.san || '')}.`);
    return { tekst, beter, thema, slecht };
  }

  // 1. Wat levert deze zet de ander op?
  // Eén pion verklaart geen grote fout: dan is de stelling zelf het verhaal.
  const zwaar = x => x && x.winst === 1 && z.verlies >= 0.15 ? null : x;
  const straf = zwaar(tactiek(z.fen, na)), kans1 = zwaar(tactiek(fen, voor)), reactie = na.pv.length ? fig(lijn(z.fen, na.pv, 1)[0].san) : '';
  const eigenSlag = z.geslagen ? WAARDE[z.geslagen] : 0;
  let oorzaak = null, stuk = null;               // vaste codes, voor het zoeken naar terugkerende fouten
  const strafTelt = straf && (straf.winst >= 99 || straf.winst - eigenSlag >= 1);
  if (voor.mate > 0 && !(na.mate < 0)) {
    thema = 'mat'; oorzaak = 'matgemist';
    tekst.push(voor.mate === 1 ? `${S} mist schaakmat in één zet.` : `${S} mist een geforceerd mat in ${voor.mate}.`);
  }
  if (na.mate > 0) {
    thema = thema || 'mat'; oorzaak ||= 'mattoe';
    tekst.push(na.mate === 1 ? `Dit laat direct schaakmat toe: ${reactie}.` : `Nu kan ${t.s(tegen)} mat in ${na.mate} afdwingen, te beginnen met ${reactie}.`);
  } else if (strafTelt) {
    const h = straf.doelen[0], zelf = h && h.veld === z.naar;
    if (['gratis', 'slaan'].includes(straf.soort) && !straf.later) {
      const wasAlHangend = !zelf && (() => { try { return see(new Chess(metBeurt(fen, tegen)), h.veld) >= 2; } catch { return false; } })();
      oorzaak ||= zelf ? 'neergezet' : wasAlHangend ? 'latenstaan' : 'dekkingweg'; stuk = h.type;
      tekst.push(zelf ? `${S} zet ${LID[h.type]} ${NAAM[h.type]} op ${h.veld} neer waar ${t.s(tegen)} ${HEM[h.type]} met ${reactie} kan slaan.`
        : wasAlHangend ? `${S} laat ${t.van(k, h.type).replace(/ van je tegenstander$/, '')} op ${h.veld} aangevallen staan. ${reactie} wint ${HEM[h.type]}.`
        : `Door deze zet is ${t.van(k, h.type)} op ${h.veld} niet genoeg meer gedekt. ${reactie} wint ${HEM[h.type]}.`);
    } else {
      oorzaak ||= ['vork', 'penning', 'spies', 'aftrek'].includes(straf.soort) && !straf.later ? 'tactiektoe' : 'materiaalkwijt';
      tekst.push(straf.later || straf.soort === 'materiaal'
        ? `Na ${reactie} gaat ${waardeTekst(straf.winst)} verloren: ${lijnTekst(z.fen, na.pv, 5)}.`
        : `${hoofd(t.s(tegen))} heeft nu ${reactie}: ${motiefZin(t, straf, tegen)}.`);
    }
    thema = thema || straf.thema;
  }
  // 2. Wat was er wel?
  const besteSan = fig(lijn(fen, [z.best], 1)[0].san);
  let reden = null;
  if (kans1 && !(kans1.soort === 'matin' && thema === 'mat' && tekst.length > 1)) {
    reden = kans1.later || kans1.soort === 'materiaal' ? `dat wint ${waardeTekst(kans1.winst)}` : motiefZin(t, kans1, k);
    if (!tekst.length) { tekst.push(`${S} laat een kans liggen. Met ${besteSan} was de stelling ${kans(voor) > 0.8 ? 'zo goed als gewonnen' : kans(voor) > 0.6 ? 'duidelijk beter' : 'beter te houden'}.`); }
    thema = thema || kans1.thema;
    oorzaak ||= ['gratis', 'slaan'].includes(kans1.soort) && !kans1.later ? 'gratisgemist' : 'kansgemist'; stuk ||= kans1.doelen?.[0]?.type || null;
  }
  if (!tekst.length) {
    const o = z.verlies < 0.12 ? openingsReden(t, z, i, r.zetten, fen) : null;
    const a = kans(voor), b = 1 - kans(na);
    tekst.push(o || (a > 0.6 && b < 0.55 ? `${S} geeft hiermee het voordeel uit handen.` : a >= 0.4 && b < 0.4 ? (wie === k ? 'Hierna sta je duidelijk minder.' : 'Hierna staat je tegenstander duidelijk minder.') : `Deze zet maakt ${wie === k ? 'je stelling' : 'de stelling van je tegenstander'} ${z.verlies >= 0.1 ? 'duidelijk zwakker.' : 'minder sterk, zonder dat er direct iets verloren gaat.'}`));
    if (!o && reactie) tekst.push(`Het sterkste antwoord is ${reactie}.`);
    thema = z.fase === 'opening' ? 'opening' : 'positie';
  }
  reden = reden || rustigeReden(fen, z.best);
  beter = { san: besteSan, uci: z.best, tekst: reden ? `${besteSan}: ${reden}.` : `${besteSan} houdt de stelling het sterkst.`, lijn: lijnTekst(fen, voor.pv, 6), pv: voor.pv };
  return { tekst, beter, thema, slecht, oorzaak: oorzaak || 'stelling', stuk };
}
const hoofd = s => s[0].toUpperCase() + s.slice(1);
