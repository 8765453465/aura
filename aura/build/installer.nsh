!include "${BUILD_RESOURCES_DIR}\installer-pages.nsh"

; Registers Aura with Windows as a browser so it shows up in
; Settings > Apps > Default apps. Windows only lets the user pick the default.
!macro customInstall
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\Aura" "" "Aura"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\Aura\DefaultIcon" "" "$INSTDIR\Aura.exe,0"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\Aura\shell\open\command" "" '"$INSTDIR\Aura.exe"'
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\Aura\Capabilities" "ApplicationName" "Aura"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\Aura\Capabilities" "ApplicationIcon" "$INSTDIR\Aura.exe,0"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\Aura\Capabilities" "ApplicationDescription" "A calm, private browser for Windows"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\Aura\Capabilities\StartMenu" "StartMenuInternet" "Aura"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\Aura\Capabilities\URLAssociations" "http" "AuraHTML"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\Aura\Capabilities\URLAssociations" "https" "AuraHTML"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\Aura\Capabilities\FileAssociations" ".htm" "AuraHTML"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\Aura\Capabilities\FileAssociations" ".html" "AuraHTML"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\Aura\Capabilities\FileAssociations" ".xhtml" "AuraHTML"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\Aura\Capabilities\FileAssociations" ".pdf" "AuraHTML"
  WriteRegStr SHCTX "Software\Clients\StartMenuInternet\Aura\Capabilities\FileAssociations" ".svg" "AuraHTML"
  WriteRegStr SHCTX "Software\Classes\AuraHTML" "" "Aura Document"
  WriteRegStr SHCTX "Software\Classes\AuraHTML" "FriendlyTypeName" "Aura Document"
  WriteRegStr SHCTX "Software\Classes\AuraHTML\Application" "ApplicationName" "Aura"
  WriteRegStr SHCTX "Software\Classes\AuraHTML\Application" "ApplicationIcon" "$INSTDIR\Aura.exe,0"
  WriteRegStr SHCTX "Software\Classes\AuraHTML\DefaultIcon" "" "$INSTDIR\Aura.exe,0"
  WriteRegStr SHCTX "Software\Classes\AuraHTML\shell\open\command" "" '"$INSTDIR\Aura.exe" "%1"'
  WriteRegStr SHCTX "Software\RegisteredApplications" "Aura" "Software\Clients\StartMenuInternet\Aura\Capabilities"
  ; Tell Explorer the associations changed.
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  DeleteRegKey SHCTX "Software\Clients\StartMenuInternet\Aura"
  DeleteRegKey SHCTX "Software\Classes\AuraHTML"
  DeleteRegValue SHCTX "Software\RegisteredApplications" "Aura"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
