@echo off
chcp 65001 >nul
title Painel da loja
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Falta instalar o Node.js. Baixe a versao LTS em https://nodejs.org , instale e abra este arquivo de novo.
  pause
  exit /b
)
if not exist node_modules\ffmpeg-static (
  echo Preparando o painel. Isso acontece so na primeira vez e leva alguns minutos...
  call npm install --omit=dev
)
if not exist .env node scripts\primeira-vez.js
if not exist .env (
  pause
  exit /b
)
start "" http://localhost:3000
call npm start
pause
