; ClipForge NSIS customisations
; Fully branded obsidian/ember installer:
;  - Full-window branded welcome page (no default NSIS welcome layout)
;  - Full-window setup page asking for the usage profile (AI models) and the
;    maximum output quality, over a branded sidebar background
;  - Choices are written to %APPDATA%\ClipForge\installer-prefs.json and
;    applied at first launch.

!ifndef BUILD_UNINSTALLER
  !include MUI2.nsh
  !include nsDialogs.nsh
  !include FileFunc.nsh

  Var CFProfile
  Var CFQuality
  Var CFProfileList
  Var CFQualityList
  Var CFUpdated
  Var CFWelcomeImage
  Var CFWelcomeHandle
  Var CFPrefsImage
  Var CFPrefsHandle
  Var CFFont

  ; Detect update mode (--updated) without requiring the StdUtils plugin.
  Function CFComputeUpdated
    Push $0
    Push $1
    Push $2
    Push $3
    Push $4
    Push $5
    ${GetParameters} $0
    StrCpy $1 "--updated"
    StrLen $2 $0
    StrLen $3 $1
    StrCpy $4 0
    StrCpy $CFUpdated "0"
    StrCmp $2 0 CFComputeUpdatedDone
    CFComputeUpdatedLoop:
      IntCmp $4 $2 CFComputeUpdatedDone
      StrCpy $5 $0 $3 $4
      StrCmp $5 $1 CFComputeUpdatedFound
      IntOp $4 $4 + 1
      Goto CFComputeUpdatedLoop
    CFComputeUpdatedFound:
      StrCpy $CFUpdated "1"
    CFComputeUpdatedDone:
    Pop $5
    Pop $4
    Pop $3
    Pop $2
    Pop $1
    Pop $0
  FunctionEnd
!endif

; Branded full-window welcome page (replaces the default NSIS welcome layout).
!macro customWelcomePage
  !ifndef BUILD_UNINSTALLER
    Page custom CFWelcomeCreate CFWelcomeLeave
  !endif
!macroend

!macro customInit
  !ifndef BUILD_UNINSTALLER
    StrCpy $CFProfile "balanced"
    StrCpy $CFQuality "1080p"
  !endif
!macroend

!macro customPageAfterChangeDir
  !ifndef BUILD_UNINSTALLER
    Page custom ClipForgePrefsCreate ClipForgePrefsLeave
  !endif
!macroend

!ifndef BUILD_UNINSTALLER
Function CFWelcomeCreate
  InitPluginsDir
  File "/oname=$PLUGINSDIR\cf-welcome.bmp" "${BUILD_RESOURCES_DIR}\installerWelcome.bmp"

  nsDialogs::Create 1044
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}

  SetCtlColors $0 "" 0x0E0B0C
  Call muiPageLoadFullWindow

  ${NSD_CreateBitmap} 0 0 330u 193u ""
  Pop $CFWelcomeImage
  ${NSD_SetStretchedImage} $CFWelcomeImage "$PLUGINSDIR\cf-welcome.bmp" $CFWelcomeHandle

  nsDialogs::Show

  ${NSD_FreeImage} $CFWelcomeHandle
  Call muiPageUnloadFullWindow
FunctionEnd

Function CFWelcomeLeave
FunctionEnd

