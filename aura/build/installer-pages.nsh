; Aura's own welcome, finish and uninstall pages (text and artwork in place of the stock wizard).

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Welcome to Aura"
  !define MUI_WELCOMEPAGE_TITLE_3LINES
  !define MUI_WELCOMEPAGE_TEXT "A calm, private browser for Windows.$\r$\n$\r$\nAds and trackers are blocked from the first page you open, and nothing about your browsing is sent anywhere.$\r$\n$\r$\nSetup takes less than a minute. Click Next to continue."
  !insertmacro MUI_PAGE_WELCOME
!macroend

!macro customFinishPage
  Function StartApp
    ${if} ${isUpdated}
      StrCpy $1 "--updated"
    ${else}
      StrCpy $1 ""
    ${endif}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd
  !define MUI_FINISHPAGE_TITLE "Aura is ready"
  !define MUI_FINISHPAGE_TITLE_3LINES
  !define MUI_FINISHPAGE_TEXT "Aura is installed. You'll find it in the Start menu and on your desktop.$\r$\n$\r$\nWhen it opens, a short welcome helps you pick a look, bring over your bookmarks and choose a search engine."
  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_TEXT "Open Aura now"
  !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  !insertmacro MUI_PAGE_FINISH
!macroend

!macro customUnWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Uninstall Aura"
  !define MUI_WELCOMEPAGE_TEXT "This removes Aura from this PC.$\r$\n$\r$\nYour bookmarks, history and settings are kept in your user folder, so they'll be there if you install Aura again.$\r$\n$\r$\nClick Next to continue."
  !insertmacro MUI_UNPAGE_WELCOME
!macroend
