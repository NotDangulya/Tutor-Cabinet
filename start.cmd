@echo off
chcp 65001 >nul
cd /d "%~dp0"

set "NODE=C:\Users\NotDangulya_\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
set "PNPM=C:\Users\NotDangulya_\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\pnpm\bin\pnpm.mjs"

if not exist "%NODE%" (
  echo.
  echo Не найден Node.js по пути:
  echo   %NODE%
  echo Запустите приложение из DeepSeek Harness или установите Node.js.
  echo.
  pause
  exit /b 1
)

echo Запускаю приложение: http://127.0.0.1:5173/
echo Чтобы остановить — закройте это окно или нажмите Ctrl+C.
echo.

start "" /b cmd /c "timeout /t 4 >nul & start http://127.0.0.1:5173/"
"%NODE%" "%PNPM%" dev

pause
