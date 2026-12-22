$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$python = Join-Path $root '.venv\Scripts\python.exe'
$data = Join-Path $root 'data'
$marker = Join-Path $data 'server.json'
$url = 'http://127.0.0.1:8000'
if (-not (Test-Path -LiteralPath $python)) { throw 'Create .venv and install requirements.txt first.' }
if (Test-Path -LiteralPath $marker) { throw "Run '$PSScriptRoot\stop.ps1' to clear the existing server record first." }
New-Item -ItemType Directory -Path $data -Force | Out-Null
$process = Start-Process -FilePath $python -ArgumentList '-m uvicorn planner.app:create_app --factory --host 127.0.0.1 --port 8000' -WorkingDirectory $root -RedirectStandardOutput (Join-Path $data 'server.out.log') -RedirectStandardError (Join-Path $data 'server.err.log') -PassThru
for ($attempt = 0; $attempt -lt 60; $attempt++) {
    $process.Refresh()
    if ($process.HasExited) { break }
    $health = curl.exe --silent --fail --max-time 1 "$url/api/health" 2>$null
    if ($LASTEXITCODE -eq 0 -and $health) {
        $service = $health | ConvertFrom-Json
        if ($service.service -eq 'project-planning') {
            $worker = Get-CimInstance Win32_Process -Filter "ProcessId = $($service.pid)"
            if ($worker -and ($worker.ProcessId -eq $process.Id -or $worker.ParentProcessId -eq $process.Id)) {
                $running = Get-Process -Id $worker.ProcessId
                @{ processId = $running.Id; started = $running.StartTime.ToUniversalTime().Ticks.ToString() } |
                    ConvertTo-Json | Set-Content -LiteralPath $marker
                Write-Output "Project Planning is running at $url"
                exit 0
            }
        }
    }
    Start-Sleep -Milliseconds 250
}
if (-not $process.HasExited) {
    foreach ($child in (Get-CimInstance Win32_Process -Filter "ParentProcessId = $($process.Id)")) {
        Stop-Process -Id $child.ProcessId
    }
    $process.Refresh()
    if (-not $process.HasExited) { Stop-Process -Id $process.Id }
}
throw 'Project Planning did not start. Check data\server.err.log and verify that port 8000 is free.'
