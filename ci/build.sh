#!/usr/bin/env bash
# Wordt door GitHub uitgevoerd: bouwt de app en zet hem klaar als update.
set -uo pipefail
cd "$(dirname "$0")/.."
if ! gradle assembleDebug --no-daemon 2>&1 | tee build.log; then
  # Fouten als aantekeningen tonen, zodat ze in GitHub leesbaar zijn
  grep -E "^e: |error:|What went wrong" -A4 build.log | head -n 60 | while IFS= read -r line; do echo "::error::${line//%/%25}"; done
  exit 1
fi
set -e
[ "${1:-}" = "alleen-bouwen" ] && exit 0
cp app/build/outputs/apk/debug/app-debug.apk Schaakreview.apk
gh release create "v${GITHUB_RUN_NUMBER}" Schaakreview.apk --title "Schaakreview 1.${GITHUB_RUN_NUMBER}" --notes "$(cat WIJZIGINGEN.txt)"
