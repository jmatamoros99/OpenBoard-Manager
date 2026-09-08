@echo off
cd /d "%~dp0"
echo ========================================================
echo Updating 'webpage' submodule from C:\-- Dev\papayasfamily.com...
echo ========================================================
git -c protocol.file.allow=always submodule update --init --recursive --remote
echo.
if %ERRORLEVEL% equ 0 (
    echo Submodule updated successfully!
) else (
    echo Error updating submodule. Error code: %ERRORLEVEL%
)
