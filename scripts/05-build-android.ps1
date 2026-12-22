# ============================================================================
# Ferméo — Script 05 : Compilation Android sur Windows (UTF-8 sans BOM + JDK 21)
# ============================================================================
. "$PSScriptRoot\_common.ps1"
$RepoRoot = Resolve-Path "$PSScriptRoot\.."
$CapDir = Join-Path $RepoRoot "apps\mobile-capacitor"
$KeystorePath = Join-Path $CapDir "fermeo-upload-key.jks"
$GoogleServicesSrc = Join-Path $CapDir "google-services.json"
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

Write-Host "`n=== [1/6] Vérification de Java (keytool) et du SDK Android ===" -ForegroundColor Green
if (-not $env:ANDROID_HOME) {
    $defaultSdk = Join-Path $env:LOCALAPPDATA "Android\Sdk"
    if (Test-Path $defaultSdk) { $env:ANDROID_HOME = $defaultSdk }
    else { Write-Host "[ERREUR] SDK Android introuvable." -ForegroundColor Red; exit 1 }
}

$keytool = (Get-Command keytool -ErrorAction SilentlyContinue).Source
if (-not $keytool) {
    $studioJbr = "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe"
    if (Test-Path $studioJbr) {
        $keytool = $studioJbr
        $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
        $env:Path = "$env:JAVA_HOME\bin;$env:Path"
    } else { Write-Host "[ERREUR] keytool/JDK introuvable." -ForegroundColor Red; exit 1 }
}

if (-not (Test-Path $KeystorePath)) {
    Invoke-Step "[2/6] Création keystore Android" {
        & $keytool -genkeypair -v -keystore $KeystorePath -keyalg RSA -keysize 2048 -validity 10000 -alias fermeo-upload
    }
}

Set-Location $RepoRoot
if (-not (Test-Path "apps\web-app\.env")) { Copy-Item ".env.example" "apps\web-app\.env" }
Invoke-Step "[4/6] Compilation Core + Web" { pnpm build:core; pnpm build:web }

Set-Location $CapDir
if (-not (Test-Path "android")) { Invoke-Step "cap add android" { pnpm exec cap add android } }
if (Test-Path $GoogleServicesSrc) { Copy-Item $GoogleServicesSrc "android\app\google-services.json" -Force }
Invoke-Step "cap sync android" { pnpm exec cap sync android }

# Configurer Foojay 1.0.0 sans BOM dans settings.gradle
$settingsPath = Join-Path $CapDir "android\settings.gradle"
$stxt = [System.IO.File]::ReadAllText($settingsPath).TrimStart([char]0xFEFF)
if ($stxt -notmatch "foojay-resolver-convention") {
    $pluginBlock = "plugins {`n    id 'org.gradle.toolchains.foojay-resolver-convention' version '1.0.0'`n}`n`n"
    if ($stxt -match "(?s)^(\s*pluginManagement\s*\{.*?\}\s*?
)") {
        $stxt = $stxt -replace "(?s)^(\s*pluginManagement\s*\{.*?\}\s*?
)", "`$1`n$pluginBlock"
    } else { $stxt = $pluginBlock + $stxt }
    [System.IO.File]::WriteAllText($settingsPath, $stxt, $Utf8NoBom)
}

# Configurer keystore.properties sans BOM
$ksPropsPath = Join-Path $CapDir "android\keystore.properties"
if (-not (Test-Path $ksPropsPath)) {
    $sp = Read-Host "Mot de passe du keystore (fermeo-upload-key.jks)" -AsSecureString
    $spPlain = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sp))
    $propsContent = "storeFile=../../fermeo-upload-key.jks`nstorePassword=$spPlain`nkeyAlias=fermeo-upload`nkeyPassword=$spPlain`n"
    [System.IO.File]::WriteAllText($ksPropsPath, $propsContent, $Utf8NoBom)
}

# Injecter signingConfigs.release sans BOM
$appGradle = Join-Path $CapDir "android\app\build.gradle"
$gtxt = [System.IO.File]::ReadAllText($appGradle).TrimStart([char]0xFEFF)
if ($gtxt -notmatch "keystore\.properties") {
    $signingBlock = @"
    def keystorePropertiesFile = rootProject.file("keystore.properties")
    def keystoreProperties = new Properties()
    if (keystorePropertiesFile.exists()) {
        keystoreProperties.load(new FileInputStream(keystorePropertiesFile))
    }
    signingConfigs {
        release {
            if (keystorePropertiesFile.exists()) {
                storeFile file(keystoreProperties['storeFile'])
                storePassword keystoreProperties['storePassword']
                keyAlias keystoreProperties['keyAlias']
                keyPassword keystoreProperties['keyPassword']
            }
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.release
"@
    $gtxt = $gtxt -replace 'buildTypes\s*\{\s*release\s*\{', $signingBlock
    [System.IO.File]::WriteAllText($appGradle, $gtxt, $Utf8NoBom)
}

Set-Location (Join-Path $CapDir "android")
Invoke-Step "[6/6] Compilation APK release" { .\gradlew.bat assembleRelease }
Invoke-Step "[6/6] Compilation AAB release" { .\gradlew.bat bundleRelease }
Write-Host "`n[SUCCÈS] APK et AAB compilés !" -ForegroundColor Green
