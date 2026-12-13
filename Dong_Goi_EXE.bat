@echo off
chcp 65001 >nul
title Dong goi AppBienMuc Mini
cd /d "%~dp0"
where python >nul 2>nul && (python dong_goi.py & goto :end)
where py >nul 2>nul && (py dong_goi.py & goto :end)
echo [LOI] Chua cai Python 3: https://www.python.org
:end
pause
