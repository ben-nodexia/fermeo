# ============================================================================
# Ferméo — Déploiement Cloud complet en une commande (Setup -> Cloudflare -> Firebase)
# ============================================================================
. "$PSScriptRoot\_common.ps1"

& "$PSScriptRoot\01-setup-et-tests.ps1"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

& "$PSScriptRoot\02-deploy-cloudflare.ps1"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

& "$PSScriptRoot\03-deploy-firebase.ps1"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "`n[SUCCÈS TOTAL] Cloudflare (D1, R2, Workers + Serveur MAJ) et Firebase Hosting sont déployés !" -ForegroundColor Green
