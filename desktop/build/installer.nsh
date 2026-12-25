; Helium Windows NSIS Installer Theme
; Styled to seamlessly match desktop/build/installerSidebar.bmp and installerHeader.bmp (#14161B).

!macro customHeader
  !ifndef MUI_BGCOLOR
    !define MUI_BGCOLOR "14161B"
  !endif
  !ifndef MUI_TEXTCOLOR
    !define MUI_TEXTCOLOR "E8ECF2"
  !endif
  !ifndef MUI_HEADER_TRANSPARENT_TEXT
    !define MUI_HEADER_TRANSPARENT_TEXT
  !endif
  !ifndef MUI_INSTFILESPAGE_COLORS
    !define MUI_INSTFILESPAGE_COLORS "E8ECF2 14161B"
  !endif
!macroend
