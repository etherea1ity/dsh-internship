@echo off
cd /d "%~dp0"
node scripts\start-b2-web.mjs
if errorlevel 1 pause
