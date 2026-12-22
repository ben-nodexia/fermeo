# ============================================================================
# Ferméo — Script 03 : Déploiement Firebase Hosting (Landing + Web App)
# ============================================================================
. "$PSScriptRoot\_common.ps1"
$RepoRoot = Resolve-Path "$PSScriptRoot\.."
Set-Location $RepoRoot

Write-Host "`n=== [1/5] Connexion Firebase CLI ===" -ForegroundColor Green
$fbCheck = Invoke-Optional { pnpm dlx firebase-tools@16.0.1 projects:list }
if ($fbCheck.ExitCode -ne 0) {
    Invoke-Step "Connexion à Firebase" { pnpm dlx firebase-tools@16.0.1 login }
}

Write-Host "`n=== [2/5] Vérification / création du 2e site Hosting (ferm-eo-app) ===" -ForegroundColor Green
$siteRes = Invoke-Optional { pnpm dlx firebase-tools@16.0.1 hosting:sites:create ferm-eo-app --project ferm-eo }
if ($siteRes.ExitCode -eq 0) {
    Write-Host "Site ferm-eo-app créé." -ForegroundColor Cyan
} else {
    Write-Host "Site ferm-eo-app déjà existant (OK)." -ForegroundColor Gray
}

Invoke-Step "[3/5] Liaison target landing -> ferm-eo" { pnpm dlx firebase-tools@16.0.1 target:apply hosting landing ferm-eo --project ferm-eo }
Invoke-Step "[3/5] Liaison target app -> ferm-eo-app" { pnpm dlx firebase-tools@16.0.1 target:apply hosting app ferm-eo-app --project ferm-eo }

if (-not (Test-Path "apps\web-app\.env")) { Copy-Item ".env.example" "apps\web-app\.env" }
Invoke-Step "[4/5] Compilation de l'application Web" { pnpm build:web }
Invoke-Step "[5/5] Publication sur Firebase Hosting" { pnpm dlx firebase-tools@16.0.1 deploy --only hosting --project ferm-eo }

Write-Host "`n[SUCCÈS] Sites publiés sur Firebase Hosting !" -ForegroundColor Green
Write-Host "  Landing page : https://ferm-eo.web.app       -> à relier à ferm-eo.cv (DNS only)" -ForegroundColor Cyan
Write-Host "  App Web      : https://ferm-eo-app.web.app   -> à relier à app.ferm-eo.cv (DNS only)" -ForegroundColor Cyan
