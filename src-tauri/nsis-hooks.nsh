; Called after Tauri has checked that the main window can be closed.
!macro LAT_STOP_GATEWAY
  nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /F /T /IM "hy-mt2-gateway.exe"'
  Pop $0
!macroend

!macro LAT_LOCATE_DATA
  ReadRegStr $LatDataRoot HKCU "Software\LAT" "DataRoot"
  ${If} $LatDataRoot == ""
    StrCpy $LatDataRoot "$INSTDIR\.lat-runtime"
  ${EndIf}
!macroend

; Clean only the data root identified before the user made their choice.
!macro LAT_PURGE_DATA
  nsExec::ExecToLog '"$INSTDIR\hy-mt2-gateway.exe" purge-runtime-data --root "$LatDataRoot"'
  Pop $0
  ${If} $0 != 0
    Abort "$(latCleanupFailed)"
  ${EndIf}
  DeleteRegValue HKCU "Software\LAT" "DataRoot"
  DeleteRegKey /ifempty HKCU "Software\LAT"
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro LAT_STOP_GATEWAY
!macroend

!macro LAT_PURGE_WEBVIEW_PROFILE
  SetShellVarContext current
  RMDir /r "$APPDATA\${BUNDLEID}"
  RMDir /r "$LOCALAPPDATA\${BUNDLEID}"
  ${If} ${FileExists} "$APPDATA\${BUNDLEID}\."
  ${OrIf} ${FileExists} "$LOCALAPPDATA\${BUNDLEID}\."
    Abort "$(latCleanupFailed)"
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ${If} $LatRemoveData = 1
    !insertmacro LAT_PURGE_DATA
    !insertmacro LAT_PURGE_WEBVIEW_PROFILE
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro LAT_STOP_GATEWAY
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode != 1
    !insertmacro LAT_PURGE_DATA
    !insertmacro LAT_PURGE_WEBVIEW_PROFILE
  ${EndIf}
!macroend
