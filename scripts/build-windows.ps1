# ============================================================
# ELEN SHEETS — compilation de l'application de bureau Windows (Tauri 2)
# Prérequis (machine de DÉVELOPPEMENT uniquement, jamais chez l'utilisateur final) :
#   - Windows 10 ou 11 (64 bits)
#   - Node.js 20+            https://nodejs.org
#   - Rust (stable MSVC)     https://rustup.rs  (installe aussi Cargo)
#   - Visual Studio Build Tools 2022 (charge de travail « Développement Desktop C++ »)
#   - WebView2 Runtime (déjà présent sur Windows 10/11 récents ; sinon installé par NSIS)
#   - Tauri CLI 2 : cargo install tauri-cli --version "^2" --locked
#
# Utilisation :
#   powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1 -Target nsis
#   powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1 -NoBundle
# ============================================================
param(
  [ValidateSet("nsis", "msi", "all")]
  [string]$Target = "nsis",
  [switch]$NoBundle
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $root

function Require-Command($name, $hint) {
  if (-not (Get-Command $name -ErrorAction SilentlyContinue)) {
    Write-Host "[ERREUR] '$name' est introuvable. $hint" -ForegroundColor Red
    exit 1
  }
}

Write-Host "== Elen Sheets — vérification de la chaîne d'outils =="
Require-Command "node" "Installez Node.js 20+ : https://nodejs.org"
Require-Command "cargo" "Installez Rust (rustup) : https://rustup.rs"
Require-Command "rustc" "Installez Rust (rustup) : https://rustup.rs"
$nodeMajor = [int](node -p "process.versions.node.split('.')[0]")
if ($nodeMajor -lt 20) { Write-Host "[ERREUR] Node.js 20+ requis (détecté : $(node -v))." -ForegroundColor Red; exit 1 }
Write-Host ("Node.js  : " + (node -v))
Write-Host ("Rust     : " + (rustc --version))
Write-Host ("Cargo    : " + (cargo --version))

# Tauri CLI (cargo tauri)
$hasTauriCli = $false
try { cargo tauri --version | Out-Null; $hasTauriCli = $true } catch { $hasTauriCli = $false }
if (-not $hasTauriCli) {
  Write-Host "Installation de Tauri CLI 2 (cargo install tauri-cli)…"
  cargo install tauri-cli --version "^2" --locked
}

Write-Host "== Icônes =="
if (Test-Path "scripts\make-icons.py") {
  try { python scripts\make-icons.py } catch { Write-Host "Icônes existantes conservées (python indisponible)." }
}

Write-Host "== Vérification du frontend =="
node scripts\check.js
if ($LASTEXITCODE -ne 0) { Write-Host "[ERREUR] Vérification échouée." -ForegroundColor Red; exit 1 }

Write-Host "== Compilation Tauri 2 (release) =="
$args = @("tauri", "build")
if ($NoBundle) {
  $args += "--no-bundle"
} elseif ($Target -eq "msi") {
  $args += @("--bundles", "msi")
} elseif ($Target -eq "nsis") {
  $args += @("--bundles", "nsis")
}

Push-Location "src-tauri"
try {
  & cargo @args
  $code = $LASTEXITCODE
} finally {
  Pop-Location
}
if ($code -ne 0) { Write-Host "[ERREUR] La compilation Tauri a échoué (code $code)." -ForegroundColor Red; exit $code }

Write-Host ""
Write-Host "== Résultat ==" -ForegroundColor Green
$bundleDir = "src-tauri\target\release\bundle"
if (Test-Path $bundleDir) {
  Get-ChildItem -Recurse $bundleDir -Include *.exe, *.msi | ForEach-Object { Write-Host ("  " + $_.FullName) }
  Write-Host ""
  Write-Host "Le fichier « Elen Sheets_1.0.0_x64-setup.exe » (NSIS) ou « Elen Sheets_1.0.0_x64_fr-FR.msi » (MSI) est l'installateur à distribuer."
  Write-Host "La version portable est l'exécutable situé dans src-tauri\target\release\elen-sheets.exe (sans installation)."
} else {
  Write-Host "Aucun dossier de bundle trouvé. Vérifiez les messages ci-dessus."
}
Write-Host "Terminé."
