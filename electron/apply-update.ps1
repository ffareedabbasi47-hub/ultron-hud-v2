param([string]$Setup, [string]$Exe, [string]$Version, [string]$Digest, [int]$ParentId, [string]$Ready)
$ErrorActionPreference = 'Stop'
function Write-UpdateLog($Message) {
  Add-Content -LiteralPath (Join-Path $PSScriptRoot 'updater.log') -Value "$(Get-Date -Format o) $Message"
}
try {
  Write-UpdateLog "Preparing $Version for $Exe"
  $sha = [Security.Cryptography.SHA256]::Create()
  $stream = [IO.File]::OpenRead($Setup)
  try { $hash = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '') }
  finally { $stream.Dispose(); $sha.Dispose() }
  if ($hash -ne $Digest) {
    Remove-Item -LiteralPath $Setup
    throw 'Installer checksum mismatch. Download again.'
  }
  $parent = Get-Process -Id $ParentId -ErrorAction SilentlyContinue
  [IO.File]::WriteAllText($Ready, 'ready')
  if ($parent -and !$parent.WaitForExit(30000)) { throw 'ULTRON did not exit' }
  for ($i = 0; $i -lt 60; $i++) {
    $running = Get-Process -Name ULTRON -ErrorAction SilentlyContinue | Where-Object Path -eq $Exe
    if (!$running) { break }
    Start-Sleep -Milliseconds 250
  }
  if ($running) { throw 'ULTRON still running' }
  $dir = Split-Path -Parent $Exe
  Write-UpdateLog "Launching $Setup"
  $installer = Start-Process -FilePath $Setup -ArgumentList "/S /currentuser /D=$dir" -PassThru -WindowStyle Hidden
  if (!$installer.WaitForExit(180000)) { throw 'Installer timed out' }
  $actual = (Get-Item -LiteralPath $Exe).VersionInfo.ProductVersion
  Write-UpdateLog "Exit $($installer.ExitCode), installed $actual"
  if ($installer.ExitCode -ne 0 -or ($actual -ne $Version -and $actual -ne "$Version.0")) {
    throw "Expected $Version, found $actual"
  }
  if (!(Get-Process -Name ULTRON -ErrorAction SilentlyContinue | Where-Object Path -eq $Exe)) {
    Start-Process -FilePath $Exe -WorkingDirectory $dir
  }
} catch {
  Write-UpdateLog "Failed: $_"
  Add-Type -AssemblyName System.Windows.Forms
  [void][Windows.Forms.MessageBox]::Show("ULTRON update failed: $_", 'ULTRON')
  exit 1
} finally {
  Remove-Item -LiteralPath $Ready -Force -ErrorAction SilentlyContinue
}
