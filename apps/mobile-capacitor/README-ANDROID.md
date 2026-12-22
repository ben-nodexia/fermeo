# Compilation Android (APK et AAB) sur PC Windows avec pnpm + Android Studio

Outils vérifiés :
- **Android Studio** : Rabbit 3 (`2026.2.3 Patch 1`) + SDK Android à jour
- **Capacitor** : `9.2.0` · **Node.js** : `v22+` (validé en `v26.15.0`) · **pnpm** : `12.30.1`
- **Note `appId`** : l'identifiant Android reste `cv.fermeo.app` car les identifiants de paquets Java/Android interdisent les tirets (`-`). Le domaine web et API est bien `ferm-eo.cv`.

## 1. Créer votre clé de signature locale (une seule fois)
```powershell
cd apps\mobile-capacitor
keytool -genkeypair -v -keystore fermeo-upload-key.jks -keyalg RSA -keysize 2048 -validity 10000 -alias fermeo-upload
```

## 2. Générer le projet Android et synchroniser
```powershell
cd ..\..
pnpm sync:android
cd apps\mobile-capacitor
pnpm exec cap add android
pnpm exec cap sync android
```

## 3. Configurer la signature locale
Copiez `android-signing-template\keystore.properties.example` vers `android\keystore.properties` (ignoré par Git) et renseignez vos mots de passe.

## 4. Compiler l'APK et l'AAB
```powershell
cd android
.\gradlew.bat assembleRelease
.\gradlew.bat bundleRelease
```
- **APK installable :** `android\app\build\outputs\apk\release\app-release.apk`
- **AAB Google Play :** `android\app\build\outputs\bundle\release\app-release.aab`
