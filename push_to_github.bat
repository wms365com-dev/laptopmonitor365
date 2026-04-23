@echo off
title Push Laptop Monitor 365 Fix to GitHub
cd /d C:\laptop-monitor-365
echo Pushing Laptop Monitor 365 fix to GitHub...
git init
git remote remove origin 2>nul
git remote add origin https://github.com/wms365com-dev/laptopmonitor365.git
git add .
git commit -m "Fix Railway SQLite database directory issue"
git branch -M main
git push -u origin main
pause
