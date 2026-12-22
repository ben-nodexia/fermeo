# ============================================================================
# Ferméo — Script 04 : Compilation Windows (.exe NSIS sans droits admin)
# ============================================================================
. "$PSScriptRoot\_common.ps1"
$RepoRoot = Resolve-Path "$PSScriptRoot\.."
Set-Location $RepoRoot

if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
    Write-Host "[ERREUR] Rust (cargo) n'est pas installé sur ce PC." -ForegroundColor Red
    Write-Host "Installez-le sur https://rustup.rs/ puis relancez ce script." -ForegroundColor Yellow
    exit 1
}

if (-not (Test-Path "apps\web-app\.env")) { Copy-Item ".env.example" "apps\web-app\.env" }
Invoke-Step "Compilation Core + Web + Windows Tauri v2" { pnpm build:windows }

$bundleDir = Join-Path $RepoRoot "apps\desktop-tauri\src-tauri\target\release\bundle\nsis"
Write-Host "`n[SUCCÈS] Installateur Windows généré :" -ForegroundColor Green
Get-ChildItem $bundleDir -Filter "*.exe" | ForEach-Object { Write-Host "  -> $($_.FullName)" -ForegroundColor Cyan }
Write-Host "`nPour publier cette version à distance via Cloudflare R2 : .\scripts\06-publier-mise-a-jour.ps1 -Version 1.0.1 -Notes '...'" -ForegroundColor Yellow
