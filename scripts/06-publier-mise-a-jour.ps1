# ============================================================================
# Ferméo — Script 06 : Publication de mise à jour à distance sur Cloudflare R2
# Envoie votre nouvel APK Android et/ou installateur Windows (.exe) sur Cloudflare
# R2 et met à jour les manifestes latest.json. Tous les PC et téléphones Ferméo
# affichent immédiatement la mise à jour sans passer par Play Store / MS Store.
#
# Exemple :
#   .\scripts-publier-mise-a-jour.ps1 -Version "1.0.1" -Notes "Corrections stocks"
# ============================================================================
param(
    [Parameter(Mandatory=$true)][string]$Version,
    [string]$Notes = "Améliorations de stabilité et nouvelles fonctionnalités.",
    [switch]$Mandatory,
    [string]$ApiBaseUrl = "https://api.ferm-eo.cv"
)

. "$PSScriptRoot\_common.ps1"
$RepoRoot = Resolve-Path "$PSScriptRoot\.."
$ApiDir = Join-Path $RepoRoot "apps\api-worker"
$PubDate = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
$publishedAny = $false

Set-Location $ApiDir

# 1. Publication Android APK si présent
$apkPath = Join-Path $RepoRoot "apps\mobile-capacitor\android\app\build\outputs\apk\release\app-release.apk"
if (Test-Path $apkPath) {
    $apkName = "fermeo-v$Version.apk"
    $apkHash = (Get-FileHash -Path $apkPath -Algorithm SHA256).Hash.ToLower()
    Write-Host "`n[Android] APK détecté : $apkPath (SHA256: $apkHash)" -ForegroundColor Cyan

    Invoke-Step "Upload APK vers Cloudflare R2 ($apkName)" {
        pnpm exec wrangler r2 object put "fermeo-storage/updates/android/$apkName" --file "$apkPath" --content-type "application/vnd.android.package-archive" --remote
    }

    $androidManifest = [ordered]@{
        version     = $Version
        notes       = $Notes
        pub_date    = $PubDate
        downloadUrl = "$ApiBaseUrl/updates/android/$apkName"
        sha256      = $apkHash
        mandatory   = [bool]$Mandatory
    } | ConvertTo-Json -Depth 4

    $tmpAndroid = Join-Path $env:TEMP "fermeo-android-latest.json"
    Set-Content -Path $tmpAndroid -Value $androidManifest -Encoding UTF8
    Invoke-Step "Mise à jour du manifeste Android latest.json sur R2" {
        pnpm exec wrangler r2 object put "fermeo-storage/updates/android/latest.json" --file "$tmpAndroid" --content-type "application/json" --remote
    }
    $publishedAny = $true
} else {
    Write-Host "`n[Android] Aucun APK release trouvé (compilez d'abord avec 05-build-android.ps1 si vous souhaitez pousser Android)." -ForegroundColor Gray
}

# 2. Publication Windows EXE (et signature Tauri .sig si présente)
$nsisDir = Join-Path $RepoRoot "apps\desktop-tauri\src-tauri\target\release\bundle\nsis"
$exeFile = if (Test-Path $nsisDir) { Get-ChildItem $nsisDir -Filter "*.exe" | Sort-Object LastWriteTime -Descending | Select-Object -First 1 } else { $null }
if ($exeFile) {
    $exeName = "Fermeo-Setup-v$Version.exe"
    $exeHash = (Get-FileHash -Path $exeFile.FullName -Algorithm SHA256).Hash.ToLower()
    Write-Host "`n[Windows] Installateur détecté : $($exeFile.FullName)" -ForegroundColor Cyan

    Invoke-Step "Upload Windows EXE vers Cloudflare R2 ($exeName)" {
        pnpm exec wrangler r2 object put "fermeo-storage/updates/desktop/$exeName" --file "$($exeFile.FullName)" --content-type "application/octet-stream" --remote
    }

    $sigPath = "$($exeFile.FullName).sig"
    $sigText = if (Test-Path $sigPath) { (Get-Content $sigPath -Raw).Trim() } else { "" }

    $desktopManifest = [ordered]@{
        version     = $Version
        notes       = $Notes
        pub_date    = $PubDate
        downloadUrl = "$ApiBaseUrl/updates/desktop/$exeName"
        sha256      = $exeHash
        mandatory   = [bool]$Mandatory
        platforms   = [ordered]@{
            "windows-x86_64" = [ordered]@{
                url       = "$ApiBaseUrl/updates/desktop/$exeName"
                signature = $sigText
            }
        }
    } | ConvertTo-Json -Depth 5

    $tmpDesktop = Join-Path $env:TEMP "fermeo-desktop-latest.json"
    Set-Content -Path $tmpDesktop -Value $desktopManifest -Encoding UTF8
    Invoke-Step "Mise à jour du manifeste Desktop latest.json sur R2" {
        pnpm exec wrangler r2 object put "fermeo-storage/updates/desktop/latest.json" --file "$tmpDesktop" --content-type "application/json" --remote
    }
    $publishedAny = $true
} else {
    Write-Host "`n[Windows] Aucun installateur .exe trouvé (compilez d'abord avec 04-build-windows.ps1 si vous souhaitez pousser Windows)." -ForegroundColor Gray
}

Set-Location $RepoRoot
if (-not $publishedAny) {
    Write-Host "`n[INFO] Aucun binaire (.apk ou .exe) n'a été trouvé à publier." -ForegroundColor Yellow
    exit 1
}

Write-Host "`n[SUCCÈS] Mise à jour v$Version publiée sur Cloudflare R2 !" -ForegroundColor Green
Write-Host "  Manifeste Android : $ApiBaseUrl/api/updates/latest?platform=android" -ForegroundColor Cyan
Write-Host "  Manifeste Windows : $ApiBaseUrl/api/updates/latest?platform=desktop" -ForegroundColor Cyan
