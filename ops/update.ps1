# 花花Bot 站点 · 一键部署 / 更新脚本
#
#   powershell -ExecutionPolicy Bypass -File update.ps1
#       只覆盖文件（最常用）
#
#   powershell -ExecutionPolicy Bypass -File update.ps1 -Restart
#       覆盖文件 + 重启联机服务（8082 / 8083 / 8084）
#
#   powershell -ExecutionPolicy Bypass -File update.ps1 -Install
#       首次部署：覆盖 + 放行端口 + 启动全部服务（建议用管理员身份运行）
#
# 参数：
#   -Zip      压缩包路径（默认自动找同目录 / 桌面 / 下载）
#   -Target   站点目录（默认 C:\huahua）
#   -Install  首次安装模式（含防火墙 + 启动服务）
#   -Restart  只重启服务
#   -NoStart  -Install 时不自动启动服务

param(
    [string]$Zip = "",
    [string]$Target = "C:\huahua",
    [switch]$Install,
    [switch]$Restart,
    [switch]$NoStart
)

$ErrorActionPreference = "Stop"
$Ports = @(
    @{ Port = 8082; Name = "五子棋联机"; Script = "gomoku_ws.py" },
    @{ Port = 8083; Name = "斗地主联机"; Script = "doudizhu_ws.py" },
    @{ Port = 8084; Name = "成绩服务";   Script = "score_api.py" }
)

function Find-Zip {
    if ($Zip) { return $Zip }
    $candidates = @(
        (Join-Path $PSScriptRoot "huahua-site.zip"),
        (Join-Path $PSScriptRoot "..\huahua-site.zip"),
        (Join-Path $PSScriptRoot "..\deploy\huahua-site.zip"),
        "C:\huahua\huahua-site.zip",
        (Join-Path $env:USERPROFILE "Desktop\huahua-site.zip"),
        (Join-Path $env:USERPROFILE "Downloads\huahua-site.zip")
    )
    foreach ($c in $candidates) {
        if (Test-Path $c) { return (Resolve-Path $c).Path }
    }
    return $null
}

function Find-Python {
    foreach ($cmd in @("python", "py")) {
        $exe = Get-Command $cmd -ErrorAction SilentlyContinue
        if ($exe) { return $exe.Source }
    }
    return $null
}

Write-Host ""
Write-Host "  花花Bot 站点部署脚本" -ForegroundColor Cyan
Write-Host "  ─────────────────────────────" -ForegroundColor DarkGray

# ---------- 1. 找压缩包 ----------
$zipPath = Find-Zip
if (-not $zipPath -or -not (Test-Path $zipPath)) {
    Write-Host "  找不到 huahua-site.zip，请用 -Zip 指定路径" -ForegroundColor Red
    exit 1
}
Write-Host "  压缩包：$zipPath" -ForegroundColor Gray
Write-Host "  目标目录：$Target" -ForegroundColor Gray

# ---------- 2. 覆盖文件 ----------
if (-not (Test-Path $Target)) {
    New-Item -ItemType Directory -Path $Target -Force | Out-Null
}

$cfg = Join-Path $Target "server\config.json"
$cfgBackup = $null
if (Test-Path $cfg) {
    $cfgBackup = [System.IO.Path]::GetTempFileName()
    Copy-Item $cfg $cfgBackup -Force
}

Write-Host "  解压覆盖中…" -ForegroundColor Cyan
Expand-Archive -Path $zipPath -DestinationPath $Target -Force

if ($cfgBackup) {
    Copy-Item $cfgBackup $cfg -Force
    Remove-Item $cfgBackup -Force
}
Write-Host "  网站文件已更新" -ForegroundColor Green