Function ClipForgePrefsCreate
  Call CFComputeUpdated
  ${If} $CFUpdated == "1"
    Abort
  ${EndIf}

  InitPluginsDir
  File "/oname=$PLUGINSDIR\cf-prefs.bmp" "${BUILD_RESOURCES_DIR}\installerPrefsBg.bmp"

  nsDialogs::Create 1044
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}

  ; Obsidian main area: RGB(15,14,18) => COLORREF 0x120E0F.
  SetCtlColors $0 "" 0x120E0F
  Call muiPageLoadFullWindow

  ${NSD_CreateBitmap} 0 0 330u 193u ""
  Pop $CFPrefsImage
  ${NSD_SetStretchedImage} $CFPrefsImage "$PLUGINSDIR\cf-prefs.bmp" $CFPrefsHandle

  ; Kicker
  CreateFont $CFFont "Segoe UI" 9 700
  ${NSD_CreateLabel} 94u 9u 212u 9u "CONFIGURATION"
  Pop $0
  SetCtlColors $0 0x8AB0FF 0x120E0F
  SendMessage $0 ${WM_SETFONT} $CFFont 1

  ; Title
  CreateFont $CFFont "Segoe UI" 18 700
  ${NSD_CreateLabel} 94u 17u 212u 15u "Configurons ClipForge."
  Pop $0
  SetCtlColors $0 0xEEF3F7 0x120E0F
  SendMessage $0 ${WM_SETFONT} $CFFont 1

  ; Subtitle
  CreateFont $CFFont "Segoe UI" 9 400
  ${NSD_CreateLabel} 94u 34u 212u 17u "Choisissez votre profil d'utilisation et la qualité maximale de vos clips."
  Pop $0
  SetCtlColors $0 0xA1ACB5 0x120E0F
  SendMessage $0 ${WM_SETFONT} $CFFont 1

  ; Profile label
  CreateFont $CFFont "Segoe UI" 9 700
  ${NSD_CreateLabel} 94u 53u 212u 9u "PROFIL D'UTILISATION (MODÈLES IA)"
  Pop $0
  SetCtlColors $0 0xC4D9FF 0x120E0F
  SendMessage $0 ${WM_SETFONT} $CFFont 1

  ; Profile dropdown
  CreateFont $CFFont "Segoe UI" 11 400
  ${NSD_CreateDropList} 94u 63u 204u 62u ""
  Pop $CFProfileList
  SendMessage $CFProfileList ${WM_SETFONT} $CFFont 1
  ${NSD_CB_AddString} $CFProfileList "Équilibré (recommandé) — ~4,5 Go"
  ${NSD_CB_AddString} $CFProfileList "Rapide / PC léger — ~3,2 Go"
  ${NSD_CB_AddString} $CFProfileList "Qualité maximale — ~9,3 Go"
  ${NSD_CB_AddString} $CFProfileList "Sans analyse IA — ~0,8 Go"
  ${If} $CFProfile == "fast"
    ${NSD_CB_SetSelectionIndex} $CFProfileList 1
  ${ElseIf} $CFProfile == "max"
    ${NSD_CB_SetSelectionIndex} $CFProfileList 2
  ${ElseIf} $CFProfile == "local"
    ${NSD_CB_SetSelectionIndex} $CFProfileList 3
  ${Else}
    ${NSD_CB_SetSelectionIndex} $CFProfileList 0
  ${EndIf}

  ; Profile details
  CreateFont $CFFont "Segoe UI" 8 400
  ${NSD_CreateLabel} 94u 82u 212u 26u "Équilibré : Whisper Small + Qwen 2.5 3B$\r$\nRapide : Whisper Base + Qwen 2.5 1.5B$\r$\nQualité max : Large v3 + Mistral 7B · Sans IA : Small"
  Pop $0
  SetCtlColors $0 0x707A84 0x120E0F
  SendMessage $0 ${WM_SETFONT} $CFFont 1

  ; Quality label
  CreateFont $CFFont "Segoe UI" 9 700
  ${NSD_CreateLabel} 94u 116u 212u 9u "QUALITÉ MAXIMALE DE RENDU"
  Pop $0
  SetCtlColors $0 0xC4D9FF 0x120E0F
  SendMessage $0 ${WM_SETFONT} $CFFont 1

  ; Quality dropdown
  CreateFont $CFFont "Segoe UI" 11 400
  ${NSD_CreateDropList} 94u 126u 204u 62u ""
  Pop $CFQualityList
  SendMessage $CFQualityList ${WM_SETFONT} $CFFont 1
  ${NSD_CB_AddString} $CFQualityList "1080p (recommandé) — ~16 Mo/clip"
  ${NSD_CB_AddString} $CFQualityList "720p (léger) — ~7 Mo/clip"
  ${NSD_CB_AddString} $CFQualityList "Original — ~35 Mo ou plus"
  ${If} $CFQuality == "720p"
    ${NSD_CB_SetSelectionIndex} $CFQualityList 1
  ${ElseIf} $CFQuality == "original"
    ${NSD_CB_SetSelectionIndex} $CFQualityList 2
  ${Else}
    ${NSD_CB_SetSelectionIndex} $CFQualityList 0
  ${EndIf}

  ; Quality hint
  CreateFont $CFFont "Segoe UI" 8 400
  ${NSD_CreateLabel} 94u 147u 212u 15u "La qualité s'applique aux clips exportés et influence leur taille sur le disque."
  Pop $0
  SetCtlColors $0 0x707A84 0x120E0F
  SendMessage $0 ${WM_SETFONT} $CFFont 1

  ; Footer note
  CreateFont $CFFont "Segoe UI" 8 400
  ${NSD_CreateLabel} 94u 164u 212u 30u "Les composants (FFmpeg, Python, Whisper) et les modèles IA de votre profil seront téléchargés au premier lancement. Tout reste modifiable dans les paramètres."
  Pop $0
  SetCtlColors $0 0x707A84 0x120E0F
  SendMessage $0 ${WM_SETFONT} $CFFont 1

  ; Keep the branded background bitmap behind the interactive controls.
  System::Call 'user32::SetWindowPos(p $CFPrefsImage, p 1, i 0, i 0, i 0, i 0, i 0x13)'

  nsDialogs::Show

  ${NSD_FreeImage} $CFPrefsHandle
  Call muiPageUnloadFullWindow
FunctionEnd

Function ClipForgePrefsLeave
  ${NSD_CB_GetSelectionIndex} $CFProfileList $0
  ${If} $0 == 1
    StrCpy $CFProfile "fast"
  ${ElseIf} $0 == 2
    StrCpy $CFProfile "max"
  ${ElseIf} $0 == 3
    StrCpy $CFProfile "local"
  ${Else}
    StrCpy $CFProfile "balanced"
  ${EndIf}

  ${NSD_CB_GetSelectionIndex} $CFQualityList $0
  ${If} $0 == 1
    StrCpy $CFQuality "720p"
  ${ElseIf} $0 == 2
    StrCpy $CFQuality "original"
  ${Else}
    StrCpy $CFQuality "1080p"
  ${EndIf}
FunctionEnd
!endif

!macro customInstall
  !ifndef BUILD_UNINSTALLER
    Call CFComputeUpdated
    ${If} $CFUpdated != "1"
      CreateDirectory "$APPDATA\ClipForge"
      FileOpen $0 "$APPDATA\ClipForge\installer-prefs.json" w
      FileWrite $0 '{"profile":"$CFProfile","quality":"$CFQuality"}'
      FileClose $0
    ${EndIf}
  !endif
!macroend
