@echo off
setlocal
cd /d "%~dp0"
python -c "import factorlab.service" 2>nul
if errorlevel 1 (
  echo Install the project dependencies first.
  echo python -m pip install -r requirements.txt
  pause
  exit /b 1
)
echo Financial factor workbench
echo Open http://127.0.0.1:8791/workbench.html
echo Close this terminal or press Ctrl+C to stop the local server.
python -X utf8 -m factorlab.service --port 8791
