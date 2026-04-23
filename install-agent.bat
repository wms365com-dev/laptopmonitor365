@echo off
title Install Laptop Monitor Agent

echo ==========================================
echo Installing Laptop Monitor Agent...
echo ==========================================

set SCRIPT_PATH=C:\laptop-monitor-365\agent.ps1

if not exist C:\laptop-monitor-365 (
    mkdir C:\laptop-monitor-365
)

echo Copy your agent.ps1 to C:\laptop-monitor-365 before continuing.
pause

echo Creating scheduled task...

schtasks /create ^
 /sc minute ^
 /mo 5 ^
 /tn "LaptopMonitor365" ^
 /tr "powershell -ExecutionPolicy Bypass -WindowStyle Hidden -File %SCRIPT_PATH%" ^
 /rl highest ^
 /f

echo.
echo ==========================================
echo INSTALL COMPLETE
echo Runs every 5 minutes silently
echo ==========================================
pause