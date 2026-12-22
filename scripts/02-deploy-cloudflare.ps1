# ============================================================================
# Ferméo — Script 02 : Déploiement Cloudflare (D1, R2, Secrets, API + Routeur)
# ============================================================================
. "$PSScriptRoot\_common.ps1"
$RepoRoot = Resolve-Path "$PSScriptRoot\.."
$ApiDir = Join-Path $RepoRoot "apps\api-worker"
$RouterDir = Join-Path $RepoRoot "apps\subdomain-router"

Write-Host "`n=== [1/6] Connexion Cloudflare (Wrangler) ===" -ForegroundColor Green
Set-Location $ApiDir
$who = Invoke-Optional { pnpm exec wrangler whoami }
if ($who.ExitCode -ne 0) {
    Invoke-Step "Connexion à votre compte Cloudflare" { pnpm exec wrangler login }
} else {
    Write-Host "Déjà connecté à Cloudflare." -ForegroundColor Cyan
}

Write-Host "`n=== [2/6] Base de données Cloudflare D1 (fermeo-db) ===" -ForegroundColor Green
$dbId = $null
$listRes = Invoke-Optional { pnpm exec wrangler d1 list --json }
if ($listRes.ExitCode -eq 0 -and $listRes.Output) {
    try {
        # Extraire le tableau JSON même si pnpm affiche un préfixe
        if ($listRes.Output -match '(\[[\s\S]*\])') {
            $d1List = $Matches[1] | ConvertFrom-Json
            $existing = $d1List | Where-Object { $_.name -eq "fermeo-db" } | Select-Object -First 1
            if ($existing) { $dbId = $existing.uuid }
        }
    } catch {}
}

if (-not $dbId) {
    Write-Host "Création de la base D1 fermeo-db..." -ForegroundColor Yellow
    $createRes = Invoke-Optional { pnpm exec wrangler d1 create fermeo-db }
    Write-Host $createRes.Output
    if ($createRes.Output -match 'database_id\s*=\s*"([0-9a-fA-F-]+)"') {
        $dbId = $Matches[1]
    }
}

if (-not $dbId) {
    $dbId = Read-Host "Collez le database_id de fermeo-db affiché par Cloudflare"
}
Write-Host "Base D1 prête : database_id = $dbId" -ForegroundColor Cyan

foreach ($toml in @("$ApiDir\wrangler.toml", "$RouterDir\wrangler.toml")) {
    $content = Get-Content $toml -Raw
    $updated = $content -replace 'database_id\s*=\s*"[^"]+"', "database_id = `"$dbId`""
    Set-Content -Path $toml -Value $updated -Encoding UTF8 -NoNewline
}
Write-Host "wrangler.toml mis à jour automatiquement (api-worker + subdomain-router)." -ForegroundColor Cyan

Write-Host "`n=== [3/6] Bucket Cloudflare R2 (fermeo-storage : sauvegardes + mises à jour APK/EXE) ===" -ForegroundColor Green
$r2Res = Invoke-Optional { pnpm exec wrangler r2 bucket create fermeo-storage }
if ($r2Res.ExitCode -eq 0) {
    Write-Host "Bucket R2 fermeo-storage créé." -ForegroundColor Cyan
} else {
    Write-Host "Bucket fermeo-storage déjà existant (ou vérifiez que R2 est activé dans votre dashboard Cloudflare)." -ForegroundColor Yellow
}

Invoke-Step "[4/6] Application des migrations SQL D1 (distant)" {
    pnpm exec wrangler d1 migrations apply fermeo-db --remote
}

Write-Host "`n=== [5/6] Injection sécurisée des secrets Cloudflare ===" -ForegroundColor Green
$bytes = New-Object byte[] 48
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$jwtSecret = [Convert]::ToBase64String($bytes) -replace '[+/=]', ''

Invoke-Step "Secret JWT_SECRET" { $jwtSecret | pnpm exec wrangler secret put JWT_SECRET }
Invoke-Step "Secret FIREBASE_PROJECT_ID" { "ferm-eo" | pnpm exec wrangler secret put FIREBASE_PROJECT_ID }

Invoke-Step "[6/6] Déploiement Worker API (fermeo-api)" { pnpm exec wrangler deploy }
Set-Location $RouterDir
Invoke-Step "[6/6] Déploiement Worker Routeur sous-domaines (fermeo-subdomain-router)" { pnpm exec wrangler deploy }

Set-Location $RepoRoot
Write-Host "`n[SUCCÈS] Cloudflare déployé (D1 + R2 + Secrets + 2 Workers + Serveur de mises à jour) !" -ForegroundColor Green
Write-Host "Étape suivante : .\scripts\03-deploy-firebase.ps1" -ForegroundColor Cyan
