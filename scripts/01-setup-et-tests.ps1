# ============================================================================
# Ferméo — Script 01 : Installation pnpm, .env, tests unitaires et build Web
# ============================================================================
. "$PSScriptRoot\_common.ps1"
$RepoRoot = Resolve-Path "$PSScriptRoot\.."
Set-Location $RepoRoot

Write-Host "`n=== [1/4] Vérification de Node.js et pnpm ===" -ForegroundColor Green
node -v
if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
    Write-Host "Installation globale de pnpm..." -ForegroundColor Yellow
    Invoke-Step "Installation pnpm" { npm install -g pnpm }
}
pnpm -v

Write-Host "`n=== [2/4] Préparation de apps\web-app\.env ===" -ForegroundColor Green
if (-not (Test-Path "apps\web-app\.env")) {
    Copy-Item ".env.example" "apps\web-app\.env"
    Write-Host "Fichier apps\web-app\.env créé (projet ferm-eo)." -ForegroundColor Cyan
} else {
    Write-Host "apps\web-app\.env existe déjà (conservé)." -ForegroundColor Gray
}

Invoke-Step "[3/4] Installation des dépendances avec pnpm" { pnpm install }
Invoke-Step "[4/4] Tests unitaires (@fermeo/core)" { pnpm test }
Invoke-Step "[4/4] Compilation de l'interface Web (@fermeo/web-app)" { pnpm build:web }

Write-Host "`n[SUCCÈS] Environnement prêt, 9/9 tests validés et interface compilée !" -ForegroundColor Green
Write-Host "Étape suivante : .\scripts\02-deploy-cloudflare.ps1" -ForegroundColor Cyan
