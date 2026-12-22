# ============================================================================
# Ferméo — Script 00 : Vérification complète du dossier et de google-services.json
# ============================================================================
. "$PSScriptRoot\_common.ps1"
$RepoRoot = Resolve-Path "$PSScriptRoot\.."
Set-Location $RepoRoot

Write-Host "`n=== Vérification de votre environnement Ferméo ===" -ForegroundColor Cyan

# 1. Node & pnpm
Write-Host ("  Node.js : " + (node -v)) -ForegroundColor White
Write-Host ("  pnpm    : " + (pnpm -v)) -ForegroundColor White

# 2. .env frontend
$envFile = Join-Path $RepoRoot "apps\web-app\.env"
if (Test-Path $envFile) {
    Write-Host "  [OK] apps\web-app\.env présent" -ForegroundColor Green
} else {
    Write-Host "  [INFO] apps\web-app\.env sera créé automatiquement par 01-setup-et-tests.ps1" -ForegroundColor Yellow
}

# 3. Vérification de google-services.json (Android Firebase)
$gsPaths = @(
    (Join-Path $RepoRoot "apps\mobile-capacitor\google-services.json"),
    (Join-Path $RepoRoot "apps\mobile-capacitor\android\app\google-services.json")
)
$foundGs = $gsPaths | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($foundGs) {
    try {
        $gs = Get-Content $foundGs -Raw | ConvertFrom-Json
        $projId = $gs.project_info.project_id
        $pkgs = @($gs.client | ForEach-Object { $_.client_info.android_client_info.package_name })
        Write-Host "  [OK] google-services.json trouvé : $foundGs" -ForegroundColor Green
        Write-Host "       Projet Firebase : $projId | Package(s) : $($pkgs -join ', ')" -ForegroundColor Cyan
        if ($projId -ne "ferm-eo") {
            Write-Host "  [ATTENTION] Le project_id ($projId) diffère de 'ferm-eo' !" -ForegroundColor Yellow
        }
        if ($pkgs -notcontains "cv.fermeo.app") {
            Write-Host "  [ATTENTION] Le package 'cv.fermeo.app' n'est pas listé dans google-services.json !" -ForegroundColor Red
        }
    } catch {
        Write-Host "  [ERREUR] google-services.json n'est pas un JSON valide !" -ForegroundColor Red
    }
} else {
    Write-Host "  [MANQUANT] google-services.json introuvable dans apps\mobile-capacitor\" -ForegroundColor Yellow
}

# 4. SDK Android & Rust
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA "Android\Sdk" }
if (Test-Path $sdk) { Write-Host "  [OK] Android SDK détecté : $sdk" -ForegroundColor Green }
else { Write-Host "  [INFO] Android SDK non détecté (vérifiez Android Studio)" -ForegroundColor Yellow }

if (Get-Command cargo -ErrorAction SilentlyContinue) { Write-Host "  [OK] Rust / Cargo détecté" -ForegroundColor Green }
else { Write-Host "  [INFO] Rust non installé (requis uniquement pour 04-build-windows.ps1)" -ForegroundColor Yellow }

Write-Host ""
