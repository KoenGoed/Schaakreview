let db;
const open = () => db ||= new Promise((ok, nee) => {
  const r = indexedDB.open('schaakreview', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('partijen', { keyPath: 'id' }); r.result.createObjectStore('reviews', { keyPath: 'id' }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => nee(r.error);
});
const doe = async (winkel, wijze, f) => { const t = (await open()).transaction(winkel, wijze); const r = f(t.objectStore(winkel)); return new Promise((ok, nee) => { t.oncomplete = () => ok(r && r.result); t.onerror = () => nee(t.error); }); };
export const alles = w => doe(w, 'readonly', s => s.getAll());
export const haal = (w, id) => doe(w, 'readonly', s => s.get(id));
export const zetNeer = (w, x) => doe(w, 'readwrite', s => { [].concat(x).forEach(y => s.put(y)); });
export const wis = w => doe(w, 'readwrite', s => { s.clear(); });
export const inst = {
  lees(k, anders) { try { const v = localStorage.getItem(k); return v == null ? anders : JSON.parse(v); } catch { return anders; } },
  zet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
