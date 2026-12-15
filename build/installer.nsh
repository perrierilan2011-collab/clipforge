; ClipForge NSIS customisations
; Adds the branded welcome page before the install options. The sidebar and
; header bitmaps are provided by electron-builder (build/installer*.bmp).

!macro customWelcomePage
  !insertmacro MUI_PAGE_WELCOME
!macroend
