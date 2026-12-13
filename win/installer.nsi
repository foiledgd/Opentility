; Build through build_installer.py. Only the application and its own shortcuts
; are installed; browser profiles, keyboard settings and drivers are untouched.
Unicode true
RequestExecutionLevel user
ManifestDPIAware true
SetCompressor /SOLID lzma
SetCompressorDictSize 32
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "Sections.nsh"
!include "x64.nsh"

!ifndef APP_SOURCE
  !error "Use python win/build_installer.py"
!endif
!define APP_MUTEX "Local\Attackting-window-56868-v5"
!define SETUP_MUTEX "Local\Opentility-per-user-setup-v1"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Opentility"
!define INSTALL_KEY "Software\Opentility\Installation"
!define INSTALL_ID "Opentility.UserInstallation.v1"
Name "Opentility"
OutFile "${SETUP_OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\Opentility"
BrandingText "Opentility ${APP_VERSION}"
VIProductVersion "${APP_VERSION}.0"
VIAddVersionKey /LANG=1033 "ProductName" "Opentility Setup"
VIAddVersionKey /LANG=1033 "FileDescription" "Opentility per-user installer"
VIAddVersionKey /LANG=1033 "FileVersion" "${APP_VERSION}"
VIAddVersionKey /LANG=1033 "ProductVersion" "${APP_VERSION}"
VIAddVersionKey /LANG=1033 "LegalCopyright" "Opentility contributors"
VIAddVersionKey /LANG=1033 "OriginalFilename" "Opentility-Setup.exe"
!define MUI_ICON "${APP_ICON}"
!define MUI_UNICON "${APP_ICON}"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Install Opentility"
!define MUI_WELCOMEPAGE_TEXT "Install Opentility for your Windows account.$\r$\n$\r$\nYour saved profiles and keyboard settings are kept when installing or updating.$\r$\n$\r$\nClose Opentility before continuing."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION LaunchApp
!define MUI_FINISHPAGE_RUN_TEXT "Open Opentility"
!define MUI_FINISHPAGE_TEXT "Opentility is installed.$\r$\n$\r$\nOpen it from the Start menu. Your profiles and keyboard settings have been kept."
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "Remove Opentility from this Windows account? Your profiles and keyboard settings will be kept."
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Var SetupMutex

Section "Opentility (required)" Core
  SectionIn RO
  Call CheckAppClosed
  Call CheckInstallPaths
  SetOutPath "$INSTDIR"
  SetOverwrite on
  ; Recover the previous payload if an earlier installation was interrupted.
  IfFileExists "$INSTDIR\Opentility.exe" payload_stage
  IfFileExists "$INSTDIR\Opentility.previous.exe" 0 payload_stage
    ClearErrors
    Rename "$INSTDIR\Opentility.previous.exe" "$INSTDIR\Opentility.exe"
    IfErrors install_failed
  payload_stage:
  ClearErrors
  Delete "$INSTDIR\Opentility.installing.exe"
  IfErrors install_failed
  File /oname=Opentility.installing.exe "${APP_SOURCE}"
  IfErrors install_failed
  IfFileExists "$INSTDIR\Opentility.exe" 0 payload_commit
    ClearErrors
    Delete "$INSTDIR\Opentility.previous.exe"
    IfErrors install_failed
    Rename "$INSTDIR\Opentility.exe" "$INSTDIR\Opentility.previous.exe"
    IfErrors install_failed
  payload_commit:
  ClearErrors
  Rename "$INSTDIR\Opentility.installing.exe" "$INSTDIR\Opentility.exe"
  IfErrors payload_rollback
  ClearErrors
  Delete "$INSTDIR\Uninstall.exe"
  IfErrors install_failed
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  IfErrors install_failed
  Delete "$INSTDIR\installation.ini"
  IfErrors install_failed
  WriteINIStr "$INSTDIR\installation.ini" "Application" "Id" "${INSTALL_ID}"
  IfErrors install_failed
  WriteRegStr HKCU "${INSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "Opentility"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "Opentility contributors"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" '"$INSTDIR\Opentility.exe",0'
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegStr HKCU "${UNINSTALL_KEY}" "URLInfoAbout" "https://opentility.kamiliscool.com/"
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "EstimatedSize" ${APP_SIZE_KB}
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1
  IfErrors install_failed
  CreateDirectory "$SMPROGRAMS\Opentility"
  CreateShortcut "$SMPROGRAMS\Opentility\Opentility.lnk" "$INSTDIR\Opentility.exe" "" "$INSTDIR\Opentility.exe" 0
  CreateShortcut "$SMPROGRAMS\Opentility\Uninstall Opentility.lnk" "$INSTDIR\Uninstall.exe"
  Delete "$INSTDIR\Opentility.previous.exe"
  Goto install_done
  payload_rollback:
    Rename "$INSTDIR\Opentility.previous.exe" "$INSTDIR\Opentility.exe"
  install_failed:
    Delete "$INSTDIR\Opentility.installing.exe"
    SetErrorLevel 5
    MessageBox MB_OK|MB_ICONSTOP "Opentility could not be installed. Close the app and check that this Windows account can write to $INSTDIR, then run Setup again." /SD IDOK
    Abort
  install_done:
