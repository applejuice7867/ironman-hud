#!/usr/bin/env bash
set -euo pipefail

# Builds a signed, zipaligned Android APK using only the official Android SDK toolchain
# (aapt2, javac, d8, zipalign, apksigner) — zero Maven/Gradle network downloads required.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
ANDROID_HOME="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="${BUILD_TOOLS:-$ANDROID_HOME/build-tools/35.0.0}"
PLATFORM_JAR="$ANDROID_HOME/platforms/android-35/android.jar"

APP_MAIN="$SCRIPT_DIR/app/src/main"
OUT_DIR="$SCRIPT_DIR/build/apk"
GEN_DIR="$OUT_DIR/gen"
RES_DIR="$OUT_DIR/res_compiled"
OBJ_DIR="$OUT_DIR/classes"
DEX_DIR="$OUT_DIR/dex"
APK_UNALIGNED="$OUT_DIR/aether-hud-unaligned.apk"
APK_ALIGNED="$OUT_DIR/aether-hud-aligned.apk"
APK_SIGNED="${1:-$OUT_DIR/aether-hud-v1.0.2.apk}"

# Keystore (defaults to ~/.android/aether-hud-release.jks so private keys stay outside git)
KEYSTORE_PATH="${KEYSTORE_PATH:-$HOME/.android/aether-hud-release.jks}"
KEY_ALIAS="${KEY_ALIAS:-aetherhud}"
KEY_PASS="${KEY_PASS:-aetherhud2026}"

echo "[1/7] Re-bundling offline HUD overlay into Android assets..."
node "$ROOT_DIR/scripts/bundle-single-html.mjs"

rm -rf "$OUT_DIR"
mkdir -p "$GEN_DIR" "$RES_DIR" "$OBJ_DIR" "$DEX_DIR" "$(dirname "$APK_SIGNED")"

echo "[2/7] Compiling Android resources with aapt2..."
"$BUILD_TOOLS/aapt2" compile --dir "$APP_MAIN/res" -o "$RES_DIR/resources.zip"

echo "[3/7] Linking resources, manifest, and assets..."
"$BUILD_TOOLS/aapt2" link \
  -I "$PLATFORM_JAR" \
  --manifest "$APP_MAIN/AndroidManifest.xml" \
  -A "$APP_MAIN/assets" \
  --java "$GEN_DIR" \
  --min-sdk-version 29 \
  --target-sdk-version 35 \
  --version-code 3 \
  --version-name "1.0.2" \
  -o "$APK_UNALIGNED" \
  "$RES_DIR/resources.zip"

echo "[4/7] Compiling Java sources (JDK 17 bytecode)..."
mapfile -t JAVA_FILES < <(find "$APP_MAIN/java" "$GEN_DIR" -name '*.java')
javac --release 17 \
  -classpath "$PLATFORM_JAR" \
  -d "$OBJ_DIR" \
  "${JAVA_FILES[@]}"

echo "[5/7] Converting bytecode to DEX with d8..."
mapfile -t CLASS_FILES < <(find "$OBJ_DIR" -name '*.class')
"$BUILD_TOOLS/d8" \
  --release \
  --min-api 29 \
  --lib "$PLATFORM_JAR" \
  --output "$DEX_DIR" \
  "${CLASS_FILES[@]}"

echo "[6/7] Packaging classes.dex and aligning APK..."
python3 - "$APK_UNALIGNED" "$DEX_DIR/classes.dex" <<'PY'
import sys, zipfile
apk_path, dex_path = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(apk_path, 'a', compression=zipfile.ZIP_DEFLATED) as zf:
    zf.write(dex_path, 'classes.dex')
PY

"$BUILD_TOOLS/zipalign" -f -p 4 "$APK_UNALIGNED" "$APK_ALIGNED"

echo "[7/7] Signing APK with apksigner (v1 + v2 + v3)..."
if [[ ! -f "$KEYSTORE_PATH" ]]; then
  mkdir -p "$(dirname "$KEYSTORE_PATH")"
  keytool -genkeypair -noprompt \
    -keystore "$KEYSTORE_PATH" \
    -storetype PKCS12 \
    -storepass "$KEY_PASS" \
    -keypass "$KEY_PASS" \
    -alias "$KEY_ALIAS" \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -dname "CN=AETHER HUD, OU=VR Optics, O=AETHER HUD, L=OpenSource, ST=CA, C=US"
fi

"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE_PATH" \
  --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$KEY_PASS" \
  --key-pass "pass:$KEY_PASS" \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --out "$APK_SIGNED" \
  "$APK_ALIGNED"

echo "Built signed APK: $APK_SIGNED ($(du -h "$APK_SIGNED" | cut -f1))"
