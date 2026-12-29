// Bestuurt de WebView op de nagemaakte telefoon. Meldt alleen aantallen; schermfoto's zijn van een openbaar account, niet van Koen.
import { execSync } from 'node:child_process';
const sh = c => execSync(c, { encoding: 'utf8' }), slaap = ms => new Promise(r => setTimeout(r, ms));
let fouten = 0; const zeg = (t, ok = true) => { if (!ok) fouten++; console.log(`::${ok ? 'notice' : 'error'}::${t}`); };
const doel = (await (await fetch('http://127.0.0.1:9222/json')).json()).find(x => x.url.includes('appassets')), ws = new WebSocket(doel.webSocketDebuggerUrl), open = new Map(); let nr = 0;
await new Promise((ok, nee) => { ws.onopen = ok; ws.onerror = nee; });
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) open.get(m.id)?.(m); else if (m.method === 'Runtime.exceptionThrown') zeg('JS: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 300), false); };
ws.onclose = () => { zeg('App is gesloten tijdens de test', false); process.exit(1); };
const stuur = (method, params = {}) => new Promise(ok => { open.set(++nr, ok); ws.send(JSON.stringify({ id: nr, method, params })); });
const js = async s => { const r = (await stuur('Runtime.evaluate', { expression: `(async()=>{${s}})()`, awaitPromise: true, returnByValue: true })).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'js'); return r.result.value; };
const tot = async (s, sec) => { for (let i = 0; i < sec * 2; i++) { if (await js(`return !!(${s})`)) return true; await slaap(500); } return false; };
const foto = n => sh(`adb exec-out screencap -p > schermtest/${n}.png`), klik = s => js(`document.querySelector('${s}').click()`), naar = h => js(`location.hash='${h}'`);
await stuur('Runtime.enable');
try {
  zeg('WebView ' + (await js('return navigator.userAgent')).match(/Chrome\/[\d.]+/)[0]);
  zeg('Partijen van KoenGoed: ' + (await tot("document.querySelector('.rij')", 60) ? await js("return (await (await import('/js/db.js')).alles('partijen')).length") : 'geen, melding: ' + await js("return document.querySelector('#app').innerText.slice(0,200)")), await js("return !!document.querySelector('.rij')"));
  // verder met een openbaar account
  await naar('#/instellingen'); await slaap(800); await js("document.querySelector('#nm').value='erik'"); await klik('[data-doe=naam]');
  const ok = await tot("document.querySelector('.rij')", 90); zeg('Partijen testaccount: ' + await js("return (await (await import('/js/db.js')).alles('partijen')).length"), ok); await slaap(4000); foto('1-partijen');
  const t = Date.now(); await js("const {alles}=await import('/js/db.js');const p=(await alles('partijen')).sort((a,b)=>b.pgn.length-a.pgn.length);location.hash='#/partij/'+encodeURIComponent(p[Math.floor(p.length/2)].id)");
  zeg(`Review klaar in ${await tot("document.querySelector('.seg')", 300) ? Math.round((Date.now() - t) / 1000) + ' s' : 'NIET: ' + await js("return document.querySelector('#app').innerText.slice(0,200)")}`, await js("return !!document.querySelector('.seg')")); await slaap(500); foto('2-overzicht');
  await klik('[data-w=zetten]'); await klik('[data-doe=volgfout]'); await slaap(700); foto('3-zet');
  await js("(document.querySelector('[data-doe=spel]')).click()"); const s = await tot("/Jij bent aan zet/.test(document.querySelector('#uit')?.innerText)", 40); zeg('Uitspelen werkt', s); foto('4-uitspelen');
  sh('adb shell input keyevent 4'); await slaap(1500); zeg('Terugknop: ' + await js("return location.hash.split('/')[1]"), await js("return location.hash.startsWith('#/partij/')"));
  await naar('#/openingen'); zeg('Openingen: ' + await tot("document.querySelector('[data-doe=kies]')", 90), await js("return !!document.querySelector('[data-doe=kies]')")); await klik('[data-doe=kies]'); await tot("document.querySelector('[data-doe=toon]')", 20); foto('5-opening');
  await naar('#/statistieken'); await tot("document.querySelector('.groot')", 30); await slaap(500); foto('6-statistieken');
  await naar('#/oefenen'); await tot("document.querySelector('[data-doe=dag]')", 10); foto('7-oefenen');
  // melding: toestemming geven, herinnering over 1 à 2 minuten
  sh('adb shell pm grant nl.koen.schaakreview android.permission.POST_NOTIFICATIONS');
  const d = sh('adb shell date +%H:%M -d @$(( $(adb shell date +%s | tr -d "\\r") + 90 ))').trim();
  await js(`Telefoon.herinnering(true,'${d}')`); sh('adb shell input keyevent 3'); let gezien = false;
  zeg('Alarm gepland: ' + /nl\.koen\.schaakreview/.test(sh('adb shell dumpsys alarm')), /nl\.koen\.schaakreview/.test(sh('adb shell dumpsys alarm')));
  for (let i = 0; i < 14 && !gezien; i++) { await slaap(15000); gezien = /pkg=nl\.koen\.schaakreview/.test(sh('adb shell dumpsys notification --noredact')); }
  zeg('Melding verschenen: ' + gezien, gezien);
} catch (e) { zeg('Test gestopt: ' + e.message, false); try { foto('fout'); } catch {} }
process.exit(fouten ? 1 : 0);
