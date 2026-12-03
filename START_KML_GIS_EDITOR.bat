@echo off
setlocal
cd /d "%~dp0"
set "APP=%~dp0dist\index.html"

if not exist "%APP%" (
  echo dist\index.html not found. Run "npm install" and "npm run build" first.
  pause
  exit /b 1
)

rem Opens the built app as a desktop-style window. No server needed to RUN the app.
for %%B in (
  "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Google\Chrome\Application\chrome.exe"
  "%LocalAppData%\Google\Chrome\Application\chrome.exe"
) do (
  if exist %%B (
    start "KML GIS Editor" %%B --app="file:///%APP:\=/%" --start-maximized
    exit /b
  )
)
start "KML GIS Editor" "%APP%"
endlocal
