// Creates or removes the "Finance dashboard" shortcuts on the Desktop and in the Start menu.
// Usage: node scripts/shortcut.js install|remove   (or npm run install-shortcut / remove-shortcut)
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NAME = 'Finance dashboard.lnk';
const psQuote = (s) => `'${s.replace(/'/g, "''")}'`;

const folders = `@([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))`;

const scripts = {
  install: `
$root = ${psQuote(root)}
$vbs = Join-Path $root 'launcher\\launch.vbs'
$icon = Join-Path $root 'launcher\\icon.ico'
$shell = New-Object -ComObject WScript.Shell
foreach ($dir in ${folders}) {
  $lnk = Join-Path $dir ${psQuote(NAME)}
  $s = $shell.CreateShortcut($lnk)
  $s.TargetPath = Join-Path $env:WINDIR 'System32\\wscript.exe'
  $s.Arguments = '"' + $vbs + '"'
  $s.WorkingDirectory = $root
  $s.IconLocation = $icon + ',0'
  $s.Description = 'Personal finance dashboard'
  $s.Save()
  Write-Output ('Created ' + $lnk)
}`,
  remove: `
$found = $false
foreach ($dir in ${folders}) {
  $lnk = Join-Path $dir ${psQuote(NAME)}
  if (Test-Path -LiteralPath $lnk) {
    Remove-Item -LiteralPath $lnk -Force
    Write-Output ('Removed ' + $lnk)
    $found = $true
  }
}
if (-not $found) { Write-Output 'No shortcuts found.' }`,
};

const action = process.argv[2];
if (!scripts[action]) {
  console.error('Usage: node scripts/shortcut.js install|remove');
  process.exit(1);
}

// Silence PowerShell's progress stream, which otherwise prints as CLIXML when output is piped.
const encoded = Buffer.from(`$ProgressPreference = 'SilentlyContinue'\n${scripts[action]}`, 'utf16le').toString('base64');
const result = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], {
  stdio: 'inherit',
});
process.exit(result.status ?? 1);
