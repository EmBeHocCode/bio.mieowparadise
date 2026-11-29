@echo off
cd /d "%~dp0.."
node deploy\update-owner-location.cjs
pause
