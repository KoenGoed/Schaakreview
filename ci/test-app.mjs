// Bestuurt de WebView op de nagemaakte telefoon. Meldt alleen aantallen; schermfoto's zijn van een openbaar account, niet van Koen.
import { execSync } from 'node:child_process';
const sh = c => { try { return execSync(c, { encoding: 'utf8', timeout: 40000 }); } catch (e) { return 'MISLUKT ' + e.message.slice(0, 80) + (e.stdout || ''); } }, slaap = ms => new Promise(r => setTimeout(r, ms));
let fouten = 0; const regels = [], zeg = (t, ok = true) => { if (!ok) fouten++; regels.push((ok ? 'ok   ' : 'FOUT ') + t); console.log(regels.at(-1)); };
process.on('exit', () => console.log(`::${fouten ? 'error' : 'notice'}::${regels.join('%0A')}`));
let ws, nr = 0, gewild = false; const open = new Map();
async function verbind() {
  const doel = (await (await fetch('http://127.0.0.1:9222/json')).json()).find(x => x.url.includes('appassets')); ws = new WebSocket(doel.webSocketDebuggerUrl);
  await new Promise((ok, nee) => { ws.onopen = ok; ws.onerror = nee; });
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) open.get(m.id)?.(m); else if (m.method === 'Runtime.exceptionThrown') zeg('JS: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 300), false); };
  ws.onclose = () => { if (gewild) return; zeg('App is gesloten tijdens de test', false); process.exit(1); };
  await stuur('Runtime.enable');
}
const stuur = (method, params = {}) => new Promise(ok => { open.set(++nr, ok); ws.send(JSON.stringify({ id: nr, method, params })); });
const js = async s => { const r = (await Promise.race([slaap(25000).then(() => { throw new Error('app antwoordt niet'); }), stuur('Runtime.evaluate', { expression: `(async()=>{${s}})()`, awaitPromise: true, returnByValue: true })])).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'js'); return r.result.value; };
const tot = async (s, sec) => { for (let i = 0; i < sec * 2; i++) { if (await js(`return !!(${s})`)) return true; await slaap(500); } return false; };
const foto = n => sh(`adb exec-out screencap -p > schermtest/${n}.png`), klik = s => js(`document.querySelector('${s}').click()`), naar = h => js(`location.hash='${h}'`);
await verbind();
try {
  zeg('WebView ' + (await js('return navigator.userAgent')).match(/Chrome\/[\d.]+/)[0]);
  zeg('Partijen van KoenGoed: ' + (await tot("document.querySelector('.rij')", 60) ? await js("return (await (await import('/js/db.js')).alles('partijen')).length") : 'geen, melding: ' + await js("return document.querySelector('#app').innerText.slice(0,200)")), await js("return !!document.querySelector('.rij')"));
  // verder met een openbaar account
  await naar('#/instellingen'); await slaap(800); await js("document.querySelector('#nm').value='erik'"); await klik('[data-doe=naam]');
  const ok = await tot("document.querySelector('.rij')", 90); zeg('Partijen testaccount: ' + await js("return (await (await import('/js/db.js')).alles('partijen')).length"), ok); await slaap(4000); foto('1-partijen');
  const t = Date.now(); await js("const {alles}=await import('/js/db.js');const p=(await alles('partijen')).sort((a,b)=>b.pgn.length-a.pgn.length);location.hash='#/partij/'+encodeURIComponent(p[Math.floor(p.length/2)].id)");
  zeg(`Review klaar in ${await tot("document.querySelector('.seg')", 300) ? Math.round((Date.now() - t) / 1000) + ' s' : 'NIET: ' + await js("return document.querySelector('#app').innerText.slice(0,200)")}`, await js("return !!document.querySelector('.seg')")); await slaap(500); foto('2-overzicht');
  await klik('[data-w=zetten]'); await klik('[data-doe=volgfout]'); await slaap(700); foto('3-zet');
  await js("(document.querySelector('[data-doe=spel]')).click()"); const s = await tot("/Jij bent aan zet/.test(document.querySelector('#st')?.innerText)", 40); zeg('Uitspelen werkt', s);
  await js("document.querySelector('[data-doe=nivo][data-w=\"0\"]').click()"); await slaap(1500);
  // tik een zet op het bord: zoek een eigen stuk met zetten
  for (let i = 0; i < 40 && !(await js("return !!document.querySelector('#uit .uitkop')")); i++) {
    const v = await js(`const st=[...document.querySelectorAll('cg-board piece')],r=document.querySelector('cg-board').getBoundingClientRect(),e=st[${i}%st.length].getBoundingClientRect(),d=devicePixelRatio;return [(e.left+e.width/2)*d,(e.top+e.height/2)*d]`);
    const boven = await js('return (screen.height-innerHeight)*devicePixelRatio'); const top = Math.min(boven, 63);
    sh(`adb shell input tap ${Math.round(v[0])} ${Math.round(v[1] + top)}`); await slaap(300);
    const w = await js("const e=document.querySelector('cg-board square.move-dest');if(!e)return null;const b=e.getBoundingClientRect(),d=devicePixelRatio;return [(b.left+b.width/2)*d,(b.top+b.height/2)*d]");
    if (w) { sh(`adb shell input tap ${Math.round(w[0])} ${Math.round(w[1] + top)}`); await slaap(1500); }
  }
  const lb = await tot("document.querySelectorAll('#uit .uitkop').length===2", 60); zeg('Uitleg bij zetten: ' + (await js("return [...document.querySelectorAll('#uit .uitkop')].map(e=>e.innerText.replace(/\\s+/g,' ')).join(' | ')")), lb); foto('4-uitspelen');
  sh('adb shell input keyevent 4'); await slaap(1500); zeg('Terugknop: ' + await js("return location.hash.split('/')[1]"), await js("return location.hash.startsWith('#/partij/')"));
  // partij delen vanuit een andere app
  sh(`adb shell "am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1' nl.koen.schaakreview"`);
  const vr = await tot("document.querySelector('[data-doe=kleur]')", 15); if (vr) await klik('[data-doe=kleur][data-w=w]'); zeg('Gedeelde PGN gereviewd', vr && await tot("location.hash.startsWith('#/partij/pgn-')&&document.querySelector('.seg')", 90)); foto('a-gedeeld');
  await naar('#/partijen'); await slaap(1000); await naar('#/toets'); await tot("document.querySelector('[data-doe=start]')", 10); await klik('[data-doe=start]'); await slaap(1500); foto('8-toets'); zeg('Tijdtoets loopt door: ' + await tot("document.querySelector('.groot')", 150), await js("return !!document.querySelector('.groot')")); foto('9-uitslag');
  await naar('#/vastefouten'); zeg('Vaste fouten opent', await tot("document.querySelector('[data-doe=vk]')", 15)); foto('b-vaste-fouten');
  await naar('#/openingen'); zeg('Openingen: ' + await tot("document.querySelector('[data-doe=kies]')", 90), await js("return !!document.querySelector('[data-doe=kies]')")); await klik('[data-doe=kies]'); await tot("document.querySelector('[data-doe=toon]')", 20); foto('5-opening');
  await naar('#/statistieken'); await tot("document.querySelector('.groot')", 30); await slaap(500); foto('6-statistieken');
  await naar('#/oefenen'); await tot("document.querySelector('[data-doe=dag]')", 10); foto('7-oefenen');
  // reviews op de achtergrond: app uit beeld, scherm uit, app weggeveegd
  const aantalR = () => js("return (await (await import('/js/db.js')).alles('reviews')).length").catch(e => e.message), voortgang = () => (sh('adb shell dumpsys notification --noredact').match(/android\.text=String \((Partij [^)]*)\)/) || [])[1], dienst = () => /ReviewService/.test(sh('adb shell dumpsys activity services nl.koen.schaakreview'));
  sh('adb shell pm grant nl.koen.schaakreview android.permission.POST_NOTIFICATIONS');
  await js("localStorage.setItem('nodes','60000')"); await naar('#/vastefouten'); await tot("document.querySelector('[data-doe=vk][data-w=alle]')", 15); await klik('[data-doe=vk][data-w=alle]'); await slaap(1500);
  const r0 = await aantalR(); await klik('[data-doe=reeks]'); await slaap(6000); foto('c-reeks'); zeg('Dienst loopt: ' + dienst(), dienst());
  sh('adb shell input keyevent 3'); sh('adb shell input keyevent 223'); await slaap(60000); const r1 = await aantalR(), v1 = voortgang(); await slaap(60000); const r2 = await aantalR(), v2 = voortgang();
  sh('adb shell input keyevent 224'); await slaap(500); sh('adb shell wm dismiss-keyguard'); sh('adb shell cmd statusbar expand-notifications'); await slaap(1500); foto('d-melding'); sh('adb shell cmd statusbar collapse');
  zeg(`Achtergrond, scherm uit: ${r0} -> ${r1} na 1 min -> ${r2} na 2 min; melding: ${v1} | ${v2}`, r1 > r0 && r2 > r1);
  // wegvegen: pauzeren met melding, en verder bij openen (nieuwe WebView, dus opnieuw verbinden)
  const taak = (sh('adb shell am stack list').match(/taskId=(\d+): nl\.koen\.schaakreview/) || [])[1]; gewild = true; sh('adb shell am stack remove ' + taak); await slaap(6000);
  const pauze = /Reviews gepauzeerd/.test(sh('adb shell dumpsys notification --noredact')); zeg(`Wegvegen: dienst ${dienst()}, melding gepauzeerd ${pauze}`, pauze && !dienst());
  sh('adb shell am start -W -n nl.koen.schaakreview/.MainActivity'); await slaap(6000);
  sh('adb forward tcp:9222 localabstract:webview_devtools_remote_' + sh('adb shell pidof nl.koen.schaakreview').trim()); await verbind(); gewild = false;
  const bezig = await js('return reviewsBezig()'), r4 = await aantalR(); await slaap(30000); const r5 = await aantalR(); zeg(`Na openen verder: ${bezig}, ${r4} -> ${r5}`, bezig && r5 > r4); foto('e-terug');
  await js('stopReviews()'); await slaap(4000); zeg('Dienst gestopt: ' + !dienst(), !dienst());
  // melding: toestemming geven, herinnering over 1 à 2 minuten
  sh('adb shell pm grant nl.koen.schaakreview android.permission.POST_NOTIFICATIONS');
  const d = sh('adb shell date +%H:%M -d @$(( $(adb shell date +%s | tr -d "\\r") + 90 ))').trim();
  await js(`Telefoon.herinnering(true,'${d}')`); sh('adb shell input keyevent 3'); let gezien = false;
  zeg('Alarm gepland: ' + /nl\.koen\.schaakreview/.test(sh('adb shell dumpsys alarm')), /nl\.koen\.schaakreview/.test(sh('adb shell dumpsys alarm')));
  for (let i = 0; i < 14 && !gezien; i++) { await slaap(15000); gezien = /pkg=nl\.koen\.schaakreview/.test(sh('adb shell dumpsys notification --noredact')); }
  zeg('Melding verschenen: ' + gezien, gezien);
} catch (e) { zeg('Test gestopt: ' + e.message, false); try { foto('fout'); } catch {} }
process.exit(fouten ? 1 : 0);
