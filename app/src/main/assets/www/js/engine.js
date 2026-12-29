// Praat UCI met één of meer Stockfish-processen en verdeelt de stellingen.
export function ontleed(regels) {
  const l = [];
  for (const r of regels) {
    if (!/ score /.test(r) || / (lower|upper)bound/.test(r)) continue;
    const pv = / pv (.+)$/.exec(r); if (!pv) continue;
    const k = +(/ multipv (\d+)/.exec(r) || [0, 1])[1], s = / score (cp|mate) (-?\d+)/.exec(r);
    l[k - 1] = { [s[1]]: +s[2], pv: pv[1].trim().split(/\s+/).slice(0, 10) };
  }
  return l.filter(Boolean);
}

export class Pool {
  /** maak(ontvang) geeft {stuur(cmd), stop()} terug */
  constructor(maak, aantal) {
    this.rij = []; this.fout = null;
    this.engines = Array.from({ length: aantal }, () => {
      const e = { taak: null, regels: [], klaar: false };
      Object.assign(e, maak(t => this.ontvang(e, t), f => this.kapot(f)));
      ['uci', 'setoption name Hash value 16', 'isready'].forEach(x => e.stuur(x));
      return e;
    });
  }
  kapot(f) { this.fout = new Error('De schaakengine kon niet starten. ' + (f || '')); [...this.rij, ...this.engines.map(e => e.taak)].forEach(t => t && t.fout(this.fout)); this.rij = []; }
  ontvang(e, tekst) {
    for (const r of String(tekst).split('\n')) {
      if (r.startsWith('readyok')) { e.klaar = true; this.volgende(e); }
      else if (r.startsWith('info')) e.regels.push(r);
      else if (r.startsWith('bestmove') && e.taak) { const t = e.taak; e.taak = null; t.goed({ lijnen: ontleed(e.regels), zet: r.split(' ')[1] }); this.volgende(e); }
    }
  }
  volgende(e) {
    if (!e.klaar || e.taak || !this.rij.length) return;
    const t = e.taak = this.rij.shift(); e.regels = [];
    e.stuur('setoption name Skill Level value ' + (t.o.niveau ?? 20));
    e.stuur('setoption name MultiPV value ' + t.o.multipv);
    e.stuur('position fen ' + t.fen);
    e.stuur('go nodes ' + t.o.nodes);
  }
  eval(fen, o) {
    if (this.fout) return Promise.reject(this.fout);
    return new Promise((goed, fout) => { const t = { fen, o: { nodes: 150000, multipv: 1, ...o }, goed, fout }, i = t.o.laag ? -1 : this.rij.findIndex(x => x.o.laag);
      i < 0 ? this.rij.push(t) : this.rij.splice(i, 0, t);          // wat je nu op het scherm doet gaat voor op reviews
      this.engines.forEach(e => this.volgende(e)); });
  }
  /** Haalt wachtende taken weg, van één groep of allemaal. */
  leeg(groep) { const weg = this.rij.filter(t => !groep || t.o.groep === groep); this.rij = this.rij.filter(t => !weg.includes(t)); weg.forEach(t => t.fout(new Error('gestopt'))); }
  stop() { this.leeg(); this.engines.forEach(e => e.stop()); }
}

let gedeeld;
export async function browserPool() {
  if (gedeeld && !gedeeld.fout) return gedeeld;
  const map = new URL('../lib/', import.meta.url);
  const haal = async (n, type) => URL.createObjectURL(new Blob([await (await fetch(map + n)).arrayBuffer()], { type }));
  const [js, wasm] = await Promise.all([haal('stockfish-19-lite-single.js', 'text/javascript'), haal('stockfish-19-lite-single.wasm', 'application/wasm')]);
  const n = Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
  return gedeeld = new Pool((ontvang, kapot) => {
    const w = new Worker(js + '#' + encodeURIComponent(wasm));
    w.onmessage = ev => ontvang(ev.data); w.onerror = ev => kapot(ev.message);
    return { stuur: x => w.postMessage(x), stop: () => w.terminate() };
  }, n);
}