# ---------- 3. 防火墙（仅 -Install）----------
if ($Install) {
    Write-Host "  配置防火墙…" -ForegroundColor Cyan
    $isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    if (-not $isAdmin) {
        Write-Host "    需要管理员权限，已跳过。请用管理员身份重跑，或手动执行：" -ForegroundColor Yellow
        foreach ($p in $Ports) {
            Write-Host "      New-NetFirewallRule -DisplayName `"花花Bot $($p.Name) $($p.Port)`" -Direction Inbound -Protocol TCP -LocalPort $($p.Port) -Action Allow" -ForegroundColor DarkGray
        }
    } else {
        foreach ($p in $Ports) {
            $ruleName = "花花Bot $($p.Name) $($p.Port)"
            $exists = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
            if ($exists) {
                Write-Host "    已有规则：$ruleName" -ForegroundColor DarkGray
            } else {
                New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Protocol TCP -LocalPort $p.Port -Action Allow | Out-Null
                Write-Host "    已放行 $($p.Port)（$($p.Name)）" -ForegroundColor Green
            }
        }
    }
}

# ---------- 4. 启动 / 重启服务 ----------
$doStart = $Install -or $Restart
if ($doStart -and $NoStart) { $doStart = $false }

if ($doStart) {
    $python = Find-Python
    if (-not $python) {
        Write-Host "  没找到 Python，跳过启动。装好 Python 后手动运行 server 下的服务。" -ForegroundColor Yellow
    } else {
        $serverDir = Join-Path $Target "server"

        foreach ($p in $Ports) {
            Get-CimInstance Win32_Process -Filter "Name='python.exe'" -ErrorAction SilentlyContinue |
                Where-Object { $_.CommandLine -like "*$($p.Script)*" } |
                ForEach-Object {
                    Write-Host "  停止旧进程：$($p.Name) (PID $($_.ProcessId))" -ForegroundColor DarkGray
                    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
                }
        }
        Start-Sleep -Milliseconds 600

        foreach ($p in $Ports) {
            Start-Process -FilePath $python `
                -ArgumentList $p.Script, "--port", $p.Port `
                -WorkingDirectory $serverDir -WindowStyle Hidden
            Write-Host "  已启动 $($p.Name)：端口 $($p.Port)" -ForegroundColor Green
        }

        # 聊天代理需要 config.json，有就一起起
        $chatCfg = Join-Path $serverDir "config.json"
        if (Test-Path $chatCfg) {
            $already = Get-CimInstance Win32_Process -Filter "Name='python.exe'" -ErrorAction SilentlyContinue |
                Where-Object { $_.CommandLine -like "*chat_proxy.py*" }
            if (-not $already) {
                Start-Process -FilePath $python -ArgumentList "chat_proxy.py" `
                    -WorkingDirectory $serverDir -WindowStyle Hidden
                Write-Host "  已启动 聊天代理：端口 8081" -ForegroundColor Green
            } else {
                Write-Host "  聊天代理已在运行，未重启" -ForegroundColor DarkGray
            }
        } else {
            Write-Host "  未发现 server\config.json，聊天代理需手动配置后启动" -ForegroundColor Yellow
        }

        Start-Sleep -Milliseconds 900
        Write-Host ""
        Write-Host "  端口检查：" -ForegroundColor Cyan
        foreach ($p in $Ports) {
            $listening = Get-NetTCPConnection -LocalPort $p.Port -State Listen -ErrorAction SilentlyContinue
            if ($listening) {
                Write-Host "    $($p.Port)  $($p.Name)  监听中" -ForegroundColor Green
            } else {
                Write-Host "    $($p.Port)  $($p.Name)  没起来（看下服务端报错）" -ForegroundColor Yellow
            }
        }
    }
}

Write-Host ""
if ($Install) {
    Write-Host "  部署完成！打开站点地址，Ctrl + F5 强刷。" -ForegroundColor Green
} elseif ($Restart) {
    Write-Host "  更新完成，服务已重启。浏览器 Ctrl + F5。" -ForegroundColor Green
} else {
    Write-Host "  文件已更新。若要同时重启服务，加 -Restart。" -ForegroundColor Green
}
Write-Host ""
