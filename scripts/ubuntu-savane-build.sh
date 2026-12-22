#!/usr/bin/env bash
# ============================================================================
# Ferméo v8.2 (v1.3.2 / code 7) — Build & Déploiement complet sur 'savane'
# - Synchronisation bidirectionnelle temps réel (Android, Windows, Web)
# - Vraies notifications système (@capacitor/local-notifications + POST_NOTIFICATIONS)
# - Widget écran d'accueil Android natif (FermeoWidgetProvider + FermeoWidgetPlugin)
# - Suppression autonome de compte/ferme + politique confidentialité complète
# ============================================================================
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive
export NEEDRESTART_MODE=a

VERSION="1.3.2"
VERSION_CODE="7"
NOTES="Ferméo v1.3.2 — Synchronisation temps réel multi-appareils, vraies notifications système, widget écran d'accueil Android & bureau Windows, et suppression autonome de compte."
SKIP_CLOUD=false
SKIP_ANDROID=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --version) VERSION="$2"; shift 2 ;;
    --version-code) VERSION_CODE="$2"; shift 2 ;;
    --notes) NOTES="$2"; shift 2 ;;
    --skip-cloud) SKIP_CLOUD=true; shift ;;
    --skip-android) SKIP_ANDROID=true; shift ;;
    *) echo "Option inconnue : $1"; exit 1 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

if [ -d "$HOME/node24/bin" ]; then export PATH="$HOME/node24/bin:$PATH"; fi
if [ -d "$HOME/android-sdk" ]; then
  export ANDROID_HOME="$HOME/android-sdk"
  export ANDROID_SDK_ROOT="$HOME/android-sdk"
  export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"
fi

echo ""
echo "=== [1/9] Vérification outils & application du patch v8.2 ==="
df -h /
echo "Node : $(node -v) | pnpm : $(pnpm -v) | Version cible : v${VERSION} (code ${VERSION_CODE})"
if [ -f "$REPO_ROOT/scripts/apply-v8.2-upgrade.cjs" ]; then
  node "$REPO_ROOT/scripts/apply-v8.2-upgrade.cjs"
fi

echo ""
echo "=== [2/9] Vérification vidéo démo H.264 ==="
DEMO_MP4="$REPO_ROOT/apps/landing/assets/fermeo-demo.mp4"
if [ -f "$DEMO_MP4" ] && command -v ffmpeg >/dev/null 2>&1; then
  echo "[OK] Vidéo démo présente ($(du -h "$DEMO_MP4" | cut -f1))."
fi

echo ""
echo "=== [3/9] Synchronisation VITE_APP_VERSION=${VERSION}, pnpm install, tests & build Web ==="
cp -f .env.example apps/web-app/.env
sed -i "s/^VITE_APP_VERSION=.*/VITE_APP_VERSION=${VERSION}/" apps/web-app/.env
grep "^VITE_APP_VERSION=" apps/web-app/.env

pnpm install
pnpm test
pnpm build:core
pnpm build:web

if [ "$SKIP_CLOUD" = false ]; then
  if [ -f "$HOME/.config/.wrangler/config/default.toml" ]; then
    echo ""
    echo "=== [4/9] Déploiement Cloudflare D1 + fermeo-api + fermeo-subdomain-router ==="
    cd "$REPO_ROOT/apps/api-worker"
    yes | pnpm exec wrangler d1 migrations apply fermeo-db --remote || pnpm exec wrangler d1 migrations apply fermeo-db --remote
    pnpm exec wrangler deploy
    cd "$REPO_ROOT/apps/subdomain-router"
    pnpm exec wrangler deploy
  fi

  echo ""
  echo "=== [5/9] Déploiement Firebase Hosting (Site + App Web v${VERSION}) ==="
  cd "$REPO_ROOT"
  pnpm dlx firebase-tools@16.0.1 target:apply hosting landing ferm-eo --project ferm-eo
  pnpm dlx firebase-tools@16.0.1 target:apply hosting app ferm-eo-app --project ferm-eo
  pnpm dlx firebase-tools@16.0.1 deploy --only hosting --project ferm-eo
fi

if [ "$SKIP_ANDROID" = false ]; then
  echo ""
  echo "=== [6/9] Préparation Capacitor Android (Google Auth + Notifications + Widget + v${VERSION} code ${VERSION_CODE}) ==="
  CAP_DIR="$REPO_ROOT/apps/mobile-capacitor"
  cd "$CAP_DIR"

  [ -f "google-services.json" ] || { echo "[ERREUR] google-services.json manquant !"; exit 1; }
  [ -f "fermeo-upload-key.jks" ] || { echo "[ERREUR] fermeo-upload-key.jks manquant !"; exit 1; }

  if [ ! -d "android" ]; then pnpm exec cap add android; fi
  cp -f google-services.json android/app/google-services.json

  if ! grep -q "rgcfaIncludeGoogle" android/variables.gradle; then
    node << 'NODE_EOF'
const fs = require('fs');
const p = 'android/variables.gradle';
let t = fs.readFileSync(p, 'utf8');
const inject = `ext {
    rgcfaIncludeGoogle = true
    androidxCredentialsVersion = '1.3.0'
    androidxCredentialsPlayServicesAuthVersion = '1.3.0'`;
