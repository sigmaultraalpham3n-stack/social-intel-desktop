; Extra installer steps for Trendscope (electron-builder includes this file via nsis.include).
;
; Desktop shortcut that survives updates:
;  - Updates started from inside the app run the installer with --updated, so the old version's uninstaller is
;    told to keep shortcuts and the shortcut never disappears (it keeps its spot on the desktop).
;  - Whatever path got us here (in-app update, double-clicking a downloaded installer, repairing an install),
;    this step writes "Trendscope.lnk" on the desktop again, pointing at the freshly installed exe and its icon.
;    Writing over an existing shortcut keeps its name and position; a missing or broken one is recreated.
;  - The app was called "Social Intel" before 0.2.1. electron-builder renames a kept "Social Intel.lnk" to
;    "Trendscope.lnk" (same spot on the desktop); any "Social Intel" shortcut still left over points at the old
;    exe, so it is deleted here and people never see two icons. The Start menu entry is rewritten the same way.
;  - Finally it asks Windows to refresh its icon cache so the new icon shows without a restart.

!macro customInstall
  ${ifNot} ${isNoDesktopShortcut}
    CreateShortCut "$newDesktopLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
  ${endIf}
  CreateShortCut "$newStartMenuLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
  ClearErrors
  WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"

  ; Old name (before 0.2.1). Only touch these when the new name is different, so a repair never deletes itself.
  ${if} "$newDesktopLink" != "$DESKTOP\Social Intel.lnk"
    Delete "$DESKTOP\Social Intel.lnk"
  ${endIf}
  ${if} "$newStartMenuLink" != "$SMPROGRAMS\Social Intel.lnk"
    Delete "$SMPROGRAMS\Social Intel.lnk"
  ${endIf}
  ; The old exe if an earlier version left it behind in the same folder.
  ${if} "$appExe" != "$INSTDIR\Social Intel.exe"
    Delete "$INSTDIR\Social Intel.exe"
  ${endIf}
  ClearErrors

  ; Refresh shell icons (Windows 10/11). Harmless if it is missing.
  nsExec::Exec '"$SYSDIR\ie4uinit.exe" -show'
  Pop $0
  System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
!macroend
