@echo off
setlocal enabledelayedexpansion

cd /d "%~dp0"

set "PYTHON_EXE=.venv\Scripts\python.exe"
if not exist "%PYTHON_EXE%" (
    set "PYTHON_EXE=python"
)

echo ============================================================================
echo [1/3] Python compiler, semantic ^& night-mode tests (unittest)
echo ============================================================================
"%PYTHON_EXE%" -m unittest discover -s tests -v
if errorlevel 1 (
    echo.
    echo [FAIL] Python tests failed!
    if not defined NO_PAUSE pause
    exit /b 1
)

echo.
echo ============================================================================
echo [2/3] GUI TypeScript check ^& Vite production build
echo ============================================================================
pushd gui
call npm run build
if errorlevel 1 (
    popd
    echo.
    echo [FAIL] GUI build failed!
    if not defined NO_PAUSE pause
    exit /b 1
)

echo.
echo ============================================================================
echo [3/3] GUI Simulation Regression ^& 64-Scenario 10-Cycle Matrix
echo       (2 maps x 4 speeds x 4 traffic profiles x 2 signal modes)
echo ============================================================================
call npm test
set "TEST_EXIT=%ERRORLEVEL%"
popd

if not "%TEST_EXIT%"=="0" (
    echo.
    echo [FAIL] GUI simulation tests failed!
    if not defined NO_PAUSE pause
    exit /b %TEST_EXIT%
)

echo.
echo ============================================================================
echo [PASS] All Python, TypeScript/Vite build, and 64-scenario simulation tests OK!
echo ============================================================================
if not defined NO_PAUSE pause
exit /b 0
