# ============================================================================
# Ferméo — Script 07 : Envoi du projet et de vos clés locales vers le serveur 'savane'
# Utilise votre alias SSH 'savane' déjà configuré sur ce PC Windows.
# ============================================================================
. "$PSScriptRoot\_common.ps1"
$RepoRoot = Resolve-Path "$PSScriptRoot\.."
$CapDir = Join-Path $RepoRoot "apps\mobile-capacitor"
$ZipPath = Join-Path (Split-Path $RepoRoot -Parent) "fermeo-v5-pro.zip"

if (-not (Test-Path $ZipPath)) {
    Write-Host "[ERREUR] $ZipPath introuvable. Placez fermeo-v5-pro.zip dans C:\Users\User\." -ForegroundColor Red
    exit 1
}

Invoke-Step "[1/3] Création du dossier ~/projets/fermeo-deploy sur savane" {
    ssh -o ServerAliveInterval=30 savane "mkdir -p ~/projets/fermeo-deploy"
}

Invoke-Step "[2/3] Envoi de fermeo-v5-pro.zip vers savane" {
    scp -o ServerAliveInterval=30 "$ZipPath" savane:~/projets/fermeo-deploy/
}

Write-Host "`n=== [3/3] Envoi de vos 3 fichiers locaux Android (jamais sur Git) ===" -ForegroundColor Green
$gs = Join-Path $CapDir "google-services.json"
$jks = Join-Path $CapDir "fermeo-upload-key.jks"
$ksp = Join-Path $CapDir "android\keystore.properties"

if (Test-Path $gs)  { Invoke-Step "Upload google-services.json" { scp -o ServerAliveInterval=30 "$gs"  savane:~/projets/fermeo-deploy/google-services.json } }
if (Test-Path $jks) { Invoke-Step "Upload fermeo-upload-key.jks" { scp -o ServerAliveInterval=30 "$jks" savane:~/projets/fermeo-deploy/fermeo-upload-key.jks } }
if (Test-Path $ksp) { Invoke-Step "Upload keystore.properties"   { scp -o ServerAliveInterval=30 "$ksp" savane:~/projets/fermeo-deploy/keystore.properties } }

Write-Host "`n[SUCCÈS] Tout est envoyé sur savane !" -ForegroundColor Green
Write-Host "Connectez-vous maintenant (avec keep-alive anti-coupure) :" -ForegroundColor Cyan
Write-Host "  ssh -o ServerAliveInterval=30 savane" -ForegroundColor White
Write-Host "Puis lancez sur savane :" -ForegroundColor Cyan
Write-Host "  cd ~/projets/fermeo-deploy && rm -rf fermeo && unzip -q fermeo-v5-pro.zip && cp google-services.json fermeo-upload-key.jks keystore.properties fermeo/apps/mobile-capacitor/ && cd fermeo && chmod +x scripts/ubuntu-savane-build.sh && ./scripts/ubuntu-savane-build.sh --version 1.0.0" -ForegroundColor White