SectionEnd

Section "Desktop shortcut" Desktop
  CreateShortcut "$DESKTOP\Opentility.lnk" "$INSTDIR\Opentility.exe" "" "$INSTDIR\Opentility.exe" 0
SectionEnd

Section -RememberChoices
  SectionGetFlags ${Desktop} $0
  IntOp $0 $0 & ${SF_SELECTED}
  WriteRegDWORD HKCU "${INSTALL_KEY}" "DesktopShortcut" $0
  ${If} $0 == 0
    Delete "$DESKTOP\Opentility.lnk"
  ${EndIf}
SectionEnd

Section "Uninstall"
  Call un.CheckAppClosed
  Call un.CheckInstallPaths
  ; Only explicit installer-owned files. Never recurse into a data directory.
  ClearErrors
  Delete "$INSTDIR\Opentility.exe"
  IfErrors uninstall_failed
  Delete "$INSTDIR\Opentility.previous.exe"
  Delete "$INSTDIR\Opentility.installing.exe"
  Delete "$SMPROGRAMS\Opentility\Opentility.lnk"
  Delete "$SMPROGRAMS\Opentility\Uninstall Opentility.lnk"
  RMDir "$SMPROGRAMS\Opentility"
  Delete "$DESKTOP\Opentility.lnk"
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  DeleteRegKey HKCU "${INSTALL_KEY}"
  Delete "$INSTDIR\installation.ini"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Goto uninstall_done
  uninstall_failed:
    SetErrorLevel 5
    MessageBox MB_OK|MB_ICONSTOP "Opentility is still in use. Close it and try uninstalling again." /SD IDOK
    Abort
  uninstall_done:
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${Core} "The application and Start menu shortcuts. Installs for your Windows account."
  !insertmacro MUI_DESCRIPTION_TEXT ${Desktop} "Add a shortcut on your desktop."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

; Use the same app instance mutex as launcher.c. Never terminate the browser or
; a process by filename: let closing the app release input and controller state.
!macro CheckAppClosed PREFIX
Function ${PREFIX}CheckAppClosed
  Push $0
  Push $1
  Push $2
  StrCpy $2 20
  app_check:
    System::Call 'kernel32::OpenMutexW(i 0x100000, i 0, w "${APP_MUTEX}") p.r0 ?e'
    Pop $1
    ${If} $0 != 0
      System::Call 'kernel32::CloseHandle(p r0)'
    ${ElseIf} $1 == 2
      Goto app_closed
    ${EndIf}
    IntOp $2 $2 - 1
    ${If} $2 > 0
      Sleep 250
      Goto app_check
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Close all Opentility app windows, wait a moment, then choose Retry. Your settings are kept." /SD IDCANCEL IDRETRY app_retry
    SetErrorLevel 5
    Quit
  app_retry:
    StrCpy $2 20
    Goto app_check
  app_closed:
  Pop $2
  Pop $1
  Pop $0
