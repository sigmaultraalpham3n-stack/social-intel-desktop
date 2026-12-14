; Extra installer steps for Social Intel (electron-builder includes this file via nsis.include).
;
; Desktop shortcut that survives updates:
;  - Updates started from inside the app run the installer with --updated, so the old version's uninstaller is
;    told to keep shortcuts and the shortcut never disappears (it keeps its spot on the desktop).
;  - Whatever path got us here (in-app update, double-clicking a downloaded installer, repairing an install),
;    this step writes "Social Intel.lnk" on the desktop again, pointing at the freshly installed exe and its icon.
;    Writing over an existing shortcut keeps its name and position; a missing or broken one is recreated.
;  - Finally it asks Windows to refresh its icon cache so the new icon shows without a restart.

!macro customInstall
  ${ifNot} ${isNoDesktopShortcut}
    CreateShortCut "$newDesktopLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
  ${endIf}
  ; Refresh shell icons (Windows 10/11). Harmless if it is missing.
  nsExec::Exec '"$SYSDIR\ie4uinit.exe" -show'
  Pop $0
  System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
!macroend
