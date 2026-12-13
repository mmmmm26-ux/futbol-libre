@echo off
rem Asistente de instalacion de Cartoon Studio. Doble clic para empezar.
title Cartoon Studio - Instalacion
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalar.ps1"
if errorlevel 1 pause
