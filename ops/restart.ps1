# 只重启服务，不动网站文件
#   powershell -ExecutionPolicy Bypass -File restart.ps1
#   powershell -ExecutionPolicy Bypass -File restart.ps1 -Chat     # 连聊天代理一起重启

param(
    [string]$Target = "C:\huahua",
    [switch]$Chat
)

$ErrorActionPreference = "Continue"
$ServerDir = Join-Path $Target "server"

$Services = @(
    @{ Name = "五子棋联机"; File = "gomoku_ws.py";   Port = 8082; Args = @("--port", "8082") },
    @{ Name = "斗地主联机"; File = "doudizhu_ws.py"; Port = 8083; Args = @("--port", "8083") },
    @{ Name = "成绩服务";   File = "score_api.py";   Port = 8084; Args = @("--port", "8084") }
)
if ($Chat) {
    $Services += @{ Name = "聊天代理"; File = "chat_proxy.py"; Port = 8081; Args = @() }
}

function Find-Python {
    foreach ($cmd in @("python", "py")) {
        $exe = Get-Command $cmd -ErrorAction SilentlyContinue
        if ($exe) { return $exe.Source }
    }
    return $null
}

function Test-Port([int]$Port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $task = $client.ConnectAsync("127.0.0.1", $Port)
        if (-not $task.Wait(400)) { return $false }
        return $client.Connected
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Find-ServiceProcesses([string]$ScriptPath, [int]$SavedId, [int[]]$ListenerIds, $Processes) {
    $legacyPath = '^(?:\.[\\/])?' + [regex]::Escape([IO.Path]::GetFileName($ScriptPath)) + '$'
    foreach ($proc in $Processes) {
        if ($proc.Name -notmatch '^(?:pythonw?(?:\d+(?:\.\d+)*)?|pyw?)\.exe$') { continue }
        if ($proc.CommandLine -notmatch '^(?:"[^"]+"|\S+)\s+(?:"(?<script>[^"]+)"|(?<script>\S+))(?:\s|$)') { continue }
        $scriptArgument = $Matches['script']
        $legacyOwner = $proc.ProcessId -eq $SavedId -or $proc.ProcessId -in $ListenerIds
        if ($scriptArgument -eq $ScriptPath -or ($legacyOwner -and $scriptArgument -match $legacyPath)) {
            $proc
        }
    }
}

Write-Host ""
Write-Host "  重启花花Bot 服务" -ForegroundColor Cyan
Write-Host "  ─────────────────────────────" -ForegroundColor DarkGray

if (-not (Test-Path $ServerDir)) {
    Write-Host "  找不到 $ServerDir" -ForegroundColor Red
    exit 1
}
$ServerDir = (Resolve-Path -LiteralPath $ServerDir).Path
$LogDir = Join-Path $ServerDir "logs"

$python = Find-Python
if (-not $python) {
    Write-Host "  没找到 Python，无法启动服务" -ForegroundColor Red
    exit 1
}

if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Path $LogDir -Force | Out-Null }

# ---- 停：匹配当前站点脚本，兼容旧脚本用相对路径启动的进程 ----
$processes = Get-CimInstance -ClassName Win32_Process -ErrorAction Stop
$listeners = Get-NetTCPConnection -State Listen -ErrorAction Stop
$stopFailed = @{}
foreach ($svc in $Services) {
    $base = [System.IO.Path]::GetFileNameWithoutExtension($svc.File)
    $pidFile = Join-Path $LogDir "$base.pid"
    $savedId = 0
    if (Test-Path $pidFile) {
        [void][int]::TryParse((Get-Content -LiteralPath $pidFile -TotalCount 1), [ref]$savedId)
    }
    $listenerIds = @($listeners | Where-Object LocalPort -eq $svc.Port | ForEach-Object OwningProcess)
    $scriptPath = Join-Path $ServerDir $svc.File
    $serviceProcesses = @(Find-ServiceProcesses $scriptPath $savedId $listenerIds $processes)
    # 先停父进程。仍在的子进程再按创建时间确认 PID 后补停。
    foreach ($proc in ($serviceProcesses | Sort-Object CreationDate)) {
        $live = Get-CimInstance -ClassName Win32_Process -Filter "ProcessId = $($proc.ProcessId)" -ErrorAction Stop
        if (-not $live -or $live.CreationDate -ne $proc.CreationDate) { continue }
        Write-Host "  停止 $($svc.Name) 进程树 (PID $($proc.ProcessId))" -ForegroundColor DarkGray
        & taskkill.exe /PID $proc.ProcessId /T /F
        if ($LASTEXITCODE -ne 0) {
            $stopFailed[$svc.File] = $true
        }
    }
}
Start-Sleep -Milliseconds 600

# ---- 起 ----
$allOk = $true
foreach ($svc in $Services) {
    if ($stopFailed[$svc.File] -or (Test-Port $svc.Port)) {
        Write-Host "  $($svc.Name) 停止失败或端口 $($svc.Port) 仍被占用，跳过启动。" -ForegroundColor Yellow
        $allOk = $false
        continue
    }
    $base = [System.IO.Path]::GetFileNameWithoutExtension($svc.File)
    $scriptPath = Join-Path $ServerDir $svc.File
    $launchArgs = @('"{0}"' -f $scriptPath) + $svc.Args
    # 注意：不要用 -RedirectStandardOutput，父进程会一直等着子进程释放句柄
    try {
        $p = Start-Process -FilePath $python -ArgumentList $launchArgs `
            -WorkingDirectory $ServerDir -WindowStyle Hidden -PassThru -ErrorAction Stop
    } catch {
        Write-Host "  $($svc.Name) 启动失败：$($_.Exception.Message)" -ForegroundColor Yellow
        $allOk = $false
        continue
    }
    Set-Content -LiteralPath (Join-Path $LogDir "$base.pid") -Value $p.Id -Encoding ASCII
    Write-Host "  启动 $($svc.Name)：端口 $($svc.Port)  (PID $($p.Id))" -ForegroundColor Green
}

Start-Sleep -Milliseconds 1500

# ---- 检查 ----
Write-Host ""
Write-Host "  端口检查：" -ForegroundColor Cyan
foreach ($svc in $Services) {
    if (Test-Port $svc.Port) {
        Write-Host "    $($svc.Port)  $($svc.Name)  正常" -ForegroundColor Green
    } else {
        $allOk = $false
        $base = [System.IO.Path]::GetFileNameWithoutExtension($svc.File)
        Write-Host "    $($svc.Port)  $($svc.Name)  没起来 → 手动前台运行 server\$base 看报错" -ForegroundColor Yellow
    }
}

Write-Host ""
if ($allOk) {
    Write-Host "  全部就绪。" -ForegroundColor Green
} else {
    Write-Host "  有服务没起来，检查 logs 里的错误日志。" -ForegroundColor Yellow
    exit 1
}
Write-Host ""
