# Guide des scripts automatisés (`ferm-eo.cv`)

Depuis PowerShell dans `C:\Users\User\fermeo` :
```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass

# 0. Vérifier votre dossier (dont google-services.json)
.\scripts\00-verifier-projet.ps1

# 1. Tout installer + tester + déployer Cloudflare + Firebase Hosting
.\scripts\00-TOUT-DEPLOYER-CLOUD.ps1

# 2. Compiler vos applications locales
.\scripts\04-build-windows.ps1
.\scripts\05-build-android.ps1

# 3. Publier une mise à jour à distance (Windows + Android APK via Cloudflare R2)
.\scripts\06-publier-mise-a-jour.ps1 -Version "1.0.1" -Notes "Améliorations"
```