t = t.replace(/ext\s*\{/, inject);
fs.writeFileSync(p, t, 'utf8');
NODE_EOF
  fi

  if [ -d "android-icons" ]; then
    cp -rf android-icons/* android/app/src/main/res/
    rm -f android/app/src/main/res/drawable-v24/ic_launcher_foreground.xml android/app/src/main/res/drawable/ic_launcher_foreground.xml 2>/dev/null || true
  fi

  pnpm exec cap sync android

  # Injecter les fichiers natifs du Widget écran d'accueil Android + MainActivity + Manifest
  if [ -d "android-widget" ]; then
    mkdir -p android/app/src/main/java/cv/fermeo/app
    cp -rf android-widget/java/* android/app/src/main/java/
    cp -rf android-widget/res/* android/app/src/main/res/

    cat > android/app/src/main/java/cv/fermeo/app/MainActivity.java << 'JAVA_EOF'
package cv.fermeo.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FermeoWidgetPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
JAVA_EOF
  fi

  node << 'NODE_EOF'
const fs = require('fs');
const mp = 'android/app/src/main/AndroidManifest.xml';
let xml = fs.readFileSync(mp, 'utf8');

if (!xml.includes('android.permission.POST_NOTIFICATIONS')) {
  xml = xml.replace(
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />'
  );
}

if (!xml.includes('FermeoWidgetProvider')) {
  const receiverXml = `
        <receiver
            android:name=".FermeoWidgetProvider"
            android:exported="true"
            android:label="Ferméo — Résumé de ferme">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/fermeo_widget_info" />
        </receiver>
    </application>`;
  xml = xml.replace('</application>', receiverXml);
}
fs.writeFileSync(mp, xml, 'utf8');
NODE_EOF

  if ! grep -q "foojay-resolver-convention" android/settings.gradle; then
    {
      printf "plugins {\n    id 'org.gradle.toolchains.foojay-resolver-convention' version '1.0.0'\n}\n\n"
      cat android/settings.gradle
    } > /tmp/settings.gradle.new
    mv /tmp/settings.gradle.new android/settings.gradle
  fi

  if [ -f "keystore.properties" ]; then tr -d '\r' < keystore.properties > android/keystore.properties; fi
  [ -f "android/keystore.properties" ] || { echo "[ERREUR] keystore.properties manquant !"; exit 1; }

  APP_VER="$VERSION" APP_CODE="$VERSION_CODE" node << 'NODE_EOF'
const fs = require('fs');
const p = 'android/app/build.gradle';
let t = fs.readFileSync(p, 'utf8');
t = t.replace(/versionCode\s+\d+/, `versionCode ${process.env.APP_CODE}`);
t = t.replace(/versionName\s+"[^"]+"/, `versionName "${process.env.APP_VER}"`);
if (!t.includes('keystore.properties')) {
  const block = `    def keystorePropertiesFile = rootProject.file("keystore.properties")
    def keystoreProperties = new Properties()
    if (keystorePropertiesFile.exists()) {
        keystoreProperties.load(new FileInputStream(keystorePropertiesFile))
    }
    signingConfigs {
        release {
            if (keystorePropertiesFile.exists()) {
                storeFile file(keystoreProperties["storeFile"])
                storePassword keystoreProperties["storePassword"]
                keyAlias keystoreProperties["keyAlias"]
                keyPassword keystoreProperties["keyPassword"]
            }
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.release`;
  t = t.replace(/buildTypes\s*\{\s*release\s*\{/, block);
}
fs.writeFileSync(p, t, 'utf8');
NODE_EOF

  echo ""
  echo "=== [7/9] Compilation APK + AAB signés v${VERSION} ==="
  cd "$CAP_DIR/android"
  chmod +x gradlew
  export GRADLE_OPTS="-Xmx6g -Dorg.gradle.daemon=false"
  ./gradlew assembleRelease bundleRelease

  APK_OUT="$CAP_DIR/android/app/build/outputs/apk/release/app-release.apk"
  AAB_OUT="$CAP_DIR/android/app/build/outputs/bundle/release/app-release.aab"
  echo "[OK] APK : $APK_OUT ($(du -h "$APK_OUT" | cut -f1))"
  echo "[OK] AAB : $AAB_OUT ($(du -h "$AAB_OUT" | cut -f1))"

  if [ "$SKIP_CLOUD" = false ] && [ -f "$HOME/.config/.wrangler/config/default.toml" ]; then
    echo ""
    echo "=== [8/9] Publication de l'APK v${VERSION} sur Cloudflare R2 ==="
    cd "$REPO_ROOT/apps/api-worker"
    APK_NAME="fermeo-v${VERSION}.apk"
    SHA256=$(sha256sum "$APK_OUT" | awk '{print $1}')
    PUB_DATE=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
    pnpm exec wrangler r2 object put "fermeo-storage/updates/android/${APK_NAME}" --file "$APK_OUT" --content-type "application/vnd.android.package-archive" --remote
    printf '{"version":"%s","notes":"%s","pub_date":"%s","downloadUrl":"https://api.ferm-eo.cv/updates/android/%s","sha256":"%s","mandatory":false}\n' "$VERSION" "$NOTES" "$PUB_DATE" "$APK_NAME" "$SHA256" > /tmp/fermeo-android-latest.json
    pnpm exec wrangler r2 object put "fermeo-storage/updates/android/latest.json" --file /tmp/fermeo-android-latest.json --content-type "application/json" --remote
    rm -f /tmp/fermeo-android-latest.json
    echo "[OK] APK v${VERSION} publié sur Cloudflare R2 !"
  fi
fi

echo ""
echo "=== [9/9] SUCCÈS TOTAL FERMÉO v8.2 (v${VERSION}) ==="
echo "  Site    : https://ferm-eo.cv"
echo "  App Web : https://app.ferm-eo.cv"
echo "  APK     : $REPO_ROOT/apps/mobile-capacitor/android/app/build/outputs/apk/release/app-release.apk"
echo "  AAB     : $REPO_ROOT/apps/mobile-capacitor/android/app/build/outputs/bundle/release/app-release.aab"
