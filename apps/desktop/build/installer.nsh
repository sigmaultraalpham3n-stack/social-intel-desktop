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
;
; Shortcuts page (2026-12-16): a fresh install shows a "Shortcuts" page after the folder page with a ticked
; "Put a Trendscope icon on my desktop" box and a note that the app will show how to pin it to the taskbar (Windows
; doesn't let installers pin apps). Unticking it is remembered in HKCU\Software\Trendscope DesktopShortcut = "0", so
; updates don't bring the icon back; the app's "Add to desktop" button clears that again. Updates skip the page.

!macro customPageAfterChangeDir
  !include nsDialogs.nsh
  Var tsDesktopBox

  Page custom tsShortcutsPage tsShortcutsLeave

  Function tsShortcutsPage
    ${if} ${isUpdated}
      Abort
    ${endIf}
    !insertmacro MUI_HEADER_TEXT "Shortcuts" "Choose where Trendscope shows up so it's easy to open."
    nsDialogs::Create 1018
    Pop $0
    ${if} $0 == error
      Abort
    ${endIf}
    ${NSD_CreateCheckbox} 0 0 100% 14u "Put a Trendscope icon on my desktop"
    Pop $tsDesktopBox
    ReadRegStr $1 HKCU "Software\Trendscope" "DesktopShortcut"
    ${if} $1 != "0"
      ${NSD_Check} $tsDesktopBox
    ${endIf}
    ${NSD_CreateLabel} 0 22u 100% 12u "Trendscope is always added to the Start menu."
    Pop $0
    ${NSD_CreateLabel} 0 44u 100% 40u "Want it on your taskbar too? When Trendscope opens, it shows you how: right-click its icon on the taskbar and choose Pin to taskbar. Windows only lets you do that step yourself."
    Pop $0
    nsDialogs::Show
  FunctionEnd

  Function tsShortcutsLeave
    ${NSD_GetState} $tsDesktopBox $0
    ${if} $0 == ${BST_CHECKED}
      DeleteRegValue HKCU "Software\Trendscope" "DesktopShortcut"
    ${else}
      WriteRegStr HKCU "Software\Trendscope" "DesktopShortcut" "0"
    ${endIf}
  FunctionEnd
!macroend

!macro customInstall
  ; "0" = the person unticked the desktop icon on the Shortcuts page (or in an earlier install): respect that.
  ReadRegStr $R9 HKCU "Software\Trendscope" "DesktopShortcut"
  ${if} $R9 == "0"
    WinShell::UninstShortcut "$newDesktopLink"
    Delete "$newDesktopLink"
  ${else}
    ${ifNot} ${isNoDesktopShortcut}
      CreateShortCut "$newDesktopLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
      ClearErrors
      WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
    ${endIf}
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
