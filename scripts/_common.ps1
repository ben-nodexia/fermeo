# Fonctions communes PowerShell (compatibles Windows PowerShell 5.1 et PowerShell 7+)
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Invoke-Step {
    param(
        [Parameter(Mandatory=$true)][string]$Title,
        [Parameter(Mandatory=$true)][scriptblock]$Action
    )
    Write-Host "`n=== $Title ===" -ForegroundColor Green
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $global:LASTEXITCODE = 0
    & $Action
    $code = $LASTEXITCODE
    $ErrorActionPreference = $prevPref
    if ($code -ne 0) {
        Write-Host "`n[ERREUR] L'étape « $Title » a échoué (code de sortie : $code)." -ForegroundColor Red
        exit $code
    }
}

function Invoke-Optional {
    param([Parameter(Mandatory=$true)][scriptblock]$Action)
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $global:LASTEXITCODE = 0
    $out = & $Action 2>&1
    $code = $LASTEXITCODE
    $ErrorActionPreference = $prevPref
    return [PSCustomObject]@{ ExitCode = $code; Output = ($out | Out-String) }
}
