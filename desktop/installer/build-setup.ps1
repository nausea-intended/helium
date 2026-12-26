param(
  [Parameter(Mandatory = $true)][string]$Version,
  [Parameter(Mandatory = $true)][string]$PayloadPath,
  [Parameter(Mandatory = $true)][string]$OutputPath
)

$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$fwDir = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$csc = Join-Path $fwDir 'csc.exe'
$wpfDir = Join-Path $fwDir 'WPF'

if (-not (Test-Path $csc)) {
  throw "C# compiler not found at $csc"
}
if (-not (Test-Path $PayloadPath)) {
  throw "NSIS payload not found at $PayloadPath"
}

$keyArt = Join-Path $scriptDir 'keyart.png'
$logo = Join-Path $scriptDir 'logo.png'
$setupIcon = Join-Path $scriptDir '..\build\setup-icon.ico'
if (-not (Test-Path $setupIcon)) {
  $setupIcon = Join-Path $scriptDir '..\build\icon.ico'
}
$appIconPng = Join-Path $scriptDir '..\build\icon.png'
$manifest = Join-Path $scriptDir 'app.manifest'
$source = Join-Path $scriptDir 'HeliumSetup.cs'

foreach ($req in @($keyArt, $logo, $setupIcon, $appIconPng, $manifest, $source)) {
  if (-not (Test-Path $req)) {
    throw "Required setup asset not found: $req"
  }
}

$cleanVer = $Version.TrimStart('v')
$parts = $cleanVer.Split('.')
$major = if ($parts.Length -ge 1) { [int]($parts[0] -replace '[^0-9]', '') } else { 1 }
$minor = if ($parts.Length -ge 2) { [int]($parts[1] -replace '[^0-9]', '') } else { 0 }
$patch = if ($parts.Length -ge 3) { [int]($parts[2] -replace '[^0-9]', '') } else { 0 }

$asmInfoPath = Join-Path $scriptDir 'AssemblyInfo.generated.cs'
@"
using System.Reflection;
[assembly: AssemblyTitle("Helium Setup")]
[assembly: AssemblyDescription("Helium Desktop Editor Installer")]
[assembly: AssemblyCompany("nausea-intended")]
[assembly: AssemblyProduct("Helium")]
[assembly: AssemblyVersion("$major.$minor.$patch.0")]
[assembly: AssemblyFileVersion("$major.$minor.$patch.0")]
[assembly: AssemblyInformationalVersion("$cleanVer")]
"@ | Set-Content -Path $asmInfoPath -Encoding UTF8

try {
  $outDir = Split-Path -Parent $OutputPath
  if ($outDir -and -not (Test-Path $outDir)) {
    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
  }

  $cscArgs = @(
    '/nologo',
    '/target:winexe',
    '/platform:x64',
    '/optimize+',
    "/out:$OutputPath",
    "/win32icon:$setupIcon",
    "/win32manifest:$manifest",
    "/lib:$fwDir",
    "/lib:$wpfDir",
    '/reference:PresentationFramework.dll',
    '/reference:PresentationCore.dll',
    '/reference:WindowsBase.dll',
    '/reference:System.Xaml.dll',
    '/reference:System.Windows.Forms.dll',
    '/reference:System.Drawing.dll',
    "/resource:$keyArt,keyart.png",
    "/resource:$logo,logo.png",
    "/resource:$appIconPng,appicon.png",
    "/resource:$PayloadPath,HeliumPayload.exe",
    $source,
    $asmInfoPath
  )

  Write-Host "Compiling Helium Setup v$cleanVer -> $OutputPath (icon: $setupIcon)"
  & $csc @cscArgs
  if ($LASTEXITCODE -ne 0) {
    throw "csc.exe failed with exit code $LASTEXITCODE"
  }

  $item = Get-Item $OutputPath
  Write-Host ("Built {0} ({1:N1} MB)" -f $item.FullName, ($item.Length / 1MB))
}
finally {
  if (Test-Path $asmInfoPath) {
    Remove-Item $asmInfoPath -Force
  }
}
