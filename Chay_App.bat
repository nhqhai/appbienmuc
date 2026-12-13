@echo off
chcp 65001 >nul
cd /d "%~dp0"
where python >nul 2>nul && (python run_app.py & goto :end)
py run_app.py
:end