FunctionEnd
!macroend
!insertmacro CheckAppClosed ""
!insertmacro CheckAppClosed "un."

; Refuse redirected install files/folders. Never write through an existing
; symbolic link or junction just because it has the expected filename.
!macro CheckPlainPath PATH
  System::Call 'kernel32::GetFileAttributesW(w "${PATH}") i.r0 ?e'
  Pop $1
  ${If} $0 == -1
    ${If} $1 != 2
    ${AndIf} $1 != 3
      Goto unsafe_install_path
    ${EndIf}
  ${Else}
    IntOp $0 $0 & 0x400
    ${If} $0 != 0
      Goto unsafe_install_path
    ${EndIf}
  ${EndIf}
!macroend
!macro CheckInstallPaths PREFIX
Function ${PREFIX}CheckInstallPaths
  Push $0
  Push $1
  !insertmacro CheckPlainPath "$LOCALAPPDATA\Programs"
  !insertmacro CheckPlainPath "$INSTDIR"
  !insertmacro CheckPlainPath "$INSTDIR\Opentility.exe"
  !insertmacro CheckPlainPath "$INSTDIR\Opentility.previous.exe"
  !insertmacro CheckPlainPath "$INSTDIR\Opentility.installing.exe"
  !insertmacro CheckPlainPath "$INSTDIR\Uninstall.exe"
  !insertmacro CheckPlainPath "$INSTDIR\installation.ini"
  Pop $1
  Pop $0
  Return
  unsafe_install_path:
    SetErrorLevel 5
    MessageBox MB_OK|MB_ICONSTOP "The Opentility install folder contains a redirected or inaccessible path. Setup cannot safely change it. Restore a normal, writable folder at $INSTDIR, then try again." /SD IDOK
    Quit
FunctionEnd
!macroend
!insertmacro CheckInstallPaths ""
!insertmacro CheckInstallPaths "un."

!macro SetupLock
  System::Call 'kernel32::CreateMutexW(p 0, i 0, w "${SETUP_MUTEX}") p.r0 ?e'
  Pop $1
  ${If} $0 == 0
  ${OrIf} $1 == 183
    MessageBox MB_OK|MB_ICONEXCLAMATION "Another Opentility installer or uninstaller is already running." /SD IDOK
    SetErrorLevel 1618
    Quit
  ${EndIf}
  StrCpy $SetupMutex $0
!macroend

Function .onInit
  SetShellVarContext current
  SetRegView 64
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "Opentility requires 64-bit Windows." /SD IDOK
    SetErrorLevel 1633
    Quit
  ${EndIf}
  ; Deliberately ignore /D and registry overrides. Fixed per-user install scope.
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\Opentility"
  !insertmacro SetupLock
  Call CheckInstallPaths
  ClearErrors
  ReadRegDWORD $0 HKCU "${INSTALL_KEY}" "DesktopShortcut"
  ${IfNot} ${Errors}
  ${AndIf} $0 == 0
    !insertmacro UnselectSection ${Desktop}
  ${EndIf}
FunctionEnd

Function un.onInit
  SetShellVarContext current
  SetRegView 64
  ; A copied or redirected uninstaller must not delete another directory.
  StrCpy $0 "$LOCALAPPDATA\Programs\Opentility"
  ${If} $INSTDIR != $0
    SetErrorLevel 5
    MessageBox MB_OK|MB_ICONSTOP "Run the Opentility uninstaller from Windows Installed apps." /SD IDOK
    Quit
  ${EndIf}
  Call un.CheckInstallPaths
  ReadINIStr $1 "$INSTDIR\installation.ini" "Application" "Id"
  ${If} $1 != "${INSTALL_ID}"
    SetErrorLevel 5
    MessageBox MB_OK|MB_ICONSTOP "This folder is not an Opentility installation. No files were removed." /SD IDOK
    Quit
  ${EndIf}
  !insertmacro SetupLock
FunctionEnd

Function LaunchApp
  SetOutPath "$INSTDIR"
  Exec '"$INSTDIR\Opentility.exe"'
FunctionEnd
