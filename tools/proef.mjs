import { nodePool } from './nodepool.mjs'; import { analyseer } from '../app/src/main/assets/www/js/analyse.js'; import { uitleg } from '../app/src/main/assets/www/js/uitleg.js';
const pool = nodePool(2);
const pgns=[['w',`1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`],
['w',`1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1`],
['b',`1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 h6 5. Nxf7 Qe7 6. Nxh8 d5 7. exd5 Nd4 8. O-O Bg4 9. f3 Bf5 10. c3 Nc2 11. d6 cxd6 12. Bf7+ Kd8 13. Ng6 Qc7 14. Nxf8 Nxa1 15. Qb3 Kc8 16. Be6+ Kb8 17. Bxf5 d5 18. d4 e4 19. Ne6 Qc6 20. Bf4+ 1-0`]];
for(const [wie,p] of pgns){const r=await analyseer(p,pool);console.log('\n##',r.opening,r.nauwkeurig);r.zetten.forEach((z,i)=>{const u=uitleg(r,i,wie);if(z.label!='boek')console.log(`${Math.floor(i/2)+1}${z.kleur} ${z.san} [${z.label}] ${u.tekst.join(' ')}${u.beter?' || '+u.beter.tekst+' ('+u.beter.lijn+') #'+u.thema:''}`)});}
pool.stop();
