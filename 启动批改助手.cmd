@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  py -3 -m venv .venv || goto failed
)
if not exist ".venv\installed" (
  .venv\Scripts\python.exe -m pip install -r requirements.txt || goto failed
  echo OK>.venv\installed
)
.venv\Scripts\python.exe local.py
:failed
pause
