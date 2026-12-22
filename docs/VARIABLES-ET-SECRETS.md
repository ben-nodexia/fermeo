# Liste complète des variables et secrets à configurer (sans valeurs)

## A. Frontend (`apps/web-app/.env` — variables publiques uniquement)
- `VITE_API_BASE_URL` : URL de votre Worker API (ex. `https://api.ferm-eo.cv`)
- `VITE_APP_BASE_DOMAIN` : domaine principal (ex. `ferm-eo.cv`)
- `VITE_FIREBASE_API_KEY` : clé Web publique Firebase
- `VITE_FIREBASE_AUTH_DOMAIN` : domaine Auth Firebase
- `VITE_FIREBASE_PROJECT_ID` : identifiant du projet Firebase
- `VITE_FIREBASE_APP_ID` : App ID Web Firebase
- `VITE_ENABLE_FACEBOOK_AUTH` : laisser `false` tant que le portefeuille Meta de Nodexia n'est pas rétabli

## B. Backend Cloudflare Workers (`wrangler secret put` — secrets privés)
- `JWT_SECRET` : chaîne aléatoire 64 caractères minimum (signature des sessions Ferméo)
- `FIREBASE_PROJECT_ID` : identifiant du projet Firebase pour vérifier l'audience/émetteur des jetons JWKS

## C. Bindings Cloudflare (`wrangler.toml`)
- `DB` : identifiant `database_id` de votre base D1 `fermeo-db`
- `STORAGE` : bucket R2 `fermeo-storage`

## D. Signature locale Android (`apps/mobile-capacitor/android/keystore.properties` — hors Git)
- `storeFile` : chemin local vers `fermeo-upload-key.jks`
- `storePassword` : mot de passe du keystore
- `keyAlias` : alias de la clé (ex. `fermeo-upload`)
- `keyPassword` : mot de passe de la clé

## E. Mises à jour auto Tauri (variables locales / GitHub Secrets uniquement)
- `TAURI_SIGNING_PRIVATE_KEY` : clé privée générée par `tauri signer generate`
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` : mot de passe de cette clé
