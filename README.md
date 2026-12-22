# Ferméo v1 — Logiciel de gestion agricole (`ferm-eo.cv`)

Monorepo **100 % `pnpm`** avec **scripts PowerShell automatisés** pour déployer Cloudflare, Firebase Hosting, et compiler les vraies applications Windows (Tauri v2) et Android (Capacitor 9 avec connexion Google native DANS l'application).

## Ordre d'exécution sur Windows PowerShell
1. `.\scripts\01-setup-et-tests.ps1` — installe tout avec `pnpm`, crée `.env` et lance les 9 tests Vitest.
2. `.\scripts\02-deploy-cloudflare.ps1` — crée D1 + R2, patche `wrangler.toml`, injecte les secrets (`JWT_SECRET`, `FIREBASE_PROJECT_ID`) et déploie les 2 Workers.
3. `.\scripts\03-deploy-firebase.ps1` — crée/lie les 2 sites Hosting (`ferm-eo` + `ferm-eo-app`) et publie la landing page + l'application web.
4. `.\scripts\04-build-windows.ps1` — compile l'installateur Windows `.exe` (sans droits admin).
5. `.\scripts\05-build-android.ps1` — génère votre clé locale + SHA-1, synchronise `google-services.json`, et compile `app-release.apk` + `app-release.aab`.
