$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$marker = Join-Path $root 'data\server.json'
if (-not (Test-Path -LiteralPath $marker)) { Write-Output 'No Project Planning server is recorded.'; exit 0 }
$record = Get-Content -LiteralPath $marker -Raw | ConvertFrom-Json
if (-not $record.processId -or -not $record.started) { throw 'The Project Planning server record is invalid.' }
$process = Get-Process -Id $record.processId -ErrorAction SilentlyContinue
if ($process -and $process.StartTime.ToUniversalTime().Ticks.ToString() -eq $record.started) {
    Stop-Process -Id $process.Id
    if (-not $process.WaitForExit(5000)) { throw 'The Project Planning server did not exit.' }
    Write-Output 'Project Planning stopped.'
} else {
    Write-Output 'No matching server process was running.'
}
Remove-Item -LiteralPath $marker
