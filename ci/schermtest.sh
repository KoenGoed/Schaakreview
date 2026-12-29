#!/usr/bin/env bash
# Start de app op een nagemaakte telefoon en maakt schermfoto's. Zo weten we dat engine en chess.com werken.
set -x
P=nl.koen.schaakreview; O=schermtest; mkdir -p $O
shot() { adb exec-out screencap -p > "$O/$1.png"; }
adb shell wm size 1080x2340; adb shell wm density 420
adb install app/build/outputs/apk/debug/app-debug.apk
adb logcat -c
adb shell am start -W -n $P/.MainActivity; sleep 30; shot 1-partijen
adb shell input tap 540 800; sleep 90; shot 2-review
adb shell input tap 780 300; sleep 3; adb shell input tap 540 2200; sleep 3; shot 3-zet
adb shell input keyevent 4; sleep 3; shot 4-terug
adb shell input tap 540 2200; sleep 3; shot 5-oefenen
adb logcat -d -b crash > $O/crash.txt; adb logcat -d | grep -E "chromium|AndroidRuntime|$P" | tail -150 > $O/log.txt
exit 0
