@echo off
setlocal EnableExtensions
chcp 65001 >nul
rem 이 PC의 브라우저 정책을 읽기만 합니다. 아무 설정도 바꾸지 않습니다.
rem 시험용: 첫 번째 인수로 HKLM/HKCU 아래의 정책 위치를 바꿀 수 있습니다.
set "BASE=%~1"
if not defined BASE set "BASE=SOFTWARE\Policies"
echo.
echo  주차 등록 도우미 설치 가능 여부 점검
echo  ------------------------------------
call :check "Edge" "%BASE%\Microsoft\Edge"
call :check "Chrome" "%BASE%\Google\Chrome"
echo.
echo  이 점검은 PC에 저장된 정책만 봅니다. 클라우드로 관리되는 PC는
echo  edge://policy 또는 chrome://policy 화면에서도 확인하세요.
echo.
if "%~1"=="" pause
exit /b 0

:check
set "KEY=%~2"
set "BAD="
set "ASK="
call :read ExtensionDeveloperModeSettings
set "MODE=%VALUE%"
call :read DeveloperToolsAvailability
set "TOOLS=%VALUE%"
if "%MODE%"=="0x1" set "BAD=1"
if not defined MODE if "%TOOLS%"=="0x2" set "BAD=1"
set "LIST="
for %%H in (HKLM HKCU) do reg query "%%H\%KEY%\ExtensionInstallBlocklist" 2>nul | findstr /r /c:"REG_SZ  *\*$" >nul && set "LIST=1"
for %%H in (HKLM HKCU) do reg query "%%H\%KEY%" /v ExtensionSettings >nul 2>nul && set "ASK=1"
for %%H in (HKLM HKCU) do reg query "%%H\%KEY%\ExtensionSettings" >nul 2>nul && set "ASK=1"
echo.
if defined BAD echo  [%~1] 설치 불가: 조직 정책이 개발자 모드를 막고 있습니다.
if defined LIST echo  [%~1] 설치 불가: 조직 정책이 허용하지 않은 확장 프로그램을 막고 있습니다.
if defined BAD exit /b 0
if defined LIST exit /b 0
if defined ASK echo  [%~1] 확인 필요: 확장 프로그램 정책(ExtensionSettings)이 있습니다. 전산 담당자에게 문의하세요.
if defined ASK exit /b 0
echo  [%~1] 설치 가능: 이 PC에서 막는 정책을 찾지 못했습니다.
exit /b 0

:read
set "VALUE="
for %%H in (HKCU HKLM) do for /f "tokens=3" %%V in ('reg query "%%H\%KEY%" /v %1 2^>nul ^| findstr /i "REG_DWORD"') do set "VALUE=%%V"
exit /b 0
