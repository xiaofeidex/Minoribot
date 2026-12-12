@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 启动 花花Bot 聊天代理 ...
echo.
python chat_proxy.py --debug
echo.
echo 代理已退出，按任意键关闭窗口
pause >nul