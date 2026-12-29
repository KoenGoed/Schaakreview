import { spawn } from 'node:child_process';
import { Pool } from '../app/src/main/assets/www/js/engine.js';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// Buiten de www-map zetten: daar geldt "type":"module" en dit is een CommonJS-script.
const map = mkdtempSync(join(tmpdir(), 'sf-')), lib = new URL('../app/src/main/assets/www/lib/', import.meta.url);
for (const x of ['js', 'wasm']) copyFileSync(new URL('stockfish-19-lite-single.' + x, lib), join(map, 'sf.' + x));
const ENGINE = join(map, 'sf.js');
export function nodePool(n = 1) {
  return new Pool(ontvang => {
    const q = spawn(process.execPath, [ENGINE], { stdio: ['pipe', 'pipe', 'ignore'] });
    let rest = ''; q.stdout.on('data', d => { const a = (rest + d).split('\n'); rest = a.pop(); if (a.length) ontvang(a.join('\n')); });
    return { stuur: x => q.stdin.write(x + '\n'), stop: () => q.kill() };
  }, n);
}
