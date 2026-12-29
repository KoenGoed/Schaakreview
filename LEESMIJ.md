# Schaakreview

Android-app die je chess.com-partijen ophaalt, met Stockfish beoordeelt en van je fouten oefeningen maakt.

- Elke wijziging op `main` laat GitHub een nieuwe versie bouwen. De app meldt die zelf bij het openen. De repository moet daarvoor op **Public** staan.
- De schermen staan in `app/src/main/assets/www`, de Android-schil in `MainActivity.kt`.
- Testen: `node --test tools/app.test.mjs`. Nieuwe oefeningen maken: `node tools/maak-oefeningen.mjs uit.json 123 15` (bestand, startgetal, minuten).

Licentie: GPL-3.0 (zie LICENSE). Bevat [Stockfish.js 19.0.2](https://github.com/nmrugg/stockfish.js) en [Chessground](https://github.com/lichess-org/chessground) (GPL-3.0), [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause) en openingsnamen uit [chess-openings](https://www.npmjs.com/package/chess-openings) (WTFPL). Niet verbonden aan chess.com.
