# Starts (notes526://start) or stops (notes526://stop) the Notes526 server in the background.
# Invoked by the notes526:// link registered by "Setup Launcher.cmd" (or the older note526:// and vaultnotes:// links).
param([string]$Url = 'notes526://start')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$port = if ($env:PORT) { [int]$env:PORT } else { 4321 }

if ($Url -match '^(notes526|note526|vaultnotes):/*stop') {
    # Graceful stop: the server writes a one-time token to data\.control when it starts.
    $dataDir = if ($env:DATA_DIR) { $env:DATA_DIR } else { Join-Path $root 'data' }
    $controlFile = Join-Path $dataDir '.control'
    if (Test-Path $controlFile) {
        $procId, $ctlPort, $token = (Get-Content -Raw $controlFile).Trim() -split ' '
        try {
            Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:$ctlPort/api/control/stop" -Headers @{ 'X-Vault-Control' = $token } -TimeoutSec 5 | Out-Null
            exit 0
        } catch { }
        # Server didn't answer (e.g. an older version): stop that exact process if it is our node server.
        $p = Get-Process -Id ([int]$procId) -ErrorAction SilentlyContinue
        if ($p -and $p.ProcessName -eq 'node') { Stop-Process -Id $p.Id -Force; Remove-Item $controlFile -ErrorAction SilentlyContinue }
        exit 0
    }
    # No token file (server started by an older version): stop the node server.js listening on our port.
    $conn = Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($conn) {
        $cim = Get-CimInstance Win32_Process -Filter "ProcessId = $($conn.OwningProcess)" -ErrorAction SilentlyContinue
        if ($cim -and $cim.Name -eq 'node.exe' -and $cim.CommandLine -match 'server\.js') { Stop-Process -Id $cim.ProcessId -Force }
    }
    exit 0
}

# Already running? Then there's nothing to do.
try {
    $client = New-Object System.Net.Sockets.TcpClient
    $client.Connect('127.0.0.1', $port)
    $client.Close()
    exit 0
} catch { }

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) {
    foreach ($candidate in @("$env:ProgramFiles\nodejs\node.exe", "${env:ProgramFiles(x86)}\nodejs\node.exe", "$env:LOCALAPPDATA\Programs\nodejs\node.exe")) {
        if (Test-Path $candidate) { $node = $candidate; break }
    }
}
if (-not $node) {
    Add-Type -AssemblyName PresentationFramework
    [System.Windows.MessageBox]::Show('Node.js was not found. Install it from https://nodejs.org and try again.', 'Notes526') | Out-Null
    exit 1
}

$env:NO_OPEN = '1'   # the launch page redirects itself once the server is up
Start-Process -FilePath $node -ArgumentList '"server.js"' -WorkingDirectory $root -WindowStyle Hidden
