// Gedeelde bouwstenen voor alle schermen.
import { Chessground } from '../lib/chessground.min.js';
import { inst } from './db.js';
import { LABELS } from './analyse.js';

export const $ = (s, w = document) => w.querySelector(s), app = $('#app');
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const nl = (x, d = 1) => x == null ? '–' : x.toLocaleString('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d });
export const KLASSE = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', daily: 'Dagschaak', overig: 'Overig' };
export const I = {
  terug: '<path d="M15 5l-7 7 7 7"/>', volgend: '<path d="M9 5l7 7-7 7"/>', begin: '<path d="M18 6l-6 6 6 6M7 6v12"/>', eind: '<path d="M6 6l6 6-6 6M17 6v12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', ververs: '<path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6"/>', tandwiel: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  lijst: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>', grafiek: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>', doel: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>', draai: '<path d="M7 4v14l-3-3M17 20V6l3 3"/>', lamp: '<path d="M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-.7.7-1 1-1 2H9c0-1-.3-1.300-1-2z"/>',
};
export const ic = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
export const icoonKnop = (doe, icoon, naam, extra = '') => `<button class="icoon" data-doe="${doe}" aria-label="${naam}" ${extra}>${ic(icoon)}</button>`;
export const lab = l => `<span class="lab" style="background:${LABELS[l].kleur}">${LABELS[l].teken}</span>`;
export const naamInst = () => inst.lees('naam', 'KoenGoed');
export const diepte = () => inst.lees('nodes', 150000);
export const wakker = aan => { try { window.Telefoon?.wakker(!!aan); } catch {} };
let meldT; export function meld(t) { const m = $('#melding'); m.textContent = t; m.classList.add('zien'); clearTimeout(meldT); meldT = setTimeout(() => m.classList.remove('zien'), 3200); }

export const S = { acties: {}, opruimen: [], beurt: 0 };
document.addEventListener('click', e => { const k = e.target.closest('[data-doe]'); if (k && !k.disabled) S.acties[k.dataset.doe]?.(k.dataset.w, k); });
export const ga = h => { location.hash = h; };
export function nav(aan) { $('#nav').innerHTML = aan ? [['partijen', 'lijst', 'Partijen'], ['oefenen', 'doel', 'Oefenen'], ['statistieken', 'grafiek', 'Statistieken']].map(([r, i, n]) => `<button data-doe="nav" data-w="${r}" class="${aan === r ? 'aan' : ''}" ${aan === r ? 'aria-current="page"' : ''}>${ic(i)}${n}</button>`).join('') : ''; }

export const evalTekst = (e, wit) => { const l = e.lijnen[0], t = wit ? 1 : -1; if (l.mate != null) return l.mate === 0 ? 'mat' : (l.mate * t > 0 ? '+' : '−') + 'M' + Math.abs(l.mate); const c = l.cp * t / 100; return (c > 0 ? '+' : c < 0 ? '−' : '') + nl(Math.abs(c)); };
export const beurtVan = fen => fen.split(' ')[1] === 'w' ? 'white' : 'black';
export const vorm = (veld, l) => ({ orig: veld, customSvg: { html: `<g transform="translate(70 -4)"><circle cx="17" cy="17" r="19" fill="${LABELS[l].kleur}" stroke="#15181b" stroke-width="2"/><text x="17" y="24" text-anchor="middle" font-size="20" font-weight="800" font-family="Roboto,sans-serif" fill="#14171a">${LABELS[l].teken}</text></g>` } });
export const pijl = (uci, brush = 'green') => ({ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush });
export function doelen(c) { const d = new Map(); for (const m of c.moves({ verbose: true })) d.set(m.from, [...(d.get(m.from) || []), m.to]); return d; }
export function maakBord(el, o) { const b = Chessground(el, { coordinates: true, animation: { duration: 180 }, highlight: { lastMove: true, check: true }, drawable: { enabled: false, visible: true }, ...o }); S.opruimen.push(() => b.destroy()); return b; }

