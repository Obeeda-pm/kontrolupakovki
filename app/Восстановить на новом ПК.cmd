@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "LOCALAPPDATA=%ProgramData%\KonturPacking"
"%~dp0node.exe" --no-warnings "%~dp0local\backup.mjs" restore-new
pause
