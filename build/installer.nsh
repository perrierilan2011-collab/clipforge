; ClipForge NSIS customisations
; Adds the branded welcome page and a custom setup page asking for the usage
; profile (AI models) and the maximum output quality. Choices are written to
; %APPDATA%\ClipForge\installer-prefs.json and applied at first launch.

!ifndef BUILD_UNINSTALLER
  !include MUI2.nsh
  !include nsDialogs.nsh
  !include FileFunc.nsh

  Var CFProfile
  Var CFQuality
  Var CFProfileList
  Var CFQualityList
  Var CFUpdated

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

!macro customWelcomePage
  !insertmacro MUI_PAGE_WELCOME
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
Function ClipForgePrefsCreate
  Call CFComputeUpdated
  ${If} $CFUpdated == "1"
    Abort
  ${EndIf}

  !insertmacro MUI_HEADER_TEXT "Configuration de ClipForge" "Choisissez votre usage et la qualité maximale de vos clips."

  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}

  ${NSD_CreateLabel} 0 0 100% 24u "ClipForge adapte les modèles IA et la qualité de rendu à votre usage. Ces choix seront appliqués au premier démarrage et restent modifiables dans les paramètres."
  Pop $0

  ${NSD_CreateGroupBox} 0 30u 100% 78u "Profil d'utilisation (modèles IA à installer)"
  Pop $0
  ${NSD_CreateLabel} 10u 48u 100% 12u "Choisissez le compromis vitesse / qualité qui correspond à votre PC."
  Pop $0
  ${NSD_CreateDropList} 10u 64u 94% 62u ""
  Pop $CFProfileList
  ${NSD_CB_AddString} $CFProfileList "Équilibré (recommandé) - Whisper Small + Qwen 2.5 3B - ~4,5 Go"
  ${NSD_CB_AddString} $CFProfileList "Rapide / PC léger - Whisper Base + Qwen 2.5 1.5B - ~3,2 Go"
  ${NSD_CB_AddString} $CFProfileList "Qualité maximale - Whisper Large v3 + Mistral 7B - ~9,3 Go"
  ${NSD_CB_AddString} $CFProfileList "Sans analyse IA - Whisper Small uniquement - ~0,8 Go"
  ${If} $CFProfile == "fast"
    ${NSD_CB_SetSelectionIndex} $CFProfileList 1
  ${ElseIf} $CFProfile == "max"
    ${NSD_CB_SetSelectionIndex} $CFProfileList 2
  ${ElseIf} $CFProfile == "local"
    ${NSD_CB_SetSelectionIndex} $CFProfileList 3
  ${Else}
    ${NSD_CB_SetSelectionIndex} $CFProfileList 0
  ${EndIf}

  ${NSD_CreateGroupBox} 0 116u 100% 78u "Qualité maximale de rendu"
  Pop $0
  ${NSD_CreateLabel} 10u 134u 100% 12u "La qualité choisie s'applique aux clips exportés et influence leur taille sur le disque."
  Pop $0
  ${NSD_CreateDropList} 10u 150u 94% 62u ""
  Pop $CFQualityList
  ${NSD_CB_AddString} $CFQualityList "1080p (recommandé) - environ 16 Mo par clip de 30 s"
  ${NSD_CB_AddString} $CFQualityList "720p (léger) - environ 7 Mo par clip de 30 s"
  ${NSD_CB_AddString} $CFQualityList "Original (qualité maximale) - environ 35 Mo par clip ou plus"
  ${If} $CFQuality == "720p"
    ${NSD_CB_SetSelectionIndex} $CFQualityList 1
  ${ElseIf} $CFQuality == "original"
    ${NSD_CB_SetSelectionIndex} $CFQualityList 2
  ${Else}
    ${NSD_CB_SetSelectionIndex} $CFQualityList 0
  ${EndIf}

  ${NSD_CreateLabel} 0 202u 100% 26u "Les composants requis (FFmpeg, Python, Whisper) et les modèles IA de votre profil seront téléchargés automatiquement au lancement de ClipForge. Les tailles indiquées sont approximatives."
  Pop $0

  nsDialogs::Show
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
