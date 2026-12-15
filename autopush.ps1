# ClipForge — envoi automatique vers GitHub
#
# Usage :
#   powershell -ExecutionPolicy Bypass -File .\autopush.ps1
#   powershell -ExecutionPolicy Bypass -File .\autopush.ps1 -Interval 15
#
# Le script travaille dans le dossier du dépôt, ignore les fichiers listés
# dans .gitignore (node_modules, dist, release, logs...) et pousse sur main.

param(
    [int]$Interval = 10,
    [string]$Branch = "main",
    [string]$Remote = "origin"
)

$ErrorActionPreference = "Stop"
$folder = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $folder

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    throw "git est introuvable. Installez Git pour Windows."
}

if (-not (Test-Path (Join-Path $folder ".git"))) {
    throw "Ce dossier n'est pas un dépôt Git : $folder"
}

Write-Host "ClipForge autopush actif."
Write-Host "Dossier : $folder"
Write-Host "Branche : $Branch · vérification toutes les $Interval secondes."
Write-Host "Appuyez sur Ctrl+C pour arrêter."

while ($true) {
    try {
        git add -A

        $changes = git status --porcelain
        if ($changes) {
            $stamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
            git commit -m "Auto update $stamp" | Out-Null
            if ($LASTEXITCODE -ne 0) { throw "Le commit a échoué." }

            git push $Remote $Branch
            if ($LASTEXITCODE -ne 0) { throw "Le push a échoué. Vérifiez vos identifiants Git." }

            Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Modifications envoyées sur $Remote/$Branch."
        }
    }
    catch {
        Write-Warning "[$(Get-Date -Format 'HH:mm:ss')] $($_.Exception.Message)"
    }

    Start-Sleep -Seconds $Interval
}
