@echo off
title Push Laptop Monitor 365 to GitHub

echo ==========================================
echo Pushing project to GitHub...
echo ==========================================

cd /d C:\laptop-monitor-365

echo.
echo Initializing Git (if not already)...
git init

echo.
echo Adding remote repo...
git remote remove origin 2>nul
git remote add origin https://github.com/wms365com-dev/laptopmonitor365.git

echo.
echo Adding all files...
git add .

echo.
echo Committing changes...
git commit -m "Initial commit - Laptop Monitor 365"

echo.
echo Setting branch to main...
git branch -M main

echo.
echo Pushing to GitHub...
git push -u origin main

echo.
echo ==========================================
echo DONE!
echo ==========================================
pause