#!/usr/bin/env bash
# Start de app op een nagemaakte telefoon en controleert engine, chess.com, oefenen en meldingen.
set -x
P=nl.koen.schaakreview; mkdir -p schermtest
adb shell wm size 1080x2340; adb shell wm density 420
adb install app/build/outputs/apk/debug/app-debug.apk || { echo "::error::Installeren mislukt"; exit 1; }
adb logcat -c
adb shell am start -W -n $P/.MainActivity; sleep 8
adb forward tcp:9222 localabstract:webview_devtools_remote_$(adb shell pidof $P | tr -d '\r')
timeout 1200 node ci/test-app.mjs; UIT=$?
adb logcat -d -b crash | grep -m5 -E "FATAL|Exception|$P" | while read -r r; do echo "::error::crash $r"; done
exit $UIT
