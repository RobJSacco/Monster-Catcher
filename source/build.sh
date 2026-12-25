#!/bin/bash
set -e
cd "$(dirname "$0")"
AJ=/usr/lib/android-sdk/platforms/android-23/android.jar
rm -rf build assets && mkdir -p build/gen build/obj assets
python3 -I tools/build_data.py .
python3 -I tools/uicheck.py . || { echo '*** BUILD FAILED: UI rule check ***' >&2; exit 1; }
# map entry/exit QA: every warp/edge/spawn walkable + reachable, real-engine walk. Fails the build on any error.
if [ "${SKIP_MAPTEST:-0}" != 1 ]; then
  NODE_PATH="${NODE_PATH:-/opt/node-tools/node_modules}" node tools/maptest.js web || { echo '*** BUILD FAILED: map test errors (see build/maptest-report.txt) ***' >&2; exit 1; }
  NODE_PATH="${NODE_PATH:-/opt/node-tools/node_modules}" node tools/shoptest.js web || { echo '*** BUILD FAILED: shop/menu test ***' >&2; exit 1; }
  NODE_PATH="${NODE_PATH:-/opt/node-tools/node_modules}" node tools/worldtest.js web || { echo '*** BUILD FAILED: overworld test ***' >&2; exit 1; }
  NODE_PATH="${NODE_PATH:-/opt/node-tools/node_modules}" node tools/mechtest.js web ../battle-sim/web/odds.js || { echo '*** BUILD FAILED: battle mechanics test ***' >&2; exit 1; }   # v0.43
  NODE_PATH="${NODE_PATH:-/opt/node-tools/node_modules}" node tools/savetest.js web || { echo '*** BUILD FAILED: save compatibility test ***' >&2; exit 1; }
  NODE_PATH="${NODE_PATH:-/opt/node-tools/node_modules}" node tools/talktest.js web || { echo '*** BUILD FAILED: talk/quest test ***' >&2; exit 1; }
  NODE_PATH="${NODE_PATH:-/opt/node-tools/node_modules}" node tools/texttest.js web || { echo '*** BUILD FAILED: text layout test ***' >&2; exit 1; }
  NODE_PATH="${NODE_PATH:-/opt/node-tools/node_modules}" node tools/teamtest.js web || { echo '*** BUILD FAILED: team test ***' >&2; exit 1; }
fi
cp web/index.html web/game.js web/monsters.js web/data.js web/assets.js web/CREDITS.txt assets/
aapt package -f -m -0 arsc -M AndroidManifest.xml -S res -A assets -I $AJ -J build/gen -F build/unsigned.apk
javac -nowarn -source 8 -target 8 -bootclasspath $AJ -classpath $AJ -d build/obj $(find src build/gen -name '*.java') 2>&1 | grep -v -E 'warning|^Note' || true
dalvik-exchange --dex --output=build/classes.dex build/obj
(cd build && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f 4 build/unsigned.apk build/aligned.apk
[ -f debug.keystore ] || keytool -genkeypair -keystore debug.keystore -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US" 2>/dev/null
apksigner sign --ks debug.keystore --ks-pass pass:android --key-pass pass:android --out build/MonsterCatcher.apk build/aligned.apk
apksigner verify --verbose build/MonsterCatcher.apk | head -5
# Ship: copy to apk/game/ (Rob: APKs organized in folders)
VER=$(grep -o 'versionName="[^"]*"' AndroidManifest.xml | cut -d'"' -f2)
mkdir -p ../apk/game && cp build/MonsterCatcher.apk ../apk/game/MonsterCatcher-v$VER.apk && echo "-> apk/game/MonsterCatcher-v$VER.apk"
