# 一键覆盖更新：解压新包到站点目录，可选重启联机服务
# 用法（在服务器上，把 zip 和这个脚本放同一个文件夹）：
#   powershell -ExecutionPolicy Bypass -File update.ps1
#   powershell -ExecutionPolicy Bypass -File update.ps1 -Zip D:\huahua-site.zip
#   powershell -ExecutionPolicy Bypass -File update.ps1 -Restart

param(
    [string]$Zip = "",
    [string]$Target = "C:\huahua",
    [switch]$Restart
)

$ErrorActionPreference = "Stop"

# ---- 找压缩包 ----
if (-not $Zip) {
    $candidates = @(
        (Join-Path $PSScriptRoot "huahua-site.zip"),
        (Join-Path $PSScriptRoot "..\deploy\huahua-site.zip"),
        (Join-Path $env:USERPROFILE "Desktop\huahua-site.zip"),
        (Join-Path $env:USERPROFILE "Downloads\huahua-site.zip")
    )
    foreach ($c in $candidates) {
        if (Test-Path $c) { $Zip = (Resolve-Path $c).Path; break }
    }
}
if (-not $Zip -or -not (Test-Path $Zip)) {
    Write-Host "找不到 huahua-site.zip，请用 -Zip 指定路径" -ForegroundColor Red
    exit 1
}

Write-Host "==> 压缩包：$Zip" -ForegroundColor Cyan
Write-Host "==> 目标目录：$Target" -ForegroundColor Cyan

if (-not (Test-Path $Target)) {
    New-Item -ItemType Directory -Path $Target -Force | Out-Null
}

# ---- 备份 config.json（zip 里没有它）----
$cfg = Join-Path $Target "server\config.json"
$cfgBackup = $null
if (Test-Path $cfg) {
    $cfgBackup = [System.IO.Path]::GetTempFileName()
    Copy-Item $cfg $cfgBackup -Force
    Write-Host "==> 已临时备份 server\config.json" -ForegroundColor DarkGray
}

# ---- 解压覆盖（-Force 会直接替换同名文件）----
Write-Host "==> 正在解压覆盖…" -ForegroundColor Cyan
Expand-Archive -Path $Zip -DestinationPath $Target -Force

if ($cfgBackup) {
    Copy-Item $cfgBackup $cfg -Force
    Remove-Item $cfgBackup -Force
    Write-Host "==> 已恢复 server\config.json" -ForegroundColor DarkGray
}

Write-Host "==> 网站文件已更新" -ForegroundColor Green

# ---- 可选：重启联机服务 ----
if ($Restart) {
    $serverDir = Join-Path $Target "server"
    $python = (Get-Command python -ErrorAction SilentlyContinue)
    if (-not $python) {
        Write-Host "找不到 python，跳过重启。请手动运行 server 下的服务。" -ForegroundColor Yellow
    } else {
        foreach ($name in @("gomoku_ws", "doudizhu_ws")) {
            Get-CimInstance Win32_Process -Filter "Name='python.exe'" |
                Where-Object { $_.CommandLine -like "*$name.py*" } |
                ForEach-Object {
                    Write-Host "==> 停止旧进程：$name (PID $($_.ProcessId))" -ForegroundColor DarkGray
                    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
                }
        }
        Start-Sleep -Milliseconds 500

        Start-Process -FilePath $python.Source `
            -ArgumentList "gomoku_ws.py", "--port", "8082" `
            -WorkingDirectory $serverDir -WindowStyle Hidden
        Start-Process -FilePath $python.Source `
            -ArgumentList "doudizhu_ws.py", "--port", "8083" `
            -WorkingDirectory $serverDir -WindowStyle Hidden

        Start-Sleep -Milliseconds 800
        Write-Host "==> 已重启：五子棋 8082 / 斗地主 8083" -ForegroundColor Green
        Write-Host "    （聊天代理 chat_proxy.py 不受影响，需要时单独重启）" -ForegroundColor DarkGray
    }
}

Write-Host ""
Write-Host "完成！浏览器按 Ctrl + F5 强刷即可。" -ForegroundColor Green
